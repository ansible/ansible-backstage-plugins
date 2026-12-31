import {
  coreServices,
  createServiceFactory,
  createServiceRef,
  type ServiceRef,
} from '@backstage/backend-plugin-api';

/** A dependency probe must reject on failure and honor cancellation. */
export interface PortalReadinessCheck {
  id: string;
  check(signal: AbortSignal): Promise<void>;
}

export interface PortalReadinessOptions {
  requiredChecks: readonly string[];
  timeoutMs?: number;
  cacheTtlMs?: number;
}

export interface PortalReadinessSnapshot {
  ready: boolean;
  checks: Record<string, 'ready' | 'unavailable' | 'unregistered'>;
}

type CheckState = {
  check: PortalReadinessCheck['check'];
  cached?: { available: boolean; completedAt: number };
  inFlight?: Promise<boolean>;
  controller?: AbortController;
};

/** Root-scoped, bounded dependency checks. Push-based health reports are separate. */
export class PortalReadiness {
  private readonly checks = new Map<string, CheckState>();
  private readonly required: ReadonlySet<string>;
  private readonly timeoutMs: number;
  private readonly cacheTtlMs: number;
  private running = false;

  constructor(options: PortalReadinessOptions) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.cacheTtlMs = options.cacheTtlMs ?? 5_000;
    if (
      !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs <= 0 ||
      this.timeoutMs > 2_147_483_647 ||
      !Number.isSafeInteger(this.cacheTtlMs) ||
      this.cacheTtlMs < 0
    ) {
      throw new Error(
        'Readiness timeoutMs must be positive and cacheTtlMs non-negative integers',
      );
    }
    if (options.requiredChecks.some(id => !/^[a-z][a-z0-9.-]*$/.test(id))) {
      throw new Error(
        'Readiness check IDs must start with a letter and contain lowercase letters, digits, dots, or hyphens',
      );
    }
    this.required = new Set(options.requiredChecks);
  }

  /** Called by the root lifecycle after backend initialization. */
  markStarted(): void {
    this.running = true;
  }

  /** Stop accepting traffic and cancel outstanding probes before shutdown. */
  markStopping(): void {
    this.running = false;
    for (const state of this.checks.values()) state.controller?.abort();
  }

  /** Register once per ID; unregister during contributor shutdown. */
  register({ id, check }: PortalReadinessCheck): () => void {
    if (!/^[a-z][a-z0-9.-]*$/.test(id) || this.checks.has(id)) {
      throw new Error(`Invalid or duplicate readiness check ID: ${id}`);
    }
    const state: CheckState = { check };
    this.checks.set(id, state);
    return () => {
      if (this.checks.get(id) === state) {
        state.controller?.abort();
        this.checks.delete(id);
      }
    };
  }

  private probe(state: CheckState): Promise<boolean> {
    if (state.inFlight !== undefined) return state.inFlight;
    if (
      state.cached &&
      performance.now() - state.cached.completedAt < this.cacheTtlMs
    ) {
      return Promise.resolve(state.cached.available);
    }
    const controller = new AbortController();
    state.controller = controller;
    let timeout: ReturnType<typeof setTimeout>;
    const aborted = new Promise<never>((_resolve, reject) => {
      controller.signal.addEventListener(
        'abort',
        () => reject(new Error('Readiness probe aborted')),
        { once: true },
      );
      timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    });
    state.inFlight = Promise.race([
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return state.check(controller.signal);
      }),
      aborted,
    ])
      .then(
        () => true,
        () => false,
      )
      .then(available => {
        state.cached = { available, completedAt: performance.now() };
        return available;
      })
      .finally(() => {
        clearTimeout(timeout);
        controller.abort();
        state.controller = undefined;
        state.inFlight = undefined;
      });
    return state.inFlight;
  }

  /** Missing required checks and failed/expired probes cannot establish readiness. */
  async snapshot(
    options: { includeOptional?: boolean } = {},
  ): Promise<PortalReadinessSnapshot> {
    if (!this.running) return { ready: false, checks: {} };
    const checks: PortalReadinessSnapshot['checks'] = {};
    const entries = [...this.checks].filter(
      ([id]) => this.required.has(id) || options.includeOptional,
    );
    await Promise.all(
      entries.map(async ([id, state]) => {
        const available = await this.probe(state);
        checks[id] = available ? 'ready' : 'unavailable';
      }),
    );
    // A completed contributor can be replaced while another probe is pending.
    for (const [id, state] of entries) {
      if (this.checks.get(id) !== state) checks[id] = 'unregistered';
    }
    for (const id of this.required) {
      if (!this.checks.has(id)) checks[id] = 'unregistered';
    }
    return {
      ready:
        this.running && [...this.required].every(id => checks[id] === 'ready'),
      checks,
    };
  }
}

function createReadinessFactory(
  service: ServiceRef<PortalReadiness, 'root', 'singleton'>,
  options: { defaultRequiredChecks?: readonly string[] } = {},
) {
  return createServiceFactory({
    service,
    deps: {
      config: coreServices.rootConfig,
      lifecycle: coreServices.rootLifecycle,
    },
    factory({ config, lifecycle }) {
      const prefix = 'portal.health.readiness';
      const readiness = new PortalReadiness({
        requiredChecks:
          config.getOptionalStringArray(`${prefix}.requiredChecks`) ??
          options.defaultRequiredChecks ??
          [],
        timeoutMs: config.getOptionalNumber(`${prefix}.timeoutMs`),
        cacheTtlMs: config.getOptionalNumber(`${prefix}.cacheTtlMs`),
      });
      lifecycle.addStartupHook(() => {
        readiness.markStarted();
      });
      lifecycle.addBeforeShutdownHook(() => {
        readiness.markStopping();
      });
      return readiness;
    },
  });
}

/** Generic default has no feature-specific requirements; hosts supply policy. */
export const portalReadinessServiceRef = createServiceRef<PortalReadiness>({
  id: 'portal.readiness',
  scope: 'root',
  defaultFactory: service => Promise.resolve(createReadinessFactory(service)),
});

/** Install a host policy that remains overridable through backend configuration. */
export function createPortalReadinessServiceFactory(
  options: {
    defaultRequiredChecks?: readonly string[];
  } = {},
) {
  return createReadinessFactory(portalReadinessServiceRef, options);
}
