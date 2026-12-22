/** @jest-environment node */
import {
  coreServices,
  createBackendPlugin,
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

async function setup(options: { adapter?: boolean } = {}) {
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
        backend: { health: { headers: { 'Cache-Control': 'no-store' } } },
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
  if (options.adapter !== false) features.push(portalRootHealthServiceFactory);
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
  const live = await request('/.backstage/health/v1/liveness');
  expect(live).toMatchObject({ status: 200, body: { status: 'ok' } });
  expect(live.headers.get('cache-control')).toBe('no-store');
  expect(check).not.toHaveBeenCalled();
  expect(await request('/.backstage/health/v1/readiness')).toMatchObject({
    status: 200,
    body: { status: 'ok' },
  });
  check.mockRejectedValueOnce(new Error('private dependency error'));
  const unavailable = await request('/.backstage/health/v1/readiness');
  expect(unavailable.status).toBe(503);
  expect(unavailable.body).toEqual({ status: 'unavailable' });
  expect(unavailable.headers.get('cache-control')).toBe('no-store');
  expect(await request('/.backstage/health/v1/readiness')).toMatchObject({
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
  expect((await request('/health/live')).status).toBe(404);
  expect((await request('/health/ready')).status).toBe(404);
  expect((await request('/health/status')).status).toBe(404);
  expect(
    (await request('/.backstage/health/v1/readiness/details')).status,
  ).toBe(404);
  expect(check).not.toHaveBeenCalled();
});

it('requires explicit host integration to replace Backstage default readiness', async () => {
  const { request, check } = await setup({ adapter: false });
  expect(await request('/.backstage/health/v1/readiness')).toMatchObject({
    status: 200,
    body: { status: 'ok' },
  });
  expect(check).not.toHaveBeenCalled();
});

it('sanitizes an unexpected readiness service failure', async () => {
  const { request, readiness } = await setup();
  jest
    .spyOn(readiness, 'snapshot')
    .mockRejectedValueOnce(new Error('private aggregation error'));
  const result = await request('/.backstage/health/v1/readiness');
  expect(result.status).toBe(503);
  expect(result.body).toEqual({ status: 'unavailable' });
});
