import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { AAPClient, RhaapOrganizationResolver } from '@ansible/aap-node';
import { portalActiveOrganizationServiceRef } from '@ansible/portal-plugin-node';

export const rhaapOrganizationServiceFactory = createServiceFactory({
  service: portalActiveOrganizationServiceRef,
  deps: { config: coreServices.rootConfig, logger: coreServices.rootLogger },
  factory: ({ config, logger }) =>
    new RhaapOrganizationResolver(
      config,
      new AAPClient({ rootConfig: config, logger }),
    ),
});
