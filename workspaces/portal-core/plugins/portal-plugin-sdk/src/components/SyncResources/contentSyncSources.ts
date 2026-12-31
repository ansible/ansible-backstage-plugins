import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  fetchCatalogContentSyncStatus,
  type CatalogContentProviderStatus,
} from '../../utils/catalogSyncStatus';
import type { StartedSyncInfo } from '../../types';
import type { SyncGroup, SyncNowDialogOption } from './SyncNowDialog';

type Registry = {
  name: string;
  lastSuccessfulReconcileAt?: string;
};
type RegistryStatus = {
  items?: Registry[];
  manualSyncEnabled?: boolean;
};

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

async function loadRegistryTargets(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
): Promise<Target[] | undefined> {
  const base = await discoveryApi.getBaseUrl('automation-content');
  const response = await fetchApi.fetch(`${base}/registries`);
  if (!response.ok) return undefined;
  const status = (await response.json()) as RegistryStatus;
  if (status.manualSyncEnabled !== true || !Array.isArray(status.items)) {
    return undefined;
  }
  return status.items.map(registry => ({
    option: {
      value: `registry:${registry.name}`,
      label: registry.name,
      lastSyncTime: registry.lastSuccessfulReconcileAt ?? null,
    },
    async start() {
      const result = await fetchApi.fetch(
        `${base}/registries/${encodeURIComponent(
          registry.name,
        )}/sync?wait=true`,
        { method: 'POST' },
      );
      const body = (await result.json()) as { status?: string; code?: string };
      if (!result.ok || body.status !== 'completed') {
        throw new Error(
          body.code === 'committed-audit-unconfirmed'
            ? 'Registry data was refreshed, but the audit outcome could not be confirmed.'
            : `Registry sync did not confirm completion (HTTP ${result.status}).`,
        );
      }
      return [];
    },
  }));
}

export interface ContentSyncSources {
  groups: SyncGroup[];
  registrySyncEnabled: boolean;
  targets: Map<string, Target>;
}

export async function loadContentSyncSources(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  {
    includeRegistries = true,
    includeCatalog = true,
  }: {
    includeRegistries?: boolean;
    includeCatalog?: boolean;
  } = {},
): Promise<ContentSyncSources> {
  const [catalogResult, registryResult] = await Promise.allSettled([
    includeCatalog
      ? loadCatalogTargets(discoveryApi, fetchApi)
      : Promise.resolve([]),
    includeRegistries
      ? loadRegistryTargets(discoveryApi, fetchApi)
      : Promise.resolve(undefined),
  ]);
  const catalog =
    catalogResult.status === 'fulfilled' ? catalogResult.value : [];
  const registryTargets =
    registryResult.status === 'fulfilled' ? registryResult.value : undefined;
  const registries = registryTargets ?? [];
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
    registrySyncEnabled: registryTargets !== undefined,
    groups: [
      {
        ...branch('collections', 'Collections', collections),
        description:
          'Sync collection repositories from Automation Hub and connected Git sources. Git-backed sources also fetch matching Git repositories.',
      },
      {
        ...branch(
          'execution-environments',
          'Execution Environments',
          registries.map(target => target.option),
        ),
        description:
          'Refresh execution environment images from configured registries.',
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
    ]
      .filter(group =>
        group.value === 'execution-environments'
          ? includeRegistries
          : includeCatalog,
      )
      .map(group => ({
        ...group,
        unavailableReason: group.children.length
          ? undefined
          : 'No available sync sources.',
      })),
    targets: new Map(
      [...catalog, ...registries].map(target => [target.option.value, target]),
    ),
  };
}
