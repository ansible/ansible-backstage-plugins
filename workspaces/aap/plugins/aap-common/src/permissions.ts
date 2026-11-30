import type { BasicPermission } from '@backstage/plugin-permission-common';
import {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
} from '@ansible/automation-content-common/permissions';

/** @deprecated Content permission compatibility; use the content owner. */
export {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
};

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

/** @deprecated Combined registration is split between the feature owners later in this stack. */
export const ansiblePermissions = [
  executionEnvironmentsBuildPermission,
  executionEnvironmentsViewPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
  templatesViewPermission,
  historyViewPermission,
];
