/** @jest-environment node */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { AAPClient } from './AAPClient';

it('cancels actual HTTP response-body consumption through the shared GET transport', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{"results":[');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const client = new AAPClient({
      rootConfig: new ConfigReader({
        ansible: {
          rhaap: {
            baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          },
        },
      }),
      logger: mockServices.logger.mock(),
    });
    const controller = new AbortController();
    const response = await client.executeGetRequest(
      'api/gateway/v1/me/',
      'test-token',
      undefined,
      { signal: controller.signal },
    );
    const body = response.json();
    controller.abort();
    await expect(body).rejects.toThrow();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve())),
    );
  }
});

it('rejects redirects when only the redirect control is supplied', async () => {
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url!);
    res.writeHead(302, { Location: '/login' });
    res.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const client = new AAPClient({
      rootConfig: new ConfigReader({
        ansible: {
          rhaap: {
            baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          },
        },
      }),
      logger: mockServices.logger.mock(),
    });
    await expect(
      client.executeGetRequest('api/gateway/v1/me/', 'test-token', undefined, {
        redirect: 'error',
      }),
    ).rejects.toThrow();
    expect(paths).toEqual(['/api/gateway/v1/me/']);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve())),
    );
  }
});
