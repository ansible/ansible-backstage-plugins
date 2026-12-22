/**
 * @jest-environment node
 */
import { FetchLike, OCIClient } from './OCIClient';
import { RegistryError } from './types';
import type { RegistryConnection } from './types';

const HOST = 'https://mock.registry';
const REPOSITORY = 'team/collection';

function connection(): RegistryConnection {
  return { name: 'mock', url: HOST, auth: { type: 'anonymous' } };
}

function client(fetch: FetchLike): OCIClient {
  return new OCIClient(connection(), { fetch });
}

function consume(
  gen: AsyncGenerator<string, void, unknown>,
): Promise<string[]> {
  return (async () => {
    const names: string[] = [];
    for await (const name of gen) names.push(name);
    return names;
  })();
}

/** A tags page whose body is null while the status is still 200. */
function nullBodyPage(): Response {
  return new Response(null, {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('inventory page body bounds', () => {
  it('rejects a 200 catalog page without a body stream', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === '/v2/_catalog') return nullBodyPage();
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listRepositories(100, { strict: true })),
    ).rejects.toThrow('registry page body was not readable');
  });

  it('rejects a 200 tags page without a body stream', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === `/v2/${REPOSITORY}/tags/list`) return nullBodyPage();
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toThrow('registry page body was not readable');
  });

  it('rejects a catalog page whose announced size exceeds the read limit', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === '/v2/_catalog')
        return new Response('{"repositories":[]}', {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-length': '999999999',
          },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listRepositories(100, { strict: true })),
    ).rejects.toThrow('registry page body exceeded the read limit');
  });

  it('rejects a tags page whose announced size exceeds the read limit', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(JSON.stringify({ name: REPOSITORY, tags: [] }), {
          status: 200,
          headers: { 'content-length': '999999999' },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toThrow('registry page body exceeded the read limit');
  });

  it('rejects a catalog page whose body is not valid UTF-8', async () => {
    const raw = Buffer.from([0xff, 0xfe, 0xfd]);
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === '/v2/_catalog')
        return new Response(raw, {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-length': String(raw.length),
          },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listRepositories(100, { strict: true })),
    ).rejects.toThrow('registry page body was not valid UTF-8');
  });

  it('rejects a tags page whose body is not valid UTF-8', async () => {
    const raw = Buffer.from([0xff, 0xfe, 0xfd]);
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(raw, {
          status: 200,
          headers: { 'content-length': String(raw.length) },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toThrow('registry page body was not valid UTF-8');
  });

  it('rejects a catalog page whose stream fails mid-read', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === '/v2/_catalog')
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.error(new Error('connection reset'));
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listRepositories(100, { strict: true })),
    ).rejects.toThrow('registry page body could not be read');
  });

  it('rejects a tags page whose stream fails mid-read', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.error(new Error('connection reset'));
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toThrow('registry page body could not be read');
  });
});

describe('inventory pagination bounds', () => {
  it('throws after MAX_INVENTORY_PAGES continuation pages', async () => {
    // Non-strict tags listing. Every page carries the same Link header
    // pointing at the next query, so the walk runs out of pages to
    // visit rather than revisiting one (strict mode would refuse the
    // repeat sooner).
    let requests = 0;
    const oci = client(async url => {
      const { pathname } = new URL(url);
      // /v2/ is handled above (token priming): keep this branch so the
      // priming request stays out of the requests count below.
      if (pathname === '/v2/') return new Response(null);
      if (pathname === `/v2/${REPOSITORY}/tags/list`) {
        requests += 1;
        // Unique continuation per page so strict mode's repeat check
        // never fires; only the page cap ends the walk.
        return new Response(
          JSON.stringify({ name: REPOSITORY, tags: [`tag${requests}`] }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              link: `<${HOST}/v2/${REPOSITORY}/tags/list?n=100&after=x${requests}>; rel="next"`,
            },
          },
        );
      }
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toThrow('registry pagination exceeded the page limit');
    expect(requests).toBe(1000);
  });

  it('throws on the strict catalog walk at the page limit', async () => {
    let requests = 0;
    const oci = client(async url => {
      const { pathname } = new URL(url);
      if (pathname === '/v2/') return new Response(null);
      if (pathname === '/v2/' || pathname.startsWith('/v2/_catalog')) {
        requests += 1;
        // Unique continuation per page so strict mode's repeat check
        // never fires; only the page cap ends the walk.
        return new Response(JSON.stringify({ repositories: ['r'] }), {
          status: 200,
          headers: {
            'content-type': 'application/json',
            link: `</v2/_catalog?last=${requests}>; rel="next"`,
          },
        });
      }
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listRepositories(100, { strict: true })),
    ).rejects.toThrow('registry pagination exceeded the page limit');
    expect(requests).toBe(1000);
  });
});

describe('inventory page error classes', () => {
  it('rejects with RegistryError carrying the connection name', async () => {
    const oci = client(async url => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(Buffer.from([0xff, 0xfe, 0xfd]), {
          status: 200,
          headers: { 'content-length': '3' },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toMatchObject({
      name: 'RegistryError',
      registry: 'mock',
    });
  });

  it('rejects a page that fails pagination bounds with RegistryError', async () => {
    const oci = client(async url => {
      const { pathname } = new URL(url);
      if (pathname === '/v2/') return new Response(null);
      if (pathname === `/v2/${REPOSITORY}/tags/list`)
        return new Response(JSON.stringify({ name: REPOSITORY, tags: ['a'] }), {
          status: 200,
          headers: { link: `</v2/${REPOSITORY}/tags/list?n=100>; rel="next"` },
        });
      return new Response(null, { status: 404 });
    });

    await expect(
      consume(oci.listTags(REPOSITORY, 100)),
    ).rejects.toBeInstanceOf(RegistryError);
  });
});
