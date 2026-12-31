export interface Config {
  portal?: {
    health?: {
      /** @visibility backend */
      readiness?: {
        /** Required contributor IDs. Missing contributors fail readiness. */
        requiredChecks?: string[];
        /** Probe deadline, including response-body consumption. Default 5000. */
        timeoutMs?: number;
        /** Maximum completed-result cache age. Default 5000; zero disables caching. */
        cacheTtlMs?: number;
      };
    };
  };
}
