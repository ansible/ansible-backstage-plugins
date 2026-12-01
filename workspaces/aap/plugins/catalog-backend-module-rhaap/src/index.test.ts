jest.mock('@ansible/backstage-plugin-catalog-backend-module-aap', () => {
  const actual = jest.requireActual(
    '@ansible/backstage-plugin-catalog-backend-module-aap',
  );
  return {
    ...actual,
    createRouter: jest.fn(async () => 'shared-router'),
  };
});

import aapBackend, { ansibleServiceFactory } from '@ansible/aap-backend';
import { userProvisionerRef } from '@ansible/aap-node';
import { createRouter as createSharedRouter } from '@ansible/backstage-plugin-catalog-backend-module-aap';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  type BackendFeature,
  createBackendFeatureLoader,
  createBackendPlugin,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import { resetCatalogModuleSliceGuardForTests } from '@ansible/backstage-plugin-catalog-backend-module-aap';

import {
  ConfiguredOrganizationResolver,
  portalActiveOrganizationServiceRef,
  type ActiveOrganizationResolver,
} from '@ansible/portal-plugin-node';
import { rhaapOrganizationServiceFactory as legacyOrganizationFactory } from './rhaapOrganizationResolver';

import catalogFeatureLoader, {
  catalogModuleRhaap,
  createRouter,
} from './index';

type BackendFeatureLoader = {
  featureType: string;
  loader: (deps: Record<string, never>) => Promise<BackendFeature[]>;
};

const mockSignalsServiceFactory = createServiceFactory({
  service: signalsServiceRef,
  deps: {},
  factory: () => ({
    publish: async () => undefined,
  }),
});

const splitBackendConfig = mockServices.rootConfig.factory({
  data: {
    ansible: {
      rhaap: {
        baseUrl: 'https://aap.example.test',
        token: 'test-token',
        checkSSL: false,
      },
    },
    backend: {
      baseUrl: 'http://localhost:7007',
    },
  },
});

describe('catalog backend feature loader', () => {
  beforeEach(() => {
    resetCatalogModuleSliceGuardForTests();
  });

  it('yields the JIT adapter and catalog module without AAP service factories', async () => {
    const loader = catalogFeatureLoader as unknown as BackendFeatureLoader;

    expect(loader.featureType).toBe('loader');

    const features = await loader.loader({});
    expect(features).toContain(catalogModuleRhaap);
    expect(features).toHaveLength(2);
    expect(features).not.toContain(ansibleServiceFactory);
    expect(features).toContainEqual(
      expect.objectContaining({
        service: userProvisionerRef,
        featureType: 'service',
      }),
    );
  });

  it('starts the deprecated rhaap shim', async () => {
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        aapBackend,
        catalogFeatureLoader,
        mockSignalsServiceFactory,
        splitBackendConfig,
      ],
    });

    try {
      expect(backend.server.listening).toBe(true);
    } finally {
      await backend.stop();
    }
  });
});

describe('createRouter wrapper', () => {
  beforeEach(() => {
    (createSharedRouter as jest.Mock).mockClear();
  });

  it('defaults slice to all for legacy callers', async () => {
    await expect(createRouter({ logger: 'test' } as any)).resolves.toBe(
      'shared-router',
    );
    expect(createSharedRouter).toHaveBeenCalledWith(
      expect.objectContaining({ logger: 'test', slice: 'all' }),
    );
  });

  it('preserves an explicit slice', async () => {
    await createRouter({ logger: 'test', slice: 'aap' } as any);
    expect(createSharedRouter).toHaveBeenCalledWith(
      expect.objectContaining({ slice: 'aap' }),
    );
  });
});

describe('coordinated catalog and AAP backend upgrade', () => {
  beforeEach(() => resetCatalogModuleSliceGuardForTests());

  it('shows why upgrading only the catalog loses AAP membership validation', async () => {
    let organizationResolver: ActiveOrganizationResolver | undefined;
    const probe = createBackendPlugin({
      pluginId: 'mixed-version-probe',
      register(reg) {
        reg.registerInit({
          deps: { resolver: portalActiveOrganizationServiceRef },
          async init({ resolver }) {
            organizationResolver = resolver;
          },
        });
      },
    });
    // Before this migration the AAP backend default was the client factory only.
    const backend = await startTestBackend({
      features: [
        ansibleServiceFactory,
        catalogPlugin,
        catalogFeatureLoader,
        mockSignalsServiceFactory,
        probe,
        mockServices.rootConfig.factory({
          data: {
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'test-token',
              },
            },
            backend: { baseUrl: 'http://localhost:7007' },
            portal: { organization: { id: 'unverified-org' } },
          },
        }),
      ],
    });
    try {
      expect(organizationResolver).toBeInstanceOf(
        ConfiguredOrganizationResolver,
      );
      await expect(
        organizationResolver!.resolve({
          $$type: '@backstage/BackstageCredentials',
          principal: {
            type: 'user',
            userEntityRef: 'user:default/aap-user-42',
          },
        }),
      ).resolves.toBe('unverified-org');
    } finally {
      await backend.stop();
    }
  });

  it('rejects a new backend with the old catalog resolver registration', async () => {
    // The previous catalog loader added this compatibility factory to the same
    // catalog/JIT features. Retain its exact service ref to model the old owner.
    const oldCatalog = createBackendFeatureLoader({
      loader: async function* () {
        yield legacyOrganizationFactory;
        const loader = catalogFeatureLoader as unknown as BackendFeatureLoader;
        for (const feature of await loader.loader({})) yield feature;
      },
    });
    await expect(
      startTestBackend({
        features: [
          aapBackend,
          catalogPlugin,
          oldCatalog,
          mockSignalsServiceFactory,
          splitBackendConfig,
        ],
      }),
    ).rejects.toThrow(/portal.active-organization/);
  });
});
