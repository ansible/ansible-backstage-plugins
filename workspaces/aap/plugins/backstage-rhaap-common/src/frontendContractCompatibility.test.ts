import * as legacyExtensions from './gitRepositoriesExtensions';
import * as contentExtensions from '@ansible/plugin-automation-content/gitRepositoriesExtensions';
import * as legacyCatalog from './gitRepositoriesCatalog';
import * as contentCatalog from '@ansible/plugin-automation-content/gitRepositoriesCatalog';
import * as legacyPermissions from './permissions';
import {
  templatesViewPermission,
  historyViewPermission,
} from '@ansible/aap-common';
import { SCM_INTEGRATION_AUTH_FAILED_CODE as legacyScmCode } from './constants';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from '@ansible/portal-extension-common';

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

it('keeps permission compatibility exports owned by AAP and SCM errors in the SDK', () => {
  expect(legacyPermissions.templatesViewPermission).toBe(
    templatesViewPermission,
  );
  expect(legacyPermissions.historyViewPermission).toBe(historyViewPermission);
  expect(legacyPermissions).not.toHaveProperty('gitRepositoriesViewPermission');
  expect(legacyScmCode).toBe(SCM_INTEGRATION_AUTH_FAILED_CODE);
  expect(SCM_INTEGRATION_AUTH_FAILED_CODE).toBe('INTEGRATION_AUTH_FAILED');
});
