import { createRouteRef } from '@backstage/core-plugin-api';
import {
  createExternalRouteRef,
  createRouteRef as createNativeRouteRef,
} from '@backstage/frontend-plugin-api';

/**
 * The plugin's root route.
 *
 * No path is declared here on purpose. The concrete mount point comes from
 * `dynamicRoutes` configuration, so moving the plugin from /automation-content to
 * somewhere else is a config edit and never a code change.
 */
export const rootRouteRef = createRouteRef({
  id: 'automation-content',
});

export const eeRouteRef = createNativeRouteRef();
export const eeDefinitionsRouteRef = createNativeRouteRef();
export const controllerTemplatesRouteRef = createNativeRouteRef();
export const nativeTemplateRouteRef = createExternalRouteRef({
  params: ['namespace', 'templateName'],
  defaultTarget: 'scaffolder.selectedTemplate',
});

// Keep these legacy refs as the shared route contract for the legacy
// routable extensions. The new frontend entry point converts the same refs so
// both plugin systems resolve links to the host-configured mount path.
export const collectionsRouteRef = createRouteRef({
  id: 'automation-content.collections',
});
export const gitRepositoriesRouteRef = createRouteRef({
  id: 'automation-content.git-repositories',
});

export const COLLECTIONS_ROUTE_PATH = '/self-service/collections';
export const GIT_REPOSITORIES_ROUTE_PATH = '/self-service/repositories';

export const templatesRouteRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.root',
});
