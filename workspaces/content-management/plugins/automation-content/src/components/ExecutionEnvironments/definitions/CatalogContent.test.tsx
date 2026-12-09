import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { notificationStore } from '../../notifications/notificationStore';

const mockNativeCatalogItemActions = jest.fn(
  (_props: unknown): React.ReactNode => null,
);
jest.mock('@ansible/portal-extension-host/alpha', () => ({
  ...jest.requireActual('@ansible/portal-extension-host/alpha'),
  usePageAccess: () => ({
    allowed: new Set(['page:scaffolder']),
    loading: false,
  }),
  NativeCatalogItemActions: (props: unknown) =>
    mockNativeCatalogItemActions(props),
}));
let mockRealProvider = false;
let mockDefinitionsPath = '/content/ee/definitions';
jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRef: () => () => mockDefinitionsPath,
  useApi: () => ({ getTree: () => ({ tree: { nodes: new Map() } }) }),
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
  queryParameters: {},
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
    EntityListProvider: (props: PropsWithChildren) =>
      mockRealProvider ? (
        <actual.EntityListProvider {...props} />
      ) : (
        <div>{props.children}</div>
      ),
    FavoriteEntity: () => null,
    UserListPicker: () => null,
    useStarredEntities: () => ({ starredEntities: new Set<string>() }),
    useEntityList: () =>
      mockRealProvider ? actual.useEntityList() : mockEntityList,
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

import { EntityCatalogContent } from './CatalogContent';
import { EEDefinitionsBoundary } from './EEDefinitionsBoundary';

function renderCatalog() {
  return render(
    <MemoryRouter>
      <EEDefinitionsBoundary>
        <EntityCatalogContent />
      </EEDefinitionsBoundary>
    </MemoryRouter>,
  );
}

describe('EntityCatalogContent', () => {
  beforeEach(() => {
    mockRealProvider = false;
    mockNativeCatalogItemActions.mockImplementation(() => null);
    notificationStore.clearAll();
    mockDefinitionsPath = '/content/ee/definitions';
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
    fireEvent.click(screen.getByRole('button', { name: 'ee-saved' }));
    expect(mockNavigate).toHaveBeenCalledWith(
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
    expect(await screen.findByText('Download failed')).toBeVisible();
    expect(notificationStore.getNotifications()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Download failed',
          severity: 'error',
        }),
      ]),
    );
  });

  it('links rows to the host-configured Definitions subpage', () => {
    mockDefinitionsPath = '/custom/execution/saved';
    renderCatalog();
    fireEvent.click(screen.getByRole('button', { name: 'ee-saved' }));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/custom/execution/saved/team-a/ee-saved',
    );
  });

  it('focuses and navigates the row menu with the keyboard', async () => {
    const user = userEvent.setup();
    mockNativeCatalogItemActions.mockImplementation(() => (
      <fieldset>
        <button role="menuitem">Contributed action</button>
      </fieldset>
    ));
    renderCatalog();
    screen.getByRole('button', { name: 'Actions' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        screen.getByRole('menuitem', { name: 'Contributed action' }),
      ).toHaveFocus(),
    );
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Download' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('menuitem', { name: /View in source/ }),
    ).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Download' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus(),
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
      screen.getByRole('heading', {
        name: 'No Execution Environment definition files, yet',
      }),
    ).toBeInTheDocument();
  });

  it('keeps the catalog controls for a bookmarked filter with zero matches', () => {
    mockEntityList = makeEntityList({
      entities: [],
      totalItems: 0,
      filters: { tags: { values: ['missing'] } },
    });
    renderCatalog();
    expect(
      screen.queryByRole('heading', {
        name: 'No Execution Environment definition files, yet',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Execution Environments definition files \(0\)/),
    ).toBeInTheDocument();
  });

  it('applies bookmarked owner and tag filters to catalog requests and controls', async () => {
    mockRealProvider = true;
    const queryEntities = jest
      .fn()
      .mockResolvedValue({ items: [], totalItems: 0, pageInfo: {} });
    render(
      <MemoryRouter
        initialEntries={[
          '/content/ee/definitions?filters[owners]=user:default/missing&filters[tags]=missing&filters[tags]=another',
        ]}
      >
        <TestApiProvider
          apis={[
            [
              catalogApiRef,
              { queryEntities, getEntityFacets: mockGetEntityFacets },
            ],
          ]}
        >
          <EntityCatalogContent />
        </TestApiProvider>
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: expect.objectContaining({
            kind: 'Component',
            'spec.type': ['execution-environment'],
            'relations.ownedBy': ['user:default/missing'],
            'metadata.tags': ['missing', 'another'],
          }),
        }),
      ),
    );
    expect(
      await screen.findByRole('button', { name: 'Owner' }),
    ).toHaveTextContent('user:default/missing');
    expect(screen.getByRole('button', { name: 'Tags' })).toHaveTextContent(
      'missing, another',
    );
    queryEntities.mockClear();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Owner' }));
    fireEvent.click(await screen.findByRole('option', { name: 'All' }));
    await waitFor(() =>
      expect(queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: expect.objectContaining({
            'metadata.tags': ['missing', 'another'],
          }),
        }),
      ),
    );
    expect(
      queryEntities.mock.calls.every(
        ([request]) => !request.filter?.['relations.ownedBy'],
      ),
    ).toBe(true);

    expect(
      screen.queryByRole('heading', {
        name: 'No Execution Environment definition files, yet',
      }),
    ).not.toBeInTheDocument();
  });
});
