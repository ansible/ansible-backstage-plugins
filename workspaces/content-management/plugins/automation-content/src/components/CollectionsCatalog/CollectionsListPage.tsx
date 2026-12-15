import { useEffect, useMemo, useState } from 'react';
import {
  FavoriteToggleIcon,
  Progress,
  TableColumn,
} from '@backstage/core-components';
import {
  Box,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  Link,
  Paper,
  TextField,
  Typography,
} from '@material-ui/core';
import Autocomplete from '@material-ui/lab/Autocomplete';
import NavigateBeforeIcon from '@material-ui/icons/NavigateBefore';
import NavigateNextIcon from '@material-ui/icons/NavigateNext';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import { CatalogTable, CatalogTableRow } from '@backstage/plugin-catalog';
import {
  CatalogFilterLayout,
  EntityKindFilter,
  EntityListProvider,
  EntityOwnerPicker,
  EntitySearchBar,
  EntityTagPicker,
  EntityTypeFilter,
  UserListPicker,
  catalogApiRef,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import type { EntityFilter } from '@backstage/plugin-catalog-react';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
  useRouteRef,
} from '@backstage/core-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { Link as RouterLink, useNavigate } from 'react-router-dom';

import { CollectionsEmptyState } from '../common';
import type { SyncProgressEntry, SyncStatusMap } from '../common';
import { collectionsRouteRef } from '../../routes';
import { useCollectionsStyles } from './styles';
import { PAGE_SIZE } from './constants';
import {
  buildSourceString,
  formatTimeAgo,
  getSourceUrl,
  sortEntities,
} from './utils';
import { CollectionCard } from './CollectionCard';
import { usePaginatedCollections } from './usePaginatedCollections';

function getCollectionDisplayName(entity: Entity): string {
  const spec = entity.spec || {};
  if (
    typeof spec.collection_full_name === 'string' &&
    spec.collection_full_name
  ) {
    return spec.collection_full_name;
  }
  const ns =
    typeof spec.collection_namespace === 'string'
      ? spec.collection_namespace
      : '';
  const name =
    typeof spec.collection_name === 'string' ? spec.collection_name : '';
  if (ns || name) {
    return `${ns}.${name}`;
  }
  return entity.metadata.name;
}

function getCollectionVersion(entity: Entity): string {
  const version = entity.spec?.collection_version;
  return typeof version === 'string' && version ? version : 'N/A';
}

function getLastSyncLabel(
  entity: Entity,
  syncStatusMap: SyncStatusMap,
): string {
  const sourceId =
    entity.metadata?.annotations?.['ansible.io/discovery-source-id'];
  const syncStatus = sourceId ? syncStatusMap[sourceId] : null;
  if (syncStatus?.lastSyncTime) {
    return formatTimeAgo(syncStatus.lastSyncTime);
  }
  if (!syncStatus?.lastSyncTime && !syncStatus?.lastFailedSyncTime) {
    return 'Never Synced';
  }
  return 'Not Available';
}

export const CollectionsTypeFilter = () => {
  const { filters, updateFilters } = useEntityList();
  useEffect(() => {
    if (!filters.kind || !filters.type) {
      updateFilters(prev => ({
        ...prev,
        kind: new EntityKindFilter('Component', 'Component'),
        type: new EntityTypeFilter('ansible-collection'),
      }));
    }
  }, [filters.kind, filters.type, updateFilters]);
  return null;
};

interface EmptyStateWrapperProps {
  filterByRepositoryEntity: boolean;
  onSyncClick?: () => void;
  hasConfiguredSources?: boolean | null;
  syncDisabled?: boolean;
  syncDisabledReason?: string;
  syncInProgress?: boolean;
  syncProgress?: SyncProgressEntry[];
}

const EmptyStateWrapper = ({
  filterByRepositoryEntity,
  onSyncClick,
  hasConfiguredSources,
  syncDisabled,
  syncDisabledReason,
  syncInProgress,
  syncProgress,
}: EmptyStateWrapperProps) => {
  const classes = useCollectionsStyles();
  const emptyState = (
    <CollectionsEmptyState
      onSyncClick={onSyncClick}
      hasConfiguredSources={hasConfiguredSources}
      syncDisabled={syncDisabled}
      syncDisabledReason={syncDisabledReason}
      syncInProgress={syncInProgress}
      syncProgress={syncProgress}
      {...(filterByRepositoryEntity && { repositoryFilter: true })}
    />
  );
  if (filterByRepositoryEntity) {
    return <Box className={classes.emptyStateContainer}>{emptyState}</Box>;
  }
  return emptyState;
};

interface CollectionsListPageProps {
  onSyncClick?: () => void;
  onSourcesStatusChange?: (hasConfiguredSources: boolean | null) => void;
  filterByRepositoryEntity?: Entity | null;
  syncDisabled?: boolean;
  syncDisabledReason?: string;
  syncInProgress?: boolean;
  syncProgress?: SyncProgressEntry[];
}

/** Portal Source Type → catalog annotation filter (L4). */
class CollectionSourceFilter implements EntityFilter {
  constructor(
    private readonly source: string,
    private readonly sourceKind: 'pah' | 'scm' | undefined,
  ) {}

  getCatalogFilters(): Record<string, string | string[]> {
    if (!this.source || this.source === 'All') {
      return {};
    }
    if (this.sourceKind === 'pah') {
      return {
        'metadata.annotations.ansible.io/collection-source-repository':
          this.source,
      };
    }
    return {
      'metadata.annotations.ansible.io/scm-host-name': this.source,
    };
  }
}

/** Portal latest-only → is-latest-version annotation (L4). */
class CollectionLatestOnlyFilter implements EntityFilter {
  constructor(private readonly enabled: boolean) {}

  getCatalogFilters(): Record<string, string | string[]> {
    if (!this.enabled) {
      return {};
    }
    return {
      'metadata.annotations.ansible.io/is-latest-version': 'true',
    };
  }
}

interface CollectionsFiltersProps {
  allSources: string[];
  sourceTypeByName: Record<string, 'pah' | 'scm'>;
  initialLoading: boolean;
}

const CollectionsFilters = ({
  allSources,
  sourceTypeByName,
  initialLoading,
}: CollectionsFiltersProps) => {
  const classes = useCollectionsStyles();
  const { updateFilters } = useEntityList();
  const [sourceFilter, setSourceFilter] = useState('All');
  const [showLatestOnly, setShowLatestOnly] = useState(true);

  useEffect(() => {
    updateFilters({
      collectionSource: new CollectionSourceFilter(
        sourceFilter,
        sourceTypeByName[sourceFilter],
      ),
      collectionLatest: new CollectionLatestOnlyFilter(showLatestOnly),
    } as Parameters<typeof updateFilters>[0]);
  }, [sourceFilter, showLatestOnly, sourceTypeByName, updateFilters]);

  return (
    <CatalogFilterLayout.Filters>
      <EntitySearchBar />
      <UserListPicker availableFilters={['starred', 'all']} />
      <EntityOwnerPicker />
      <EntityTagPicker />

      <Typography
        style={{
          marginTop: 16,
          fontWeight: 600,
          fontSize: '0.875rem',
        }}
      >
        Source Type
      </Typography>
      <Paper className={classes.paper}>
        <Autocomplete
          options={allSources}
          value={sourceFilter}
          onChange={(_event, newValue) => setSourceFilter(newValue || 'All')}
          openOnFocus
          disabled={initialLoading}
          renderInput={params => (
            <TextField
              {...params}
              placeholder="Search sources..."
              variant="standard"
              InputProps={{
                ...params.InputProps,
                disableUnderline: true,
                style: { fontSize: '0.875rem' },
              }}
            />
          )}
          disableClearable={sourceFilter === 'All'}
          size="small"
          fullWidth
        />
      </Paper>

      <FormControlLabel
        control={
          <Checkbox
            checked={showLatestOnly}
            onChange={e => setShowLatestOnly(e.target.checked)}
            color="primary"
            size="small"
            disabled={initialLoading}
          />
        }
        label="Show latest version only"
        style={{ marginTop: 16 }}
      />
    </CatalogFilterLayout.Filters>
  );
};

function getDisplayedEntities(
  paginatedEntities: Entity[],
  filterByRepositoryEntity: Entity | null | undefined,
  isStarredFilter: boolean,
  showLatestOnly: boolean,
  isStarredEntity: (entity: Entity) => boolean,
): Entity[] {
  if (filterByRepositoryEntity) return paginatedEntities;

  if (isStarredFilter) {
    let starred = paginatedEntities.filter(e => isStarredEntity(e));
    if (showLatestOnly) {
      starred = starred.filter(
        e =>
          e.metadata?.annotations?.['ansible.io/is-latest-version'] === 'true',
      );
    }
    return sortEntities(starred);
  }
  return paginatedEntities;
}

interface CollectionsCardsProps {
  initialLoading: boolean;
  pageLoading: boolean;
  showNoFilterMatches: boolean;
  showNoStarredOnPage: boolean;
  displayedEntities: Entity[];
  navigate: (path: string) => void;
  isStarredEntity: (entity: Entity) => boolean;
  toggleStarredEntity: (entity: Entity) => void;
  syncStatusMap: SyncStatusMap;
}

const CollectionsCards = ({
  initialLoading,
  pageLoading,
  showNoFilterMatches,
  showNoStarredOnPage,
  displayedEntities,
  navigate,
  isStarredEntity,
  toggleStarredEntity,
  syncStatusMap,
}: CollectionsCardsProps) => {
  const classes = useCollectionsStyles();

  if (initialLoading) {
    return (
      <Box className={classes.cardsContainer}>
        <Progress />
      </Box>
    );
  }

  if ((showNoFilterMatches || showNoStarredOnPage) && !pageLoading) {
    return (
      <Box className={classes.cardsContainer}>
        <Typography variant="body1" color="textSecondary" component="p">
          {showNoStarredOnPage
            ? 'No starred collections on this page. Browse other pages to find your starred collections.'
            : 'No collections match your search or filters.'}
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      className={classes.cardsContainer}
      style={pageLoading ? { opacity: 0.5, pointerEvents: 'none' } : {}}
      aria-busy={pageLoading}
      {...(pageLoading ? { inert: '' } : {})}
    >
      {displayedEntities.map(entity => (
        <CollectionCard
          key={entity.metadata.uid || entity.metadata.name}
          entity={entity}
          onClick={navigate}
          isStarred={isStarredEntity(entity)}
          onToggleStar={toggleStarredEntity}
          syncStatusMap={syncStatusMap}
        />
      ))}
    </Box>
  );
};

interface CollectionsPaginationProps {
  isStarredFilter: boolean;
  displayedCount: number;
  startIndex: number;
  endIndex: number;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
  prevPage: () => void;
  nextPage: () => void;
}

const CollectionsPagination = ({
  isStarredFilter,
  displayedCount,
  startIndex,
  endIndex,
  totalCount,
  currentPage,
  totalPages,
  hasPrevPage,
  hasNextPage,
  prevPage,
  nextPage,
}: CollectionsPaginationProps) => {
  const classes = useCollectionsStyles();
  return (
    <Box className={classes.paginationContainer}>
      <Typography className={classes.paginationInfo}>
        {isStarredFilter
          ? `Showing ${displayedCount} starred on this page`
          : `Showing ${
              startIndex + 1
            }-${endIndex} of ${totalCount} collections`}
      </Typography>
      <Box className={classes.paginationControls}>
        <IconButton
          size="small"
          disabled={!hasPrevPage}
          onClick={prevPage}
          aria-label="Previous page"
        >
          <NavigateBeforeIcon />
        </IconButton>
        <Typography variant="body2">
          {isStarredFilter
            ? `Page ${currentPage}`
            : `Page ${currentPage} of ${totalPages}`}
        </Typography>
        <IconButton
          size="small"
          disabled={!hasNextPage}
          onClick={nextPage}
          aria-label="Next page"
        >
          <NavigateNextIcon />
        </IconButton>
      </Box>
    </Box>
  );
};

/**
 * Main Collections route experiment: stock CatalogTable + L2 column set
 * (Collection / Version / Source / Last sync / Actions) — portal Desired fields only.
 */
const CollectionsTableListPage = ({
  onSyncClick,
  onSourcesStatusChange,
  syncDisabled,
  syncDisabledReason,
  syncInProgress,
  syncProgress,
}: Omit<CollectionsListPageProps, 'filterByRepositoryEntity'>) => {
  const classes = useCollectionsStyles();
  const catalogApi = useApi(catalogApiRef);
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const collectionsPath = useRouteRef(collectionsRouteRef)();
  const { isStarredEntity, toggleStarredEntity } = useStarredEntities();
  const { loading, entities, error } = useEntityList();

  const {
    hasConfiguredSources,
    syncStatusMap,
    allSources,
    sourceTypeByName,
    initialLoading: sourcesLoading,
  } = usePaginatedCollections({
    catalogApi,
    discoveryApi,
    fetchApi,
  });

  useEffect(() => {
    if (onSourcesStatusChange) {
      onSourcesStatusChange(hasConfiguredSources);
    }
  }, [hasConfiguredSources, onSourcesStatusChange]);

  const columns: TableColumn<CatalogTableRow>[] = useMemo(
    () => [
      {
        title: 'Collection',
        field: 'resolved.name',
        highlight: true,
        render: ({ entity }) => {
          const name = getCollectionDisplayName(entity);
          const linkPath = `${collectionsPath}/${encodeURIComponent(
            entity.metadata.name,
          )}`;
          return (
            <Link component={RouterLink} to={linkPath}>
              {name}
            </Link>
          );
        },
      },
      {
        title: 'Version',
        width: '120px',
        render: ({ entity }) => getCollectionVersion(entity),
      },
      {
        title: 'Source',
        render: ({ entity }) => {
          const sourceString = buildSourceString(entity);
          const sourceUrl = getSourceUrl(entity);
          if (!sourceUrl) {
            return sourceString;
          }
          return (
            <Link
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
            >
              {sourceString}
              <OpenInNewIcon
                style={{ fontSize: 14, marginLeft: 4, verticalAlign: 'middle' }}
              />
            </Link>
          );
        },
      },
      {
        title: 'Last sync',
        width: '160px',
        render: ({ entity }) => getLastSyncLabel(entity, syncStatusMap),
      },
    ],
    [collectionsPath, syncStatusMap],
  );

  const actions = useMemo(
    () => [
      ({ entity }: CatalogTableRow) => {
        const isStarred = isStarredEntity(entity);
        return {
          icon: () => <FavoriteToggleIcon isFavorite={isStarred} />,
          tooltip: isStarred ? 'Remove from favorites' : 'Add to favorites',
          onClick: () => {
            void toggleStarredEntity(entity);
          },
        };
      },
    ],
    [isStarredEntity, toggleStarredEntity],
  );

  if (error) {
    return <div>Error: {error.toString()}</div>;
  }

  const showCatalogEmptyState =
    !loading && entities.length === 0 && hasConfiguredSources === false;

  if (showCatalogEmptyState) {
    return (
      <EmptyStateWrapper
        filterByRepositoryEntity={false}
        onSyncClick={onSyncClick}
        hasConfiguredSources={hasConfiguredSources}
        syncDisabled={syncDisabled}
        syncDisabledReason={syncDisabledReason}
        syncInProgress={syncInProgress}
        syncProgress={syncProgress}
      />
    );
  }

  return (
    <div style={{ flexDirection: 'column', width: '100%' }}>
      <CollectionsTypeFilter />
      <Box className={classes.catalogLayout}>
        <CatalogFilterLayout>
          <CollectionsFilters
            allSources={allSources}
            sourceTypeByName={sourceTypeByName}
            initialLoading={sourcesLoading}
          />
          <CatalogFilterLayout.Content>
            <CatalogTable
              title="Ansible Collections"
              columns={columns}
              actions={actions}
            />
          </CatalogFilterLayout.Content>
        </CatalogFilterLayout>
      </Box>
    </div>
  );
};

/** Git-repo embed path: keep existing card pagination (not part of this experiment). */
const CollectionsRepoCardsListPage = ({
  onSyncClick,
  onSourcesStatusChange,
  filterByRepositoryEntity,
  syncDisabled,
  syncDisabledReason,
  syncInProgress,
  syncProgress,
}: CollectionsListPageProps & { filterByRepositoryEntity: Entity }) => {
  const classes = useCollectionsStyles();
  const catalogApi = useApi(catalogApiRef);
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const navigate = useNavigate();
  const { isStarredEntity, toggleStarredEntity } = useStarredEntities();

  const {
    entities: paginatedEntities,
    totalCount,
    initialLoading,
    pageLoading,
    error,
    currentPage,
    totalPages,
    hasNextPage,
    hasPrevPage,
    nextPage,
    prevPage,
    syncStatusMap,
    hasConfiguredSources,
  } = usePaginatedCollections({
    catalogApi,
    discoveryApi,
    fetchApi,
    filterByRepositoryEntity,
  });

  useEffect(() => {
    if (onSourcesStatusChange) {
      onSourcesStatusChange(hasConfiguredSources);
    }
  }, [hasConfiguredSources, onSourcesStatusChange]);

  const displayedEntities = getDisplayedEntities(
    paginatedEntities,
    filterByRepositoryEntity,
    false,
    false,
    isStarredEntity,
  );

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, totalCount);

  if (error !== null) {
    return <div>Error: {error}</div>;
  }

  if (!initialLoading && totalCount === 0) {
    return (
      <EmptyStateWrapper
        filterByRepositoryEntity
        onSyncClick={onSyncClick}
        hasConfiguredSources={hasConfiguredSources}
        syncDisabled={syncDisabled}
        syncDisabledReason={syncDisabledReason}
        syncInProgress={syncInProgress}
        syncProgress={syncProgress}
      />
    );
  }

  return (
    <div style={{ flexDirection: 'column', width: '100%' }}>
      <Box
        className={`${classes.catalogLayout} ${classes.catalogLayoutStretch}`}
      >
        <CatalogFilterLayout>
          <CatalogFilterLayout.Content>
            <Box>
              <Box className={classes.contentHeader}>
                <Typography variant="h6" className={classes.contentTitle}>
                  Ansible Collections ({totalCount})
                  {(initialLoading || pageLoading) && (
                    <CircularProgress
                      size={16}
                      style={{ marginLeft: 8, verticalAlign: 'middle' }}
                    />
                  )}
                </Typography>
              </Box>

              <CollectionsCards
                initialLoading={initialLoading}
                pageLoading={pageLoading}
                showNoFilterMatches={false}
                showNoStarredOnPage={false}
                displayedEntities={displayedEntities}
                navigate={navigate}
                isStarredEntity={isStarredEntity}
                toggleStarredEntity={toggleStarredEntity}
                syncStatusMap={syncStatusMap}
              />

              {!initialLoading && totalPages > 1 && (
                <CollectionsPagination
                  isStarredFilter={false}
                  displayedCount={displayedEntities.length}
                  startIndex={startIndex}
                  endIndex={endIndex}
                  totalCount={totalCount}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  hasPrevPage={hasPrevPage}
                  hasNextPage={hasNextPage}
                  prevPage={prevPage}
                  nextPage={nextPage}
                />
              )}
            </Box>
          </CatalogFilterLayout.Content>
        </CatalogFilterLayout>
      </Box>
    </div>
  );
};

export const CollectionsListPage = ({
  filterByRepositoryEntity,
  ...rest
}: CollectionsListPageProps) => {
  if (filterByRepositoryEntity) {
    return (
      <CollectionsRepoCardsListPage
        filterByRepositoryEntity={filterByRepositoryEntity}
        {...rest}
      />
    );
  }
  return <CollectionsTableListPage {...rest} />;
};

interface CollectionsContentProps {
  onSyncClick?: () => void;
  onSourcesStatusChange?: (hasConfiguredSources: boolean | null) => void;
  syncDisabled?: boolean;
  syncDisabledReason?: string;
  syncInProgress?: boolean;
  syncProgress?: SyncProgressEntry[];
}

export const CollectionsContent = ({
  onSyncClick,
  onSourcesStatusChange,
  syncDisabled,
  syncDisabledReason,
  syncInProgress,
  syncProgress,
}: CollectionsContentProps) => {
  const classes = useCollectionsStyles();

  return (
    <Box display="flex" justifyContent="space-between" width="100%">
      <Box className={classes.flex} width="100%">
        <EntityListProvider pagination>
          <CollectionsListPage
            onSyncClick={onSyncClick}
            onSourcesStatusChange={onSourcesStatusChange}
            syncDisabled={syncDisabled}
            syncDisabledReason={syncDisabledReason}
            syncInProgress={syncInProgress}
            syncProgress={syncProgress}
          />
        </EntityListProvider>
      </Box>
    </Box>
  );
};
