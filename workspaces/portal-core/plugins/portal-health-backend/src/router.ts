import { isPortalRootHealth } from './rootHealth';
import type { RootHealthService } from '@backstage/backend-plugin-api';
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
 * per-plugin status chips. The router inherits the host HTTP authentication policy.
 * Hosts using Backstage's default policy require a user or service principal.
 */
export function createRouter(health?: PortalHealth): express.Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json(health ? health.snapshot() : getAllHealthStatuses());
  });

  return router;
}

/** Minimal anonymous infrastructure probes; detailed status remains authenticated. */
export function createProbeRouter({
  rootHealth,
}: {
  rootHealth: RootHealthService;
}): express.Router {
  const router = Router();
  router.get('/live', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await rootHealth.getLiveness();
      res.status(result.status).json({
        status: result.status === 200 ? 'ok' : 'unavailable',
      });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  router.get('/ready', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isPortalRootHealth(rootHealth)) {
      res.status(503).json({ status: 'unavailable' });
      return;
    }
    try {
      const result = await rootHealth.getReadiness();
      res.status(result.status).json({
        status: result.status === 200 ? 'ok' : 'unavailable',
      });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  return router;
}
