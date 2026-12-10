# @ansible/aap-backend

Backstage service factory registration for AAP. The reusable `AAPClient`,
configuration readers, organization/job helpers and service contracts live
in `@ansible/aap-node`. Shared types, constants and permissions live in
`@ansible/aap-common`.

## Exports

- Default backend feature loader: installs the AAP client and trusted organization
  membership service factories. It also registers the `aap` plugin and its
  template access service when Controller template access enforcement is enabled.
- `ansibleServiceFactory`: the existing plugin-scoped AAP client factory.
- `rhaapOrganizationServiceFactory`: the root-scoped Portal organization resolver.

The resolver implementation lives in `@ansible/aap-node`. It verifies the signed-in
user against AAP and restricts access to their configured organizations, including
team memberships. Unavailable identity or membership lookup denies access. The
SDK's configured-organization fallback does not establish AAP membership.

The client factory creates the existing node-library client with backend configuration
and a plugin-scoped logger. The service ID remains `rhaap.client.service`, with
plugin scope and no reference default factory. Ordinary backend consumers
request `ansibleServiceRef` from `@ansible/aap-node`.

## Installation

Register the package once in the backend, including dynamic deployments:

```ts
backend.add(import('@ansible/aap-backend'));
```

The catalog loaders no longer supply either AAP service factory. Named modules and
package loaders need the same explicit owner. A custom host factory can be
installed instead; do not install competing explicit factories for the same
service. Dynamic deployments must separately enable the exported backend
artifact; embedding code is not service registration.

### Controller template access

`ansible.templates.view` gates AAP-generated templates only. It does not grant
access to every Controller template: visibility is also intersected with the
signed-in user's Controller access. Git-backed templates remain subject to the
host's Catalog and Scaffolder policies. The deprecated `ansible.history.view`
export is no longer registered; native task history uses Scaffolder permissions.

With `ansible.rhaap.enforceTemplateAccess` enabled, the default loader mounts the
user-authenticated `GET` and `POST` endpoint at
`/api/aap/user-job-template-access`. Use the same loader registration in source
hosts and enable the exported AAP backend artifact in dynamic hosts.
For RHDH 2.1, the backend also requires
`ENABLE_CORE_PERMISSIONS_OVERRIDE=true`, and the native AAP automation
`./template-access` app module must be mounted to publish each user's access.
The matching AAP backend, Catalog, auth and frontend artifacts must be deployed
together. The source app's configuration is not inherited by a dynamic host.
Without enforcement, a Catalog read grant can expose all ingested templates.
A missing endpoint (404) indicates that the access plugin is not mounted; with
the plugin mounted, an unauthenticated GET must return 401. When enforcement is
enabled, startup rejects a missing Catalog permissions override rather than
silently serving unfiltered templates.

The AAP plugin owns the snapshot database and cleanup schedule. Replicas of
that plugin must share its database.

The AAP frontend publishes access to the endpoint. Catalog and Search read the
snapshot using Backstage credentials delegated on behalf of the signed-in user.
Deploy the updated AAP frontend, backend and RHAAP OAuth module together when
upgrading from a build that registered the endpoint under `/api/auth`.
Existing sessions republish their snapshots through the frontend refresh.

## Compatibility and packaging

The legacy backend, client, and configuration exports and the deprecated AAP
client factory adapter are retired. The common package still provides deprecated
frontend compatibility forwards. Install this backend explicitly for service
registration and use `aap-node` for reusable Controller capabilities. Content
Management owns the PAH client.

## Organization resolver migration

The default export is now a feature loader rather than an alias of
`ansibleServiceFactory`. Existing `backend.add(import('@ansible/aap-backend'))`
installations receive both services without additional source-app wiring. Dynamic
exports install the same loader. The resolver does not depend on a catalog plugin
being installed, although it uses the identity configuration under
`catalog.providers.aap` and the legacy `catalog.providers.rhaap` root. Identity
publishers take precedence over job-template-only entries. Conflicting identity
modes or organization lists fail startup, as before.

Remove any separate registration of `rhaapOrganizationServiceFactory` when
installing the default loader. The retired catalog shim no longer supplies an `/organization` adapter. Import
`RhaapOrganizationResolver` from `@ansible/aap-node` if a custom factory needs
the implementation. The source app follows the same registration as dynamic hosts.

### Coordinated dynamic upgrade

Replace the retired `@ansible/backstage-plugin-catalog-backend-module-rhaap`
artifact with `@ansible/backstage-plugin-catalog-backend-module-aap` and
`@ansible/backstage-plugin-catalog-backend-module-content`. Enable
`@ansible/aap-backend` in the same rollout and remove separate legacy resolver
registrations. For JIT deployments, select the AAP catalog `/alpha` entry and
retain `@ansible/backstage-plugin-catalog-backend-module-rhaap-user-provisioner`.
Do not load both the retired combined artifact and the split modules.

Prepare the target configuration before the rollout, keeping the running shim's
`catalog.providers.rhaap` settings intact. If selecting `catalog.providers.aap`,
include the complete identity settings (`sync.orgsUsersTeams`, its schedule,
`orgs`, and `multiOrgEnabled`) and every intended legacy job-template environment.
Reconcile those with deliberate settings already under `aap`; do not overwrite
those settings or leave required environments only under `rhaap`. The whole root
is selected, not merged. The split module rejects an `aap` root containing only
job-template settings when identity remains exclusively under `rhaap`.

Apply the configuration change together with the artifact replacement, not as an
earlier live configuration change. Retain matching identity settings under `rhaap`
while an old shim instance might still restart. Remove obsolete legacy settings
only after the split deployment is verified and old instances are gone.
Do not expose a new `catalog.providers.content` root to an old shim: its loader
rejects that root. Keep configuration revisions paired with their matching
artifacts during rollout and rollback.
Alternatively, consolidate all intended AAP settings under `rhaap` and omit the
`aap` root to use the legacy fallback. See the [catalog migration guide](../../../../docs/plugins/catalog.md#migrating-from-the-retired-catalog-shim)
for status URL compatibility and removed, unused showcase configuration spellings.

Keep the previous complete deployment configuration available for rollback.
Mixing an older catalog artifact that installs its own organization resolver with
the new AAP backend can register duplicate factories. Omitting the trusted AAP
resolver can instead leave only the SDK's configured-organization fallback, which
does not establish membership. Verify organization authorization and JIT login
alongside catalog sync after migration. Legacy configuration roots and existing
HTTP routes remain supported by their owners.

### Custom resolver in source and dynamic hosts

Source hosts may install the named `ansibleServiceFactory` with their own trusted
organization service factory instead of the default loader. Stock RHDH dynamic
loading selects the default export, so it cannot use that named-export example.

For RHDH, keep the AAP backend dynamic artifact enabled and configure:

```yaml
ansible:
  rhaap:
    useHostOrganizationResolver: true
```

In the same rollout, install a separate backend artifact whose default feature
loader supplies exactly one root-scoped `portalActiveOrganizationServiceRef`
factory from `@ansible/portal-plugin-node`. The host implementation must verify
membership and deny access when verification fails. With this option, the AAP
backend still registers `ansibleServiceFactory` but does not register its own
organization resolver, regardless of loader order. The default is `false` and
installs the AAP membership resolver.

When host-resolver mode is enabled, an eager root-service guard requires an
explicitly installed `portal.active-organization` factory. If the custom artifact
is missing or its factory fails to initialize, backend startup fails, even when
`portal.organization.id` is configured and no plugin has requested the resolver.
The generic SDK fallback cannot satisfy this check. The guard runs after all
feature loaders have registered their factories, so either loader order works.
It does not inspect membership itself: the host implementation remains responsible
for verifying users and denying unverified access.

Do not enable this option without the custom resolver artifact. The SDK's
configured-organization fallback is not a substitute for trusted membership
verification. Do not disable the whole AAP backend artifact: consumers still need
its client factory. Embedding the host resolver's library does not register it.
