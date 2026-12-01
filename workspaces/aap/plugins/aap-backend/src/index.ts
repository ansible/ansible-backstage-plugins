import {
  coreServices,
  createBackendFeatureLoader,
} from '@backstage/backend-plugin-api';
import { ansibleServiceFactory } from './service';
import { rhaapOrganizationServiceFactory } from './organization';

export { ansibleServiceFactory } from './service';
export { rhaapOrganizationServiceFactory } from './organization';

/** Install AAP client and trusted organization membership services together. */
export default createBackendFeatureLoader({
  deps: { config: coreServices.rootConfig },
  loader: function* loadAapServices({ config }) {
    yield ansibleServiceFactory;
    if (
      !config.getOptionalBoolean('ansible.rhaap.useHostOrganizationResolver')
    ) {
      yield rhaapOrganizationServiceFactory;
    }
  },
});
