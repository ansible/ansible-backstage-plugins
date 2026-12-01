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

Hosts providing their own trusted membership resolver can install the named
`ansibleServiceFactory` with their custom organization service factory instead of
the default loader. Do not install competing explicit factories for the same
service. The named client factory retains its existing service ID and scope.
