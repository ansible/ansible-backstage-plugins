import { type Entity, stringifyEntityRef } from '@backstage/catalog-model';
import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  fetchContentSyncStatus,
  formatTimeAgo,
} from '@ansible/portal-plugin-sdk';

export type RepositorySignals = {
  findings: string;
  activity: string;
  synced: string;
};

export function repositorySourceUrl(entity: Entity) {
  const raw = entity.metadata.annotations?.[
    'backstage.io/source-location'
  ]?.replace(/^url:/, '');
  return raw && /^https?:\/\//.test(raw) ? raw : undefined;
}

/** Read-only domain adapters: never starts sync, a CI run, a scan, or registration. */
export async function readCatalogProofSignals(
  entities: Entity[],
  discovery: DiscoveryApi,
  fetchApi: FetchApi,
  apmeEnabled: boolean,
): Promise<Record<string, RepositorySignals>> {
  if (!entities.length) return {};
  const base = await discovery.getBaseUrl('catalog');
  const syncRequest = fetchContentSyncStatus(fetchApi, base).then(
    async response => {
      if (!response.ok) throw new Error(`Sync status: ${response.status}`);
      return (await response.json()).content?.providers as
        | Array<{ sourceId: string; lastSyncTime: string | null }>
        | undefined;
    },
  );
  const items = entities.flatMap<{
    key: string;
    provider?: string;
    host: string;
    per_page: number;
    owner?: string;
    repo?: string;
    projectPath?: string;
  }>(entity => {
    const source = repositorySourceUrl(entity);
    if (!source) return [];
    const url = new URL(source);
    const segments = url.pathname
      .replace(/^\//, '')
      .replace(/\.git$/, '')
      .split('/');
    const provider = entity.metadata.annotations?.['ansible.io/scm-provider'];
    const common = {
      key: stringifyEntityRef(entity),
      provider,
      host: url.host,
      per_page: 1,
    };
    if (provider === 'github' && segments.length === 2)
      return [{ ...common, owner: segments[0], repo: segments[1] }];
    if (provider === 'gitlab' && segments.length >= 2)
      return [{ ...common, projectPath: segments.join('/') }];
    return [];
  });
  const ciRequest = items.length
    ? fetchApi
        .fetch(`${base}/ansible/git/ci-activity`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        })
        .then(async response => {
          if (!response.ok) throw new Error(`CI activity: ${response.status}`);
          return (await response.json()).results as Record<
            string,
            { status?: number; data?: unknown; error?: string }
          >;
        })
    : Promise.resolve(
        {} as Record<
          string,
          { status?: number; data?: unknown; error?: string }
        >,
      );
  const [syncResult, ciResult] = await Promise.allSettled([
    syncRequest,
    ciRequest,
  ]);
  const entries = await Promise.all(
    entities.map(async entity => {
      const key = stringifyEntityRef(entity);
      const sourceId =
        entity.metadata.annotations?.['ansible.io/discovery-source-id'];
      const provider =
        syncResult.status === 'fulfilled'
          ? syncResult.value?.find(p => p.sourceId === sourceId)
          : undefined;
      let synced = 'Not recorded';
      if (syncResult.status === 'rejected') synced = 'Unavailable';
      else if (provider)
        synced = provider.lastSyncTime
          ? formatTimeAgo(provider.lastSyncTime)
          : 'Never synced';
      const ci =
        ciResult.status === 'fulfilled' ? ciResult.value[key] : undefined;
      const data = ci?.data;
      const run = Array.isArray(data)
        ? data[0]
        : (
            data as
              | { workflow_runs?: Array<Record<string, unknown>> }
              | undefined
          )?.workflow_runs?.[0];
      let activity = 'No activity returned';
      if (
        ciResult.status === 'rejected' ||
        ci?.error ||
        (ci?.status && ci.status >= 400)
      )
        activity = 'Unavailable';
      else if (run?.created_at)
        activity = formatTimeAgo(String(run.created_at));
      let findings = 'Not enabled';
      const source = repositorySourceUrl(entity);
      if (apmeEnabled && source) {
        try {
          // Same read route as ApmeApiClient, without its UI barrel/global CSS.
          const response = await fetchApi.fetch(
            `${base}/apme/lookup?repo_url=${encodeURIComponent(source)}`,
          );
          if (response.status === 404) findings = 'Not scanned';
          else {
            if (!response.ok)
              throw new Error(`APME lookup: ${response.status}`);
            const project = await response.json();
            findings =
              typeof project?.total_violations === 'number'
                ? String(project.total_violations)
                : 'Not recorded';
          }
        } catch {
          findings = 'Unavailable';
        }
      }
      return [key, { synced, activity, findings }] as const;
    }),
  );
  return Object.fromEntries(entries);
}
