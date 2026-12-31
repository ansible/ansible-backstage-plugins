import { screen, waitFor } from '@testing-library/react';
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
  contentSyncPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import { AutomationContentClient, automationContentApiRef } from '../../api';
import { RegistrySyncSection } from './ContentSyncSections';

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
  get?: () => Response,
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
