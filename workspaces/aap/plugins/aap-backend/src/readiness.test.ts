/** @jest-environment node */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AAPClient } from '@ansible/aap-node';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  PortalReadiness,
  portalReadinessServiceRef,
} from '@ansible/portal-plugin-node';
import aapBackend from './index';
import { ConfigReader } from '@backstage/config';
import { createAapReadinessCheck } from './readiness';

const configured = {
  ansible: {
    rhaap: { baseUrl: 'https://aap.example.test', token: 'test-service-token' },
  },
};
afterEach(() => jest.restoreAllMocks());

const identity = { results: [{ id: 1, username: 'service' }] };

it('uses the existing AAP transport with service credentials and cancellation', async () => {
  const service = {
    executeGetRequest: jest
      .fn()
      .mockResolvedValue({ json: async () => identity }),
  };
  const signal = new AbortController().signal;
  await createAapReadinessCheck(new ConfigReader(configured), service).check(
    signal,
  );
  expect(service.executeGetRequest).toHaveBeenCalledWith(
    'api/gateway/v1/me/',
    'test-service-token',
    undefined,
    { signal, redirect: 'error' },
  );
});

it.each([
  {},
  { ansible: { rhaap: { baseUrl: 'https://aap.example.test' } } },
  { ansible: { rhaap: { token: 'test-token' } } },
])('rejects missing configuration without making a request', async data => {
  const service = { executeGetRequest: jest.fn() };
  await expect(
    createAapReadinessCheck(new ConfigReader(data), service).check(
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(service.executeGetRequest).not.toHaveBeenCalled();
});

it.each([
  {},
  { results: [] },
  { results: [{ id: 0, username: 'service' }] },
  { results: [{ id: 1 }] },
  null,
])('rejects invalid gateway responses %j', async data => {
  const service = {
    executeGetRequest: jest.fn().mockResolvedValue({ json: async () => data }),
  };
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      new AbortController().signal,
    ),
  ).rejects.toThrow(/Invalid AAP/);
});

it.each(['401', '403', '500', 'DNS error', 'TLS error'])(
  'propagates transport failure %s',
  async message => {
    const error = new Error(message);
    const service = { executeGetRequest: jest.fn().mockRejectedValue(error) };
    await expect(
      createAapReadinessCheck(new ConfigReader(configured), service).check(
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  },
);

it('rejects cancellation before requesting and after response-body reading', async () => {
  const controller = new AbortController();
  const service = {
    executeGetRequest: jest.fn().mockResolvedValue({
      json: async () => {
        controller.abort();
        return identity;
      },
    }),
  };
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      controller.signal,
    ),
  ).rejects.toThrow();
  service.executeGetRequest.mockClear();
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      controller.signal,
    ),
  ).rejects.toThrow();
  expect(service.executeGetRequest).not.toHaveBeenCalled();
});

it('does not treat a redirect to a login response as accepted gateway credentials', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/api/gateway/v1/me/') {
      res.writeHead(302, { Location: '/login' });
      res.end();
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(identity));
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const config = new ConfigReader({
      ansible: {
        rhaap: {
          baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          token: 'test-service-token',
        },
      },
    });
    const client = new AAPClient({
      rootConfig: config,
      logger: mockServices.logger.mock(),
    });
    await expect(
      createAapReadinessCheck(config, client).check(
        new AbortController().signal,
      ),
    ).rejects.toThrow();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve())),
    );
  }
});

it.each([
  'not-a-url',
  'ftp://aap.example.test',
  'https://user@aap.example.test',
  'https://:password@aap.example.test',
])(
  'rejects an invalid or credential-bearing gateway URL: %s',
  async baseUrl => {
    const service = { executeGetRequest: jest.fn() };
    await expect(
      createAapReadinessCheck(
        new ConfigReader({
          ansible: { rhaap: { baseUrl, token: 'test-token' } },
        }),
        service,
      ).check(new AbortController().signal),
    ).rejects.toThrow();
    expect(service.executeGetRequest).not.toHaveBeenCalled();
  },
);

it.each([
  'unexpected',
  { results: {} },
  { results: [{ id: 1.5, username: 'service' }] },
  { results: [{ id: 1, username: '' }] },
  { results: [identity.results[0], identity.results[0]] },
])('rejects structurally invalid identity data %j', async data => {
  const service = {
    executeGetRequest: jest.fn().mockResolvedValue({ json: async () => data }),
  };
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      new AbortController().signal,
    ),
  ).rejects.toThrow(/Invalid AAP/);
});

it('registers gateway readiness without template access and unregisters it on plugin shutdown', async () => {
  const readiness = new PortalReadiness({
    requiredChecks: ['aap'],
    cacheTtlMs: 0,
  });
  const probe = jest
    .spyOn(AAPClient.prototype, 'executeGetRequest')
    .mockResolvedValue({ json: async () => identity });
  const backend = await startTestBackend({
    features: [
      aapBackend,
      mockServices.rootConfig.factory({ data: configured }),
      createServiceFactory({
        service: portalReadinessServiceRef,
        deps: {},
        factory: () => readiness,
      }),
    ],
  });
  try {
    readiness.markStarted();
    expect(await readiness.snapshot()).toEqual({
      ready: true,
      checks: { aap: 'ready' },
    });
    expect(probe).toHaveBeenCalledTimes(1);
  } finally {
    await backend.stop();
  }
  expect(await readiness.snapshot()).toEqual({
    ready: false,
    checks: { aap: 'unregistered' },
  });
});
