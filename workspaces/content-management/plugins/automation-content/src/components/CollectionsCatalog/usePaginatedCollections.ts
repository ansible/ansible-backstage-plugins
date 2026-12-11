import { useState, useCallback, useEffect, useRef } from 'react';
import { Entity } from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { fetchCatalogContentSyncStatus } from '@ansible/portal-plugin-sdk';
import { SyncStatusMap } from '../common';
import { filterCollectionsByRepository, sortEntities } from './utils';
import { PAGE_SIZE } from './constants';
import { addCollectionsInvalidateCallback } from './collectionsInvalidation';

const LIGHTWEIGHT_FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.uid',
  'metadata.annotations',
  'metadata.tags',
  'metadata.description',
  'spec.type',
  'spec.collection_namespace',
  'spec.collection_name',
  'spec.collection_version',
  'spec.collection_full_name',
];

export interface UsePaginatedCollectionsOptions {
  catalogApi: CatalogApi;
  discoveryApi: DiscoveryApi;
  fetchApi: FetchApi;
  filterByRepositoryEntity?: Entity | null;
}

export interface UsePaginatedCollectionsResult {
  entities: Entity[];
  loadedEntityCount: number | null;
  totalCount: number;
  initialLoading: boolean;
  pageLoading: boolean;
  error: string | null;
  currentPage: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  goToPage: (page: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  syncStatusMap: SyncStatusMap;
  hasConfiguredSources: boolean | null;
  allSources: string[];
  allTags: string[];
  sourceFilter: string;
  setSourceFilter: (filter: string) => void;
  tagFilter: string | string[];
  setTagFilter: (filter: string | string[]) => void;
  ownerRefs: string[];
  setOwnerRefs: (refs: string[]) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  showLatestOnly: boolean;
  setShowLatestOnly: (show: boolean) => void;
  refresh: () => void;
}

const BASE_FILTER: Record<string, string> = {
  kind: 'Component',
  'spec.type': 'ansible-collection',
};

function buildEntityFilter(
  sourceFilter: string,
  tagFilter: string | string[],
  sourceTypeMap: Map<string, 'pah' | 'scm'>,
  showLatestOnly: boolean,
  ownerRefs: string[],
): Record<string, string | string[]> {
  const filter: Record<string, string | string[]> = { ...BASE_FILTER };

  if (sourceFilter !== 'All') {
    const sourceType = sourceTypeMap.get(sourceFilter);
    if (sourceType === 'pah') {
      filter['metadata.annotations.ansible.io/collection-source-repository'] =
        sourceFilter;
    } else {
      filter['metadata.annotations.ansible.io/scm-host-name'] = sourceFilter;
    }
  }

  if (Array.isArray(tagFilter)) {
    if (tagFilter.length === 1) {
      filter['metadata.tags'] = tagFilter[0];
    } else if (tagFilter.length > 1) {
      filter['metadata.tags'] = tagFilter;
    }
  } else if (tagFilter !== 'All') {
    filter['metadata.tags'] = tagFilter;
  }

  if (ownerRefs.length === 1) {
    filter['relations.ownedBy'] = ownerRefs[0];
  } else if (ownerRefs.length > 1) {
    filter['relations.ownedBy'] = ownerRefs;
  }

  if (showLatestOnly) {
    filter['metadata.annotations.ansible.io/is-latest-version'] = 'true';
  }

  return filter;
}

function buildRepoFilter(repoEntity: Entity): {
  filter: Record<string, string | string[]>;
} {
  const repoSpec = (repoEntity.spec || {}) as {
    repository_collections?: string[];
  };
  const names = (repoSpec.repository_collections ?? []).filter(
    (n): n is string => typeof n === 'string',
  );

  if (names.length > 0) {
    return {
      filter: {
        ...BASE_FILTER,
        'metadata.name': names,
      },
    };
  }

  const ann = repoEntity.metadata?.annotations || {};
  const filter: Record<string, string | string[]> = { ...BASE_FILTER };

  const scmMappings: [string, string][] = [
    ['ansible.io/scm-provider', 'metadata.annotations.ansible.io/scm-provider'],
    ['ansible.io/scm-host', 'metadata.annotations.ansible.io/scm-host'],
    [
      'ansible.io/scm-organization',
      'metadata.annotations.ansible.io/scm-organization',
    ],
    [
      'ansible.io/scm-repository',
      'metadata.annotations.ansible.io/scm-repository',
    ],
  ];

  for (const [annKey, filterKey] of scmMappings) {
    const value = ann[annKey];
    if (value) {
      filter[filterKey] = value;
    }
  }

  return { filter };
}

/** Load filtered catalog pages and await fallback queries when the page count shrinks. */
export function usePaginatedCollections({
  catalogApi,
  discoveryApi,
  fetchApi,
  filterByRepositoryEntity,
}: UsePaginatedCollectionsOptions): UsePaginatedCollectionsResult {
  const [allSources, setAllSources] = useState<string[]>(['All']);
  const [allTags, setAllTags] = useState<string[]>(['All']);
  const [sourceFilter, setSourceFilter] = useState('All');
  const [tagFilter, setTagFilter] = useState<string | string[]>('All');
  const [ownerRefs, setOwnerRefsState] = useState<string[]>([]);
  const setOwnerRefs = useCallback((refs: string[]) => {
    setOwnerRefsState(prev => {
      if (
        prev.length === refs.length &&
        prev.every((value, index) => value === refs[index])
      ) {
        return prev;
      }
      return refs;
    });
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [showLatestOnly, setShowLatestOnly] = useState(true);
  const [syncStatusMap, setSyncStatusMap] = useState<SyncStatusMap>({});
  const [hasConfiguredSources, setHasConfiguredSources] = useState<
    boolean | null
  >(null);

  const [entities, setEntities] = useState<Entity[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalUnfilteredCount, setTotalUnfilteredCount] = useState<
    number | null
  >(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [initialLoading, setInitialLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sourceTypeMapRef = useRef<Map<string, 'pah' | 'scm'>>(new Map());
  const isMountedRef = useRef(true);
  const fetchGenRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchFacets = useCallback(async () => {
    try {
      const [tagFacets, pahFacets, scmFacets, unfilteredResult] =
        await Promise.all([
          catalogApi.getEntityFacets({
            filter: BASE_FILTER,
            facets: ['metadata.tags'],
          }),
          catalogApi.getEntityFacets({
            filter: {
              ...BASE_FILTER,
              'metadata.annotations.ansible.io/collection-source': 'pah',
            },
            facets: [
              'metadata.annotations.ansible.io/collection-source-repository',
            ],
          }),
          catalogApi.getEntityFacets({
            filter: {
              ...BASE_FILTER,
              'metadata.annotations.ansible.io/collection-source': 'scm',
            },
            facets: ['metadata.annotations.ansible.io/scm-host-name'],
          }),
          catalogApi.queryEntities({
            filter: BASE_FILTER,
            fields: ['metadata.name'],
            limit: 1,
          }),
        ]);

      if (!isMountedRef.current) return;

      setTotalUnfilteredCount(unfilteredResult.totalItems);

      const tags = (tagFacets.facets['metadata.tags'] || [])
        .map(f => f.value)
        .filter(t => t !== 'ansible-collection')
        .sort((a, b) => a.localeCompare(b));
      setAllTags(['All', ...tags]);

      const pahSources = (
        pahFacets.facets[
          'metadata.annotations.ansible.io/collection-source-repository'
        ] || []
      ).map(f => f.value);

      const scmSources = (
        scmFacets.facets['metadata.annotations.ansible.io/scm-host-name'] || []
      ).map(f => f.value);

      const newSourceTypeMap = new Map<string, 'pah' | 'scm'>();
      for (const s of pahSources) newSourceTypeMap.set(s, 'pah');
      for (const s of scmSources) newSourceTypeMap.set(s, 'scm');
      sourceTypeMapRef.current = newSourceTypeMap;

      const combinedSources = [...pahSources, ...scmSources].sort((a, b) =>
        a.localeCompare(b),
      );
      setAllSources(['All', ...combinedSources]);
    } catch {
      // facets failed — dropdowns will show only 'All'
    }
  }, [catalogApi]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const baseUrl = await discoveryApi.getBaseUrl('catalog');
      const data = await fetchCatalogContentSyncStatus(baseUrl, fetchApi);

      if (!data?.content) {
        if (isMountedRef.current) {
          setHasConfiguredSources(false);
        }
        return;
      }

      const statusMap: SyncStatusMap = {};
      const providers = data.content.providers || [];

      providers.forEach(provider => {
        statusMap[provider.sourceId] = {
          lastSyncTime: provider.lastSyncTime,
          lastFailedSyncTime: provider.lastFailedSyncTime ?? null,
        };
      });

      if (isMountedRef.current) {
        setSyncStatusMap(statusMap);
        setHasConfiguredSources(providers.length > 0);
      }
    } catch {
      if (isMountedRef.current) {
        setHasConfiguredSources(false);
      }
    }
  }, [discoveryApi, fetchApi]);

  useEffect(() => {
    void fetchFacets();
    void fetchSyncStatus();
  }, [fetchFacets, fetchSyncStatus]);

  const fetchPage = useCallback(
    async (page: number) => {
      fetchGenRef.current += 1;
      const gen = fetchGenRef.current;

      if (!hasLoadedOnceRef.current) {
        setInitialLoading(true);
      } else {
        setPageLoading(true);
      }
      setError(null);

      try {
        if (filterByRepositoryEntity) {
          // Repository detail page: fetch all matching, client-side paginate
          const { filter } = buildRepoFilter(filterByRepositoryEntity);
          const result = await catalogApi.queryEntities({
            filter,
            fields: LIGHTWEIGHT_FIELDS,
            limit: 1000,
            orderFields: [{ field: 'metadata.name', order: 'asc' }],
          });

          if (!isMountedRef.current || gen !== fetchGenRef.current) return;

          if (result.totalItems > result.items.length) {
            // eslint-disable-next-line no-console
            console.warn(
              `Repository collections truncated: ${result.totalItems} total, only first ${result.items.length} fetched`,
            );
          }

          const filtered = filterCollectionsByRepository(
            result.items,
            filterByRepositoryEntity,
          );
          const sorted = sortEntities(filtered);
          const start = (page - 1) * PAGE_SIZE;
          const pageEntities = sorted.slice(start, start + PAGE_SIZE);

          setEntities(pageEntities);
          setTotalCount(sorted.length);
          setCurrentPage(page);
          hasLoadedOnceRef.current = true;
          setInitialLoading(false);
          setPageLoading(false);
          return;
        }

        const filter = buildEntityFilter(
          sourceFilter,
          tagFilter,
          sourceTypeMapRef.current,
          showLatestOnly,
          ownerRefs,
        );
        const result = await catalogApi.queryEntities({
          filter,
          fields: LIGHTWEIGHT_FIELDS,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          orderFields: [{ field: 'metadata.name', order: 'asc' }],
          ...(debouncedSearchQuery.trim()
            ? { fullTextFilter: { term: debouncedSearchQuery.trim() } }
            : {}),
        });

        if (!isMountedRef.current || gen !== fetchGenRef.current) return;

        const lastPage = Math.max(1, Math.ceil(result.totalItems / PAGE_SIZE));
        if (page > lastPage && page > 1) {
          await fetchPage(lastPage);
          return;
        }

        setEntities(result.items);
        setTotalCount(result.totalItems);
        setCurrentPage(page);
        hasLoadedOnceRef.current = true;
        setInitialLoading(false);
        setPageLoading(false);
      } catch (err) {
        if (!isMountedRef.current || gen !== fetchGenRef.current) return;
        setError(
          err instanceof Error ? err.message : 'Failed to fetch collections',
        );
        hasLoadedOnceRef.current = true;
        setInitialLoading(false);
        setPageLoading(false);
      }
    },
    [
      catalogApi,
      sourceFilter,
      tagFilter,
      ownerRefs,
      debouncedSearchQuery,
      showLatestOnly,
      filterByRepositoryEntity,
    ],
  );

  // Reset to page 1 and fetch when filters/search/mode changes
  useEffect(() => {
    setCurrentPage(1);
    void fetchPage(1);
  }, [fetchPage]);

  // Register invalidation callback
  useEffect(() => {
    return addCollectionsInvalidateCallback(() => {
      void fetchPage(1);
      void fetchFacets();
    });
  }, [fetchPage, fetchFacets]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const hasNextPage = currentPage < totalPages;
  const hasPrevPage = currentPage > 1;

  const goToPage = useCallback(
    (page: number) => {
      const clamped = Math.max(1, Math.min(page, totalPages));
      void fetchPage(clamped);
    },
    [fetchPage, totalPages],
  );

  const nextPage = useCallback(() => {
    if (hasNextPage) {
      void fetchPage(currentPage + 1);
    }
  }, [hasNextPage, currentPage, fetchPage]);

  const prevPage = useCallback(() => {
    if (hasPrevPage) {
      void fetchPage(currentPage - 1);
    }
  }, [hasPrevPage, currentPage, fetchPage]);

  const refresh = useCallback(() => {
    void fetchPage(1);
    void fetchFacets();
    void fetchSyncStatus();
  }, [fetchPage, fetchFacets, fetchSyncStatus]);

  return {
    entities,
    loadedEntityCount: totalUnfilteredCount,
    totalCount,
    initialLoading,
    pageLoading,
    error,
    currentPage,
    totalPages,
    hasNextPage,
    hasPrevPage,
    goToPage,
    nextPage,
    prevPage,
    syncStatusMap,
    hasConfiguredSources,
    allSources,
    allTags,
    sourceFilter,
    setSourceFilter,
    tagFilter,
    setTagFilter,
    ownerRefs,
    setOwnerRefs,
    searchQuery,
    setSearchQuery,
    showLatestOnly,
    setShowLatestOnly,
    refresh,
  };
}
