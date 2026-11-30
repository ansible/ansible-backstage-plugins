import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { CellText, Checkbox, type ColumnConfig } from '@backstage/ui';
import { PortalCatalogBody } from './PortalCatalogBody';

type Item = { id: string; name: string; detail: string };
const repositoryColumns: ColumnConfig<Item>[] = [
  {
    id: 'name',
    label: 'Repository',
    isRowHeader: true,
    cell: item => <CellText title={item.name} />,
  },
  {
    id: 'detail',
    label: 'Contains',
    cell: item => <CellText title={item.detail} />,
  },
];
const collectionColumns: ColumnConfig<Item>[] = [
  {
    id: 'name',
    label: 'Collection',
    isRowHeader: true,
    cell: item => <CellText title={item.name} />,
  },
  {
    id: 'detail',
    label: 'Version',
    cell: item => <CellText title={item.detail} />,
  },
];

it('accepts different view columns/data and removes an omitted filter rail', () => {
  const { rerender } = render(
    <PortalCatalogBody
      columns={repositoryColumns}
      tableProps={{
        data: [{ id: 'repo', name: 'automation', detail: '2 collections' }],
        pagination: { type: 'none' },
      }}
      search={{ value: '', onChange: jest.fn() }}
      searchLabel="Search repositories"
      filters={<Checkbox>Starred repositories</Checkbox>}
    />,
  );
  expect(screen.getByRole('columnheader', { name: 'Contains' })).toBeVisible();
  expect(screen.getByText('2 collections')).toBeVisible();
  expect(
    screen.getByRole('complementary', { name: 'Catalog filters' }),
  ).toBeVisible();
  rerender(
    <PortalCatalogBody
      columns={collectionColumns}
      tableProps={{
        data: [
          { id: 'collection', name: 'community.general', detail: '10.3.0' },
        ],
        pagination: { type: 'none' },
      }}
      search={{ value: '', onChange: jest.fn() }}
      searchLabel="Search collections"
    />,
  );
  expect(screen.getByRole('columnheader', { name: 'Version' })).toBeVisible();
  expect(screen.getByText('10.3.0')).toBeVisible();
  expect(
    screen.queryByRole('columnheader', { name: 'Contains' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
});

it('delegates search, clear and page-specific filter changes to its consumer', () => {
  const onSearch = jest.fn();
  const onClear = jest.fn();
  const onLatest = jest.fn();
  render(
    <PortalCatalogBody
      columns={collectionColumns}
      tableProps={{ data: [], pagination: { type: 'none' } }}
      search={{ value: 'community', onChange: onSearch }}
      searchLabel="Search collections"
      filters={
        <Checkbox onChange={onLatest}>Show latest version only</Checkbox>
      }
      onClearFilters={onClear}
      emptyState="No matching collections"
    />,
  );
  fireEvent.change(
    screen.getByRole('searchbox', { name: 'Search collections' }),
    { target: { value: 'ansible' } },
  );
  expect(onSearch).toHaveBeenCalledWith('ansible');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(onClear).toHaveBeenCalledTimes(1);
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Show latest version only' }),
  );
  expect(onLatest).toHaveBeenCalledWith(true);
  expect(screen.getByText('No matching collections')).toBeVisible();
});
