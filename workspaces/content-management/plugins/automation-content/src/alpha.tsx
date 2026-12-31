import { SyncSectionBlueprint } from '@ansible/portal-extension-api/unified-sync';
import {
  CatalogSyncSection,
  RegistrySyncSection,
} from './components/common/ContentSyncSections';
import ExtensionIcon from '@mui/icons-material/Extension';
import GitHubIcon from '@mui/icons-material/GitHub';
import {
  collectionsViewPermission,
  gitRepositoriesViewPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import {
  ApiBlueprint,
  createFrontendPlugin,
  PageBlueprint,
  PluginHeaderActionBlueprint,
  SubPageBlueprint,
  type ExtensionDefinition,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import type { Entity } from '@backstage/catalog-model';
import {
  EntityContentLayoutBlueprint,
  EntityHeaderLayoutBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { RiBox3Line } from '@remixicon/react';
import {
  EE_REPOSITORY_ANNOTATIONS,
  EE_REPOSITORY_ENTITY_TYPE,
} from '@ansible/automation-content-common/eeRepository';
import {
  PageAccessBlueprint,
  createPortalScaffolderFieldBlueprints,
  EntityDetailTabBlueprint,
  useNativeTemplateRoute,
} from '@ansible/portal-extension-api/alpha';
import { gitRepositoriesCatalogApiFactory } from './components/GitRepositories/gitRepositoriesCatalogApi';
import { automationContentApiFactory } from './api';
import { legacyEeBookmarks } from './legacyEeBookmarks';
import {
  automationContentManifest,
  eeCapabilityId,
  eeDetailsEntryId,
  eeVersionFieldEntryId,
  collectionsPickerCapabilityId,
  collectionsPickerFieldEntryId,
} from './manifest';

import {
  eeRouteRef,
  eeDefinitionsRouteRef,
  controllerTemplatesRouteRef,
  nativeTemplateRouteRef,
  templatesRouteRef,
  collectionsRouteRef,
  gitRepositoriesRouteRef,
  COLLECTIONS_ROUTE_PATH,
  GIT_REPOSITORIES_ROUTE_PATH,
} from './routes';

const nativeCollectionsRouteRef = convertLegacyRouteRef(collectionsRouteRef);
const nativeGitRepositoriesRouteRef = convertLegacyRouteRef(
  gitRepositoriesRouteRef,
);

function isEERepository(entity: Entity): boolean {
  return (
    entity.kind.toLowerCase() === 'component' &&
    entity.spec?.type === EE_REPOSITORY_ENTITY_TYPE &&
    entity.metadata.annotations?.[EE_REPOSITORY_ANNOTATIONS.marker] === 'true'
  );
}

export const eeHeaderLayout: ExtensionDefinition =
  EntityHeaderLayoutBlueprint.make({
    name: 'ee-repository',
    params: {
      filter: isEERepository,
      loader: async () =>
        (await import('./components/ExecutionEnvironments/EERepositoryHeader'))
          .EERepositoryHeader,
    },
  });

export const eeOverviewLayout: ExtensionDefinition =
  EntityContentLayoutBlueprint.make({
    name: 'ee-repository',
    params: {
      filter: isEERepository,
      loader: async () =>
        (await import('./components/ExecutionEnvironments/EEEntityContent'))
          .EEEntityContent,
    },
  });

const automationContentPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'automation-content',
  routes: {
    ee: eeRouteRef,
    eeDefinitions: eeDefinitionsRouteRef,
    controllerTemplates: controllerTemplatesRouteRef,
    collections: nativeCollectionsRouteRef,
    gitRepositories: nativeGitRepositoriesRouteRef,
  },
  externalRoutes: {
    template: nativeTemplateRouteRef,
    templates: templatesRouteRef,
  },
  extensions: [
    SyncSectionBlueprint.make({
      name: 'catalog',
      params: { component: CatalogSyncSection },
    }),
    SyncSectionBlueprint.make({
      name: 'ee-registries',
      params: { component: RegistrySyncSection },
    }),
    legacyEeBookmarks,
    ...(
      [
        ['ee', executionEnvironmentsViewPermission],
        ['collections', collectionsViewPermission],
        ['repositories', gitRepositoriesViewPermission],
      ] as const
    ).map(([name, requirement]) =>
      PageAccessBlueprint.make({
        name,
        params: {
          page: `page:automation-content/${name}`,
          authorization: { type: 'permission', requirement },
        },
      }),
    ),
    ApiBlueprint.make({
      params: define => define(automationContentApiFactory),
    }),
    ApiBlueprint.make({
      name: 'git-repositories-catalog',
      params: define => define(gitRepositoriesCatalogApiFactory),
    }),
    PageBlueprint.make({
      name: 'controller-templates',
      params: {
        path: '/content/ee/use-in-controller',
        routeRef: controllerTemplatesRouteRef,
        title: 'Use an execution environment in Controller',
        loader: async () => {
          const { ControllerTemplatePicker } = await import(
            './components/ExecutionEnvironments/ControllerTemplatePicker'
          );
          return <ControllerTemplatePicker />;
        },
      },
    }),
    PageBlueprint.make({
      name: 'ee',
      params: {
        path: '/content/ee',
        routeRef: eeRouteRef,
        title: 'Execution Environments',
        icon: <RiBox3Line />,
      },
    }),
    PageBlueprint.make({
      name: 'collections',
      params: {
        path: COLLECTIONS_ROUTE_PATH,
        routeRef: nativeCollectionsRouteRef,
        title: 'Collections',
        icon: <ExtensionIcon />,
        noHeader: true,
        loader: async () => {
          const { ContentCatalogBoundary } = await import(
            './components/ContentCatalogBoundary'
          );
          const { CollectionsRoutesPage } = await import(
            './components/CollectionsCatalog'
          );
          return (
            <ContentCatalogBoundary>
              <CollectionsRoutesPage />
            </ContentCatalogBoundary>
          );
        },
      },
    }),
    PageBlueprint.make({
      name: 'repositories',
      params: {
        path: GIT_REPOSITORIES_ROUTE_PATH,
        routeRef: nativeGitRepositoriesRouteRef,
        title: 'Git repositories',
        icon: <GitHubIcon />,
        noHeader: true,
        loader: async () => {
          const { ContentCatalogBoundary } = await import(
            './components/ContentCatalogBoundary'
          );
          const { GitRepositoriesRoutesPage } = await import(
            './components/GitRepositories'
          );
          function NativeGitRepositoriesPage() {
            const wizardRoute = useNativeTemplateRoute(nativeTemplateRouteRef);
            return (
              <ContentCatalogBoundary>
                <GitRepositoriesRoutesPage
                  templatePath={
                    wizardRoute &&
                    ((namespace, name) =>
                      wizardRoute({ namespace, templateName: name }))
                  }
                />
              </ContentCatalogBoundary>
            );
          }
          return <NativeGitRepositoriesPage />;
        },
      },
    }),
    SubPageBlueprint.make({
      name: 'images',
      attachTo: { id: 'page:automation-content/ee', input: 'pages' },
      params: {
        path: 'images',
        title: 'Images',
        loader: async () => {
          const { EEImagesPage } = await import(
            './components/ExecutionEnvironments/EEImagesPage'
          );
          return <EEImagesPage />;
        },
      },
    }),
    SubPageBlueprint.make({
      name: 'ee-definitions',
      attachTo: { id: 'page:automation-content/ee', input: 'pages' },
      params: {
        path: 'definitions',
        routeRef: eeDefinitionsRouteRef,
        title: 'Definitions',
        loader: async () => {
          const { ContentCatalogBoundary } = await import(
            './components/ContentCatalogBoundary'
          );
          const { EEDefinitionsTab } = await import(
            './components/ExecutionEnvironments/definitions/EEDefinitionsTab'
          );
          return (
            <ContentCatalogBoundary>
              <EEDefinitionsTab />
            </ContentCatalogBoundary>
          );
        },
      },
    }),
    PluginHeaderActionBlueprint.make({
      name: 'execution-environments',
      params: {
        loader: async () => {
          const { EEHeaderActions } = await import(
            './components/ExecutionEnvironments/EEHeaderActions'
          );
          return <EEHeaderActions />;
        },
      },
    }),
    ...createPortalScaffolderFieldBlueprints('ee-image-version', {
      manifest: automationContentManifest,
      capabilityId: eeCapabilityId,
      entryPointId: eeVersionFieldEntryId,
      attachment: 'scaffolder.fields',
      fieldName: 'EEImageVersionPicker',
      loader: async () => {
        const { EEImageVersionPicker } = await import(
          './components/ExecutionEnvironments/EEImageVersionPicker'
        );
        return {
          name: 'EEImageVersionPicker',
          component: EEImageVersionPicker,
        };
      },
    }),
    ...createPortalScaffolderFieldBlueprints('collections-picker', {
      manifest: automationContentManifest,
      capabilityId: collectionsPickerCapabilityId,
      entryPointId: collectionsPickerFieldEntryId,
      attachment: 'scaffolder.fields',
      fieldName: 'CollectionsPicker',
      loader: async () => {
        const { CollectionsPickerExtension } = await import(
          './components/Scaffolder/CollectionsPicker/CollectionsPickerExtension'
        );
        return {
          name: 'CollectionsPicker',
          component: CollectionsPickerExtension,
        };
      },
    }),
    eeHeaderLayout,
    eeOverviewLayout,
    EntityDetailTabBlueprint.make({
      name: 'image',
      params: {
        manifest: automationContentManifest,
        capabilityId: eeCapabilityId,
        entryPointId: eeDetailsEntryId,
        attachment: 'entity.detail.tabs',
        loader: async ({ entity }) => {
          const { EEImageDetails } = await import(
            './components/ExecutionEnvironments/EEImageDetails'
          );
          return <EEImageDetails entity={entity} />;
        },
      },
    }),
  ],
});

export default automationContentPlugin;
