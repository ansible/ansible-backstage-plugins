import { createPermission } from '@backstage/plugin-permission-common';

export const executionEnvironmentsBuildPermission = createPermission({
  name: 'ansible.execution-environments.build',
  attributes: { action: 'update' },
});
