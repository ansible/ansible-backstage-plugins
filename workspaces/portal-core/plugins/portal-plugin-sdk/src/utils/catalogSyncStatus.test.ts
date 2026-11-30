import type { FetchApi } from '@backstage/core-plugin-api';
import {
  fetchCatalogAapSyncStatus,
  fetchCatalogContentSyncStatus,
  _resetSplitOnlyCache,
} from './catalogSyncStatus';

function mockFetchApi(
  handlers: Record<
    string,
    () => Promise<{
      ok: boolean;
      status: number;
      body: unknown;
      jsonError?: Error;
    }>
  >,
): FetchApi {
  return {
    fetch: jest.fn(async (url: string | URL | Request) => {
      const urlStr = url instanceof Request ? url.url : url.toString();
      const handler = handlers[urlStr];
      if (!handler) {
        throw new Error(`Unexpected fetch: ${urlStr}`);
      }
      const result = await handler();
      return {
        ok: result.ok,
        status: result.status,
        json: async () => {
          if (result.jsonError) throw result.jsonError;
          return result.body;
        },
        // partial Response — only fields accessed by fetchJsonIfOk
      } as unknown as Response;
    }),
  };
}

beforeEach(() => {
  _resetSplitOnlyCache();
});

describe.each([
  {
    name: 'AAP',
    load: fetchCatalogAapSyncStatus,
    query: 'aap_entities',
    split: 'aap',
    payload: {
      aap: {
        orgsUsersTeams: { lastSync: null, syncInProgress: false },
        jobTemplates: { lastSync: null, syncInProgress: false },
      },
    },
  },
  {
    name: 'content',
    load: fetchCatalogContentSyncStatus,
    query: 'ansible_contents',
    split: 'content',
    payload: { content: { providers: [], syncInProgress: false } },
  },
])('$name route discovery cache', ({ load, query, split, payload }) => {
  it('reuses a 404 decision across calls but isolates different catalog base URLs', async () => {
    const bases = [
      'http://first.test/api/catalog',
      'http://second.test/api/catalog',
    ];
    const fetchApi = mockFetchApi(
      Object.fromEntries(
        bases.flatMap(base => [
          [
            `${base}/ansible/sync/status?${query}=true`,
            async () => ({ ok: false, status: 404, body: {} }),
          ],
          [
            `${base}/ansible/sync/status/${split}`,
            async () => ({ ok: true, status: 200, body: payload }),
          ],
        ]),
      ),
    );

    await expect(load(bases[0], fetchApi)).resolves.toEqual(payload);
    await expect(load(bases[0], fetchApi)).resolves.toEqual(payload);
    await expect(load(bases[1], fetchApi)).resolves.toEqual(payload);

    expect(
      (fetchApi.fetch as jest.Mock).mock.calls.map(([url]) => url),
    ).toEqual([
      `${bases[0]}/ansible/sync/status?${query}=true`,
      `${bases[0]}/ansible/sync/status/${split}`,
      `${bases[0]}/ansible/sync/status/${split}`,
      `${bases[1]}/ansible/sync/status?${query}=true`,
      `${bases[1]}/ansible/sync/status/${split}`,
    ]);
  });

  it('retries the legacy route after a permission failure instead of caching it', async () => {
    const base = 'http://permission.test/api/catalog';
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?${query}=true`]: async () => ({
        ok: false,
        status: 403,
        body: {},
      }),
    });
    await expect(load(base, fetchApi)).resolves.toBeNull();
    await expect(load(base, fetchApi)).resolves.toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledTimes(2);
    expect(fetchApi.fetch).toHaveBeenLastCalledWith(
      `${base}/ansible/sync/status?${query}=true`,
    );
  });

  it('falls back after invalid legacy JSON without caching the discovery decision', async () => {
    const base = 'http://invalid-json.test/api/catalog';
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?${query}=true`]: async () => ({
        ok: true,
        status: 200,
        body: undefined,
        jsonError: new SyntaxError('Unexpected token <'),
      }),
      [`${base}/ansible/sync/status/${split}`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });
    await expect(load(base, fetchApi)).resolves.toEqual(payload);
    await expect(load(base, fetchApi)).resolves.toEqual(payload);
    expect(
      (fetchApi.fetch as jest.Mock).mock.calls.map(([url]) => url),
    ).toEqual([
      `${base}/ansible/sync/status?${query}=true`,
      `${base}/ansible/sync/status/${split}`,
      `${base}/ansible/sync/status?${query}=true`,
      `${base}/ansible/sync/status/${split}`,
    ]);
  });

  it('returns null for invalid split JSON', async () => {
    const base = 'http://invalid-split.test/api/catalog';
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?${query}=true`]: async () => ({
        ok: false,
        status: 404,
        body: {},
      }),
      [`${base}/ansible/sync/status/${split}`]: async () => ({
        ok: true,
        status: 200,
        body: undefined,
        jsonError: new SyntaxError('Invalid JSON'),
      }),
    });
    await expect(load(base, fetchApi)).resolves.toBeNull();
  });

  it('does not parse or bypass non-404 HTTP failures even with invalid JSON', async () => {
    const base = 'http://forbidden-json.test/api/catalog';
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?${query}=true`]: async () => ({
        ok: false,
        status: 403,
        body: undefined,
        jsonError: new SyntaxError('HTML error page'),
      }),
    });
    await expect(load(base, fetchApi)).resolves.toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledTimes(1);
  });

  it('propagates body-read errors other than JSON syntax errors', async () => {
    const base = 'http://read-error.test/api/catalog';
    const error = new TypeError('Body stream failed');
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?${query}=true`]: async () => ({
        ok: true,
        status: 200,
        body: undefined,
        jsonError: error,
      }),
    });
    await expect(load(base, fetchApi)).rejects.toBe(error);
    expect(fetchApi.fetch).toHaveBeenCalledTimes(1);
  });
});

describe.each(['orgsUsersTeams', 'jobTemplates'])(
  'required AAP fields in %s',
  block => {
    it.each([
      null,
      {},
      { lastSync: null },
      { syncInProgress: false },
      { lastSync: 123, syncInProgress: false },
      { lastSync: null, syncInProgress: 'false' },
    ])('falls back when the legacy status block is invalid: %j', invalid => {
      const base = 'http://aap-fields.test/api/catalog';
      const payload = {
        aap: {
          orgsUsersTeams: { lastSync: null, syncInProgress: false },
          jobTemplates: {
            lastSync: '2026-12-01T00:00:00Z',
            syncInProgress: true,
          },
        },
      };
      const fetchApi = mockFetchApi({
        [`${base}/ansible/sync/status?aap_entities=true`]: async () => ({
          ok: true,
          status: 200,
          body: { aap: { ...payload.aap, [block]: invalid } },
        }),
        [`${base}/ansible/sync/status/aap`]: async () => ({
          ok: true,
          status: 200,
          body: payload,
        }),
      });
      return expect(fetchCatalogAapSyncStatus(base, fetchApi)).resolves.toEqual(
        payload,
      );
    });
  },
);

describe('required content provider fields', () => {
  const valid = {
    sourceId: 'github/internal/acme',
    syncInProgress: false,
    lastSyncTime: null,
  };

  it.each([
    null,
    {},
    { syncInProgress: false, lastSyncTime: null },
    { ...valid, sourceId: 123 },
    { sourceId: 'source', lastSyncTime: null },
    { ...valid, syncInProgress: 'false' },
    { sourceId: 'source', syncInProgress: false },
    { ...valid, lastSyncTime: 123 },
  ])('falls back if any legacy provider is invalid: %j', invalid => {
    const base = 'http://content-fields.test/api/catalog';
    const payload = { content: { providers: [valid] } };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?ansible_contents=true`]: async () => ({
        ok: true,
        status: 200,
        body: { content: { providers: [valid, invalid] } },
      }),
      [`${base}/ansible/sync/status/content`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });
    return expect(
      fetchCatalogContentSyncStatus(base, fetchApi),
    ).resolves.toEqual(payload);
  });

  it.each([{ providers: [] }, { providers: [valid] }])(
    'accepts valid legacy providers without aggregate syncInProgress: %j',
    async ({ providers }) => {
      const base = 'http://optional-aggregate.test/api/catalog';
      const payload = { content: { providers } };
      const fetchApi = mockFetchApi({
        [`${base}/ansible/sync/status?ansible_contents=true`]: async () => ({
          ok: true,
          status: 200,
          body: payload,
        }),
      });
      await expect(
        fetchCatalogContentSyncStatus(base, fetchApi),
      ).resolves.toEqual(payload);
      expect(fetchApi.fetch).toHaveBeenCalledTimes(1);
    },
  );
});

describe('fetchCatalogAapSyncStatus', () => {
  const base = 'http://catalog.test/api/catalog';

  it('returns monolithic payload when shim route succeeds', async () => {
    const payload = {
      aap: {
        orgsUsersTeams: { lastSync: 't1', syncInProgress: false },
        jobTemplates: { lastSync: 't2', syncInProgress: false },
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?aap_entities=true`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });

    await expect(fetchCatalogAapSyncStatus(base, fetchApi)).resolves.toEqual(
      payload,
    );
    expect(fetchApi.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to split route when monolithic returns 404', async () => {
    const payload = {
      aap: {
        orgsUsersTeams: { lastSync: null, syncInProgress: true },
        jobTemplates: { lastSync: null, syncInProgress: false },
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?aap_entities=true`]: async () => ({
        ok: false,
        status: 404,
        body: {},
      }),
      [`${base}/ansible/sync/status/aap`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });

    await expect(fetchCatalogAapSyncStatus(base, fetchApi)).resolves.toEqual(
      payload,
    );
    expect(fetchApi.fetch).toHaveBeenCalledTimes(2);
  });

  it('does not call split route when monolithic fails with non-404', async () => {
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?aap_entities=true`]: async () => ({
        ok: false,
        status: 403,
        body: { error: 'Forbidden' },
      }),
    });

    await expect(fetchCatalogAapSyncStatus(base, fetchApi)).resolves.toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to split route when monolithic returns 200 with malformed AAP payload (missing nested fields)', async () => {
    const goodPayload = {
      aap: {
        orgsUsersTeams: { lastSync: null, syncInProgress: false },
        jobTemplates: { lastSync: null, syncInProgress: false },
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?aap_entities=true`]: async () => ({
        ok: true,
        status: 200,
        body: { aap: {} }, // malformed: missing orgsUsersTeams / jobTemplates
      }),
      [`${base}/ansible/sync/status/aap`]: async () => ({
        ok: true,
        status: 200,
        body: goodPayload,
      }),
    });

    await expect(fetchCatalogAapSyncStatus(base, fetchApi)).resolves.toEqual(
      goodPayload,
    );
    expect(fetchApi.fetch).toHaveBeenCalledTimes(2);
  });
});

describe('fetchCatalogContentSyncStatus', () => {
  const base = 'http://catalog.test/api/catalog';

  it('returns monolithic content payload when shim route succeeds', async () => {
    const payload = {
      content: {
        syncInProgress: false,
        providers: [
          { sourceId: 'p1', syncInProgress: false, lastSyncTime: null },
        ],
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?ansible_contents=true`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });

    await expect(
      fetchCatalogContentSyncStatus(base, fetchApi),
    ).resolves.toEqual(payload);
  });

  it('falls back to split content route when monolithic returns 404', async () => {
    const payload = {
      content: {
        syncInProgress: true,
        providers: [],
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?ansible_contents=true`]: async () => ({
        ok: false,
        status: 404,
        body: {},
      }),
      [`${base}/ansible/sync/status/content`]: async () => ({
        ok: true,
        status: 200,
        body: payload,
      }),
    });

    await expect(
      fetchCatalogContentSyncStatus(base, fetchApi),
    ).resolves.toEqual(payload);
    expect(fetchApi.fetch).toHaveBeenCalledTimes(2);
  });

  it('falls back to split content route when monolithic returns 200 with malformed content payload (providers not an array)', async () => {
    const goodPayload = {
      content: {
        syncInProgress: false,
        providers: [],
      },
    };
    const fetchApi = mockFetchApi({
      [`${base}/ansible/sync/status?ansible_contents=true`]: async () => ({
        ok: true,
        status: 200,
        body: { content: {} }, // malformed: missing syncInProgress / providers
      }),
      [`${base}/ansible/sync/status/content`]: async () => ({
        ok: true,
        status: 200,
        body: goodPayload,
      }),
    });

    await expect(
      fetchCatalogContentSyncStatus(base, fetchApi),
    ).resolves.toEqual(goodPayload);
    expect(fetchApi.fetch).toHaveBeenCalledTimes(2);
  });
});
