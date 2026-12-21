import { AuthenticationError } from '@backstage/errors';
import { createBackend } from '@backstage/backend-defaults';
import { rootHttpRouterServiceFactory } from '@backstage/backend-defaults/rootHttpRouter';
import type { Server } from 'node:http';
/** @jest-environment node */
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import {
  createBackendPlugin,
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { portalReadinessServiceRef } from '@ansible/portal-plugin-node';
import portalHealth from '@ansible/portal-health-backend';
import aapBackend from '@ansible/aap-backend';
import { AAPClient } from '@ansible/aap-node';
import request from 'supertest';
import {
  portalReadinessServiceFactory,
  portalRootHealthServiceFactory,
  portalRootHttpRouterServiceFactory,
  configurePortalRootRouter,
} from './portalHealth';

const serviceHeader = mockCredentials.service.header();
type Feature = Parameters<ReturnType<typeof createBackend>['add']>[0];
async function startHost({ features }: { features: Feature[] }) {
  const backend = createBackend();
  let server!: Server;
  const rootRouter = rootHttpRouterServiceFactory({
    configure(context) {
      server = context.server;
      configurePortalRootRouter(context);
    },
  });
  for (const feature of features) {
    backend.add(
      feature === portalRootHttpRouterServiceFactory ? rootRouter : feature,
    );
  }
  backend.add(mockServices.auth.factory());
  backend.add(mockServices.rootLogger.factory());
  try {
    await backend.start();
  } catch (error) {
    await backend.stop();
    throw error;
  }
  return { server, stop: () => backend.stop() };
}
const started: Awaited<ReturnType<typeof startHost>>[] = [];
afterEach(async () => {
  await Promise.all(started.splice(0).map(backend => backend.stop()));
  jest.restoreAllMocks();
});

async function setup({
  includeAap = true,
  requiredChecks,
  configured = true,
  permissionsEnabled = false,
  rootHealthFeature = portalRootHealthServiceFactory,
}: {
  includeAap?: boolean;
  requiredChecks?: string[];
  configured?: boolean;
  permissionsEnabled?: boolean;
  rootHealthFeature?: Feature;
} = {}) {
  const backend = await startHost({
    features: [
      portalReadinessServiceFactory,
      rootHealthFeature,
      portalRootHttpRouterServiceFactory,
      portalHealth,
      ...(includeAap ? [aapBackend] : []),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      mockServices.rootConfig.factory({
        data: {
          backend: {
            baseUrl: 'http://localhost:7007',
            listen: { port: 0, host: '127.0.0.1' },
          },
          ...(configured
            ? {
                ansible: {
                  rhaap: {
                    baseUrl: 'https://aap.example.test',
                    token: 'test-service-token',
                  },
                },
              }
            : {}),
          permission: { enabled: permissionsEnabled },
          portal: {
            health: {
              readiness: {
                cacheTtlMs: 0,
                timeoutMs: 30,
                ...(requiredChecks ? { requiredChecks } : {}),
              },
            },
          },
        },
      }),
    ],
  });
  started.push(backend);
  return request(backend.server);
}

it('serves anonymous liveness without AAP and anonymous readiness according to AAP state', async () => {
  const probe = jest
    .spyOn(AAPClient.prototype, 'executeGetRequest')
    .mockRejectedValue(new Error('AAP offline'));
  const api = await setup();
  await api
    .get('/health/live')
    .expect('Cache-Control', 'no-store')
    .expect(200, { status: 'ok' });
  expect(probe).not.toHaveBeenCalled();
  await api
    .get('/health/ready')
    .expect('Cache-Control', 'no-store')
    .expect(503, { status: 'unavailable' });
  expect(probe).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  'keeps custom root-health diagnostics and failures out of anonymous liveness (throws=%s)',
  async throws => {
    const api = await setup({
      includeAap: false,
      rootHealthFeature: createServiceFactory({
        service: coreServices.rootHealth,
        deps: {},
        factory: () => ({
          async getLiveness() {
            if (throws) throw new Error('private-host-failure');
            return {
              status: 200,
              payload: { status: 'ok', diagnostics: 'private-host-detail' },
            };
          },
          async getReadiness() {
            return { status: 200, payload: { status: 'ok' } };
          },
        }),
      }),
    });
    const result = await api.get('/health/live').expect(throws ? 503 : 200);
    expect(result.body).toEqual({ status: throws ? 'unavailable' : 'ok' });
  },
);

it.each([false, true])(
  'protects detailed status independently of RBAC (enabled=%s)',
  async permissionsEnabled => {
    const api = await setup({ permissionsEnabled });
    const path = '/api/portal-health/status';
    await api.get(path).expect(401);
    await api
      .get(path)
      .set('Authorization', mockCredentials.user.invalidHeader())
      .expect(401);
    await api
      .get(path)
      .set('Authorization', mockCredentials.service.invalidHeader())
      .expect(401);
    await api
      .get(path)
      .set('Cookie', mockCredentials.limitedUser.cookie())
      .expect(401);
    for (const header of [serviceHeader, mockCredentials.user.header()]) {
      const result = await api
        .get(path)
        .set('Authorization', header)
        .expect(200);
      expect(result.headers['content-type']).toContain('application/json');
    }
    // Only the two declared root probes are anonymous, not diagnostic or future paths.
    await api.get('/health/status').expect(404);
    await api.get('/health/ready/details').expect(404);
  },
);

it('requires AAP by default without catalog or OAuth plugins and accepts valid gateway credentials', async () => {
  const probe = jest
    .spyOn(AAPClient.prototype, 'executeGetRequest')
    .mockResolvedValue({
      json: async () => ({ results: [{ id: 1, username: 'service' }] }),
    });
  const api = await setup();
  await api
    .get('/health/ready')
    .expect('Cache-Control', 'no-store')
    .expect(200, { status: 'ok' });
  expect(probe).toHaveBeenCalledWith(
    'api/gateway/v1/me/',
    'test-service-token',
    undefined,
    { signal: expect.any(AbortSignal), redirect: 'error' },
  );
  await api.get('/health/ready').expect(200);
});

it('fails closed if the required AAP contributor is absent', async () => {
  const api = await setup({ includeAap: false });
  const result = await api.get('/health/ready').expect(503);
  await api.get('/health/live').expect(200);
  expect(result.body).toEqual({ status: 'unavailable' });
});

it('allows an explicit future host policy without required AAP and makes no AAP request', async () => {
  const probe = jest
    .spyOn(AAPClient.prototype, 'executeGetRequest')
    .mockRejectedValue(new Error('Offline'));
  const api = await setup({ requiredChecks: [], configured: false });
  await api.get('/health/ready').expect(200);
  expect(probe).not.toHaveBeenCalled();
});

it('rejects missing service configuration without contacting AAP', async () => {
  const probe = jest.spyOn(AAPClient.prototype, 'executeGetRequest');
  const api = await setup({ configured: false });
  await api.get('/health/ready').expect(503);
  expect(probe).not.toHaveBeenCalled();
});

it.each(['401', '403', '500', 'DNS', 'TLS'])(
  'reports a failed AAP probe as 503 without exposing details: %s',
  async reason => {
    jest
      .spyOn(AAPClient.prototype, 'executeGetRequest')
      .mockRejectedValue(new Error(`private upstream detail: ${reason}`));
    const api = await setup();
    const result = await api
      .get('/health/ready')
      .expect(503, { status: 'unavailable' });
    expect(result.text).not.toContain('private upstream detail');
  },
);

it('bounds stalled response bodies and cancels their request signal', async () => {
  let signal!: AbortSignal;
  jest
    .spyOn(AAPClient.prototype, 'executeGetRequest')
    .mockImplementation(async (_endpoint, _token, _url, value) => {
      signal = value!.signal!;
      return { json: () => new Promise(() => {}) };
    });
  const api = await setup();
  await api.get('/health/ready').expect(503);
  expect(signal.aborted).toBe(true);
});

it('disables anonymous built-in probes, including case/trailing-slash variants', async () => {
  const api = await setup({ includeAap: false });
  for (const path of [
    '/.backstage/health/v1/readiness',
    '/.backstage/health/v1/liveness',
    '/.BACKSTAGE/health/v1/liveness/',
  ]) {
    const result = await api.get(path).expect(404);
    expect(result.text).toBe('');
    await api.get(path).set('Authorization', serviceHeader).expect(404);
  }
});

it('shares the root readiness decision and preserves unrelated plugin routing', async () => {
  const backend = await startHost({
    features: [
      portalReadinessServiceFactory,
      portalRootHealthServiceFactory,
      portalRootHttpRouterServiceFactory,
      portalHealth,
      mockServices.rootConfig.factory({
        data: {
          backend: {
            baseUrl: 'http://localhost:7007',
            listen: { port: 0, host: '127.0.0.1' },
          },
        },
      }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      createBackendPlugin({
        pluginId: 'unrelated',
        register(env) {
          env.registerInit({
            deps: {
              httpRouter: coreServices.httpRouter,
              readiness: portalReadinessServiceRef,
              rootHealth: coreServices.rootHealth,
            },
            async init({ httpRouter, readiness, rootHealth }) {
              readiness.register({ id: 'aap', check: async () => {} });
              httpRouter.use((_req, res) => {
                void rootHealth
                  .getReadiness()
                  .then(result =>
                    res.status(result.status).json(result.payload),
                  );
              });
            },
          });
        },
      }),
    ],
  });
  started.push(backend);
  const result = await request(backend.server)
    .get('/api/unrelated')
    .set('Authorization', serviceHeader)
    .expect(200);
  expect(result.body).toEqual({ status: 'ok' });
});

it('keeps root probes independent of an unavailable authentication service', async () => {
  const credentials = jest
    .fn()
    .mockRejectedValue(new AuthenticationError('Token expired'));
  const backend = await startHost({
    features: [
      portalReadinessServiceFactory,
      portalRootHealthServiceFactory,
      portalRootHttpRouterServiceFactory,
      portalHealth,
      mockServices.rootConfig.factory({
        data: {
          backend: {
            baseUrl: 'http://localhost:7007',
            listen: { port: 0, host: '127.0.0.1' },
          },
        },
      }),
      createServiceFactory({
        service: coreServices.httpAuth,
        deps: {},
        factory: () => mockServices.httpAuth.mock({ credentials }),
      }),
    ],
  });
  started.push(backend);
  for (const path of ['/health/live', '/health/ready']) {
    await request(backend.server)
      .get(path)
      .set('Authorization', 'Bearer expired')
      .expect(path.endsWith('/live') ? 200 : 503);
  }
  expect(credentials).not.toHaveBeenCalled();
});

it('fails readiness closed if a custom host omits the root-health adapter', async () => {
  const backend = await startHost({
    features: [
      portalRootHttpRouterServiceFactory,
      portalHealth,
      mockServices.rootConfig.factory({
        data: {
          backend: {
            baseUrl: 'http://localhost:7007',
            listen: { port: 0, host: '127.0.0.1' },
          },
        },
      }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
    ],
  });
  started.push(backend);
  const result = await request(backend.server).get('/health/ready').expect(503);
  await request(backend.server).get('/health/live').expect(200);
  expect(result.body).toEqual({ status: 'unavailable' });
});
