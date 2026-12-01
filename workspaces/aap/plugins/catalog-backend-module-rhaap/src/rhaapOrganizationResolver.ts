import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { AAPClient, RhaapOrganizationResolver } from '@ansible/aap-node';
import { portalActiveOrganizationServiceRef } from '@ansible/portal-plugin-node';

/** @deprecated Import the resolver from @ansible/aap-node. */
export { RhaapOrganizationResolver } from '@ansible/aap-node';

// Retained for hosts that explicitly installed this compatibility factory.
// Package loaders now register the resolver through @ansible/aap-backend only.
export const rhaapOrganizationServiceFactory = createServiceFactory({
  service: portalActiveOrganizationServiceRef,
  deps: { config: coreServices.rootConfig, logger: coreServices.rootLogger },
  factory: ({ config, logger }) =>
    new RhaapOrganizationResolver(
      config,
      new AAPClient({ rootConfig: config, logger }),
    ),
});
