import { EventEmitter } from 'node:events';
import { test, expect, Page, Response } from '@playwright/test';
import { getBackstageToken } from '../../utils/backstage-api';

const origin = 'https://portal.example';
const refreshUrl = `${origin}/api/auth/rhaap/refresh?env=production`;

function response(
  body: unknown = { backstageIdentity: { token: 'identity-token' } },
  status = 200,
  url = refreshUrl,
  method = 'GET',
): Response {
  return {
    url: () => url,
    status: () => status,
    request: () => ({ method: () => method }),
    json: async () => body,
  } as unknown as Response;
}

function mockPage(navigate: (events: EventEmitter) => void) {
  const events = new EventEmitter();
  const page = Object.assign(events, {
    goto: async () => navigate(events),
    evaluate: () => {
      throw new Error('The helper must not issue a browser-side refresh');
    },
  });
  return { page: page as unknown as Page, events };
}

let previousBaseUrl: string | undefined;
let previousProvider: string | undefined;
let previousEnvironment: string | undefined;

test.beforeEach(() => {
  previousBaseUrl = process.env.BASE_URL;
  previousProvider = process.env.BACKSTAGE_AUTH_PROVIDER;
  previousEnvironment = process.env.BACKSTAGE_AUTH_ENV;
  process.env.BASE_URL = origin;
  delete process.env.BACKSTAGE_AUTH_PROVIDER;
  delete process.env.BACKSTAGE_AUTH_ENV;
});

test.afterEach(() => {
  for (const [key, value] of [
    ['BASE_URL', previousBaseUrl],
    ['BACKSTAGE_AUTH_PROVIDER', previousProvider],
    ['BACKSTAGE_AUTH_ENV', previousEnvironment],
  ]) {
    if (value === undefined) delete process.env[key!];
    else process.env[key!] = value;
  }
});

test('captures an immediate frontend response without a competing refresh', async () => {
  const { page, events } = mockPage(emitter => {
    emitter.emit('response', response());
    emitter.emit('response', response({}, 401));
  });
  await expect(getBackstageToken(page)).resolves.toBe('identity-token');
  expect(events.listenerCount('response')).toBe(0);
});

test('ignores responses from a different origin, provider, environment or method', async () => {
  const { page, events } = mockPage(emitter => {
    for (const url of [
      refreshUrl.replace(origin, 'https://other.example'),
      refreshUrl.replace('/rhaap/', '/github/'),
      refreshUrl.replace('production', 'development'),
    ]) {
      emitter.emit('response', response({}, 401, url));
    }
    emitter.emit('response', response({}, 401, refreshUrl, 'POST'));
    emitter.emit('response', response());
  });
  await expect(getBackstageToken(page)).resolves.toBe('identity-token');
  expect(events.listenerCount('response')).toBe(0);
});

for (const status of [401, 500]) {
  test(`preserves frontend HTTP ${status} failures`, async () => {
    const { page, events } = mockPage(emitter => {
      emitter.emit('response', response({}, status));
    });
    await expect(getBackstageToken(page)).rejects.toThrow(`HTTP ${status}`);
    expect(events.listenerCount('response')).toBe(0);
  });
}

for (const body of [
  null,
  {},
  { backstageIdentity: { token: '' } },
  { backstageIdentity: { token: '   ' } },
  { backstageIdentity: { token: 42 } },
]) {
  test(`rejects missing or invalid identity tokens: ${JSON.stringify(
    body,
  )}`, async () => {
    const { page, events } = mockPage(emitter => {
      emitter.emit('response', response(body));
    });
    await expect(getBackstageToken(page)).rejects.toThrow('no identity token');
    expect(events.listenerCount('response')).toBe(0);
  });
}

test('cleans up after a response body read failure', async () => {
  const { page, events } = mockPage(emitter => {
    const failed = response();
    failed.json = async () => {
      throw new Error('Body unavailable');
    };
    emitter.emit('response', failed);
  });
  await expect(getBackstageToken(page)).rejects.toThrow('Could not read');
  expect(events.listenerCount('response')).toBe(0);
});

test('cleans up when navigation fails', async () => {
  const { page, events } = mockPage(() => {
    throw new Error('Navigation failed');
  });
  await expect(getBackstageToken(page)).rejects.toThrow('Navigation failed');
  expect(events.listenerCount('response')).toBe(0);
});

test('times out clearly and removes its listener when no refresh occurs', async () => {
  const { page, events } = mockPage(() => {});
  await expect(getBackstageToken(page, 10)).rejects.toThrow(
    'Timed out waiting',
  );
  expect(events.listenerCount('response')).toBe(0);
});

test('honors an explicitly configured provider and environment', async () => {
  process.env.BACKSTAGE_AUTH_PROVIDER = 'custom';
  process.env.BACKSTAGE_AUTH_ENV = 'development';
  const { page, events } = mockPage(emitter => {
    emitter.emit(
      'response',
      response(
        undefined,
        200,
        `${origin}/api/auth/custom/refresh?env=development`,
      ),
    );
  });
  await expect(getBackstageToken(page)).resolves.toBe('identity-token');
  expect(events.listenerCount('response')).toBe(0);
});
