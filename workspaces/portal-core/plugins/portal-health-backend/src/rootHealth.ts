import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { portalReadinessServiceRef } from '@ansible/portal-plugin-node';

/** Explicit host integration: share lifecycle and dependency decisions with root probes. */
export const portalRootHealthServiceFactory = createServiceFactory({
  service: coreServices.rootHealth,
  deps: { readiness: portalReadinessServiceRef },
  factory({ readiness }) {
    return {
      getLiveness() {
        return Promise.resolve({ status: 200, payload: { status: 'ok' } });
      },
      async getReadiness() {
        try {
          const result = await readiness.snapshot();
          return {
            status: result.ready ? 200 : 503,
            payload: { status: result.ready ? 'ok' : 'unavailable' },
          };
        } catch {
          return { status: 503, payload: { status: 'unavailable' } };
        }
      },
    };
  },
});
