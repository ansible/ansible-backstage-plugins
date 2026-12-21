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

## Infrastructure liveness and readiness

`portal-health-backend` owns `GET /health/live` and `GET /health/ready` at the
backend root. These two infrastructure probes allow anonymous requests and
return `Cache-Control: no-store` with minimal status responses. They do not
return contributor IDs, configuration, credentials, or upstream error details.

| Endpoint        | Result                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health/live`  | 200 with `{ "status": "ok" }`; does not contact AAP                                                                                             |
| `/health/ready` | 200 with `{ "status": "ok" }` only after startup and while every required dependency is ready; otherwise 503 with `{ "status": "unavailable" }` |

Liveness does not establish readiness: AAP failure must not cause a portal
process restart loop. Probe availability does not depend on Backstage login or
probe credentials. Root-health errors return a minimal 503 response, including
on custom hosts. Readiness becomes 503 before shutdown. Successful checks do not override startup/shutdown state.

The native Portal host requires the `aap` contributor by default, even if the
configuration key is omitted. An absent required contributor also produces 503.
The AAP contributor is installed by `aap-backend`, independently of catalog,
OAuth provider registration, and Controller template-access enforcement.
It uses `ansible.rhaap.baseUrl`, `ansible.rhaap.token`, and the existing
`ansible.rhaap.checkSSL` transport policy to call `/api/gateway/v1/me/`.
It requires a valid gateway identity response from that endpoint and rejects
redirects, including redirects to login pages. Missing configuration, rejected
credentials, malformed responses, network errors, and timeouts fail the check.
This validates gateway connectivity and credentials, not every downstream AAP
service or job permission.

```yaml
portal:
  health:
    readiness:
      requiredChecks: [aap]
      timeoutMs: 5000
      cacheTtlMs: 5000
```

The deadline covers both fetching headers and reading the body. Concurrent
requests share the same probe. Completed successes and failures are cached
for at most `cacheTtlMs`; expired results trigger a fresh bounded probe rather
than establish readiness. Thus outage detection can lag by the cache TTL plus
the probe timeout. Zero cache TTL disables completed-result caching.

A future host that can operate without AAP can explicitly set `requiredChecks:
[]`. Optional contributors are not probed by normal readiness requests; their
failures do not gate traffic. Feature operations still handle their own AAP
failures. See the [SDK readiness contract](portal-readiness.md) for diagnostics.

## Kubernetes probes and migration

Use standard Kubernetes HTTP probes without an authorization header or a probe
secret. This container-spec fragment assumes the backend listens on port 7007:

```yaml
startupProbe:
  httpGet:
    path: /health/live
    port: 7007
  periodSeconds: 5
  timeoutSeconds: 2
  failureThreshold: 60
livenessProbe:
  httpGet:
    path: /health/live
    port: 7007
  periodSeconds: 10
  timeoutSeconds: 2
  failureThreshold: 3
readinessProbe:
  httpGet:
    path: /health/ready
    port: 7007
  periodSeconds: 10
  timeoutSeconds: 7
  failureThreshold: 1
```

The startup probe gives this example up to five minutes to begin responding.
It uses liveness so an AAP outage does not block startup and cause restart loops.
The readiness timeout exceeds the default five-second dependency deadline;
increase it if `portal.health.readiness.timeoutMs` is increased. Adjust the
port, startup budget, intervals, and failure thresholds for the deployment.
Kubernetes detection time also includes its probe interval and failure threshold,
in addition to the endpoint's cache TTL and dependency timeout. See the
[Kubernetes probe configuration guide](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).

Expose these paths to infrastructure probes through the pod network; exclude
them from public ingress where possible. No detailed diagnostic API becomes
anonymous. No custom probe script, container shell, or token rotation is needed.

The owned native host disables `/.backstage/health/v1/readiness` and
`/.backstage/health/v1/liveness` (404). Migrate infrastructure probes to the new
root URLs before rollout. This change does not update running cluster resources,
credentials, or deployment manifests.

## Authentication of plugin APIs

All other owned plugin APIs require at least a valid Backstage user or service
principal through the default HTTP-router credential policy. Keep
`backend.auth.dangerouslyDisableDefaultAuthPolicy` unset or false; enabling it
bypasses that framework policy. RBAC is an additional authorization layer where
configured; disabling RBAC does not make APIs anonymous. Existing user-only,
organization, ownership, superuser, and per-scan ingest restrictions remain.

`GET /api/portal-health/status` remains the authenticated push-based diagnostic
API. Legacy `/api/catalog/health`, `/api/automation-content/health`, and
`/api/compliance/health` remain available with user/service credentials. Callers
that used anonymous Automation Content or Compliance health requests must
migrate to `/health/live` or provide credentials. Only `/health/live` and
`/health/ready` are anonymous infrastructure probes; `/health/*` is not a
wildcard authentication exemption.

Backstage-managed login, OAuth callbacks, key-discovery, and other authentication
protocol exceptions remain under Backstage's ownership. Custom APIs under that
router still enforce their own credentials: the AAP user-job-template API
requires a user principal before accessing AAP, even though it shares the auth
plugin's router.

## Custom hosts and RHDH

Dynamic installation of the plugin does not replace a host's root services.
Without the root-health adapter, the new readiness route returns 503 rather
than using Backstage's default success response. Custom hosts must explicitly
install all three integrations, as the native
host does in `workspaces/portal-core/packages/backend/src/portalHealth.ts`:

```ts
import { createPortalReadinessServiceFactory } from '@ansible/portal-plugin-node';
import { portalRootHealthServiceFactory } from '@ansible/portal-health-backend';
import { rootHttpRouterServiceFactory } from '@backstage/backend-defaults/rootHttpRouter';

backend.add(
  createPortalReadinessServiceFactory({ defaultRequiredChecks: ['aap'] }),
);
backend.add(portalRootHealthServiceFactory);
backend.add(
  rootHttpRouterServiceFactory({
    configure({ app, applyDefaults }) {
      app.use('/.backstage/health/v1', (_req, res) => {
        res.status(404).end();
      });
      applyDefaults();
    },
  }),
);
backend.add(import('@ansible/portal-health-backend'));
backend.add(import('@ansible/aap-backend'));
```

The generic SDK default has no feature-specific required checks. The host
factory above supplies the AAP default, overridable by configuration. Install
one factory per service and compose with any existing host root-router
customization; do not install conflicting overrides. Preserve `applyDefaults()`
so logging, CORS, rate limiting, error handling, and lifecycle behavior remain.
The same `coreServices.rootHealth` readiness decision backs the anonymous
root probes. RHDH hosts need equivalent supported host-level integration and
probe configuration; merely exporting a dynamic plugin cannot enforce it.
