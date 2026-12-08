import {
  ApiBlueprint,
  configApiRef,
  createFrontendModule,
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/frontend-plugin-api';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import { controllerTemplateAccess } from './scaffolder/ControllerTemplateAccess';
import { createControllerAccessFetchApi } from './scaffolder/controllerAccessFetch';

const controllerAccessFetch = ApiBlueprint.make({
  name: 'fetch',
  params: define =>
    define({
      api: fetchApiRef,
      deps: {
        config: configApiRef,
        discoveryApi: discoveryApiRef,
        identityApi: identityApiRef,
        aapAuth: rhAapAuthApiRef,
      },
      factory: createControllerAccessFetchApi,
    }),
});

export default createFrontendModule({
  pluginId: 'app',
  extensions: [controllerTemplateAccess, controllerAccessFetch],
});
