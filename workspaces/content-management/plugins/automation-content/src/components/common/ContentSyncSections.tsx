import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import type {
  PortalSyncContributorProps,
  PortalSyncSection,
} from '@ansible/portal-extension-api/unified-sync';
import {
  contentSyncPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import { SyncPollingService, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  createSyncToastNotifier,
  loadContentSyncSources,
  type ContentSyncSources,
} from '@ansible/portal-plugin-sdk/sync-resources';
import { automationContentApiRef, ContentApiError } from '../../api';
import { useContentPermission } from '../../useContentPermission';
import {
  refreshUnifiedCatalog,
  refreshUnifiedRegistries,
} from './UnifiedCatalogSync';

export function CatalogSyncSection({
  children,
}: Readonly<PortalSyncContributorProps>) {
  const { isSuperuser, loading } = useIsSuperuser();
  return isSuperuser && !loading ? (
    <ContentSection kind="catalog">{children}</ContentSection>
  ) : (
    <>{children()}</>
  );
}

export function RegistrySyncSection({
  children,
}: Readonly<PortalSyncContributorProps>) {
  const view = useContentPermission(executionEnvironmentsViewPermission);
  const sync = useContentPermission(contentSyncPermission);
  return view === 'allowed' && sync === 'allowed' ? (
    <ContentSection kind="registry">{children}</ContentSection>
  ) : (
    <>{children()}</>
  );
}

function canRetryRegistry(error: unknown): boolean {
  if (
    !(error instanceof ContentApiError) ||
    error.code === 'committed-audit-unconfirmed'
  )
    return false;
  return (
    error.retainedPrevious === true ||
    error.status === 409 ||
    error.code === 'REFRESH_FAILED' ||
    error.code === 'AUDIT_UNAVAILABLE'
  );
}

function ContentSection({
  children,
  kind,
}: Readonly<PortalSyncContributorProps & { kind: 'catalog' | 'registry' }>) {
  const discovery = useApi(discoveryApiRef);
  const contentApi = useApi(automationContentApiRef);
  const fetchApi = useApi(fetchApiRef);
  const toast = useApi(toastApiRef);
  const notify = useMemo(() => createSyncToastNotifier(toast), [toast]);
  const polling = useMemo(
    () => new SyncPollingService({ showNotification: notify }),
    [notify],
  );
  const [sources, setSources] = useState<ContentSyncSources>();
  const catalog = kind === 'catalog';
  const load = useCallback(
    () =>
      loadContentSyncSources(discovery, fetchApi, {
        includeCatalog: catalog,
        includeRegistries: !catalog,
      }),
    [catalog, discovery, fetchApi],
  );

  useEffect(() => {
    let active = true;
    void load().then(result => {
      if (active) setSources(result);
    });
    return () => {
      active = false;
      polling.clear();
    };
  }, [load, polling]);

  async function refresh() {
    setSources(await load());
  }

  const start: PortalSyncSection['start'] = async (targets, report) => {
    const tracking = (
      await Promise.all(
        targets.map(async id => {
          const target = sources?.targets.get(id);
          if (!target) return [];
          try {
            const runs = catalog ? await target.start() : [];
            if (!catalog) {
              const result = await contentApi.syncRegistry(target.option.label);
              if (
                result.status === 'failed' &&
                result.retainedPrevious === true
              )
                throw new ContentApiError(202, result.retainedPrevious);
              if (result.status !== 'completed')
                throw new Error('Registry sync did not confirm completion.');
            }
            if (!runs.length) {
              report(id, 'success');
              notify({
                title: 'Sync completed',
                description: `${target.option.label} synced successfully.`,
                severity: 'success',
              });
            }
            return runs;
          } catch (error) {
            const retryable = !catalog && canRetryRegistry(error);
            const committed =
              !catalog &&
              error instanceof ContentApiError &&
              error.code === 'committed-audit-unconfirmed';
            let message = String(error);
            if (committed) {
              message =
                'Registry data was refreshed, but the audit outcome could not be confirmed.';
            } else if (retryable) {
              message = 'This registry can be retried.';
            }
            const description = `${target.option.label}: ${message}`;
            report(
              id,
              retryable ? 'retryable-failure' : 'attention',
              description,
            );
            notify({
              title: retryable
                ? 'Registry sync failed'
                : 'Sync could not be confirmed',
              description,
              severity: committed ? 'warning' : 'error',
            });
            return [];
          }
        }),
      )
    ).flat();

    if (tracking.length) {
      polling.initialize(discovery, fetchApi);
      polling.startTracking(tracking);
      await new Promise<void>(resolve => {
        const outstanding = new Set(tracking.map(run => run.sourceId));
        const unsubscribe = polling.subscribeProgress(entries => {
          for (const entry of entries) {
            if (
              entry.outcome !== 'pending' &&
              outstanding.delete(entry.sourceId)
            ) {
              report(
                `catalog:${entry.sourceId}`,
                entry.outcome === 'success' ? 'success' : 'attention',
              );
            }
          }
          if (!outstanding.size) {
            // The subscription reports its current state before returning.
            queueMicrotask(() => {
              unsubscribe();
              resolve();
            });
          }
        });
      });
      polling.clear();
    }
    if (catalog) refreshUnifiedCatalog();
    else refreshUnifiedRegistries();
    await refresh();
  };

  const groups =
    sources?.groups.flatMap(group => {
      if (group.children.length > 0) return [group];
      if (!catalog && sources.registrySyncEnabled) {
        return [
          { ...group, unavailableReason: 'No registries available to sync.' },
        ];
      }
      return [];
    }) ?? [];
  return (
    <>
      {children(
        groups.length
          ? { groups, refresh, start, keepOpenOnRetry: !catalog }
          : undefined,
      )}
    </>
  );
}
