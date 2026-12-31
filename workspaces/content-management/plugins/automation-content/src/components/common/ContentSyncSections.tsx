import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  collectionsViewPermission,
  gitRepositoriesViewPermission,
  contentSyncPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import { SyncPollingService, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  createSyncToastNotifier,
  loadCatalogSyncSources,
  type SyncSourceSet,
} from '@ansible/portal-plugin-sdk/sync-resources';
import {
  automationContentApiRef,
  ContentApiError,
  type AutomationContentApi,
} from '../../api';
import { useContentPermission } from '../../useContentPermission';
import {
  refreshUnifiedCatalog,
  refreshUnifiedRegistries,
} from './UnifiedCatalogSync';

export function CatalogSyncSection({
  children,
}: Readonly<PortalSyncContributorProps>) {
  const { isSuperuser, loading } = useIsSuperuser();
  const collections =
    useContentPermission(collectionsViewPermission) === 'allowed';
  const git = useContentPermission(gitRepositoriesViewPermission) === 'allowed';
  return isSuperuser && !loading && (collections || git) ? (
    <ContentSection kind="catalog" collections={collections} git={git}>
      {children}
    </ContentSection>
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

async function loadRegistries(
  api: AutomationContentApi,
): Promise<SyncSourceSet> {
  const status = await api.getRegistryStatus();
  if (status.manualSyncEnabled !== true || !Array.isArray(status.items))
    return { groups: [], targets: new Map() };
  const children = status.items.map(registry => ({
    value: `registry:${registry.name}`,
    label: registry.name,
    lastSyncTime: registry.lastSuccessfulReconcileAt ?? null,
  }));
  return {
    groups: [
      {
        value: 'execution-environments',
        label: 'Execution Environments',
        description:
          'Refresh execution environment images from configured registries.',
        children,
        unavailableReason: children.length
          ? undefined
          : 'No registries available to sync.',
      },
    ],
    targets: new Map(
      children.map(option => [
        option.value,
        {
          option,
          async start() {
            const result = await api.syncRegistry(option.label);
            if (result.status === 'failed' && result.retainedPrevious === true)
              throw new ContentApiError(202, true);
            if (result.status !== 'completed')
              throw new Error('Registry sync did not confirm completion.');
            return [];
          },
        },
      ]),
    ),
  };
}

function ContentSection({
  children,
  kind,
  collections,
  git,
}: Readonly<
  PortalSyncContributorProps & {
    kind: 'catalog' | 'registry';
    collections?: boolean;
    git?: boolean;
  }
>) {
  const discovery = useApi(discoveryApiRef);
  const contentApi = useApi(automationContentApiRef);
  const fetchApi = useApi(fetchApiRef);
  const toast = useApi(toastApiRef);
  const notify = useMemo(() => createSyncToastNotifier(toast), [toast]);
  const polling = useMemo(
    () => new SyncPollingService({ showNotification: notify }),
    [notify],
  );
  const [sources, setSources] = useState<SyncSourceSet>();
  const catalog = kind === 'catalog';
  // Hover, dialog open and post-sync refresh can complete out of order.
  const generation = useRef({ currentRequest: 0 }).current;
  const refresh = useCallback(async () => {
    const request = ++generation.currentRequest;
    const result = await (
      catalog
        ? loadCatalogSyncSources(discovery, fetchApi)
        : loadRegistries(contentApi)
    ).catch(() => undefined);
    if (request === generation.currentRequest) setSources(result);
  }, [catalog, discovery, fetchApi, contentApi, generation]);

  useEffect(() => {
    void refresh();
    return () => {
      generation.currentRequest++;
      polling.clear();
    };
  }, [refresh, polling, generation]);

  const start: PortalSyncSection['start'] = async (targets, report) => {
    const tracking = (
      await Promise.all(
        targets.map(async id => {
          const target = sources?.targets.get(id);
          if (!target) return [];
          try {
            const runs = await target.start();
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
    sources?.groups.filter(group => {
      if (!catalog) return true;
      if (!group.children.length) return false;
      return group.value === 'collections'
        ? collections
        : group.value === 'git-repositories' && git;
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
