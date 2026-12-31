import { SyncSectionBlueprint } from '@ansible/portal-extension-api/unified-sync';
import {
  createFrontendModule,
  PluginWrapperBlueprint,
} from '@backstage/frontend-plugin-api';
import { TemplatesSyncSection } from './components/ScaffolderSyncNow/ScaffolderSyncNow';
import { TemplatesListRefresh } from './components/ScaffolderSyncNow/TemplatesListRefresh';
import { aapResourcePickerFields } from './scaffolder/aapResourcePickerFields';
import { aapUserTokenFormDecorator } from './scaffolder/aapUserTokenDecorator';
import { legacyControllerHandoff } from './scaffolder/legacyControllerHandoff';

const aapModuleAutomation = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [
    SyncSectionBlueprint.make({
      name: 'software-templates',
      params: { component: TemplatesSyncSection },
    }),
    legacyControllerHandoff,
    ...aapResourcePickerFields,
    aapUserTokenFormDecorator,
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
