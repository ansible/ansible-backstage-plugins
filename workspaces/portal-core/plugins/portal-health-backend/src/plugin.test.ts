/** @jest-environment node */
import {
  coreServices,
  createBackendPlugin,
  createServiceFactory,
  type RootHealthService,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  createPortalReadinessServiceFactory,
  portalHealthServiceRef,
  portalReadinessServiceRef,
  type PortalReadiness,
} from '@ansible/portal-plugin-node';
import { portalHealthPlugin } from './plugin';
import { portalRootHealthServiceFactory } from './rootHealth';

const started: Awaited<ReturnType<typeof startTestBackend>>[] = [];
afterEach(async () => {
  await Promise.all(started.splice(0).map(backend => backend.stop()));
  jest.restoreAllMocks();
});

async function setup(
  options: { adapter?: boolean; rootHealth?: RootHealthService } = {},
) {
  let readiness!: PortalReadiness;
  const check = jest.fn().mockResolvedValue(undefined);
  const features: NonNullable<
    Parameters<typeof startTestBackend>[0]['features']
  > = [
    portalHealthPlugin,
    createPortalReadinessServiceFactory({
      defaultRequiredChecks: ['dependency'],
    }),
    mockServices.rootConfig.factory({
      data: {
        portal: { health: { readiness: { cacheTtlMs: 0, timeoutMs: 50 } } },
      },
    }),
    mockServices.httpAuth.factory({
      defaultCredentials: mockCredentials.none(),
    }),
    createBackendPlugin({
      pluginId: 'health-contributor',
      register(reg) {
        reg.registerInit({
          deps: {
            readiness: portalReadinessServiceRef,
            health: portalHealthServiceRef,
            lifecycle: coreServices.lifecycle,
          },
          async init({ readiness: instance, health, lifecycle }) {
            readiness = instance;
            lifecycle.addShutdownHook(
              readiness.register({ id: 'dependency', check }),
            );
            health
              .forPlugin('health-contributor')
              .push({ state: 'READY', message: 'private diagnostic detail' });
          },
        });
      },
    }),
  ];
  if (options.rootHealth) {
    features.push(
      createServiceFactory({
        service: coreServices.rootHealth,
        deps: {},
        factory: () => options.rootHealth!,
      }),
    );
  } else if (options.adapter !== false) {
    features.push(portalRootHealthServiceFactory);
  }
  const backend = await startTestBackend({ features });
  started.push(backend);
  async function request(path: string, headers?: Record<string, string>) {
    const response = await fetch(
      `http://localhost:${backend.server.port()}${path}`,
      { headers },
    );
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? JSON.parse(text) : undefined,
    };
  }
  return { request, readiness, check };
}

it('serves minimal anonymous probes and recovers when a required dependency recovers', async () => {
  const { request, check } = await setup();
  const live = await request('/health/live');
  expect(live).toMatchObject({ status: 200, body: { status: 'ok' } });
  expect(live.headers.get('cache-control')).toBe('no-store');
  expect(check).not.toHaveBeenCalled();
  expect(await request('/health/ready')).toMatchObject({
    status: 200,
    body: { status: 'ok' },
  });
  check.mockRejectedValueOnce(new Error('private dependency error'));
  const unavailable = await request('/health/ready');
  expect(unavailable.status).toBe(503);
  expect(unavailable.body).toEqual({ status: 'unavailable' });
  expect(unavailable.headers.get('cache-control')).toBe('no-store');
  expect(await request('/health/ready')).toMatchObject({
    status: 200,
    body: { status: 'ok' },
  });
});

it('requires full user/service credentials for diagnostic status without a wildcard probe exemption', async () => {
  const { request, check } = await setup();
  const path = '/api/portal-health/status';
  const deniedHeaders: Array<Record<string, string> | undefined> = [
    undefined,
    { Authorization: mockCredentials.user.invalidHeader() },
    { Authorization: mockCredentials.service.invalidHeader() },
    { Cookie: mockCredentials.limitedUser.cookie() },
  ];
  for (const headers of deniedHeaders) {
    expect((await request(path, headers)).status).toBe(401);
  }
  for (const header of [
    mockCredentials.user.header(),
    mockCredentials.service.header(),
  ]) {
    const status = await request(path, { Authorization: header });
    expect(status.status).toBe(200);
    expect(status.body).toEqual({
      'health-contributor': {
        state: 'READY',
        message: 'private diagnostic detail',
      },
    });
  }
  expect((await request('/health/status')).status).toBe(404);
  expect((await request('/health/ready/details')).status).toBe(404);
  expect(check).not.toHaveBeenCalled();
});

it('fails readiness closed when the host omits the Portal adapter', async () => {
  const { request, check } = await setup({ adapter: false });
  expect(await request('/health/ready')).toMatchObject({
    status: 503,
    body: { status: 'unavailable' },
  });
  expect(check).not.toHaveBeenCalled();
});

it.each([200, 503, 'throw'] as const)(
  'sanitizes custom host liveness results (%s)',
  async outcome => {
    const liveness =
      outcome === 'throw'
        ? jest.fn().mockRejectedValue(new Error('private host error'))
        : jest.fn().mockResolvedValue({
            status: outcome,
            payload: { diagnostics: 'private host detail' },
          });
    const { request } = await setup({
      rootHealth: mockServices.rootHealth.mock({ getLiveness: liveness }),
    });
    const result = await request('/health/live');
    expect(result.status).toBe(outcome === 200 ? 200 : 503);
    expect(result.body).toEqual({
      status: outcome === 200 ? 'ok' : 'unavailable',
    });
  },
);

it('sanitizes an unexpected readiness service failure', async () => {
  const { request, readiness } = await setup();
  jest
    .spyOn(readiness, 'snapshot')
    .mockRejectedValueOnce(new Error('private aggregation error'));
  const result = await request('/health/ready');
  expect(result.status).toBe(503);
  expect(result.body).toEqual({ status: 'unavailable' });
});
