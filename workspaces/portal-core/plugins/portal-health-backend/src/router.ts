import { isPortalRootHealth } from './rootHealth';
import type {
  HttpAuthService,
  RootHealthService,
} from '@backstage/backend-plugin-api';
import express from 'express';
import Router from 'express-promise-router';
import {
  getAllHealthStatuses,
  type PortalHealth,
} from '@ansible/portal-plugin-node';

/**
 * Creates the Express router for the portal-health backend plugin.
 *
 * Routes:
 * - `GET /status` — returns the aggregated health of all registered portal
 *   plugins as a JSON object keyed by plugin ID.
 *
 * @example Response shape
 * ```json
 * {
 *   "apme": { "state": "READY", "message": "Scan workers healthy." },
 *   "content-quality": { "state": "UNKNOWN", "message": "Health not yet reported." }
 * }
 * ```
 *
 * The frontend `PortalHealthStatus` component polls this endpoint and renders
 * per-plugin status chips. The endpoint inherits the host HTTP router authentication
 * policy and requires authentication on hosts using the default Backstage policy.
 */
export function createRouter(health?: PortalHealth): express.Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json(health ? health.snapshot() : getAllHealthStatuses());
  });

  return router;
}

/** Authenticated root probes; never opt these routes out of authentication. */
export function createProbeRouter({
  httpAuth,
  rootHealth,
}: {
  httpAuth: HttpAuthService;
  rootHealth: RootHealthService;
}): express.Router {
  const router = Router();
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await httpAuth.credentials(
        req as unknown as Parameters<HttpAuthService['credentials']>[0],
        { allow: ['user', 'service'] },
      );
    } catch {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  });
  router.get('/live', async (_req, res) => {
    const result = await rootHealth.getLiveness();
    res.status(result.status).json(result.payload);
  });
  router.get('/ready', async (_req, res) => {
    if (!isPortalRootHealth(rootHealth)) {
      res.status(503).json({ status: 'unavailable' });
      return;
    }
    const result = await rootHealth.getReadiness();
    res.status(result.status).json(result.payload);
  });
  return router;
}
