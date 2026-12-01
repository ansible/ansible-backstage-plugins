import { createBackendFeatureLoader } from '@backstage/backend-plugin-api';

import { catalogModuleAap } from './module';

export { catalogModuleAap };

/** Load the AAP catalog module; explicitly install @ansible/aap-backend. */
const catalogAapFeatureLoader = createBackendFeatureLoader({
  loader: function* () {
    yield catalogModuleAap;
  },
});

export default catalogAapFeatureLoader;

export { createCatalogModule } from './catalog/registerModule';
export { createRouter } from './catalog/router';
export type { AapRouterOptions } from './catalog/router';
export type { CatalogModuleSlice } from './catalog/sliceGuard';

export { AAPEntityProvider } from './catalog/providers/AAPEntityProvider';
export { AAPJobTemplateProvider } from './catalog/providers/AAPJobTemplateProvider';

export {
  assertCatalogModuleSliceAllowed,
  resetCatalogModuleSliceGuardForTests,
} from './catalog/sliceGuard';

export { readAapApiEntityConfigs } from './catalog/providers/config';
