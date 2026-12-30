import assert from 'node:assert/strict';
import { createElement, Fragment } from 'react';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import {
  createExtensionInput,
  createFrontendModule,
  toastApiRef,
} from '@backstage/frontend-plugin-api';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import {
  globalHeaderComponentDataRef,
  globalHeaderMenuItemDataRef,
} from '@red-hat-developer-hub/backstage-plugin-global-header';
import catalog from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import scaffolder from '@backstage/plugin-scaffolder/alpha';
import portalScaffolder from '@ansible/portal-scaffolder-module';
import * as syncNowPackage from '@ansible/plugin-aap-module-automation';
import syncNow from '@ansible/plugin-aap-module-automation/alpha';
import portalRhdh from '@ansible/portal-rhdh/alpha';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

const userEntityRef = 'user:default/packed-admin';
const statusUrl = 'http://localhost:7007/api/catalog/ansible/sync/status/aap';
const startUrl =
  'http://localhost:7007/api/catalog/ansible/sync/from-aap/job_templates';
const template = {
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name: 'packed-example', title: 'Packed example template' },
  spec: { type: 'service', owner: 'group:default/platform' },
};

// Mount the real packed header contributions without unrelated RHDH widgets.
const headerHost = createFrontendModule({
  pluginId: 'app',
  extensions: [
    AppRootWrapperBlueprint.makeWithOverrides({
      name: 'global-header',
      inputs: {
        components: createExtensionInput([globalHeaderComponentDataRef]),
        menuItems: createExtensionInput([globalHeaderMenuItemDataRef]),
      },
      factory(originalFactory, { inputs }) {
        const components = inputs.components.map(input =>
          input.get(globalHeaderComponentDataRef),
        );
        return originalFactory({
          component: ({ children }) =>
            createElement(
              Fragment,
              null,
              createElement(
                'div',
                { role: 'toolbar', 'aria-label': 'Global header' },
                components.map(({ component }, index) =>
                  createElement(component, { key: index }),
                ),
              ),
              children,
            ),
        });
      },
    }),
  ],
});

export async function verifyScaffolderMasthead() {
  const requestedUrls = [];
  const toasts = [];
  let syncStarted = false;
  let requestId;
  assert.equal(
    'default' in syncNowPackage,
    false,
    'Expose the default frontend module only through ./alpha for RHDH discovery',
  );
  assert.equal(
    typeof syncNowPackage.AAPResourcePickerExtension,
    'function',
    'Legacy hosts must be able to register the picker from the AAP module',
  );
  const app = await renderTestApp({
    features: [
      catalog,
      scaffolder,
      portalScaffolder,
      syncNow,
      headerHost,
      portalRhdh,
    ],
    config: {
      app: {
        extensions: [{ 'gh-component:portal-rhdh/sync-resources': true }],
      },
    },
    initialRouteEntries: ['/create/templates'],
    apis: [
      [toastApiRef, { post: message => toasts.push(message) }],
      [
        identityApiRef,
        {
          getBackstageIdentity: async () => ({
            type: 'user',
            userEntityRef,
            ownershipEntityRefs: [userEntityRef],
          }),
        },
      ],
      [
        catalogApiRef,
        {
          getEntityByRef: async () => ({
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'User',
            metadata: {
              name: 'packed-admin',
              annotations: { 'aap.platform/is_superuser': 'true' },
            },
          }),
          getEntities: async () => ({ items: [template] }),
          getEntitiesByRefs: async () => ({ items: [] }),
          getEntityFacets: async () => ({ facets: {} }),
          queryEntities: async () => ({ items: [], totalItems: 0 }),
        },
      ],
      [
        permissionApiRef,
        { authorize: async () => ({ result: AuthorizeResult.ALLOW }) },
      ],
      [
        discoveryApiRef,
        { getBaseUrl: async id => `http://localhost:7007/api/${id}` },
      ],
      [
        fetchApiRef,
        {
          fetch: async (input, init) => {
            requestedUrls.push(input);
            if (input === startUrl) {
              assert.equal(init?.method, 'POST');
              requestId = new Headers(init.headers).get(
                'X-Portal-Sync-Request-Id',
              );
              assert(requestId, 'Sync starts must carry a correlation ID');
              syncStarted = true;
              return Response.json({ status: 'sync_started' }, { status: 202 });
            }
            return Response.json({
              aap: {
                orgsUsersTeams: { configured: true, operations: {} },
                jobTemplates: syncStarted
                  ? {
                      configured: true,
                      operations: {
                        [requestId]: {
                          state: 'success',
                          executionId: 'packed-sync',
                        },
                      },
                      lastSync: '2026-11-30T11:00:00Z',
                      lastSyncStatus: 'success',
                    }
                  : { configured: true, operations: {} },
              },
            });
          },
        },
      ],
    ],
  });

  try {
    await screen.findByText(template.metadata.title);
    const header = await screen.findByRole('toolbar', {
      name: 'Global header',
    });
    const button = await within(header).findByRole('button', {
      name: 'Sync resources',
    });
    assert.equal(screen.queryByRole('button', { name: 'Sync Now' }), null);
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', {
      name: 'Sync Resources',
    });
    fireEvent.click(
      await within(dialog).findByRole('button', {
        name: 'Expand Software Templates',
      }),
    );
    fireEvent.click(
      await within(dialog).findByRole('checkbox', { name: /Job Templates/ }),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start sync' }));
    await waitFor(
      () =>
        assert(
          toasts.some(
            toast => toast.description === 'Job Templates synced successfully.',
          ),
          'The job template sync must report completion after polling',
        ),
      { timeout: 5000 },
    );
    assert.deepEqual(
      [...new Set(requestedUrls)],
      [statusUrl, startUrl],
      'Masthead Sync must use the AAP status and Job Templates start endpoints',
    );
  } finally {
    app.unmount();
  }
}
