import {
  createBackendPlugin,
  coreServices,
} from '@backstage/backend-plugin-api';
import { createRouter } from './router';
import { portalHealthServiceRef } from '@ansible/portal-plugin-node';

/**
 * The portal-health backend plugin.
 * The exported root-health adapter backs Backstage infrastructure probes.
 *
 * Exposes `GET /api/portal-health/status` — a JSON snapshot of every portal
 * plugin's current health state, read from the injected portalHealthServiceRef
 * via health.snapshot(). Contributors must pass the same root service to
 * createPortalPlugin() when calling pushHealthStatus().
 *
 * Register this plugin in your backend:
 * ```ts
 * backend.add(import('@ansible/portal-health-backend'));
 * ```
 *
 * The frontend `PortalHealthStatus` component (from `portal-extension-host`)
 * calls this endpoint to render the health dashboard.
 */
export const portalHealthPlugin = createBackendPlugin({
  pluginId: 'portal-health',
  /** Declare the HTTP router and shared health registry needed for health aggregation. */
  register(env) {
    env.registerInit({
      deps: {
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        health: portalHealthServiceRef,
      },
      /** Mount the health aggregation router using the shared backend health registry. */
      init({ httpRouter, logger, health }) {
        return Promise.resolve().then(() => {
          logger.info('portal-health: starting health aggregation endpoint');
          // express-promise-router vs passport/node_modules/@types/express-serve-static-core
          // variance causes a spurious type mismatch; the runtime value is valid.
          // @ts-expect-error See above
          httpRouter.use(createRouter(health));
        });
      },
    });
  },
});
