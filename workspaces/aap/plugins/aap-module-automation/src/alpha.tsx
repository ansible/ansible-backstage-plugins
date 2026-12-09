import {
  appTreeApiRef,
  coreExtensionData,
  createFrontendModule,
  PluginHeaderActionBlueprint,
  PluginWrapperBlueprint,
  useApi,
} from '@backstage/frontend-plugin-api';
import { useMatch, useResolvedPath } from 'react-router-dom';
import { ScaffolderSyncNow } from './components/ScaffolderSyncNow/ScaffolderSyncNow';
import {
  TEMPLATES_SUBPAGE_ID,
  TemplatesListRefresh,
} from './components/ScaffolderSyncNow/TemplatesListRefresh';
import { aapResourcePickerFields } from './scaffolder/aapResourcePickerFields';
import { aapUserTokenFormDecorator } from './scaffolder/aapUserTokenDecorator';
import { legacyControllerHandoff } from './scaffolder/legacyControllerHandoff';

function TemplatesSyncNow() {
  const { tree } = useApi(appTreeApiRef).getTree();
  const templatesPath = tree.nodes
    .get(TEMPLATES_SUBPAGE_ID)
    ?.instance?.getData(coreExtensionData.routePath);
  const { pathname } = useResolvedPath(
    templatesPath?.replace(/^\/+/, '') || '.',
  );
  const templatesMatch = useMatch(pathname);

  if (templatesPath === undefined || !templatesMatch) {
    return null;
  }

  return <ScaffolderSyncNow />;
}

const aapModuleAutomation = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [
    legacyControllerHandoff,
    ...aapResourcePickerFields,
    aapUserTokenFormDecorator,
    PluginHeaderActionBlueprint.make({
      name: 'aap-sync-now',
      params: { loader: () => Promise.resolve(<TemplatesSyncNow />) },
    }),
    PluginWrapperBlueprint.make({
      name: 'aap-templates-list-refresh',
      params: defineParams =>
        defineParams({
          loader: () => Promise.resolve({ component: TemplatesListRefresh }),
        }),
    }),
  ],
});

export default aapModuleAutomation;
