import type { FetchApi } from '@backstage/core-plugin-api';

export type CatalogContentProviderStatus = {
  sourceId: string;
  repository?: string;
  scmProvider?: string;
  hostName?: string;
  organization?: string;
  providerName?: string;
  enabled?: boolean;
  syncInProgress: boolean;
  lastSyncTime: string | null;
  lastFailedSyncTime?: string | null;
  lastSyncStatus?: 'success' | 'failure' | null;
  collectionsFound?: number;
  collectionsDelta?: number;
};

export type CatalogContentSyncStatus = {
  syncInProgress?: boolean;
  providers: CatalogContentProviderStatus[];
};

export type CatalogAapSyncStatusResponse = {
  aap: {
    orgsUsersTeams: {
      lastSync: string | null;
      syncInProgress: boolean;
      lastFailedSyncTime?: string | null;
      lastSyncStatus?: string | null;
      lastDuplicateEntityCount?: number;
      lastMissingOrganizations?: string[];
    };
    jobTemplates: {
      lastSync: string | null;
      syncInProgress: boolean;
      lastFailedSyncTime?: string | null;
      lastSyncStatus?: string | null;
      lastDuplicateEntityCount?: number;
      lastMissingOrganizations?: string[];
    };
  };
};

export type CatalogContentSyncStatusResponse = {
  content: CatalogContentSyncStatus;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function hasAapStatusBlock(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNullableString(value.lastSync) &&
    typeof value.syncInProgress === 'boolean'
  );
}

/** Require usable status fields in both AAP blocks; diagnostics are optional. */
function hasAapPayload(data: unknown): data is CatalogAapSyncStatusResponse {
  if (!isRecord(data) || !isRecord(data.aap)) {
    return false;
  }
  return (
    hasAapStatusBlock(data.aap.orgsUsersTeams) &&
    hasAapStatusBlock(data.aap.jobTemplates)
  );
}

function hasContentProvider(
  value: unknown,
): value is CatalogContentProviderStatus {
  return (
    isRecord(value) &&
    typeof value.sourceId === 'string' &&
    typeof value.syncInProgress === 'boolean' &&
    isNullableString(value.lastSyncTime)
  );
}

/**
 * Validates that the response contains a content sync status payload.
 * Requires valid provider entries — aggregate `syncInProgress` is optional
 * because legacy and split routes may omit it at the top level.
 */
function hasContentPayload(
  data: unknown,
): data is CatalogContentSyncStatusResponse {
  if (!isRecord(data) || !isRecord(data.content)) {
    return false;
  }
  const content = data.content;
  return (
    (content.syncInProgress === undefined ||
      typeof content.syncInProgress === 'boolean') &&
    Array.isArray(content.providers) &&
    content.providers.every(hasContentProvider)
  );
}

/**
 * Fetches a URL and returns the parsed JSON if the response is OK,
 * otherwise returns the HTTP status code for error handling.
 */
async function fetchJsonIfOk(
  fetchApi: FetchApi,
  url: string,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> {
  const response = await fetchApi.fetch(url);
  if (!response.ok) {
    return { ok: false, status: response.status };
  }
  try {
    return { ok: true, data: await response.json() };
  } catch (error) {
    // A successful HTML/invalid-JSON response is an incompatible payload,
    // not evidence that the legacy route is absent. Do not memoize it as 404.
    if (error instanceof SyntaxError) return { ok: true, data: null };
    throw error;
  }
}

/**
 * Page-scoped memo: once a legacy route returns 404 for a given baseUrl,
 * skip the legacy probe on subsequent polls and go straight to the split route.
 * Cleared on page reload so a deployment change is detected.
 */
const aapSplitOnly = new Set<string>();
const contentSplitOnly = new Set<string>();

/** @internal Reset the module-scoped 404 caches — test-only. */
export function _resetSplitOnlyCache(): void {
  aapSplitOnly.clear();
  contentSplitOnly.clear();
}

/**
 * Loads AAP catalog sync status from the monolithic shim route when present,
 * otherwise from the split catalog module route (`/ansible/sync/status/aap`).
 */
export async function fetchCatalogAapSyncStatus(
  baseUrl: string,
  fetchApi: FetchApi,
): Promise<CatalogAapSyncStatusResponse | null> {
  if (!aapSplitOnly.has(baseUrl)) {
    const legacy = await fetchJsonIfOk(
      fetchApi,
      `${baseUrl}/ansible/sync/status?aap_entities=true`,
    );
    if (legacy.ok && hasAapPayload(legacy.data)) {
      return legacy.data;
    }
    if (legacy.ok === false && legacy.status !== 404) {
      return null;
    }
    if (legacy.ok === false) {
      aapSplitOnly.add(baseUrl);
    }
  }

  const split = await fetchJsonIfOk(
    fetchApi,
    `${baseUrl}/ansible/sync/status/aap`,
  );
  if (split.ok && hasAapPayload(split.data)) {
    return split.data;
  }
  return null;
}

/**
 * Loads content (PAH/SCM) catalog sync status from the monolithic shim route
 * when present, otherwise from `/ansible/sync/status/content`.
 */
export async function fetchCatalogContentSyncStatus(
  baseUrl: string,
  fetchApi: FetchApi,
): Promise<CatalogContentSyncStatusResponse | null> {
  if (!contentSplitOnly.has(baseUrl)) {
    const legacy = await fetchJsonIfOk(
      fetchApi,
      `${baseUrl}/ansible/sync/status?ansible_contents=true`,
    );
    if (legacy.ok && hasContentPayload(legacy.data)) {
      return legacy.data;
    }
    if (legacy.ok === false && legacy.status !== 404) {
      return null;
    }
    if (legacy.ok === false) {
      contentSplitOnly.add(baseUrl);
    }
  }

  const split = await fetchJsonIfOk(
    fetchApi,
    `${baseUrl}/ansible/sync/status/content`,
  );
  if (split.ok && hasContentPayload(split.data)) {
    return split.data;
  }
  return null;
}
