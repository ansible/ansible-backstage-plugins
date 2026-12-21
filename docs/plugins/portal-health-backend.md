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

## Authenticated liveness and readiness

`portal-health-backend` owns `GET /health/live` and `GET /health/ready` at the
backend root. Both require a Backstage user or service bearer credential and
return `Cache-Control: no-store`. Authentication runs before dependency probes.

| Endpoint        | Authenticated result                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health/live`  | 200 with `{ "status": "ok" }`; does not contact AAP                                                                                             |
| `/health/ready` | 200 with `{ "status": "ok" }` only after startup and while every required dependency is ready; otherwise 503 with `{ "status": "unavailable" }` |

Missing/invalid credentials return 401. Liveness does not establish readiness:
AAP failure must not cause a portal process restart loop. Readiness becomes 503
before shutdown. Successful checks do not override startup/shutdown state.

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

## Probe credentials and migration

Provision a separate Backstage service credential for infrastructure probes;
it must not require interactive AAP login or AAP token refresh. Use the standard
[Backstage external-access configuration](https://backstage.io/docs/auth/service-to-service-auth/)
with access restricted to `portal-health`, for example:

```yaml
backend:
  auth:
    externalAccess:
      - type: static
        options:
          token: ${PORTAL_HEALTH_PROBE_TOKEN}
          subject: portal-health-probe
        accessRestrictions:
          - plugin: portal-health
```

Supply the secret through deployment secret management and send it in the
`Authorization: Bearer ...` header. Do not use URL parameters, commit actual
tokens, or disable backend authentication. User-cookie/limited-access tokens
are not accepted by these probes.

The owned native host disables `/.backstage/health/v1/readiness` and
`/.backstage/health/v1/liveness` (404), rather than leaving anonymous alternate
health routes. Migrate existing probe URLs and configure their authorization
header before deploying this change. This change does not update running
cluster resources, credentials, or deployment manifests.

`GET /api/portal-health/status` remains the push-based plugin-status API.
Existing catalog `/health` routes remain liveness-only for compatibility.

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
The same `coreServices.rootHealth` readiness decision backs the authenticated
root probes. RHDH hosts need equivalent supported host-level integration and
probe configuration; merely exporting a dynamic plugin cannot enforce it.
