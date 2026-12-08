import { AAP_BACKEND_PLUGIN_ID } from '@ansible/aap-common/constants';
import { aapTemplateAccessServiceRef } from '@ansible/aap-node';
import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { createTemplateAccessRouter } from './templateAccessRouter';

export const templateAccessPlugin = createBackendPlugin({
  pluginId: AAP_BACKEND_PLUGIN_ID,
  register(reg) {
    reg.registerInit({
      deps: {
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        templateAccess: aapTemplateAccessServiceRef,
      },
      init({ httpRouter, ...routerDeps }) {
        // The router and Backstage resolve different versions of Express types.
        httpRouter.use(createTemplateAccessRouter(routerDeps) as any);
        return Promise.resolve();
      },
    });
  },
});
