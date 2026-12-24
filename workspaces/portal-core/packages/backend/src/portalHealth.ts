import { createPortalReadinessServiceFactory } from '@ansible/portal-plugin-node';
import { portalRootHealthServiceFactory } from '@ansible/portal-health-backend';

/** Portal host policy; feature-specific defaults do not belong in the SDK. */
export const portalReadinessServiceFactory =
  createPortalReadinessServiceFactory({
    defaultRequiredChecks: ['aap'],
  });

export { portalRootHealthServiceFactory };
