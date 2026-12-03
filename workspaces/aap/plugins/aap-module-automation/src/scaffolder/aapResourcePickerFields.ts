import {
  CONTENT_TYPES,
  type PluginManifest,
} from '@ansible/portal-extension-api';
import { createPortalScaffolderFieldBlueprints } from '@ansible/portal-extension-api/alpha';

// The AAP automation module attaches its extensions to the Scaffolder plugin.
const capabilityId = 'scaffolder.aap-fields';
const entryPointId = 'scaffolder.aap-resource-picker';
const manifest: PluginManifest = {
  id: 'scaffolder',
  version: '0.1.0',
  apiVersion: '0.1.0',
  entitlements: [],
  capabilities: [
    {
      id: capabilityId,
      ownerPlugin: 'scaffolder',
      displayName: 'AAP Scaffolder fields',
      description: 'Select resources from Ansible Automation Platform.',
      appliesToContentTypes: '*',
      minimumHostApiVersion: '0.1.0',
      entryPoints: [
        {
          id: entryPointId,
          label: 'AAP resource picker',
          kind: 'scaffolder-field',
          surface: 'experience-slot',
          appliesToContentTypes: [
            CONTENT_TYPES.COLLECTION,
            CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
            CONTENT_TYPES.EXECUTION_ENVIRONMENT_IMAGE,
            CONTENT_TYPES.PLAYBOOK_REPOSITORY,
          ],
          launches: { type: 'slot', targetSlot: 'scaffolder.fields' },
        },
      ],
    },
  ],
};

export const aapResourcePickerFields = createPortalScaffolderFieldBlueprints(
  'aap-resource-picker',
  {
    manifest,
    capabilityId,
    entryPointId,
    attachment: 'scaffolder.fields',
    fieldName: 'AAPResourcePicker',
    loader: async () => {
      const { AAPResourcePicker } = await import('./AAPResourcePicker');
      return { name: 'AAPResourcePicker', component: AAPResourcePicker };
    },
  },
);
