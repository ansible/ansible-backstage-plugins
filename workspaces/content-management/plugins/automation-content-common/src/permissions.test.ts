import {
  collectionsViewPermission,
  contentSyncPermission,
  executionEnvironmentsBuildPermission,
  executionEnvironmentsViewPermission,
  gitRepositoriesViewPermission,
  automationContentPermissions,
} from './permissions';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from './constants';

describe('Content Management permissions', () => {
  it('defines the permissions owned by Content Management with their existing IDs and shapes', () => {
    expect(executionEnvironmentsViewPermission).toEqual({
      type: 'basic',
      name: 'ansible.execution-environments.view',
      attributes: {},
    });
    expect(executionEnvironmentsBuildPermission).toEqual({
      type: 'basic',
      name: 'ansible.execution-environments.build',
      attributes: { action: 'update' },
    });
    expect(gitRepositoriesViewPermission).toEqual({
      type: 'basic',
      name: 'ansible.git-repositories.view',
      attributes: {},
    });
    expect(collectionsViewPermission).toEqual({
      type: 'basic',
      name: 'ansible.collections.view',
      attributes: {},
    });
  });

  it('registers the Content Management-owned permissions and its sync permission', () => {
    expect(automationContentPermissions).toEqual([
      executionEnvironmentsViewPermission,
      executionEnvironmentsBuildPermission,
      gitRepositoriesViewPermission,
      collectionsViewPermission,
      contentSyncPermission,
    ]);
  });

  it('preserves the shared SCM integration authorization error code', () => {
    expect(SCM_INTEGRATION_AUTH_FAILED_CODE).toBe('INTEGRATION_AUTH_FAILED');
  });
});
