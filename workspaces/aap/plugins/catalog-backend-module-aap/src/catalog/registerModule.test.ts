/**
 * @jest-environment node
 */
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  createServiceFactory,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { catalogModelExtensionPoint } from '@backstage/plugin-catalog-node/alpha';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';

import aapBackend from '@ansible/aap-backend';
import { AAPEntityProvider } from './providers/AAPEntityProvider';
import { AAPJobTemplateProvider } from './providers/AAPJobTemplateProvider';
import { createCatalogModule } from './registerModule';
import { createRouter } from './router';
import { MOCK_CONFIG } from './mock';
import { resetCatalogModuleSliceGuardForTests } from './sliceGuard';

const mockSignalsServiceFactory = createServiceFactory({
  service: signalsServiceRef,
  deps: {},
  factory: () => ({
    publish: async () => undefined,
  }),
});

const mockSetAapSignals = jest.fn();
const mockSetJobSignals = jest.fn();

jest.mock('./providers/AAPEntityProvider', () => ({
  AAPEntityProvider: {
    fromConfig: jest.fn(() => [
      {
        getProviderName: () => 'AAPEntityProvider:test',
        setSignals: mockSetAapSignals,
        connect: jest.fn(),
      },
    ]),
  },
}));

jest.mock('./providers/AAPJobTemplateProvider', () => ({
  AAPJobTemplateProvider: {
    fromConfig: jest.fn(() => [
      {
        getProviderName: () => 'AAPJobTemplateProvider:test',
        setSignals: mockSetJobSignals,
        connect: jest.fn(),
      },
    ]),
  },
}));

jest.mock('./router', () => ({
  createRouter: jest.fn(
    async () => (_req: unknown, _res: unknown, next: () => void) => next(),
  ),
}));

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
      auth: {
        externalAccess: [
          { options: { subject: 'plugin:catalog' } },
          { options: {} },
        ],
      },
    },
  },
});

describe('createCatalogModule', () => {
  beforeEach(() => {
    resetCatalogModuleSliceGuardForTests();
    jest.clearAllMocks();
  });

  it('starts an AAP-only slice and wires signals onto AAP providers', async () => {
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        createCatalogModule({ moduleId: 'aap', slice: 'aap' }),
        aapBackend,
        mockSignalsServiceFactory,
        splitBackendConfig,
      ],
    });

    try {
      expect(backend.server.listening).toBe(true);
      expect(createRouter).toHaveBeenCalledWith(
        expect.objectContaining({ includeLegacyStatusRoute: true }),
      );
      expect(mockSetAapSignals).toHaveBeenCalled();
      expect(mockSetJobSignals).toHaveBeenCalled();
    } finally {
      await backend.stop();
    }
  });

  it.each([{}, { development: { sync: { jobTemplates: { enabled: true } } } }])(
    'rejects an AAP root that hides legacy identity publishers: %j',
    async aap => {
      await expect(
        startTestBackend({
          features: [
            catalogPlugin,
            createCatalogModule({ moduleId: 'aap', slice: 'aap' }),
            aapBackend,
            mockSignalsServiceFactory,
            mockServices.rootConfig.factory({
              data: {
                ansible: {
                  rhaap: {
                    baseUrl: 'https://aap.example.test',
                    token: 'test-token',
                  },
                },
                catalog: {
                  providers: {
                    aap,
                    rhaap: {
                      development: { sync: { orgsUsersTeams: {} } },
                    },
                  },
                },
              },
            }),
          ],
        }),
      ).rejects.toThrow(/identity sync is still configured only under/);
      expect(AAPEntityProvider.fromConfig).not.toHaveBeenCalled();
    },
  );

  it.each([{}, { development: { sync: { ansibleGitContents: {} } } }])(
    'rejects a content root while the shim is active: %j',
    async content => {
      await expect(
        startTestBackend({
          features: [
            catalogPlugin,
            createCatalogModule({
              moduleId: 'rhaap',
              slice: 'all',
            }),
            aapBackend,
            mockSignalsServiceFactory,
            mockServices.rootConfig.factory({
              data: {
                ansible: {
                  rhaap: {
                    baseUrl: 'https://aap.example.test',
                    token: 'test-token',
                  },
                },
                catalog: { providers: { content, rhaap: { development: {} } } },
              },
            }),
          ],
        }),
      ).rejects.toThrow(/content requires catalog-backend-module-content/);
    },
  );

  it('rejects moving identity to aap before replacing the shim', async () => {
    await expect(
      startTestBackend({
        features: [
          catalogPlugin,
          createCatalogModule({
            moduleId: 'rhaap',
            slice: 'all',
          }),
          aapBackend,
          mockSignalsServiceFactory,
          mockServices.rootConfig.factory({
            data: {
              ansible: {
                rhaap: {
                  baseUrl: 'https://aap.example.test',
                  token: 'test-token',
                },
              },
              catalog: {
                providers: {
                  aap: { development: { sync: { orgsUsersTeams: {} } } },
                  rhaap: {},
                },
              },
            },
          }),
        ],
      }),
    ).rejects.toThrow(/shim cannot publish identity sync/);
    expect(AAPEntityProvider.fromConfig).not.toHaveBeenCalled();
  });

  it('registers AAP entity providers from catalog.providers.aap with rhaap fallback', async () => {
    const { AAPEntityProvider: ActualAAPEntityProvider } = jest.requireActual(
      './providers/AAPEntityProvider',
    );
    const { AAPJobTemplateProvider: ActualAAPJobTemplateProvider } =
      jest.requireActual('./providers/AAPJobTemplateProvider');
    (AAPEntityProvider.fromConfig as jest.Mock).mockImplementation(
      ActualAAPEntityProvider.fromConfig.bind(ActualAAPEntityProvider),
    );
    (AAPJobTemplateProvider.fromConfig as jest.Mock).mockImplementation(
      ActualAAPJobTemplateProvider.fromConfig.bind(
        ActualAAPJobTemplateProvider,
      ),
    );

    let addedProviderCount = 0;
    let usedSchedule: SchedulerServiceTaskScheduleDefinition | undefined;

    const extensionPoint = {
      addEntityProvider: (...providers: unknown[]) => {
        addedProviderCount += providers.length;
      },
    };

    const runner = jest.fn();
    const scheduler = mockServices.scheduler.mock({
      createScheduledTaskRunner(schedule) {
        usedSchedule = schedule;
        return { run: runner };
      },
    });

    await startTestBackend({
      extensionPoints: [
        [catalogModelExtensionPoint, { setFieldValidators: () => undefined }],
        [catalogProcessingExtensionPoint, extensionPoint],
      ],
      features: [
        createCatalogModule({ moduleId: 'aap', slice: 'aap' }),
        aapBackend,
        mockSignalsServiceFactory,
        mockServices.rootConfig.factory(MOCK_CONFIG),
        scheduler.factory,
      ],
    });

    expect(usedSchedule?.frequency).toEqual({ months: 1 });
    expect(addedProviderCount).toBeGreaterThan(0);
  });
});
