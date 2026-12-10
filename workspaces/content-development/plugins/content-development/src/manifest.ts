import {
  CONTENT_TYPES,
  type PluginManifest,
} from '@ansible/portal-extension-api';
import { executionEnvironmentsBuildPermission } from './ee-build/permissions';

const contentTypes = [CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION];
const authoringContentTypes = [
  CONTENT_TYPES.COLLECTION,
  CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
  CONTENT_TYPES.EXECUTION_ENVIRONMENT_IMAGE,
  CONTENT_TYPES.PLAYBOOK_REPOSITORY,
];

export const eeAuthoringCapabilityId = 'content-development.scaffolder-fields';
export const eeAuthoringFieldEntries = (
  [
    ['BaseImagePicker', 'base-image-picker', 'Base image picker'],
    ['FileUploadPicker', 'file-upload-picker', 'File upload picker'],
    ['PackagesPicker', 'packages-picker', 'Packages picker'],
    ['MCPServersPicker', 'mcp-servers-picker', 'MCP servers picker'],
    ['ScmSelector', 'scm-selector', 'Source control selector'],
    [
      'AdditionalBuildStepsPicker',
      'additional-build-steps-picker',
      'Additional build steps picker',
    ],
    [
      'EEFileNamePicker',
      'ee-file-name-picker',
      'Execution environment file name picker',
    ],
    ['EETagsPicker', 'ee-tags-picker', 'Execution environment tags picker'],
  ] as const
).map(([fieldName, id, label]) => ({
  fieldName,
  id: `content-development.${id}`,
  label,
}));

export const contentDevelopmentManifest: PluginManifest = {
  id: 'content-development',
  version: '2.4.0-beta.1',
  apiVersion: '0.1.0',
  entitlements: [],
  capabilities: [
    {
      id: eeAuthoringCapabilityId,
      ownerPlugin: 'content-development',
      minimumHostApiVersion: '0.1.0',
      displayName: 'Scaffolder Fields',
      description: 'Custom form fields for authoring execution environments.',
      appliesToContentTypes: '*',
      entryPoints: eeAuthoringFieldEntries.map(({ id, label }) => ({
        id,
        label,
        kind: 'scaffolder-field',
        surface: 'experience-slot',
        appliesToContentTypes: authoringContentTypes,
        launches: { type: 'slot', targetSlot: 'scaffolder.fields' },
      })),
    },
    {
      id: 'content-development.ee-build',
      ownerPlugin: 'content-development',
      minimumHostApiVersion: '0.1.0',
      displayName: 'Build execution environment images',
      description:
        'Configure and start a build from a saved execution environment definition.',
      appliesToContentTypes: contentTypes,
      entryPoints: [
        {
          id: 'content-development.ee-build.entity',
          kind: 'entity-action',
          surface: 'entity-page',
          appliesToContentTypes: contentTypes,
          label: 'Build',
          requiredPermission: executionEnvironmentsBuildPermission,
          launches: {
            type: 'workflow',
            workflowId: 'content-development.ee-build',
          },
        },
        {
          id: 'content-development.ee-build.catalog',
          kind: 'catalog-item-action',
          surface: 'catalog-item',
          appliesToContentTypes: contentTypes,
          label: 'Build',
          requiredPermission: executionEnvironmentsBuildPermission,
          launches: {
            type: 'workflow',
            workflowId: 'content-development.ee-build',
          },
        },
      ],
    },
  ],
};
