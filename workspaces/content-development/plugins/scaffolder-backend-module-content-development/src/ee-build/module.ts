import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { CatalogClient } from '@backstage/catalog-client';
import { createEeBuildRouter } from './eeBuildRouter';

export const catalogModuleEeBuild = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'content-development-ee-build',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        auth: coreServices.auth,
        permissions: coreServices.permissions,
        discovery: coreServices.discovery,
      },
      init({ httpRouter, discovery, ...services }) {
        const externalAccessConfig = services.config
          .getOptionalConfig('backend')
          ?.getOptionalConfig('auth')
          ?.getOptionalConfigArray('externalAccess');
        const allowedExternalAccessSubjects: string[] = [];
        if (externalAccessConfig) {
          for (const entry of externalAccessConfig) {
            const subject = entry.getOptionalString('options.subject');
            if (subject) allowedExternalAccessSubjects.push(subject);
          }
        }
        httpRouter.use(
          createEeBuildRouter({
            ...services,
            catalogClient: new CatalogClient({ discoveryApi: discovery }),
            allowedExternalAccessSubjects: allowedExternalAccessSubjects.length
              ? allowedExternalAccessSubjects
              : undefined,
          }) as unknown as Parameters<typeof httpRouter.use>[0],
        );
        return Promise.resolve();
      },
    });
  },
});
