import type { FrontendPlugin } from '@backstage/frontend-plugin-api';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { createPortalScaffolderFieldsApi } from './createPortalScaffolderFieldsApi';

/** Native Scaffolder with an app-wide, fail-closed field-name boundary. */
export function createPortalScaffolderPlugin(): FrontendPlugin {
  return scaffolderPlugin.withOverrides({
    extensions: [createPortalScaffolderFieldsApi()],
  });
}
