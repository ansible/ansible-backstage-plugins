# Migrate from @ansible/backstage-rhaap-common

The legacy package has been removed from this repository. Use the packages
that own the features below. Update any source imports, dependencies, and
dynamic plugin embed lists before upgrading to a revision that removes it.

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
4. Remove any explicit legacy client factory registration. Keep exactly one AAP
   service owner. Choose either the split AAP catalog module or the updated
   RHAAP catalog facade for Controller providers. Pair the selected entry with
   the Content Management catalog module for Content and EE catalog providers.
5. Apply the combined configuration and restart or roll out the deployment.
   See [RHDH release packaging](#rhdh-release-packaging) for the downstream
   source pin, export, and verification steps.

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

## AAP import migration

Import AAP types, permissions, constants and naming helpers from
`@ansible/aap-common`. Import the reusable client, configuration and organization
helpers, service contracts and references, user provisioning, and scaffolder
ownership guard from `@ansible/aap-node`. Import the service factory from
`@ansible/aap-backend` and install it once as described above.

Controller catalog providers use the AAP catalog package. Git and Collection
catalog helpers use the Content Management catalog package. Hosts that supplied
a custom combined catalog registration should use the owner packages and shared
status registry described in the catalog handover below.

The scaffolder guard keeps its existing global key. The client log label
`backstage-rhaap-common` is still used by task log filtering.

## Phase 4: APME import migration

The APME plugin in this repository already uses the following owner and SDK
packages:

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

## Replacements for the last frontend exports

- `@ansible/backstage-rhaap-common/permissions`: import AAP Templates and History
  permissions from `@ansible/aap-common`. Other permission owners are listed above.
- `@ansible/backstage-rhaap-common/constants`: import
  `SCM_INTEGRATION_AUTH_FAILED_CODE` from `@ansible/portal-extension-common`.
- `@ansible/backstage-rhaap-common/gitRepositoriesExtensions`: use
  `@ansible/plugin-automation-content/gitRepositoriesExtensions`.
- `@ansible/backstage-rhaap-common/gitRepositoriesCatalog`: use
  `@ansible/plugin-automation-content/gitRepositoriesCatalog`.

The replacement Git APIs keep their existing API IDs and default implementations.
Consumers contributing to another workspace can use the generic Portal SDK
contribution APIs, as the in-repository APME plugin does.

## Downstream source adoption

Before updating a downstream source pin, switch any remaining legacy imports and
remove legacy dependencies and embed entries.

### RHDH release packaging

Use a separate PR in [`ansible/ansible-rhdh-plugins`](https://github.com/ansible/ansible-rhdh-plugins)
to update the `ansible-backstage-plugins` submodule pin, release inventory and
affected profiles together. Use a source revision that includes this removal and
the catalog and EE ownership changes. Stage the submodule pin with
`git add ansible-backstage-plugins` before running the validator.

**AAP package roles in RHDH**

- `@ansible/aap-common` contains shared AAP types and permissions. Bundle it in
  artifacts that use it, as declared by their source packages.
- `@ansible/aap-node` contains the reusable AAP client and service reference.
  Bundle it with backend artifacts that need it.
- `@ansible/aap-backend` is a separately enabled backend artifact. Its default
  loader registers the AAP service and supplies the trusted organization resolver
  unless the host is configured to provide its own. An embed makes library code
  available to an artifact. Enabling the backend installs its service.

**Refresh the release inventory and profiles**

1. In [`release/portal/manifest.json`](https://github.com/ansible/ansible-rhdh-plugins/blob/main/release/portal/manifest.json),
   reconcile `exportScript`, `embeddedPackages`, entries, and requirements with
   the pinned source manifests. Remove the legacy embed from the AAP auth
   provider, split AAP catalog, Content Management catalog, RHAAP catalog facade,
   and JIT user provisioner. Also update the catalog configuration source
   references that still point to deleted files. Verify the full bundle contents
   against the new source because the catalog handover changed other dependencies.
2. For the RHAAP compatibility profile, enable the updated RHAAP catalog facade
   alongside the Content Management catalog module, whose default loader
   registers Content and EE catalog providers. Update the manifest's old
   conflict between those two artifacts. The facade and the split AAP catalog
   module both register Controller providers, so select only one of those
   entries. Enable `@ansible/aap-backend` and use
   `@ansible/portal-operations-backend/alpha` for shared backend services.
3. For profiles that use EE builds, enable the Content Development scaffolder
   backend's default loader or its dedicated `/ee-build` entry exactly once.
   Replace any old combined artifact that registered the build route in the
   same rollout. The endpoint stays at `POST /api/catalog/ansible/ee/build`.
   The standalone entry also needs the host to register and grant
   `ansible.execution-environments.view`. The Content Management catalog module
   registers the permission when installed.

**Validate and deploy**

1. Run the static validator for each affected profile and regenerate the
   source-update validation report for the staged pin. The static report
   verifies source and manifest consistency. Clean exports require a
   separate packaging run.
2. Rebuild the affected profiles from the pinned source. For the standard
   Portal profile, run the following in the RHDH repository with a fresh
   output directory.

   ```bash
   make delivery-package PROFILE=portal OUTPUT=/tmp/portal-candidate
   make delivery-verify OUTPUT=/tmp/portal-candidate
   ```

3. Roll out matching artifacts together. Check that RHDH starts, AAP sign-in
   and organization lookup work, and the expected AAP and Content catalog
   sync status is available. For enabled features, check JIT provisioning
   and the EE build route, including permission enforcement. If the host
   supplies a custom organization resolver, verify that it is installed
   before using the new artifacts.

The downstream guide lists the validator commands and evidence requirements.
See the [RHDH delivery manifest guide](https://github.com/ansible/ansible-rhdh-plugins/blob/main/docs/guides/portal-delivery-manifest.md).

### External APME adoption

The [standalone APME repository](https://github.com/ansible/apme/tree/main/frontend/portal)
has its own adoption script and plugin manifests. Migrate its SCM clients,
repository helpers and frontend compatibility imports, then remove the old
package from its manifests and adoption script before moving to the new source
revision.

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

The catalog handover below covers loader installation and helper migration.
Update the PAH client and the catalog modules together when upgrading from
a release that still uses the AAP service for PAH.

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
behavior.

## Catalog configuration ownership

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
