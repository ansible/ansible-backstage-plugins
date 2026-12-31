# @ansible/portal-plugin-node

## Developer preview

This preview is intended for plugin integration testing. It carries temporary
accepted findings in upstream dependencies and is not a production-readiness
certification. Review the [release limitations and exception policy](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/PUBLISHING.md#reviewing-dependency-exceptions)
and the [current dependency decisions](https://github.com/ansible/ansible-backstage-plugins/blob/main/scripts/sdk-package-validation/audit-exceptions.json)
for affected versions, usage restrictions and expiry before using it in a host.

Server-side SDK for Ansible portal backend plugins. Provides identity middleware, push-based health reporting, structured audit logging, and org-keyed database helpers.

## When to use this package

- You are writing a **backend plugin** (Backstage backend module or Express router) that participates in the Portal ecosystem.
- You need to attach `req.portalContext` (trusted memberships and user ref) to authenticated requests.
- You want to report plugin health to the aggregated health endpoint.
- You want to emit structured audit log entries for state-changing operations.
- You need to scope database queries by organization ID.

## Installation

```bash
yarn workspace my-backend-plugin add @ansible/portal-plugin-node
```

## Quick start

```ts
import {
  createPortalPlugin,
  portalActiveOrganizationServiceRef,
  portalHealthServiceRef,
} from '@ansible/portal-plugin-node';

// Create the SDK instance during backend module initialization:
export const myBackendModule = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'my-module',
  register(reg) {
    reg.registerInit({
      deps: {
        logger,
        httpAuth,
        userInfo,
        scheduler,
        organizations: portalActiveOrganizationServiceRef,
        health: portalHealthServiceRef,
      },
      async init({ logger, httpAuth, userInfo, organizations, health }) {
        const portalPlugin = createPortalPlugin({
          pluginId: 'my-plugin',
          health,
        });
        // Configure logger and attach identity middleware to your router
        const middleware = portalPlugin.createMiddleware({
          httpAuth,
          userInfo,
          logger,
          organizations,
        });
        router.use(middleware);

        // Signal readiness after workers are initialized
        portalPlugin.pushHealthStatus({
          state: 'READY',
          message: 'Workers healthy.',
        });
      },
    });
  },
});
```

## API

### `createPortalPlugin(options)`

Factory that returns a `PortalPlugin` instance. Create one instance during backend module initialization and pass the injected `portalHealthServiceRef` value as `health`. Instances using the same root service and `pluginId` share a `HealthRegistry`; different backend roots have separate storage.

```ts
// `health` is supplied by portalHealthServiceRef in registerInit dependencies.
const portalPlugin = createPortalPlugin({ pluginId: 'my-plugin', health });
```

**Options:**

| Field      | Type                      | Description                                                                                                                                                                                      |
| ---------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pluginId` | `string`                  | Unique stable ID. Convention: `'<team>-<domain>'` (e.g. `'apme'`, `'content-quality'`). Used as the health registry key and `plugin` field in audit events.                                      |
| `health`   | `PortalHealth` (optional) | Injected root-scoped health service. Pass this for reporting to the shipped aggregator, including from separately bundled dynamic plugins. Omitting it selects a separate module-local fallback. |

### `PortalPlugin`

The object returned by `createPortalPlugin`. All methods are documented below.

#### `.createMiddleware(options)`

Creates an Express `RequestHandler` that attaches `req.portalContext` to every authenticated request.

```ts
const middleware = portalPlugin.createMiddleware({
  httpAuth,
  userInfo,
  logger,
  organizations,
});
router.use(middleware);
```

Also configures the plugin's audit emitter with the provided logger.

**Options:**

| Field           | Type                         | Description                                                                        |
| --------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| `httpAuth`      | `HttpAuthService`            | Backstage HTTP auth service                                                        |
| `userInfo`      | `UserInfoService`            | Backstage user info service                                                        |
| `logger`        | `LoggerService`              | Logger for auth failures                                                           |
| `organizations` | `ActiveOrganizationResolver` | Injected host resolver for trusted memberships, independent of identity namespace. |
| `defaultOrgId?` | `string`                     | Deprecated and ignored; configure the host resolver instead.                       |

The middleware never blocks unauthenticated requests — route handlers must check for `req.portalContext` when they require it. Unresolved identity or organization clears any stale context. Missing organization does not fall back to the user's namespace.

`resolvePortalContext` returns `organizationId` for one membership or
`organizationIds` for several; the latter does not choose an active organization.
The AAP adapter validates current direct/team memberships against configured
organizations. Resolver implementations can expose `resolveAll(credentials)`;
the shared `resolveOrganizationMemberships` helper also supports existing
single-organization `resolve(credentials)` adapters.

Operation descriptors default to `organizationScope: 'organization'` and require
one validated organization. Shared-resource operations opt into
`organizationScope: 'shared'`; any granted membership enables their required
capability, subject to operation and resource RBAC. Shared Git repositories need
no AAP ownership annotation or catalog namespace mapping. See the
[operations reference](../../../../docs/plugins/portal-operations-backend.md)
for policy examples and identity compatibility.

**TypeScript augmentation:** Declare `req.portalContext` in your module:

```ts
// In a .d.ts file or at the top of your router file:
declare global {
  namespace Express {
    interface Request {
      portalContext?: PortalContext;
    }
  }
}
```

#### `.pushHealthStatus(status)`

Pushes a health status update to this plugin's registry in the supplied `health` service. The shipped `portal-health-backend` injects the same root service and serves `health.snapshot()` at `GET /api/portal-health/status`.

```ts
// Signal healthy:
portalPlugin.pushHealthStatus({
  state: 'READY',
  message: 'Sync workers healthy.',
});

// Signal degraded (e.g. partial sync failure):
portalPlugin.pushHealthStatus({
  state: 'DEGRADED',
  message: 'Sync failed for org: acme.',
});

// Signal unavailable:
portalPlugin.pushHealthStatus({
  state: 'UNAVAILABLE',
  message: 'DB connection lost.',
});
```

Health states:

| State         | When to use                                                  |
| ------------- | ------------------------------------------------------------ |
| `READY`       | Plugin initialized and all workers are running               |
| `DEGRADED`    | Plugin is running but some functionality is reduced          |
| `UNAVAILABLE` | Plugin failed to initialize or a critical dependency is down |
| `UNKNOWN`     | Initial state before the plugin has reported                 |

With the shared service injected, the status is readable via `GET /api/portal-health/status` (provided by `@ansible/portal-health-backend`). Reports made through the fallback registry do not appear in that service snapshot.

**Deduplication pattern:** Track failure state to avoid pushing `DEGRADED` on every recurring failure:

```ts
let wasDegraded = false;

// In your sync error handler:
if (!wasDegraded) {
  portalPlugin.pushHealthStatus({
    state: 'DEGRADED',
    message: `Sync failed: ${err.message}`,
  });
  wasDegraded = true;
}

// In your sync recovery handler:
if (wasDegraded) {
  portalPlugin.pushHealthStatus({ state: 'READY', message: 'Sync recovered.' });
  wasDegraded = false;
}
```

#### `.emitAuditEvent(event)`

Emits a structured audit log entry. Requires a logger (call `createMiddleware` or `withLogger` first).

```ts
const context = req.portalContext;
if (!context) {
  throw new Error('Authenticated Portal context is required');
}
portalPlugin.emitAuditEvent({
  operationId: 'my-plugin.jobs.launch',
  userId: context.userId,
  organizationId: context.organizationId,
  organizationIds: context.organizationIds,
  input: { jobTemplateId, extraVars },
  outcome: 'SUCCESS',
});
```

**`AuditEvent` fields:**

| Field             | Type                      | Required | Description                                                  |
| ----------------- | ------------------------- | -------- | ------------------------------------------------------------ |
| `operationId`     | `string`                  | ✓        | Dot-namespaced operation ID, e.g. `'my-plugin.jobs.launch'`  |
| `userId`          | `string`                  | ✓        | Catalog user name from `req.portalContext`; may be ID-based. |
| `organizationId`  | `string`                  | —        | Single validated organization, when available.               |
| `organizationIds` | `readonly string[]`       | —        | Trusted memberships; not resource ownership.                 |
| `outcome`         | `'SUCCESS' \| 'FAILURE'`  | ✓        | Result of the operation                                      |
| `input`           | `Record<string, unknown>` | —        | Sanitized input parameters                                   |
| `error`           | `string`                  | —        | Error message on `FAILURE` outcome                           |

#### `.withLogger(logger)`

Configures the audit emitter with a logger. Call this if you need to emit audit events before calling `createMiddleware`.

```ts
const portalPlugin = createPortalPlugin({
  pluginId: 'my-plugin',
  health,
}).withLogger(logger);
```

Returns the same `PortalPlugin` instance for chaining.

#### `.getHealthStatus()`

Returns the current `HealthStatus` for this plugin:

```ts
const status = portalPlugin.getHealthStatus();
// { state: 'READY', message: 'Workers healthy.' }
```

### `createIdentityMiddleware(options)` / `parseEntityRef(ref)`

Lower-level exports if you need to create the identity middleware without a `PortalPlugin` wrapper:

```ts
import { createIdentityMiddleware } from '@ansible/portal-plugin-node';
const middleware = createIdentityMiddleware({
  httpAuth,
  userInfo,
  logger,
  organizations,
});
```

### `portalHealthServiceRef` / `PortalHealth`

The injected root-scoped service owns one `HealthRegistry` per plugin ID. Contributors and the aggregator use the same service instance within a backend root, even when they are bundled separately as dynamic plugins. Each backend root has independent storage.

```ts
// In init({ health }), with deps: { health: portalHealthServiceRef }
const portalPlugin = createPortalPlugin({ pluginId: 'my-plugin', health });
portalPlugin.pushHealthStatus({ state: 'READY', message: 'Workers healthy.' });

// Returns Record<string, HealthStatus> from this backend root's service.
const snapshot = health.snapshot();
```

### Fallback: `getOrCreateHealthRegistry()` / `getAllHealthStatuses()`

When `createPortalPlugin` is called without `health`, it uses a module-local map of `HealthRegistry` instances keyed by plugin ID. `getAllHealthStatuses()` reads only that fallback map. The fallback is separate from the injected service and can be duplicated across separately bundled copies of the SDK.

The shipped `portal-health-backend` always supplies the injected service. Its router uses `getAllHealthStatuses()` only when constructed directly without a health service, for example in standalone usage. Use service injection for host integrations; the fallback does not bridge reports into `health.snapshot()`.

### `withOrganization(orgId, fn)`

Validates a non-empty organization key and passes it to your callback. The
callback must apply the key to its queries; the helper does not create a
transaction or automatically filter queries. Use it for organization-specific
domain state, not to assign an AAP organization to a shared catalog repository.

```ts
import { withOrganization } from '@ansible/portal-plugin-node';

const organizationId = req.portalContext?.organizationId;
if (!organizationId) {
  throw new Error('A single validated organization is required');
}
const results = await withOrganization(organizationId, orgId =>
  db('my_table').where({ org_id: orgId }).select('*'),
);
```

### `AuditEmitter`

The class backing `emitAuditEvent`. For advanced use cases, instantiate directly:

```ts
import { AuditEmitter } from '@ansible/portal-plugin-node';

const emitter = new AuditEmitter('my-plugin', logger);
emitter.emit({ operationId: 'my-plugin.items.delete', ... });
```

## Types

```ts
import type {
  CreatePortalPluginOptions,
  PortalPlugin,
  PortalContext,
  HealthStatus,
  HealthState,
  AuditEvent,
  AuditOutcome,
  IdentityMiddlewareOptions,
} from '@ansible/portal-plugin-node';
```

## Health status in the backend

Plugin health is exposed by `@ansible/portal-health-backend` at `GET /api/portal-health/status`. Register the plugin in your backend:

```ts
// packages/backend/src/index.ts
backend.add(import('@ansible/portal-health-backend'));
```

The frontend `PortalHealthStatus` component (from `@ansible/portal-extension-host`) polls this endpoint and renders the results. See that package's README for usage.

## Catalog entity provider contributions

Use `portalCatalogEntityProvidersServiceRef` to connect backend contributors
through a shared contract without importing another feature workspace. The SDK
contains the registry and interfaces. Contributors supply their own provider
implementations and namespaced IDs; adding a provider needs no SDK changes.

Inject the service into a backend module and register the provider during init:

```ts
reg.registerInit({
  deps: { providers: portalCatalogEntityProvidersServiceRef },
  async init({ providers }) {
    providers.register({ id: 'my-plugin.resources', provider });
  },
});
```

Here `provider` implements the SDK's `CatalogEntityProvider` interface in the
contributing plugin. It supplies `isReady()` and
`withEntityMutation({ entityRef }, operation)`. It must acquire a durable lock
for that entity, invoke and await `operation` exactly once while holding the
lock, and release the lock in `finally`. The SDK does not implement database
locks, connect providers to the catalog or make an in-memory lock safe across
multiple backend replicas.

The mutation handle exposes:

- `assertLockHeld()`: throw synchronously when this entity’s lock or lease is no
  longer valid. Invalidate the handle before releasing the lock or returning,
  including in `finally`. `isReady()` indicates initialization, not lock ownership.

- `registrationState`: `none`, `pending` or `registered`. Pending writes count
  as replacements for authorization purposes, even before catalog processing
  makes an entity visible.
- `upsert(entity)`: persist pending state before the provider mutation and mark
  it registered only after success. Preserve pending state if interrupted.
- `remove()`: remove only this provider's registration and clear its state.
- `clearRegistration()`: clear bookkeeping after an authorized catalog API
  cleanup. This method must not delete catalog locations or another source's
  entities.

Consumers resolve the provider when handling an operation, not during backend
initialization. Module initialization order is not a provider-readiness
guarantee. Select the ID through trusted host configuration, rather than an
unvalidated form parameter. A registered provider can remain unavailable until
its catalog connection and lock are initialized. Readiness is checked for each
mutation, including calls through a previously resolved handle.

```ts
const provider = providers.get(configuredProviderId);
await provider.withEntityMutation({ entityRef }, async mutation => {
  await authorizeMutation(credentials, entityRef, mutation.registrationState);
  await mutation.upsert(entity);
});
```

The consumer supplies `authorizeMutation` and preserves the initiating caller's
Backstage credentials. It must check create permission, replacement/delete
permission, organization scope and resource access as applicable before any
write. This internal backend registry is **not** a REST endpoint, operation
authorization dispatcher or permission grant. Continue to secure each caller's
transport and effects. Provider IDs are discovery keys, not access controls.

Use a full `kind:namespace/name` reference following Backstage’s default ASCII
catalog naming rules, with each part limited to 63 characters. Mixed case is
canonicalized. Extra separators, whitespace and Unicode names are rejected.
The SDK snapshots each upsert payload when the write is admitted and rejects
an upsert for another entity. Later changes to the caller’s object do not change
the queued write. Mutation handles expire when their callback ends.
All writes must be awaited. The SDK drains accepted writes before returning,
serializes writes within a callback, propagates failures even if a provider
swallows them, and rejects missing, duplicate or premature callbacks. These
guards check `assertLockHeld()` before entering the consumer callback, reading
state and executing queued writes. Providers must also recheck their lease after
their own asynchronous waits, immediately before catalog or state effects. Use
the storage system’s fencing mechanism when required to enforce lease ownership.
Callback timing checks diagnose protocol violations, but cannot prove that a
provider owns a database lock. These are trusted backend interfaces, not a
sandbox for untrusted providers, and cannot repair an incorrect lock implementation.
An error after a write does not roll it back; recover using the provider's
persisted registration state. Do not blindly retry domain effects.

The default service factory provides one registry per backend instance through
Backstage dependency injection. A dynamic distribution using independently
embedded SDK copies can install the explicit root services through
`@ansible/portal-operations-backend/alpha`, alongside its existing host service
composition. Provider implementations remain in their own dynamic bundles.

## Peer dependencies

- `express` ^4
- `@backstage/backend-plugin-api`

## Catalog contributor status and authorization

`portalCatalogStatusSourcesServiceRef` is a root service for read-only status.
Each owner registers a namespaced ID, an `isReady()` callback and `getStatus()`.
Missing, duplicate and unready contributions fail clearly. Status has no entity
mutation or lease API; EE writes use the existing catalog entity-provider service.

Install `@ansible/portal-operations-backend/alpha` once in the host to provide the
same root registry across separately embedded SDK copies. Embedding this library
does not install that factory. Feature plugins consume the SDK reference without
importing another feature workspace's implementation.

`createPermissionCheckMiddleware`, `checkRequireSuperuser` and
`createRequireSuperuserMiddleware` preserve the existing authorization behavior.
The owner supplies `superuserAnnotation`; the SDK does not choose AAP policy.

## Dependency readiness SDK

Use `portalReadinessServiceRef` for bounded, cancellation-aware dependency checks,
separately from the push-based `portalHealthServiceRef` reports. Hosts choose
required contributor IDs; features register and clean up their own checks.
The service handles startup/shutdown, missing contributors, concurrent probes,
and expiring success/failure caches. It contains no AAP-specific policy.

See the [readiness SDK contract and contributor example](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/plugins/portal-readiness.md)
and [infrastructure probes and host migration](https://github.com/ansible/ansible-backstage-plugins/blob/main/docs/plugins/portal-health-backend.md).
