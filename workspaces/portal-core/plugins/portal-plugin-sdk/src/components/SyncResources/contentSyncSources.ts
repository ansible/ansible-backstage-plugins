import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  fetchCatalogContentSyncStatus,
  type CatalogContentProviderStatus,
} from '../../utils/catalogSyncStatus';
import type { StartedSyncInfo } from '../../types';
import type { SyncGroup, SyncNowDialogOption } from './SyncNowDialog';

type Target = {
  option: SyncNowDialogOption;
  start: () => Promise<StartedSyncInfo[]>;
};
type ProviderTarget = Target & { provider: CatalogContentProviderStatus };

function branch(
  value: string,
  label: string,
  children: SyncGroup['children'],
  icon?: SyncGroup['icon'],
): SyncGroup {
  return { value, label, children, icon };
}

function providerLabel(provider: string): string {
  if (provider.toLowerCase() === 'github') return 'GitHub';
  if (provider.toLowerCase() === 'gitlab') return 'GitLab';
  return provider;
}

function groupScm(targets: ProviderTarget[], group: string): SyncGroup[] {
  const providers = new Map<string, Map<string, SyncNowDialogOption[]>>();
  for (const { provider, option } of targets) {
    const scm = provider.scmProvider!;
    const host = provider.hostName!;
    const hosts = providers.get(scm) ?? new Map();
    const leaves = hosts.get(host) ?? [];
    leaves.push({
      ...option,
      selectionKey: `${group}:${option.value}`,
      label: provider.organization || host,
      icon: 'repository',
    });
    hosts.set(host, leaves);
    providers.set(scm, hosts);
  }
  return Array.from(providers, ([scm, hosts]) => {
    const type = scm.toLowerCase();
    const icon = type === 'github' || type === 'gitlab' ? type : 'host';
    return branch(
      `${group}:${scm}`,
      providerLabel(scm),
      Array.from(hosts, ([host, leaves]) =>
        branch(`${group}:${scm}:${host}`, host, leaves, 'host'),
      ),
      icon,
    );
  });
}

async function startCatalogSource(
  fetchApi: FetchApi,
  baseUrl: string,
  provider: CatalogContentProviderStatus,
): Promise<StartedSyncInfo[]> {
  const path = provider.repository ? 'from-aap' : 'from-scm';
  const filter = provider.repository
    ? { repository_name: provider.repository }
    : {
        scmProvider: provider.scmProvider,
        hostName: provider.hostName,
        organization: provider.organization,
      };
  const result = await fetchApi.fetch(
    `${baseUrl}/ansible/sync/${path}/content`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filters: [filter] }),
    },
  );
  const body = (await result.json()) as {
    results?: { status: string; error?: { message?: string } }[];
    error?: string | { message?: string };
    message?: string;
  };
  const rows = body.results ?? [];
  const rejected = rows.find(
    row => row.status !== 'sync_started' && row.status !== 'already_syncing',
  );
  if (!result.ok || !rows.length || rejected) {
    throw new Error(
      rejected?.error?.message ??
        (typeof body.error === 'string' ? body.error : body.error?.message) ??
        body.message ??
        `Sync request rejected (HTTP ${result.status}).`,
    );
  }
  return [
    {
      sourceId: provider.sourceId,
      displayName:
        provider.repository ??
        provider.organization ??
        provider.hostName ??
        provider.sourceId,
      lastSyncTime: provider.lastSyncTime,
      lastSyncStatus: provider.lastSyncStatus ?? null,
      lastFailedSyncTime: provider.lastFailedSyncTime ?? null,
    },
  ];
}

async function loadCatalogTargets(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
): Promise<ProviderTarget[]> {
  const base = await discoveryApi.getBaseUrl('catalog');
  const status = await fetchCatalogContentSyncStatus(base, fetchApi);
  if (!status) return [];
  // The existing PAH start endpoint addresses a repository name. Its backend
  // map resolves that name to the last configured provider.
  const pahSources = new Map(
    status.content.providers.flatMap(provider =>
      provider.repository
        ? [[provider.repository, provider.sourceId] as const]
        : [],
    ),
  );
  return status.content.providers
    .filter(
      provider =>
        provider.enabled !== false &&
        (provider.repository || (provider.scmProvider && provider.hostName)),
    )
    .map(provider => ({
      provider,
      option: {
        value: `catalog:${provider.sourceId}`,
        label:
          provider.repository ??
          provider.organization ??
          provider.hostName ??
          provider.sourceId,
        lastSyncTime: provider.lastSyncTime,
        inProgress: provider.syncInProgress,
        unavailable:
          provider.repository !== undefined &&
          pahSources.get(provider.repository) !== provider.sourceId,
      },
      start: () => startCatalogSource(fetchApi, base, provider),
    }));
}

export interface SyncSourceSet {
  groups: SyncGroup[];
  targets: Map<string, Target>;
}

// Shared by the exported SDK SyncDialog and the Portal catalog contribution.
export async function loadCatalogSyncSources(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
): Promise<SyncSourceSet> {
  const catalog = await loadCatalogTargets(discoveryApi, fetchApi).catch(
    () => [],
  );
  const pah = catalog.filter(target => target.provider.repository);
  const scm = catalog.filter(target => !target.provider.repository);
  const collections = groupScm(scm, 'collections');
  if (pah.length) {
    const hubs = new Map<string, SyncNowDialogOption[]>();
    for (const { provider, option } of pah) {
      const environment = provider.sourceId.split(':pah:')[0];
      const host = provider.sourceId.includes(':pah:')
        ? environment
        : provider.providerName || 'Repositories';
      const repositories = hubs.get(host) ?? [];
      repositories.push({ ...option, icon: 'repository' });
      hubs.set(host, repositories);
    }
    collections.unshift(
      branch(
        'pah',
        'Private Automation Hub',
        Array.from(hubs, ([host, children]) =>
          branch(`pah:${host}`, host, children, 'host'),
        ),
        'hub',
      ),
    );
  }
  return {
    groups: [
      {
        ...branch('collections', 'Collections', collections),
        description:
          'Sync collection repositories from Automation Hub and connected Git sources. Git-backed sources also fetch matching Git repositories.',
      },
      {
        ...branch(
          'git-repositories',
          'Git Repositories',
          groupScm(scm, 'git-repositories'),
        ),
        description:
          'Discover repositories from connected Git sources. Git sources also refresh matching Collections.',
      },
    ].map(group => ({
      ...group,
      unavailableReason: group.children.length
        ? undefined
        : 'No available sync sources.',
    })),
    targets: new Map(catalog.map(target => [target.option.value, target])),
  };
}
