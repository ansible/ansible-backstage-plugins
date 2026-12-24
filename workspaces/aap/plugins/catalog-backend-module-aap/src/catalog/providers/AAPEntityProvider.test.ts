/**
 * @jest-environment node
 */
import { ConfigReader } from '@backstage/config';
import { makeValidator } from '@backstage/catalog-model';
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
import { runWithCatalogProvidersConfigRoot } from '../catalogProviderConfig';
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
      // eslint-disable-next-line no-console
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

  it('uses an injected task runner when identity sync omits a YAML schedule', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: {
            development: {
              orgs: 'Default',
              sync: { orgsUsersTeams: {} },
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
    const schedule = new PersistingTaskRunner();

    const providers = AAPEntityProvider.fromConfig(config, mockAnsibleService, {
      logger,
      schedule,
    });
    expect(providers).toHaveLength(1);
    expect(providers[0].getProviderName()).toEqual(
      'AapEntityProvider:development',
    );
  });

  it.each([
    { multiOrgEnabled: true, orgs: ['Default'] },
    { multiOrgEnabled: false, orgs: ['Engineering'] },
  ])(
    'rejects runner-only identity outside the sign-in/JIT scope: %j',
    extra => {
      const config = new ConfigReader({
        catalog: {
          providers: {
            rhaap: {
              identity: { orgs: ['Default'], sync: { orgsUsersTeams: {} } },
              custom: extra,
            },
          },
        },
        ansible: {
          rhaap: { baseUrl: 'https://rhaap.test', token: 'testtoken' },
        },
      });
      expect(() =>
        AAPEntityProvider.fromConfig(config, mockAnsibleService, {
          logger: mockServices.logger.mock(),
          schedule: new PersistingTaskRunner(),
        }),
      ).toThrow(/Caller-supplied identity runner for "custom"/);
    },
  );

  it('rejects mixed runner-only identity modes even with no YAML publishers', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: {
            first: { orgs: ['Default'], multiOrgEnabled: false },
            second: { orgs: ['Engineering'], multiOrgEnabled: true },
          },
        },
      },
      ansible: { rhaap: { baseUrl: 'https://rhaap.test', token: 'testtoken' } },
    });
    expect(() =>
      AAPEntityProvider.fromConfig(config, mockAnsibleService, {
        logger: mockServices.logger.mock(),
        schedule: new PersistingTaskRunner(),
      }),
    ).toThrow(/Caller-supplied identity runner/);
  });

  it('keeps runner-only environments already covered by the sign-in/JIT scope', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: {
            identity: { orgs: ['Default'], sync: { orgsUsersTeams: {} } },
            custom: { orgs: ['Default'] },
            disabled: {
              multiOrgEnabled: true,
              orgs: ['Other'],
              sync: { orgsUsersTeams: { enabled: false } },
            },
          },
        },
      },
      ansible: { rhaap: { baseUrl: 'https://rhaap.test', token: 'testtoken' } },
    });
    expect(
      AAPEntityProvider.fromConfig(config, mockAnsibleService, {
        logger: mockServices.logger.mock(),
        schedule: new PersistingTaskRunner(),
      }),
    ).toHaveLength(2);
  });

  it('uses an injected task runner when the identity sync block is omitted', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: {
            production: { orgs: ['Default'] },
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
    const schedule = new PersistingTaskRunner();

    const providers = AAPEntityProvider.fromConfig(config, mockAnsibleService, {
      logger,
      schedule,
    });
    expect(providers).toHaveLength(1);
    expect(providers[0].getProviderName()).toEqual(
      'AapEntityProvider:production',
    );
  });

  it('skips identity sync when the sync block is omitted and no runner is supplied', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: {
            production: { orgs: ['Default'] },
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

    expect(
      AAPEntityProvider.fromConfig(config, mockAnsibleService, { logger }),
    ).toEqual([]);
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

  it('keeps user and organization identities while separating a colliding team', async () => {
    const team = {
      id: 7,
      organization: 1,
      name: 'Default',
      groupName: 'default',
      description: '',
    };
    const user = {
      id: 79,
      username: 'test-user',
      email: 'user@example.com',
      first_name: '',
      last_name: '',
      is_superuser: false,
      is_orguser: true,
    };
    mockAnsibleService.getOrganizations.mockResolvedValue([
      {
        organization: { id: 1, name: 'Default' },
        teams: [team],
        users: [user],
      },
    ] as any);
    mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
    mockAnsibleService.listSystemUsers.mockResolvedValue([
      { ...user, id: 80, username: 'system-user' },
    ] as any);
    mockAnsibleService.getTeamsByUserId.mockResolvedValue([
      { ...team, orgId: 1, orgName: 'Default' },
    ] as any);
    const schedule = new PersistingTaskRunner();
    const provider = AAPEntityProvider.fromConfig(
      new ConfigReader(MOCK_CONFIG.data),
      mockAnsibleService,
      { schedule, logger: mockServices.logger.mock() },
    )[0];
    const connection: EntityProviderConnection = {
      applyMutation: jest.fn(),
      refresh: jest.fn(),
    };
    await provider.connect(connection);
    await provider.run();
    const entities = (
      connection.applyMutation as jest.Mock
    ).mock.calls[0][0].entities.map((entry: any) => entry.entity);
    expect(entities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'Group',
          metadata: expect.objectContaining({
            name: 'default',
            namespace: 'default',
          }),
          spec: expect.objectContaining({
            type: 'organization',
            children: ['aap.team-7'],
          }),
        }),
        expect.objectContaining({
          kind: 'Group',
          metadata: expect.objectContaining({
            name: 'aap.team-7',
            namespace: 'default',
            title: 'Default',
          }),
          spec: expect.objectContaining({ type: 'team', parent: 'default' }),
        }),
        expect.objectContaining({
          kind: 'User',
          metadata: expect.objectContaining({
            name: 'test-user',
            namespace: 'default',
          }),
          spec: expect.objectContaining({
            memberOf: ['group:default/aap.team-7', 'group:default/default'],
          }),
        }),
        expect.objectContaining({
          kind: 'User',
          metadata: expect.objectContaining({
            name: 'system-user',
            namespace: 'default',
          }),
          spec: expect.objectContaining({
            memberOf: ['group:default/aap.team-7'],
          }),
        }),
      ]),
    );
    expect(provider.getLastDuplicateEntityCount()).toBe(0);
  });

  it('resolves group collisions across two identity publishers without expanding their sync scopes', async () => {
    const config = new ConfigReader({
      ansible: { rhaap: { baseUrl: MOCK_BASE_URL, token: 'test-token' } },
      catalog: {
        providers: {
          aap: {
            first: { orgs: ['Default'], sync: { orgsUsersTeams: {} } },
            second: { orgs: ['Engineering'], sync: { orgsUsersTeams: {} } },
            jobs: {
              orgs: ['Platform'],
              sync: { orgsUsersTeams: { enabled: false }, jobTemplates: {} },
            },
          },
        },
      },
    });
    const user = {
      id: 79,
      username: 'test-user',
      url: `${MOCK_BASE_URL}/users/79`,
      email: 'test-user@example.com',
      first_name: '',
      last_name: '',
      is_superuser: false,
      is_orguser: true,
    };
    const team = {
      id: 7,
      name: 'Engineering',
      organization: 1,
      description: '',
      groupName: 'engineering',
    };
    mockAnsibleService.getOrganizations.mockImplementation(
      async (_details, orgs) => {
        return orgs?.includes('engineering')
          ? [
              {
                organization: { id: 2, name: 'Engineering' },
                teams: [],
                users: [],
              },
            ]
          : [
              {
                organization: { id: 1, name: 'Default' },
                teams: [team],
                users: [user],
              },
            ];
      },
    );
    mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
    mockAnsibleService.listSystemUsers.mockResolvedValue([]);
    mockAnsibleService.getTeamsByUserId.mockResolvedValue([
      { ...team, orgId: 1, orgName: 'Default' },
    ] as any);
    const providers = runWithCatalogProvidersConfigRoot(
      'catalog.providers.aap',
      () =>
        AAPEntityProvider.fromConfig(config, mockAnsibleService, {
          schedule: new PersistingTaskRunner(),
          logger: mockServices.logger.mock(),
        }),
    );
    expect(providers).toHaveLength(2);
    const allEntities: any[] = [];
    for (const provider of providers.filter(
      p => !p.getProviderName().endsWith(':jobs'),
    )) {
      const connection = { applyMutation: jest.fn(), refresh: jest.fn() };
      await provider.connect(connection);
      expect(await provider.run()).toBe(true);
      allEntities.push(
        ...connection.applyMutation.mock.calls[0][0].entities.map(
          (entry: any) => entry.entity,
        ),
      );
    }
    expect(
      mockAnsibleService.getOrganizations.mock.calls.map(call => call[1]),
    ).toEqual([['default'], ['engineering']]);
    const teamEntity = allEntities.find(
      entity =>
        entity.spec.type === 'team' &&
        entity.metadata.annotations[
          'backstage.io/managed-by-location'
        ].endsWith('/teams/7/details'),
    );
    expect(teamEntity.metadata.name).toBe('aap.team-7');
    expect(makeValidator().isValidEntityName(teamEntity.metadata.name)).toBe(
      true,
    );
    const orgEntity = allEntities.find(
      entity => entity.metadata.name === 'engineering',
    );
    expect(orgEntity.spec.type).toBe('organization');
    const userEntity = allEntities.find(entity => entity.kind === 'User');
    expect(userEntity.spec.memberOf).toContain('group:default/aap.team-7');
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
        const operations = provider.getSyncOperations();
        operations.reserve('failed-sync');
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
        expect(operations.snapshot()['failed-sync'].state).toBe('failure');
        expect(
          signals.publish.mock.calls.map(
            ([signal]) => signal.message.syncInProgress,
          ),
        ).toEqual([true, false]);

        await runTask();
        expect(provider.getLastSyncStatus()).toBe('success');
        expect(connection.applyMutation).toHaveBeenCalledTimes(1);
        expect(operations.snapshot()['failed-sync'].state).toBe('failure');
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

    it('starts the next membership batch only after the current batch settles', async () => {
      const config = new ConfigReader(MULTI_ORG_CONFIG.data);
      const schedule = new PersistingTaskRunner();
      const users = Array.from({ length: 101 }, (_, offset) => ({
        id: offset + 1,
        url: `https://aap.example.test/api/v2/users/${offset + 1}/`,
        username: `user-${offset + 1}`,
        email: '',
        first_name: '',
        last_name: '',
        is_superuser: false,
      }));
      mockAnsibleService.getOrganizations.mockResolvedValue([
        { organization: { id: 1, name: 'Default' }, teams: [], users },
        { organization: { id: 2, name: 'Engineering' }, teams: [], users: [] },
      ]);
      mockAnsibleService.getUserRoleAssignments.mockResolvedValue({});
      mockAnsibleService.listSystemUsers.mockResolvedValue([]);

      let release!: () => void;
      let start!: () => void;
      const heldRequest = new Promise<void>(resolve => {
        release = resolve;
      });
      const started = new Promise<void>(resolve => {
        start = resolve;
      });
      mockAnsibleService.getTeamsByUserId.mockImplementation(async id => {
        if (id === 1) {
          start();
          await heldRequest;
        }
        return [];
      });

      const [provider] = AAPEntityProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          schedule,
          logger: mockServices.logger.mock(),
        },
      );
      await provider.connect({ applyMutation: jest.fn(), refresh: jest.fn() });
      const sync = (schedule.getTasks()[0].fn as () => Promise<void>)();
      await started;
      try {
        expect(mockAnsibleService.getTeamsByUserId).not.toHaveBeenCalledWith(
          101,
        );
      } finally {
        release();
        await sync;
      }
      expect(mockAnsibleService.getTeamsByUserId).toHaveBeenCalledWith(101);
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
  });
});
