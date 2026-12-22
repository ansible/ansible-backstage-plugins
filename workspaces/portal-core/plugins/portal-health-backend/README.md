# @ansible/portal-health-backend

Backstage backend plugin that aggregates portal plugin health statuses and exposes them at GET /api/portal-health/status. Reads `health.snapshot()` from the injected root-scoped `portalHealthServiceRef`. Contributors inject that service and pass it to `createPortalPlugin({ pluginId, health })` before calling `pushHealthStatus()`. The SDK's module-local fallback registry is separate and is not included in this snapshot.

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

For host setup and contribution contracts, see the [Portal SDK author guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/next/portal-sdk-plugin-author-guide.md).

## Standard infrastructure probes

The package exports `portalRootHealthServiceFactory` for Backstage's existing
`/.backstage/health/v1/liveness` and `/.backstage/health/v1/readiness` routes.
The native host requires AAP for readiness by default. Liveness is process-only;
probe responses are minimal and anonymous. Diagnostic `/api/portal-health/status`
requires a user/service principal. The short `/health/live` and `/health/ready`
aliases are not registered.

If a user cannot log in, they can probe
`GET /.backstage/health/v1/liveness` and
`GET /.backstage/health/v1/readiness` without signing in. These routes return
only a minimal status; they do not expose per-plugin diagnostic messages.
`GET /api/portal-health/status` provides those details to authenticated callers.

Custom/RHDH hosts must install the root services explicitly; a diagnostic dynamic
plugin alone cannot make standard readiness AAP-aware. See the
[Kubernetes configuration, API authentication and host integration guide](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/plugins/portal-health-backend.md).
