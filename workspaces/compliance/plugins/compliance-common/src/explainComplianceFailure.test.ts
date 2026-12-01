import { explainComplianceFailure } from './explainComplianceFailure';

describe('explainComplianceFailure', () => {
  it('maps publickey permission denied', () => {
    const result = explainComplianceFailure(
      'Permission denied (publickey) on host db-01',
    );
    expect(result.summary).toMatch(/machine credential was rejected/i);
    expect(result.detail).toContain('publickey');
  });

  it('maps job template execute 403', () => {
    const result = explainComplianceFailure(
      'POST job template launch failed: HTTP 403 Forbidden',
    );
    expect(result.summary).toMatch(/Execute permission/i);
  });

  it('maps inventory 403', () => {
    const result = explainComplianceFailure(
      'GET inventory failed: HTTP 403. You do not have permission to use this inventory',
    );
    expect(result.summary).toMatch(/Use permission/i);
  });

  it('names unreachable host', () => {
    const result = explainComplianceFailure('Host nm-rhel01 unreachable');
    expect(result.summary).toContain('nm-rhel01');
  });

  it('maps a failed findings POST', () => {
    const result = explainComplianceFailure(
      'All 1 POST requests to https://portal.example/api/compliance/findings/ingest failed.\n- HTTP 403: Invalid or expired ingest token',
    );
    expect(result.summary).toMatch(/rejected findings ingest/i);
    expect(result.detail).toContain('403');
  });

  it('does not treat a generic inventory error as a Use permission failure', () => {
    const result = explainComplianceFailure(
      'GET inventory failed: HTTP 500. Please use another inventory',
    );
    expect(result.summary).not.toMatch(/Use permission/i);
  });

  it('returns empty detail summary when input is blank', () => {
    const result = explainComplianceFailure('  ');
    expect(result.detail).toBe('');
    expect(result.summary).toMatch(/did not complete successfully/i);
  });
});
