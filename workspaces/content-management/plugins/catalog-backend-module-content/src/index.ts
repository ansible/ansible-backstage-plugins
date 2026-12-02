import { createBackendFeatureLoader } from '@backstage/backend-plugin-api';

import { catalogModuleContent } from './module';
import { catalogModuleEEProvider } from './ee-provider/module';

export { catalogModuleContent, catalogModuleEEProvider };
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
