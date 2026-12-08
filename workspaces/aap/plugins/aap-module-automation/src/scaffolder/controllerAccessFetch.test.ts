/** @jest-environment node */
import type { AapAuthApi } from '@ansible/portal-extension-api';
import { ConfigReader } from '@backstage/config';
import { SessionState } from '@backstage/core-plugin-api';
import { createControllerAccessFetchApi } from './controllerAccessFetch';

const backend = 'https://portal.example';
const catalog = `${backend}/api/catalog/entities`;
const access = `${backend}/api/auth/rhaap/user-job-template-access`;

function setup(enabled = true, discoverySuffix = '') {
  let backstageToken: string | undefined = 'backstage-alice-original';
  let controllerToken = 'controller-alice';
  let changeSession = (_state: SessionState) => {};
  const sessionState: ReturnType<AapAuthApi['sessionState$']> = {
    [Symbol.observable]() {
      return this;
    },
    subscribe(observer) {
      if (typeof observer === 'function') {
        changeSession = observer;
        changeSession(SessionState.SignedIn);
      }
      return { closed: false, unsubscribe() {} };
    },
  };
  const getAccessToken = jest.fn(async () => controllerToken);
  const config = new ConfigReader({
    backend: { baseUrl: backend },
    ansible: { rhaap: { enforceTemplateAccess: enabled } },
  });
  const discoveryApi = {
    getBaseUrl: async (pluginId: string) =>
      `${backend}/api/${pluginId}${discoverySuffix}`,
  };
  const snapshots = new Map<string | null, number[]>([
    ['Bearer backstage-alice-original', [12]],
  ]);
  const traffic: string[] = [];
  const transport = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const bearer = request.headers.get('authorization');
      if (request.url === access) {
        const token = request.headers.get('x-rhaap-access-token');
        await Promise.resolve();
        snapshots.set(bearer, token === 'controller-alice' ? [12] : []);
        traffic.push(`refresh ${bearer}`);
        return new Response(null, { status: 204 });
      }
      traffic.push(`read ${bearer}`);
      return Response.json(snapshots.get(bearer) ?? []);
    },
  );
  const api = createControllerAccessFetchApi({
    baseImplementation: transport,
    config,
    discoveryApi,
    identityApi: {
      getCredentials: async () => ({ token: backstageToken }),
      getProfileInfo: async () => ({}),
      getBackstageIdentity: async () => ({
        type: 'user',
        userEntityRef: 'user:default/alice',
        ownershipEntityRefs: [],
      }),
      signOut: async () => {},
    },
    aapAuth: { getAccessToken, sessionState$: () => sessionState },
  });
  return {
    api,
    traffic,
    transport,
    getAccessToken,
    changeSession: (state: SessionState) => changeSession(state),
    setSession(token: string, aapToken = '') {
      backstageToken = token;
      controllerToken = aapToken;
    },
  };
}

it('refreshes the exact renewed bearer before Catalog reads and keeps sessions isolated', async () => {
  const { api, traffic, setSession } = setup();
  const read = async () => (await api.fetch(catalog)).json();

  await expect(read()).resolves.toEqual([12]);
  setSession('backstage-alice-renewed', 'controller-alice');
  await expect(Promise.all([read(), read()])).resolves.toEqual([[12], [12]]);
  await expect(read()).resolves.toEqual([12]);
  setSession('backstage-alice-other-session');
  await expect(read()).resolves.toEqual([]);

  expect(traffic).toEqual([
    'refresh Bearer backstage-alice-original',
    'read Bearer backstage-alice-original',
    'refresh Bearer backstage-alice-renewed',
    'read Bearer backstage-alice-renewed',
    'read Bearer backstage-alice-renewed',
    'read Bearer backstage-alice-renewed',
    'read Bearer backstage-alice-other-session',
  ]);
});

it('makes the Catalog request with the renewed token even if refresh fails', async () => {
  const { api, traffic, transport, setSession } = setup();
  setSession('backstage-alice-renewed', 'controller-alice');
  transport.mockRejectedValueOnce(new Error('Controller access unavailable'));

  await expect((await api.fetch(catalog)).json()).resolves.toEqual([]);
  expect(traffic).toEqual(['read Bearer backstage-alice-renewed']);
});

it('reuses the background refresh and accepts trailing slashes in discovery URLs', async () => {
  const { api, traffic } = setup(true, '///');
  const now = jest.spyOn(Date, 'now').mockReturnValue(0);
  try {
    await api.fetch(access, {
      method: 'POST',
      headers: { 'X-RHAAP-Access-Token': 'controller-alice' },
    });
    await api.fetch(catalog);
    expect(traffic).toEqual([
      'refresh Bearer backstage-alice-original',
      'read Bearer backstage-alice-original',
    ]);

    now.mockReturnValue(60_000);
    await api.fetch(catalog);
    expect(traffic.slice(-2)).toEqual([
      'refresh Bearer backstage-alice-original',
      'read Bearer backstage-alice-original',
    ]);
    expect(traffic).toHaveLength(4);
  } finally {
    now.mockRestore();
  }
});

it('discards a pending Controller token lookup on AAP sign-out', async () => {
  const { api, traffic, getAccessToken, changeSession, setSession } = setup();
  setSession('backstage-alice-renewed', 'controller-alice');

  let completeLookup!: (value: string) => void;
  const started = new Promise<void>(resolve => {
    getAccessToken.mockImplementationOnce(
      () =>
        new Promise(complete => {
          completeLookup = complete;
          resolve();
        }),
    );
  });
  const read = api.fetch(catalog);
  await started;
  changeSession(SessionState.SignedOut);
  completeLookup('controller-alice');

  await expect((await read).json()).resolves.toEqual([]);
  await expect((await api.fetch(catalog)).json()).resolves.toEqual([]);
  expect(getAccessToken).toHaveBeenCalledTimes(1);
  expect(traffic).toEqual([
    'read Bearer backstage-alice-renewed',
    'read Bearer backstage-alice-renewed',
  ]);
});

it.each(['plugin://scaffolder/v2/templates', 'plugin://search/query'])(
  'refreshes access before %s can query Catalog on the user’s behalf',
  async url => {
    const { api, traffic, setSession } = setup();
    setSession('backstage-alice-renewed', 'controller-alice');

    await expect((await api.fetch(url)).json()).resolves.toEqual([12]);
    expect(traffic).toEqual([
      'refresh Bearer backstage-alice-renewed',
      'read Bearer backstage-alice-renewed',
    ]);
  },
);

it('preserves the configured fetch behavior when template access is disabled', async () => {
  const { api, traffic } = setup(false);
  await api.fetch(catalog);
  expect(traffic).toEqual(['read Bearer backstage-alice-original']);
});

it('skips the refresh for requests outside the protected plugin URLs', async () => {
  const { api, traffic } = setup();
  await api.fetch(`${backend}/api/catalog-import/status`);
  await api.fetch('https://elsewhere.example/api/catalog/entities');
  expect(traffic).toEqual([
    'read Bearer backstage-alice-original',
    'read null',
  ]);
});
