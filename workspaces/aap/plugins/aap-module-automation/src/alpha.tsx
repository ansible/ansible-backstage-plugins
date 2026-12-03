import {
  appTreeApiRef,
  coreExtensionData,
  createFrontendModule,
  PluginHeaderActionBlueprint,
  useApi,
} from '@backstage/frontend-plugin-api';
import { useMatch, useResolvedPath } from 'react-router-dom';
import { ScaffolderSyncNow } from './components/ScaffolderSyncNow/ScaffolderSyncNow';
import { aapResourcePickerFields } from './scaffolder/aapResourcePickerFields';
import { aapUserTokenFormDecorator } from './scaffolder/aapUserTokenDecorator';

function TemplatesSyncNow() {
  const { tree } = useApi(appTreeApiRef).getTree();
  const templatesPath = tree.nodes
    .get('sub-page:scaffolder/templates')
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
    ...aapResourcePickerFields,
    aapUserTokenFormDecorator,
    PluginHeaderActionBlueprint.make({
      name: 'aap-sync-now',
      params: { loader: () => Promise.resolve(<TemplatesSyncNow />) },
    }),
  ],
});

export default aapModuleAutomation;
