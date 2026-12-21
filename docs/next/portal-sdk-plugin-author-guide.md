---
render_macros: false
---

# Third-party Portal plugin author guide

Use the Portal contracts to contribute functionality without modifying
self-service or importing another optional plugin's implementation. Declare
frontend extensions statically through NFS and register backend operations
through injected host services.

This guide describes the experimental SDK for teams developing plugins in their
own repositories or inside this repository's workspaces. Published integration
preview packages are available from npm. In-repository development can continue
using `workspace:^` SDK dependencies and the shared root lockfile.
Supported-release compatibility guarantees and backend authorization closure
are not yet complete. Use this guide for coordinated plugin development,
not as a production-readiness certification.

## Developer-preview contract

This section defines the proposed contract for coordinated plugin development.
The implemented behavior below is available in the SDK;
the compatibility and migration policy still requires agreement between SDK
maintainers and consuming teams. Publication of an integration preview does not
certify every existing backend path or establish production readiness.

### Preview API boundary

The preview surface consists of the documented shared contracts in
`@ansible/portal-extension-common`, native Blueprints and descriptors in
`@ansible/portal-extension-api/alpha`, operation and entitlement clients,
documented frontend SDK utilities, and injected backend services from
`@ansible/portal-plugin-node`. Use the API entry points and native interaction
contracts listed below; an exported type alone does not make every field or
launch combination supported.

The host owns contribution validation, attachment regions, rendering, and
navigation. Contributor packages must not import another optional plugin's
implementation or take over host composition. Legacy registry helpers and
module-load registration are compatibility-only, not the native authoring API.
Use host-owned attachments rather than imperative `moduleName` resolution.

Manifests must use the actual Backstage plugin ID, owner-prefixed capability
and entry-point IDs, supported attachments, and canonical content types.
Entry-point scope must not broaden capability scope. Although the shared type
still contains `appliesTo`, native validators reject that manifest predicate;
put executable predicates on frontend descriptors as `isApplicable` instead.

The supported launch subset is:

- Slot contributions render through the matching native Blueprint and its
  allowed host attachment; a slot is not an arbitrary module or route resolver.
- Entity actions and catalog item actions invoke registered operations using
  the current subject, or open an owned page registered with
  `EntityWorkflowBlueprint`. The host resolves its route reference and passes
  the full entity reference. A workflow launch itself performs no mutation.
- An entity operation action may follow on to an eligible entity detail tab.
  Declare a slot follow-on targeting `entity.detail.tabs` and the matching
  descriptor `followOnEntryPointId`. Navigation follows a successful operation
  response; it is not proof that a background job has completed.
- Catalog-header actions start workflows mapped by
  `ScaffolderWorkflowBlueprint` to registered scaffolder template references.
  They do not accept arbitrary workflow URLs.

Catalog item action follow-ons, operation-to-workflow follow-ons, arbitrary
multi-step launch chains, and workflow launches on other action surfaces are
outside this preview subset. A `CapabilityLaunch` union member is not a promise
that a host renderer supports it on every surface.

### Backend guarantees and author responsibilities

The operation dispatcher requires an authenticated user, trusted organization
context, a registered owner-prefixed operation ID, a permission, and REST
exposure. It checks RBAC, validates supplied input schemas, and enforces every
declared `requiredEntitlements` requirement before calling the handler. It
validates supplied output schemas after the handler returns. Schemas remain
optional in the current TypeScript descriptor; preview authors should define
input/output schemas for their public operation contracts.

The handler must independently authorize the subject resource, verify its
supported content type, and scope domain data appropriately. Frontend filtering
does not provide backend resource authorization. A deployment administrator
configures entitlement grants; plugin authors declare requirements and register
their definitions.

For shared resources, any trusted configured membership with the required grant
can enable the capability, subject to operation and resource RBAC. Git
repositories do not acquire AAP organization ownership. Organization-specific
operations require one validated organization; multiple memberships do not
implicitly select the first organization. There is no SDK organization selector.

The following are not dispatcher guarantees:

- `idempotent` metadata does not deduplicate requests, provide an idempotency
  key, or make retries safe. An output validation failure does not roll back
  effects already performed by the handler.
- `auditCategory` metadata does not select a durable audit destination. Current
  operation auditing emits structured logs, not a durable audit store.
- `exposure.mcp` does not automatically install an MCP adapter or publish tools.
- A successful response does not provide generic job execution, cancellation,
  progress storage, or background authorization revalidation. Plugins must
  define acceptance/progress/completion semantics for long-running work.
- Native enablement and interactive authorization do not secure every legacy
  mutation or automatic scheduler path. Do not copy those paths as the model
  for a new plugin.

### Proposed compatibility and migration policy

The initial host contract is `0.1.0`; coordinate compatible SDK packages and
contributors as one preview baseline. This is not a requirement that every
domain operation use the same version. `OperationDescriptor.version` records
the operation contract; it does not implement version negotiation or dispatch
multiple versions of the same operation ID.

The implemented manifest validator requires matching major and minor API
versions before `1.0.0` and checks `minimumHostApiVersion`. The proposed release
policy keeps `0.1.x` changes compatible with the documented preview subset and
uses a new minor version for incompatible changes. Package publication and
release automation for that policy are not established by this document.

Before a breaking preview update, SDK maintainers and affected consuming teams
should agree on the replacement API, migration instructions, required package
and artifact rebuilds, and acceptance checks. Record the change in the changelog
and affected author references. Do not silently remove a contract or promise an
unimplemented compatibility window.

The verified development deployment baseline is RHDH `next-2.1` with this
branch's platform dependencies, not a supported release matrix. The image tag
can change; record the tested image digest, SDK revision, package versions, and
dynamic artifacts for a reproducible acceptance run. Validation beyond this
baseline is not required for the current preview scope.

The SDK and supporting host/auth packages have a public npm integration preview.
Feature plugins are outside that publication scope. Teams can consume exact
published SDK versions in their own repositories or use `workspace:^`
dependencies and the shared root lockfile in this monorepo. An external repository
starter is not provided by this guide. Acceptance starts from a fresh clone and
includes dynamic export and installation in RHDH. A third-party plugin remains
independent of the host in either repository layout.

## Contribution and experience model

A host experience represents a user goal, such as Content Quality. A plugin
provides capabilities that help with that goal. One capability can have a card,
tab, and action while reusing one backend operation.

Choose a Blueprint by the interaction, then declare applicability. Do not create
a Blueprint per plugin or content type. Host layout, permissions and lifecycle
are not plugin-owned DOM hooks.

Capabilities do not declare an experience ID or a placement recommendation.
Declare supported entry points and content applicability. The host owns the
page layout, navigation and placement of eligible contributions. Installing a
plugin does not create a host experience.

When migrating an existing contributor, remove `experienceId` and imports of
`EXPERIENCE_IDS`, `ExperienceId` and `ExperienceDefinition`. Existing serialized
manifests with the obsolete field are tolerated, but it has no effect. This does
not guarantee source compatibility with the removed exports. Rebuild the host
and contributors against the updated SDK together.

## Repository structure

Inside this repository, packages belong to the root Yarn workspace configuration
and lockfile. The ownership groups are `portal-core`, `content-development`,
`content-management`, `aap`, and `compliance`. They are not independent Yarn projects with separate lockfiles.

An illustrative contributor layout is:

```text
workspaces/<contributor>/
└── plugins/
    ├── <plugin>-common/
    │   └── src/                 Shared domain types and operation descriptors
    ├── <frontend-plugin>/
    │   ├── src/alpha.tsx        Static native extension declarations
    │   ├── src/manifest.ts      Serializable capability metadata
    │   ├── src/components/     Domain UI
    │   ├── config.d.ts         Configuration schema and visibility
    │   └── package.json        Role, exports, dependencies, export script
    └── <backend-plugin-or-module>/
        ├── src/                Operation registration and domain handlers
        ├── config.d.ts
        └── package.json
```

A frontend-only contribution does not require a backend. A shared domain package
is useful when frontend and backend consume the same contracts. A scaffolder
action can live in a separate backend module, as APME demonstrates.

You can develop a plugin in your own repository using the published integration
preview packages. Install only the SDK packages your plugin uses. For example,
frontend contributions can use the published `0.1.0-alpha.0` libraries:

```bash
yarn add @ansible/portal-extension-common@0.1.0-alpha.0 \
  @ansible/portal-extension-api@0.1.0-alpha.0 \
  @ansible/portal-plugin-sdk@0.1.0-alpha.0
```

Use compatible Backstage peer dependencies and configure the target host's Portal
integration separately. Installing an SDK library does not register host plugins
or deploy your plugin into RHDH. RHDH deployment still requires the appropriate
dynamic plugin export and host configuration. These packages are integration
previews with the risk disclosures in their package READMEs.

For development inside this monorepo, use the appropriate
`workspaces/<contributor>/plugins/` ownership group and declare SDK dependencies
with `workspace:^`. A new ownership group also requires root workspace/CI
registration rather than only creating a directory. In either layout, depend on
public SDK contracts instead of host internals or another feature workspace's
implementation.

## API entry points

| Import or service                                                                                          | Consumer                  | Responsibility                                                      |
| ---------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------- |
| `@ansible/portal-extension-common`                                                                         | Frontend and backend      | Manifest, capability, launch, operation and subject contracts       |
| `@ansible/portal-extension-api/alpha`                                                                      | Contributor frontend      | Native Blueprints and typed NFS descriptor/data-reference contracts |
| `portalOperationsApiRef` from `@ansible/portal-extension-api`                                              | Contributor frontend      | Execute a registered operation with subject and input               |
| `portalEntitlementsApiRef` from `@ansible/portal-extension-api`                                            | Host/frontend integration | Request host-resolved entitlement decisions                         |
| `@ansible/portal-plugin-sdk`                                                                               | Contributor frontend      | Shared UI, tokens, notifications, caching and utilities             |
| `portalOperationsServiceRef` from `@ansible/portal-plugin-node`                                            | Contributor backend       | Register and execute operation handlers                             |
| `portalHealthServiceRef` from `@ansible/portal-plugin-node`                                                | Contributor backend       | Report health to the host registry                                  |
| `portalActiveOrganizationServiceRef` and `portalEntitlementsServiceRef` from `@ansible/portal-plugin-node` | Backend integration       | Resolve trusted organization memberships and entitlement decisions  |
| `@ansible/portal-extension-host/alpha`                                                                     | Host pages/composition    | Install provider and native rendering adapters                      |

The host owns `portalContributionsApiRef`, validation, filtering and rendering.
Contributor declaration code normally uses the API library, not host rendering
internals. Host integration dependencies in contributor tests do not make the
contributor responsible for installing the provider.

## Supported native interaction contracts

| Blueprint                      | Current purpose                      | Attachment or integration                                              |
| ------------------------------ | ------------------------------------ | ---------------------------------------------------------------------- |
| `EntityDetailTabBlueprint`     | Durable entity facet                 | `entity.detail.tabs`                                                   |
| `EntityOverviewCardBlueprint`  | Compact entity summary               | `entity.overview.main` or `entity.overview.secondary`                  |
| `EntityActionBlueprint`        | Operation on the current entity      | `entity.actions`                                                       |
| `CatalogItemActionBlueprint`   | Operation from a catalog item        | `catalog.item.actions`                                                 |
| `CatalogTabBlueprint`          | Additional catalog view              | `catalog.tabs`                                                         |
| `CatalogTableColumnBlueprint`  | Comparable catalog value             | `catalog.table.columns`                                                |
| `CatalogHeaderActionBlueprint` | Catalog-level workflow entry         | `catalog.header.actions` with registered workflow                      |
| `EntityWorkflowBlueprint`      | Interactive entity workflow page     | Owner-prefixed workflow ID and a bound route reference                 |
| `ScaffolderWorkflowBlueprint`  | Workflow/template mapping            | Namespaced workflow ID and template reference                          |
| `ScaffolderFieldBlueprint`     | Typed custom template input          | `scaffolder.fields` via shared provider and optional templates adapter |
| `AppProfileMenuItemBlueprint`  | Profile navigation or lazy UI action | `appProfileMenuItems` via shared provider; source header consumer      |

For exact descriptor fields, use the exported types and the
[NFS composition guide](portal-sdk-nfs-composition.md). A union member in common
types is not proof that every launch/surface combination has a renderer. Native
entity actions dispatch operations or launch registered entity workflow pages.
Operation follow-ons select an eligible entity detail tab. Catalog-header workflows map to registered
scaffolder templates, not arbitrary routes.

### Declaring page discovery access

A page owner can contribute `PageAccessBlueprint` alongside its native page:

```tsx
import { PageAccessBlueprint } from '@ansible/portal-extension-api/alpha';

const access = PageAccessBlueprint.make({
  params: {
    page: 'page:my-plugin',
    authorization: { type: 'permission', requirement: myViewPermission },
  },
});
```

Add `access` to the plugin's `extensions`. Target the exact page extension ID,
including its name suffix when present. Policies follow the page when its path
is overridden. Basic permissions are accepted directly; a resource permission
requires `{ permission, resourceRef }`. For an integration with its own access
API, use `{ type: 'custom', check: async ({ apis }) => boolean }` and obtain the
host's clients from the API holder. Keep feature-specific checks in the owner
or its explicit host integration adapter, outside Portal Core.

Portal's contribution provider collects these rules. Its navigation hides guarded
pages while checks are loading, denied, timed out or failed, omits empty groups,
and its landing page selects an eligible configured destination. Checks refresh
when the window regains focus. Pages without a declaration retain their existing
public discovery behavior; this does not infer permissions from their URL.
Duplicate or invalid policies hide the affected pages without preventing the
shared provider or unrelated routes from loading. Rejected declarations are
reported through the host Error API and `portalContributionsApiRef.pageAccessErrors`,
including their extension IDs, owning plugins and validation messages. If a
malformed declaration has no usable page ID, all page discovery fails closed
until it is corrected; unrelated routes can still render. This is discovery
eligibility only: retain page-level and backend permission enforcement,
including direct URL requests.

Use matching SDK, provider, navigation and contributor artifacts. For RBAC,
install the separate `@ansible/portal-rhdh/rbac-navigation` frontend module in
source hosts, or discover it from the dynamic adapter in RHDH. Self-service
remains discoverable: the shared native Scaffolder page can show an empty view when no templates are available. A feature's template permissions must
not gate that shared page or hide other contributors' templates. Content
Management supplies its own page rules.

### Adding an interactive entity workflow

Use an entity workflow when an action needs a dedicated page to collect user
input or credentials. Keep the page and its API client in the owning feature
plugin. Browsing plugins render SDK action slots without importing the feature.

1. Create a native `RouteRef<{ entityRef: string }>` and bind it to a
   `PageBlueprint` in your frontend plugin.
2. Register that reference with `EntityWorkflowBlueprint` using an owner-prefixed
   ID, for example `my-plugin.configure`.
3. Declare an `entity-action` or `catalog-item-action` entry with
   `launches: { type: 'workflow', workflowId: 'my-plugin.configure' }`.
   Register it using the matching action blueprint and declare its permission.
4. In the page, resolve the complete entity reference from the catalog and
   enforce applicability and permissions again. Backend authorization remains
   mandatory for the eventual request.
5. Validate the host-supplied `returnTo` query parameter with
   `resolveEntityWorkflowReturnPath` from `@ansible/portal-extension-host/alpha`.
   If absent or invalid, use a bound catalog route as the fallback.

For an entity action, an optional runtime `icon` on the `EntityActionBlueprint`
parameters supplies its menu icon. Keep React components outside the manifest.
A browsing page with local actions can render `NativeEntityActionItems` from
`@ansible/portal-extension-host/alpha` inside its own menu. This keeps one
Actions trigger and lets the page control placement and styling while the SDK
retains contribution eligibility and dispatch. Use `NativeEntityActionMenu`
when a standalone contributed-actions menu is appropriate.

The host rejects missing, duplicate or foreign-owned workflow registrations.
It hides an action if its page is unbound. The `returnTo` value carries only a
router-local path, query and fragment. Tokens, callbacks and arbitrary launch
URLs are not part of the descriptor. Workflow actions do not use operation-only
confirmation, completion or follow-on settings.

This contribution is an interactive page, not a Scaffolder workflow/template
mapping. See the Content Development frontend's `src/alpha.tsx` and `src/ee-build`
for a complete example. Export the host and contributor with matching SDK
support when testing dynamic loading.

### Field declarations and optional templates adapters

Contribute custom pickers through the generic field API. Add a
`scaffolder-field` entry point to your plugin manifest, then pair its Portal
declaration with a native Scaffolder field blueprint:

```tsx
import { createPortalScaffolderFieldBlueprints } from '@ansible/portal-extension-api/alpha';

const teamPickerFields = createPortalScaffolderFieldBlueprints('team-picker', {
  manifest: myPluginManifest,
  capabilityId: 'my-plugin.scaffolder-fields',
  entryPointId: 'my-plugin.team-picker',
  attachment: 'scaffolder.fields',
  fieldName: 'TeamPicker',
  loader: async () => {
    const { TeamPicker } = await import('./TeamPicker');
    return { name: 'TeamPicker', component: TeamPicker };
  },
});

// Include both definitions in the contributing plugin's extensions.
const extensions = [...teamPickerFields];
```

The template's `ui:field` name must match `fieldName`. Declare supported
content types and any required permission in the manifest entry point. The
Blueprint attaches metadata to Portal's shared contribution provider. The provider validates ownership, manifests, version
compatibility, and duplicate IDs/names without loading the widget.

An installed templates host uses `createPortalScaffolderPage` and
`NativeScaffolderFields` from `@ansible/portal-extension-host/alpha` to consume
accepted declarations and apply runtime gates before loading widgets. The same
field declaration can be consumed by a custom template page and native
Scaffolder through the paired blueprints. Field names, value/UI schemas,
component props, and validation functions are unchanged.
Without a templates consumer, declarations remain inspectable but unused and
widget loaders do not run. Declaring a field does not install a templates page
or make its workflow available.

Rebuild/re-export the host and contributors together,
remove old templates-page attachment overrides, and follow the
[field attachment migration](portal-sdk-nfs-composition.md#migrating-field-attachments).
No imperative module resolution, global registration fallback, or npm publication
is required.

## Declaring a profile menu item

Use `AppProfileMenuItemBlueprint` for a profile-menu row. No change to
`portal-rhdh` is needed for each contributor. The source header and optional RHDH
adapter render the same validated declarations; plugins do not import platform
header code or provide their own menu DOM.

### Prerequisites

- The Portal contribution provider and a profile-menu consumer are installed.
- Your plugin has an agreed ID and any permission is defined in shared contracts
  and registered by its backend.
- Navigation targets are enabled pages owned by your plugin. A UI action has
  the APIs or app-root UI integration it needs; the SDK does not install a dialog
  service merely because an action is declared.

### Procedure

1. Add a navigation declaration to your native plugin's extensions. This example
   assumes your plugin already registers `page:content-authoring/editor` through
   `PageBlueprint`:

   ```ts
   import { AppProfileMenuItemBlueprint } from '@ansible/portal-extension-api/alpha';
   import { authoringViewPermission } from './permissions';

   const profileLink = AppProfileMenuItemBlueprint.make({
     name: 'authoring',
     params: {
       type: 'navigation',
       title: 'Content authoring',
       targetPage: 'page:content-authoring/editor',
       authorization: {
         type: 'permission',
         requirement: authoringViewPermission,
       },
       order: 100,
     },
   });
   ```

2. For a UI interaction instead, declare a lazy handler. For example, display a
   notification without accessing backend data:

   ```ts
   const profileAction = AppProfileMenuItemBlueprint.make({
     name: 'authoring-help',
     params: {
       type: 'action',
       title: 'Authoring help',
       authorization: { type: 'authenticated' },
       order: 200,
       enabledByConfig: 'ansible.content-authoring.enabled',
       loadAction: async () => {
         const { alertApiRef } = await import('@backstage/core-plugin-api');
         return ({ apis }) => {
           const alerts = apis.get(alertApiRef);
           if (!alerts) throw new Error('Notification API is unavailable');
           alerts.post({
             message: 'Open Content authoring to create content.',
           });
         };
       },
     },
   });
   ```

   Include both declarations in your `content-authoring` plugin's `extensions`
   array alongside the editor page. A declared
   config gate must be frontend-visible in your plugin schema. Only UI code
   belongs in the handler; use registered operations for backend mutations and
   retain resource authorization in backend handlers. Hooks cannot run inside
   this callback: use the supplied API holder to access your plugin's UI service
   when opening a dialog.

### Verification

Verify the owned navigation path, including page-path overrides, and confirm
action code does not load until clicked. Test missing identity, permission
denial/errors, disabled configuration/extensions, invalid destinations, action
load/rejection, and a healthy sibling item. A pending action prevents repeated
clicks; failure reports a recoverable host error. `order` applies within the
Portal profile block, not unrelated platform entries.

`authorization.type: 'authenticated'` is for signed-in UI interactions, not a
backend permission grant. The host always requires a resolved user identity.
No arbitrary external navigation URL or unauthenticated action is supported.
AAP logout is one opt-in contribution owned by the AAP auth module; its special
session handling does not belong in the generic adapter.

## Declaring a native tab

### Prerequisites

- A host app with the Portal contribution provider installed.
- Compatible Portal packages and the branch's platform dependency set. The
  current frontend declarations use `@backstage/frontend-plugin-api` 0.18.0
  on the Backstage 1.54.9 baseline.
- An entity detail page supplying canonical content type and entity context.
- An agreed plugin ID, host experience, and configuration key.

### Procedure

1. Create a serializable manifest. This minimal example displays existing
   subject metadata and declares no backend operation or entitlement:

   ```ts
   // src/manifest.ts
   import type { PluginManifest } from '@ansible/portal-extension-common';

   export const manifest: PluginManifest = {
     id: 'quality-insights',
     version: '0.1.0',
     apiVersion: '0.1.0',
     entitlements: [],
     capabilities: [
       {
         id: 'quality-insights.subject',
         ownerPlugin: 'quality-insights',
         displayName: 'Subject details',
         description: 'Show the selected repository identity.',
         appliesToContentTypes: ['playbook-repository'],
         minimumHostApiVersion: '0.1.0',
         entryPoints: [
           {
             id: 'quality-insights.subject.tab',
             kind: 'entity-tab',
             surface: 'entity-page',
             label: 'Subject details',
             appliesToContentTypes: ['playbook-repository'],
             launches: { type: 'slot', targetSlot: 'entity.detail.tabs' },
           },
         ],
       },
     ],
   };
   ```

2. Declare a static extension. Use a matching NFS plugin ID, manifest references,
   host attachment, and configuration gate:

   ```tsx
   // src/alpha.tsx
   import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
   import { EntityDetailTabBlueprint } from '@ansible/portal-extension-api/alpha';
   import { manifest } from './manifest';

   export default createFrontendPlugin({
     pluginId: 'quality-insights',
     extensions: [
       EntityDetailTabBlueprint.make({
         name: 'subject',
         params: {
           manifest,
           capabilityId: 'quality-insights.subject',
           entryPointId: 'quality-insights.subject.tab',
           attachment: 'entity.detail.tabs',
           enabledByConfig: 'ansible.quality-insights.enabled',
           loader: async ({ entity }) => {
             const { SubjectTab } = await import('./components/SubjectTab');
             return <SubjectTab name={entity.metadata.name} />;
           },
         },
       }),
     ],
   });
   ```

   ```tsx
   // src/components/SubjectTab.tsx
   export function SubjectTab({ name }: { name: string }) {
     return <p>Selected repository: {name}</p>;
   }
   ```

3. Export `./alpha` from the frontend package, declare its
   `backstage.role: frontend-plugin`, and use compatible peer/build dependencies.
   Follow the Content Management frontend's `package.json` for this branch's packaging pattern.
   Do not register native contributions through legacy `index.ts` side effects.

4. Install the frontend feature through the app composition root or dynamic
   package discovery. The consuming host plugin must not import the contributor
   implementation. Set the minimal runtime configuration:

   ```yaml
   ansible:
     quality-insights:
       enabled: true
   ```

### Verification

Open an eligible repository and select Subject details. Disable the config key
and confirm the contribution disappears. Confirm it does not load on an
execution-environment page. Add integration tests for invalid manifests,
permission/entitlement denial where declared, and contained loader failures.

This sample demonstrates declaration shape, not a complete workspace plugin.
Sensitive domain data requires explicit permission and resource checks; the
sample only displays metadata already supplied by the host page.

## Adding a backend operation

Keep the operation descriptor in a shared domain package when both sides need
it. Use an owner-prefixed ID such as `quality-insights.assessment.start`, an operation
permission, input/output schemas, and appropriate exposure flags. The current
dispatcher requires a permission and REST exposure for execution.

Declare `requiredEntitlements` on the backend operation descriptor when the
operation depends on an entitlement. The dispatcher enforces every listed ID
before invoking the handler; a frontend declaration alone does not secure it.
Register the matching entitlement definitions through the injected
`portalEntitlementsServiceRef`. Missing definitions, absent grants, denied
permissions, unresolved organization, and inconsistent context deny execution.

Inject `portalOperationsServiceRef` into the backend feature and call
`operations.register({ pluginId, descriptor, handler })` during initialization.
The handler receives `OperationRequest` and authenticated `OperationContext`.
Validate subject access and supported resource type before domain effects.

Frontend calls use this shape:

```ts
await operationsApi.execute('quality-insights.assessment.start', {
  subject: { entityRef: 'component:default/example-repository' },
  input: {},
});
```

Here `operationsApi` is the injected `portalOperationsApiRef` client. Pass the
host's actual current entity reference, not an arbitrary project ID or URL.
The transport returns `{ result }`; long-running work should return status/job
information that the contributor can monitor without blocking the host page.

Use APME's `catalog-backend-module-apme/src/operations.ts` as a concrete reference
for registration and resource checks, not as a claim that all backend hardening
is finished. Its scan operation and interactive workflow routes enforce the
trusted organization, scan entitlement, and repository access. Registration and
deregistration do not require the scanning entitlement. Other legacy routes
and automatic background scans still need their own policy migration.

Use `resolvePortalContext({ credentials, userInfo, organizations })` when
adapting another authenticated transport. Inject
`portalActiveOrganizationServiceRef`; do not infer organization from the user
namespace, SCM owner, submitted metadata, or a request header. The AAP adapter
verifies current direct/team memberships against configured organizations.
Resource handlers must still check catalog read permission, supported content
type, and domain-specific access.

Choose the backend operation scope explicitly:

- Omit `organizationScope`, or use `'organization'`, for organization-specific
  state. The dispatcher requires a single validated `organizationId`; multiple
  memberships are not an instruction to select the first. Scope persistence
  queries to that validated organization.
- Use `organizationScope: 'shared'` for operations on shared resources such as
  Git repositories. Any trusted membership with the required entitlement enables
  availability, but operation and resource RBAC still apply. The repository does
  not acquire an AAP organization owner.

For example, an operation descriptor for shared repository assessment includes:

```ts
import type { OperationDescriptor } from '@ansible/portal-extension-common';
import { createPermission } from '@backstage/plugin-permission-common';

export const startAssessment: OperationDescriptor = {
  id: 'quality-insights.assessment.start',
  version: '1.0.0',
  organizationScope: 'shared',
  requiredEntitlements: ['quality-insights.assessment'],
  permission: createPermission({
    name: 'quality-insights.assessment.start',
    attributes: { action: 'create' },
  }),
  exposure: { rest: true },
  inputSchema: { type: 'object', additionalProperties: false },
};
```

Backend context supplies `organizationId` for a single membership or
`organizationIds` for multiple memberships. There is no organization selector
in this SDK flow. For display, `usePortalContext` reads authenticated
`GET /api/portal-operations/context`; its result is not backend authority.

## Contributing a backend catalog entity provider

Feature workspaces integrate through shared SDK contracts rather than direct
dependencies on another feature workspace. The backend SDK exports
`CatalogEntityProvider`, `CatalogEntityMutation` and
`portalCatalogEntityProvidersServiceRef` for generic catalog provider discovery.
Contributors own their provider implementations, registration IDs, validation,
durable mutation locks and catalog connectivity. Consumers retain their own
permission-aware adapters and authorize the initiating caller inside the locked
mutation callback. No domain-specific provider is installed by the SDK.

Resolve providers while handling work, after backend initialization. Registration
does not establish readiness. The registry fails for unknown IDs, unavailable
providers and writes to a different entity reference. Mutation handles expire
after their callback. Providers supply a synchronous `assertLockHeld()` guard,
invalidate it before releasing their lock, and recheck it after internal awaits
immediately before effects. The SDK checks it at callback admission and before
state reads and queued writes. Accepted entity payloads are copied before any
queue wait. Registration state includes interrupted, pending writes
so replacement authorization does not rely solely on catalog visibility.

See the [backend SDK provider contract](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/portal-core/plugins/portal-plugin-node/README.md#catalog-entity-provider-contributions)
for provider obligations, host service wiring and consumer examples. These are
internal backend interfaces, not an alternative to operation authorization,
organization checks or authenticated transport. An existing feature must be
explicitly migrated and validated before it uses this contract.

## Contributing dependency readiness

Features that own external dependencies can register cancellation-aware checks
with `portalReadinessServiceRef`. The host decides which IDs are required for
traffic readiness. These pull-based probes are separate from pushed health
status reports. Follow the [readiness SDK contract and contributor example](../plugins/portal-readiness.md),
including deadlines, cache freshness, shutdown cleanup, and host integration.
The host exposes minimal anonymous liveness/readiness probes; plugin diagnostic
and business APIs retain their user/service credential requirements, with RBAC
as an additional layer where configured.

## Configuration and packaging responsibilities

Separate package installation, native extension configuration, capability
enablement, and authorization. Loading a package does not grant permission.

For new contributions, use `ansible.<capability>.enabled` and a shared config
reader across all capability artifacts. An absent enablement gate should disable
the capability. The implementation still has legacy/backend configuration paths requiring
conformance work; do not assume a native gate disables every backend route.

For an AAP deployment, a minimal entitlement policy is:

```yaml
portal:
  entitlements:
    grants:
      - id: quality-insights.assessment
        organizations: [engineering]
```

This assumes Engineering is configured in the existing AAP provider and the
capability declares the matching entitlement. An expanded multi-organization
example is:

```yaml
ansible:
  quality-insights:
    enabled: true
catalog:
  providers:
    rhaap:
      development:
        orgs: [Engineering, Finance]
        multiOrgEnabled: true
portal:
  entitlements:
    grants:
      - id: quality-insights.assessment
        organizations: [engineering, finance]
```

This expanded example is not required by the minimal tab above. It requires a
matching manifest entitlement definition and descriptor
`requiredEntitlements: ['quality-insights.assessment']`. Grants choose availability
for an organization; they are not user membership proof or replacements for RBAC.
Use the AAP adapter's canonical lowercase organization names in grants.
`organizations: ['*']` grants availability across the caller's configured
memberships, not membership in every AAP organization. Deployment administrators
configure grants; plugin authors declare entitlement requirements.

Shared Git repositories remain in the catalog independently of these grants.
No catalog namespace mapping or `ansible.io/portal-organization` annotation is
required. Existing records are not renamed. See the
[operations backend reference](../plugins/portal-operations-backend.md) for the
generic single-organization fallback and identity compatibility details.

Use the repository's `export-dynamic` scripts and actual `rhdh-cli` embedding
options, rather than the historical Janus/Scalprum examples. Re-export consumers
when shared contracts change. Packaging compatibility has only been exercised
against `next-2.1` in this work; supported version policy remains to be agreed.
Use compatible published SDK versions in an external repository, or build the
workspace SDK dependencies from the agreed repository revision. Export the
resulting dynamic plugin artifacts for RHDH. Installing npm dependencies does not
deploy those artifacts or configure the host. This does not require a shared
mutable registry singleton or mount-point YAML.

## Author acceptance checklist

- [ ] SDK and consuming-team reviewers agree on the preview subset and migration policy.
- [ ] The SDK revision, package versions, tested RHDH image digest, and dynamic artifacts are recorded.
- [ ] Static `./alpha` declarations match the manifest and actual plugin owner.
- [ ] IDs, host API version, known experience, content scope and attachments are valid.
- [ ] Entry-point scope does not broaden capability scope.
- [ ] Predicates are executable frontend descriptors, not new serialized fields.
- [ ] Optional experiences and unsupported entities do not produce broken shells.
- [ ] Loading, empty, failure and restricted states are defined.
- [ ] New mutations use registered operations with permission and schema checks.
- [ ] Backend handlers authorize the selected resource independently of the UI.
- [ ] Backend operation entitlements are declared and registered, with denied-path tests.
- [ ] Operation scope distinguishes shared resources from organization-specific state and uses trusted memberships.
- [ ] Long-running operations distinguish acceptance, progress and completion.
- [ ] Disabled configuration and missing artifacts remove the intended capability.
- [ ] Other optional plugin implementations and private RHDH APIs are not dependencies.
- [ ] Health uses injected host services; audit/idempotency guarantees are stated honestly.
- [ ] Dynamic exports and the agreed platform version are verified.
- [ ] Tests cover enabled/disabled, matching/nonmatching, denied and failure cases.

### Preview onboarding acceptance

Before declaring an integration ready for a consuming team, SDK maintainers and
that team must complete the following from a fresh clone:

1. In an external repository, install exact published SDK versions with compatible
   Backstage peer dependencies and commit the resulting lockfile. In this
   monorepo, check out the agreed SDK revision, run `./install-deps` from the root,
   and include the plugin in root workspace/CI configuration. Keep in-repository
   SDK dependencies as `workspace:^` and use the shared root lockfile.
2. Run the consuming repository's type, lint and test checks, build the required
   plugin packages, and export the plugin dynamically. For in-repository work,
   use the checks below. Install the artifact on the recorded RHDH baseline
   without importing its implementation into the host plugin.
3. Verify a supported contribution and operation, including nonmatching content,
   disabled configuration, permission/entitlement denial, and contained failures.
4. Record the results and resolve or explicitly exclude required unsupported
   behavior before the consuming team depends on it.

APME provides an external integration reference in
[ansible/apme](https://github.com/ansible/apme). Each consuming team's plugin
still needs fresh-clone acceptance. Success in an existing developer checkout
does not prove reproducibility, and package publication alone does not complete
the consuming team's acceptance checks.

### Repository checks

From the root, run the repository's normal checks:

```bash
yarn tsc
yarn lint:all
yarn test
```

For focused native integration tests, use the `yarn test --runInBand ...`
command in the [NFS composition guide](portal-sdk-nfs-composition.md).

## Troubleshooting

**Installed plugin has no contribution:** check native feature discovery,
`api:portal/contributions`, manifest references, current subject scope,
configuration, experience, permissions and entitlements. Inspect host rejection
diagnostics before changing the loader.

**Action is visible but execution fails:** inspect registered operation ID,
REST exposure, schemas, caller permission, handler resource checks and current
organization behavior. Do not weaken authorization to bypass a denied decision.

**Changes do not appear in RHDH:** rebuild/re-export the affected consumers and
follow the local deployment cache/restart procedure. Source app success does not
prove a packed dynamic artifact was rebuilt.

## Related documentation

- [SDK architecture](portal-sdk-architecture.md)
- [Native NFS host integration](portal-sdk-nfs-composition.md)
- [Implementation scope and remaining work](portal-plugin-factory-implementation-guide.md)
- [Frontend declaration contracts](../plugins/portal-extension-api.md)
- [Backend SDK services](../plugins/portal-plugin-node.md)
- [Shared frontend utilities](../plugins/portal-plugin-sdk.md)
- [Theme-adaptive design tokens](portal-sdk-design-tokens.md)
