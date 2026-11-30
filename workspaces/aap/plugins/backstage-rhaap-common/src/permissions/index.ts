import type { BasicPermission } from '@backstage/plugin-permission-common';
import {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
} from '@ansible/automation-content-common/permissions';
import {
  templatesViewPermission,
  historyViewPermission,
} from '@ansible/aap-common';

/** @deprecated Owner permissions are composed here only for legacy callers. */
export {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
  templatesViewPermission,
  historyViewPermission,
};

export const ansiblePermissions: BasicPermission[] = [
  executionEnvironmentsBuildPermission,
  executionEnvironmentsViewPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
  templatesViewPermission,
  historyViewPermission,
];
