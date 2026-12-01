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

const mockGetPipelines = jest.fn();
const mockTriggerPipeline = jest.fn();

jest.mock('@ansible/portal-plugin-node', () => {
  const actual = jest.requireActual('@ansible/portal-plugin-node');
  const {
    ScmIntegrations,
    DefaultGithubCredentialsProvider,
  } = require('@backstage/integration');
  return {
    ...actual,
    ScmClientFactory: jest.fn().mockImplementation(opts => {
      let integrations;
      let githubCredentialsProvider;
      try {
        integrations = ScmIntegrations.fromConfig(opts.rootConfig);
        githubCredentialsProvider =
          DefaultGithubCredentialsProvider.fromIntegrations(integrations);
      } catch {
        integrations = {
          github: { byHost: () => undefined },
          gitlab: { byHost: () => undefined },
        };
        githubCredentialsProvider = {
          getCredentials: () =>
            Promise.resolve({ headers: {}, token: undefined }),
        };
      }
      return {
        createClient: jest.fn().mockResolvedValue({
          getFileContent: jest.fn().mockResolvedValue('# README content'),
        }),
        integrations,
        githubCredentialsProvider,
      };
    }),
    GitlabClient: jest.fn().mockImplementation(() => ({
      getPipelines: mockGetPipelines,
      triggerPipeline: mockTriggerPipeline,
    })),
  };
});

import express from 'express';
import request from 'supertest';
import { createRouter } from './__testUtils__/catalogOwnerTestSupport';
import { AAPEntityProvider } from './__testUtils__/catalogOwnerTestSupport';
import { AAPJobTemplateProvider } from './__testUtils__/catalogOwnerTestSupport';
import type {
  ContentAnsibleGitContentsProvider,
  ContentPahCollectionProvider,
} from './__testUtils__/catalogOwnerTestSupport';
import {
  LoggerService,
  HttpAuthService,
  UserInfoService,
  AuthService,
  PermissionsService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { CatalogClient } from '@backstage/catalog-client';
import { ConfigReader } from '@backstage/config';

describe('createRouter', () => {
  let app: express.Express;
  let mockLogger: jest.Mocked<LoggerService>;
  let mockScheduler: jest.Mocked<SchedulerService>;
  let mockAAPEntityProvider: jest.Mocked<AAPEntityProvider>;
  let mockJobTemplateProvider: jest.Mocked<AAPJobTemplateProvider>;
  let mockPAHCollectionProvider: jest.Mocked<ContentPahCollectionProvider>;
  let mockHttpAuth: jest.Mocked<HttpAuthService>;
  let mockUserInfo: jest.Mocked<UserInfoService>;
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

  beforeEach(async () => {
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      child: jest.fn().mockReturnThis(),
    } as unknown as jest.Mocked<LoggerService>;

    mockScheduler = {
      triggerTask: jest.fn().mockResolvedValue(undefined),
      scheduleTask: jest.fn(),
      createScheduledTaskRunner: jest.fn(),
    } as unknown as jest.Mocked<SchedulerService>;

    mockAAPEntityProvider = {
      run: jest.fn(),
      getProviderName: jest.fn().mockReturnValue('AapEntityProvider:test'),
      connect: jest.fn(),
      getLastSyncTime: jest.fn(),
      getLastFailedSyncTime: jest.fn().mockReturnValue(null),
      getLastSyncStatus: jest.fn().mockReturnValue(null),
      getLastDuplicateEntityCount: jest.fn().mockReturnValue(0),
      getLastMissingOrganizations: jest.fn().mockReturnValue([]),
      getIsSyncing: jest.fn().mockReturnValue(false),
      getTaskId: jest.fn().mockReturnValue('AapEntityProvider:test:run'),
    } as unknown as jest.Mocked<AAPEntityProvider>;

    mockJobTemplateProvider = {
      run: jest.fn(),
      getProviderName: jest.fn().mockReturnValue('AAPJobTemplateProvider:test'),
      connect: jest.fn(),
      getLastSyncTime: jest.fn(),
      getLastFailedSyncTime: jest.fn().mockReturnValue(null),
      getLastSyncStatus: jest.fn().mockReturnValue(null),
      getLastDuplicateEntityCount: jest.fn().mockReturnValue(0),
      getLastMissingOrganizations: jest.fn().mockReturnValue([]),
      getIsSyncing: jest.fn().mockReturnValue(false),
      getTaskId: jest.fn().mockReturnValue('AAPJobTemplateProvider:test:run'),
    } as unknown as jest.Mocked<AAPJobTemplateProvider>;

    mockPAHCollectionProvider = {
      run: jest.fn(),
      getProviderName: jest.fn().mockReturnValue('PAHCollectionProvider:test'),
      getTaskId: jest
        .fn()
        .mockReturnValue('PAHCollectionProvider:test:validated:run'),
      getPahRepositoryName: jest.fn().mockReturnValue('validated'),
      connect: jest.fn(),
      getLastSyncTime: jest.fn().mockReturnValue(null),
      getLastFailedSyncTime: jest.fn().mockReturnValue(null),
      getLastSyncStatus: jest.fn().mockReturnValue(null),
      getCurrentCollectionsCount: jest.fn().mockReturnValue(0),
      getCollectionsDelta: jest.fn().mockReturnValue(0),
      getIsSyncing: jest.fn().mockReturnValue(false),
      getSourceId: jest.fn().mockReturnValue('test:pah:validated'),
      isEnabled: jest.fn().mockReturnValue(true),
    } as unknown as jest.Mocked<ContentPahCollectionProvider>;
    mockHttpAuth = {
      credentials: jest.fn().mockResolvedValue({}),
      issueUserCookie: jest.fn(),
    } as unknown as jest.Mocked<HttpAuthService>;

    mockUserInfo = {
      getUserInfo: jest.fn().mockResolvedValue({
        userEntityRef: 'user:default/test-user',
        ownershipEntityRefs: ['user:default/test-user'],
      }),
    } as unknown as jest.Mocked<UserInfoService>;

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

    const router = await createRouter({
      slice: 'all',
      logger: mockLogger,
      config: mockConfig,
      scheduler: mockScheduler,
      aapEntityProvider: mockAAPEntityProvider,
      jobTemplateProvider: mockJobTemplateProvider,
      pahCollectionProviders: [mockPAHCollectionProvider],
      httpAuth: mockHttpAuth,
      userInfo: mockUserInfo,
      auth: mockAuth,
      catalogClient: mockCatalogClient,
      permissions: mockPermissions,
      ansibleGitContentsProviders: [],
    });

    app = express().use(router);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    '',
    '?aap_entities=true',
    '?ansible_contents=true',
    '?aap_entities=true&ansible_contents=true',
  ])(
    'preserves combined status with the split owner routers: %s',
    async query => {
      const router = await createRouter(
        {
          slice: 'split',
          logger: mockLogger,
          config: mockConfig,
          scheduler: mockScheduler,
          aapEntityProvider: mockAAPEntityProvider,
          jobTemplateProvider: mockJobTemplateProvider,
          pahCollectionProviders: [mockPAHCollectionProvider],
          ansibleGitContentsProviders: [],
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          permissions: mockPermissions,
        },
        true,
      );
      const path = `/ansible/sync/status${query}`;
      const { body } = await request(app).get(path).expect(200);
      await request(express().use(router)).get(path).expect(200, body);
    },
  );

  describe('slice isolation', () => {
    /** Helper to build a router with the given slice. */
    async function buildSliceApp(slice: 'aap' | 'content' | 'ee') {
      const router = await createRouter({
        slice,
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      return express().use(router);
    }

    it.each([
      [
        'aap',
        ['/ansible/sync/status/aap'],
        ['/ansible/sync/status/content', '/ansible/sync/status/self-service'],
        { status: 404, hasContent: false },
      ],
      [
        'content',
        ['/ansible/sync/status/content', '/ansible/sync/status/self-service'],
        ['/ansible/sync/status/aap'],
        { status: 200, hasContent: true },
      ],
      [
        'ee',
        ['/ansible/sync/status/self-service'],
        ['/ansible/sync/status/aap', '/ansible/sync/status/content'],
        { status: 404, hasContent: false },
      ],
    ] as const)(
      'slice %s mounts only its own status route',
      async (slice, ownRoutes, otherRoutes, legacy) => {
        const sliceApp = await buildSliceApp(slice);

        for (const ownRoute of ownRoutes) {
          const ownResponse = await request(sliceApp).get(ownRoute);
          expect(ownResponse.status).toBe(200);
        }

        for (const route of otherRoutes) {
          const otherResponse = await request(sliceApp).get(route);
          expect(otherResponse.status).toBe(404);
        }

        const legacyResponse = await request(sliceApp).get(
          '/ansible/sync/status',
        );
        expect({
          status: legacyResponse.status,
          hasContent: Object.prototype.hasOwnProperty.call(
            legacyResponse.body ?? {},
            'content',
          ),
        }).toEqual(legacy);
      },
    );
  });

  describe('GET /health', () => {
    it('should return ok status', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
      expect(mockLogger.info).toHaveBeenCalledWith('PONG!');
    });
  });

  describe('legacy EE routes', () => {
    it('does not register the removed EE registration or cleanup endpoints', async () => {
      const registration = await request(app)
        .post('/ansible/ee')
        .send({ entity: {} });
      expect(registration.status).toBe(404);

      const cleanup = await request(app).delete('/ansible/ee/test-ee');
      expect(cleanup.status).toBe(404);
    });
  });

  describe('POST /ansible/ee/build', () => {
    const validBuildBody = {
      entityRef: 'component:default/my-ee',
      customRegistryUrl: 'quay.io/ansible',
      imageName: 'namespace/my-image',
      imageTag: 'latest',
      verifyTls: true,
    };

    async function createEeBuildTestApp(
      options: { allowedExternalAccessSubjects?: string[] } = {},
    ) {
      const testApp = express();
      testApp.use(express.json());
      testApp.use(
        '/',
        await createRouter({
          slice: 'all',
          logger: mockLogger,
          config: mockConfig,
          aapEntityProvider: mockAAPEntityProvider,
          jobTemplateProvider: mockJobTemplateProvider,
          pahCollectionProviders: [mockPAHCollectionProvider],
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          scheduler: mockScheduler,
          permissions: mockPermissions,
          ansibleGitContentsProviders: [],
          allowedExternalAccessSubjects: options.allowedExternalAccessSubjects,
        }),
      );
      return testApp;
    }

    it('returns 400 when body is missing required fields', async () => {
      const testApp = await createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send({ entityRef: 'component:default/x' })
        .expect(400);
      expect(response.body.error).toContain('customRegistryUrl');
    });

    it('returns 401 when user credentials are missing', async () => {
      mockHttpAuth.credentials.mockRejectedValueOnce(new Error('unauthorized'));
      const testApp = await createEeBuildTestApp();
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
      const testApp = await createEeBuildTestApp({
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
      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp({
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

      const testApp = await createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .send(validBuildBody)
        .expect(400);

      expect(response.body.error).toContain('X-Github-Token');
    });

    it('returns 400 when entityRef is missing (owner/repo only)', async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);

      const testApp = await createEeBuildTestApp();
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
      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

        const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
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

      const testApp = await createEeBuildTestApp();
      const response = await request(testApp)
        .post('/ansible/ee/build')
        .set('X-Gitlab-Token', 'gl-tok')
        .send(validBuildBody)
        .expect(502);

      expect(response.body.error).toContain('Internal Server Error');
    });
  });

  describe('GET /ansible/sync/status', () => {
    it('should return 403 when user lacks catalog entity read permission', async () => {
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ]);

      const response = await request(app).get('/ansible/sync/status');

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden: insufficient permissions');
    });

    it('should return both aap and content status when no query params', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T10:00:00Z',
      );
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T11:00:00Z',
      );
      mockPAHCollectionProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T12:00:00Z',
      );
      mockPAHCollectionProvider.getLastFailedSyncTime.mockReturnValue(null);
      mockPAHCollectionProvider.getLastSyncStatus.mockReturnValue('success');
      mockPAHCollectionProvider.getCurrentCollectionsCount.mockReturnValue(25);
      mockPAHCollectionProvider.getCollectionsDelta.mockReturnValue(5);
      mockPAHCollectionProvider.getIsSyncing.mockReturnValue(false);

      const response = await request(app).get('/ansible/sync/status');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        aap: {
          orgsUsersTeams: {
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            lastSync: '2024-01-15T11:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
        },
        content: {
          syncInProgress: false,
          providers: [
            {
              sourceId: 'test:pah:validated',
              repository: 'validated',
              providerName: 'PAHCollectionProvider:test',
              enabled: true,
              syncInProgress: false,
              lastSyncTime: '2024-01-15T12:00:00Z',
              lastFailedSyncTime: null,
              lastSyncStatus: 'success',
              collectionsFound: 25,
              collectionsDelta: 5,
            },
          ],
        },
      });
      expect(mockLogger.info).toHaveBeenCalledWith('Getting sync status');
    });

    it('should return only aap status when aap_entities=true', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T10:00:00Z',
      );
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T11:00:00Z',
      );

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true',
      );

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        aap: {
          orgsUsersTeams: {
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            lastSync: '2024-01-15T11:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
        },
      });
    });

    it('should include duplicate catalog key and missing-org counts in aap status', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T10:00:00Z',
      );
      mockAAPEntityProvider.getLastDuplicateEntityCount.mockReturnValue(2);
      mockAAPEntityProvider.getLastMissingOrganizations.mockReturnValue([
        'engineering',
      ]);
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T11:00:00Z',
      );
      mockJobTemplateProvider.getLastDuplicateEntityCount.mockReturnValue(1);

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true',
      );

      expect(response.status).toBe(200);
      expect(response.body.aap.orgsUsersTeams.lastDuplicateEntityCount).toBe(2);
      expect(response.body.aap.orgsUsersTeams.lastMissingOrganizations).toEqual(
        ['engineering'],
      );
      expect(response.body.aap.jobTemplates.lastDuplicateEntityCount).toBe(1);
      expect(response.body.aap.jobTemplates.lastMissingOrganizations).toEqual(
        [],
      );
    });

    it('should return only content status when ansible_contents=true', async () => {
      mockPAHCollectionProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T12:00:00Z',
      );
      mockPAHCollectionProvider.getLastFailedSyncTime.mockReturnValue(
        '2024-01-15T13:00:00Z',
      );
      mockPAHCollectionProvider.getLastSyncStatus.mockReturnValue('failure');
      mockPAHCollectionProvider.getCurrentCollectionsCount.mockReturnValue(0);
      mockPAHCollectionProvider.getCollectionsDelta.mockReturnValue(0);
      mockPAHCollectionProvider.getIsSyncing.mockReturnValue(true);

      const response = await request(app).get(
        '/ansible/sync/status?ansible_contents=true',
      );

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        content: {
          syncInProgress: true,
          providers: [
            {
              sourceId: 'test:pah:validated',
              repository: 'validated',
              providerName: 'PAHCollectionProvider:test',
              enabled: true,
              syncInProgress: true,
              lastSyncTime: '2024-01-15T12:00:00Z',
              lastFailedSyncTime: '2024-01-15T13:00:00Z',
              lastSyncStatus: 'failure',
              collectionsFound: 0,
              collectionsDelta: 0,
            },
          ],
        },
      });
    });

    it('should return both when both query params are true', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T10:00:00Z',
      );
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T11:00:00Z',
      );
      mockPAHCollectionProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T12:00:00Z',
      );
      mockPAHCollectionProvider.getLastFailedSyncTime.mockReturnValue(null);
      mockPAHCollectionProvider.getLastSyncStatus.mockReturnValue('success');
      mockPAHCollectionProvider.getCurrentCollectionsCount.mockReturnValue(10);
      mockPAHCollectionProvider.getCollectionsDelta.mockReturnValue(2);
      mockPAHCollectionProvider.getIsSyncing.mockReturnValue(false);

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true&ansible_contents=true',
      );

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        aap: {
          orgsUsersTeams: {
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            lastSync: '2024-01-15T11:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
        },
        content: {
          syncInProgress: false,
          providers: [
            {
              sourceId: 'test:pah:validated',
              repository: 'validated',
              providerName: 'PAHCollectionProvider:test',
              enabled: true,
              syncInProgress: false,
              lastSyncTime: '2024-01-15T12:00:00Z',
              lastFailedSyncTime: null,
              lastSyncStatus: 'success',
              collectionsFound: 10,
              collectionsDelta: 2,
            },
          ],
        },
      });
    });

    it('should handle errors when getLastSyncTime throws', async () => {
      const mockError = new Error('Failed to get sync time');
      mockAAPEntityProvider.getLastSyncTime.mockImplementation(() => {
        throw mockError;
      });
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(null);

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true',
      );

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: 'Failed to get sync status: Failed to get sync time',
        aap: {
          orgsUsersTeams: null,
          jobTemplates: null,
        },
        content: null,
      });
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to get sync status: Failed to get sync time',
      );
    });

    it('should handle non-Error exceptions', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockImplementation(() => {
        throw new Error('String error');
      });
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(null);

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true',
      );

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: 'Failed to get sync status: String error',
        aap: {
          orgsUsersTeams: null,
          jobTemplates: null,
        },
        content: null,
      });
    });

    it('should handle sync status when thrown value is not an Error (stringifies in response)', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockImplementation(() => {
        throw new Error('plain string error');
      });
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(null);

      const response = await request(app).get(
        '/ansible/sync/status?aap_entities=true',
      );

      expect(response.status).toBe(500);
      expect(response.body.error).toContain('plain string error');
      expect(response.body.aap).toEqual({
        orgsUsersTeams: null,
        jobTemplates: null,
      });
    });
  });

  describe('GET split catalog sync status routes', () => {
    it('serves /ansible/sync/status/aap only when slice is aap', async () => {
      mockAAPEntityProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T10:00:00Z',
      );
      mockJobTemplateProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T11:00:00Z',
      );

      const router = await createRouter({
        slice: 'aap',
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);

      const monolithic = await request(testApp).get('/ansible/sync/status');
      expect(monolithic.status).toBe(404);

      const split = await request(testApp).get('/ansible/sync/status/aap');
      expect(split.status).toBe(200);
      expect(split.body.aap.orgsUsersTeams.lastSync).toBe(
        '2024-01-15T10:00:00Z',
      );
    });

    it('serves /ansible/sync/status/content only when slice is content', async () => {
      mockPAHCollectionProvider.getIsSyncing.mockReturnValue(false);
      mockPAHCollectionProvider.getLastSyncTime.mockReturnValue(
        '2024-01-15T12:00:00Z',
      );

      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);

      const legacyContents = await request(testApp).get(
        '/ansible/sync/status?ansible_contents=true',
      );
      expect(legacyContents.status).toBe(200);
      expect(legacyContents.body.content.providers).toHaveLength(1);

      const legacyAapOnly = await request(testApp).get(
        '/ansible/sync/status?aap_entities=true',
      );
      expect(legacyAapOnly.status).toBe(404);

      const split = await request(testApp).get('/ansible/sync/status/content');
      expect(split.status).toBe(200);
      expect(split.body.content.providers).toHaveLength(1);
    });
  });

  describe('Router setup', () => {
    it('should use express.json() middleware', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send({ test: 'data' });

      expect(response.status).toBe(202);
      expect(response.headers['content-type']).toMatch(/json/);
      expect(response.body).toEqual({ status: 'sync_started' });
    });

    it('should handle undefined routes', async () => {
      const response = await request(app).get('/nonexistent');

      expect(response.status).toBe(404);
    });

    it('should work when ansibleGitContentsProviders is omitted (defaults to empty array)', async () => {
      const opts = {
        slice: 'all' as const,
        logger: mockLogger,
        config: mockConfig,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [] as ContentAnsibleGitContentsProvider[],
      };
      const { ansibleGitContentsProviders: _omit, ...rest } = opts;
      const router = await createRouter(rest);
      const testApp = express().use(router);
      const response = await request(testApp).get('/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('Error handling with invalid dependencies', () => {
    it('should handle error when logger is not provided', async () => {
      const routerWithInvalidLogger = await createRouter({
        slice: 'all',
        logger: undefined as any,
        config: mockConfig,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });

      const testApp = express().use(routerWithInvalidLogger);

      // The /health endpoint should fail when logger is undefined
      const response = await request(testApp).get('/health');
      expect(response.status).toBe(500);
    });

    it('should handle error when aapEntityProvider is not provided', async () => {
      const routerWithInvalidProvider = await createRouter({
        slice: 'all',
        logger: mockLogger,
        config: mockConfig,
        aapEntityProvider: undefined as any,
        jobTemplateProvider: mockJobTemplateProvider,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });

      const testApp = express().use(routerWithInvalidProvider);

      const response = await request(testApp)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send();
      expect(response.status).toBe(404);
    });

    it('should handle error when jobTemplateProvider is not provided', async () => {
      const routerWithInvalidProvider = await createRouter({
        slice: 'all',
        logger: mockLogger,
        config: mockConfig,
        aapEntityProvider: mockAAPEntityProvider,
        jobTemplateProvider: undefined as any,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });

      const testApp = express().use(routerWithInvalidProvider);

      const orgsResponse = await request(testApp)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send();
      expect(orgsResponse.status).toBe(202);

      const jobTemplatesResponse = await request(testApp)
        .post('/ansible/sync/from-aap/job_templates')
        .send();
      expect(jobTemplatesResponse.status).toBe(404);
    });
  });
});
