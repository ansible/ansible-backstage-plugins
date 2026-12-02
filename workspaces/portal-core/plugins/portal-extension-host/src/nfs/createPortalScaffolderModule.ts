import {
  createFrontendModule,
  type ExtensionDefinition,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { createPortalScaffolderFieldsApi } from './createPortalScaffolderFieldsApi';

/**
 * Add Portal field-name validation to an installed native Scaffolder plugin.
 * The stock page, routes and built-in fields remain owned by Scaffolder.
 * Hosts should install only one override of api:scaffolder/form-fields.
 *
 * @public
 */
export function createPortalScaffolderModule(options?: {
  extensions?: readonly ExtensionDefinition[];
}): FrontendModule {
  return createFrontendModule({
    pluginId: 'scaffolder',
    extensions: [
      createPortalScaffolderFieldsApi(),
      ...(options?.extensions ?? []),
    ],
  });
}
