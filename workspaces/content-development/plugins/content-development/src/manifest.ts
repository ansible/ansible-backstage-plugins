import {
  CONTENT_TYPES,
  type PluginManifest,
} from '@ansible/portal-extension-api';
import { executionEnvironmentsBuildPermission } from './ee-build/permissions';

const contentTypes = [CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION];
export const contentDevelopmentManifest: PluginManifest = {
  id: 'content-development',
  version: '0.1.0',
  apiVersion: '0.1.0',
  entitlements: [],
  capabilities: [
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
