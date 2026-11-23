# @ansible/portal-extension-api

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

Frontend extension API for Automation Portal. Provides the `ContributionRegistry` singleton, React hooks for consuming contributions, and registration helpers that plugins call from their dynamic entry points.

## NFS composition (experimental)

The `./alpha` entry point exports `EntityDetailTabBlueprint`,
`EntityOverviewCardBlueprint`, `EntityActionBlueprint`,
`CatalogItemActionBlueprint`, `ScaffolderFieldBlueprint`, and
`createPortalScaffolderFieldBlueprints`.
Entity, catalog, and scaffolder-field descriptors attach to the host-owned
`api:portal/contributions` provider, consumed through `portalContributionsApiRef`.
Validated field declarations are exposed as `scaffolderFields`; declaring a field
does not require portal-scaffolder or load its widget implementation. An installed
templates adapter consumes the declarations when needed. For native Scaffolder
forms, contributors should spread `createPortalScaffolderFieldBlueprints(name,
params)` into their plugin extensions. It pairs the Portal descriptor with a
static `FormFieldBlueprint` registered through Backstage's
`api:scaffolder/form-fields` extension point. The native field adapter preserves
the legacy value/UI schemas and validates config and permission eligibility at
render and submission time. The Portal collector remains the compatibility
path for the current custom wizard; constructing a `FormField` at runtime does
not register it with the native Scaffolder.

`AppProfileMenuItemBlueprint` declares profile rows in `appProfileMenuItems`.
Use `type: 'navigation'` with an owned `targetPage`, or `type: 'action'` with
`loadAction` returning a UI handler. Declare `authorization` explicitly as
`{ type: 'authenticated' }` or `{ type: 'permission', requirement }`. Optional
`order` and `enabledByConfig` control presentation. The host binds identity,
checks eligibility before loading, and supplies `{ apis }` to a deliberately
activated UI handler. Backend effects still require registered operations.
See the [profile authoring example](../../../../docs/next/portal-sdk-plugin-author-guide.md#declaring-a-profile-menu-item).

See the [NFS composition guide](../../../../docs/next/portal-sdk-nfs-composition.md)
for provider installation, applicability, deployment, and remaining work.

The registration APIs below describe the legacy app migration path, not the
recommended NFS integration for a new contributor.

## When to use this package

- You are writing a **frontend plugin** that contributes tabs, cards, or actions into an existing experience (e.g. a new tab on the Git Repository detail page).
- You need to **register a `PluginManifest`** so the host validates and surfaces your capabilities.
- You need to **read registered contributions** in a host component via React hooks.

Do _not_ depend on this package from backend plugins. Use `@ansible/portal-plugin-node` instead.

## Installation

```bash
yarn workspace my-plugin add @ansible/portal-extension-api
```

## API

### Registration

Call these in your plugin's `dynamic/index.ts`:

```ts
import {
  registerManifest,
  registerGitRepoDetailTab,
  registerGitRepoDetailCard,
} from '@ansible/portal-extension-api';

// 1. Register your manifest (validated by the host at startup)
registerManifest(myPluginManifest);

// 2. Register individual contributions
registerGitRepoDetailTab({
  id: 'my-plugin.trust-signals',
  label: 'Trust Signals',
  component: TrustSignalsTab,
});
```

Available registration helpers:

| Helper                                    | Registers                               |
| ----------------------------------------- | --------------------------------------- |
| `registerManifest(manifest)`              | Full `PluginManifest` with the registry |
| `registerGitRepoDetailTab(contribution)`  | Tab on the Git Repository detail page   |
| `registerGitRepoDetailCard(contribution)` | Card on the Git Repository detail page  |

### React Hooks

Use these in host components to read registered contributions:

```tsx
import { useExtensionTabs, useExtensionCards, useExtensionActions } from '@ansible/portal-extension-api';

function MyHostComponent() {
  const tabs = useExtensionTabs('git-repo-detail');
  const cards = useExtensionCards('git-repo-detail');
  return (/* render contributions */);
}
```

| Hook                                  | Returns                                              |
| ------------------------------------- | ---------------------------------------------------- |
| `useExtensionTabs(extensionPoint)`    | `TabContribution[]` for the given extension point    |
| `useExtensionCards(extensionPoint)`   | `CardContribution[]` for the given extension point   |
| `useExtensionActions(extensionPoint)` | `ActionContribution[]` for the given extension point |

### `ContributionRegistry`

The singleton registry backing all hooks and registration calls. Exported for testing and for advanced host scenarios:

```ts
import { contributionRegistry } from '@ansible/portal-extension-api';

// Register a manifest programmatically (e.g. in a test)
contributionRegistry.registerManifest(myManifest);

// Subscribe to registry changes
const unsubscribe = contributionRegistry.subscribe(() => {
  // re-render host UI
});
```

### Types

```ts
import type {
  PluginManifest,
  CapabilityContribution,
  CapabilityEntryPoint,
  TabContribution,
  CardContribution,
  ActionContribution,
  CapabilityLaunch,
  SlotLaunch,
  WorkflowLaunch,
  OperationLaunch,
  EXTENSION_POINTS,
  CONTENT_TYPES,
} from '@ansible/portal-extension-api';
```

All types from `@ansible/portal-extension-common` are re-exported here — no need to depend on both packages.

## Extension point constants

```ts
import { EXTENSION_POINTS, CONTENT_TYPES } from '@ansible/portal-extension-api';

EXTENSION_POINTS.GIT_REPO_DETAIL_TABS; // 'rhaap.git-repository.detail.tabs'
CONTENT_TYPES.PLAYBOOK_REPOSITORY; // 'playbook-repository'
```

## Contribution types

### `TabContribution`

```ts
interface TabContribution {
  id: string; // Unique stable ID, e.g. 'my-plugin.trust-signals'
  label: string; // Tab label shown in the UI
  component: ComponentType<ActionContext>;
  icon?: ComponentType;
}
```

### `CardContribution`

```ts
interface CardContribution {
  id: string;
  title: string;
  component: ComponentType<ActionContext>;
}
```

### `ActionContext`

Context object passed to every contributed component as props:

```ts
interface ActionContext {
  entity: Entity; // The Backstage catalog entity for this page
  entityRef: string; // Compact entity reference string
  organizationId?: string; // Org ID derived from the entity namespace
}
```

## Manifest validation

`validateManifest` checks the manifest API version and each capability's minimum host version. Native collectors also validate descriptor ownership, supported attachments and content applicability. `DynamicExtensionDiscovery` is a legacy diagnostic subscriber that logs validation results, not an activation gate for independently registered pages.

Capabilities do not declare an experience ID or a placement recommendation. The host owns layout and placement. Legacy registry hooks take extension-point IDs, not experience IDs.

To validate a manifest in tests or CI:

```ts
import { validateManifest } from '@ansible/portal-extension-host';

const result = validateManifest(myManifest, '0.1.0');
if (!result.valid) {
  console.error(result.errors);
}
```

## Singleton behaviour and RHDH

`contributionRegistry` is a module-level singleton. In RHDH's dynamic plugin environment, multiple plugins may load as separate JS bundles. The registry must be shipped as a **shared package** (not bundled per-plugin) to ensure all plugins write to the same instance that the host reads from.

Add to `dynamic-plugins.yaml`:

```yaml
# In the host plugin's sharedPackages
- package: '@ansible/portal-extension-api'
  singleton: true
```

See `docs/next/portal-sdk-rhdh-dynamic-plugin.md` for the full configuration guide.

## Git Repositories contracts

The `./gitRepositoriesExtensions` subpath owns the existing optional page/detail
UI contracts, `gitRepositoriesExtensionsApiRef`, default implementation and API
factory. The `./gitRepositoriesCatalog` subpath owns the cache invalidation API
reference, no-op default and factory. Their IDs and default behavior are unchanged.

```ts
import { gitRepositoriesExtensionsApiRef } from '@ansible/portal-extension-api/gitRepositoriesExtensions';
import { gitRepositoriesCatalogApiRef } from '@ansible/portal-extension-api/gitRepositoriesCatalog';
```

These are frontend-only entry points. Backend plugins use the node SDK instead.
Legacy `backstage-rhaap-common` subpaths temporarily forward to the same objects
while consumers migrate. Frontend consumers of those deprecated subpaths must
provide this SDK; it is an optional peer of the legacy package, not a frontend
runtime dependency imposed on backend artifacts. Use the shared singleton SDK
configuration described above for independently loaded frontend plugins.
