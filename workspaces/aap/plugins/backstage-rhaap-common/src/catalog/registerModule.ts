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

import { ansibleServiceRef } from '@ansible/backstage-rhaap-common';
import { ansiblePermissions } from '@ansible/backstage-rhaap-common/permissions';
import { createRouter } from './router';
import { catalogModelExtensionPoint } from '@backstage/plugin-catalog-node/alpha';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { AAPJobTemplateProvider } from './providers/AAPJobTemplateProvider';
import { AAPEntityProvider } from './providers/AAPEntityProvider';
import { makeValidator } from '@backstage/catalog-model';
import { CatalogClient } from '@backstage/catalog-client';
import type {
  ContentCatalogProviders,
  ContentCatalogRegistration,
} from './contentProviderContracts';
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
import {
  assertCatalogModuleSliceAllowed,
  type CatalogModuleSlice,
} from './sliceGuard';
import { createEERegistrationLock } from './EERegistrationLock';

function includesAap(slice: CatalogModuleSlice): boolean {
  return slice === 'all' || slice === 'aap';
}

function includesContent(slice: CatalogModuleSlice): boolean {
  return slice === 'all' || slice === 'content';
}

function includesEe(slice: CatalogModuleSlice): boolean {
  return slice === 'all' || slice === 'ee' || slice === 'content';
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
  slice: CatalogModuleSlice;
  deprecated?: boolean;
  /** Supplies PAH, SCM, and EE catalog providers from the content-management workspace. */
  contentCatalogRegistration?: ContentCatalogRegistration;
}

export function createCatalogModule(options: CreateCatalogModuleOptions) {
  const { moduleId, slice, deprecated, contentCatalogRegistration } = options;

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
          database: coreServices.database,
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
          database,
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
              let eeEntityProvider;
              let pahCollectionProviders: ContentCatalogProviders['pahCollectionProviders'] =
                [];
              let ansibleGitContentsProviders: ContentCatalogProviders['ansibleGitContentsProviders'] =
                [];

              if (includesContent(slice)) {
                if (!contentCatalogRegistration) {
                  throw new Error(
                    `[catalog-module-${moduleId}] Content slice requires contentCatalogRegistration from @ansible/backstage-plugin-catalog-backend-module-content.`,
                  );
                }
                const contentProviders =
                  await contentCatalogRegistration.createProviders({
                    config,
                    logger,
                    scheduler,
                    ansibleService,
                  });
                eeEntityProvider = includesEe(slice)
                  ? contentProviders.eeEntityProvider
                  : undefined;
                pahCollectionProviders =
                  contentProviders.pahCollectionProviders;
                ansibleGitContentsProviders =
                  contentProviders.ansibleGitContentsProviders;

                logger.info(
                  `[catalog-module-${moduleId}]: Created ${ansibleGitContentsProviders.length} Ansible Git Contents provider(s)`,
                );
              } else if (includesEe(slice)) {
                eeEntityProvider = undefined;
              }

              for (const p of aapEntityProvider) {
                p.setSignals(signals);
              }
              for (const p of jobTemplateProvider) {
                p.setSignals(signals);
              }

              const entityProviders = [
                ...aapEntityProvider,
                ...jobTemplateProvider,
                ...(eeEntityProvider ? [eeEntityProvider] : []),
                ...pahCollectionProviders,
                ...ansibleGitContentsProviders,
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
                  logger,
                  config,
                  scheduler,
                  aapEntityProvider: aapEntityProvider[0],
                  jobTemplateProvider: jobTemplateProvider[0],
                  eeEntityProvider,
                  pahCollectionProviders,
                  httpAuth,
                  userInfo,
                  auth,
                  catalogClient,
                  permissions: permissionsApi,
                  ansibleGitContentsProviders,
                  allowedExternalAccessSubjects:
                    allowedExternalAccessSubjects.length > 0
                      ? allowedExternalAccessSubjects
                      : undefined,
                  withEERegistrationLock: createEERegistrationLock(database),
                })) as any,
              );
            },
          );
        },
      });
    },
  });
}
