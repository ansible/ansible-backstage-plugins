# @ansible/backstage-rhaap-common

Compatibility library for existing consumers and remaining shared Git utilities. Source:
`workspaces/aap/plugins/backstage-rhaap-common`.

## Responsibilities

AAP exports forward to their new owners. SCM utilities and other not-yet-moved
shared exports remain here temporarily.

Backend modules consume `ansibleServiceRef` to access the AAP service through
dependency injection. Frontend consumers use browser-safe exports and the
Portal/backend API seams rather than transporting AAP credentials directly.

## AAP service registration

`@ansible/aap-node` owns the reusable `AAPClient`, configuration/organization
helpers, service contracts and references. `@ansible/aap-backend` supplies
`ansibleServiceFactory` and its loadable default export. The service ID remains
`rhaap.client.service`, with plugin scope and no default factory.

### Breaking installation change

The catalog default and alpha loaders no longer register the AAP client factory.
Every installation using AAP modules must explicitly install `@ansible/aap-backend`
or supply its own implementation of `ansibleServiceRef`. Updating imports or
embedding the package in a dynamic artifact does not install the service.

This requirement applies to catalog, auth, scaffolder and JIT user provisioning,
including installations that enable only some of those modules.

### Native Backstage hosts

Add the backend feature once in the host:

```ts
import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();
backend.add(import('@ansible/aap-backend'));
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-rhaap'));
backend.add(
  import('@ansible/backstage-plugin-auth-backend-module-rhaap-provider'),
);
backend.add(import('@ansible/plugin-scaffolder-backend-module-aap'));
backend.add(
  import(
    '@ansible/backstage-plugin-catalog-backend-module-rhaap-user-provisioner'
  ),
);
// Also install the underlying catalog, auth and scaffolder backend plugins.
```

Named module registrations need the same explicit service owners. A source host
that supplies a custom `ansibleServiceRef` factory instead of the default
`@ansible/aap-backend` loader must also register the named
`rhaapOrganizationServiceFactory` from `@ansible/aap-backend`, or supply its own
trusted root-scoped `portalActiveOrganizationServiceRef` factory from
`@ansible/portal-plugin-node`. A custom AAP client alone does not verify organization
membership. The catalog loaders no longer install the resolver, and the SDK's
`portal.organization.id` fallback is not a membership check.

Keep exactly one factory for each service. Hosts using the default AAP backend
loader receive both factories automatically and must not add a second resolver.
The `useHostOrganizationResolver` startup guard applies only when that loader is
installed; omitting the loader also omits its guard. See the
[organization resolver migration guidance](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/aap/plugins/aap-backend/README.md#organization-resolver-migration)
for source and dynamic host alternatives. All existing service IDs and scopes
remain unchanged.

### RHDH dynamic installations

1. Export the backend with
   `yarn workspace @ansible/aap-backend export-dynamic --clean`.
2. Rebuild or obtain the updated catalog artifact for the selected split AAP
   module or deprecated combined shim, keeping the required default/alpha entry.
3. In the same deployment configuration update, replace the previous catalog
   artifact with that updated artifact and enable the backend's `dist-dynamic`
   artifact. Do this before restarting or rolling out the deployment. The old
   catalog loader registers the client factory automatically, even when the host
   has no explicit factory registration, and must not remain loaded alongside
   the new backend.
4. Remove any explicit legacy client factory registration if the deployment has
   one. Keep exactly one AAP service owner and choose either the split catalog
   modules or the deprecated combined catalog shim, never both.
5. Apply the combined configuration and restart or roll out the deployment.

Both the split AAP catalog and deprecated shim loaders require this explicit
client service installation. Their default and alpha entries do not supply the
AAP client factory.

For dynamic JIT provisioning, the split AAP catalog alpha entry supplies the
shared root `userProvisionerRef` factory. The deprecated shim default/alpha retain the shared root provisioner.
The AAP backend loader owns organization membership resolution. Upgrade that
backend and the deprecated catalog artifact in one rollout; mixed versions can
either lose AAP membership validation or fail with duplicate resolver factories.
See the [coordinated upgrade and custom resolver instructions](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/aap/plugins/aap-backend/README.md#coordinated-dynamic-upgrade). The split default
entry does not supply those JIT adapters; source hosts can register them explicitly.
The user-provisioner module must register its callback, and the catalog must
connect its provider before JIT requests can succeed. Registration order alone
does not establish readiness; module initialization does not wait for connection.

`backstage-rhaap-common` keeps compatibility exports for external consumers.
Its deprecated factory adapter uses `AAPClient` and `ansibleServiceRef` from
`@ansible/aap-node` directly, without a production dependency on the backend.
Catalog/helper artifacts therefore embed shared libraries without embedding
`@ansible/aap-backend`; the host installs the backend artifact separately.
New client/helper consumers import node directly. Existing callers can retain
the old factory import until the common-package cleanup, but must not register
it alongside the explicitly installed backend factory.

## AAP import migration

`@ansible/backstage-rhaap-common` is deprecated for AAP usage inside
`workspaces/aap`. Import AAP types, permissions, constants and naming helpers
from `@ansible/aap-common`; the reusable client, configuration/organization
helpers, service contracts, references, user provisioning and shared scaffolder
ownership guard from `@ansible/aap-node`; and the installation factory from
`@ansible/aap-backend`.

Auth, the AAP-only scaffolder and the JIT provisioner have no direct dependency
on the legacy package, including their tests, development harnesses and dynamic
build configuration. The retired combined scaffolder package is not restored.
The standalone AAP module keeps its current `aap-api` autocomplete registration.

### Temporary catalog compatibility imports

The catalog split merged under AAP-98845 places its shared implementation in
`@ansible/backstage-rhaap-common/catalog`. Preserve that upstream ownership in
this stack. The remaining direct imports inside `workspaces/aap` are limited to:

- `catalog-backend-module-aap/src/module.ts`: `createCatalogModule`.
- `catalog-backend-module-aap/src/index.test.ts`:
  `resetCatalogModuleSliceGuardForTests`.
- `catalog-backend-module-rhaap/src/index.ts` and `src/module.ts`:
  `createRouter`, `CatalogModuleSlice` and `createCatalogModule`.
- `catalog-backend-module-rhaap/src/index.test.ts`: the router and slice-guard
  test helper, plus the matching catalog-subpath mock.

Both catalog packages retain the dependency and dynamic embedding needed for
that temporary catalog implementation. AAP clients, contracts, service refs,
permissions and organization helpers use the new libraries. Catalog-specific
compatibility cleanup should be coordinated with AAP-98845; the shared catalog
implementation is not relocated again by this client/service refactor.

SCM provider implementation now belongs to content-management, with shared
catalog adapters retained in the legacy package. The deprecated factory adapter
has no production dependency on backend. Retire it with the remaining legacy
common-package exports during follow-on cleanup.

Unmigrated AAP and catalog compatibility exports remain available during the
transition. The Phase 4 APME migration below retires its old entry points rather
than introducing a legacy-common dependency on an APME implementation. Complete
the catalog and SCM follow-on cleanup before removing the legacy package.

The old guard `Symbol.for` key and client log name remain unchanged for
compatibility. The node import-boundary regression check permits only the
listed catalog exports and rejects legacy AAP client/contract imports and
node-to-backend coupling.

## Phase 4: APME import migration

APME no longer imports, depends on or embeds this package. Use these existing
owner/SDK packages instead:

- Repository identity: `@ansible/backstage-apme-common/catalogEntity` and
  `@ansible/backstage-apme-common/normalizeRepoUrl`.
- Dev Spaces behavior: owner-local frontend helpers; generic URL utilities come
  from `@ansible/portal-extension-common`.
- Settings permissions: `@ansible/backstage-apme-common/permissions`; their
  backend resource rules now live in APME's catalog module.
- Git browsing APIs are defined in Content Management's
  `@ansible/plugin-automation-content` frontend package. APME contributes its
  own components through generic Portal contracts and retains an adapter for
  the existing legacy API IDs; it does not import the content implementation.
- Git/Collection permission definitions: Content Management's
  `@ansible/automation-content-common/permissions`. APME's legacy redirect
  requests the same repository-view permission through Backstage's generic
  permission API, without registering another policy.
- SCM clients and token resolution: `@ansible/portal-plugin-node`.

The old `catalogEntity`, `devSpaces` and `permissionRules` entry points and the
APME settings exports are removed in the same update as their repository
consumers. Update external imports of those paths before using this revision.
The unused legacy config-reading Dev Spaces helper is not moved; the content
scaffolder's separate helper remains unchanged. Permission IDs/resource types,
repository keys, API IDs and URL/token behavior are preserved.

## Transitional browsing consumers

Existing browsing pages still use the legacy frontend API, permission and SCM
error subpaths while their separate page relocation is completed. Those paths
forward to Content Management's canonical definitions; the SDK does not own
Git-specific APIs, Collection models or feature permissions. Keep the required
forwards until those consumers have migrated. AAP's reusable common library
no longer forwards content permissions or depends on a content workspace.

## Related modules

- [AAP catalog module](catalog.md): scheduled catalog synchronization.
- [AAP authentication](auth.md): authentication provider.
- [User provisioning](catalog-user-provisioner.md): on-demand catalog users.
- [AAP scaffolder module](scaffolder.md): resource creation and job launch actions.

For provider-specific connection configuration, use the related module's guide.

## Dev Spaces helper migration

APME keeps its repository, branch and pull-request link policy in its frontend
helpers. Content-development keeps its own Dev Spaces adapter and public helper
exports. Neither feature imports the other's implementation. Only repository
URL parsing and URL-fragment joining are shared through
`@ansible/portal-extension-common`; their existing behavior is unchanged.

External callers of the retired legacy `./devSpaces` subpath should use those
generic SDK utilities with their own feature adapter. No APME Dev Spaces helper
subpath is published. Opening a link does not register a service or create a
workspace until the user follows it.

## Phase 4: PAH client ownership

PAH repository validation, collection requests and pagination helpers now live
in the content-management catalog package at
`workspaces/content-management/plugins/catalog-backend-module-content/src/pah/`.
`IAAPService` and `AAPClient` retain the 35 Controller operations;
`isValidPAHRepository` and `syncCollectionsByRepositories` belong to `PAHClient`.
The content provider needs only the content-owned `PAHService` contract.
`Collection` and `CollectionLinks` are defined in Content Management's
`@ansible/content-model`; AAP common no longer exports those PAH types.
The intermediate extraction retained a type-only forward. The final backend
cleanup removes that obsolete forward after its callers migrate.

The default content registration constructs this client. It keeps the existing
`ansible.rhaap` endpoint, token and TLS setting; it does not switch to the
automationHub configuration. Existing repository selection, enable flags,
schedules, request errors, limits, pagination and abort behavior are retained.

A host that overrode the former PAH methods on its custom `IAAPService` must
migrate those overrides to the content owner's PAH service integration.
Overriding the AAP factory now affects Controller operations only. Custom
construction of `PAHCollectionProvider` accepts a `PAHService` rather than the
full Controller interface. Both the provider and service type are exported from
`@ansible/backstage-plugin-catalog-backend-module-content` for host composition;
feature plugins should not import another workspace’s backend implementation.

This client extraction does not change catalog loaders, organization lookup,
combined sync routes, or EE ownership. The following catalog handover handles
owner installation and helper migration. Legacy common remains during that
transition. After the backend and EE build moves, only the documented frontend
compatibility forwards remain until their browsing callers migrate.

## Phase 4: catalog owner handover

Replace the old combined catalog artifact with the updated RHAAP facade and
enable `@ansible/backstage-plugin-catalog-backend-module-content` in the same rollout.
Keep one explicit `@ansible/aap-backend` and the existing EE module.
Use `@ansible/portal-operations-backend/alpha` for the shared root factories.
Never load the old combined artifact or both content entries alongside this setup.
The facade retains organization/JIT adapters and combined status; no `contentContributor` setting is needed.
Custom helpers use their owner packages; manual combined AAP routers must receive `statusSources`.

## EE build ownership handover

The build endpoint and its helpers now belong to
`@ansible/plugin-scaffolder-backend-module-content-development`, not the Content
Management catalog module. The URL remains
`POST /api/catalog/ansible/ee/build`; Content Development registers a catalog
backend module to keep that existing address. Its default loader installs the
module. Catalog-only hosts must explicitly install its `/ee-build` entry instead.
Choose one installation path and replace the old combined catalog artifact in the
same deployment update. Do not load both old and new build route implementations.

The Content Management catalog provider and durable lock from the merged EE
provider migration remain unchanged. This build move does not relocate browsing
pages or change authorization, credential handling, configuration or dispatch
behavior. Remaining legacy frontend forwards still require their consumer
migration before complete old-common package deletion.

## Current legacy remainder after backend migration

The old package now retains only the narrow frontend forwards used by existing
Content Development browsing pages: Git repository APIs, permission objects and
the SCM authentication error code. These are temporary compatibility paths, not
new SDK domain definitions. Remove the forwards and then the package once their
actual browsing callers have migrated. Do not treat the package as EE-only.

AAP identity configuration validation now belongs to aap-node. Owner-local
catalog configuration readers preserve the merged aap/content roots, legacy
rhaap fallback and startup scope. AAP and Content Management catalog packages
expose their configuration helpers through `/catalogConfiguration` for explicit
host composition; feature plugins do not import the other owner's implementation.
The upstream configuration regression cases remain attached to the real owners.

The unused legacy EE lock is removed with the backend exports. The active
Content Management provider/lock and Content Development authoring lifecycle
adapter are unchanged. EE build dispatch remains at the existing catalog URL,
registered by Content Development's loader as documented above.
