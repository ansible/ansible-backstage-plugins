import {
  executionEnvironmentsViewPermission,
  executionEnvironmentsBuildPermission,
  gitRepositoriesViewPermission,
  collectionsViewPermission,
} from './permissions';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from './constants';

it('preserves the existing content permission IDs and metadata in their owner', () => {
  expect([
    executionEnvironmentsViewPermission,
    executionEnvironmentsBuildPermission,
    gitRepositoriesViewPermission,
    collectionsViewPermission,
  ]).toEqual([
    {
      type: 'basic',
      name: 'ansible.execution-environments.view',
      attributes: {},
    },
    {
      type: 'basic',
      name: 'ansible.execution-environments.build',
      attributes: { action: 'update' },
    },
    { type: 'basic', name: 'ansible.git-repositories.view', attributes: {} },
    { type: 'basic', name: 'ansible.collections.view', attributes: {} },
  ]);
  expect(SCM_INTEGRATION_AUTH_FAILED_CODE).toBe('INTEGRATION_AUTH_FAILED');
});
