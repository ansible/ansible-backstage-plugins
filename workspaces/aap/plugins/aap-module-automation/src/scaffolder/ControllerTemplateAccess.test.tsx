import '@testing-library/jest-dom';
import {
  rhAapAuthApiRef,
  type AapAuthApi,
} from '@ansible/portal-extension-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
  SessionState,
} from '@backstage/frontend-plugin-api';
import { act, screen, waitFor } from '@testing-library/react';
import templateAccessModule from '../templateAccessModule';

const templatePage = createFrontendPlugin({
  pluginId: 'scaffolder',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/create',
        title: 'Create',
        loader: async () => <h1>Templates</h1>,
      },
    }),
  ],
});

async function renderTemplateAccess(enabled: boolean) {
  const getAccessToken = jest.fn().mockResolvedValue('controller-test-token');
  const fetch = jest
    .fn()
    .mockRejectedValue(new Error('Auth endpoint unavailable'));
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

  await renderTestApp({
    features: [templatePage, templateAccessModule],
    config: { ansible: { rhaap: { enforceTemplateAccess: enabled } } },
    initialRouteEntries: ['/create'],
    apis: [
      [rhAapAuthApiRef, { getAccessToken, sessionState$: () => sessionState }],
      [
        discoveryApiRef,
        { getBaseUrl: async () => 'https://portal.test/api/auth' },
      ],
      [fetchApiRef, { fetch }],
    ],
  });

  return { fetch, getAccessToken, changeSession };
}

it('loads native content when the authorization endpoint is unavailable', async () => {
  const { fetch, getAccessToken } = await renderTemplateAccess(true);
  expect(
    await screen.findByRole('heading', { name: 'Templates' }),
  ).toBeVisible();
  expect(getAccessToken).toHaveBeenCalledWith(undefined, { optional: true });
  expect(fetch).toHaveBeenCalledWith(
    'https://portal.test/api/auth/rhaap/user-job-template-access',
    expect.objectContaining({
      method: 'POST',
      headers: { 'X-RHAAP-Access-Token': 'controller-test-token' },
    }),
  );
});

it('clears the active scope after AAP signs out', async () => {
  const { fetch, changeSession } = await renderTemplateAccess(true);
  expect(
    await screen.findByRole('heading', { name: 'Templates' }),
  ).toBeVisible();
  act(() => changeSession(SessionState.SignedOut));
  await waitFor(() =>
    expect(fetch).toHaveBeenLastCalledWith(
      'https://portal.test/api/auth/rhaap/user-job-template-access',
      expect.objectContaining({ method: 'POST', headers: undefined }),
    ),
  );
});

it('leaves Git templates available in a host with Controller authorization disabled', async () => {
  const { fetch, getAccessToken } = await renderTemplateAccess(false);
  expect(
    await screen.findByRole('heading', { name: 'Templates' }),
  ).toBeVisible();
  expect(getAccessToken).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
