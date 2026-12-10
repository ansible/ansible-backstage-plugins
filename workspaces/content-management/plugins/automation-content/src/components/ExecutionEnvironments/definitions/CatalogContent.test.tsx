import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { PropsWithChildren } from 'react';
import { Link, MemoryRouter } from 'react-router-dom';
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
const mockCatalogApi = {
  getEntityByRef: mockGetEntityByRef,
  getEntityFacets: mockGetEntityFacets,
  getEntitiesByRefs: mockGetEntitiesByRefs,
};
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
  useApi: () => mockCatalogApi,
}));

jest.mock('@backstage/core-components', () => ({
  ...jest.requireActual('@backstage/core-components'),
  Table: ({
    title,
    data,
    columns,
    onPageChange,
  }: {
    title: string;
    data: any[];
    columns: { id: string; render?: (entity: any) => React.ReactNode }[];
    onPageChange?: (page: number) => void;
  }) => (
    <div>
      {title}
      {data.length}
      <button onClick={() => onPageChange?.(1)}>Next page</button>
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

  it.each([
    { owners: 'group:', expectedOwner: undefined },
    {
      owners: 'group:&filters[owners]=User:Default/Team',
      expectedOwner: 'user:default/team',
    },
  ])(
    'ignores invalid Owner references in bookmarks: $owners',
    async ({ owners, expectedOwner }) => {
      mockRealProvider = true;
      const queryEntities = jest.fn().mockResolvedValue({
        items: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'valid-owner-ee' },
            spec: { type: 'execution-environment' },
            relations: [{ type: 'ownedBy', targetRef: 'user:default/team' }],
          },
        ],
        totalItems: 1,
        pageInfo: {},
      });
      render(
        <MemoryRouter
          initialEntries={[`/content/ee/definitions?filters[owners]=${owners}`]}
        >
          <Link to="/content/ee/definitions?filters[owners]=group:default/">
            Invalid Owner bookmark
          </Link>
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
      await screen.findByRole('button', { name: 'valid-owner-ee' });
      expect(screen.getByRole('button', { name: 'Owner' })).toHaveTextContent(
        expectedOwner ?? 'All',
      );
      await waitFor(() => {
        const request = queryEntities.mock.calls.at(-1)?.[0];
        expect(request).toBeDefined();
        expect(request.filter['relations.ownedBy']).toEqual(
          expectedOwner ? [expectedOwner] : undefined,
        );
      });
      fireEvent.click(
        screen.getByRole('link', { name: 'Invalid Owner bookmark' }),
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Owner' })).toHaveTextContent(
          'All',
        ),
      );
      await waitFor(() =>
        expect(queryEntities.mock.calls.at(-1)?.[0].filter).not.toHaveProperty(
          'relations.ownedBy',
        ),
      );
      expect(
        screen.getByRole('button', { name: 'valid-owner-ee' }),
      ).toBeInTheDocument();
    },
  );

  it.each(['team', 'Group:Default/Team'])(
    'uses one canonical Owner option and toggles the selection for facet %s',
    async owner => {
      mockRealProvider = true;
      mockGetEntityFacets.mockResolvedValue({
        facets: {
          'spec.owner': [
            { value: owner },
            { value: 'group:default/team' },
            { value: 'group:' },
          ],
        },
      });
      const queryEntities = jest.fn().mockResolvedValue({
        items: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'owned-ee' },
            spec: { type: 'execution-environment' },
            relations: [{ type: 'ownedBy', targetRef: 'group:default/team' }],
          },
        ],
        totalItems: 1,
        pageInfo: {},
      });
      render(
        <MemoryRouter>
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
      await screen.findByRole('button', { name: 'owned-ee' });
      fireEvent.mouseDown(screen.getByRole('button', { name: 'Owner' }));
      const option = await screen.findByRole('option', {
        name: 'group:default/team',
      });
      expect(screen.getAllByRole('option')).toHaveLength(2);
      fireEvent.click(option);
      fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
      await waitFor(() =>
        expect(
          queryEntities.mock.calls.at(-1)?.[0].filter['relations.ownedBy'],
        ).toEqual(['group:default/team']),
      );
      fireEvent.mouseDown(screen.getByRole('button', { name: 'Owner' }));
      expect(
        screen.getAllByRole('option', { name: 'group:default/team' }),
      ).toHaveLength(1);
      const selected = screen.getByRole('option', {
        name: 'group:default/team',
      });
      expect(selected).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(selected);
      fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Owner' })).toHaveTextContent(
          'All',
        ),
      );
      await waitFor(() =>
        expect(queryEntities.mock.calls.at(-1)?.[0].filter).not.toHaveProperty(
          'relations.ownedBy',
        ),
      );
      expect(
        screen.getByRole('button', { name: 'owned-ee' }),
      ).toBeInTheDocument();
    },
  );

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
  it.each([
    ['one', 'two'],
    [' ONE ', 'Two'],
  ])(
    'shows normalized OR tag matches across backend pages (%s, %s)',
    async (firstTag, secondTag) => {
      mockRealProvider = true;
      const queryEntities = jest.fn(async (request: any) => ({
        items:
          request.limit === 0
            ? []
            : [
                {
                  apiVersion: 'backstage.io/v1alpha1',
                  kind: 'Component',
                  metadata: {
                    name: request.offset ? 'second-ee' : 'first-ee',
                    tags: request.offset ? ['two'] : ['one'],
                  },
                  spec: { type: 'execution-environment' },
                },
              ],
        totalItems: 2,
        pageInfo: {},
      }));
      render(
        <MemoryRouter
          initialEntries={[
            `/content/ee/definitions?filters[tags]=${encodeURIComponent(
              firstTag,
            )}&filters[tags]=${encodeURIComponent(secondTag)}&limit=1`,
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
      expect(
        await screen.findByRole('button', { name: 'first-ee' }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Execution Environments definition files \(2\)/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
      expect(
        await screen.findByRole('button', { name: 'second-ee' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'first-ee' }),
      ).not.toBeInTheDocument();
      expect(queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          offset: 1,
          limit: 1,
          filter: expect.objectContaining({
            'metadata.tags': [firstTag, secondTag],
          }),
        }),
      );
      expect(queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          limit: 0,
          filter: expect.objectContaining({
            'metadata.tags': [firstTag, secondTag],
          }),
        }),
      );
    },
  );

  it('normalizes malformed bookmarks initially and after URL changes, and clears selections', async () => {
    mockRealProvider = true;
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        {
          kind: 'Component',
          metadata: { name: 'visible-ee' },
          spec: { type: 'execution-environment' },
        },
      ],
      totalItems: 1,
      pageInfo: {},
    });
    render(
      <MemoryRouter
        initialEntries={[
          '/content/ee/definitions?filters[owners][nested]=unsafe&filters[tags][nested]=unsafe',
        ]}
      >
        <Link to="/content/ee/definitions?filters[owners]=user:default/team&filters[tags]=one">
          Valid bookmark
        </Link>
        <Link to="/content/ee/definitions?filters[owners][nested]=unsafe&filters[tags][nested]=unsafe">
          Malformed bookmark
        </Link>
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
    await screen.findByRole('button', { name: 'visible-ee' });
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Owner' }));
    expect(
      await screen.findByRole('option', { name: 'All' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'All' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('link', { name: 'Valid bookmark' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Owner' })).toHaveTextContent(
        'user:default/team',
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tags' })).toHaveTextContent(
        'one',
      ),
    );
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Tags' }));
    fireEvent.click(await screen.findByRole('option', { name: 'All' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tags' })).toHaveTextContent(
        'All',
      ),
    );
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Tags' }));
    fireEvent.click(await screen.findByRole('option', { name: 'one' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tags' })).toHaveTextContent(
        'one',
      ),
    );
    fireEvent.click(screen.getByRole('link', { name: 'Malformed bookmark' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Owner' })).toHaveTextContent(
        'All',
      ),
    );
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Tags' }));
    expect(
      await screen.findByRole('option', { name: 'All' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('unsafe')).not.toBeInTheDocument();
  });
  it('applies an owner selected through the dropdown', async () => {
    renderCatalog();
    await screen.findByText('Team Name');
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Owner' }));
    fireEvent.click(
      await screen.findByRole('option', { name: 'user:default/team' }),
    );
    await waitFor(() =>
      expect(mockUpdateFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          owners: expect.objectContaining({ values: ['user:default/team'] }),
        }),
      ),
    );
  });
  it.each([
    {
      label: 'Tags',
      parameter: 'tags',
      initial: 'one',
      selected: 'two',
      backendKey: 'metadata.tags',
    },
    {
      label: 'Owner',
      parameter: 'owners',
      initial: 'user:default/one',
      selected: 'user:default/two',
      backendKey: 'relations.ownedBy',
    },
  ])(
    'restores $label when navigating back to the same bookmark after a dropdown edit',
    async ({ label, parameter, initial, selected, backendKey }) => {
      mockRealProvider = true;
      mockGetEntityFacets.mockResolvedValue({
        facets: {
          'spec.owner': [
            { value: 'user:default/one' },
            { value: 'user:default/two' },
          ],
          'metadata.tags': [{ value: 'one' }, { value: 'two' }],
        },
      });
      const queryEntities = jest.fn().mockResolvedValue({
        items: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'bookmarked-ee', tags: ['one', 'two'] },
            spec: { type: 'execution-environment' },
            relations: [
              { type: 'ownedBy', targetRef: 'user:default/one' },
              { type: 'ownedBy', targetRef: 'user:default/two' },
            ],
          },
        ],
        totalItems: 1,
        pageInfo: {},
      });
      const bookmark = `/content/ee/definitions?filters[${parameter}]=${initial}`;
      render(
        <MemoryRouter initialEntries={[bookmark]}>
          <Link to={bookmark}>Original bookmark</Link>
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
      await screen.findByRole('button', { name: 'bookmarked-ee' });
      fireEvent.mouseDown(screen.getByRole('button', { name: label }));
      fireEvent.click(await screen.findByRole('option', { name: 'All' }));
      fireEvent.click(await screen.findByRole('option', { name: selected }));
      fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
      await waitFor(() =>
        expect(queryEntities).toHaveBeenCalledWith(
          expect.objectContaining({
            filter: expect.objectContaining({ [backendKey]: [selected] }),
          }),
        ),
      );
      expect(screen.getByRole('button', { name: label })).toHaveTextContent(
        selected,
      );
      queryEntities.mockClear();
      fireEvent.click(screen.getByRole('link', { name: 'Original bookmark' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: label })).toHaveTextContent(
          initial,
        ),
      );
      await waitFor(() =>
        expect(queryEntities).toHaveBeenCalledWith(
          expect.objectContaining({
            filter: expect.objectContaining({ [backendKey]: [initial] }),
          }),
        ),
      );
    },
  );
});
