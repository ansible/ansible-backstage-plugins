import {
  AuthenticationError,
  NotAllowedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { clearCollectionsCache, getCollections } from './utils';

describe('getCollections catalog filters', () => {
  const auth = {
    authenticate: jest.fn().mockImplementation(async (token: string) => ({
      principal: { type: 'user', userEntityRef: `user:default/${token}` },
    })),
    isPrincipal: jest.fn(
      (credentials: any, type: string) => credentials.principal.type === type,
    ),
    getPluginRequestToken: jest
      .fn()
      .mockResolvedValue({ token: 'catalog-token' }),
  } as any;
  const discovery = {
    getBaseUrl: jest.fn().mockResolvedValue('http://catalog.example.com'),
  } as any;
  const logger = { warn: jest.fn() } as any;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    clearCollectionsCache();
    fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => [],
    } as Response);
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  async function requestedFilter(searchQuery: string): Promise<string> {
    await getCollections({
      auth,
      discovery,
      logger,
      searchQuery,
      identityToken: 'test-user',
    });
    const requestedUrl = new URL(String(fetchMock.mock.calls[0][0]));
    return requestedUrl.searchParams.get('filter') ?? '';
  }

  it('preserves allowed search fields and always adds the collection type filter', async () => {
    await expect(
      requestedFilter('kind=Component,metadata.name=ansible*'),
    ).resolves.toBe(
      'kind=Component,metadata.name=ansible*,spec.type=ansible-collection',
    );
  });

  it('does not let a client query containing the base filter replace it', async () => {
    await expect(
      requestedFilter(
        'kind=Component,metadata.name=spec.type=ansible-collection',
      ),
    ).resolves.toBe('kind=Component,spec.type=ansible-collection');
  });

  it('drops client-supplied spec.type filters and retains the required type', async () => {
    await expect(requestedFilter('spec.type=ansible-collection')).resolves.toBe(
      'kind=Component,spec.type=ansible-collection',
    );
  });

  it.each([
    '',
    'spec.type=ansible-collection',
    'kind=Template',
    'kind=Component,kind=Template,spec.type=service',
  ])('enforces the collection kind and type for %s', async query => {
    await expect(requestedFilter(query)).resolves.toBe(
      'kind=Component,spec.type=ansible-collection',
    );
  });

  it('preserves namespace scoping alongside server-owned filters', async () => {
    await expect(
      requestedFilter('kind=Template,metadata.namespace=team-a'),
    ).resolves.toBe(
      'kind=Component,metadata.namespace=team-a,spec.type=ansible-collection',
    );
  });

  it.each([
    [401, AuthenticationError],
    [403, NotAllowedError],
    [500, ServiceUnavailableError],
    [503, ServiceUnavailableError],
  ])(
    'reports catalog HTTP %s as an error rather than empty data',
    async (status, ErrorType) => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status,
        statusText: 'Failure',
      } as Response);
      await expect(
        getCollections({ auth, discovery, logger, identityToken: 'alice' }),
      ).rejects.toThrow(ErrorType);
    },
  );

  it('does not cache a failed catalog lookup or leave it in flight', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: 'Unavailable',
    } as Response);
    await expect(
      getCollections({ auth, discovery, logger, identityToken: 'alice' }),
    ).rejects.toThrow(ServiceUnavailableError);
    await expect(
      getCollections({ auth, discovery, logger, identityToken: 'alice' }),
    ).resolves.toEqual({ results: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('preserves transport failures as failures', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Connection unavailable'));
    await expect(
      getCollections({ auth, discovery, logger, identityToken: 'alice' }),
    ).rejects.toThrow('Connection unavailable');
  });

  it('rejects an expired identity before requesting catalog credentials', async () => {
    auth.authenticate.mockRejectedValueOnce(
      new AuthenticationError('Expired identity'),
    );
    await expect(
      getCollections({ auth, discovery, logger, identityToken: 'expired' }),
    ).rejects.toThrow(AuthenticationError);
    expect(auth.getPluginRequestToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards verified user credentials to the catalog', async () => {
    const credentials = {
      principal: {
        type: 'user',
        userEntityRef: 'user:default/test-user',
      },
    };
    auth.authenticate.mockResolvedValueOnce(credentials);

    await getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'verified-user-token',
    });

    expect(auth.getPluginRequestToken).toHaveBeenCalledWith({
      onBehalfOf: credentials,
      targetPluginId: 'catalog',
    });
  });

  it('rejects requests without a verified user token', async () => {
    await expect(getCollections({ auth, discovery, logger })).rejects.toThrow(
      AuthenticationError,
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects non-user credentials', async () => {
    auth.authenticate.mockResolvedValueOnce({
      principal: { type: 'service' },
    });

    await expect(
      getCollections({ auth, discovery, logger, identityToken: 'service' }),
    ).rejects.toThrow(NotAllowedError);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not share cached results between users', async () => {
    await getCollections({ auth, discovery, logger, identityToken: 'alice' });
    await getCollections({ auth, discovery, logger, identityToken: 'bob' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retains cached results for multiple visibility scopes', async () => {
    await getCollections({ auth, discovery, logger, identityToken: 'alice' });
    await getCollections({ auth, discovery, logger, identityToken: 'bob' });
    await getCollections({ auth, discovery, logger, identityToken: 'alice' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('bounds cached visibility scopes and evicts the least recently used', async () => {
    for (let i = 0; i <= 100; i++) {
      await getCollections({
        auth,
        discovery,
        logger,
        identityToken: `user-${i}`,
      });
    }
    await getCollections({ auth, discovery, logger, identityToken: 'user-0' });

    expect(fetchMock).toHaveBeenCalledTimes(102);
  });

  it('does not share cached results across visibility tokens for one user', async () => {
    const credentials = {
      principal: {
        type: 'user',
        userEntityRef: 'user:default/alice',
      },
    };
    auth.authenticate
      .mockResolvedValueOnce(credentials)
      .mockResolvedValueOnce(credentials);

    await getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'alice-with-visibility-a',
    });
    await getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'alice-with-visibility-b',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not share in-flight lookups between users', async () => {
    const finishFetches: Array<(response: Response) => void> = [];
    let resolveBothFetches!: () => void;
    const bothFetchesStarted = new Promise<void>(resolve => {
      resolveBothFetches = resolve;
    });
    fetchMock.mockImplementation(
      () =>
        new Promise(resolve => {
          finishFetches.push(resolve);
          if (finishFetches.length === 2) resolveBothFetches();
        }),
    );

    const aliceRequest = getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'alice',
    });
    const bobRequest = getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'bob',
    });

    await bothFetchesStarted;
    const response = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => [],
    } as Response;
    finishFetches.forEach(finishFetch => finishFetch(response));
    await Promise.all([aliceRequest, bobRequest]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not share in-flight lookups across visibility tokens for one user', async () => {
    const credentials = {
      principal: {
        type: 'user',
        userEntityRef: 'user:default/alice',
      },
    };
    auth.authenticate
      .mockResolvedValueOnce(credentials)
      .mockResolvedValueOnce(credentials);

    const finishFetches: Array<(response: Response) => void> = [];
    let resolveBothFetches!: () => void;
    const bothFetchesStarted = new Promise<void>(resolve => {
      resolveBothFetches = resolve;
    });
    fetchMock.mockImplementation(
      () =>
        new Promise(resolve => {
          finishFetches.push(resolve);
          if (finishFetches.length === 2) resolveBothFetches();
        }),
    );

    const firstRequest = getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'alice-with-visibility-a',
    });
    const secondRequest = getCollections({
      auth,
      discovery,
      logger,
      identityToken: 'alice-with-visibility-b',
    });

    await bothFetchesStarted;
    const response = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => [],
    } as Response;
    finishFetches.forEach(finishFetch => finishFetch(response));
    await Promise.all([firstRequest, secondRequest]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
