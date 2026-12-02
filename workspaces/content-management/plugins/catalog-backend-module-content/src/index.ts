import { createBackendFeatureLoader } from '@backstage/backend-plugin-api';

import { catalogModuleContent } from './module';
import { catalogModuleEEProvider } from './ee-provider/module';

export { catalogModuleContent, catalogModuleEEProvider };
export { createContentCatalogModule } from './module';
export { contentCatalogRegistration } from './contentCatalogRegistration';
export { PAHCollectionProvider } from './providers/PAHCollectionProvider';
export type { PAHService } from './pah/PAHClient';

/**
 * Content slice does not own `ansibleServiceFactory`.
 * Hosts install `@ansible/aap-backend` explicitly for AAP service consumers.
 */
const catalogContentFeatureLoader = createBackendFeatureLoader({
  loader: function* () {
    yield catalogModuleContent;
    yield catalogModuleEEProvider;
  },
});

export default catalogContentFeatureLoader;

export { createRouter, getContentSyncStatus } from './router';
export type { ContentRouterOptions } from './router';
export type {
  ContentPahCollectionProvider,
  ContentAnsibleGitContentsProvider,
} from './contentProviderContracts';

export type {
  AnsibleGitContentsSourceConfig,
  DiscoveredGalaxyFile,
} from './providers/types';

export {
  assertContentCatalogEntryAllowed,
  resetContentCatalogEntryGuardForTests,
} from './catalogEntryGuard';

export { readPahProviderConfigs } from './pah/config';
