import { ConfigReader } from '@backstage/config';
import {
  MOCK_BASE_URL,
  MOCK_CONFIG,
  MOCK_ROLE_ASSIGNMENT_RESPONSE,
  MOCK_USER_TEAM_RESPONSE_2,
  MOCK_USER_TEAM_RESPONSE_1,
  MOCK_USERS_RESPONSE,
  MOCK_ORG_TEAMS_RESPONSE,
  MOCK_ORG_USERS_RESPONSE,
  MOCK_ORGANIZATION_DETAILS_RESPONSE,
  MOCK_ORG_TEAM_USERS_RESPONSE,
  mockAnsibleService,
} from '../mock';
import { AAPEntityProvider } from './AAPEntityProvider';
import {
  SchedulerServiceTaskInvocationDefinition,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { EntityProviderConnection } from '@backstage/plugin-catalog-node';

jest.mock('undici', () => ({
  ...jest.requireActual('undici'),
  fetch: jest.fn(async (input: any) => {
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/organizations/`) {
      return Promise.resolve(MOCK_ORGANIZATION_DETAILS_RESPONSE);
    }
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/teams/`) {
      return Promise.resolve(MOCK_ORG_TEAMS_RESPONSE);
    }
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/teams/1/users`) {
      return Promise.resolve(MOCK_ORG_TEAM_USERS_RESPONSE);
    }
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/users/`) {
      return Promise.resolve(MOCK_ORG_USERS_RESPONSE);
    }
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/role_user_assignments/`) {
      return Promise.resolve(MOCK_ROLE_ASSIGNMENT_RESPONSE);
    }
    if (input === `${MOCK_BASE_URL}/api/gateway/v1/users/`) {
      return Promise.resolve(MOCK_USERS_RESPONSE);
    }
    if (
      input.startsWith(`${MOCK_BASE_URL}/api/gateway/v1/users/`) &&
      input.endsWith('/teams/')
    ) {
      const parts = input.split('/');
      const userId = parts[7];
      if (userId === '1') return Promise.resolve(MOCK_USER_TEAM_RESPONSE_1);
      if (userId === '2') return Promise.resolve(MOCK_USER_TEAM_RESPONSE_2);
    }
    return null;
  }),
}));

class PersistingTaskRunner implements SchedulerServiceTaskRunner {
  private tasks: SchedulerServiceTaskInvocationDefinition[] = [];

  getTasks() {
    return this.tasks;
  }

  run(task: SchedulerServiceTaskInvocationDefinition): Promise<void> {
    this.tasks.push(task);
    return Promise.resolve(undefined);
  }
}

describe('AAPEntityProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const expectedEntities = [
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Group',
      metadata: {
        namespace: 'default',
        name: 'default',
        title: 'Org: Default',
        annotations: {
          'ansible.com/aap-org-id': '1',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/organizations/1/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/organizations/1/details',
        },
      },
      spec: {
        type: 'organization',
        children: ['team-a', 'team-b'],
        members: ['user:default/user2'],
        profile: {
          description: 'Organization: Default',
          displayName: 'Org: Default',
        },
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Group',
      metadata: {
        namespace: 'default',
        name: 'team-a',
        title: 'Team A',
        description: 'Team A description',
        annotations: {
          'ansible.com/aap-team-id': '1',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/teams/1/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/teams/1/details',
        },
      },
      spec: {
        type: 'team',
        parent: 'default',
        children: [],
        members: [],
        profile: {
          description: 'Team: Team A',
          displayName: 'Team: Team A',
        },
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Group',
      metadata: {
        namespace: 'default',
        name: 'team-b',
        title: 'Team B',
        description: 'Team B description',
        annotations: {
          'ansible.com/aap-team-id': '2',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/teams/2/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/teams/2/details',
        },
      },
      spec: {
        type: 'team',
        parent: 'default',
        children: [],
        members: [],
        profile: {
          description: 'Team: Team B',
          displayName: 'Team: Team B',
        },
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: {
        namespace: 'default',
        name: 'user1',
        title: 'User1 Last1 (user1)',
        annotations: {
          'aap.platform/is_superuser': 'false',
          'ansible.com/aap-username': 'user1',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/users/1/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/users/1/details',
        },
      },
      spec: {
        profile: {
          username: 'user1',
          displayName: 'User1 Last1 (user1)',
          email: 'user1@test.com',
        },
        memberOf: ['group:default/team-a', 'group:default/team-b'],
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: {
        namespace: 'default',
        name: 'user2',
        title: 'User2 Last2 (user2)',
        annotations: {
          'aap.platform/is_superuser': 'false',
          'ansible.com/aap-username': 'user2',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/users/2/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/users/2/details',
        },
      },
      spec: {
        profile: {
          username: 'user2',
          displayName: 'User2 Last2 (user2)',
          email: 'user2@test.com',
        },
        memberOf: ['group:default/team-b', 'group:default/default'],
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: {
        namespace: 'default',
        name: 'sys_user3',
        title: 'SysUser3 Last3 (sys_user3)',
        annotations: {
          'aap.platform/is_superuser': 'false',
          'ansible.com/aap-username': 'sys_user3',
          'backstage.io/managed-by-location':
            'url:https://rhaap.test/access/users/3/details',
          'backstage.io/managed-by-origin-location':
            'url:https://rhaap.test/access/users/3/details',
        },
      },
      spec: {
        profile: {
          username: 'sys_user3',
          displayName: 'SysUser3 Last3 (sys_user3)',
          email: 'sysuser3@test.com',
        },
        memberOf: ['group:default/team-a'],
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Group',
      metadata: {
        annotations: {
          'aap.platform/last-sync': expect.any(String),
          'aap.platform/managed': 'true',
          'backstage.io/managed-by-location':
            'AapEntityProvider:development:development',
          'backstage.io/managed-by-origin-location':
            'AapEntityProvider:development:development',
        },
        description:
          'Ansible Automation Platform Superusers - Dynamically managed',
        name: 'aap-admins',
        namespace: 'default',
      },
      spec: {
        children: [],
        members: [], // No superusers in the mock data
        profile: {
          description:
            'Automatically assigned AAP superusers with RBAC admin access',
          displayName: 'AAP Administrators',
        },
        type: 'team',
      },
    },
  ].map(entity => ({
    entity,
    locationKey: 'AapEntityProvider:development',
  }));

  const expectMutation = async () => {
    const config = new ConfigReader(MOCK_CONFIG.data);
    const logger = mockServices.logger.mock();
    const schedulingConfig: Record<string, any> = {};

    mockAnsibleService.getOrganizations.mockResolvedValue([
      {
        organization: {
          id: 1,
          name: 'Default',
        },
        teams: [
          {
            id: 1,
            organization: 1,
            name: 'Team A',
            groupName: 'team-a',
            description: 'Team A description',
          },
          {
            id: 2,
            organization: 1,
            name: 'Team B',
            groupName: 'team-b',
            description: 'Team B description',
          },
        ],
        users: [
          {
            id: 1,
            url: 'https://rhaap.test/api/v2/users/1/',
            username: 'user1',
            email: 'user1@test.com',
            first_name: 'User1',
            last_name: 'Last1',
            is_superuser: false,
            is_orguser: false,
          },
          {
            id: 2,
            url: 'https://rhaap.test/api/v2/users/2/',
            username: 'user2',
            email: 'user2@test.com',
            first_name: 'User2',
            last_name: 'Last2',
            is_superuser: false,
          },
        ],
      },
    ]);

    mockAnsibleService.getUserRoleAssignments.mockResolvedValue({
      1: {
        'Team Member': [1, 2],
        'Organization Member': [1],
      },
      2: {
        'Team Member': [2],
        'Organization Member': [1],
      },
    });

    mockAnsibleService.listSystemUsers.mockResolvedValue([
      {
        id: 1,
        url: 'https://rhaap.test/api/v2/users/1/',
        username: 'team_user1',
        email: 'teamuser1@test.com',
        first_name: 'TeamUser1',
        last_name: 'Last1',
        is_superuser: false,
      },
      {
        id: 2,
        url: 'https://rhaap.test/api/v2/users/2/',
        username: 'team_user2',
        email: 'teamuser2@test.com',
        first_name: 'TeamUser2',
        last_name: 'Last2',
        is_superuser: false,
      },
      {
        id: 3,
        url: 'https://rhaap.test/api/v2/users/3/',
        username: 'sys_user3',
        email: 'sysuser3@test.com',
        first_name: 'SysUser3',
        last_name: 'Last3',
        is_superuser: false,
      },
    ]);

    mockAnsibleService.getTeamsByUserId.mockImplementation(
      (_userId: number) => {
        if (_userId === 1) {
          return Promise.resolve([
            {
              name: 'Team A',
              groupName: 'team-a',
              id: 1,
              orgId: 1,
              orgName: 'Default',
            },
            {
              name: 'Team B',
              groupName: 'team-b',
              id: 2,
              orgId: 1,
              orgName: 'Default',
            },
          ]);
        }
        if (_userId === 2) {
          return Promise.resolve([
            {
              name: 'Team B',
              groupName: 'team-b',
              id: 2,
              orgId: 1,
              orgName: 'Default',
            },
          ]);
        }
        if (_userId === 3) {
          return Promise.resolve([
            {
              name: 'Team A',
              groupName: 'team-a',
              id: 1,
              orgId: 1,
              orgName: 'Default',
            },
          ]);
        }
        return Promise.resolve([]);
      },
    );

    const schedule = new PersistingTaskRunner();
    const entityProviderConnection: EntityProviderConnection = {
      applyMutation: jest.fn(),
      refresh: jest.fn(),
    };

    schedulingConfig.schedule = schedule;
    const provider = AAPEntityProvider.fromConfig(config, mockAnsibleService, {
      ...schedulingConfig,
      logger,
    })[0];

    expect(provider.getProviderName()).toEqual('AapEntityProvider:development');

    try {
      await provider.connect(entityProviderConnection);
    } catch (error) {
      console.error('Error during provider connection:', error);
    }

    const taskDef = schedule.getTasks()[0];
    expect(taskDef.id).toEqual('AapEntityProvider:development:run');

    await (taskDef.fn as () => Promise<void>)();

    expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: expectedEntities,
    });
    return true;
  };

  it('test', async () => {
    const result = await expectMutation();
    expect(result).toBe(true);
  });

  describe('bulk/per-user membership reconciliation', () => {
    it('warns but does not convert a missing bulk team into org membership', async () => {
      const config = new ConfigReader(MOCK_CONFIG.data);
      const childLogger = mockServices.logger.mock();
      const logger = mockServices.logger.mock();
      logger.child.mockReturnValue(childLogger);
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [],
          users: [
            {
              id: 100,
              username: 'alice',
              first_name: 'Alice',
              last_name: 'Smith',
              email: 'alice@test.com',
              is_superuser: false,
              is_orguser: false,
            },
          ],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          id: 99,
          name: 'Missing Team',
          groupName: 'missing-team',
          orgId: 1,
          orgName: 'Default',
        },
      ] as any);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];
      const alice = call.entities.find(
        (e: any) =>
          e.entity.kind === 'User' && e.entity.metadata?.name === 'alice',
      );

      expect(alice.entity.spec.memberOf).toEqual([]);
      expect(childLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Team Missing Team (ID: 99) for user alice (ID: 100) not found in bulk org payload',
        ),
      );
    });
  });

  describe('missing configured organizations', () => {
    it('records missing org names when AAP omits a configured org', async () => {
      const config = new ConfigReader({
        catalog: {
          providers: {
            rhaap: {
              development: {
                multiOrgEnabled: true,
                orgs: 'Default, Engineering',
                sync: {
                  orgsUsersTeams: {
                    schedule: {
                      frequency: 'P1M',
                      timeout: 'PT3M',
                    },
                  },
                },
              },
            },
          },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://rhaap.test',
            token: 'testtoken',
            checkSSL: false,
          },
        },
      });
      const logger = mockServices.logger.mock();
      const childLogger = mockServices.logger.mock();
      logger.child.mockReturnValue(childLogger);
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];
      const connection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };
      await provider.connect(connection);
      await provider.run();

      expect(provider.getLastMissingOrganizations()).toEqual(['engineering']);
      expect(provider.getLastSyncStatus()).toBe('success');
    });
  });

  describe('duplicate catalog entity keys', () => {
    it('warns and keeps the first entity before applying the full mutation', async () => {
      const config = new ConfigReader(MOCK_CONFIG.data);
      const logger = mockServices.logger.mock();
      const childLogger = mockServices.logger.mock();
      logger.child.mockReturnValue(childLogger);
      const schedule = new PersistingTaskRunner();

      const duplicateOrganization = {
        organization: { id: 1, name: 'Default' },
        teams: [
          {
            id: 10,
            organization: 1,
            name: 'Platform',
            groupName: 'platform',
            description: 'Platform team',
          },
        ],
        users: [],
      };
      mockAnsibleService.getOrganizations.mockResolvedValue([
        duplicateOrganization,
        duplicateOrganization,
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];
      const connection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(connection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const mutation = (connection.applyMutation as jest.Mock).mock.calls[0][0];
      const keys = mutation.entities.map(
        ({ entity }: any) =>
          `${entity.kind}:${entity.metadata.namespace}/${entity.metadata.name}`,
      );

      expect(keys).toEqual([
        'Group:default/default',
        'Group:default/platform',
        'Group:default/aap-admins',
      ]);
      expect(childLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Skipped 2 duplicate catalog entity keys'),
      );
      expect(childLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Duplicate catalog entity details'),
        expect.objectContaining({
          conflicts: expect.arrayContaining([
            expect.stringContaining('Group:default/default'),
          ]),
        }),
      );
      expect(provider.getLastDuplicateEntityCount()).toBe(2);
    });
  });

  describe('sync state tracking', () => {
    it('should track sync state on successful run', async () => {
      const config = new ConfigReader(MOCK_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();
      const syncProvider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];

      await syncProvider.connect({
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      });

      expect(syncProvider.getIsSyncing()).toBe(false);
      expect(syncProvider.getLastSyncStatus()).toBeNull();

      const result = await syncProvider.run();

      expect(result).toBe(true);
      expect(syncProvider.getIsSyncing()).toBe(false);
      expect(syncProvider.getLastSyncStatus()).toBe('success');
      expect(syncProvider.getLastSyncTime()).not.toBeNull();
      expect(syncProvider.getLastFailedSyncTime()).toBeNull();
    });

    it.each([
      'getOrganizations',
      'getUserRoleAssignments',
      'listSystemUsers',
    ] as const)(
      'propagates %s failures to the scheduler without mutating the catalog',
      async failedFetch => {
        const service = {
          ...mockAnsibleService,
          getOrganizations: jest.fn().mockResolvedValue([]),
          getUserRoleAssignments: jest.fn().mockResolvedValue({}),
          listSystemUsers: jest.fn().mockResolvedValue([]),
        };
        const schedule = new PersistingTaskRunner();
        const provider = AAPEntityProvider.fromConfig(
          new ConfigReader(MOCK_CONFIG.data),
          service,
          { logger: mockServices.logger.mock(), schedule },
        )[0];
        const connection = { applyMutation: jest.fn(), refresh: jest.fn() };
        const signals = { publish: jest.fn().mockResolvedValue(undefined) };
        provider.setSignals(signals);
        await provider.connect(connection);
        const runTask = schedule.getTasks()[0].fn as () => Promise<void>;

        await runTask();
        const lastSuccessfulSync = provider.getLastSyncTime();
        connection.applyMutation.mockClear();
        signals.publish.mockClear();
        const error = new Error(`${failedFetch} unavailable`);
        service[failedFetch].mockRejectedValueOnce(error);

        await expect(runTask()).rejects.toMatchObject({
          message: 'Failed to fetch AAP identity resources',
          errors: [error],
        });

        expect(connection.applyMutation).not.toHaveBeenCalled();
        expect(provider.getIsSyncing()).toBe(false);
        expect(provider.getLastSyncStatus()).toBe('failure');
        expect(provider.getLastFailedSyncTime()).not.toBeNull();
        expect(provider.getLastSyncTime()).toBe(lastSuccessfulSync);
        expect(
          signals.publish.mock.calls.map(
            ([signal]) => signal.message.syncInProgress,
          ),
        ).toEqual([true, false]);

        await runTask();
        expect(provider.getLastSyncStatus()).toBe('success');
        expect(connection.applyMutation).toHaveBeenCalledTimes(1);
      },
    );

    it('preserves all fetch errors when multiple identity resources fail', async () => {
      const errors = [
        new Error('organizations unavailable'),
        new Error('roles unavailable'),
      ];
      const service = {
        ...mockAnsibleService,
        getOrganizations: jest.fn().mockRejectedValue(errors[0]),
        getUserRoleAssignments: jest.fn().mockRejectedValue(errors[1]),
        listSystemUsers: jest.fn().mockResolvedValue([]),
      };
      const schedule = new PersistingTaskRunner();
      const provider = AAPEntityProvider.fromConfig(
        new ConfigReader(MOCK_CONFIG.data),
        service,
        { logger: mockServices.logger.mock(), schedule },
      )[0];
      const connection = { applyMutation: jest.fn(), refresh: jest.fn() };
      await provider.connect(connection);

      await expect(provider.run()).rejects.toMatchObject({ errors });
      expect(connection.applyMutation).not.toHaveBeenCalled();
      expect(service.listSystemUsers).toHaveBeenCalledTimes(1);
    });

    it('preserves an opaque role-assignment rejection without logging request data', async () => {
      const cause = {
        request: { authorization: 'opaque-request-test-marker' },
      };
      const service = {
        ...mockAnsibleService,
        getOrganizations: jest.fn().mockResolvedValue([]),
        getUserRoleAssignments: jest.fn().mockRejectedValue(cause),
        listSystemUsers: jest.fn().mockResolvedValue([]),
      };
      const logger = mockServices.logger.mock();
      logger.child.mockReturnValue(logger);
      const schedule = new PersistingTaskRunner();
      const provider = AAPEntityProvider.fromConfig(
        new ConfigReader(MOCK_CONFIG.data),
        service,
        { logger, schedule },
      )[0];
      const connection = { applyMutation: jest.fn(), refresh: jest.fn() };
      await provider.connect(connection);

      await expect(
        (schedule.getTasks()[0].fn as () => Promise<void>)(),
      ).rejects.toMatchObject({ errors: [cause] });
      expect(connection.applyMutation).not.toHaveBeenCalled();
      expect(provider.getLastSyncStatus()).toBe('failure');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('Error while fetching user role assignments.'),
      );
      expect(logger.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          errors: [{ name: 'NonError', message: 'Non-Error rejection' }],
        }),
      );
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain(
        'opaque-request-test-marker',
      );
    });

    it('should expose taskId after connect', async () => {
      const config = new ConfigReader(MOCK_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();
      const taskProvider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];

      expect(taskProvider.getTaskId()).toBeUndefined();

      await taskProvider.connect({
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      });

      expect(taskProvider.getTaskId()).toBe(
        'AapEntityProvider:development:run',
      );
    });
  });

  describe('createSingleUser', () => {
    let provider: AAPEntityProvider;
    let mockConnection: EntityProviderConnection;

    beforeEach(() => {
      const config = new ConfigReader(MOCK_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      provider = AAPEntityProvider.fromConfig(config, mockAnsibleService, {
        schedule,
        logger,
      })[0];

      mockConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      provider.connect(mockConnection);
    });

    it('should successfully create user in configured organization', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'testuser',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          name: 'Team A',
          groupName: 'team-a',
          id: 1,
          orgId: 1,
          orgName: 'Default',
        },
      ]);

      const result = await provider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockAnsibleService.getOrgsByUserId).toHaveBeenCalledWith(userID);
      expect(mockAnsibleService.getUserInfoById).toHaveBeenCalledWith(userID);
      expect(mockAnsibleService.getTeamsByUserId).toHaveBeenCalledWith(userID);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              kind: 'User',
              metadata: expect.objectContaining({
                name: 'testuser',
              }),
              spec: expect.objectContaining({
                memberOf: ['group:default/team-a', 'group:default/default'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });

    it('should successfully create superuser not in configured organizations', async () => {
      const username = 'admin';
      const userID = 456;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Other Org', id: 2, groupName: 'other-org' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 456,
        username: 'admin',
        email: 'admin@example.com',
        first_name: 'Admin',
        last_name: 'User',
        is_superuser: true,
        is_orguser: false,
        url: 'https://test.example.com/users/456',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);

      // Mock the listSystemUsers call for aap-admins group creation
      mockAnsibleService.listSystemUsers.mockResolvedValue([
        {
          id: 456,
          username: 'admin',
          email: 'admin@example.com',
          first_name: 'Admin',
          last_name: 'User',
          is_superuser: true,
          is_orguser: false,
          url: 'https://test.example.com/users/456',
        },
      ]);

      const result = await provider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: expect.arrayContaining([
          {
            entity: expect.objectContaining({
              kind: 'User',
              metadata: expect.objectContaining({
                name: 'admin',
              }),
              spec: expect.objectContaining({
                memberOf: ['group:default/aap-admins'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
          {
            entity: expect.objectContaining({
              kind: 'Group',
              metadata: expect.objectContaining({
                name: 'aap-admins',
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ]),
        removed: [],
      });
    });

    it('still creates superuser when aap-admins group refresh fails', async () => {
      const username = 'admin';
      const userID = 456;
      const logger = mockServices.logger.mock();
      logger.child.mockReturnValue(logger);

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Other Org', id: 2, groupName: 'other-org' },
      ]);
      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 456,
        username: 'admin',
        email: 'admin@example.com',
        first_name: 'Admin',
        last_name: 'User',
        is_superuser: true,
        is_orguser: false,
        url: 'https://test.example.com/users/456',
      });
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);
      mockAnsibleService.listSystemUsers.mockRejectedValue(
        new Error('listSystemUsers failed'),
      );

      const failingProvider = AAPEntityProvider.fromConfig(
        new ConfigReader(MOCK_CONFIG.data),
        mockAnsibleService,
        {
          schedule: new PersistingTaskRunner(),
          logger,
        },
      )[0];
      await failingProvider.connect(mockConnection);

      const result = await failingProvider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockAnsibleService.listSystemUsers).toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Failed to update aap-admins group to include new superuser for admin',
        ),
      );
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              kind: 'User',
              metadata: expect.objectContaining({ name: 'admin' }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });

    it('should fail when connection is not initialized', async () => {
      const uninitializedProvider = AAPEntityProvider.fromConfig(
        new ConfigReader(MOCK_CONFIG.data),
        mockAnsibleService,
        {
          schedule: new PersistingTaskRunner(),
          logger: mockServices.logger.mock(),
        },
      )[0];

      await expect(
        uninitializedProvider.createSingleUser('testuser', 123),
      ).rejects.toThrow('Not initialized');
    });

    it('should fail when user details cannot be fetched', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockRejectedValue(
        new Error('User not found in AAP'),
      );

      await expect(provider.createSingleUser(username, userID)).rejects.toThrow(
        'Failed to fetch user details for testuser (ID: 123): User not found in AAP',
      );
    });

    it('should fail when user has invalid username', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: '',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      await expect(provider.createSingleUser(username, userID)).rejects.toThrow(
        "User testuser (ID: 123) has invalid username: ''",
      );
    });

    it('should fail when user is not in configured organizations and not superuser', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Other Org', id: 2, groupName: 'other-org' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'testuser',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      await expect(provider.createSingleUser(username, userID)).rejects.toThrow(
        'User testuser (ID: 123) does not belong to any configured organizations: default, is not a member of any teams in those organizations, and is not a system user.',
      );
    });

    it('should handle user with no teams', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'testuser',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);

      const result = await provider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              spec: expect.objectContaining({
                memberOf: ['group:default/default'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });

    it('should filter teams by configured organizations', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'testuser',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          name: 'Team A',
          groupName: 'team-a',
          id: 1,
          orgId: 1,
          orgName: 'Default',
        },
        {
          name: 'Team B',
          groupName: 'team-b',
          id: 2,
          orgId: 2,
          orgName: 'Other Org',
        },
      ]);

      const result = await provider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              spec: expect.objectContaining({
                memberOf: ['group:default/team-a', 'group:default/default'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });

    it('should handle case-insensitive organization matching', async () => {
      const username = 'testuser';
      const userID = 123;

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'DEFAULT', id: 1, groupName: 'default' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'testuser',
        email: 'test@example.com',
        first_name: 'Test',
        last_name: 'User',
        is_superuser: false,
        is_orguser: true,
        url: 'https://test.example.com/users/123',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);

      const result = await provider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              spec: expect.objectContaining({
                memberOf: ['group:default/default'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });

    it('should create user when user has teams in configured organizations but not direct org membership', async () => {
      const username = 'teamuser';
      const userID = 123;
      const teamMockLogger = mockServices.logger.mock();
      const teamMockConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Other Org', id: 2, groupName: 'other-org' },
      ]);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 123,
        username: 'teamuser',
        email: 'teamuser@example.com',
        first_name: 'Team',
        last_name: 'User',
        is_superuser: false,
        url: 'http://example.com/users/123',
      });

      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          name: 'Team A',
          groupName: 'team-a',
          id: 1,
          orgId: 1,
          orgName: 'Default',
        },
        {
          name: 'Team B',
          groupName: 'team-b',
          id: 2,
          orgId: 2,
          orgName: 'Other Org',
        },
      ]);

      const teamProvider = AAPEntityProvider.fromConfig(
        new ConfigReader(MOCK_CONFIG.data),
        mockAnsibleService,
        {
          schedule: new PersistingTaskRunner(),
          logger: teamMockLogger,
        },
      )[0];

      teamProvider.connect(teamMockConnection);

      const result = await teamProvider.createSingleUser(username, userID);

      expect(result).toBe(true);
      expect(teamMockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: expect.objectContaining({
              spec: expect.objectContaining({
                memberOf: ['group:default/team-a'],
              }),
            }),
            locationKey: 'AapEntityProvider:development',
          },
        ],
        removed: [],
      });
    });
  });

  describe('multi-org support', () => {
    const MULTI_ORG_CONFIG = {
      data: {
        catalog: {
          providers: {
            rhaap: {
              development: {
                multiOrgEnabled: true,
                orgs: 'Default, Engineering',
                sync: {
                  orgsUsersTeams: {
                    schedule: {
                      frequency: 'P1M',
                      timeout: 'PT3M',
                    },
                  },
                },
              },
            },
          },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://rhaap.test',
            token: 'testtoken',
            checkSSL: false,
          },
        },
      },
    };

    it('should filter to only configured organizations', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [],
          users: [],
        },
        {
          organization: { id: 2, name: 'Engineering' },
          teams: [],
          users: [],
        },
        {
          organization: { id: 3, name: 'Finance' },
          teams: [],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'full',
          entities: expect.arrayContaining([
            expect.objectContaining({
              entity: expect.objectContaining({
                kind: 'Group',
                metadata: expect.objectContaining({
                  name: 'aap-org-1',
                  title: 'Org: Default',
                }),
              }),
            }),
            expect.objectContaining({
              entity: expect.objectContaining({
                kind: 'Group',
                metadata: expect.objectContaining({
                  name: 'aap-org-2',
                  title: 'Org: Engineering',
                }),
              }),
            }),
          ]),
        }),
      );

      // Finance org should NOT be in the entities
      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];
      const entityNames = call.entities.map(
        (e: any) => e.entity.metadata?.name,
      );
      expect(entityNames).not.toContain('aap-org-3');
    });

    it('should use org-specific namespaces in multi-org mode', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [
            {
              id: 10,
              organization: 1,
              name: 'Team Alpha',
              groupName: 'team-alpha',
              description: '',
            },
          ],
          users: [],
        },
        {
          organization: { id: 2, name: 'Engineering' },
          teams: [
            {
              id: 20,
              organization: 2,
              name: 'Team Beta',
              groupName: 'team-beta',
              description: '',
            },
          ],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];
      const groups = call.entities
        .filter(
          (e: any) =>
            e.entity.kind === 'Group' && e.entity.spec?.type !== 'team',
        )
        .map((e: any) => ({
          name: e.entity.metadata.name,
          namespace: e.entity.metadata.namespace,
        }));

      // Default org → default namespace, Engineering org → engineering namespace
      expect(groups).toContainEqual({
        name: 'aap-org-1',
        namespace: 'aap-1',
      });
      expect(groups).toContainEqual({
        name: 'aap-org-2',
        namespace: 'aap-2',
      });

      // Teams should be in their org's namespace
      const teams = call.entities
        .filter(
          (e: any) =>
            e.entity.spec?.type === 'team' &&
            e.entity.metadata.name !== 'aap-admins',
        )
        .map((e: any) => ({
          name: e.entity.metadata.name,
          namespace: e.entity.metadata.namespace,
        }));

      expect(teams).toContainEqual({
        name: 'aap-team-10',
        namespace: 'aap-1',
      });
      expect(teams).toContainEqual({
        name: 'aap-team-20',
        namespace: 'aap-2',
      });
    });

    it('should add org annotation and display name suffix in multi-org mode', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [
            {
              id: 10,
              organization: 1,
              name: 'Team Alpha',
              groupName: 'team-alpha',
              description: '',
            },
          ],
          users: [],
        },
        {
          organization: { id: 2, name: 'Engineering' },
          teams: [],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];

      // Team should have org annotation and [OrgName] suffix
      const teamAlpha = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-team-10',
      );
      expect(teamAlpha.entity.metadata.annotations).toHaveProperty(
        ['ansible.com/organization'],
        'Default',
      );
      expect(teamAlpha.entity.metadata.title).toBe('Team Alpha (Default)');

      // Org group should have org annotation
      const engOrg = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-org-2',
      );
      expect(engOrg.entity.metadata.annotations).toHaveProperty(
        ['ansible.com/organization'],
        'Engineering',
      );
    });

    it('should use full entity refs for cross-namespace user membership', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [
            {
              id: 10,
              organization: 1,
              name: 'Team Alpha',
              groupName: 'team-alpha',
              description: '',
            },
          ],
          users: [
            {
              id: 100,
              username: 'alice',
              first_name: 'Alice',
              last_name: 'Smith',
              email: 'alice@test.com',
              is_superuser: false,
            },
          ],
        },
        {
          organization: { id: 2, name: 'Engineering' },
          teams: [
            {
              id: 20,
              organization: 2,
              name: 'Team Beta',
              groupName: 'team-beta',
              description: '',
            },
          ],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          id: 10,
          name: 'Team Alpha',
          groupName: 'team-alpha',
          orgId: 1,
          orgName: 'Default',
        },
      ] as any);

      // Alice is in team-alpha (Default org)
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([
        {
          id: 10,
          name: 'Team Alpha',
          groupName: 'team-alpha',
          orgId: 1,
          orgName: 'Default',
        },
      ] as any);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];

      // User stays in default namespace
      expect(call.entities.map((e: any) => e.entity.metadata?.name)).toContain(
        'aap-user-100',
      );
      const alice = call.entities.find(
        (e: any) =>
          e.entity.kind === 'User' &&
          e.entity.metadata?.name === 'aap-user-100',
      );
      expect(alice.entity.metadata.namespace).toBe('default');

      // memberOf always uses full refs
      expect(alice.entity.spec.memberOf).toContain('group:aap-1/aap-team-10');
    });

    it('should use full user refs in org member lists in multi-org mode', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.getOrganizations.mockResolvedValue([
        {
          organization: { id: 1, name: 'Default' },
          teams: [],
          users: [
            {
              id: 100,
              username: 'alice',
              first_name: 'Alice',
              last_name: 'Smith',
              email: 'alice@test.com',
              is_superuser: false,
            },
          ],
        },
        {
          organization: { id: 2, name: 'Engineering' },
          teams: [],
          users: [],
        },
      ] as any);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);

      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];

      // Org members should use full entity refs since users are in default namespace
      const defaultOrg = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-org-1',
      );
      expect(defaultOrg.entity.spec.members).toContain(
        'user:default/aap-user-100',
      );
    });

    it('should create a user with the multi-org id identity', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();
      const provider = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];
      const connection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };
      await provider.connect(connection);

      mockAnsibleService.getUserInfoById.mockResolvedValue({
        id: 42,
        username: 'ops_admin',
        email: 'ops@example.com',
        first_name: 'Ops',
        last_name: 'Admin',
        is_superuser: false,
        is_orguser: true,
        url: 'https://rhaap.test/users/42',
      });
      mockAnsibleService.getOrgsByUserId.mockResolvedValue([
        { name: 'Default', id: 1, groupName: 'default' },
      ]);
      mockAnsibleService.getTeamsByUserId.mockResolvedValue([]);

      await provider.createSingleUser('ops_admin', 42);

      const mutation = (connection.applyMutation as jest.Mock).mock.calls[0][0];
      const user = mutation.added.find(
        (entry: any) => entry.entity.kind === 'User',
      ).entity;
      expect(user.metadata.name).toBe('aap-user-42');
      expect(user.metadata.annotations['ansible.com/aap-user-id']).toBe('42');
    });
  });
});
