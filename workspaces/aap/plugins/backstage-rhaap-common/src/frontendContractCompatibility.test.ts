import * as legacyExtensions from './gitRepositoriesExtensions';
import * as contentExtensions from '@ansible/plugin-automation-content/gitRepositoriesExtensions';
import * as legacyCatalog from './gitRepositoriesCatalog';
import * as contentCatalog from '@ansible/plugin-automation-content/gitRepositoriesCatalog';
import { SCM_INTEGRATION_AUTH_FAILED_CODE as legacyScmCode } from './constants';
import { gitRepositoriesViewPermission as legacyPermission } from './permissions';
import { gitRepositoriesViewPermission } from '@ansible/automation-content-common/permissions';

import { SCM_INTEGRATION_AUTH_FAILED_CODE } from '@ansible/automation-content-common/constants';

it('forwards frontend API objects without creating another reference or default', () => {
  expect(legacyExtensions.gitRepositoriesExtensionsApiRef).toBe(
    contentExtensions.gitRepositoriesExtensionsApiRef,
  );
  expect(legacyExtensions.DefaultGitRepositoriesExtensionsApi).toBe(
    contentExtensions.DefaultGitRepositoriesExtensionsApi,
  );
  expect(legacyExtensions.defaultGitRepositoriesExtensionsApiFactory).toBe(
    contentExtensions.defaultGitRepositoriesExtensionsApiFactory,
  );
  expect(legacyCatalog.gitRepositoriesCatalogApiRef).toBe(
    contentCatalog.gitRepositoriesCatalogApiRef,
  );
  expect(legacyCatalog.DefaultGitRepositoriesCatalogApi).toBe(
    contentCatalog.DefaultGitRepositoriesCatalogApi,
  );
  expect(legacyCatalog.defaultGitRepositoriesCatalogApiFactory).toBe(
    contentCatalog.defaultGitRepositoriesCatalogApiFactory,
  );
});

it('preserves the shared permission identity, shape and SCM error code', () => {
  expect(legacyPermission).toBe(gitRepositoriesViewPermission);
  expect(legacyPermission).toEqual({
    type: 'basic',
    name: 'ansible.git-repositories.view',
    attributes: {},
  });
  expect(legacyScmCode).toBe(SCM_INTEGRATION_AUTH_FAILED_CODE);
  expect(SCM_INTEGRATION_AUTH_FAILED_CODE).toBe('INTEGRATION_AUTH_FAILED');
});
