import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { compatWrapper } from '@backstage/core-compat-api';
import { registerManifest } from '@ansible/portal-extension-api';
import SecurityIcon from '@material-ui/icons/Security';
import { complianceApiFactory } from './api/complianceApiFactory';
import { complianceManifest } from './complianceManifest';
import { rootRouteRef } from './routes';

/**
 * Declares compliance's capability contribution to the host.
 *
 * `registerManifest()` publishes `complianceManifest` to the host's
 * `ContributionRegistry`. The host's `DynamicExtensionDiscovery` (mounted
 * once in `portal-extension-host`) subscribes to this registry and
 * validates every registered manifest against the host API version and
 * logs the result. This is a module-level side effect, so it
 * fires as soon as this NFS entry point loads. Compliance publishes its
 * manifest here alongside its native frontend feature.
 *
 * This does not yet change how `ComplianceRouter` renders its own tabs —
 * see ADR-040 for the follow-up that re-platforms
 * ADR-027's Tier 1 widgets onto slot-targeted `CapabilityEntryPoint`s.
 */
registerManifest(complianceManifest);

/**
 * New frontend system (NFS) wiring for the Compliance plugin.
 *
 * `ComplianceRouter` already owns its own nested routing (scan, results,
 * remediation, etc.) and self-gates on `ansible.compliance.enabled` via
 * `useComplianceEnabled()`, so a single page extension is enough here — the
 * host's `PageBlueprint` runtime mounts it at `/compliance/*` automatically.
 *
 * A top-level `PageBlueprint` represents a capability that is not attached
 * to a catalog entity. Compliance's subjects are AAP inventories/hosts,
 * so its surfaces do not use entity-attached contribution blueprints.
 *
 * `compliance` is NOT statically imported by `AppNfs.tsx`; it is loaded
 * through `portal-core/packages/app/src/composition.ts`'s
 * `optionalContributorLoader`, alongside the other full-profile contributors.
 * See ADR-040 for why the core app avoids static contributor imports.
 */
const compliancePlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'compliance',
  routes: {
    root: rootRouteRef,
  },
  extensions: [
    ApiBlueprint.make({
      name: 'compliance',
      params: define => define(complianceApiFactory),
    }),
    PageBlueprint.make({
      name: 'compliance',
      params: {
        path: '/compliance',
        // Required for sidebar nav-item auto-discovery: without a routeRef,
        // the page extension produces no `core.routing.ref` output, so the
        // host's NavContentNavItem discovery silently drops it — the route
        // still mounts and renders fine, it just never appears in the sidebar.
        routeRef: rootRouteRef,
        title: 'Compliance',
        icon: <SecurityIcon />,
        noHeader: true,
        loader: async () => {
          const { ComplianceRouter } = await import(
            './components/ComplianceRouter'
          );
          return compatWrapper(<ComplianceRouter />);
        },
      },
    }),
  ],
});

export default compliancePlugin;
