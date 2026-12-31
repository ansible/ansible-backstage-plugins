import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
  toastApiRef,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  AuthorizeResult,
  type BasicPermission,
} from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  collectionsViewPermission,
  gitRepositoriesViewPermission,
  contentSyncPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import { AutomationContentClient, automationContentApiRef } from '../../api';
import { CatalogSyncSection, RegistrySyncSection } from './ContentSyncSections';

jest.mock('@ansible/portal-plugin-sdk', () => ({
  ...jest.requireActual('@ansible/portal-plugin-sdk'),
  useIsSuperuser: () => ({ isSuperuser: true, loading: false }),
}));

const report = jest.fn();
const toast = jest.fn();
const registryUrl = 'http://localhost:7007/api/automation-content/registries';

const testPlugin = createFrontendPlugin({
  pluginId: 'test',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/sync',
        loader: async () => (
          <RegistrySyncSection>
            {section =>
              section ? (
                <>
                  <div>
                    {section.groups.map(group => group.label).join(', ')}
                  </div>
                  {section.groups.map(group => (
                    <div key={group.value}>{group.unavailableReason}</div>
                  ))}
                  <button type="button" onClick={() => void section.refresh()}>
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void section.start(['registry:example'], report)
                    }
                  >
                    Sync fixture registry
                  </button>
                </>
              ) : null
            }
          </RegistrySyncSection>
        ),
      },
    }),
  ],
});

function jsonResponse(body: object, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

async function renderRegistry(
  denied?: BasicPermission,
  enabled = true,
  post: () => Response = () => jsonResponse({ status: 'completed' }),
  get?: () => Response | Promise<Response>,
) {
  report.mockClear();
  toast.mockClear();
  const authorize = jest.fn(
    async ({ permission }: { permission: BasicPermission }) => ({
      result:
        permission.name === denied?.name
          ? AuthorizeResult.DENY
          : AuthorizeResult.ALLOW,
    }),
  );
  const fetch = jest.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'POST'
        ? post()
        : (get?.() ??
          jsonResponse({
            manualSyncEnabled: enabled,
            items: [
              {
                name: 'example',
                lastSuccessfulReconcileAt: '2026-12-28T10:00:00Z',
              },
            ],
          })),
  );
  const discoveryApi = {
    getBaseUrl: async () => registryUrl.replace('/registries', ''),
  };
  const fetchApi = { fetch };
  await renderTestApp({
    features: [testPlugin],
    apis: [
      [permissionApiRef, { authorize }],
      [discoveryApiRef, discoveryApi],
      [fetchApiRef, fetchApi],
      [
        automationContentApiRef,
        new AutomationContentClient({ discoveryApi, fetchApi }),
      ],
      [toastApiRef, { post: toast }],
    ],
    initialRouteEntries: ['/sync'],
  });
  return { authorize, fetch };
}

it.each([executionEnvironmentsViewPermission, contentSyncPermission])(
  'does not query or contribute registry sync without $name',
  async denied => {
    const { authorize, fetch } = await renderRegistry(denied);
    await waitFor(() => expect(authorize).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Execution Environments')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('omits its contribution when manual registry sync is disabled', async () => {
  const { fetch } = await renderRegistry(undefined, false);
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(registryUrl));
  expect(screen.queryByText('Execution Environments')).toBeNull();
});

it('contributes an empty state for enabled registry sync with no registries', async () => {
  const { fetch } = await renderRegistry(undefined, true, undefined, () =>
    jsonResponse({ manualSyncEnabled: true, items: [] }),
  );
  expect(
    await screen.findByText('No registries available to sync.'),
  ).toBeTruthy();
  expect(screen.getByText('Execution Environments')).toBeTruthy();
  expect(fetch.mock.calls).toEqual([[registryUrl]]);
});

it('contributes and starts only a permitted registry target', async () => {
  const { fetch } = await renderRegistry();
  await screen.findByText('Execution Environments');
  (
    await screen.findByRole('button', { name: 'Sync fixture registry' })
  ).click();
  await waitFor(() =>
    expect(report).toHaveBeenCalledWith('registry:example', 'success'),
  );
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toEqual([[`${registryUrl}/example/sync?wait=true`, { method: 'POST' }]]);
});

it.each([
  [
    'confirmed failure retaining the previous data',
    202,
    { status: 'failed', retainedPrevious: true },
    'retryable-failure',
  ],
  [
    'temporarily busy registry',
    409,
    { code: 'REFRESH_BUSY' },
    'retryable-failure',
  ],
  [
    'committed refresh with unconfirmed audit',
    500,
    { code: 'committed-audit-unconfirmed', retainedPrevious: false },
    'attention',
  ],
  ['unknown outcome', 503, {}, 'attention'],
  ['access denied', 403, { code: 'FORBIDDEN' }, 'attention'],
] as const)(
  'reports %s distinctly for retry',
  async (_case, status, body, outcome) => {
    const { fetch } = await renderRegistry(undefined, true, () =>
      jsonResponse(body, status),
    );
    (
      await screen.findByRole('button', { name: 'Sync fixture registry' })
    ).click();
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith(
        'registry:example',
        outcome,
        expect.stringContaining('example:'),
      ),
    );
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(1);
  },
);

it('ignores a stale refresh that resolves after a newer empty list', async () => {
  let resolveOld!: (response: Response) => void;
  const old = new Promise<Response>(resolve => {
    resolveOld = resolve;
  });
  const list = () =>
    jsonResponse({ manualSyncEnabled: true, items: [{ name: 'example' }] });
  const get = jest
    .fn()
    .mockReturnValueOnce(list())
    .mockReturnValueOnce(old)
    .mockReturnValueOnce(jsonResponse({ manualSyncEnabled: true, items: [] }));
  await renderRegistry(undefined, true, undefined, get);
  const refresh = await screen.findByText('Refresh');
  fireEvent.click(refresh);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  fireEvent.click(refresh);
  const empty = 'No registries available to sync.';
  await screen.findByText(empty);
  await act(async () => {
    resolveOld(list());
    await old;
  });
  expect(screen.getByText(empty)).toBeTruthy();
});

const catalogPlugin = createFrontendPlugin({
  pluginId: 'test-catalog',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/sync',
        loader: async () => (
          <CatalogSyncSection>
            {section => (
              <div>{section?.groups.map(group => group.label).join(', ')}</div>
            )}
          </CatalogSyncSection>
        ),
      },
    }),
  ],
});
it.each([
  [false, false, ''],
  [true, false, 'Collections'],
  [false, true, 'Git Repositories'],
  [true, true, 'Collections, Git Repositories'],
] as const)(
  'filters catalog groups for collections=%s and git=%s',
  async (collections, git, expected) => {
    const allowed = new Set([
      collections && collectionsViewPermission.name,
      git && gitRepositoriesViewPermission.name,
    ]);
    const authorize = jest.fn(
      async ({ permission }: { permission: BasicPermission }) => ({
        result: allowed.has(permission.name)
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      }),
    );
    const discoveryApi = { getBaseUrl: async () => '/catalog' };
    const fetch = jest.fn(async () =>
      jsonResponse({
        content: {
          syncInProgress: false,
          providers: [
            {
              sourceId: 'one',
              syncInProgress: false,
              scmProvider: 'github',
              hostName: 'github.test',
              organization: 'one',
              lastSyncTime: null,
            },
          ],
        },
      }),
    );
    const fetchApi = { fetch };
    await renderTestApp({
      features: [catalogPlugin],
      apis: [
        [permissionApiRef, { authorize }],
        [discoveryApiRef, discoveryApi],
        [fetchApiRef, fetchApi],
        [
          automationContentApiRef,
          new AutomationContentClient({ discoveryApi, fetchApi }),
        ],
        [toastApiRef, { post: toast }],
      ],
      initialRouteEntries: ['/sync'],
    });
    await waitFor(() => expect(authorize).toHaveBeenCalledTimes(2));
    if (expected) await screen.findByText(expected);
    expect(fetch.mock.calls.length > 0).toBe(Boolean(expected));
  },
);
