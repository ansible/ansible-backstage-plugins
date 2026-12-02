import { render, screen } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';

jest.mock('@backstage/plugin-catalog-react', () => {
  const actual = jest.requireActual('@backstage/plugin-catalog-react');
  const Layout = Object.assign(
    ({ children }: PropsWithChildren) => <div>{children}</div>,
    {
      Filters: ({ children }: PropsWithChildren) => <aside>{children}</aside>,
      Content: ({ children }: PropsWithChildren) => <main>{children}</main>,
    },
  );
  return {
    ...actual,
    CatalogFilterLayout: Layout,
    EntityListProvider: ({ children }: PropsWithChildren) => (
      <div>{children}</div>
    ),
    FavoriteEntity: () => null,
    UserListPicker: () => null,
    useStarredEntities: () => ({ starredEntities: new Set<string>() }),
    useEntityList: () => ({
      entities: [
        {
          kind: 'Component',
          metadata: { name: 'ee-saved', tags: [] },
          spec: { type: 'execution-environment' },
        },
      ],
      loading: false,
      totalItems: 1,
      limit: 10,
      offset: 0,
      filters: {},
      updateFilters: jest.fn(),
      setLimit: jest.fn(),
      setOffset: jest.fn(),
    }),
  };
});

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: () => ({
    getEntityByRef: jest.fn(),
    getEntityFacets: jest.fn().mockResolvedValue({ facets: {} }),
  }),
}));

jest.mock('@backstage/core-components', () => ({
  ...jest.requireActual('@backstage/core-components'),
  Table: ({
    title,
    data,
    columns,
  }: {
    title: string;
    data: any[];
    columns: { render?: (entity: any) => React.ReactNode }[];
  }) => (
    <div>
      {title}
      {data.length}
      {data.map((item, index) => columns[0].render?.(item) ?? index)}
    </div>
  ),
}));

jest.mock('@ansible/portal-plugin-sdk', () => ({
  EntityLinkButton: ({ children }: PropsWithChildren) => (
    <span>{children}</span>
  ),
}));

import { EntityCatalogContent } from './CatalogContent';

describe('EntityCatalogContent', () => {
  it('shows saved EE definitions from the catalog', () => {
    render(
      <MemoryRouter>
        <EntityCatalogContent />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('Execution Environments definition files (1)1'),
    ).toBeInTheDocument();
    expect(screen.getByText('ee-saved')).toBeInTheDocument();
  });
});
