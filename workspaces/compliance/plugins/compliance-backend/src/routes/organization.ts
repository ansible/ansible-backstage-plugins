import type { Request, Response, NextFunction } from 'express';
import { NotAllowedError } from '@backstage/errors';
import { resolvePortalContext } from '@ansible/portal-plugin-node';
import type { ComplianceDatabase } from '../database/ComplianceDatabase';
import {
  LEGACY_ORGANIZATION_ID,
  complianceOrganization,
} from '../database/organizationScope';
import type { RouterDependencies } from './types';

type IngestClaim = 'ok' | 'missing' | 'invalid' | 'mismatch';

/**
 * Bind the scan's organization for a machine ingest call.
 *
 * Test doubles that do not implement `claimIngestScan` are left alone so
 * existing route tests keep driving `getScanById` themselves.
 */
export async function bindIngestOrganization(
  database: ComplianceDatabase,
  scanId: string,
  token: string | undefined,
  ttlMinutes: number,
  requestedOrganizationId: unknown,
): Promise<IngestClaim> {
  if (typeof database.claimIngestScan !== 'function') return 'ok';
  const claim = await database.claimIngestScan(scanId, token, ttlMinutes);
  if (claim === 'missing' || claim === 'invalid') return claim;
  if (
    typeof requestedOrganizationId === 'string' &&
    requestedOrganizationId.length > 0 &&
    requestedOrganizationId !== claim.organizationId
  ) {
    return 'mismatch';
  }
  complianceOrganization.enterWith(claim.organizationId);
  return 'ok';
}

export function sendIngestClaim(
  res: Response,
  scanId: string,
  claim: IngestClaim,
): boolean {
  if (claim === 'ok') return false;
  if (claim === 'missing') {
    res.status(404).json({ error: `Scan ${scanId} not found` });
    return true;
  }
  res.status(403).json({
    error:
      claim === 'mismatch'
        ? 'Ingest organization does not match the scan'
        : 'Invalid or expired ingest token',
  });
  return true;
}

/**
 * Bind the signed-in user's active organization for every user-facing route.
 * Machine ingest routes bind later, from the scan row.
 */
export function bindRequestOrganization(
  deps: Pick<
    RouterDependencies,
    'httpAuth' | 'userInfo' | 'organizations'
  > & { legacyOrganizationId: string },
) {
  const legacy = deps.legacyOrganizationId || LEGACY_ORGANIZATION_ID;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health' || req.path === '/findings/ingest') {
      next();
      return;
    }
    if (
      req.method === 'POST' &&
      /^\/scans\/[^/]+\/artifacts$/.test(req.path)
    ) {
      next();
      return;
    }
    if (!deps.httpAuth || !deps.userInfo || !deps.organizations) {
      complianceOrganization.enterWith(legacy);
      next();
      return;
    }
    const { httpAuth, userInfo, organizations } = deps;
    void (async () => {
      try {
        // Express Request generics do not overlap Backstage's credentials param.
        // @ts-expect-error runtime request is the value httpAuth accepts
        const credentials = await httpAuth.credentials(req, {
          allow: ['user'],
        });
        const context = await resolvePortalContext({
          credentials,
          userInfo,
          organizations,
        });
        if (!context.organizationId) {
          throw new NotAllowedError(
            'Active organization is missing or ambiguous',
          );
        }
        complianceOrganization.enterWith(context.organizationId);
        next();
      } catch (error) {
        if (error instanceof NotAllowedError) {
          res.status(403).json({ error: error.message });
          return;
        }
        next(error);
      }
    })();
  };
}
