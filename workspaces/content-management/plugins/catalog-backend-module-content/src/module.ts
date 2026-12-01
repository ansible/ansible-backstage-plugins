import {
  CATALOG_PROVIDERS_CONTENT,
  runWithCatalogProvidersConfigRoot,
} from '@ansible/backstage-rhaap-common/catalog';
import { assertContentCatalogEntryAllowed } from './catalogEntryGuard';
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { CatalogClient } from '@backstage/catalog-client';
import { makeValidator } from '@backstage/catalog-model';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModelExtensionPoint } from '@backstage/plugin-catalog-node/alpha';

import { portalCatalogStatusSourcesServiceRef } from '@ansible/portal-plugin-node';
import {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  collectionsViewPermission,
  gitRepositoriesViewPermission,
} from '@ansible/automation-content-common/permissions';
import { contentCatalogRegistration } from './contentCatalogRegistration';
import { createRouter, getContentSyncStatus } from './router';

export function createContentCatalogModule(
  slice: 'content' | 'content-contributor',
) {
  return createBackendModule({
    pluginId: 'catalog',
    moduleId: slice,
    register(reg) {
      reg.registerInit({
        deps: {
          logger: coreServices.logger,
          config: coreServices.rootConfig,
          scheduler: coreServices.scheduler,
          catalogProcessing: catalogProcessingExtensionPoint,
          catalogModel: catalogModelExtensionPoint,
          httpRouter: coreServices.httpRouter,
          httpAuth: coreServices.httpAuth,
          userInfo: coreServices.userInfo,
          auth: coreServices.auth,
          permissions: coreServices.permissions,
          permissionsRegistry: coreServices.permissionsRegistry,
          discovery: coreServices.discovery,
          statusSources: portalCatalogStatusSourcesServiceRef,
        },
        async init({
          logger,
          config,
          scheduler,
          catalogProcessing,
          catalogModel,
          httpRouter,
          discovery,
          permissionsRegistry,
          statusSources,
          ...services
        }) {
          assertContentCatalogEntryAllowed(slice);
          const providers = await runWithCatalogProvidersConfigRoot(
            CATALOG_PROVIDERS_CONTENT,
            () =>
              contentCatalogRegistration.createProviders({
                config,
                logger,
                scheduler,
              }),
          );
          const all = [
            ...providers.pahCollectionProviders,
            ...providers.ansibleGitContentsProviders,
          ];
          if (all.length) catalogProcessing.addEntityProvider(...all);
          permissionsRegistry.addPermissions([
            executionEnvironmentsViewPermission,
            executionEnvironmentsBuildPermission,
            collectionsViewPermission,
            gitRepositoriesViewPermission,
          ]);
          catalogModel.setFieldValidators(
            makeValidator({
              isValidEntityName: (value: string) => {
                return (
                  typeof value === 'string' &&
                  value.length >= 1 &&
                  value.length <= 63 &&
                  /^[\w@+.-]+$/i.test(value)
                );
              },
            }),
          );
          let ready = false;
          statusSources.register({
            id: 'content.catalog-sync',
            source: {
              isReady: () => ready,
              getStatus: () => getContentSyncStatus(providers),
            },
          });
          const externalAccessConfig = config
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
            (await createRouter({
              slice,
              statusSources,
              logger,
              config,
              scheduler,
              ...services,
              ...providers,
              catalogClient: new CatalogClient({ discoveryApi: discovery }),
              allowedExternalAccessSubjects:
                allowedExternalAccessSubjects.length
                  ? allowedExternalAccessSubjects
                  : undefined,
            })) as any,
          );
          ready = true;
        },
      });
    },
  });
}

export const catalogModuleContent = createContentCatalogModule('content');
export const catalogModuleContentContributor = createContentCatalogModule(
  'content-contributor',
);
