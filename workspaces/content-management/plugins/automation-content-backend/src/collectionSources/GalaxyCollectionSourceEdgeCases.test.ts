/**
 * @jest-environment node
 */
import {
  GalaxyCollectionSource,
  type GalaxyConfig,
} from './GalaxyCollectionSource';

const BASE_URL = 'https://galaxy.example.com';
const COLLECTIONS_PATH =
  '/api/v3/plugin/ansible/content/published/collections/index/';

function galaxyConfig(overrides: Partial<GalaxyConfig> = {}): GalaxyConfig {
  return {
    baseUrl: BASE_URL,
    namespaces: ['ansible'],
    ...overrides,
  };
}

function collectionIndexPage(
  data: Array<{
    namespace: string;
    name: string;
    version: string;
    deprecated?: boolean;
  }>,
  next: string | null = null,
) {
  return {
    meta: { count: data.length },
    links: { next, previous: null, first: '', last: '' },
    data: data.map(d => ({
      namespace: d.namespace,
      name: d.name,
      deprecated: d.deprecated ?? false,
      highest_version: { version: d.version },
      versions_url: '',
      href: '',
      created_at: '',
      updated_at: '',
      download_count: 0,
    })),
  };
}

function versionDetail(
  namespace: string,
  name: string,
  version: string,
  metadata: Record<string, unknown> = {},
) {
  return {
    version,
    namespace: { name: namespace },
    name,
    metadata: {
      authors: ['Test Author'],
      description: `Collection ${namespace}.${name}`,
      tags: ['test'],
      repository: 'https://github.com/example/repo',
      ...metadata,
    },
  };
}

type MockRoute = {
  path: string;
  body: unknown;
  status?: number;
};

function mockFetch(routes: MockRoute[]): { fetch: typeof fetch } {
  return {
    fetch: async (input: string | URL | Request) => {
      let href: string;
      if (typeof input === 'string') {
        href = input;
      } else if (input instanceof URL) {
        href = input.href;
      } else {
        href = input.url;
      }
      const url = new URL(href);
      const pathWithSearch = url.pathname + url.search;
      const route = [...routes]
        .sort((a, b) => b.path.length - a.path.length)
        .find(r => pathWithSearch.startsWith(r.path));
      if (!route) {
        return new Response(null, { status: 404 }) as Response;
      }
      return new Response(JSON.stringify(route.body), {
        status: route.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      }) as Response;
    },
  };
}

/**
 * Wrap a fetch mock so a test can assert request counts.
 */
function countingMockFetch(inner: { fetch: typeof fetch }) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      return inner.fetch(input, init);
    }) as typeof fetch,
  };
}

/** A fetch mock that counts calls and always returns the same page. */
function loopingFetch(): { fetch: typeof fetch; calls: number } {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    fetch: async () => {
      calls += 1;
      return new Response(
        JSON.stringify(
          collectionIndexPage(
            [],
            `${BASE_URL}${COLLECTIONS_PATH}?namespace=ansible&limit=100&offset=0`,
          ),
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ) as Response;
    },
  };
}

describe('GalaxyCollectionSource edge cases', () => {
  it('marks the scan incomplete when the next link leaves the origin', async () => {
    // The off-origin next link throws inside listCollections, which
    // the namespace loop catches: the scan completes with no entities
    // and complete: false, matching the repo's error convention.
    const fetchApi = countingMockFetch(
    mockFetch([
      {
        path: `${COLLECTIONS_PATH}?namespace=ansible`,
        body: collectionIndexPage(
          [{ namespace: 'ansible', name: 'netcommon', version: '8.0.0' }],
          'https://evil.example.com/api/v3/collections/',
        ),
      },
      // If the origin check regresses, this route serves the off-origin
      // page and the fetch-count assertion below fails.
      {
        path: '/api/v3/collections/',
        body: collectionIndexPage([], null),
      },
    ]),
  );

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
  
  // Only the initial page is fetched: the off-origin link must be
  // rejected before any request leaves the configured origin.
  expect(fetchApi.calls).toBe(1);});

  it('stops after MAX_PAGE_HOPS continuation pages and marks incomplete', async () => {
    const fetchApi = loopingFetch();
    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);

    // The hop cap throws inside listCollections; the namespace loop
    // catches it like any listing failure, so the scan ends incomplete
    // after exactly MAX_PAGE_HOPS + 1 page fetches rather than looping.
    const result = await source.scan();
    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
    expect(fetchApi.calls).toBe(1001);
  });

  it('includes the homepage link when meta.homepage is a valid URL', async () => {
    const fetchApi = mockFetch([
      {
        path: `${COLLECTIONS_PATH}?namespace=ansible`,
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'netcommon', version: '8.0.0' },
        ]),
      },
      {
        path: `${COLLECTIONS_PATH}ansible/netcommon/versions/8.0.0/`,
        body: versionDetail('ansible', 'netcommon', '8.0.0', {
          homepage: 'https://docs.ansible.com',
        }),
      },
    ]);

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0]?.metadata?.links).toEqual([
      {
        url: `${BASE_URL}/ui/repo/published/ansible/netcommon`,
        title: 'Galaxy',
      },
      { url: 'https://github.com/example/repo', title: 'Repository' },
      { url: 'https://docs.ansible.com', title: 'Homepage' },
    ]);
  });
});
