/** @jest-environment node */
import {
  GalaxyCollectionSource,
  type GalaxyConfig,
} from './GalaxyCollectionSource';

const BASE_URL = 'https://galaxy.example.com';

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

function collectionEntry(
  namespace: string,
  name: string,
  version: string,
  deprecated = false,
) {
  return {
    namespace,
    name,
    deprecated,
    highest_version: { version },
    versions_url: '',
    href: '',
    created_at: '',
    updated_at: '',
    download_count: 0,
  };
}

type MockRoute = {
  path: string;
  body: unknown;
  status?: number;
};

function mockFetch(routes: MockRoute[]): {
  fetch: typeof fetch;
  capturedHeaders: Array<Record<string, string>>;
} {
  const capturedHeaders: Array<Record<string, string>> = [];
  return {
    capturedHeaders,
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const headers: Record<string, string> = {};
      if (init?.headers && typeof init.headers === 'object') {
        for (const [k, v] of Object.entries(init.headers)) {
          headers[k] = v;
        }
      }
      capturedHeaders.push(headers);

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

describe('GalaxyCollectionSource', () => {
  it('scans a namespace and returns entities for non-deprecated collections', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible',
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'netcommon', version: '8.0.0' },
          {
            namespace: 'ansible',
            name: 'deprecated_coll',
            version: '1.0.0',
            deprecated: true,
          },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/netcommon/versions/8.0.0/',
        body: versionDetail('ansible', 'netcommon', '8.0.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);

    const entity = result.entities[0];
    expect(entity.metadata.name).toBe('galaxy-ansible-netcommon-8.0.0');
    expect(entity.spec).toMatchObject({
      type: 'ansible-collection',
      collection_namespace: 'ansible',
      collection_name: 'netcommon',
      collection_version: '8.0.0',
      collection_full_name: 'ansible.netcommon',
      collection_tags: ['test'],
      collection_authors: ['Test Author'],
    });
    expect(entity.metadata.annotations).toMatchObject({
      'ansible.io/collection-source': 'galaxy',
      'ansible.com/collection': 'ansible.netcommon',
      'ansible.com/version': '8.0.0',
    });
  });

  it('paginates through the collection index', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible&limit=100&offset=0',
        body: collectionIndexPage(
          [{ namespace: 'ansible', name: 'first', version: '1.0.0' }],
          '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible&limit=100&offset=100',
        ),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible&limit=100&offset=100',
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'second', version: '2.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/first/versions/1.0.0/',
        body: versionDetail('ansible', 'first', '1.0.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/second/versions/2.0.0/',
        body: versionDetail('ansible', 'second', '2.0.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(2);
  });

  it('marks scan incomplete when namespace listing fails', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible',
        body: { error: 'Internal Server Error' },
        status: 500,
      },
    ]);

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
  });

  it('marks scan incomplete when version detail fails but keeps successful entities', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible',
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'good', version: '1.0.0' },
          { namespace: 'ansible', name: 'bad', version: '2.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/good/versions/1.0.0/',
        body: versionDetail('ansible', 'good', '1.0.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/bad/versions/2.0.0/',
        body: { error: 'Not Found' },
        status: 404,
      },
    ]);

    const source = new GalaxyCollectionSource(galaxyConfig(), fetchApi);
    const result = await source.scan();

    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0].metadata.name).toBe('galaxy-ansible-good-1.0.0');
  });

  it('includes valid links and omits invalid ones', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=test',
        body: collectionIndexPage([
          { namespace: 'test', name: 'links', version: '1.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/test/links/versions/1.0.0/',
        body: versionDetail('test', 'links', '1.0.0', {
          repository: 'https://github.com/example/repo',
          documentation: 'https://docs.example.com',
          homepage: 'not-a-url',
          issues: '',
        }),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({ namespaces: ['test'] }),
      fetchApi,
    );
    const result = await source.scan();

    const links = result.entities[0].metadata.links!;
    expect(links).toEqual([
      { url: `${BASE_URL}/ui/repo/published/test/links`, title: 'Galaxy' },
      { url: 'https://github.com/example/repo', title: 'Repository' },
      { url: 'https://docs.example.com', title: 'Documentation' },
    ]);
  });

  it('scans multiple namespaces', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible',
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'netcommon', version: '8.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=community',
        body: collectionIndexPage([
          { namespace: 'community', name: 'general', version: '10.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/netcommon/versions/8.0.0/',
        body: versionDetail('ansible', 'netcommon', '8.0.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/community/general/versions/10.0.0/',
        body: versionDetail('community', 'general', '10.0.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({ namespaces: ['ansible', 'community'] }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(2);
  });

  it('syncs individual collections by fully-qualified name', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/community/general/',
        body: collectionEntry('community', 'general', '14.1.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/community/general/versions/14.1.0/',
        body: versionDetail('community', 'general', '14.1.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({
        namespaces: undefined,
        collections: ['community.general'],
      }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0].metadata.name).toBe(
      'galaxy-community-general-14.1.0',
    );
  });

  it('skips deprecated individual collections', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/old/stuff/',
        body: collectionEntry('old', 'stuff', '1.0.0', true),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({ namespaces: undefined, collections: ['old.stuff'] }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('marks scan incomplete when an individual collection lookup fails', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/missing/coll/',
        body: { error: 'Not Found' },
        status: 404,
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({ namespaces: undefined, collections: ['missing.coll'] }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
  });

  it('combines namespaces and individual collections', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/?namespace=ansible',
        body: collectionIndexPage([
          { namespace: 'ansible', name: 'netcommon', version: '8.0.0' },
        ]),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/ansible/netcommon/versions/8.0.0/',
        body: versionDetail('ansible', 'netcommon', '8.0.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/community/general/',
        body: collectionEntry('community', 'general', '14.1.0'),
      },
      {
        path: '/api/v3/plugin/ansible/content/published/collections/index/community/general/versions/14.1.0/',
        body: versionDetail('community', 'general', '14.1.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({
        namespaces: ['ansible'],
        collections: ['community.general'],
      }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(2);
    const names = result.entities.map(e => e.metadata.name).sort();
    expect(names).toEqual([
      'galaxy-ansible-netcommon-8.0.0',
      'galaxy-community-general-14.1.0',
    ]);
  });

  it('sends Authorization header when token is configured', async () => {
    const fetchApi = mockFetch([
      {
        path: '/api/automation-hub/v3/plugin/ansible/content/published/collections/index/redhat/insights/',
        body: collectionEntry('redhat', 'insights', '2.0.0'),
      },
      {
        path: '/api/automation-hub/v3/plugin/ansible/content/published/collections/index/redhat/insights/versions/2.0.0/',
        body: versionDetail('redhat', 'insights', '2.0.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({
        name: 'cloud-hub',
        namespaces: undefined,
        apiPath:
          '/api/automation-hub/v3/plugin/ansible/content/published/collections/index/',
        token: 'my-secret-token',
        collections: ['redhat.insights'],
      }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0].metadata.name).toBe(
      'cloud-hub-redhat-insights-2.0.0',
    );
    expect(
      result.entities[0].metadata.annotations!['ansible.io/collection-source'],
    ).toBe('cloud-hub');
    expect(fetchApi.capturedHeaders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Authorization: 'Bearer my-secret-token' }),
      ]),
    );
  });

  it('uses custom apiPath for requests', async () => {
    const customPath =
      '/api/automation-hub/v3/plugin/ansible/content/published/collections/index/';
    const fetchApi = mockFetch([
      {
        path: `${customPath}?namespace=redhat`,
        body: collectionIndexPage([
          { namespace: 'redhat', name: 'rhel_system_roles', version: '1.0.0' },
        ]),
      },
      {
        path: `${customPath}redhat/rhel_system_roles/versions/1.0.0/`,
        body: versionDetail('redhat', 'rhel_system_roles', '1.0.0'),
      },
    ]);

    const source = new GalaxyCollectionSource(
      galaxyConfig({
        namespaces: ['redhat'],
        collections: undefined,
        apiPath: customPath,
      }),
      fetchApi,
    );
    const result = await source.scan();

    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
  });
});
