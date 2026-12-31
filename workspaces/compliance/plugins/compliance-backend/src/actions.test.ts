import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { registerComplianceActions } from './actions';
import { scanReadPermission } from '@ansible/compliance-common';

describe('compliance actions', () => {
  const credentials = { principal: { type: 'user' } } as any;
  const scan = {
    id: '1',
    profileId: 'p',
    inventoryId: 1,
    status: 'completed',
    scanType: 'assessment',
    startedAt: '2026-01-01',
    completedAt: null,
  };
  const setup = (allowed = true, user = true) => {
    let action: any;
    const database = {
      getRecentScans: jest.fn().mockResolvedValue(Array(60).fill(scan)),
    };
    const permissions = {
      authorize: jest
        .fn()
        .mockResolvedValue([
          { result: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY },
        ]),
    };
    registerComplianceActions({
      actions: {
        register: (value: any) => {
          action = value;
        },
      } as any,
      database: database as any,
      auth: { isPrincipal: () => user } as any,
      permissions: permissions as any,
    });
    return { action, database, permissions };
  };
  it('registers a bounded read-only action using the caller permissions', async () => {
    const { action, database, permissions } = setup();
    expect(action.name).toBe('list-recent-scans');
    expect(action.visibilityPermission).toBe(scanReadPermission);
    expect(action.attributes).toEqual({
      readOnly: true,
      idempotent: true,
      destructive: false,
    });
    const result = await action.action({ credentials });
    expect(database.getRecentScans).toHaveBeenCalledWith(50);
    expect(result.output.scans).toHaveLength(50);
    expect(permissions.authorize).toHaveBeenCalledWith(
      [{ permission: scanReadPermission }],
      { credentials },
    );
  });
  it('rejects denied users and service identities without reading scans', async () => {
    for (const test of [setup(false), setup(true, false)]) {
      await expect(test.action.action({ credentials })).rejects.toThrow();
      expect(test.database.getRecentScans).not.toHaveBeenCalled();
    }
  });
});
