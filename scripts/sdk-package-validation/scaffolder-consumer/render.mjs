import assert from 'node:assert/strict';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import catalog from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import scaffolder from '@backstage/plugin-scaffolder/alpha';
import portalScaffolder from '@ansible/portal-scaffolder-module';
import * as syncNowPackage from '@ansible/plugin-aap-module-automation';
import syncNow from '@ansible/plugin-aap-module-automation/alpha';
import { notificationStore } from '@ansible/portal-plugin-sdk';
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

export async function verifyScaffolderHeader() {
  const requestedUrls = [];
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
    features: [catalog, scaffolder, portalScaffolder, syncNow],
    initialRouteEntries: ['/create/templates'],
    apis: [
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
    const button = await screen.findByRole('button', { name: 'Sync Now' });
    assert(
      button.closest('.bui-PluginHeaderToolbarControls'),
      'Sync Now must be in Backstage’s plugin header',
    );
    await waitFor(() => assert.equal(button.disabled, false));
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', {
      name: 'AAP synchronization options',
    });
    fireEvent.click(
      within(dialog).getByRole('checkbox', { name: /Job Templates/ }),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ok' }));
    await screen.findByText('Sync completed', {}, { timeout: 5000 });
    assert(screen.getByText('Job Templates synced successfully.'));
    assert.deepEqual(
      [...new Set(requestedUrls)],
      [statusUrl, startUrl],
      'Sync Now must use the AAP status and Job Templates start endpoints',
    );
  } finally {
    app.unmount();
    notificationStore.clearAll();
  }
}
