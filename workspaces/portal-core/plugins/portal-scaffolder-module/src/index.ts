import { createPortalScaffolderModule } from '@ansible/portal-extension-host/alpha';
import { PluginHeaderActionBlueprint } from '@backstage/frontend-plugin-api';
import { createElement } from 'react';

export default createPortalScaffolderModule({
  extensions: [
    PluginHeaderActionBlueprint.make({
      name: 'register-existing-component',
      disabled: true,
      params: {
        loader: () =>
          import('./RegisterExistingComponent').then(m =>
            createElement(m.RegisterExistingComponent),
          ),
      },
    }),
  ],
});
