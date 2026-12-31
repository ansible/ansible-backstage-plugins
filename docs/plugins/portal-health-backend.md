# @ansible/portal-health-backend

Backend plugin for aggregated Portal plugin health. Source:
`workspaces/portal-core/plugins/portal-health-backend`.

## Integration

Register the backend plugin alongside the Portal root services:

```ts
backend.add(import('@ansible/portal-health-backend'));
```

The endpoint `GET /api/portal-health/status` returns a snapshot keyed by plugin
ID. Contributor backends inject `portalHealthServiceRef` from
`@ansible/portal-plugin-node` and pass it to `createPortalPlugin({ pluginId,
health })`. The aggregator injects the same root-scoped service and returns
`health.snapshot()`. Each backend root has independent storage; separately
bundled dynamic plugins within that root share the injected service.
Reports sent to the SDK's module-local fallback (by omitting `health`) do not
appear in this snapshot. States include `READY`, `DEGRADED`,
`UNAVAILABLE`, and `UNKNOWN`.

## Verification

Look for `portal-health: starting health aggregation endpoint` at startup.
Use the host's authenticated API access to inspect the status endpoint.
A missing report is not proof that a backend is healthy.

The aggregator does not create a UI page or header indicator. See
[portal-plugin-node](portal-plugin-node.md) for backend SDK responsibilities.

## Standard Backstage infrastructure probes

The package exports `portalRootHealthServiceFactory`, an adapter for
`coreServices.rootHealth`. Backstage's default root HTTP router owns the existing
anonymous probe URLs; the Portal does not replace their paths or add aliases.

| Endpoint                          | Result with the Portal adapter                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/.backstage/health/v1/liveness`  | 200 with `{ "status": "ok" }`; does not contact AAP                                                                                 |
| `/.backstage/health/v1/readiness` | 200 with `{ "status": "ok" }` after startup while required dependencies are ready; otherwise 503 with `{ "status": "unavailable" }` |

The native host installs the adapter and requires `aap` by default, even if the
required-check configuration is omitted. Missing required contributors fail
readiness. Startup/shutdown state overrides dependency success. Unexpected
aggregation errors produce a minimal 503 response, without internal details.
Liveness remains independent of AAP and interactive authentication. No probe
credential, authorization header, or custom probe script is required.

Users who cannot sign in can also call these two standard probe URLs without
a session or service credential. Liveness establishes that the backend responds;
readiness reports whether startup and required dependency checks pass. Neither
probe verifies the complete browser login flow. Detailed per-plugin messages
remain available through the authenticated `/api/portal-health/status` API.

The AAP contributor is installed by `aap-backend`, independently of catalog,
OAuth registration and template-access flags. It uses `ansible.rhaap.baseUrl`,
`ansible.rhaap.token`, and the existing `ansible.rhaap.checkSSL` transport policy
to call `/api/gateway/v1/me/`. It rejects missing configuration, rejected service
credentials, malformed identity responses, redirects, network errors and
timeouts. This validates gateway connectivity and credentials, not every
downstream AAP service or job permission.

```yaml
portal:
  health:
    readiness:
      requiredChecks: [aap]
      timeoutMs: 5000
      cacheTtlMs: 5000
backend:
  health:
    headers:
      Cache-Control: no-store
```

The native host sets the response header using Backstage's supported
`backend.health.headers` configuration. Custom hosts should configure it too.
The probe deadline covers fetching headers and consuming the body. Concurrent
requests share a probe. Completed successes and failures are cached for the TTL;
expired results trigger a fresh bounded check. Endpoint outage detection can lag
by cache TTL plus timeout. Zero TTL disables completed-result caching.

A future host that can operate without AAP can set `requiredChecks: []`.
Optional contributors do not delay or gate normal readiness requests. Feature
operations still handle their own dependency failures. See the
[SDK readiness contract](portal-readiness.md) for contributor and diagnostic APIs.

## Kubernetes configuration and compatibility

Deployments already using the standard Backstage probe URLs do not need path
changes in Helm values, Operator configuration or Deployment manifests. They
must review the new AAP-required readiness behavior and their probe timeout.
This container-spec example assumes the backend listens on port 7007:

```yaml
startupProbe:
  httpGet:
    path: /.backstage/health/v1/liveness
    port: 7007
  periodSeconds: 5
  timeoutSeconds: 2
  failureThreshold: 60
livenessProbe:
  httpGet:
    path: /.backstage/health/v1/liveness
    port: 7007
  periodSeconds: 10
  timeoutSeconds: 2
  failureThreshold: 3
readinessProbe:
  httpGet:
    path: /.backstage/health/v1/readiness
    port: 7007
  periodSeconds: 10
  timeoutSeconds: 7
  failureThreshold: 1
```

The startup example allows up to five minutes to begin responding. Startup and
liveness use the process-only probe so an AAP outage cannot cause restart loops.
The readiness timeout exceeds the default five-second dependency deadline;
increase it when `portal.health.readiness.timeoutMs` increases. Tune the port,
startup budget, intervals and thresholds for the deployment. Kubernetes detection
time also includes probe scheduling and failure thresholds. See the
[Kubernetes probe guide](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).

Readiness now returns 503 when required AAP connectivity or credentials fail,
potentially removing every instance from traffic during an AAP outage. The
standard paths remain compatible, but this is an operational behavior change.
The short `/health/live` and `/health/ready` aliases are not registered.
Keep infrastructure probe paths off public ingress where possible. No running
cluster resources, credentials or deployment manifests are changed here.

## Authentication of plugin APIs

Other owned plugin APIs require a valid Backstage user or service principal.
Keep `backend.auth.dangerouslyDisableDefaultAuthPolicy` unset or false. RBAC is
an additional authorization layer where configured; disabling RBAC does not
make APIs anonymous. Existing user-only, organization, ownership, superuser and
per-scan ingest restrictions remain.

`GET /api/portal-health/status` remains the authenticated diagnostic API.
Legacy `/api/catalog/health`, `/api/automation-content/health` and
`/api/compliance/health` remain available with user/service credentials. Anonymous
Automation Content or Compliance health callers must authenticate or switch to
the standard liveness endpoint. This is a backward-incompatible API change.

Backstage-managed login, OAuth callback and authentication protocol exceptions
remain intact. Custom APIs under its auth router enforce their own credentials:
the AAP user-job-template API requires a user before accessing AAP.

## Custom hosts and RHDH

The native host installs these root services explicitly. Custom/RHDH hosts need
equivalent supported integration; installing the diagnostic dynamic plugin alone
does not replace the host's root-health service or make readiness AAP-aware.
Without the adapter, Backstage retains its own default readiness policy. Adding
the AAP contributor alone does not change what the standard HTTP probe reports.

```ts
import { createPortalReadinessServiceFactory } from '@ansible/portal-plugin-node';
import { portalRootHealthServiceFactory } from '@ansible/portal-health-backend';

backend.add(
  createPortalReadinessServiceFactory({ defaultRequiredChecks: ['aap'] }),
);
backend.add(portalRootHealthServiceFactory);
backend.add(import('@ansible/aap-backend'));
backend.add(import('@ansible/portal-health-backend'));
```

The SDK default has no feature-specific requirements. The host factory supplies
the configurable AAP policy. Install one factory per service and compose with
existing host customization. Keep Backstage's default root router; if the host
already customizes it, preserve `applyDefaults()` so the standard routes and
middleware remain. No Portal-specific root-router override is required.
The same `coreServices.rootHealth` decision serves the standard probes.
Restart the host to apply readiness policy or timing changes.
