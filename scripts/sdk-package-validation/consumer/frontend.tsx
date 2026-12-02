import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  AppProfileMenuItemBlueprint,
  EntityWorkflowBlueprint,
} from '@ansible/portal-extension-api/alpha';
import { portalOperationsApiRef } from '@ansible/portal-extension-api';
import type { PluginManifest } from '@ansible/portal-extension-common';
import { EmptyStateView, PageHeader } from '@ansible/portal-plugin-sdk';

export const manifest: PluginManifest = {
  id: 'external-consumer',
  version: '0.1.0',
  apiVersion: '0.1.0',
  capabilities: [],
  entitlements: [],
};
export const operationsApi = portalOperationsApiRef;
export const contributor = createFrontendPlugin({
  pluginId: 'external-consumer',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/external',
        loader: async () => (
          <>
            <PageHeader title="External contributor" />
            <EmptyStateView title="No items" />
          </>
        ),
      },
    }),
    AppProfileMenuItemBlueprint.make({
      name: 'external',
      params: {
        title: 'External contributor',
        type: 'navigation',
        targetPage: 'page:external-consumer',
        authorization: { type: 'authenticated' },
      },
    }),
  ],
});

export const workflowRoute = createRouteRef({ params: ['entityRef'] });
export const workflow = EntityWorkflowBlueprint.make({
  params: {
    workflowId: 'external-consumer.configure',
    routeRef: workflowRoute,
  },
});
