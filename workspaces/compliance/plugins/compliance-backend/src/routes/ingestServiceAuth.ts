import { timingSafeEqual } from 'crypto';
import type express from 'express';

/**
 * Controller jobs call ingest without a Backstage user session.
 * The bearer token must match `ansible.compliance.ingestServiceToken`.
 * The per-scan ingest token is checked separately after this succeeds.
 * Never log the configured value or the presented bearer token.
 */
export function requireIngestServiceToken(
  req: express.Request,
  res: express.Response,
  configured: string | undefined,
): boolean {
  const expected = configured ?? '';
  if (expected.length === 0) {
    res.status(401).json({ error: 'Ingest service token is not configured' });
    return false;
  }

  const header = req.headers.authorization;
  const presented =
    typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length)
      : '';
  const presentedBuf = Buffer.from(presented);
  const expectedBuf = Buffer.from(expected);
  const matches =
    presentedBuf.length === expectedBuf.length &&
    timingSafeEqual(presentedBuf, expectedBuf);
  if (!matches) {
    res.status(401).json({ error: 'Invalid or missing ingest service token' });
    return false;
  }
  return true;
}
