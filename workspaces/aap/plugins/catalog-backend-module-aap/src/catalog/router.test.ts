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

import express from 'express';
import { SyncOperations } from './providers/SyncOperations';
import request from 'supertest';
import { createRouter, type AapRouterOptions } from './router';
import { PortalCatalogStatusSources } from '@ansible/portal-plugin-node';
import type { AAPEntityProvider } from './providers/AAPEntityProvider';
import type { AAPJobTemplateProvider } from './providers/AAPJobTemplateProvider';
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
import type { IUserProvisioner } from '@ansible/aap-node';

describe('createRouter', () => {
  let app: express.Express;
  let statusSources: PortalCatalogStatusSources;
  let mockLogger: jest.Mocked<LoggerService>;
  let mockScheduler: jest.Mocked<SchedulerService>;
  let mockAAPEntityProvider: jest.Mocked<AAPEntityProvider>;
  let mockJobTemplateProvider: jest.Mocked<AAPJobTemplateProvider>;
  let mockHttpAuth: jest.Mocked<HttpAuthService>;
  let mockUserInfo: jest.Mocked<UserInfoService>;
  let mockAuth: jest.Mocked<AuthService>;
  let mockCatalogClient: jest.Mocked<CatalogClient>;
  let mockPermissions: jest.Mocked<PermissionsService>;
  let mockUserProvisioner: jest.Mocked<IUserProvisioner>;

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
      getSyncOperations: jest.fn().mockReturnValue(new SyncOperations()),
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
      getSyncOperations: jest.fn().mockReturnValue(new SyncOperations()),
    } as unknown as jest.Mocked<AAPJobTemplateProvider>;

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

    mockUserProvisioner = {
      createUser: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<IUserProvisioner>;

    statusSources = new PortalCatalogStatusSources();
    const router = await createRouter({
      slice: 'aap',
      includeLegacyStatusRoute: true,
      statusSources,
      logger: mockLogger,
      config: mockConfig,
      scheduler: mockScheduler,
      aapEntityProvider: mockAAPEntityProvider,
      jobTemplateProvider: mockJobTemplateProvider,
      httpAuth: mockHttpAuth,
      userInfo: mockUserInfo,
      auth: mockAuth,
      catalogClient: mockCatalogClient,
      permissions: mockPermissions,
      userProvisioner: mockUserProvisioner,
    });

    app = express().use(router);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /aap/create_user', () => {
    it('should provision user and return 200', async () => {
      const response = await request(app)
        .post('/aap/create_user')
        .send({ username: 'jdoe', userID: 42 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        user: 'jdoe',
        created: true,
      });
      expect(mockUserProvisioner.createUser).toHaveBeenCalledWith('jdoe', 42);
    });

    it('rejects a missing request body', async () => {
      const response = await request(app).post('/aap/create_user');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'username is required' });
      expect(mockUserProvisioner.createUser).not.toHaveBeenCalled();
    });

    it('returns a generic error when provisioning fails', async () => {
      mockUserProvisioner.createUser.mockRejectedValueOnce(
        new Error('Internal provisioning failure'),
      );

      const response = await request(app)
        .post('/aap/create_user')
        .send({ username: 'jdoe', userID: 42 });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: 'AAP user provisioning failed' });
    });

    it('rejects a multiline username before provisioning', async () => {
      const response = await request(app)
        .post('/aap/create_user')
        .send({ username: 'first\nlast', userID: 42 });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'username contains invalid characters',
      });
      expect(mockUserProvisioner.createUser).not.toHaveBeenCalled();
    });
  });

  describe('POST /ansible/sync/from-aap/orgs_users_teams', () => {
    it('should trigger sync via scheduler and return 202', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send();

      expect(response.status).toBe(202);
      expect(response.body).toEqual({ status: 'sync_started' });
      expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
        'AapEntityProvider:test:run',
      );
    });

    it('should return 200 when sync is already in progress', async () => {
      mockScheduler.triggerTask.mockRejectedValueOnce(
        new ConflictError('Already running'),
      );

      const response = await request(app)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send();

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'already_syncing' });
    });

    it('should return 500 when provider is not initialized', async () => {
      mockAAPEntityProvider.getTaskId.mockReturnValueOnce(undefined);

      const response = await request(app)
        .post('/ansible/sync/from-aap/orgs_users_teams')
        .send();

      expect(response.status).toBe(500);
      expect(response.body.status).toBe('failed');
    });
  });

  describe('POST /ansible/sync/from-aap/job_templates', () => {
    it('should trigger sync via scheduler and return 202', async () => {
      const response = await request(app)
        .post('/ansible/sync/from-aap/job_templates')
        .send();

      expect(response.status).toBe(202);
      expect(response.body).toEqual({ status: 'sync_started' });
      expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
        'AAPJobTemplateProvider:test:run',
      );
    });

    it('should return 200 when sync is already in progress', async () => {
      mockScheduler.triggerTask.mockRejectedValueOnce(
        new ConflictError('Already running'),
      );

      const response = await request(app)
        .post('/ansible/sync/from-aap/job_templates')
        .send();

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'already_syncing' });
    });

    it('should return 500 when provider is not initialized', async () => {
      mockJobTemplateProvider.getTaskId.mockReturnValueOnce(undefined);

      const response = await request(app)
        .post('/ansible/sync/from-aap/job_templates')
        .send();

      expect(response.status).toBe(500);
      expect(response.body.status).toBe('failed');
    });
  });
  it('tracks an accepted request independently of an earlier scheduled run', async () => {
    const operations = mockJobTemplateProvider.getSyncOperations();
    operations.started();
    operations.completed('success');
    const id = 'manual-request-123456';
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', id)
      .expect(202, { status: 'sync_started', requestId: id });
    let response = await request(app)
      .get('/ansible/sync/status/aap')
      .expect(200);
    expect(response.body.aap.jobTemplates.operations[id]).toEqual({
      state: 'pending',
    });
    operations.started();
    operations.completed('failure');
    response = await request(app).get('/ansible/sync/status/aap').expect(200);
    expect(response.body.aap.jobTemplates.operations[id]).toEqual({
      state: 'failure',
      executionId: expect.any(String),
    });
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', id)
      .expect(200);
    expect(mockScheduler.triggerTask).toHaveBeenCalledTimes(1);
  });

  it('does not discard accepted work when triggering fails after execution starts', async () => {
    const operations = mockJobTemplateProvider.getSyncOperations();
    mockScheduler.triggerTask.mockImplementationOnce(async () => {
      operations.started();
      throw new Error('Trigger acknowledgement lost');
    });
    const id = 'accepted-request-123456';
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', id)
      .expect(202);
    operations.completed('failure');
    expect(operations.snapshot()[id].state).toBe('failure');
    expect(mockScheduler.triggerTask).toHaveBeenCalledTimes(1);
  });

  it('discards a rejected request that no execution has claimed', async () => {
    mockScheduler.triggerTask.mockRejectedValueOnce(
      new Error('Scheduling failed'),
    );
    const id = 'rejected-request-123456';
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', id)
      .expect(500);
    expect(
      mockJobTemplateProvider.getSyncOperations().snapshot()[id],
    ).toBeUndefined();
  });

  it('joins the active execution without triggering another run', async () => {
    const operations = mockJobTemplateProvider.getSyncOperations();
    operations.started();
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', 'join-request-123456')
      .expect(200);
    expect(mockScheduler.triggerTask).not.toHaveBeenCalled();
    operations.completed('success');
    expect(operations.snapshot()['join-request-123456'].state).toBe('success');
  });

  it('rejects malformed request IDs before scheduling', async () => {
    await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', 'bad/id')
      .expect(400);
    expect(mockScheduler.triggerTask).not.toHaveBeenCalled();
  });

  it('marks absent providers unavailable in jobs-only hosts', async () => {
    const jobsOnly = express().use(
      await createRouter({
        slice: 'aap',
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        jobTemplateProvider: mockJobTemplateProvider,
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        userProvisioner: { createUser: jest.fn().mockResolvedValue(true) },
      }),
    );
    const response = await request(jobsOnly)
      .get('/ansible/sync/status/aap')
      .expect(200);
    expect(response.body.aap.orgsUsersTeams).toMatchObject({
      configured: false,
      operations: {},
    });
    expect(response.body.aap.jobTemplates.configured).toBe(true);
    await request(jobsOnly)
      .post('/ansible/sync/from-aap/orgs_users_teams')
      .expect(404);
  });

  it('serves the AAP-only status and registers the split status source', async () => {
    const response = await request(app)
      .get('/ansible/sync/status/aap')
      .expect(200);

    expect(statusSources.get('aap.catalog-sync').getStatus()).toEqual(
      response.body.aap,
    );
    await request(app).get('/ansible/sync/status').expect(200, response.body);
  });

  it.each([
    '/ansible/sync/status/aap',
    '/ansible/sync/status?aap_entities=true',
  ])('denies status without the catalog read permission: %s', async path => {
    mockPermissions.authorizeConditional.mockResolvedValue([
      { result: AuthorizeResult.DENY },
    ]);
    const response = await request(app).get(path).expect(403);
    expect(response.body).toEqual({
      error: 'Forbidden: insufficient permissions',
    });
  });

  it.each([
    ['', true],
    ['?aap_entities=true', true],
    ['?aap_entities=true&ansible_contents=true', true],
    ['?ansible_contents=true', false],
    ['/?ansible_contents=true', false],
    ['/?aap_entities=true', true],
    ['/?aap_entities=false', false],
    ['?aap_entities=false', false],
  ])(
    'preserves legacy AAP-only status filtering: %s',
    async (query, includeAap) => {
      const canonical = await request(app)
        .get('/ansible/sync/status/aap')
        .expect(200);
      const response = await request(app)
        .get(`/ansible/sync/status${query}`)
        .expect(200);
      expect(response.body).toEqual(includeAap ? canonical.body : {});
    },
  );

  it.each(
    [undefined, true, false].flatMap(includeLegacyStatusRoute =>
      [false, true].map(
        withRegistry => [includeLegacyStatusRoute, withRegistry] as const,
      ),
    ),
  )(
    'honors custom legacy-route ownership %s (registry: %s)',
    async (includeLegacyStatusRoute, withRegistry) => {
      const custom = express().use(
        await createRouter({
          slice: 'aap',
          includeLegacyStatusRoute,
          statusSources: withRegistry
            ? new PortalCatalogStatusSources()
            : undefined,
          logger: mockLogger,
          config: mockConfig,
          scheduler: mockScheduler,
          aapEntityProvider: mockAAPEntityProvider,
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          permissions: mockPermissions,
          userProvisioner: { createUser: jest.fn().mockResolvedValue(true) },
        }),
      );
      const legacy = await request(custom).get('/ansible/sync/status');
      expect(legacy.status).toBe(includeLegacyStatusRoute ? 200 : 404);
      const dedicated = await request(custom).get('/ansible/sync/status/aap');
      expect(dedicated.status).toBe(200);
      expect(legacy.body).toEqual(
        includeLegacyStatusRoute ? dedicated.body : {},
      );
    },
  );

  it('lets a host disable the legacy URL even with a status registry', async () => {
    const custom = express().use(
      await createRouter({
        slice: 'aap',
        includeLegacyStatusRoute: false,
        statusSources: new PortalCatalogStatusSources(),
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        userProvisioner: { createUser: jest.fn().mockResolvedValue(true) },
      }),
    );
    const response = await request(custom).get('/ansible/sync/status');
    expect(response.status).toBe(404);
  });

  describe('disabled AAP providers', () => {
    async function disabledApp() {
      return express().use(
        await createRouter({
          slice: 'aap',
          includeLegacyStatusRoute: true,
          logger: mockLogger,
          config: mockConfig,
          scheduler: mockScheduler,
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          permissions: mockPermissions,
          userProvisioner: { createUser: jest.fn().mockResolvedValue(true) },
          statusSources: new PortalCatalogStatusSources(),
        }),
      );
    }

    it.each(['', '?aap_entities=true', '/?ansible_contents=true'])(
      'keeps the legacy URL available with no configured providers: %s',
      async query => {
        const disabled = await disabledApp();
        const response = await request(disabled).get(
          `/ansible/sync/status${query}`,
        );
        expect(response.status).toBe(200);
        expect(response.body).toEqual({});
        await request(disabled).get('/ansible/sync/status/aap').expect(404);
      },
    );

    it('still requires catalog read permission when no providers are configured', async () => {
      const disabled = await disabledApp();
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);
      const response = await request(disabled).get('/ansible/sync/status');
      expect(response.status).toBe(403);
    });
  });

  it('reports a registered but unavailable content contribution instead of hiding failure', async () => {
    statusSources.register({
      id: 'content.catalog-sync',
      source: { isReady: () => false, getStatus: jest.fn() },
    });
    const response = await request(app).get(
      '/ansible/sync/status?ansible_contents=true',
    );
    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({
      error: expect.stringContaining('not ready'),
      aap: { orgsUsersTeams: null, jobTemplates: null },
      content: null,
    });
  });

  describe('combined status', () => {
    function combinedOptions(): AapRouterOptions {
      return {
        slice: 'all',
        includeLegacyStatusRoute: true,
        logger: mockLogger,
        config: mockConfig,
        scheduler: mockScheduler,
        aapEntityProvider: mockAAPEntityProvider,
        httpAuth: mockHttpAuth,
        userInfo: mockUserInfo,
        auth: mockAuth,
        catalogClient: mockCatalogClient,
        permissions: mockPermissions,
        statusSources: new PortalCatalogStatusSources(),
        userProvisioner: mockUserProvisioner,
      };
    }

    async function combinedRouter() {
      return express().use(await createRouter(combinedOptions()));
    }

    it('rejects a combined router without the shared status registry', () => {
      expect(() =>
        createRouter({ ...combinedOptions(), statusSources: undefined }),
      ).toThrow(/combined status requires the SDK catalog status service/i);
    });

    it('rejects a content profile at the AAP router entry point', () => {
      expect(() =>
        createRouter({
          ...combinedOptions(),
          slice: 'content' as AapRouterOptions['slice'],
        }),
      ).toThrow(/use the content owner router/i);
    });

    it('provides the catalog health endpoint', async () => {
      const combined = await combinedRouter();
      await request(combined).get('/health').expect(200, { status: 'ok' });
    });

    it('reports an unavailable content source with the legacy error shape', async () => {
      const combined = await combinedRouter();
      const { body } = await request(combined)
        .get('/ansible/sync/status')
        .expect(500);
      expect(body).toMatchObject({
        error: expect.stringContaining('content.catalog-sync'),
        aap: { orgsUsersTeams: null, jobTemplates: null },
        content: null,
      });
    });

    it('returns AAP status with a default block for a missing provider', async () => {
      const combined = await combinedRouter();
      const { body } = await request(combined)
        .get('/ansible/sync/status?aap_entities=true')
        .expect(200);
      expect(body.aap.jobTemplates).toMatchObject({
        lastSync: null,
        syncInProgress: false,
      });
      expect(body.content).toBeUndefined();
    });

    it('denies combined status without the catalog read permission', async () => {
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);
      const combined = await combinedRouter();
      await request(combined).get('/ansible/sync/status').expect(403);
    });
  });
});
