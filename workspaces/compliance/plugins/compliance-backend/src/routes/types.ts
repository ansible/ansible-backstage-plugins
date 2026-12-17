import type express from 'express';
import type {
  HttpAuthService,
  LoggerService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import type {
  ActiveOrganizationResolver,
  PortalOperations,
} from '@ansible/portal-plugin-node';
import type { ComplianceService } from '../service/ComplianceService';
import type { ComplianceDatabase } from '../database/ComplianceDatabase';

export interface SharedState {
  retentionDays: number;
  /**
   * Max age (minutes) of a per-scan ingest token (ADR-010) before it is
   * rejected, even if it otherwise matches. Configurable via
   * `ansible.compliance.ingestTokenTtlMinutes` (default: 60).
   */
  ingestTokenTtlMinutes: number;
  staleScanThrottle: Map<string, number>;
  parseInProgress: Set<string>;
  executionReconcileThrottle: Map<string, number>;
  STALE_CHECK_INTERVAL_MS: number;
}

export interface RouterDependencies {
  logger: LoggerService;
  service: ComplianceService;
  database: ComplianceDatabase;
  httpAuth?: HttpAuthService;
  permissions?: PermissionsService;
  state: SharedState;
  /**
   * The host's operation registry (`@ansible/portal-plugin-node`). The
   * legacy transport adapters for compliance's four registered operations
   * (`routes/scans.ts`'s `POST /scan`, `routes/remediation.ts`'s
   * `POST /remediate`, `routes/profiles.ts`'s `POST`/`DELETE
   * /compliance-profiles`) call `operations.execute()` when this — along
   * with `httpAuth` and `permissions` above — is present. `execute()`
   * enforces the operation's permission, validates its `inputSchema` via
   * AJV, and emits the SUCCESS/FAILURE audit event; this replaces the
   * route-level `requirePermission()` + manual validation + manual
   * `emitAuditEvent()` those four handlers used before. Like `httpAuth`/
   * `permissions`. When omitted (unit tests), adapters fall back to calling
   * the handler in `operations.ts` directly, same as `requirePermission()`.
   */
  operations?: PortalOperations;
  /**
   * Always wired from `plugin.ts` in production (optional in unit tests).
   * Needed alongside `httpAuth` to resolve a
   * fresh `OperationContext` via `resolvePortalContext()` immediately
   * before each `operations.execute()` call, mirroring
   * `portal-operations-backend`'s generic REST router.
   */
  userInfo?: UserInfoService;
  organizations?: ActiveOrganizationResolver;
  /**
   * Lists Controller job templates from catalog Template entities. The
   * settings page uses this instead of the Controller job-template API.
   */
  listCatalogJobTemplates?: (
    req: express.Request,
  ) => Promise<Array<{ id: number; name: string; description: string }>>;
}

export type ScanResolution = {
  resolvedScanId: string | undefined;
  workflowJobId: number | undefined;
  dbScan:
    | Awaited<ReturnType<ComplianceDatabase['getScanByWorkflowJobId']>>
    | undefined;
};

export type RegisterRoutes = (
  router: express.Router,
  deps: RouterDependencies,
) => void;
