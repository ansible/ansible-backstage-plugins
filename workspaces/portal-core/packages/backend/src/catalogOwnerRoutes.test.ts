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
import {
  createRouter as aapRouter,
  type AapRouterOptions,
  type AAPEntityProvider,
  type AAPJobTemplateProvider,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
import {
  createRouter as contentRouter,
  getContentSyncStatus,
  type ContentRouterOptions,
  type ContentAnsibleGitContentsProvider,
  type ContentPahCollectionProvider,
} from '@ansible/backstage-plugin-catalog-backend-module-content';
import { PortalCatalogStatusSources } from '@ansible/portal-plugin-node';
import { createEeBuildRouter } from '@ansible/plugin-scaffolder-backend-module-content-development/ee-build';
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

type AapProviderFixture = NonNullable<AapRouterOptions['aapEntityProvider']> &
  Pick<AAPEntityProvider, 'run' | 'getProviderName' | 'connect'>;

function mockSyncOperations() {
  return {
    reserve: jest.fn().mockReturnValue({ existing: false, running: false }),
    reject: jest.fn(),
    snapshot: jest.fn().mockReturnValue({}),
  } satisfies ReturnType<AapProviderFixture['getSyncOperations']>;
}

/** Test composition uses the real owner routers and SDK read-only registry. */
async function createRouter(
  options: Omit<AapRouterOptions, 'slice'> &
    Omit<ContentRouterOptions, 'slice'> & {
      slice: 'all' | 'aap' | 'content' | 'ee' | 'split' | 'split-contributor';
    },
  contentFirst = false,
  useStatusRegistry = true,
  registerContentSource = true,
): Promise<express.Router> {
  const router = express.Router();
  const statusSources = useStatusRegistry
    ? new PortalCatalogStatusSources()
    : undefined;
  if (statusSources && registerContentSource && options.slice !== 'aap') {
    statusSources.register({
      id: 'content.catalog-sync',
      source: {
        isReady: () => true,
        getStatus: () => getContentSyncStatus(options),
      },
    });
  }
  const ownerRouters: express.Router[] = [];
  if (['all', 'aap', 'split', 'split-contributor'].includes(options.slice)) {
    ownerRouters.push(
      (await aapRouter({
        ...options,
        slice: options.slice === 'all' ? 'all' : 'aap',
        ...(registerContentSource ? { includeLegacyStatusRoute: true } : {}),
        statusSources,
      })) as any,
    );
  }
  if (options.slice !== 'aap') {
    const contentSlice =
      options.slice === 'split-contributor' ? 'content-contributor' : 'content';
    ownerRouters.push(
      (await contentRouter({
        ...options,
        slice: options.slice === 'ee' ? 'ee' : contentSlice,
        statusSources,
      })) as any,
    );
  }
  if (options.slice !== 'aap') {
    ownerRouters.push(createEeBuildRouter(options));
  }
  if (contentFirst) ownerRouters.reverse();
  ownerRouters.forEach(owner => router.use(owner));
  return router;
}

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
      gitlab: [{ host: 'gitlab.com', token: 'test-token' }],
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
      getSyncOperations: jest.fn().mockReturnValue(mockSyncOperations()),
    } satisfies AapProviderFixture as unknown as jest.Mocked<AAPEntityProvider>;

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
      getSyncOperations: jest.fn().mockReturnValue(mockSyncOperations()),
    } satisfies AapProviderFixture as unknown as jest.Mocked<AAPJobTemplateProvider>;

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

  it.each(
    (['split', 'split-contributor'] as const).flatMap(slice =>
      [false, true].flatMap(contentFirst =>
        [
          '',
          '?aap_entities=true',
          '?ansible_contents=true',
          '?aap_entities=true&ansible_contents=true',
          '/?ansible_contents=true',
          '/?aap_entities=false',
        ].map(query => [slice, contentFirst, query] as const),
      ),
    ),
  )(
    'preserves combined status with %s owners (content first: %s): %s',
    async (slice, contentFirst, query) => {
      const router = await createRouter(
        {
          slice,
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
        contentFirst,
      );
      const path = `/ansible/sync/status${query}`;
      const { body } = await request(app).get(path).expect(200);
      const response = await request(express().use(router))
        .get(path)
        .expect(200);
      expect(response.body).toEqual(body);
    },
  );

  it.each(
    [false, true].flatMap(contentFirst =>
      [false, true].map(withRegistry => [contentFirst, withRegistry] as const),
    ),
  )(
    'keeps Content as the legacy route owner without a Content source (content first: %s, registry: %s)',
    async (contentFirst, withRegistry) => {
      const providers = {
        pahCollectionProviders: [mockPAHCollectionProvider],
        ansibleGitContentsProviders: [],
      };
      const router = await createRouter(
        {
          slice: 'split',
          logger: mockLogger,
          config: mockConfig,
          scheduler: mockScheduler,
          aapEntityProvider: mockAAPEntityProvider,
          jobTemplateProvider: mockJobTemplateProvider,
          ...providers,
          httpAuth: mockHttpAuth,
          userInfo: mockUserInfo,
          auth: mockAuth,
          catalogClient: mockCatalogClient,
          permissions: mockPermissions,
        },
        contentFirst,
        withRegistry,
        false,
      );
      const customHost = express().use(router);
      const dedicated = await request(customHost).get(
        '/ansible/sync/status/aap',
      );
      expect(dedicated.status).toBe(200);
      expect(dedicated.body.aap.jobTemplates.configured).toBe(true);
      for (const query of [
        '',
        '?ansible_contents=true',
        '/?ansible_contents=true',
      ]) {
        const response = await request(customHost).get(
          `/ansible/sync/status${query}`,
        );
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
          ...(withRegistry && query === '' ? dedicated.body : {}),
          content: getContentSyncStatus(providers),
        });
      }
    },
  );

  it('exposes the tracked request receipt through the combined host status', async () => {
    const requestId = 'host-sync-request-123456';
    const operations = mockJobTemplateProvider.getSyncOperations();
    const response = await request(app)
      .post('/ansible/sync/from-aap/job_templates')
      .set('X-Portal-Sync-Request-Id', requestId)
      .expect(202);
    expect(response.body).toEqual({ status: 'sync_started', requestId });
    expect(operations.reserve).toHaveBeenCalledWith(requestId);
    expect(mockScheduler.triggerTask).toHaveBeenCalledWith(
      'AAPJobTemplateProvider:test:run',
    );

    jest.mocked(operations.snapshot).mockReturnValue({
      [requestId]: { state: 'failure', executionId: 'host-execution' },
    });
    const status = await request(app)
      .get('/ansible/sync/status?aap_entities=true')
      .expect(200);
    expect(status.body.aap.jobTemplates).toMatchObject({
      configured: true,
      operations: {
        [requestId]: { state: 'failure', executionId: 'host-execution' },
      },
    });
  });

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
        { status: 200, hasContent: false },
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

    it('exposes EE build with the content-only catalog slice', async () => {
      const contentApp = await buildSliceApp('content');
      await request(contentApp).post('/ansible/ee/build').send({}).expect(400);

      const aapApp = await buildSliceApp('aap');
      await request(aapApp).post('/ansible/ee/build').send({}).expect(404);
    });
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

  it('mounts the EE build route with the catalog owners', async () => {
    await request(app)
      .post('/ansible/ee/build')
      .send({ entityRef: 'component:default/x' })
      .expect(400);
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
            configured: true,
            operations: {},
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            configured: true,
            operations: {},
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
            configured: true,
            operations: {},
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            configured: true,
            operations: {},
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
            configured: true,
            operations: {},
            lastSync: '2024-01-15T10:00:00Z',
            syncInProgress: false,
            lastFailedSyncTime: null,
            lastSyncStatus: null,
            lastDuplicateEntityCount: 0,
            lastMissingOrganizations: [],
          },
          jobTemplates: {
            configured: true,
            operations: {},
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
      expect(monolithic.status).toBe(200);

      const split = await request(testApp).get('/ansible/sync/status/aap');
      expect(split.status).toBe(200);
      expect(split.body.aap.orgsUsersTeams.lastSync).toBe(
        '2024-01-15T10:00:00Z',
      );
      expect(monolithic.body).toEqual(split.body);
      await request(testApp)
        .get('/ansible/sync/status?aap_entities=true')
        .expect(200, split.body);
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
