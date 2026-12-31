import type { ComponentProps, ReactNode } from 'react';
import { Alert, Table, Text } from '@backstage/ui';

type CatalogRow = { id: string | number };

type BuiCatalogResultsProps<Row extends CatalogRow> = Omit<
  ComponentProps<typeof Table<Row>>,
  'emptyState'
> & {
  summary: ReactNode;
  emptyMessage: string;
  errorTitle?: string;
};

export function BuiCatalogResults<Row extends CatalogRow>({
  summary,
  emptyMessage,
  errorTitle,
  ...tableProps
}: BuiCatalogResultsProps<Row>) {
  if (errorTitle) return <Alert status="danger" title={errorTitle} />;

  return (
    <>
      {!tableProps.isPending && <Text>{summary}</Text>}
      <Table {...tableProps} emptyState={<Text>{emptyMessage}</Text>} />
    </>
  );
}
