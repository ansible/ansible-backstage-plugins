import {
  createPlugin,
  createRoutableExtension,
} from '@backstage/core-plugin-api';
import { automationContentApiFactory } from './api';
import { gitRepositoriesCatalogApiFactory } from './components/GitRepositories/gitRepositoriesCatalogApi';
import {
  collectionsRouteRef,
  gitRepositoriesRouteRef,
  rootRouteRef,
} from './routes';

export const automationContentPlugin = createPlugin({
  id: 'automation-content',
  routes: {
    root: rootRouteRef,
    collections: collectionsRouteRef,
    gitRepositories: gitRepositoriesRouteRef,
  },
  apis: [automationContentApiFactory, gitRepositoriesCatalogApiFactory],
});

/** Mounted by `dynamicRoutes` config — by default at /automation-content. */
export const AutomationContentPage = automationContentPlugin.provide(
  createRoutableExtension({
    name: 'AutomationContentPage',
    component: () =>
      import('./components/AutomationContentPage').then(
        m => m.AutomationContentPage,
      ),
    mountPoint: rootRouteRef,
  }),
);

/** Legacy route ref; local and dynamic-plugin hosts use a configurable mount path. */
export const AutomationContentCollectionsPage = automationContentPlugin.provide(
  createRoutableExtension({
    name: 'AutomationContentCollectionsPage',
    component: () =>
      import('./components/ContentCatalogRoutes').then(
        m => m.AutomationContentCollectionsPage,
      ),
    mountPoint: collectionsRouteRef,
  }),
);

/** Legacy route ref; local and dynamic-plugin hosts use a configurable mount path. */
export const AutomationContentGitRepositoriesPage =
  automationContentPlugin.provide(
    createRoutableExtension({
      name: 'AutomationContentGitRepositoriesPage',
      component: () =>
        import('./components/ContentCatalogRoutes').then(
          m => m.AutomationContentGitRepositoriesPage,
        ),
      mountPoint: gitRepositoriesRouteRef,
    }),
  );
