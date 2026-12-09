import BuildIcon from '@material-ui/icons/Build';
import {
  ApiBlueprint,
  AppRootElementBlueprint,
  PageBlueprint,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import {
  EntityActionBlueprint,
  CatalogItemActionBlueprint,
  EntityWorkflowBlueprint,
  createPortalScaffolderFieldBlueprints,
} from '@ansible/portal-extension-api/alpha';
import {
  contentDevelopmentManifest as manifest,
  eeAuthoringCapabilityId,
  eeAuthoringFieldEntries,
} from './manifest';
import { eeBuildRouteRef } from './routes';
import { EEBuildApis } from './ee-build/api';
import { isEntityBuildable } from './ee-build/helpers';
import { compatWrapper } from '@backstage/core-compat-api';
import { BuildFeedback, NotificationProvider } from './notifications';

const common = {
  manifest,
  capabilityId: 'content-development.ee-build',
  isApplicable: ({
    entity,
  }: import('@ansible/portal-extension-api/alpha').EntityContributionContext) =>
    isEntityBuildable(entity),
};
export default createFrontendPlugin({
  pluginId: 'content-development',
  routes: { eeBuild: eeBuildRouteRef },
  extensions: [
    ...eeAuthoringFieldEntries.flatMap(({ fieldName, id }) =>
      createPortalScaffolderFieldBlueprints(fieldName, {
        manifest,
        capabilityId: eeAuthoringCapabilityId,
        entryPointId: id,
        attachment: 'scaffolder.fields',
        fieldName,
        loader: async () => {
          const { getEEAuthoringField } = await import(
            '@ansible/portal-scaffolder-react'
          );
          return getEEAuthoringField(fieldName);
        },
        ...(fieldName === 'ScmSelector' && {
          nativeLoader: async () => {
            const { loadNativeScmSelector } = await import(
              './eePublishingAuth'
            );
            return loadNativeScmSelector();
          },
        }),
      }),
    ),
    AppRootElementBlueprint.make({
      name: 'build-feedback',
      params: { element: <BuildFeedback /> },
    }),
    ApiBlueprint.make({
      name: 'ee-build',
      params: define => define(EEBuildApis),
    }),
    PageBlueprint.make({
      name: 'ee-build',
      params: {
        path: '/develop/ee/build/:entityRef',
        routeRef: eeBuildRouteRef,
        loader: async () => {
          const { EEBuildEntryPage } = await import(
            './ee-build/EEBuildEntryPage'
          );
          return compatWrapper(
            <NotificationProvider>
              <EEBuildEntryPage />
            </NotificationProvider>,
          );
        },
      },
    }),
    EntityWorkflowBlueprint.make({
      name: 'ee-build',
      params: {
        workflowId: 'content-development.ee-build',
        routeRef: eeBuildRouteRef,
      },
    }),
    EntityActionBlueprint.make({
      name: 'ee-build',
      params: {
        ...common,
        entryPointId: 'content-development.ee-build.entity',
        attachment: 'entity.actions',
        icon: BuildIcon,
      },
    }),
    CatalogItemActionBlueprint.make({
      name: 'ee-build',
      params: {
        ...common,
        entryPointId: 'content-development.ee-build.catalog',
        attachment: 'catalog.item.actions',
      },
    }),
  ],
});
