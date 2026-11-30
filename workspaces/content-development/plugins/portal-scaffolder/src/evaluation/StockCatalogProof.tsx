import { BuiCatalogBodyProof } from './BuiCatalogBodyProof';
import { isUnifiedHeaderProof } from './UnifiedHeaderProof';
import { compatWrapper } from '@backstage/core-compat-api';
import {
  PageBlueprint,
  type ExtensionDefinition,
} from '@backstage/frontend-plugin-api';
import catalogPlugin, {
  CatalogIndexPage,
} from '@backstage/plugin-catalog/alpha';
import { CatalogTable, type CatalogTableRow } from '@backstage/plugin-catalog';
import {
  EntityKindPicker,
  EntityOwnerPicker,
  UserListPicker,
  EntityTagPicker,
  EntityTypePicker,
  EntityAutocompletePicker,
  type DefaultEntityFilters,
  EntityListProvider,
  CatalogFilterLayout,
} from '@backstage/plugin-catalog-react';
import { Link } from '@backstage/core-components';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';

function sourceUrl(row: CatalogTableRow): string | undefined {
  const raw = row.entity.metadata.annotations?.['backstage.io/source-location'];
  const url = raw?.replace(/^url:/, '');
  return url && /^https?:\/\//.test(url) ? url : undefined;
}

class RepositorySourceFilter {
  constructor(readonly values: string[]) {}
  getCatalogFilters() {
    return { 'metadata.annotations.ansible.io/scm-provider': this.values };
  }
}
type RepositoryFilters = DefaultEntityFilters & {
  repositorySource?: RepositorySourceFilter;
};

/** Reuse the published native Catalog subpage; no custom table or filter layout. */
function StockRepositoryCatalog() {
  const domainFilters =
    new URLSearchParams(window.location.search).get('catalogFilterSet') ===
    'domain';
  const Catalog = isUnifiedHeaderProof()
    ? HeaderlessStockCatalog
    : CatalogIndexPage;
  return (
    <Catalog
      pagination={{ mode: 'offset', limit: 10 }}
      initiallySelectedFilter="all"
      filters={
        <>
          <EntityKindPicker initialFilter="component" hidden />
          <EntityTypePicker initialFilter="git-repository" hidden />
          {!domainFilters && (
            <UserListPicker
              initialFilter="all"
              availableFilters={['all', 'starred']}
            />
          )}
          {!domainFilters && <EntityOwnerPicker />}
          <EntityAutocompletePicker<RepositoryFilters>
            name="repositorySource"
            label="Source"
            path="metadata.annotations.ansible.io/scm-provider"
            Filter={RepositorySourceFilter}
          />
          <EntityTagPicker />
        </>
      }
      columns={[
        { ...CatalogTable.columns.createNameColumn(), title: 'Git repository' },
        {
          title: 'Source',
          customSort: (a, b) =>
            String(
              a.entity.metadata.annotations?.['ansible.io/scm-provider'] ?? '',
            ).localeCompare(
              String(
                b.entity.metadata.annotations?.['ansible.io/scm-provider'] ??
                  '',
              ),
            ),
          render: row => {
            const url = sourceUrl(row);
            const provider =
              row.entity.metadata.annotations?.['ansible.io/scm-provider'];
            return url ? (
              <Link to={url}>{provider || 'View source'}</Link>
            ) : (
              'Not recorded'
            );
          },
        },
        {
          title: 'Contains',
          field: 'entity.spec.repository_collection_count',
          render: row => {
            const count = row.entity.spec?.repository_collection_count;
            return typeof count === 'number'
              ? `${count} collection${count === 1 ? '' : 's'}`
              : 'Not recorded';
          },
        },
      ]}
      actions={[
        row => ({
          icon: () => <OpenInNewIcon />,
          tooltip: 'Open repository source',
          disabled: !sourceUrl(row),
          onClick: () => {
            const url = sourceUrl(row);
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
          },
        }),
      ]}
    />
  );
}

/** Header experiment only: public stock table and filters; we own this composition. */
function HeaderlessStockCatalog(props: Parameters<typeof CatalogIndexPage>[0]) {
  return (
    <EntityListProvider pagination={props.pagination}>
      <CatalogFilterLayout>
        <CatalogFilterLayout.Filters>
          {props.filters}
        </CatalogFilterLayout.Filters>
        <CatalogFilterLayout.Content>
          <CatalogTable columns={props.columns} actions={props.actions} />
        </CatalogFilterLayout.Content>
      </CatalogFilterLayout>
    </EntityListProvider>
  );
}

/** Same stock route and route ref; local loader adapter for otherwise-unexposed props. */
export const stockCatalogProofPage: ExtensionDefinition = PageBlueprint.make({
  params: {
    path: '/catalog',
    routeRef: catalogPlugin.routes.catalogIndex,
    title: 'Git Repositories',
    loader: async () =>
      compatWrapper(
        new URLSearchParams(window.location.search).get('catalogBody') ===
          'bui' ? (
          <BuiCatalogBodyProof />
        ) : (
          <StockRepositoryCatalog />
        ),
      ),
  },
});
