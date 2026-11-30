import type { ReactNode } from 'react';
import {
  Box,
  Button,
  Flex,
  SearchField,
  Table,
  type ColumnConfig,
  type SearchState,
  type TableItem,
  type TableProps,
} from '@backstage/ui';

/** Shared catalog structure; each consuming page owns its data and workflows. */
export type PortalCatalogBodyProps<T extends TableItem> = {
  columns: readonly ColumnConfig<T>[];
  tableProps: Omit<
    TableProps<T>,
    'columnConfig' | 'emptyState' | 'className' | 'style'
  >;
  search: SearchState;
  searchLabel: string;
  filters?: ReactNode;
  filterLabel?: string;
  emptyState?: ReactNode;
  notice?: ReactNode;
  /** Supply only while a search/filter is active. Reset semantics belong to the page. */
  onClearFilters?: () => void;
};

/**
 * An L4 composition of stock BUI controls, not a replacement table or a stock
 * Backstage Catalog page. Contains no entity types, backend APIs or theme overrides.
 * The page header is supplied separately by the consuming page/host.
 */
export function PortalCatalogBody<T extends TableItem>({
  columns,
  tableProps,
  search,
  searchLabel,
  filters,
  filterLabel = 'Catalog filters',
  emptyState,
  notice,
  onClearFilters,
}: PortalCatalogBodyProps<T>) {
  return (
    <Box p="4">
      {notice}
      <Flex
        direction={{ initial: 'column', md: 'row' }}
        gap="4"
        align="stretch"
      >
        {filters && (
          <Box
            as="aside"
            aria-label={filterLabel}
            basis={{ initial: 'auto', md: '240px' }}
            shrink={false}
          >
            <Flex direction="column" gap="4">
              {filters}
            </Flex>
          </Box>
        )}
        <Box grow basis={{ initial: 'auto', md: '0px' }} minWidth="0">
          <Flex direction="column" gap="4">
            <SearchField
              label={searchLabel}
              value={search.value}
              onChange={search.onChange}
            />
            {onClearFilters && (
              <Button variant="tertiary" onPress={onClearFilters}>
                Clear filters
              </Button>
            )}
            <Table
              {...tableProps}
              columnConfig={columns}
              emptyState={emptyState}
            />
          </Flex>
        </Box>
      </Flex>
    </Box>
  );
}
