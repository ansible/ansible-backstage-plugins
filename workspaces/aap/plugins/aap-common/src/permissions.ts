import type { BasicPermission } from '@backstage/plugin-permission-common';

/** Permission to view Ansible templates. */
export const templatesViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.templates.view',
  attributes: {},
};

/** Permission to view execution history. */
export const historyViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.history.view',
  attributes: {},
};

export const ansiblePermissions = [
  templatesViewPermission,
  historyViewPermission,
];
