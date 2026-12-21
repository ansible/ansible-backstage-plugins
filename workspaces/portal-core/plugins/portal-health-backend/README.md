# @ansible/portal-health-backend

Backstage backend plugin that aggregates portal plugin health statuses and exposes them at GET /api/portal-health/status. Reads `health.snapshot()` from the injected root-scoped `portalHealthServiceRef`. Contributors inject that service and pass it to `createPortalPlugin({ pluginId, health })` before calling `pushHealthStatus()`. The SDK's module-local fallback registry is separate and is not included in this snapshot.

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

For host setup and contribution contracts, see the [Portal SDK author guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/next/portal-sdk-plugin-author-guide.md).

## Infrastructure root probes

The plugin owns anonymous `/health/live` and `/health/ready` probes with minimal
status responses. Detailed `/api/portal-health/status` diagnostics require a
Backstage user/service principal. The native host installs the shared root
health implementation, requires the AAP contributor by default, and disables
Backstage's built-in health paths. Custom/RHDH hosts must explicitly install
the root-service policy too; a dynamic plugin alone cannot replace it.

See the [Kubernetes probe configuration, API authentication, and host migration guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/plugins/portal-health-backend.md).
