import {
  createBackendFeatureLoader,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { userProvisionerRef, UserProvisioner } from '@ansible/aap-node';
import {
  createRouter as createSharedRouter,
  type CatalogModuleSlice,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
import { catalogModuleRhaap } from './module';

/**
 * The rhaap backend module for the catalog plugin.
 *
 * @packageDocumentation
 */

export { catalogModuleRhaap };
export { createCatalogModule } from '@ansible/backstage-plugin-catalog-backend-module-aap';

/** Backward-compatible wrapper: defaults `slice` to `'all'` for legacy callers. */
export function createRouter(
  options: Omit<Parameters<typeof createSharedRouter>[0], 'slice'> & {
    slice?: Extract<CatalogModuleSlice, 'aap' | 'all'>;
  },
): Promise<import('express').Router> {
  return createSharedRouter({
    ...options,
    slice: options.slice ?? 'all',
  });
}

/** Install @ansible/aap-backend explicitly; this loader keeps the catalog and JIT adapters. */
const catalogFeatureLoader = createBackendFeatureLoader({
  loader: function* () {
    yield createServiceFactory({
      service: userProvisionerRef,
      deps: {},
      factory: () => new UserProvisioner(),
    });
    yield catalogModuleRhaap;
  },
});

export default catalogFeatureLoader;
