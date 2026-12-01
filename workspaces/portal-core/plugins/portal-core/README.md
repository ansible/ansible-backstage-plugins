# @ansible/portal-core

Singleton provider for the Portal plugin extension system. Must be loaded before any portal content plugin in RHDH so that @ansible/portal-extension-api is available as a shared module federation singleton.

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

For host setup and contribution contracts, see the [Portal SDK author guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/next/portal-sdk-plugin-author-guide.md).

## Native Scaffolder field validation

The `@ansible/portal-core/scaffolder` entry is a frontend module for the installed
Backstage Scaffolder plugin. It replaces only `api:scaffolder/form-fields` to reject
duplicate contributor names, collisions with reserved built-in fields, and invalid
field registrations. The stock Templates/Tasks page, routes and built-in fields
remain owned by Scaffolder. Contributor registration does not change.

A source host installs the stock plugin and module together:

```tsx
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-core/scaffolder';

const features = [scaffolderPlugin, portalScaffolderModule];
```

The existing Portal Core dynamic artifact exports this additional frontend
module. RHDH's native feature discovery loads it alongside the Portal plugin and
navigation module. Install the updated Portal Core artifact in a compatible native
host that already provides Scaffolder. No separate plugin package, duplicate
Templates page, or legacy mount-point configuration is required. The module is
ignored when Scaffolder is absent, so hosts without templates remain usable.

Install one owner of the form-fields API override. Do not install this module
alongside `createPortalScaffolderPlugin()` or another module overriding the same
API. Hosts with an existing override must reconcile their behavior with this
validation implementation. Another override can replace the API and remove these
checks. This integration does not change `/create` or retire legacy routes.
