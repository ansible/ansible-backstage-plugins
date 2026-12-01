import {
  createBackendPlugin,
  createBackendFeatureLoader,
  createServiceFactory,
  type BackstageCredentials,
} from '@backstage/backend-plugin-api';
import {
  mockServices,
  ServiceFactoryTester,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  AAPClient,
  ansibleServiceRef,
  RhaapOrganizationResolver,
} from '@ansible/aap-node';
import {
  portalActiveOrganizationServiceRef,
  type ActiveOrganizationResolver,
} from '@ansible/portal-plugin-node';
import aapBackend, { rhaapOrganizationServiceFactory } from './index';

const credentials: BackstageCredentials = {
  $$type: '@backstage/BackstageCredentials',
  principal: { type: 'user', userEntityRef: 'user:default/aap-user-42' },
};

const config = {
  ansible: {
    rhaap: { baseUrl: 'https://aap.example.test', token: 'test-token' },
  },
  // This SDK fallback must not grant access once the AAP integration is installed.
  portal: { organization: { id: 'unverified-organization' } },
  catalog: {
    providers: {
      aap: {
        development: {
          orgs: ['Engineering', 'Finance'],
          multiOrgEnabled: true,
        },
      },
    },
  },
};

afterEach(() => jest.restoreAllMocks());

it('constructs the membership resolver through dependency injection', async () => {
  const resolver = await ServiceFactoryTester.from(
    rhaapOrganizationServiceFactory,
    {
      dependencies: [
        mockServices.rootConfig.factory(),
        mockServices.rootLogger.factory(),
      ],
    },
  ).getSubject();
  expect(resolver).toBeInstanceOf(RhaapOrganizationResolver);
  await expect(resolver.resolveAll!(credentials)).resolves.toEqual([]);
});

it('installs one shared membership resolver without a catalog plugin or source-app registration', async () => {
  jest.spyOn(AAPClient.prototype, 'getUserInfoById').mockResolvedValue({
    id: 42,
    username: 'alice',
    is_superuser: false,
  } as Awaited<ReturnType<AAPClient['getUserInfoById']>>);
  const orgs = jest
    .spyOn(AAPClient.prototype, 'getOrgsByUserId')
    .mockResolvedValue([
      { id: 1, name: 'Engineering', groupName: 'engineering' },
    ]);
  jest.spyOn(AAPClient.prototype, 'getTeamsByUserId').mockResolvedValue([]);

  const resolved: ActiveOrganizationResolver[] = [];
  const probes = ['membership-probe', 'operations-probe'].map(pluginId =>
    createBackendPlugin({
      pluginId,
      register(reg) {
        reg.registerInit({
          deps: { resolver: portalActiveOrganizationServiceRef },
          async init({ resolver }) {
            resolved.push(resolver);
          },
        });
      },
    }),
  );
  const backend = await startTestBackend({
    features: [
      aapBackend,
      ...probes,
      mockServices.rootConfig.factory({ data: config }),
    ],
  });
  try {
    expect(resolved).toHaveLength(2);
    expect(resolved[0]).toBe(resolved[1]);
    expect(resolved[0]).toBeInstanceOf(RhaapOrganizationResolver);
    await expect(resolved[0].resolveAll!(credentials)).resolves.toEqual([
      'engineering',
    ]);
    expect(orgs).toHaveBeenCalledWith(42, ['engineering', 'finance']);

    orgs.mockRejectedValueOnce(new Error('AAP unavailable'));
    await expect(resolved[0].resolveAll!(credentials)).resolves.toEqual([]);
  } finally {
    await backend.stop();
  }
});

it.each(['before', 'after'])(
  'keeps the client with a custom resolver loader %s the AAP loader',
  async order => {
    const customResolver: ActiveOrganizationResolver = {
      resolve: jest.fn(async () => 'host-verified-org'),
    };
    const hostLoader = createBackendFeatureLoader({
      loader: function* () {
        yield createServiceFactory({
          service: portalActiveOrganizationServiceRef,
          deps: {},
          factory: () => customResolver,
        });
      },
    });
    const probe = createBackendPlugin({
      pluginId: 'custom-membership-probe',
      register(reg) {
        reg.registerInit({
          deps: {
            resolver: portalActiveOrganizationServiceRef,
            client: ansibleServiceRef,
          },
          async init({ resolver, client }) {
            expect(client).toBeInstanceOf(AAPClient);
            expect(resolver).toBe(customResolver);
            await expect(resolver.resolve(credentials)).resolves.toBe(
              'host-verified-org',
            );
          },
        });
      },
    });
    const backend = await startTestBackend({
      features: [
        ...(order === 'before'
          ? [hostLoader, aapBackend]
          : [aapBackend, hostLoader]),
        probe,
        mockServices.rootConfig.factory({
          data: {
            ...config,
            ansible: {
              rhaap: {
                ...config.ansible.rhaap,
                useHostOrganizationResolver: true,
              },
            },
          },
        }),
      ],
    });
    await backend.stop();
  },
);

it('rejects host resolver mode without a custom factory even with a configured fallback organization', async () => {
  const startWithoutHostResolver = async () => {
    const backend = await startTestBackend({
      features: [
        aapBackend,
        mockServices.rootConfig.factory({
          data: {
            ...config,
            ansible: {
              rhaap: {
                ...config.ansible.rhaap,
                useHostOrganizationResolver: true,
              },
            },
          },
        }),
      ],
    });
    // Keep the regression test leak-free if startup unexpectedly succeeds.
    await backend.stop();
  };
  await expect(startWithoutHostResolver()).rejects.toThrow(
    /portal\.active-organization/,
  );
});
