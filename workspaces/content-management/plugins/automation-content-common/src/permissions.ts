import type { BasicPermission } from '@backstage/plugin-permission-common';

/** Content Management-owned permission to view execution environments. */
export const executionEnvironmentsViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.execution-environments.view',
  attributes: {},
};

/** Content Management-owned permission to start an execution-environment build. */
export const executionEnvironmentsBuildPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.execution-environments.build',
  attributes: { action: 'update' },
};

/** Content Management-owned permission to view synchronized Git repositories. */
export const gitRepositoriesViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.git-repositories.view',
  attributes: {},
};

/** Content Management-owned permission to view synchronized collections. */
export const collectionsViewPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.collections.view',
  attributes: {},
};

/** Allows manual reconciliation of automation content from configured sources. */
export const contentSyncPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.content.sync',
  attributes: { action: 'update' },
};

/** Permissions whose policy definitions and registration belong to this plugin. */
export const automationContentPermissions: BasicPermission[] = [
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
  contentSyncPermission,
];
