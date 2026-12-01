/**
 * Row-level organization scope for compliance tables (ADR-041).
 *
 * User requests bind an organization with AsyncLocalStorage. Ingest binds
 * the organization stored on the scan after the ingest token is checked.
 * Queries against compliance_* tables then filter on that id, and inserts
 * stamp it, so a caller cannot choose another organization's id.
 */
import { AsyncLocalStorage } from 'async_hooks';
import type { Knex } from 'knex';

/** Rows created before an organization was known are stored under this id. */
export const LEGACY_ORGANIZATION_ID = 'default';

export const COMPLIANCE_ORG_TABLES = [
  'compliance_scans',
  'compliance_findings',
  'compliance_scan_artifacts',
  'compliance_profile_registry',
  'compliance_remediation_profiles',
  'compliance_remediation_executions',
  'compliance_baseline_targets',
  'compliance_posture_snapshots',
  'compliance_rule_metadata',
] as const;

export const complianceOrganization = new AsyncLocalStorage<string>();

type OrgStatement = { __orgScope?: boolean };

type ScopedBuilder = Knex.QueryBuilder & {
  _statements?: OrgStatement[];
};

function tableScope(tableArg: unknown): { column: string } | null {
  if (typeof tableArg !== 'string') return null;
  const match =
    /^(compliance_[a-z0-9_]+)(?:\s+(?:as\s+)?([A-Za-z_][\w]*))?$/i.exec(
      tableArg.trim(),
    );
  if (!match) return null;
  if (match[1] === 'compliance_knex_migrations') return null;
  const alias = match[2] ?? match[1];
  return { column: `${alias}.organization_id` };
}

function stampRows(data: unknown, organizationId: string): unknown {
  if (Array.isArray(data)) {
    return data.map(row => stampRows(row, organizationId));
  }
  if (data && typeof data === 'object') {
    return {
      ...(data as Record<string, unknown>),
      organization_id: organizationId,
    };
  }
  return data;
}

function scopeBuilder(
  builder: Knex.QueryBuilder,
  tableArg: unknown,
  organizationId: () => string,
): Knex.QueryBuilder {
  const scope = tableScope(tableArg);
  if (!scope) return builder;
  const scoped = builder as ScopedBuilder;
  builder.where(scope.column, organizationId());
  const statement = scoped._statements?.[scoped._statements.length - 1];
  if (statement) statement.__orgScope = true;

  const originalInsert = builder.insert.bind(builder);
  builder.insert = ((data?: unknown, returning?: unknown) => {
    if (scoped._statements) {
      scoped._statements = scoped._statements.filter(item => !item.__orgScope);
    }
    return originalInsert(
      stampRows(data, organizationId()) as never,
      returning as never,
    );
  }) as Knex.QueryBuilder['insert'];
  return builder;
}

/**
 * Knex facade that applies the current organization to every compliance table.
 * `organizationId` is read when the query is built, so one facade follows
 * AsyncLocalStorage changes on the same request.
 */
export function scopeComplianceKnex(
  root: Knex,
  organizationId: () => string,
): Knex {
  return new Proxy(root, {
    apply(target, thisArg, args: unknown[]) {
      const builder = Reflect.apply(
        target as unknown as (...params: unknown[]) => Knex.QueryBuilder,
        thisArg,
        args,
      );
      return scopeBuilder(builder, args[0], organizationId);
    },
    get(target, prop, receiver) {
      if (prop === 'transaction') {
        return (arg?: unknown, maybeCallback?: unknown) => {
          if (
            typeof arg !== 'function' &&
            typeof maybeCallback !== 'function'
          ) {
            return target.transaction(
              arg as Knex.TransactionConfig | undefined,
            );
          }
          const callback = typeof arg === 'function' ? arg : maybeCallback;
          const config = typeof arg === 'function' ? undefined : arg;
          const run = (trx: Knex.Transaction): Promise<unknown> =>
            Promise.resolve(
              (callback as (scoped: Knex) => unknown)(
                scopeComplianceKnex(trx, organizationId),
              ),
            );
          return config === undefined
            ? target.transaction(run)
            : target.transaction(run, config as Knex.TransactionConfig);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Knex;
}
