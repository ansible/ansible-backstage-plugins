# Portal SDK readiness checks

`@ansible/portal-plugin-node` exports `portalReadinessServiceRef`,
`PortalReadiness`, and `createPortalReadinessServiceFactory`. The root-scoped
service shares registrations within one backend root, including contributors
loaded from separate bundles; distinct backend roots have independent state.

Readiness is a pull-based dependency contract. The existing
`portalHealthServiceRef` is a separate push-based reporting mechanism for
`/api/portal-health/status`. A pushed `READY` state has no freshness guarantee
and does not establish dependency readiness.

## Register a contributor

Inject the service into the feature that owns the dependency. The SDK must not
know the dependency's URL, credentials, domain logic, or requiredness policy.

```ts
reg.registerInit({
  deps: {
    readiness: portalReadinessServiceRef,
    lifecycle: coreServices.lifecycle,
    dependency: dependencyServiceRef,
  },
  async init({ readiness, lifecycle, dependency }) {
    const unregister = readiness.register({
      id: 'my-dependency',
      async check(signal) {
        await dependency.checkConnection({ signal });
      },
    });
    lifecycle.addShutdownHook(unregister);
  },
});
```

`dependencyServiceRef` represents the contributor's own service. AAP's complete
implementation is `workspaces/aap/plugins/aap-backend/src/readiness.ts`:
`aap-backend` owns registration and response validation; the client in
`aap-node` owns HTTP and TLS transport. It registers once, independently of
catalog and template-access flags.

`register({ id, check })` returns an unregister function. IDs must start with a
lowercase letter and contain only lowercase letters, digits, dots, and hyphens.
Duplicate registrations reject rather than silently replace another owner.
`check(signal): Promise<void>` resolves on success and rejects on failure.
Honor cancellation in the actual HTTP call and body consumption; a promise
race alone does not cancel network activity. Do not retain a probe signal for
later work: it is aborted when that probe finishes, times out, is unregistered,
or the backend begins shutting down.

## Host policy and snapshots

The host installs `createPortalReadinessServiceFactory({ defaultRequiredChecks
})` and may override its defaults with `portal.health.readiness.requiredChecks`.
Policy and timing configuration are read at service initialization; restart the host
to apply changes. The generic default is an empty required set; the native Portal host explicitly
supplies `['aap']`. Missing required registrations fail readiness. Do not infer
requiredness from the currently configured authentication providers.

`await readiness.snapshot()` returns `{ ready, checks }`. `checks` maps required
IDs to `ready`, `unavailable`, or `unregistered`. Only required contributors are
probed, so optional dependencies cannot delay the traffic-readiness path.
`await readiness.snapshot({ includeOptional: true })` also probes registered
optional contributors for diagnostics. Optional failures never change the
aggregate requiredness decision. Raw exceptions and credentials are not
returned. Backend startup/shutdown always overrides dependency success.

The service factory binds its lifecycle automatically. Direct unit tests may
construct `new PortalReadiness({ requiredChecks, timeoutMs, cacheTtlMs })`,
then call `markStarted()`/`markStopping()` to simulate the host lifecycle.
Those lifecycle methods are for the host/service factory, not contributors.

## Deadlines and freshness

`timeoutMs` defaults to 5000 and must be a positive integer no greater than
2147483647 (the Node.js timer limit). Cache age uses a monotonic clock.
`cacheTtlMs` defaults to 5000 and must be a non-negative safe integer; zero
disables completed-result caching. Both options have backend-only config
schema entries under `portal.health.readiness`.

Concurrent calls share each contributor's in-flight check. Completed results,
including failures, are cached only for the TTL. An expired success cannot be
used while a fresh probe is pending. Failure and cancellation produce
`unavailable`; a later successful check can recover. Unregistering/replacing
a contributor cannot let its old in-flight success establish readiness.

The native host keeps Backstage's anonymous
`/.backstage/health/v1/liveness` and `/.backstage/health/v1/readiness` routes.
Its root-health adapter consumes this SDK; contributors register checks exactly
as above. See the [operator and host integration guide](portal-health-backend.md)
for readiness behavior, Kubernetes timeouts and authenticated diagnostic APIs.
