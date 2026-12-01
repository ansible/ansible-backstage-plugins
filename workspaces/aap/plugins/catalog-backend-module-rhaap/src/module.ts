import { createCatalogModule } from '@ansible/backstage-plugin-catalog-backend-module-aap';

/** @deprecated Install the split AAP and content catalog modules. */
export const catalogModuleRhaap = createCatalogModule({
  moduleId: 'rhaap',
  slice: 'all',
  deprecated: true,
});
