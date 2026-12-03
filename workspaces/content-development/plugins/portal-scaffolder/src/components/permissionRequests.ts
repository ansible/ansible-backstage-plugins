import type { BasicPermission } from '@backstage/plugin-permission-common';

/**
 * Generic permission request values used by this UI. The owning feature
 * registers the corresponding policies; this plugin does not define policy.
 */
export const executionEnvironmentsViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.execution-environments.view',
  attributes: {},
};

export const templatesViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.templates.view',
  attributes: {},
};
