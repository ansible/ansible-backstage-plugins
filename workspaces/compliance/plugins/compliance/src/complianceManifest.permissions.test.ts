import type { BasicPermission } from '@backstage/plugin-permission-common';
import { complianceManifest } from './complianceManifest';

describe('compliance manifest permissions', () => {
  it('assigns read, launch, and remediate to the declared entry points', () => {
    const permissions = new Map<string, string>();
    for (const capability of complianceManifest.capabilities) {
      for (const entryPoint of capability.entryPoints) {
        const permission = entryPoint.requiredPermission as
          | BasicPermission
          | undefined;
        permissions.set(entryPoint.id, permission?.name ?? '');
      }
    }

    expect(Object.fromEntries(permissions)).toEqual({
      'compliance.scan-and-assess.overview-tab': 'ansible.compliance.view',
      'compliance.scan-and-assess.scan-tab': 'ansible.compliance.scan',
      'compliance.scan-and-assess.results-tab': 'ansible.compliance.view',
      'compliance.scan-and-assess.launch-scan-action':
        'ansible.compliance.scan',
      'compliance.scan-and-assess.profile-tab': 'ansible.compliance.view',
      'compliance.remediation.remediations-tab': '',
      'compliance.remediation.launch-remediation-action':
        'ansible.compliance.remediate',
      'compliance.inventory-management.inventories-tab':
        'ansible.compliance.view',
      'compliance.settings.settings-tab': 'ansible.compliance.view',
    });
  });
});
