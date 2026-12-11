import express from 'express';
import { requireIngestServiceToken } from './ingestServiceAuth';

function check(
  authorization: string | undefined,
  configured: string | undefined,
): { status: number; body: unknown; ok: boolean } {
  const req = {
    headers: authorization === undefined ? {} : { authorization },
  } as express.Request;
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
  const ok = requireIngestServiceToken(
    req,
    res as unknown as express.Response,
    configured,
  );
  return { status: res.statusCode, body: res.body, ok };
}

describe('requireIngestServiceToken', () => {
  it('accepts a bearer token that matches the configured value', () => {
    const result = check('Bearer ingest-secret', 'ingest-secret');
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
  });

  it('rejects a missing bearer token', () => {
    const result = check(undefined, 'ingest-secret');
    expect(result.ok).toBe(false);
    expect(result.status).toBe(401);
    expect(result.body).toEqual({
      error: 'Invalid or missing ingest service token',
    });
  });

  it('rejects a wrong bearer token', () => {
    const result = check('Bearer other-secret', 'ingest-secret');
    expect(result.ok).toBe(false);
    expect(result.status).toBe(401);
  });

  it('rejects when the configured token is missing or empty', () => {
    for (const configured of [undefined, '']) {
      const result = check('Bearer ingest-secret', configured);
      expect(result.ok).toBe(false);
      expect(result.status).toBe(401);
      expect(result.body).toEqual({
        error: 'Ingest service token is not configured',
      });
    }
  });
});
