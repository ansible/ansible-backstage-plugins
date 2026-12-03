import type { PluginManifest } from '@ansible/portal-extension-api';

/**
 * The host contract version self-service was built against.
 *
 * This must match the host's `HOST_API_VERSION` in `validateManifest.ts`.
 * Pre-1.0.0: both major and minor must match. Post-1.0.0: major only.
 */
export const SELF_SERVICE_API_VERSION = '0.1.0';

/**
 * Portal-scaffolder plugin manifest — declares every capability, entitlement,
 * and operation this plugin contributes to the portal.
 *
 * The host (`@ansible/portal-extension-host`) validates this manifest on
 * startup via `validateManifest()`. Invalid or incompatible capabilities are
 * skipped individually; the plugin does not fail to load.
 *
 * Phase 4 of ANSTRAT-2497: portal-scaffolder is wired as a first-party
 * contributor to prove the manifest pipeline before ANSTRAT-1758 and community
 * plugins depend on it.
 *
 * Collection catalog pages and the CollectionsPicker field are owned by
 * automation-content, and Content Development owns the EE authoring fields.
 */
export const selfServiceManifest: PluginManifest = {
  id: 'portal-scaffolder',
  version: '1.0.0',
  apiVersion: SELF_SERVICE_API_VERSION,

  capabilities: [],

  // portal-scaffolder does not declare entitlements. Access is controlled via
  // the existing permissions declared by their owning common/SDK packages.
  entitlements: [],
};
