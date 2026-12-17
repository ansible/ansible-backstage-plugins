import type { Request, Response, NextFunction } from 'express';
import { NotAllowedError } from '@backstage/errors';
import { resolvePortalContext } from '@ansible/portal-plugin-node';
import type { ComplianceDatabase } from '../database/ComplianceDatabase';
import { complianceOrganization } from '../database/organizationScope';
import {
  bindIngestOrganization,
  bindRequestOrganization,
  sendIngestClaim,
} from './organization';

jest.mock('@ansible/portal-plugin-node', () => ({
  resolvePortalContext: jest.fn(),
}));

const resolvePortalContextMock = resolvePortalContext as jest.MockedFunction<
  typeof resolvePortalContext
>;

function databaseWithoutClaim(): ComplianceDatabase {
  return {} as ComplianceDatabase;
}

function databaseWithClaim(claim: unknown): ComplianceDatabase {
  return {
    claimIngestScan: jest.fn().mockResolvedValue(claim),
  } as unknown as ComplianceDatabase;
}

function response() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  };
  res.status.mockReturnValue(res);
  return res;
}

function request(path: string, method = 'GET'): Request {
  return { path, method } as Request;
}

async function flush(): Promise<void> {
  await new Promise(resolve => setImmediate(resolve));
}

describe('ingest organization binding', () => {
  afterEach(() => {
    complianceOrganization.enterWith(undefined as unknown as string);
  });

  it('skips databases that cannot claim an ingest scan', async () => {
    complianceOrganization.enterWith('untouched');
    await expect(
      bindIngestOrganization(
        databaseWithoutClaim(),
        'scan-1',
        'token',
        60,
        'org-a',
      ),
    ).resolves.toBe('ok');
    expect(complianceOrganization.getStore()).toBe('untouched');
  });

  it('returns missing and invalid claims without binding an organization', async () => {
    complianceOrganization.enterWith('untouched');
    await expect(
      bindIngestOrganization(
        databaseWithClaim('missing'),
        'scan-1',
        'token',
        60,
        'org-a',
      ),
    ).resolves.toBe('missing');
    await expect(
      bindIngestOrganization(
        databaseWithClaim('invalid'),
        'scan-1',
        'token',
        60,
        'org-a',
      ),
    ).resolves.toBe('invalid');
    expect(complianceOrganization.getStore()).toBe('untouched');
  });

  it('rejects a different requested organization and binds a matching one', async () => {
    const enterWith = jest.spyOn(complianceOrganization, 'enterWith');
    await expect(
      bindIngestOrganization(
        databaseWithClaim({ organizationId: 'org-a' }),
        'scan-1',
        'token',
        60,
        'org-b',
      ),
    ).resolves.toBe('mismatch');
    expect(enterWith).not.toHaveBeenCalled();

    await expect(
      bindIngestOrganization(
        databaseWithClaim({ organizationId: 'org-a' }),
        'scan-1',
        'token',
        60,
        '',
      ),
    ).resolves.toBe('ok');
    expect(enterWith).toHaveBeenCalledWith('org-a');
    enterWith.mockRestore();
  });
});

describe('sendIngestClaim', () => {
  it('writes the claim status and leaves a successful claim to the caller', () => {
    const res = response();
    expect(sendIngestClaim(res as unknown as Response, 'scan-1', 'ok')).toBe(
      false,
    );
    expect(res.status).not.toHaveBeenCalled();

    expect(
      sendIngestClaim(res as unknown as Response, 'scan-1', 'missing'),
    ).toBe(true);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Scan scan-1 not found' });

    expect(
      sendIngestClaim(res as unknown as Response, 'scan-1', 'invalid'),
    ).toBe(true);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Invalid or expired ingest token',
    });

    expect(
      sendIngestClaim(res as unknown as Response, 'scan-1', 'mismatch'),
    ).toBe(true);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Ingest organization does not match the scan',
    });
  });
});

describe('bindRequestOrganization', () => {
  const userInfo = {} as never;
  const organizations = {} as never;

  afterEach(() => {
    complianceOrganization.enterWith(undefined as unknown as string);
    resolvePortalContextMock.mockReset();
  });

  it('skips health, findings ingest, and artifact registration', () => {
    complianceOrganization.enterWith('untouched');
    const next = jest.fn();
    const middleware = bindRequestOrganization({
      httpAuth: { credentials: jest.fn() } as never,
      userInfo,
      organizations,
      legacyOrganizationId: 'org-real',
    });

    middleware(request('/health'), response() as unknown as Response, next);
    middleware(
      request('/findings/ingest', 'POST'),
      response() as unknown as Response,
      next,
    );
    middleware(
      request('/scans/scan-1/artifacts', 'POST'),
      response() as unknown as Response,
      next,
    );

    expect(next).toHaveBeenCalledTimes(3);
    expect(complianceOrganization.getStore()).toBe('untouched');
  });

  it('uses the legacy organization when auth dependencies are missing', () => {
    const next = jest.fn();
    bindRequestOrganization({
      legacyOrganizationId: '',
    })(request('/scans'), response() as unknown as Response, next);

    expect(complianceOrganization.getStore()).toBe('default');
    expect(next).toHaveBeenCalledWith();
  });

  it('binds the active organization for a signed-in user', async () => {
    resolvePortalContextMock.mockResolvedValue({
      organizationId: 'org-a',
    } as Awaited<ReturnType<typeof resolvePortalContext>>);
    const credentials = jest.fn().mockResolvedValue({ principal: 'user' });
    let boundOrganization: string | undefined;
    const next = jest.fn(() => {
      boundOrganization = complianceOrganization.getStore();
    });

    bindRequestOrganization({
      httpAuth: { credentials } as never,
      userInfo,
      organizations,
      legacyOrganizationId: 'default',
    })(request('/scans'), response() as unknown as Response, next);
    await flush();

    expect(credentials).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/scans' }),
      { allow: ['user'] },
    );
    expect(boundOrganization).toBe('org-a');
    expect(next).toHaveBeenCalledWith();
  });

  it('returns 403 when the active organization is missing', async () => {
    resolvePortalContextMock.mockResolvedValue({
      organizationId: '',
    } as Awaited<ReturnType<typeof resolvePortalContext>>);
    const res = response();
    const next = jest.fn();

    bindRequestOrganization({
      httpAuth: {
        credentials: jest.fn().mockResolvedValue({ principal: 'user' }),
      } as never,
      userInfo,
      organizations,
      legacyOrganizationId: 'default',
    })(request('/scans'), res as unknown as Response, next);
    await flush();

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Active organization is missing or ambiguous',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards unexpected portal errors', async () => {
    const failure = new Error('portal down');
    resolvePortalContextMock.mockRejectedValue(failure);
    const next = jest.fn();

    bindRequestOrganization({
      httpAuth: {
        credentials: jest.fn().mockResolvedValue({ principal: 'user' }),
      } as never,
      userInfo,
      organizations,
      legacyOrganizationId: 'default',
    })(request('/scans'), response() as unknown as Response, next);
    await flush();

    expect(next).toHaveBeenCalledWith(failure);
  });

  it('returns 403 when portal context itself is not allowed', async () => {
    resolvePortalContextMock.mockRejectedValue(
      new NotAllowedError('Organization access denied'),
    );
    const res = response();
    const next = jest.fn();

    bindRequestOrganization({
      httpAuth: {
        credentials: jest.fn().mockResolvedValue({ principal: 'user' }),
      } as never,
      userInfo,
      organizations,
      legacyOrganizationId: 'default',
    })(request('/scans'), res as unknown as Response, next as NextFunction);
    await flush();

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Organization access denied',
    });
    expect(next).not.toHaveBeenCalled();
  });
});
