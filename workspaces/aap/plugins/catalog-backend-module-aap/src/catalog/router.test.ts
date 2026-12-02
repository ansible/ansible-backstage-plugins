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

    statusSources = new PortalCatalogStatusSources();
    const router = await createRouter({
      slice: 'aap',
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
    });

    app = express().use(router);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
  it('serves the AAP-only status and registers the split status source', async () => {
    const response = await request(app)
      .get('/ansible/sync/status/aap')
      .expect(200);

    expect(statusSources.get('aap.catalog-sync').getStatus()).toEqual(
      response.body.aap,
    );
    await request(app).get('/ansible/sync/status').expect(404);
  });

  it('denies status without the catalog read permission', async () => {
    mockPermissions.authorizeConditional.mockResolvedValue([
      { result: AuthorizeResult.DENY },
    ]);
    await request(app).get('/ansible/sync/status/aap').expect(403, {
      error: 'Forbidden: insufficient permissions',
    });
  });

  describe('combined status', () => {
    function combinedOptions(): AapRouterOptions {
      return {
        slice: 'all',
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
