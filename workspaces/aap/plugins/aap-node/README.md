# @ansible/aap-node

Reusable backend AAP client, helpers and service contracts. Shared portable
types, constants and permissions remain in `@ansible/aap-common`.

## Exports

- `IAAPService` and the plugin-scoped `ansibleServiceRef`.
- `AAPClient`, implementing the 35-method Controller service contract.
- `getAnsibleConfig`, `getCatalogConfig`, `resolveActiveOrganizations` and
  `findMissingConfiguredOrganizations`.
- Existing client fixtures for compatibility.
- `UserProvisioner`, its consumer/wiring interfaces and `userProvisionerRef`.
- `assertAapScaffolderModuleIsUnique`, shared by the old and new scaffolders.

The configuration schema travels with the client reader. Existing keys,
defaults, Git integration reads, credentials and logging remain
unchanged. This package does not depend on `@ansible/aap-backend`.

## Service installation

Importing this library does not register an AAP service factory. The host
installs `@ansible/aap-backend`, whose default export supplies the factory for
`ansibleServiceRef`. The catalog loaders do not register that factory.

Ordinary consumers request the reference through backend dependency injection.
Direct client construction remains available for the existing root-scoped
organization resolver and deliberately customized host implementations.

PAH collection methods moved out of `AAPClient` and into the content-management
catalog client. Use `@ansible/aap-node` directly for Controller capabilities.
See the [migration guide](../../../../docs/plugins/backstage-rhaap-common.md)
for replacements for the removed legacy exports.

## Trusted AAP organization membership

`RhaapOrganizationResolver` implements the Portal SDK's
`ActiveOrganizationResolver` contract using verified AAP user and team membership.
The reusable implementation and identity configuration helpers live here. Backend
service registration belongs to `@ansible/aap-backend` and is installed by its
default feature loader, independently of catalog ingestion.

Identity roots, publishing modes, organization filtering and failures retain the
same behavior as the legacy catalog adapter. The catalog compatibility exports
forward these helpers rather than maintaining a separate identity policy.
