import { aapReadinessPlugin } from './readiness';
import {
  coreServices,
  createBackendFeatureLoader,
} from '@backstage/backend-plugin-api';
import { ansibleServiceFactory } from './service';
import { rhaapOrganizationServiceFactory } from './organization';
import { requireHostOrganizationResolver } from './hostOrganizationResolver';
import { templatePermissionsServiceFactory } from './templatePermissions';
import { templateAccessPlugin } from './templateAccessPlugin';
import { templateAccessServiceFactory } from './templateAccessService';

export { ansibleServiceFactory } from './service';
export { rhaapOrganizationServiceFactory } from './organization';

/** Install AAP services and the optional Controller template access plugin. */
export default createBackendFeatureLoader({
  deps: { config: coreServices.rootConfig },
  loader: function* loadAapServices({ config }) {
    yield ansibleServiceFactory;
    yield aapReadinessPlugin;
    if (config.getOptionalBoolean('ansible.rhaap.enforceTemplateAccess')) {
      yield templateAccessServiceFactory;
      yield templateAccessPlugin;
      yield templatePermissionsServiceFactory;
    }
    if (
      config.getOptionalBoolean('ansible.rhaap.useHostOrganizationResolver')
    ) {
      yield requireHostOrganizationResolver;
    } else {
      yield rhaapOrganizationServiceFactory;
    }
  },
});
