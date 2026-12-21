import {
  coreServices,
  createServiceFactory,
  type RootHealthService,
} from '@backstage/backend-plugin-api';
import { portalReadinessServiceRef } from '@ansible/portal-plugin-node';

const portalRootHealthMarker = Symbol.for(
  '@ansible/portal-health-backend.root-health',
);

/** Avoid silently inheriting the default green response on an unconfigured host. */
export function isPortalRootHealth(service: RootHealthService): boolean {
  return (
    (service as RootHealthService & { [portalRootHealthMarker]?: boolean })[
      portalRootHealthMarker
    ] === true
  );
}

/** Explicit host integration: share lifecycle and dependency decisions with root probes. */
export const portalRootHealthServiceFactory = createServiceFactory({
  service: coreServices.rootHealth,
  deps: { readiness: portalReadinessServiceRef },
  factory({ readiness }) {
    return {
      [portalRootHealthMarker]: true,
      getLiveness() {
        return Promise.resolve({ status: 200, payload: { status: 'ok' } });
      },
      async getReadiness() {
        const result = await readiness.snapshot();
        return {
          status: result.ready ? 200 : 503,
          payload: { status: result.ready ? 'ok' : 'unavailable' },
        };
      },
    };
  },
});
