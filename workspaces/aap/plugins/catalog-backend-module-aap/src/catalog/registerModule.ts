/*
 * Copyright 2026 The Ansible plugin Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { signalsServiceRef } from '@backstage/plugin-signals-node';

import {
  ansibleServiceRef,
  templatePermissionsMarker,
  userProvisionerRef,
} from '@ansible/aap-node';
import { portalCatalogStatusSourcesServiceRef } from '@ansible/portal-plugin-node';
import {
  assertCatalogModuleSliceAllowed,
  type CatalogModuleSlice,
} from './sliceGuard';
import { ansiblePermissions } from '@ansible/aap-common/permissions';
import { createRouter } from './router';
import { catalogModelExtensionPoint } from '@backstage/plugin-catalog-node/alpha';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { AAPJobTemplateProvider } from './providers/AAPJobTemplateProvider';
import { AAPEntityProvider } from './providers/AAPEntityProvider';
import { makeValidator } from '@backstage/catalog-model';
import { CatalogClient } from '@backstage/catalog-client';

import {
  CATALOG_PROVIDERS_AAP,
  CATALOG_PROVIDERS_CONTENT,
  catalogProvidersConfigRootForSlice,
  envPublishesAapIdentity,
  legacyRootPublishesAapIdentity,
  runWithCatalogProvidersConfigRoot,
} from './catalogProviderConfig';
import { InputError } from '@backstage/errors';
import type { Config } from '@backstage/config';
import { aapJobTemplateAccessRule } from './templateAccessRule';

function includesAap(slice: CatalogModuleSlice): boolean {
  return slice === 'all' || slice === 'aap';
}

function assertCatalogConfigCutover(
  config: Config,
  slice: CatalogModuleSlice,
): void {
  // The shim ingests only rhaap; downstream content consumers prefer content.
  if (slice === 'all' && config.has(CATALOG_PROVIDERS_CONTENT)) {
    throw new InputError(
      'catalog.providers.content requires catalog-backend-module-content. Remove the content root while using the rhaap shim, or switch to the split catalog modules.',
    );
  }
  if (!includesAap(slice)) return;
  const aapConfig = config.getOptionalConfig(CATALOG_PROVIDERS_AAP);
  const aapPublishesIdentity = aapConfig
    ?.keys()
    .some(key => envPublishesAapIdentity(aapConfig.getConfig(key)));
  if (
    slice === 'aap' &&
    aapConfig &&
    !aapPublishesIdentity &&
    legacyRootPublishesAapIdentity(config)
  ) {
    throw new InputError(
      'catalog.providers.aap is set but identity sync is still configured only under catalog.providers.rhaap. Move sync.orgsUsersTeams to aap, or remove the aap root to use the legacy fallback.',
    );
  }
  if (
    slice === 'all' &&
    aapPublishesIdentity &&
    !legacyRootPublishesAapIdentity(config)
  ) {
    throw new InputError(
      'The rhaap shim cannot publish identity sync configured only under catalog.providers.aap. Keep sync.orgsUsersTeams under rhaap until switching to catalog-backend-module-aap.',
    );
  }
}

export interface CreateCatalogModuleOptions {
  moduleId: string;
  slice: Extract<CatalogModuleSlice, 'aap' | 'all'>;
  deprecated?: boolean;
}

export function createCatalogModule(options: CreateCatalogModuleOptions) {
  const { moduleId, slice, deprecated } = options;
  if (slice !== 'aap' && slice !== 'all') {
    throw new Error(
      'Use the content owner for content slices and the existing content-development owner for EE.',
    );
  }

  return createBackendModule({
    pluginId: 'catalog',
    moduleId,
    register(reg) {
      reg.registerInit({
        deps: {
          logger: coreServices.logger,
          catalogProcessing: catalogProcessingExtensionPoint,
          catalogModel: catalogModelExtensionPoint,
          config: coreServices.rootConfig,
          scheduler: coreServices.scheduler,
          ansibleService: ansibleServiceRef,
          httpRouter: coreServices.httpRouter,
          discovery: coreServices.discovery,
          auth: coreServices.auth,
          permissionsRegistry: coreServices.permissionsRegistry,
          permissionsApi: coreServices.permissions,
          httpAuth: coreServices.httpAuth,
          userInfo: coreServices.userInfo,
          signals: signalsServiceRef,
          statusSources: portalCatalogStatusSourcesServiceRef,
          userProvisioner: userProvisionerRef,
        },
        async init({
          logger,
          config,
          scheduler,
          ansibleService,
          httpRouter,
          catalogProcessing,
          catalogModel,
          permissionsRegistry,
          permissionsApi,
          httpAuth,
          userInfo,
          discovery,
          auth,
          signals,
          statusSources,
          userProvisioner,
        }) {
          assertCatalogConfigCutover(config, slice);
          assertCatalogModuleSliceAllowed(moduleId, slice);

          if (deprecated) {
            logger.warn(
              '[catalog-backend-module-rhaap] This module is deprecated. ' +
                'Migrate to catalog-backend-module-aap and catalog-backend-module-content per AAP-98845.',
            );
          }

          permissionsRegistry.addPermissions(ansiblePermissions);
          if (
            config.getOptionalBoolean('ansible.rhaap.enforceTemplateAccess')
          ) {
            if (!(templatePermissionsMarker in permissionsApi)) {
              throw new Error(
                'AAP template access requires the AAP permissions service. In RHDH, set ENABLE_CORE_PERMISSIONS_OVERRIDE=true.',
              );
            }
            permissionsRegistry.addPermissionRules([aapJobTemplateAccessRule]);
          }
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

          await runWithCatalogProvidersConfigRoot(
            catalogProvidersConfigRootForSlice(slice),
            async () => {
              const aapEntityProvider = includesAap(slice)
                ? AAPEntityProvider.fromConfig(config, ansibleService, {
                    logger,
                    scheduler,
                  })
                : [];
              const jobTemplateProvider = includesAap(slice)
                ? AAPJobTemplateProvider.fromConfig(config, ansibleService, {
                    logger,
                    scheduler,
                  })
                : [];
              for (const p of aapEntityProvider) {
                p.setSignals(signals);
              }
              for (const p of jobTemplateProvider) {
                p.setSignals(signals);
              }

              const entityProviders = [
                ...aapEntityProvider,
                ...jobTemplateProvider,
              ];
              if (entityProviders.length > 0) {
                catalogProcessing.addEntityProvider(...entityProviders);
              }

              const catalogClient = new CatalogClient({
                discoveryApi: discovery,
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
                  includeLegacyStatusRoute: true,
                  logger,
                  config,
                  scheduler,
                  aapEntityProvider: aapEntityProvider[0],
                  jobTemplateProvider: jobTemplateProvider[0],
                  httpAuth,
                  userInfo,
                  auth,
                  catalogClient,
                  permissions: permissionsApi,
                  statusSources,
                  allowedExternalAccessSubjects:
                    allowedExternalAccessSubjects.length > 0
                      ? allowedExternalAccessSubjects
                      : undefined,
                  userProvisioner,
                })) as any,
              );
            },
          );
        },
      });
    },
  });
}
