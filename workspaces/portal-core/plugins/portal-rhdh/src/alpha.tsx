import {
  ApiBlueprint,
  createExtensionInput,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import {
  portalSyncContributorsApiRef,
  syncContributorDataRef,
} from '@ansible/portal-extension-api/unified-sync';
import {
  GlobalHeaderComponentBlueprint,
  GlobalHeaderMenuItemBlueprint,
} from '@red-hat-developer-hub/backstage-plugin-global-header';

/** Install only in RHDH; neither generic SDK contracts nor contributors import this plugin. */
export default createFrontendPlugin({
  pluginId: 'portal-rhdh',
  extensions: [
    ApiBlueprint.makeWithOverrides({
      name: 'sync-resources',
      inputs: { sections: createExtensionInput([syncContributorDataRef]) },
      factory(originalFactory, { inputs }) {
        const contributors = inputs.sections.map(section =>
          section.get(syncContributorDataRef),
        );
        return originalFactory(define =>
          define({
            api: portalSyncContributorsApiRef,
            deps: {},
            factory: () => ({ contributors }),
          }),
        );
      },
    }),
    GlobalHeaderComponentBlueprint.make({
      name: 'sync-resources',
      disabled: true,
      params: {
        priority: 89,
        loader: () => import('./RhdhSyncAction').then(m => m.RhdhSyncAction),
      },
    }),
    GlobalHeaderMenuItemBlueprint.make({
      name: 'profile',
      params: {
        target: 'profile',
        priority: 10,
        loader: () =>
          import('./RhdhProfileMenuItems').then(m => m.RhdhProfileMenuItems),
      },
    }),
  ],
});
