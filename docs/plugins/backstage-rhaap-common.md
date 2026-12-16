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
backend.add(
  import('@ansible/backstage-plugin-catalog-backend-module-aap/alpha'),
);
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-content'));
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
2. Rebuild or obtain matching split AAP and Content Management catalog artifacts.
   For JIT deployments, select the AAP catalog `/alpha` entry and retain the
   separate `catalog-backend-module-rhaap-user-provisioner` artifact. The retired
   combined shim is not available from this source revision.
3. Prepare a complete configuration for the selected owner roots, including all
   intended AAP identity and job-template environments. Keep the running shim's
   legacy configuration intact until the artifact swap; roots are selected, not
   merged. Follow the [catalog cutover procedure](catalog.md#migrating-from-the-retired-catalog-shim).
4. In one deployment configuration update, replace the combined catalog artifact
   with the split modules, enable the AAP backend's `dist-dynamic` artifact, and
   apply the prepared configuration. Remove any explicit legacy client or
   organization factory registration; keep exactly one AAP service owner.
5. Restart or roll out the deployment. Retain matching legacy identity settings
   while old shim instances might restart, and remove obsolete settings only
   after verifying the split deployment and retiring all old instances.
   See [RHDH runtime and upgrade](#rhdh-runtime-and-upgrade) for the artifact roles.

The split catalog loaders require explicit AAP backend service installation;
embedding the client does not register its factory. The AAP backend loader also
owns trusted organization membership resolution. Replace the old artifacts and
service registrations together to avoid duplicate factories or missing membership
validation. See the [coordinated upgrade and custom resolver instructions](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/aap/plugins/aap-backend/README.md#coordinated-dynamic-upgrade).

For dynamic JIT provisioning, the AAP catalog `/alpha` entry supplies the shared
root `userProvisionerRef` factory. Its default entry does not supply that explicit
factory; source hosts can register it themselves. The separate user-provisioner
module must register its callback, and the catalog must connect its provider
before JIT requests can succeed. Registration order alone does not establish
readiness; module initialization does not wait for connection.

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

The APME plugin, now maintained in [ansible/apme](https://github.com/ansible/apme/pull/993), uses the following owner and SDK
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
contribution APIs, as external APME plugins do.

## Downstream source adoption

Before updating a downstream source pin, switch any remaining legacy imports and
remove legacy dependencies and embed entries.

### RHDH runtime and upgrade

- `@ansible/aap-common` provides shared AAP types and permissions. Bundle it in
  the artifacts that use it.
- `@ansible/aap-node` provides the reusable AAP client and service references.
  Bundle it in the backend artifacts that use it.
- Enable one `@ansible/aap-backend` artifact in the host. Its default loader
  registers the AAP service and supplies the trusted organization resolver
  unless the host is configured to provide its own. Bundling a library makes
  its code available to an artifact. Enabling the backend installs its service.

Use compatible artifacts from the same source revision and replace older
artifacts together in one rollout. Follow the
[catalog owner handover](#phase-4-catalog-owner-handover) for the Controller and
Content catalog entries and the [EE build handover](#ee-build-ownership-handover)
for hosts that use the build route.

The RHDH maintainers' procedure covers advancing the downstream source pin,
updating the release manifest and profiles, and building and verifying release
artifacts. See the [RHDH release packaging procedure](https://github.com/ansible/ansible-rhdh-plugins/blob/main/docs/guides/portal-delivery-manifest.md#upgrading-the-legacy-common-packaging).

### External APME adoption

The [standalone APME repository](https://github.com/ansible/apme/tree/main/frontend/portal)
has its own adoption script and plugin manifests. Migrate its SCM clients,
repository helpers and frontend compatibility imports, then remove the old
package from its manifests and adoption script before moving to the new source
revision.

Saved EE definition browsing and detail pages belong to Content Management.
EE definition creation and build workflows remain in Content Development;
the move preserves the existing catalog API and
`executionEnvironmentsViewPermission`.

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

Use the split Controller catalog entry below. In the same rollout,
replace the previous catalog artifacts and enable the default loader of
`@ansible/backstage-plugin-catalog-backend-module-content` for Content and EE
catalog providers. Enable one `@ansible/aap-backend` and use
`@ansible/portal-operations-backend/alpha` for the shared root services.

### Split AAP catalog

Enable `@ansible/backstage-plugin-catalog-backend-module-aap` for AAP
organization, user, team, and job-template providers. Select its `/alpha`
entry when RHDH uses JIT provisioning because that entry registers the shared
`userProvisionerRef` factory. Use the default entry for installations without
JIT. Select one of the two entries for this artifact.

### Retired RHAAP catalog facade

`@ansible/backstage-plugin-catalog-backend-module-rhaap` and its subpath
exports are removed. Replace the facade with the split AAP and Content Management
catalog modules in the same rollout. Keep `aap-backend` installed for AAP client
and trusted organization services, and keep the separate user-provisioner module
when using JIT login. See [catalog migration](catalog.md#migrating-from-the-retired-catalog-shim).

Legacy `catalog.providers.rhaap` configuration remains a fallback when an
owner-specific root is absent. Removing the package does not remove HTTP
compatibility. Custom combined AAP routers still require `statusSources`.

## EE build ownership handover

The build endpoint and its helpers now belong to
`@ansible/plugin-scaffolder-backend-module-content-development`, not the Content
Management catalog module. The URL remains
`POST /api/catalog/ansible/ee/build`; Content Development registers a catalog
backend module to keep that existing address. Its default loader installs the
module. Catalog-only static hosts must explicitly install its `/ee-build` entry instead.
Choose one installation path and replace the old combined catalog artifact in the
same deployment update. Do not load both old and new build route implementations.

The `/ee-build` subpath is a backend feature entry for direct host composition,
not a build-only RHDH dynamic installer. The current dynamic installer loads the
full Content Development feature loader. Catalog-only RHDH deployments therefore
install that full dynamic plugin unless their host directly adds the subpath.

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
