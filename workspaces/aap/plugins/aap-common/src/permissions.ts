import type { BasicPermission } from '@backstage/plugin-permission-common';

/** AAP-owned permission to view Controller-generated templates. */
export const templatesViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.templates.view',
  attributes: {},
};

/** @deprecated Native Scaffolder history uses Scaffolder permissions. No longer registered. */
export const historyViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.history.view',
  attributes: {},
};

export const ansiblePermissions = [templatesViewPermission];
