import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { notificationStore } from '../../notifications/notificationStore';

const mockNativeCatalogItemActions = jest.fn((_props: unknown) => null);
jest.mock('@ansible/portal-extension-host/alpha', () => ({
  ...jest.requireActual('@ansible/portal-extension-host/alpha'),
  NativeCatalogItemActions: (props: unknown) =>
    mockNativeCatalogItemActions(props),
}));
const mockNavigate = jest.fn();
const mockUpdateFilters = jest.fn();
const mockSetLimit = jest.fn();
const mockSetOffset = jest.fn();
const mockGetEntityByRef = jest.fn();
const mockGetEntityFacets = jest.fn();
const mockGetEntitiesByRefs = jest.fn();
let mockEntityList: Record<string, any>;

const makeEntityList = (overrides: Record<string, unknown> = {}) => ({
  entities: [
    {
      kind: 'Component',
      metadata: {
        name: 'ee-saved',
        namespace: 'team-a',
        description: 'A saved execution environment with a long description',
        tags: ['one', 'two', 'three', 'four'],
        annotations: {
          'ansible.io/scm-provider': 'github',
          'backstage.io/source-location':
            'https://github.com/org/repo/tree/main',
          'backstage.io/view-url': 'https://github.com/org/repo',
          'ansible.io/download-experience': 'true',
        },
      },
      spec: { type: 'execution-environment', owner: 'user:default/team' },
    },
  ],
  loading: false,
  totalItems: 1,
  limit: 10,
  offset: 0,
  filters: {},
  updateFilters: mockUpdateFilters,
  setLimit: mockSetLimit,
  setOffset: mockSetOffset,
  ...overrides,
});

mockEntityList = makeEntityList();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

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
    useEntityList: () => mockEntityList,
  };
});

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: () => ({
    getEntityByRef: mockGetEntityByRef,
    getEntityFacets: mockGetEntityFacets,
    getEntitiesByRefs: mockGetEntitiesByRefs,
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
    columns: { id: string; render?: (entity: any) => React.ReactNode }[];
  }) => (
    <div>
      {title}
      {data.length}
      {data.map((item, index) => (
        <div key={item.metadata.name ?? index}>
          {columns.map(column => (
            <div key={column.id}>{column.render?.(item)}</div>
          ))}
        </div>
      ))}
    </div>
  ),
}));

jest.mock('@ansible/portal-plugin-sdk', () => ({
  EntityLinkButton: ({
    children,
    linkPath,
  }: PropsWithChildren<{ linkPath: string }>) => (
    <a href={linkPath}>{children}</a>
  ),
}));

import { EntityCatalogContent } from './CatalogContent';

function renderCatalog() {
  return render(
    <MemoryRouter>
      <EntityCatalogContent />
    </MemoryRouter>,
  );
}

describe('EntityCatalogContent', () => {
  beforeEach(() => {
    notificationStore.clearAll();
    mockEntityList = makeEntityList();
    mockNavigate.mockReset();
    mockUpdateFilters.mockReset();
    mockSetLimit.mockReset();
    mockSetOffset.mockReset();
    mockGetEntityByRef.mockReset().mockResolvedValue(undefined);
    mockGetEntityFacets.mockReset().mockResolvedValue({
      facets: {
        'spec.owner': [{ value: 'user:default/team' }],
        'metadata.tags': [{ value: 'one' }],
      },
    });
    mockGetEntitiesByRefs.mockReset().mockResolvedValue({
      items: [{ metadata: { title: 'Team Name' } }],
    });
  });

  it('renders saved EE rows and their owner, description, and tags', async () => {
    renderCatalog();

    expect(
      screen.getByText('Execution Environments definition files (1)1'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ee-saved' })).toHaveAttribute(
      'href',
      '/content/ee/definitions/team-a/ee-saved',
    );
    expect(await screen.findByText('Team Name')).toBeInTheDocument();
    expect(
      screen.getByText('A saved execution environment with a long description'),
    ).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(mockGetEntityFacets).toHaveBeenCalledWith({
      filter: { kind: 'Component', 'spec.type': 'execution-environment' },
      facets: ['spec.owner', 'metadata.tags'],
    });
    expect(mockUpdateFilters).toHaveBeenCalled();
  });

  it('renders the generic SDK action slot alongside source browsing', async () => {
    const open = jest.spyOn(window, 'open').mockImplementation();
    renderCatalog();

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    await waitFor(() =>
      expect(mockNativeCatalogItemActions).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: expect.objectContaining({
            metadata: expect.objectContaining({
              namespace: 'team-a',
              name: 'ee-saved',
            }),
          }),
          contentType: 'execution-environment-definition',
        }),
      ),
    );
    expect(
      screen.queryByRole('menuitem', { name: 'Build' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: /View in source/ }));
    expect(open).toHaveBeenCalledWith(
      'https://github.com/org/repo',
      '_blank',
      'noopener,noreferrer',
    );
    open.mockRestore();
  });

  it('shows the download action and reports a missing entity', async () => {
    renderCatalog();
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));

    await waitFor(() =>
      expect(mockGetEntityByRef).toHaveBeenCalledWith(
        'Component:team-a/ee-saved',
      ),
    );
    expect(notificationStore.getNotifications()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Download failed',
          severity: 'error',
        }),
      ]),
    );
  });

  it('shows loading, catalog errors, and the empty state', () => {
    mockEntityList = makeEntityList({ loading: true });
    const { rerender } = renderCatalog();
    expect(screen.getByTestId('progress')).toBeInTheDocument();

    mockEntityList = makeEntityList({
      error: new Error('catalog unavailable'),
    });
    rerender(
      <MemoryRouter>
        <EntityCatalogContent />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('Error: Error: catalog unavailable'),
    ).toBeInTheDocument();

    mockEntityList = makeEntityList({ entities: [], totalItems: 0 });
    rerender(
      <MemoryRouter>
        <EntityCatalogContent />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('No saved EE definitions were found.'),
    ).toBeInTheDocument();
  });
});
