import { useEffect } from 'react';
import { Progress } from '@backstage/core-components';
import {
  Box,
  CircularProgress,
  IconButton,
  Typography,
} from '@material-ui/core';
import NavigateBeforeIcon from '@material-ui/icons/NavigateBefore';
import NavigateNextIcon from '@material-ui/icons/NavigateNext';
import {
  CatalogFilterLayout,
  EntityKindFilter,
  EntityTypeFilter,
  catalogApiRef,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { useNavigate } from 'react-router-dom';

import { CollectionsEmptyState } from '../common';
import type { SyncStatusMap } from '../common';
import { useCollectionsStyles } from './styles';
import { PAGE_SIZE } from './constants';
import { CollectionCard } from './CollectionCard';
import { usePaginatedCollections } from './usePaginatedCollections';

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

interface CollectionsCardsProps {
  initialLoading: boolean;
  pageLoading: boolean;
  displayedEntities: Entity[];
  navigate: (path: string) => void;
  isStarredEntity: (entity: Entity) => boolean;
  toggleStarredEntity: (entity: Entity) => void;
  syncStatusMap: SyncStatusMap;
}

const CollectionsCards = ({
  initialLoading,
  pageLoading,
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
        Showing {startIndex + 1}-{endIndex} of {totalCount} collections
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
          Page {currentPage} of {totalPages}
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

export const CollectionsListPage = ({
  filterByRepositoryEntity,
}: {
  filterByRepositoryEntity: Entity;
}) => {
  const classes = useCollectionsStyles();
  const catalogApi = useApi(catalogApiRef);
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const navigate = useNavigate();
  const { isStarredEntity, toggleStarredEntity } = useStarredEntities();
  const {
    entities,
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
  } = usePaginatedCollections({
    catalogApi,
    discoveryApi,
    fetchApi,
    filterByRepositoryEntity,
  });

  if (error !== null) return <div>Error: {error}</div>;
  if (!initialLoading && totalCount === 0) {
    return (
      <Box className={classes.emptyStateContainer}>
        <CollectionsEmptyState repositoryFilter />
      </Box>
    );
  }

  return (
    <div style={{ flexDirection: 'column', width: '100%' }}>
      <CollectionsTypeFilter />
      <Box
        className={`${classes.catalogLayout} ${classes.catalogLayoutStretch}`}
      >
        <CatalogFilterLayout>
          <CatalogFilterLayout.Content>
            <Box>
              <Box className={classes.contentHeader}>
                <Typography variant="h6" className={classes.contentTitle}>
                  Ansible Collections{!initialLoading && ` (${totalCount})`}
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
                displayedEntities={entities}
                navigate={navigate}
                isStarredEntity={isStarredEntity}
                toggleStarredEntity={toggleStarredEntity}
                syncStatusMap={syncStatusMap}
              />
              {!initialLoading && totalPages > 1 && (
                <CollectionsPagination
                  startIndex={(currentPage - 1) * PAGE_SIZE}
                  endIndex={Math.min(currentPage * PAGE_SIZE, totalCount)}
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
