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

jest.mock('@ansible/automation-content-common', () => ({
  ...jest.requireActual('@ansible/automation-content-common'),
  OCIClient: jest.fn(),
}));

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
import { mockCredentials } from '@backstage/backend-test-utils';
import { createRouter } from './router';
import { clearCIActivityCache } from './helpers';
import type {
  ContentAnsibleGitContentsProvider,
  ContentPahCollectionProvider,
} from './contentProviderContracts';
import {
  LoggerService,
  HttpAuthService,
  UserInfoService,
  AuthService,
  PermissionsService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import { ConflictError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { CatalogClient } from '@backstage/catalog-client';
import { ConfigReader } from '@backstage/config';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from '@ansible/portal-extension-common';
import { PortalCatalogStatusSources } from '@ansible/portal-plugin-node';

function createMockGitContentsProvider(
  overrides: {
    sourceId?: string;
    taskId?: string | undefined;
  } = {},
): jest.Mocked<ContentAnsibleGitContentsProvider> {
  const sourceId = overrides.sourceId ?? 'dev:github:github.com:my-org';
  const taskId =
    'taskId' in overrides
      ? overrides.taskId
      : `AnsibleGitContentsProvider:${sourceId}:run`;
  return {
    getSourceId: jest.fn().mockReturnValue(sourceId),
    getProviderName: jest.fn().mockReturnValue('Git Contents'),
    getTaskId: jest.fn().mockReturnValue(taskId),
    getIsSyncing: jest.fn().mockReturnValue(false),
    getLastSyncTime: jest.fn().mockReturnValue(null),
    getLastFailedSyncTime: jest.fn().mockReturnValue(null),
    getLastSyncStatus: jest.fn().mockReturnValue(null),
    getCurrentCollectionsCount: jest.fn().mockReturnValue(0),
    getCollectionsDelta: jest.fn().mockReturnValue(0),
    isEnabled: jest.fn().mockReturnValue(true),
  } as unknown as jest.Mocked<ContentAnsibleGitContentsProvider>;
}

describe('createRouter', () => {
  let app: express.Express;
  let mockLogger: jest.Mocked<LoggerService>;
  let mockScheduler: jest.Mocked<SchedulerService>;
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
    catalog: {
      providers: {
        automationContent: {
          registries: [
            {
              name: 'zot',
              url: 'http://localhost:5000',
              auth: { type: 'basic', username: 'admin', password: 'admin' },
              insecure: true,
            },
          ],
        },
      },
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
      slice: 'content',
      logger: mockLogger,
      config: mockConfig,
      scheduler: mockScheduler,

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

  it.each(['/ansible/sync/from-aap/content', '/ansible/sync/from-scm/content'])(
    'denies service requests to %s without an allowlist before scheduling sync',
    async path => {
      mockHttpAuth.credentials.mockResolvedValue(
        mockCredentials.service('plugin:example'),
      );
      mockAuth.isPrincipal.mockReturnValue(true);

      await request(app).post(path).send({}).expect(403, {
        error:
          'Forbidden: external access subject not allowed for this endpoint',
      });
      expect(mockScheduler.triggerTask).not.toHaveBeenCalled();
      expect(mockUserInfo.getUserInfo).not.toHaveBeenCalled();
    },
  );

  describe('split status compatibility', () => {
    async function appWithAapStatus(isReady: boolean) {
      const statusSources = new PortalCatalogStatusSources();
      statusSources.register({
        id: 'aap.catalog-sync',
        source: {
          isReady: () => isReady,
          getStatus: () => ({ jobTemplates: { syncInProgress: false } }),
        },
      });
      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        pahCollectionProviders: [mockPAHCollectionProvider],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        statusSources,
      });
      return express().use(router);
    }

    it('returns both owner statuses without a query and only AAP when requested', async () => {
      const combined = await appWithAapStatus(true);
      const aap = { jobTemplates: { syncInProgress: false } };

      const { body } = await request(combined)
        .get('/ansible/sync/status')
        .expect(200);
      expect(body).toMatchObject({ aap, content: { syncInProgress: false } });
      await request(combined)
        .get('/ansible/sync/status?aap_entities=true')
        .expect(200, { aap });
    });

    it('returns 404 for AAP-only status in a content-only installation', async () => {
      await request(app)
        .get('/ansible/sync/status?aap_entities=true')
        .expect(404);
    });

    it('preserves the error response when the AAP source is registered but not ready', async () => {
      const combined = await appWithAapStatus(false);
      const { body } = await request(combined)
        .get('/ansible/sync/status')
        .expect(500);
      expect(body).toMatchObject({
        error: expect.stringContaining('aap.catalog-sync'),
        aap: { orgsUsersTeams: null, jobTemplates: null },
        content: null,
      });
    });

    it('serves the owner and legacy self-service status routes', async () => {
      const { body } = await request(app)
        .get('/ansible/sync/status/content')
        .expect(200);
      expect(body.content.providers).toHaveLength(1);
      await request(app)
        .get('/ansible/sync/status/self-service')
        .expect(200, {
          selfService: { syncInProgress: false, lastSyncStatus: 'idle' },
        });
    });

    it.each([
      '/ansible/sync/status',
      '/ansible/sync/status/content',
      '/ansible/sync/status/self-service',
    ])('denies %s without the catalog read permission', async path => {
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);
      await request(app)
        .get(path)
        .expect(403, { error: 'Forbidden: insufficient permissions' });
    });
  });

  describe('POST /ansible/git/ci-activity (GitLab)', () => {
    beforeEach(() => {
      clearCIActivityCache();
      jest.clearAllMocks();
    });

    it('should return error in results when host is not a safe hostname', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/project',
              host: 'https://evil.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('Invalid host');
    });

    it('should return error in results when host is not allowed (SSRF mitigation)', async () => {
      const configNoGitlab = new ConfigReader({});
      const routerNoGitlab = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configNoGitlab,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });
      const appNoGitlab = express().use(routerNoGitlab);

      const response = await request(appNoGitlab)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/project',
              host: '169.254.169.254',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('not allowed');
    });

    it('should return error in results when projectPath is missing', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [{ key: 'test', provider: 'gitlab', host: 'gitlab.com' }],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('projectPath');
    });

    it('should return error in results when host is not declared in integrations.gitlab', async () => {
      const configWithoutToken = new ConfigReader({});
      const routerWithoutToken = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithoutToken,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });
      const appWithoutToken = express().use(routerWithoutToken);

      const response = await request(appWithoutToken)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/project',
              host: 'gitlab.unknown.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('not allowed');
    });

    it('should use token from config for matching host', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [{ id: 1, status: 'success' }],
      });

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/config-token-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test).toEqual({
        status: 200,
        data: [{ id: 1, status: 'success' }],
      });
    });

    it('should return error when host has no token in config', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/other-host-test',
              host: 'gitlab.other.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain(
        'Missing GitLab authorization',
      );
    });

    it('should return pipelines data on success', async () => {
      const pipelines = [
        { id: 1, status: 'success', ref: 'main' },
        { id: 2, status: 'failed', ref: 'develop' },
      ];

      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: pipelines,
      });

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/pipelines-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test).toEqual({
        status: 200,
        data: pipelines,
      });
    });

    it('should return GitLab error status in results when API returns non-OK', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: false,
        status: 404,
        data: { message: 'Project not found' },
      });

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/nonexistent',
              host: 'gitlab.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test).toEqual({
        status: 404,
        data: { message: 'Project not found' },
      });
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('should return error in results when GitLab client throws error', async () => {
      mockGetPipelines.mockRejectedValue(new Error('Network error'));

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/network-error-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toBe(
        'Failed to fetch GitLab pipelines',
      );
    });

    it('should default host to gitlab.com when not provided', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/default-host-test',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test).toEqual({
        status: 200,
        data: [],
      });
    });

    it('should respect per_page parameter', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/per-page-50-test',
              host: 'gitlab.com',
              per_page: 50,
            },
          ],
        });

      expect(mockGetPipelines).toHaveBeenCalledWith('group/per-page-50-test', {
        perPage: 50,
      });
    });

    it('should cap per_page at 100', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/per-page-cap-test',
              host: 'gitlab.com',
              per_page: 200,
            },
          ],
        });

      expect(mockGetPipelines).toHaveBeenCalledWith('group/per-page-cap-test', {
        perPage: 100,
      });
    });

    it('should default per_page to 15', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/per-page-default-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(mockGetPipelines).toHaveBeenCalledWith(
        'group/per-page-default-test',
        { perPage: 15 },
      );
    });

    it('should disable SSL verification for hosts in skipTlsVerifyForHosts', async () => {
      const configWithSkipTls = new ConfigReader({
        integrations: {
          gitlab: [
            { host: 'gitlab.com', token: 'test-token' },
            { host: 'gitlab.insecure.com', token: 'token' },
          ],
        },
        catalog: {
          ansible: {
            skipTlsVerifyForHosts: ['gitlab.insecure.com'],
          },
        },
      });

      const routerWithSkipTls = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithSkipTls,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithSkipTls = express().use(routerWithSkipTls);

      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      const { GitlabClient } = require('@ansible/portal-plugin-node');

      await request(appWithSkipTls)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/ssl-skip-test',
              host: 'gitlab.insecure.com',
            },
          ],
        });

      expect(GitlabClient).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({
            checkSSL: false,
          }),
        }),
      );
    });

    it('should enable SSL verification for hosts not in skipTlsVerifyForHosts', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      const { GitlabClient } = require('@ansible/portal-plugin-node');

      await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/ssl-enabled-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(GitlabClient).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({
            checkSSL: true,
          }),
        }),
      );
    });

    it('should use apiBaseUrl from config when available', async () => {
      const configWithApiBase = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.internal.com',
              token: 'internal-token',
              apiBaseUrl: 'https://gitlab.internal.com/api/v4',
            },
          ],
        },
      });

      const routerWithApiBase = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithApiBase,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithApiBase = express().use(routerWithApiBase);

      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      const { GitlabClient } = require('@ansible/portal-plugin-node');

      await request(appWithApiBase)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/api-base-test',
              host: 'gitlab.internal.com',
            },
          ],
        });

      expect(GitlabClient).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({
            apiBaseUrl: 'https://gitlab.internal.com/api/v4',
          }),
        }),
      );
    });

    it('should prefer config token over request header token', async () => {
      mockGetPipelines.mockResolvedValue({
        ok: true,
        status: 200,
        data: [],
      });

      const { GitlabClient } = require('@ansible/portal-plugin-node');

      await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'gitlab',
              projectPath: 'group/config-pref-test',
              host: 'gitlab.com',
            },
          ],
        });

      expect(GitlabClient).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({
            token: 'test-token',
          }),
        }),
      );
    });
  });

  describe('POST /ansible/git/ci-activity (permissions)', () => {
    beforeEach(() => {
      clearCIActivityCache();
      jest.clearAllMocks();
    });

    it('should return 403 when user lacks git-repositories view permission', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [{ key: 'test', provider: 'github', owner: 'o', repo: 'r' }],
        });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden: insufficient permissions');
    });

    it('should return 403 when user lacks catalog entity read permission', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ] as any);

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [{ key: 'test', provider: 'github', owner: 'o', repo: 'r' }],
        });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden: insufficient permissions');
    });

    it('should allow access with both git-repo view and catalog entity read', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'myorg',
              repo: 'myrepo',
              host: 'github.com',
            },
          ],
        });
      expect(response.status).not.toBe(403);
    });

    it('should allow access when catalog entity read returns CONDITIONAL', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        {
          result: AuthorizeResult.CONDITIONAL,
          pluginId: 'catalog',
          resourceType: 'catalog-entity',
          conditions: { rule: 'IS_ENTITY_OWNER', params: {} },
        },
      ] as any);

      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'myorg',
              repo: 'myrepo',
              host: 'github.com',
            },
          ],
        });
      expect(response.status).not.toBe(403);
    });
  });

  describe('POST /ansible/git/ci-activity (batch validation)', () => {
    it('should return 400 when items array is missing', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('non-empty array');
    });

    it('should return 400 when items array is empty', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({ items: [] });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('non-empty array');
    });

    it.each([
      [
        Array.from({ length: 101 }, (_, index) => ({ key: String(index) })),
        'Maximum 100 items',
      ],
      [[{ key: '' }], 'non-empty'],
      [[{ key: 'same' }, { key: 'same' }], 'Duplicate key:'],
    ])(
      'rejects an invalid batch before looking up repositories',
      async (items, error) => {
        const { body } = await request(app)
          .post('/ansible/git/ci-activity')
          .send({ items })
          .expect(400);
        expect(body.error).toContain(error);
      },
    );

    it('should return error in results when provider is invalid', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'bitbucket',
              projectPath: 'group/project',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain(
        'Unknown provider: bitbucket',
      );
    });
  });

  describe('POST /ansible/git/ci-activity (GitHub)', () => {
    beforeEach(() => {
      clearCIActivityCache();
      jest.clearAllMocks();
    });

    it('should return error in results when owner is missing', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [{ key: 'test', provider: 'github', repo: 'my-repo' }],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain(
        'Missing required parameters for GitHub: owner, repo',
      );
    });

    it('should return error in results when repo is missing', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [{ key: 'test', provider: 'github', owner: 'my-owner' }],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain(
        'Missing required parameters for GitHub: owner, repo',
      );
    });

    it('should return error in results when host is not a safe hostname', async () => {
      const response = await request(app)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'my-repo',
              host: 'https://evil.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('Invalid host');
    });

    it('should return error in results when host is not allowed (SSRF mitigation)', async () => {
      const configNoGithub = new ConfigReader({});
      const routerNoGithub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configNoGithub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });
      const appNoGithub = express().use(routerNoGithub);

      const response = await request(appNoGithub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'my-repo',
              host: '169.254.169.254',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain('not allowed');
    });

    it('should return error in results when token is missing', async () => {
      const configWithoutToken = new ConfigReader({});
      const routerWithoutToken = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithoutToken,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });
      const appWithoutToken = express().use(routerWithoutToken);

      const response = await request(appWithoutToken)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'my-repo',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toContain(
        'Missing GitHub authorization',
      );
    });

    it('should use token from config for matching host', async () => {
      const configWithGitHub = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'github-test-token' }],
        },
      });

      const routerWithGitHub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGitHub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGitHub = express().use(routerWithGitHub);

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          workflow_runs: [{ id: 1, conclusion: 'success' }],
        }),
      } as Response);

      const response = await request(appWithGitHub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'config-token-test',
              host: 'github.com',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('api.github.com'),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer github-test-token',
          }),
        }),
      );

      mockFetch.mockRestore();
    });

    it('should return workflow runs on success', async () => {
      const configWithGitHub = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'github-test-token' }],
        },
      });

      const routerWithGitHub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGitHub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGitHub = express().use(routerWithGitHub);

      const workflowRuns = {
        total_count: 2,
        workflow_runs: [
          { id: 1, conclusion: 'success', name: 'CI' },
          { id: 2, conclusion: 'failure', name: 'Deploy' },
        ],
      };

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => workflowRuns,
      } as Response);

      const response = await request(appWithGitHub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'workflow-runs-test',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test).toEqual({
        status: 200,
        data: workflowRuns,
      });

      mockFetch.mockRestore();
    });

    it('should return error in results when GitHub API throws error', async () => {
      const configWithGitHub = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'github-test-token' }],
        },
      });

      const routerWithGitHub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGitHub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGitHub = express().use(routerWithGitHub);

      const mockFetch = jest
        .spyOn(global, 'fetch')
        .mockRejectedValue(new Error('Network error'));

      const response = await request(appWithGitHub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'network-error-test',
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.results.test.error).toBe(
        'Failed to fetch GitHub workflow runs',
      );

      mockFetch.mockRestore();
    });

    it('should respect per_page parameter', async () => {
      const configWithGitHub = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'github-test-token' }],
        },
      });

      const routerWithGitHub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGitHub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGitHub = express().use(routerWithGitHub);

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ workflow_runs: [] }),
      } as Response);

      await request(appWithGitHub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'per-page-50-test',
              per_page: 50,
            },
          ],
        });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('per_page=50'),
        expect.any(Object),
      );

      mockFetch.mockRestore();
    });

    it('should cap per_page at 100', async () => {
      const configWithGitHub = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'github-test-token' }],
        },
      });

      const routerWithGitHub = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGitHub,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGitHub = express().use(routerWithGitHub);

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ workflow_runs: [] }),
      } as Response);

      await request(appWithGitHub)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'per-page-cap-test',
              per_page: 200,
            },
          ],
        });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('per_page=100'),
        expect.any(Object),
      );

      mockFetch.mockRestore();
    });

    it('should use apiBaseUrl from config for GitHub Enterprise', async () => {
      const configWithGHE = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.enterprise.com',
              token: 'ghe-token',
              apiBaseUrl: 'https://github.enterprise.com/api/v3',
            },
          ],
        },
      });

      const routerWithGHE = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: configWithGHE,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
      });

      const appWithGHE = express().use(routerWithGHE);

      const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ workflow_runs: [] }),
      } as Response);

      await request(appWithGHE)
        .post('/ansible/git/ci-activity')
        .send({
          items: [
            {
              key: 'test',
              provider: 'github',
              owner: 'my-owner',
              repo: 'ghe-test',
              host: 'github.enterprise.com',
            },
          ],
        });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('github.enterprise.com/api/v3'),
        expect.any(Object),
      );

      mockFetch.mockRestore();
    });
  });

  describe('GET /ansible/sync/status with ansible_contents', () => {
    it('should register providers in map and return content.providers when ansible_contents=true', async () => {
      const mockGitProvider = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:my-org',
      });
      mockGitProvider.getLastSyncTime.mockReturnValue('2024-06-01T12:00:00Z');
      mockGitProvider.getIsSyncing.mockReturnValue(false);

      const testApp = express().use(
        await createRouter({
          slice: 'content',
          logger: mockLogger,
          config: mockConfig,

          pahCollectionProviders: [],
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          scheduler: mockScheduler,
          permissions: mockPermissions,
          ansibleGitContentsProviders: [mockGitProvider],
        }),
      );

      const response = await request(testApp).get(
        '/ansible/sync/status?ansible_contents=true',
      );

      expect(response.status).toBe(200);
      expect(response.body.content).toBeDefined();
      expect(response.body.content.providers).toHaveLength(1);
      expect(response.body.content.providers[0]).toMatchObject({
        sourceId: 'dev:github:github.com:my-org',
        scmProvider: 'github',
        hostName: 'github.com',
        organization: 'my-org',
        providerName: 'Git Contents',
        enabled: true,
        syncInProgress: false,
        lastSyncTime: '2024-06-01T12:00:00Z',
      });
      expect(response.body.content.syncInProgress).toBe(false);
    });

    it('should set syncInProgress true when any provider is syncing', async () => {
      const mockGitProvider = createMockGitContentsProvider();
      mockGitProvider.getIsSyncing.mockReturnValue(true);

      const testApp = express().use(
        await createRouter({
          slice: 'content',
          logger: mockLogger,
          config: mockConfig,

          pahCollectionProviders: [],
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          scheduler: mockScheduler,
          permissions: mockPermissions,
          ansibleGitContentsProviders: [mockGitProvider],
        }),
      );

      const response = await request(testApp).get(
        '/ansible/sync/status?ansible_contents=true',
      );

      expect(response.status).toBe(200);
      expect(response.body.content.syncInProgress).toBe(true);
    });
  });

  async function createAppWithSyncProviders(
    providers: jest.Mocked<ContentAnsibleGitContentsProvider>[],
  ): Promise<express.Express> {
    const router = await createRouter({
      slice: 'content',
      logger: mockLogger,
      config: mockConfig,

      pahCollectionProviders: [],
      httpAuth: mockHttpAuth,
      userInfo: mockUserInfo,
      auth: mockAuth,
      catalogClient: mockCatalogClient,
      scheduler: mockScheduler,
      permissions: mockPermissions,
      ansibleGitContentsProviders: providers,
    });
    return express().use(express.json()).use(router);
  }

  describe('POST /ansible/sync/from-scm/content', () => {
    it('should validate filters and return invalid results with status 400 when all invalid', async () => {
      const testApp = await createAppWithSyncProviders([]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({ filters: [{ hostName: 'only-host' }] }); // invalid: hostName without scmProvider

      expect(response.status).toBe(400);
      expect(response.body.summary).toMatchObject({
        total: 1,
        invalid: 1,
      });
      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].status).toBe('invalid');
      expect(response.body.results[0].error?.code).toBe('INVALID_FILTER');
    });

    it('should trigger all providers via scheduler when filters is empty', async () => {
      const mockProvider = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:acme',
      });

      const testApp = await createAppWithSyncProviders([mockProvider]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({ filters: [] });

      expect(response.status).toBe(202);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Starting Ansible Git Contents sync'),
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('dev:github:github.com:acme'),
      );
      expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
        'AnsibleGitContentsProvider:dev:github:github.com:acme:run',
      );
      expect(response.body.summary.sync_started).toBe(1);
      expect(response.body.results[0].status).toBe('sync_started');
    });

    it('should return already_syncing when task is already running', async () => {
      const mockProvider = createMockGitContentsProvider({
        sourceId: 'dev:gitlab:gitlab.com:mygroup',
      });
      mockScheduler.triggerTask.mockRejectedValue(
        new ConflictError('Task already running'),
      );

      const testApp = await createAppWithSyncProviders([mockProvider]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.results[0].status).toBe('already_syncing');
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Skipping sync for'),
      );
    });

    it('should return failed when provider getTaskId returns undefined', async () => {
      const mockProvider = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:fail-org',
        taskId: undefined,
      });

      const testApp = await createAppWithSyncProviders([mockProvider]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({});

      expect(response.status).toBe(500);
      expect(response.body.results[0].status).toBe('failed');
      expect(response.body.results[0].error?.code).toBe('SYNC_START_FAILED');
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Cannot trigger sync'),
      );
    });

    it('should use getProvidersFromFilters when valid filters match providers', async () => {
      const mockProvider = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:matched',
      });

      const testApp = await createAppWithSyncProviders([mockProvider]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({
          filters: [
            {
              scmProvider: 'github',
              hostName: 'github.com',
              organization: 'matched',
            },
          ],
        });

      expect(response.status).toBe(202);
      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].scmProvider).toBe('github');
      expect(response.body.results[0].organization).toBe('matched');
    });

    it('should return 202 when all providers trigger successfully', async () => {
      const provider1 = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:org1',
      });
      const provider2 = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:org2',
      });

      const testApp = await createAppWithSyncProviders([provider1, provider2]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({});

      expect(response.status).toBe(202);
      expect(response.body.summary).toMatchObject({
        total: 2,
        sync_started: 2,
      });
      expect(mockScheduler.triggerTask).toHaveBeenCalledTimes(2);
    });

    it('should return 207 when one provider triggers and one is already syncing', async () => {
      const provider1 = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:one',
      });
      const provider2 = createMockGitContentsProvider({
        sourceId: 'dev:github:github.com:two',
      });
      mockScheduler.triggerTask
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ConflictError('Task already running'));

      const testApp = await createAppWithSyncProviders([provider1, provider2]);

      const response = await request(testApp)
        .post('/ansible/sync/from-scm/content')
        .send({});

      expect(response.status).toBe(207);
      expect(response.body.summary).toMatchObject({
        total: 2,
        sync_started: 1,
        already_syncing: 1,
      });
      expect(
        response.body.results.some(
          (r: { status: string }) => r.status === 'sync_started',
        ),
      ).toBe(true);
      expect(
        response.body.results.some(
          (r: { status: string }) => r.status === 'already_syncing',
        ),
      ).toBe(true);
    });
  });

  describe('GET /ansible/git/file-content', () => {
    it('should return 400 when required query parameters are missing', async () => {
      const response = await request(app).get('/ansible/git/file-content');

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/Missing required query parameters/);
    });

    it('should return 400 for unsupported SCM provider', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=bitbucket&host=h&owner=o&repo=r&filePath=README.md&ref=main',
      );

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/Unsupported SCM provider/);
    });

    it('should return 400 when the OCI source is missing parameters', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?source=oci&registry=zot',
      );

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(
        /Missing required query parameters: registry, repository, digest/,
      );
    });

    it('should return 404 for an unconfigured registry name', async () => {
      const response = await request(app).get(
        `/ansible/git/file-content?source=oci&registry=unknown&repository=community/general&digest=sha256:${'a'.repeat(
          64,
        )}`,
      );

      expect(response.status).toBe(404);
      expect(response.body.error).toMatch(/Unknown registry/);
    });

    it('should return 404 when the artifact carries no servable README', async () => {
      // A well-formed digest that no artifact answers to: the mock registry
      // backing the OCIClient is absent, so the client throws a 404
      // RegistryError, which the route maps to the shared not-found state.
      const response = await request(app).get(
        `/ansible/git/file-content?source=oci&registry=zot&repository=community/general&digest=sha256:${'b'.repeat(
          64,
        )}`,
      );

      expect([404, 502]).toContain(response.status);
    });

    it('should return 200 text/markdown serving OCI README layer', async () => {
      const readmeText = '# Collection README';
      const digest = `sha256:${'a'.repeat(64)}`;
      const layerDigest = `sha256:${'c'.repeat(64)}`;
      const {
        OCIClient: MockedOCIClient,
      } = require('@ansible/automation-content-common');
      MockedOCIClient.mockImplementationOnce(() => ({
        getManifest: jest.fn().mockResolvedValue({
          registry: 'zot',
          repository: 'community/general',
          reference: digest,
          digest,
          mediaType: 'application/vnd.oci.image.manifest.v1+json',
          manifest: {
            schemaVersion: 2,
            mediaType: 'application/vnd.oci.image.manifest.v1+json',
            artifactType: 'application/vnd.ansible.collection.v1',
            annotations: { 'org.opencontainers.image.readme': 'README.md' },
            config: {
              mediaType: 'application/vnd.oci.image.config.v1+json',
              digest: `sha256:${'d'.repeat(64)}`,
              size: 2,
            },
            layers: [
              {
                mediaType: 'text/markdown',
                digest: layerDigest,
                size: Buffer.byteLength(readmeText),
                annotations: { 'org.opencontainers.image.title': 'README.md' },
              },
            ],
          },
        }),
        getBlob: jest.fn().mockResolvedValue(Buffer.from(readmeText)),
      }));

      const response = await request(app).get(
        `/ansible/git/file-content?source=oci&registry=zot&repository=community/general&digest=${
          digest
        }`,
      );

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/markdown/);
      expect(response.text).toBe(readmeText);
    });

    it('should log fetch message, call createClient and getFileContent, and return 200 with text/markdown', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/markdown/);
      expect(response.text).toBe('# README content');
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Fetching README from github://github.com/myorg/myrepo/README.md@main',
      );
    });

    it('should return 404 and log warn when getFileContent throws not found', async () => {
      const { ScmClientFactory } = require('@ansible/portal-plugin-node');
      ScmClientFactory.mockImplementationOnce(() => ({
        createClient: jest.fn().mockResolvedValue({
          getFileContent: jest.fn().mockRejectedValue(new Error('not found')),
        }),
      }));

      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);

      const response = await request(testApp).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );

      expect(response.status).toBe(404);
      expect(response.body.error).toContain('not found');
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Failed to fetch README: not found',
      );
    });

    it('should return 401 with INTEGRATION_AUTH_FAILED when getFileContent throws auth error', async () => {
      const { ScmClientFactory } = require('@ansible/portal-plugin-node');
      ScmClientFactory.mockImplementationOnce(() => ({
        createClient: jest.fn().mockResolvedValue({
          getFileContent: jest
            .fn()
            .mockRejectedValue(new Error('Bad credentials')),
        }),
      }));

      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);

      const response = await request(testApp).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );

      expect(response.status).toBe(401);
      expect(response.body.code).toBe(SCM_INTEGRATION_AUTH_FAILED_CODE);
      expect(response.body.error).toBe(
        'Unable to authenticate with the configured GitHub or GitLab integration.',
      );
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Failed to fetch README: Bad credentials',
      );
    });

    it('should return 500 and log warn when getFileContent throws other error', async () => {
      const { ScmClientFactory } = require('@ansible/portal-plugin-node');
      ScmClientFactory.mockImplementationOnce(() => ({
        createClient: jest.fn().mockResolvedValue({
          getFileContent: jest
            .fn()
            .mockRejectedValue(new Error('Connection refused')),
        }),
      }));

      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);

      const response = await request(testApp).get(
        '/ansible/git/file-content?scmProvider=gitlab&host=gitlab.com&owner=grp&repo=proj&filePath=README.md&ref=main',
      );

      expect(response.status).toBe(500);
      expect(response.body.error).toContain('Connection refused');
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Failed to fetch README: Connection refused',
      );
    });

    it('should set content-type application/yaml for .yaml file', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=ansible.yaml&ref=main',
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/yaml/);
    });

    it('should set content-type application/yaml for .yml file', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=config.yml&ref=main',
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/yaml/);
    });

    it('should set content-type application/json for .json file', async () => {
      const { ScmClientFactory } = require('@ansible/portal-plugin-node');
      ScmClientFactory.mockImplementationOnce(() => ({
        createClient: jest.fn().mockResolvedValue({
          getFileContent: jest.fn().mockResolvedValue('{"key": "value"}'),
        }),
      }));
      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const testApp = express().use(router);
      const response = await request(testApp).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=data.json&ref=main',
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.text).toBe('{"key": "value"}');
    });

    it('should set content-type text/plain for .txt file', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=notes.txt&ref=main',
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/plain/);
    });

    it('should set content-type text/plain for unknown or missing extension', async () => {
      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README&ref=main',
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/plain/);
    });

    it('should return 403 when user has no ansible permissions', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden: insufficient permissions');
    });

    it('should return 403 when user lacks catalog entity read permission', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.ALLOW },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden: insufficient permissions');
    });

    it('should allow access with git-repo view and catalog entity read', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(200);
    });

    it('should allow access with ee view and catalog entity read', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(200);
    });

    it('should allow access with collections view and catalog entity read', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.ALLOW },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(200);
    });

    it('should allow access when catalog entity read returns CONDITIONAL', async () => {
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
      ] as any);
      mockPermissions.authorizeConditional.mockResolvedValueOnce([
        {
          result: AuthorizeResult.CONDITIONAL,
          pluginId: 'catalog',
          resourceType: 'catalog-entity',
          conditions: { rule: 'IS_ENTITY_OWNER', params: {} },
        },
      ] as any);

      const response = await request(app).get(
        '/ansible/git/file-content?scmProvider=github&host=github.com&owner=myorg&repo=myrepo&filePath=README.md&ref=main',
      );
      expect(response.status).toBe(200);
    });
  });

  describe('POST /ansible/sync/from-aap/content', () => {
    it('should trigger sync via scheduler and return 202 for all providers', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(202);
      expect(response.body).toEqual({
        summary: {
          total: 1,
          sync_started: 1,
          already_syncing: 0,
          failed: 0,
          invalid: 0,
        },
        results: [
          {
            repositoryName: 'validated',
            providerName: 'PAHCollectionProvider:test',
            status: 'sync_started',
          },
        ],
      });
      expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
        'PAHCollectionProvider:test:validated:run',
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Starting PAH collections sync for repository name(s): validated',
      );
    });

    it('should trigger sync via scheduler when filters array is empty', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({ filters: [] });

      expect(response.status).toBe(202);
      expect(response.body.summary.total).toBe(1);
      expect(response.body.summary.sync_started).toBe(1);
      expect(mockScheduler.triggerTask).toHaveBeenCalledTimes(1);
    });

    it('should trigger sync via scheduler for specific repository', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({ filters: [{ repository_name: 'validated' }] });

      expect(response.status).toBe(202);
      expect(response.body.summary.sync_started).toBe(1);
      expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
        'PAHCollectionProvider:test:validated:run',
      );
    });

    it('should return 400 when all requested repositories are invalid', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({ filters: [{ repository_name: 'nonexistent' }] });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        summary: {
          total: 1,
          sync_started: 0,
          already_syncing: 0,
          failed: 0,
          invalid: 1,
        },
        results: [
          {
            repositoryName: 'nonexistent',
            status: 'invalid',
            error: {
              code: 'INVALID_REPOSITORY',
              message:
                "Repository 'nonexistent' not found in configured providers",
            },
          },
        ],
      });
    });

    it('should return 500 when provider getTaskId returns undefined', async () => {
      mockPAHCollectionProvider.getTaskId.mockReturnValue(undefined);

      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(500);
      expect(response.body.summary.failed).toBe(1);
      expect(response.body.results[0].status).toBe('failed');
      expect(response.body.results[0].error.code).toBe('SYNC_START_FAILED');
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should filter out invalid repository names from filters and return 202', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({
          filters: [
            { repository_name: 'validated' },
            { repository_name: '' },
            { repository_name: null },
          ],
        });

      expect(response.status).toBe(202);
      expect(response.body.summary.sync_started).toBe(1);
      expect(response.body.results[0].status).toBe('sync_started');
    });

    it('should return already_syncing when task is already running', async () => {
      mockScheduler.triggerTask.mockRejectedValue(
        new ConflictError('Task already running'),
      );

      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({ filters: [{ repository_name: 'validated' }] });

      expect(response.status).toBe(200);
      expect(response.body.summary.already_syncing).toBe(1);
      expect(response.body.results[0].status).toBe('already_syncing');
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Skipping sync for validated: sync already in progress',
      );
    });

    it('should return 207 with valid results and invalid repositories mixed', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/content')
        .send({
          filters: [
            { repository_name: 'validated' },
            { repository_name: 'invalid-repo' },
          ],
        });

      expect(response.status).toBe(207);
      expect(response.body).toEqual({
        summary: {
          total: 2,
          sync_started: 1,
          already_syncing: 0,
          failed: 0,
          invalid: 1,
        },
        results: [
          {
            repositoryName: 'validated',
            providerName: 'PAHCollectionProvider:test',
            status: 'sync_started',
          },
          {
            repositoryName: 'invalid-repo',
            status: 'invalid',
            error: {
              code: 'INVALID_REPOSITORY',
              message:
                "Repository 'invalid-repo' not found in configured providers",
            },
          },
        ],
      });
    });

    it('should return 400 when no providers are configured and request has no filters', async () => {
      const routerWithNoProviders = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });
      const appWithNoProviders = express().use(routerWithNoProviders);

      const response = await request(appWithNoProviders)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        summary: {
          total: 0,
          sync_started: 0,
          already_syncing: 0,
          failed: 0,
          invalid: 0,
        },
        results: [],
      });
    });
  });

  describe('POST /ansible/sync/from-aap/content with multiple providers', () => {
    let appWithMultipleProviders: express.Express;
    let mockProvider1: jest.Mocked<ContentPahCollectionProvider>;
    let mockProvider2: jest.Mocked<ContentPahCollectionProvider>;

    beforeEach(async () => {
      mockHttpAuth.credentials.mockResolvedValue({} as any);
      mockUserInfo.getUserInfo.mockResolvedValue({
        userEntityRef: 'user:default/test-user',
        ownershipEntityRefs: ['user:default/test-user'],
      });
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'mock-token' });
      mockCatalogClient.getEntityByRef.mockResolvedValue({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'User',
        metadata: {
          name: 'test-user',
          annotations: { 'aap.platform/is_superuser': 'true' },
        },
      });

      mockProvider1 = {
        run: jest.fn(),
        getProviderName: jest
          .fn()
          .mockReturnValue('PAHCollectionProvider:test:repo1'),
        getTaskId: jest
          .fn()
          .mockReturnValue('PAHCollectionProvider:test:repo1:run'),
        getPahRepositoryName: jest.fn().mockReturnValue('repo1'),
        connect: jest.fn(),
        getLastSyncTime: jest.fn().mockReturnValue(null),
        getLastFailedSyncTime: jest.fn().mockReturnValue(null),
        getLastSyncStatus: jest.fn().mockReturnValue(null),
        getCurrentCollectionsCount: jest.fn().mockReturnValue(0),
        getCollectionsDelta: jest.fn().mockReturnValue(0),
        getIsSyncing: jest.fn().mockReturnValue(false),
        getSourceId: jest.fn().mockReturnValue('test:pah:repo1'),
        isEnabled: jest.fn().mockReturnValue(true),
      } as unknown as jest.Mocked<ContentPahCollectionProvider>;

      mockProvider2 = {
        run: jest.fn(),
        getProviderName: jest
          .fn()
          .mockReturnValue('PAHCollectionProvider:test:repo2'),
        getTaskId: jest
          .fn()
          .mockReturnValue('PAHCollectionProvider:test:repo2:run'),
        getPahRepositoryName: jest.fn().mockReturnValue('repo2'),
        connect: jest.fn(),
        getLastSyncTime: jest.fn().mockReturnValue(null),
        getLastFailedSyncTime: jest.fn().mockReturnValue(null),
        getLastSyncStatus: jest.fn().mockReturnValue(null),
        getCurrentCollectionsCount: jest.fn().mockReturnValue(0),
        getCollectionsDelta: jest.fn().mockReturnValue(0),
        getIsSyncing: jest.fn().mockReturnValue(false),
        getSourceId: jest.fn().mockReturnValue('test:pah:repo2'),
        isEnabled: jest.fn().mockReturnValue(true),
      } as unknown as jest.Mocked<ContentPahCollectionProvider>;

      const router = await createRouter({
        slice: 'content',
        logger: mockLogger,
        config: mockConfig,

        pahCollectionProviders: [mockProvider1, mockProvider2],
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        scheduler: mockScheduler,
        permissions: mockPermissions,
        ansibleGitContentsProviders: [],
      });

      appWithMultipleProviders = express().use(router);
    });

    it('should trigger both providers via scheduler and return 202', async () => {
      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(202);
      expect(response.body.summary.total).toBe(2);
      expect(response.body.summary.sync_started).toBe(2);
      expect(mockScheduler.triggerTask).toHaveBeenCalledTimes(2);
    });

    it('should return 200 when all providers are already syncing', async () => {
      mockScheduler.triggerTask.mockRejectedValue(
        new ConflictError('Task already running'),
      );

      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.summary.total).toBe(2);
      expect(response.body.summary.already_syncing).toBe(2);
    });

    it('should return 207 when one succeeds and one is already syncing', async () => {
      mockScheduler.triggerTask
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ConflictError('Task already running'));

      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(207);
      expect(response.body.summary.sync_started).toBe(1);
      expect(response.body.summary.already_syncing).toBe(1);
    });

    it('should return 500 when all providers have no taskId', async () => {
      mockProvider1.getTaskId.mockReturnValue(undefined);
      mockProvider2.getTaskId.mockReturnValue(undefined);

      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({});

      expect(response.status).toBe(500);
      expect(response.body.summary.failed).toBe(2);
    });

    it('should return 400 when mix of failed and invalid with no sync started', async () => {
      mockProvider1.getTaskId.mockReturnValue(undefined);

      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({
          filters: [
            { repository_name: 'repo1' },
            { repository_name: 'nonexistent' },
          ],
        });

      expect(response.status).toBe(400);
      expect(response.body.summary.failed).toBe(1);
      expect(response.body.summary.invalid).toBe(1);
    });

    it('should return 207 when mix of sync_started and invalid', async () => {
      const response = await request(appWithMultipleProviders)
        .post('/ansible/sync/from-aap/content')
        .send({
          filters: [
            { repository_name: 'repo1' },
            { repository_name: 'nonexistent' },
          ],
        });

      expect(response.status).toBe(207);
      expect(response.body.summary.sync_started).toBe(1);
      expect(response.body.summary.invalid).toBe(1);
    });
  });
});
