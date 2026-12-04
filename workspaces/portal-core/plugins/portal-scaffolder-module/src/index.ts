import { createPortalScaffolderModule as createBaseModule } from '@ansible/portal-extension-host/alpha';
import { PluginHeaderActionBlueprint } from '@backstage/frontend-plugin-api';
import { createElement } from 'react';
import type { RegistrationAccessOptions } from './registrationAccess';

export { createPortalCatalogImportModule } from './createPortalCatalogImportModule';
export { createPortalTemplateUnregisterModule } from './createPortalTemplateUnregisterModule';
export type { RegistrationAccessOptions } from './registrationAccess';

/** Add the Portal header action to stock Scaffolder. */
export function createPortalScaffolderModule({
  useRegistrationAccess,
}: Partial<RegistrationAccessOptions> = {}) {
  return createBaseModule({
    extensions: [
      PluginHeaderActionBlueprint.make({
        name: 'register-existing-component',
        disabled: true,
        params: {
          loader: () =>
            import('./RegisterExistingComponent').then(m =>
              createElement(m.RegisterExistingComponent, {
                useRegistrationAccess,
              }),
            ),
        },
      }),
    ],
  });
}

export default createPortalScaffolderModule();
