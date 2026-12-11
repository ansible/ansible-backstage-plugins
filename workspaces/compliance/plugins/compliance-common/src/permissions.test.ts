import {
  complianceOperations,
  complianceProfileDeleteOperation,
  complianceProfileSaveOperation,
  complianceRemediationLaunchOperation,
  complianceScanLaunchOperation,
  compliancePermissions,
  remediateLaunchPermission,
  scanLaunchPermission,
  scanReadPermission,
} from './index';

describe('compliance permissions', () => {
  it('registers only the read, launch, and remediate permissions', () => {
    const names = compliancePermissions.map(permission => permission.name);
    expect(names).toEqual([
      'ansible.compliance.scan',
      'ansible.compliance.view',
      'ansible.compliance.remediate',
    ]);
    for (const retired of [
      'compliance.scan.read',
      'compliance.scan.launch',
      'compliance.remediate.launch',
    ]) {
      expect(names).not.toContain(retired);
    }
    expect(scanLaunchPermission).toMatchObject({
      type: 'basic',
      name: 'ansible.compliance.scan',
    });
    expect(scanReadPermission.name).toBe('ansible.compliance.view');
    expect(remediateLaunchPermission.name).toBe('ansible.compliance.remediate');
  });

  it('keeps scan.read off write operations', () => {
    expect(complianceScanLaunchOperation.permission).toBe(scanLaunchPermission);
    expect(complianceProfileSaveOperation.permission).toBe(
      scanLaunchPermission,
    );
    expect(complianceProfileDeleteOperation.permission).toBe(
      scanLaunchPermission,
    );
    expect(complianceRemediationLaunchOperation.permission).toBe(
      remediateLaunchPermission,
    );
    expect(
      complianceOperations.map(operation => operation.permission?.name),
    ).toEqual([
      'ansible.compliance.scan',
      'ansible.compliance.remediate',
      'ansible.compliance.scan',
      'ansible.compliance.scan',
    ]);
  });
});
