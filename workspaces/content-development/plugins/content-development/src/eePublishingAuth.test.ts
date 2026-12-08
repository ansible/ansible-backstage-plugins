import { ConfigReader } from '@backstage/config';
import { OAuthRequestManager } from '@backstage/core-app-api';
import { createEePublishingAuth } from './eePublishingAuth';

function makeAuth(
  usePopupOAuth?: boolean,
  enableExperimentalRedirectFlow = true,
) {
  const getCredentials = jest.fn().mockResolvedValue({ token: 'host-token' });
  const discoveryApi = {
    getBaseUrl: jest.fn().mockResolvedValue('http://localhost:7007/api/auth'),
  };
  const auth = createEePublishingAuth({
    configApi: new ConfigReader({
      enableExperimentalRedirectFlow,
      ansible: { ee: { usePopupOAuth } },
    }),
    discoveryApi,
    oauthRequestApi: new OAuthRequestManager(),
    hostScmAuth: { getCredentials },
  });
  return { auth, discoveryApi, getCredentials };
}

it.each([
  [undefined, true, 'https://github.com'],
  [true, false, 'https://gitlab.com'],
  [true, true, 'https://gitlab.internal.example'],
])(
  'preserves the configured SCM API with opt-in %s, redirects %s, and origin %s',
  async (usePopupOAuth, redirects, url) => {
    const { auth, discoveryApi, getCredentials } = makeAuth(
      usePopupOAuth,
      redirects,
    );
    await expect(auth.getCredentials({ url })).resolves.toEqual({
      token: 'host-token',
    });
    expect(getCredentials).toHaveBeenCalledWith({ url });
    expect(discoveryApi.getBaseUrl).not.toHaveBeenCalled();
  },
);

it('checks the provider session again before reusing credentials after disconnect', async () => {
  const originalFetch = globalThis.fetch;
  const fetch = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        providerInfo: {
          accessToken: 'first-token',
          scope: 'repo read:org read:user',
        },
      }),
    })
    .mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    });
  globalThis.fetch = fetch;
  try {
    const { auth } = makeAuth(true);
    const request = { url: 'https://github.com', optional: true };
    await expect(auth.getCredentials(request)).resolves.toMatchObject({
      token: 'first-token',
    });
    await expect(auth.getCredentials(request)).resolves.toMatchObject({
      token: '',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
