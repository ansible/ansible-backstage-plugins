# @ansible/portal-core

Singleton provider for the Portal plugin extension system. Must be loaded before any portal content plugin in RHDH so that @ansible/portal-extension-api is available as a shared module federation singleton.

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

For host setup and contribution contracts, see the [Portal SDK author guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/next/portal-sdk-plugin-author-guide.md).

## Optional native Scaffolder field validation

Portal Core does not override the host's `api:scaffolder/form-fields` API.
Upgrading this artifact preserves existing Scaffolder overrides and does not
install a validation module automatically.

Hosts can opt into Portal field validation by installing the separate
[`@ansible/portal-scaffolder-module`](../portal-scaffolder-module/README.md)
frontend module artifact. Source hosts can instead compose
`createPortalScaffolderModule()` from `@ansible/portal-extension-host/alpha`.
Install only one owner of the form-fields API override; do not combine the
optional module with the existing `createPortalScaffolderPlugin()` wrapper.
