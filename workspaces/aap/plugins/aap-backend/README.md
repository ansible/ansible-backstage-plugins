# @ansible/aap-backend

Backstage service factory registration for AAP. The reusable `AAPClient`,
configuration readers, organization/job/PAH helpers and service contracts live
in `@ansible/aap-node`. Shared types, constants and permissions live in
`@ansible/aap-common`.

## Exports

- Default backend feature loader: installs the AAP client and trusted organization
  membership service factories together.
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

## Compatibility and packaging

The legacy common package forwards client/configuration exports to `aap-node`.
Its deprecated factory adapter also uses node directly and has no runtime
dependency on this backend package. This preserves the old factory import for
existing consumers without embedding the backend in catalog/helper artifacts.
Hosts whose catalog loader still supplies the deprecated factory must defer
explicit backend installation until that catalog registration is removed.
After the catalog handover, hosts install this backend explicitly. Do not
register its factory alongside the deprecated factory. Remove the legacy adapter
during the common-package cleanup. Embedding a package does not install its
service factory.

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
installing the default loader. The legacy catalog `/organization` export remains
a compatibility adapter, but its package loader no longer registers that factory.
The source app follows the same package registration as dynamic hosts.

### Coordinated dynamic upgrade

Upgrade `@ansible/aap-backend` and the deprecated catalog shim
`@ansible/backstage-plugin-catalog-backend-module-rhaap` together, including its
alpha entry if used. Prepare both artifacts, replace both in the same deployment
configuration, remove separate legacy resolver registrations, then roll out the
host once. Keep the previous pair available for rollback. Do not roll out either
artifact independently.

The mixed versions are unsupported:

- New catalog with old backend: neither loader installs the AAP membership
  resolver. The generic SDK can fall back to `portal.organization.id`, which
  does not verify the user's AAP membership. A successful startup is not evidence
  of a safe upgrade.
- Old catalog with new backend: both loaders install `portal.active-organization`,
  and the backend rejects the duplicate service factories during startup.

The same principle applies when replacing a custom resolver owner: change its
registration and the AAP loader configuration in one rollout.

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
