import type { BasicPermission } from '@backstage/plugin-permission-common';

/**
 * Compliance plugin RBAC permissions.
 *
 * `ansible.compliance.view` authorizes GET routes other than the remediations
 * view. Any signed-in user can read remediations. Launching a scan or
 * changing profiles and settings requires `ansible.compliance.scan`.
 * Remediation writes require `ansible.compliance.remediate`.
 *
 * Findings ingest and scan-artifact registration are called by an AAP
 * Controller job with a Backstage `externalAccess` static token and a
 * per-scan ingest token.
 */

export const scanLaunchPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.compliance.scan',
  attributes: {},
};

export const scanReadPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.compliance.view',
  attributes: {},
};

export const remediateLaunchPermission: BasicPermission = {
  type: 'basic',
  name: 'ansible.compliance.remediate',
  attributes: {},
};

export const compliancePermissions: BasicPermission[] = [
  scanLaunchPermission,
  scanReadPermission,
  remediateLaunchPermission,
];
