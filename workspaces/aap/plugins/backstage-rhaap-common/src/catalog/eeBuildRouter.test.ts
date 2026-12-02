/**
 * @jest-environment node
 */
/*
 * Copyright 2025 The Ansible plugin Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

const mockTriggerPipeline = jest.fn();

jest.mock('@ansible/portal-plugin-node', () => {
  const actual = jest.requireActual('@ansible/portal-plugin-node');
  return {
    ...actual,
    GitlabClient: jest.fn().mockImplementation(() => ({
      triggerPipeline: mockTriggerPipeline,
    })),
  };
});

import express from 'express';
import request from 'supertest';
import { createLegacyEeBuildRouter } from './eeBuildRouter';
import {
  LoggerService,
  HttpAuthService,
  AuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { CatalogClient } from '@backstage/catalog-client';
import { ConfigReader } from '@backstage/config';

describe('createRouter', () => {
  let mockLogger: jest.Mocked<LoggerService>;
  let mockHttpAuth: jest.Mocked<HttpAuthService>;
  let mockAuth: jest.Mocked<AuthService>;
  let mockCatalogClient: jest.Mocked<CatalogClient>;
  let mockPermissions: jest.Mocked<PermissionsService>;

  const mockConfig = new ConfigReader({
    integrations: {
      github: [{ host: 'github.com', token: 'test-token' }],
      gitlab: [
        { host: 'gitlab.com', token: 'test-token' },
        // Declared host so header-only auth tests can target a non-SaaS hostname (SSRF allowlist)
        { host: 'gitlab.other.com' },
      ],
    },
    ansible: {
      rhaap: {
        token: 'test-service-account-token',
      },
    },
  });

  beforeEach(() => {
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      child: jest.fn().mockReturnThis(),
    } as unknown as jest.Mocked<LoggerService>;

    mockHttpAuth = {
      credentials: jest.fn().mockResolvedValue({}),
      issueUserCookie: jest.fn(),
    } as unknown as jest.Mocked<HttpAuthService>;

    mockAuth = {
      getPluginRequestToken: jest
        .fn()
        .mockResolvedValue({ token: 'mock-token' }),
      getOwnServiceCredentials: jest.fn(),
      isPrincipal: jest
        .fn()
        .mockImplementation((_: unknown, type: string) => type === 'user'),
      getNoneCredentials: jest.fn(),
      authenticate: jest.fn(),
      getLimitedUserToken: jest.fn(),
    } as unknown as jest.Mocked<AuthService>;

    mockCatalogClient = {
      getEntityByRef: jest.fn().mockResolvedValue({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'User',
        metadata: {
          name: 'test-user',
          annotations: { 'aap.platform/is_superuser': 'true' },
        },
      }),
      getLocationByEntity: jest.fn().mockResolvedValue(undefined),
      removeLocationById: jest.fn().mockResolvedValue(undefined),
      removeEntityByUid: jest.fn().mockResolvedValue(undefined),
      getEntities: jest.fn().mockResolvedValue({ items: [] }),
    } as unknown as jest.Mocked<CatalogClient>;

    mockPermissions = {
      authorize: jest
        .fn()
        .mockResolvedValue([
          { result: AuthorizeResult.ALLOW },
          { result: AuthorizeResult.ALLOW },
          { result: AuthorizeResult.ALLOW },
        ]),
      authorizeConditional: jest
        .fn()
        .mockResolvedValue([{ result: AuthorizeResult.ALLOW }]),
    } as unknown as jest.Mocked<PermissionsService>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /ansible/ee/build', () => {
    const validBuildBody = {
      entityRef: 'component:default/my-ee',
      customRegistryUrl: 'quay.io/ansible',
      imageName: 'namespace/my-image',
      imageTag: 'latest',
      verifyTls: true,
    };

    function createEeBuildTestApp(
      options: { allowedExternalAccessSubjects?: string[] } = {},
    ) {
      const testApp = express();
      testApp.use(express.json());
      testApp.use(
        '/',
        createLegacyEeBuildRouter({
          logger: mockLogger,
          config: mockConfig,
          httpAuth: mockHttpAuth,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          permissions: mockPermissions,
          allowedExternalAccessSubjects: options.allowedExternalAccessSubjects,
        }),
      );
      return testApp;
    }

    it('returns 400 when body is missing required fields', async () => {
      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send({ entityRef: 'component:default/x' })
        .expect(400);
      expect(response.body.error).toContain('customRegistryUrl');
    });

    it('returns 401 when user credentials are missing', async () => {
      mockHttpAuth.credentials.mockRejectedValueOnce(new Error('unauthorized'));
      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send(validBuildBody)
        .expect(401);
      expect(response.body.error).toMatch(/Authentication required/i);
    });

    it('returns 403 when external access subject is not allowlisted', async () => {
      const serviceCreds = {
        principal: { type: 'service', subject: 'wrong-subject' },
      };
      mockHttpAuth.credentials.mockResolvedValue(serviceCreds as any);
      mockAuth.isPrincipal.mockImplementation((c: any, t: string) => {
        if (t === 'service') return c?.principal?.type === 'service';
        if (t === 'user') return c?.principal?.type === 'user';
        return false;
      });
      const testApp = createEeBuildTestApp({
        allowedExternalAccessSubjects: ['allowed-ci'],
      });
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send(validBuildBody)
        .expect(403);
      expect(response.body.error).toMatch(/external access subject/i);
    });

    it('returns 404 when catalog returns no entity for user token', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce(undefined);
      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-token')
        .send(validBuildBody)
        .expect(404);
      expect(response.body.error).toMatch(/not found|not visible/i);
    });

    it('returns 202 and dispatches workflow_dispatch with required inputs', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const dispatchBody = JSON.stringify({
        workflow_run_id: 99001,
        run_url: 'https://api.github.com/repos/acme/widgets/actions/runs/99001',
        html_url: 'https://github.com/acme/widgets/actions/runs/99001',
      });
      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => dispatchBody,
      } as Response);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-token')
        .send(validBuildBody)
        .expect(202);

      expect(response.body).toEqual({
        message: 'Build started',
        workflow_id: 99001,
        workflow_url: 'https://github.com/acme/widgets/actions/runs/99001',
      });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/acme/widgets/actions/workflows/ee-build.yml/dispatches',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer gh-pat-token',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2026-03-10',
          }),
          body: JSON.stringify({
            ref: 'main',
            inputs: {
              ee_dir: 'my-ee',
              ee_file_name: 'my-ee.yml',
              ee_registry: 'quay.io/ansible',
              ee_image_name: 'namespace/my-image',
              ee_image_build_tag: 'latest',
              ee_registry_tls_verify: 'true',
            },
          }),
        }),
      );
      mockFetch.mockRestore();
    });

    it('returns 202 for allowlisted service principal (external access)', async () => {
      const serviceCreds = {
        principal: { type: 'service', subject: 'allowed-ci' },
      };
      mockHttpAuth.credentials.mockResolvedValue(serviceCreds as any);
      mockAuth.isPrincipal.mockImplementation((c: any, t: string) => {
        if (t === 'service') return c?.principal?.type === 'service';
        if (t === 'user') return c?.principal?.type === 'user';
        return false;
      });
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 204,
        text: async () => '',
      } as Response);

      const testApp = createEeBuildTestApp({
        allowedExternalAccessSubjects: ['allowed-ci'],
      });
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-token')
        .send(validBuildBody)
        .expect(202);

      expect(response.body).toEqual({ message: 'Build started' });
      expect(mockFetch).toHaveBeenCalled();
      mockFetch.mockRestore();
    });

    it('returns 400 when X-Github-Token header is missing', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send(validBuildBody)
        .expect(400);

      expect(response.body.error).toContain('X-Github-Token');
    });

    it('returns 400 when entityRef is missing (owner/repo only)', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-direct')
        .send({
          owner: 'test-org',
          repo: 'test-repo',
          customRegistryUrl: 'quay.io/ansible',
          imageName: 'namespace/my-image',
          imageTag: 'latest',
          verifyTls: true,
        })
        .expect(400);

      expect(response.body.error).toContain('entityRef is required');
      expect(mockCatalogClient.getEntityByRef).not.toHaveBeenCalled();
    });

    it('returns 400 when entityRef is missing', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send({
          customRegistryUrl: 'quay.io/org',
          imageName: 'img',
          imageTag: 'latest',
          verifyTls: true,
        })
        .expect(400);

      expect(response.body.error).toContain('entityRef is required');
    });

    it('derives ee_dir and ee_file_name from entity annotations', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/ee1/execution-environment.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 204,
        text: async () => '',
      } as Response);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-derived')
        .send({
          entityRef: 'component:default/my-ee',
          customRegistryUrl: 'quay.io/ansible',
          imageName: 'namespace/my-image',
          imageTag: 'v2.0',
          verifyTls: false,
        })
        .expect(202);

      expect(response.body).toEqual({ message: 'Build started' });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/acme/widgets/actions/workflows/ee-build.yml/dispatches',
        expect.objectContaining({
          body: JSON.stringify({
            ref: 'main',
            inputs: {
              ee_dir: 'ee1',
              ee_file_name: 'execution-environment.yml',
              ee_registry: 'quay.io/ansible',
              ee_image_name: 'namespace/my-image',
              ee_image_build_tag: 'v2.0',
              ee_registry_tls_verify: 'false',
            },
          }),
        }),
      );
      mockFetch.mockRestore();
    });

    it('returns 400 when entity has no file path in annotations', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/tree/main/',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-pat-nopath')
        .send({
          entityRef: 'component:default/my-ee',
          customRegistryUrl: 'quay.io/ansible',
          imageName: 'namespace/my-image',
          imageTag: 'latest',
          verifyTls: true,
        })
        .expect(400);

      expect(response.body.error).toContain('ee_dir/ee_file_name');
    });

    it('returns 403 when permissions are denied', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ] as any);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(403);

      expect(response.body.error).toContain('insufficient permissions');
    });

    it.each([
      [
        'entity resolution throws (non-GitHub URL)',
        'Component',
        'url:https://gitlab.com/group/project/-/blob/main/ee.yml',
        'GitHub',
      ],
      [
        'entity kind is wrong',
        'Template',
        'url:https://github.com/o/r/blob/main/ee.yml',
        'Component',
      ],
      [
        'entity host is not in integrations allowlist',
        'Component',
        'url:https://github.example.com/acme/repo/blob/main/ee1/ee.yml',
        'not allowed',
      ],
    ])(
      'returns 400 when %s',
      async (_desc, kind, sourceLocation, expectedErrorContains) => {
        mockHttpAuth.credentials.mockResolvedValue({} as any);
        mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
          apiVersion: 'backstage.io/v1alpha1',
          kind,
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location': sourceLocation,
            },
          },
          spec: { type: 'execution-environment' },
        });

        const testApp = createEeBuildTestApp();
        const response = await request(testApp)
          .post('/ansible/ee/build')
          .set('X-Github-Token', 'gh-tok')
          .send(validBuildBody)
          .expect(400);

        expect(response.body.error).toContain(expectedErrorContains);
      },
    );

    it('returns 400 when entity host is not safe', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://evil.com%00/acme/repo/blob/main/ee1/ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(400);

      expect(response.body.error).toBeTruthy();
    });

    it('returns 422 when GitHub dispatch returns a client error', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        text: async () => '{"message":"Validation Failed"}',
      } as Response);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(422);

      expect(response.body.error).toContain('workflow_dispatch failed');
      mockFetch.mockRestore();
    });

    it('returns 502 when GitHub dispatch returns a server error', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => '',
      } as Response);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(502);

      expect(response.body.error).toContain('Internal Server Error');
      mockFetch.mockRestore();
    });

    it('returns 500 when an unexpected error occurs during dispatch', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest
        .spyOn(global, 'fetch')
        .mockRejectedValueOnce(new Error('network timeout'));

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(500);

      expect(response.body.error).toBe(
        'Internal error during EE build dispatch',
      );
      mockFetch.mockRestore();
    });

    it('returns 400 via outer catch when dispatch throws with known keyword', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/main/my-ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const mockFetch = jest
        .spyOn(global, 'fetch')
        .mockRejectedValueOnce(new Error('GitHub rate limit exceeded'));

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(400);

      expect(response.body.error).toContain('GitHub rate limit exceeded');
      mockFetch.mockRestore();
    });

    it('returns 403 when catalog throws ResponseError with 403', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      const respError = new Error('Forbidden') as any;
      respError.name = 'ResponseError';
      respError.response = { status: 403 };
      Object.setPrototypeOf(
        respError,
        Object.getPrototypeOf(
          (() => {
            try {
              const { ResponseError: RE } = require('@backstage/errors');
              return new RE({
                status: 403,
                statusText: 'Forbidden',
                ok: false,
              } as Response);
            } catch {
              return respError;
            }
          })(),
        ),
      );
      mockCatalogClient.getEntityByRef.mockRejectedValueOnce(respError);

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Github-Token', 'gh-tok')
        .send(validBuildBody)
        .expect(403);

      expect(response.body.error).toContain('Not allowed');
    });

    it('returns 202 and triggers GitLab pipeline for GitLab entity', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'ansible.io/scm-provider': 'gitlab',
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      mockTriggerPipeline.mockResolvedValueOnce({
        ok: true,
        status: 201,
        pipelineId: 42,
        pipelineUrl: 'https://gitlab.com/org/repo/-/pipelines/42',
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Gitlab-Token', 'gl-tok')
        .send(validBuildBody)
        .expect(202);

      expect(response.body.message).toBe('Build started');
      expect(response.body.pipeline_id).toBe(42);
      expect(response.body.pipeline_url).toBe(
        'https://gitlab.com/org/repo/-/pipelines/42',
      );
      expect(mockTriggerPipeline).toHaveBeenCalledWith(
        'org/repo',
        'main',
        expect.arrayContaining([
          { key: 'EE_DIR', value: 'ee' },
          { key: 'EE_FILE_NAME', value: 'my-ee.yml' },
        ]),
      );
    });

    it('returns 400 when X-Gitlab-Token is missing for GitLab entity', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'ansible.io/scm-provider': 'gitlab',
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send(validBuildBody)
        .expect(400);

      expect(response.body.error).toContain('X-Gitlab-Token');
    });

    it('returns error status when GitLab pipeline trigger returns 422', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'ansible.io/scm-provider': 'gitlab',
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      mockTriggerPipeline.mockResolvedValueOnce({
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        bodyText: '{"message":"bad variables"}',
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Gitlab-Token', 'gl-tok')
        .send(validBuildBody)
        .expect(422);

      expect(response.body.error).toContain('bad variables');
    });

    it('returns 502 when GitLab pipeline trigger returns 500', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockCatalogClient.getEntityByRef.mockResolvedValueOnce({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'ansible.io/scm-provider': 'gitlab',
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      mockTriggerPipeline.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        bodyText: '',
      });

      const testApp = createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Gitlab-Token', 'gl-tok')
        .send(validBuildBody)
        .expect(502);

      expect(response.body.error).toContain('Internal Server Error');
    });
  });
});
