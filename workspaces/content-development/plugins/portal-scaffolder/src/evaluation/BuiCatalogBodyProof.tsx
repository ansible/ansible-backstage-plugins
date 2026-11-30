import { PortalCatalogBody } from '@ansible/portal-plugin-sdk';
import { useCallback, useEffect, useState } from 'react';
import {
  type Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  readCatalogProofSignals,
  type RepositorySignals,
} from './readCatalogProofSignals';
import {
  catalogApiRef,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import { RiMore2Line, RiStarFill, RiStarLine } from '@remixicon/react';
import {
  Flex,
  Cell,
  CellText,
  MenuTrigger,
  ButtonIcon,
  Alert,
  Menu,
  MenuItem,
  Select,
  useTable,
  type ColumnConfig,
} from '@backstage/ui';

type Row = { id: string; entity: Entity; signals?: RepositorySignals };
type Filters = {
  source?: string;
  tag?: string;
  personal?: string;
};
const sourceKey = 'metadata.annotations.ansible.io/scm-provider';
const baseFilter = { kind: 'Component', 'spec.type': 'git-repository' };

export function repositoryQuery({
  offset,
  pageSize,
  search,
  filter,
  sort,
}: {
  offset: number;
  pageSize: number;
  search: string;
  filter?: Filters;
  sort: {
    column: string | number;
    direction: 'ascending' | 'descending';
  } | null;
}) {
  const sortFields: Record<string, string> = {
    name: 'metadata.name',
    source: sourceKey,
  };
  return {
    offset,
    limit: pageSize,
    filter: {
      ...baseFilter,
      ...(filter?.source ? { [sourceKey]: filter.source } : {}),
      ...(filter?.tag ? { 'metadata.tags': filter.tag } : {}),
    },
    ...(search ? { fullTextFilter: { term: search } } : {}),
    ...(sort && sortFields[String(sort.column)]
      ? {
          orderFields: {
            field: sortFields[String(sort.column)],
            order:
              sort.direction === 'ascending'
                ? ('asc' as const)
                : ('desc' as const),
          },
        }
      : {}),
  };
}
function sourceUrl(entity: Entity) {
  const value = entity.metadata.annotations?.[
    'backstage.io/source-location'
  ]?.replace(/^url:/, '');
  return value && /^https?:\/\//.test(value) ? value : undefined;
}
function detailUrl(entity: Entity) {
  return `/catalog/${
    entity.metadata.namespace ?? 'default'
  }/${entity.kind.toLowerCase()}/${entity.metadata.name}?headerProof=${
    new URLSearchParams(window.location.search).get('headerProof') ??
    'unified-hybrid'
  }`;
}

/** BUI composition proof using the real catalog API; no prototype data or page CSS. */
export function BuiCatalogBodyProof() {
  const api = useApi(catalogApiRef);
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const config = useApi(configApiRef);
  const apmeEnabled =
    config.getOptionalBoolean('ansible.apme.enabled') === true;
  const { starredEntities, isStarredEntity, toggleStarredEntity } =
    useStarredEntities();
  const [facets, setFacets] = useState<Record<string, { value: string }[]>>({});
  const [facetError, setFacetError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void api
      .getEntityFacets({
        filter: baseFilter,
        facets: [sourceKey, 'metadata.tags'],
      })
      .then(result => {
        if (!cancelled) setFacets(result.facets);
      })
      .catch(() => {
        if (!cancelled) setFacetError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);
  const getData = useCallback(
    async (params: Parameters<typeof repositoryQuery>[0]) => {
      const query = repositoryQuery(params);
      // Restrict on the server before pagination; never filter only the visible page.
      const refs = Array.from(starredEntities);
      if (params.filter?.personal === 'starred' && refs.length === 0) {
        return { data: [], totalCount: 0 };
      }
      const response = await api.queryEntities(
        params.filter?.personal === 'starred'
          ? {
              ...query,
              filter: refs.map(ref => {
                const { kind, namespace, name } = parseEntityRef(ref);
                return {
                  ...query.filter,
                  kind,
                  'metadata.namespace': namespace,
                  'metadata.name': name,
                };
              }),
            }
          : query,
      );
      const signals = await readCatalogProofSignals(
        response.items,
        discovery,
        fetchApi,
        apmeEnabled,
      );
      return {
        data: response.items.map(entity => ({
          id: stringifyEntityRef(entity),
          entity,
          signals: signals[stringifyEntityRef(entity)],
        })),
        totalCount: response.totalItems,
      };
    },
    [api, starredEntities, discovery, fetchApi, apmeEnabled],
  );
  const { tableProps, search, filter, reload } = useTable<Row, Filters>({
    mode: 'offset',
    getData,
    initialFilter: {},
    paginationOptions: { pageSize: 10, pageSizeOptions: [5, 10, 20] },
  });
  // BUI caches pages by table query; a changed favorites subscription is external
  // to that query and must explicitly invalidate an active Starred result.
  useEffect(() => {
    if (filter.value?.personal === 'starred') reload();
  }, [starredEntities, filter.value?.personal, reload]);
  const columns: ColumnConfig<Row>[] = [
    {
      id: 'name',
      label: 'Git repository',
      isRowHeader: true,
      isSortable: true,
      cell: ({ entity }) => (
        <CellText
          title={entity.metadata.title ?? entity.metadata.name}
          href={detailUrl(entity)}
        />
      ),
    },
    {
      id: 'source',
      label: 'Source',
      isSortable: true,
      cell: ({ entity }) => (
        <CellText
          title={
            entity.metadata.annotations?.['ansible.io/scm-provider'] ??
            'Not recorded'
          }
        />
      ),
    },
    {
      id: 'contains',
      label: 'Contains',
      cell: ({ entity }) => (
        <CellText
          title={
            typeof entity.spec?.repository_collection_count === 'number'
              ? `${entity.spec.repository_collection_count} collection(s)`
              : 'Not recorded'
          }
        />
      ),
    },
    {
      id: 'findings',
      label: 'Findings',
      cell: ({ signals }) => (
        <CellText title={signals?.findings ?? 'Unavailable'} />
      ),
    },
    {
      id: 'activity',
      label: 'Activity',
      cell: ({ signals }) => (
        <CellText title={signals?.activity ?? 'Unavailable'} />
      ),
    },
    {
      id: 'synced',
      label: 'Synced',
      cell: ({ signals }) => (
        <CellText title={signals?.synced ?? 'Unavailable'} />
      ),
    },
    {
      id: 'actions',
      label: 'Actions',
      cell: ({ entity }) => (
        <Cell>
          <Flex gap="1" align="center">
            <ButtonIcon
              variant="tertiary"
              aria-label={`${isStarredEntity(entity) ? 'Unstar' : 'Star'} ${
                entity.metadata.name
              }`}
              icon={isStarredEntity(entity) ? <RiStarFill /> : <RiStarLine />}
              onPress={() => toggleStarredEntity(entity)}
            />
            <MenuTrigger>
              <ButtonIcon
                variant="tertiary"
                icon={<RiMore2Line />}
                aria-label={`Actions for ${entity.metadata.name}`}
              />
              {/* Keep the last-column menu inside the viewport without an edge resize. */}
              <Menu placement="bottom end">
                <MenuItem href={detailUrl(entity)}>Open details</MenuItem>
                {sourceUrl(entity) && (
                  <MenuItem href={sourceUrl(entity)}>
                    Open repository source
                  </MenuItem>
                )}
              </Menu>
            </MenuTrigger>
          </Flex>
        </Cell>
      ),
    },
  ];
  const hasActiveFilters = Boolean(
    search.value ||
      Object.values(filter.value ?? {}).some(value => value && value !== 'all'),
  );
  return (
    <PortalCatalogBody
      columns={columns}
      tableProps={tableProps}
      search={search}
      searchLabel="Search repositories"
      filterLabel="Git repository filters"
      emptyState="No repositories match these filters."
      notice={
        facetError ? (
          <Alert
            status="warning"
            title="Filter choices could not be loaded. The table request is independent."
          />
        ) : undefined
      }
      onClearFilters={
        hasActiveFilters
          ? () => {
              search.onChange('');
              filter.onChange({});
            }
          : undefined
      }
      filters={
        <>
          <Select
            label="Show"
            options={[
              { id: 'all', label: 'All' },
              { id: 'starred', label: 'Starred' },
            ]}
            selectedKey={filter.value?.personal ?? 'all'}
            onSelectionChange={key =>
              filter.onChange({ ...filter.value, personal: String(key) })
            }
          />
          <Select
            label="Source"
            options={[
              { id: '', label: 'All sources' },
              ...(facets[sourceKey] ?? []).map(({ value }) => ({
                id: value,
                label: value,
              })),
            ]}
            selectedKey={filter.value?.source ?? ''}
            onSelectionChange={key =>
              filter.onChange({
                ...filter.value,
                source: key ? String(key) : undefined,
              })
            }
          />
          <Select
            label="Tags"
            options={[
              { id: '', label: 'All tags' },
              ...(facets['metadata.tags'] ?? []).map(({ value }) => ({
                id: value,
                label: value,
              })),
            ]}
            selectedKey={filter.value?.tag ?? ''}
            onSelectionChange={key =>
              filter.onChange({
                ...filter.value,
                tag: key ? String(key) : undefined,
              })
            }
          />
        </>
      }
    />
  );
}
