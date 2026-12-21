/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { FetchLike, OCIClient } from './OCIClient';
import { RegistryVerificationError } from './types';
import { isVerifiedOciDigest } from './discovery';

const host = 'https://mock.registry';
const repository = 'team/collection';
const manifest = '{"schemaVersion":2,"layers":[]}';
const digest = `sha256:${createHash('sha256').update(manifest).digest('hex')}`;
const manifestPath = `/v2/${repository}/manifests/${digest}`;
const blobPath = `/v2/${repository}/blobs/${digest}`;

it('accepts verified sha256 and sha512 digests', () => {
  expect(isVerifiedOciDigest(digest)).toBe(true);
  expect(isVerifiedOciDigest(`sha512:${'a'.repeat(128)}`)).toBe(true);
  expect(isVerifiedOciDigest('latest')).toBe(false);
  expect(isVerifiedOciDigest('sha256:abc')).toBe(false);
});

function client(fetch: FetchLike, timeoutMs?: number) {
  return new OCIClient(
    { name: 'mock', url: host, auth: { type: 'anonymous' } },
    { fetch, timeoutMs },
  );
}

function readManifest(oci: OCIClient) {
  return oci.getManifest(repository, digest, { maxBytes: 1024 });
}

it('rejects bounded tag manifest reads before making a request', async () => {
  const requests: string[] = [];
  const oci = client(async url => {
    requests.push(url);
    return new Response(manifest);
  });

  await expect(
    oci.getManifest(repository, 'latest', { maxBytes: 1024 }),
  ).rejects.toMatchObject({
    name: 'RegistryError',
    registry: 'mock',
  });
  expect(requests).toEqual([]);
});

it('rejects verified manifest bytes that are not valid UTF-8', async () => {
  const raw = Buffer.from(
    '7b22736368656d6156657273696f6e223a322c226c6179657273223a5b5dff',
    'hex',
  );
  const badDigest = `sha256:${createHash('sha256').update(raw).digest('hex')}`;
  const oci = client(async url => {
    const path = new URL(url).pathname;
    if (path === '/v2/') return new Response(null);
    if (path === `/v2/${repository}/manifests/${badDigest}`)
      return new Response(raw);
    return new Response(null, { status: 404 });
  });

  await expect(
    oci.getManifest(repository, badDigest, { maxBytes: 1024 }),
  ).rejects.toThrow(RegistryVerificationError);
});

it('rejects verified manifest bytes that are not valid JSON', async () => {
  const raw = Buffer.from('not json at all');
  const badDigest = `sha256:${createHash('sha256').update(raw).digest('hex')}`;
  const oci = client(async url => {
    const path = new URL(url).pathname;
    if (path === '/v2/') return new Response(null);
    if (path === `/v2/${repository}/manifests/${badDigest}`)
      return new Response(raw);
    return new Response(null, { status: 404 });
  });

  await expect(
    oci.getManifest(repository, badDigest, { maxBytes: 1024 }),
  ).rejects.toThrow(RegistryVerificationError);
});

it('rejects a bounded manifest whose bytes do not match the requested digest', async () => {
  const oci = client(async url => {
    const path = new URL(url).pathname;
    if (path === '/v2/') return new Response(null);
    if (path === manifestPath) return new Response(`${manifest} `);
    return new Response(null, { status: 404 });
  });

  await expect(readManifest(oci)).rejects.toThrow(RegistryVerificationError);
});

it.each([-1, Number.MAX_SAFE_INTEGER + 1])(
  'rejects an invalid bounded byte limit before making a request: %s',
  async maxBytes => {
    const requests: string[] = [];
    const oci = client(async url => {
      requests.push(url);
      return new Response(manifest);
    });

    await expect(
      oci.getManifest(repository, digest, { maxBytes }),
    ).rejects.toMatchObject({ name: 'RegistryError', registry: 'mock' });
    expect(requests).toEqual([]);
  },
);

function challenge(cancel?: () => void) {
  return new Response(new ReadableStream({ cancel }), {
    status: 401,
    headers: {
      'www-authenticate': `Bearer realm="${host}/token",scope="repository:${repository}:pull"`,
    },
  });
}

it('cancels the priming and challenged responses before dependent requests', async () => {
  const events: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    const auth = init?.headers?.Authorization;
    if (pathname === '/v2/') {
      events.push('prime');
      return challenge(() => {
        events.push('cancel prime');
      });
    }
    if (pathname === '/token') {
      if (searchParams.has('scope')) {
        events.push('scoped exchange');
        return Response.json({ access_token: 'scoped-token', expires_in: 300 });
      }
      events.push('primed exchange');
      return Response.json({ token: 'primed-token' });
    }
    events.push(`${pathname} ${auth}`);
    if (auth === 'Bearer primed-token') {
      return challenge(() => {
        events.push('cancel challenge');
      });
    }
    return new Response(manifest);
  };
  await expect(readManifest(client(fetch))).resolves.toMatchObject({ digest });
  expect(events).toEqual([
    'prime',
    'cancel prime',
    'primed exchange',
    `${manifestPath} Bearer primed-token`,
    'cancel challenge',
    'scoped exchange',
    `${manifestPath} Bearer scoped-token`,
  ]);
});

it('cancels the final response when the authenticated retry fails', async () => {
  const cancel = jest.fn();
  const oci = client(async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname === '/v2/') return new Response(null);
    if (pathname === '/token') return Response.json({ token: 'scoped-token' });
    if (!init?.headers?.Authorization) return challenge();
    return new Response(new ReadableStream({ cancel }), { status: 403 });
  });
  await expect(readManifest(oci)).rejects.toMatchObject({ status: 403 });
  expect(cancel).toHaveBeenCalledTimes(1);
});

it.each(['announced size', 'streamed size', 'error status'])(
  'cancels an unusable token response: %s',
  async testCase => {
    const cancel = jest.fn();
    const tokenResponse = new Response(
      new ReadableStream({
        start(controller) {
          if (testCase === 'streamed size')
            controller.enqueue(new Uint8Array(64 * 1024 + 1));
        },
        cancel,
      }),
      {
        status: testCase === 'error status' ? 403 : 200,
        headers:
          testCase === 'announced size' ? { 'content-length': '65537' } : {},
      },
    );
    const fetch = jest.fn(async (url: string) => {
      const { pathname } = new URL(url);
      if (pathname === '/v2/') return new Response(null);
      if (pathname === '/token') return tokenResponse;
      return challenge();
    });
    await expect(readManifest(client(fetch))).rejects.toMatchObject({
      status: 401,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(3);
  },
);

it.each([
  null,
  { token: 123 },
  { token: 'not a bearer token' },
  { token: 'a'.repeat(16 * 1024 + 1) },
])('does not retry with an invalid bearer token (case %#)', async body => {
  const fetch = jest.fn(async (url: string) => {
    const { pathname } = new URL(url);
    if (pathname === '/v2/') return new Response(null);
    if (pathname === '/token') return Response.json(body);
    return challenge();
  });
  await expect(readManifest(client(fetch))).rejects.toMatchObject({
    status: 401,
  });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it.each(['token', 'manifest', 'blob'])(
  'keeps the fallback deadline active after %s headers arrive',
  async target => {
    // Exercise the explicit timer path, whose timer used to be cleared at headers.
    const timeout = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout')!;
    Object.defineProperty(AbortSignal, 'timeout', {
      ...timeout,
      value: undefined,
    });
    jest.useFakeTimers();
    try {
      const cancel = jest.fn();
      const stalled = () => new Response(new ReadableStream({ cancel }));
      const oci = client(async url => {
        switch (new URL(url).pathname) {
          case '/v2/':
            return new Response(null);
          case '/token':
            return stalled();
          case manifestPath:
            return target === 'token' ? challenge() : stalled();
          case blobPath:
            return stalled();
          default:
            throw new Error('unexpected URL');
        }
      }, 100);
      const read =
        target === 'blob'
          ? oci.getBlob(
              repository,
              { digest, size: 1, mediaType: 'text/plain' },
              { maxBytes: 1024 },
            )
          : readManifest(oci);
      await Promise.all([
        expect(read).rejects.toMatchObject({ name: 'AbortError' }),
        jest.advanceTimersByTimeAsync(100),
      ]);
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
      Object.defineProperty(AbortSignal, 'timeout', timeout);
    }
  },
);
