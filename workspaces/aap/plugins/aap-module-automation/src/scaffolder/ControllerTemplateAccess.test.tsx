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
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useRefreshControllerTemplateAccess } from './ControllerTemplateAccess';
import templateAccessModule from '../templateAccessModule';

const mockRefreshFinished = jest.fn();

function Templates() {
  const refresh = useRefreshControllerTemplateAccess();
  return (
    <>
      <h1>Templates</h1>
      {refresh && (
        <button onClick={() => void refresh().then(mockRefreshFinished)}>
          Refresh access
        </button>
      )}
    </>
  );
}

const templatePage = createFrontendPlugin({
  pluginId: 'scaffolder',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/create',
        title: 'Create',
        loader: async () => <Templates />,
      },
    }),
  ],
});

async function renderTemplateAccess(enabled: boolean) {
  const getAccessToken = jest.fn().mockResolvedValue('controller-test-token');
  const fetch = jest
    .fn()
    .mockRejectedValue(new Error('AAP endpoint unavailable'));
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
        {
          getBaseUrl: (pluginId: string) =>
            Promise.resolve(`https://portal.test/api/${pluginId}`),
        },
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
    'https://portal.test/api/aap/user-job-template-access',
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
      'https://portal.test/api/aap/user-job-template-access',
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

it('coalesces requests for fresh access into a new lookup after an in-flight background refresh', async () => {
  mockRefreshFinished.mockClear();
  const { fetch } = await renderTemplateAccess(true);
  const refreshButton = await screen.findByRole('button', {
    name: 'Refresh access',
  });
  let completeBackground!: (result: { ok: boolean }) => void;
  let completeFresh!: (result: { ok: boolean }) => void;
  fetch.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        completeBackground = resolve;
      }),
  );
  fetch.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        completeFresh = resolve;
      }),
  );
  void act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

  fireEvent.click(refreshButton);
  fireEvent.click(refreshButton);
  await act(async () => completeBackground({ ok: true }));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(mockRefreshFinished).not.toHaveBeenCalled();

  await act(async () => completeFresh({ ok: true }));
  expect(mockRefreshFinished).toHaveBeenCalledTimes(2);
});
