import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@material-ui/core/styles';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import {
  catalogApiRef,
  EntityListProvider,
  MockStarredEntitiesApi,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { permissionApiRef } from '@backstage/plugin-permission-react';

jest.mock('@backstage/plugin-catalog-react', () => {
  const actual = jest.requireActual('@backstage/plugin-catalog-react');
  const React = require('react');

  const MockEntityListContext = React.createContext({
    filters: {},
    updateFilters: () => {},
  });

  // eslint-disable-next-line @typescript-eslint/no-shadow
  const EntityListProvider = ({ children }: { children?: React.ReactNode }) => {
    const [filters, setFilters] = React.useState({});
    const updateFilters = React.useCallback(
      (
        updater:
          | Record<string, unknown>
          | ((prev: Record<string, unknown>) => Record<string, unknown>),
      ) => {
        setFilters((prev: Record<string, unknown>) =>
          typeof updater === 'function'
            ? updater(prev)
            : { ...prev, ...updater },
        );
      },
      [],
    );
    return React.createElement(
      MockEntityListContext.Provider,
      { value: { filters, updateFilters } },
      children,
    );
  };

  const useEntityList = () => React.useContext(MockEntityListContext);

  const EntitySearchBar = () => {
    const { filters, updateFilters } = useEntityList();
    const value =
      typeof filters.text?.value === 'string' ? filters.text.value : '';
    return React.createElement(
      'div',
      null,
      React.createElement('input', {
        placeholder: 'Search',
        'aria-label': 'Search',
        value,
        onChange: (event: { target: { value: string } }) => {
          updateFilters((prev: Record<string, unknown>) => ({
            ...prev,
            text: { value: event.target.value },
          }));
        },
      }),
      value
        ? React.createElement(
            'button',
            {
              'aria-label': 'Clear search',
              onClick: () => {
                updateFilters((prev: Record<string, unknown>) => ({
                  ...prev,
                  text: { value: '' },
                }));
              },
            },
            'Clear',
          )
        : null,
    );
  };

  const EntityTagPicker = () => {
    const { updateFilters } = useEntityList();
    return React.createElement(
      'div',
      { 'data-testid': 'entity-tag-picker' },
      React.createElement(
        'button',
        {
          type: 'button',
          'data-testid': 'apply-tag-network',
          onClick: () => {
            updateFilters((prev: Record<string, unknown>) => ({
              ...prev,
              tags: { values: ['network'] },
            }));
          },
        },
        'network',
      ),
      React.createElement(
        'button',
        {
          type: 'button',
          'data-testid': 'clear-tag-filter',
          onClick: () => {
            updateFilters((prev: Record<string, unknown>) => ({
              ...prev,
              tags: { values: [] },
            }));
          },
        },
        'Clear tags',
      ),
    );
  };

  const EntityOwnerPicker = () =>
    React.createElement(
      'div',
      { 'data-testid': 'entity-owner-picker' },
      'Owner',
    );

  const UserListPicker = ({
    availableFilters,
  }: {
    availableFilters?: string[];
  }) => {
    const { updateFilters } = useEntityList();
    return React.createElement(
      'div',
      { 'data-testid': 'user-list-picker' },
      (availableFilters ?? ['all']).map((f: string) =>
        React.createElement(
          'button',
          {
            key: f,
            'data-testid': `${f}-filter`,
            onClick: () => {
              updateFilters((prev: Record<string, unknown>) => ({
                ...prev,
                user: { value: f },
              }));
            },
          },
          f,
        ),
      ),
    );
  };

  const CatalogFilterLayout = ({ children }: { children?: React.ReactNode }) =>
    React.createElement(
      'div',
      { 'data-testid': 'catalog-filter-layout' },
      children,
    );
  CatalogFilterLayout.Filters = ({
    children,
  }: {
    children?: React.ReactNode;
  }) =>
    React.createElement('div', { 'data-testid': 'catalog-filters' }, children);
  CatalogFilterLayout.Content = ({
    children,
  }: {
    children?: React.ReactNode;
  }) =>
    React.createElement('div', { 'data-testid': 'catalog-content' }, children);

  return {
    ...actual,
    CatalogFilterLayout,
    EntityListProvider,
    EntityOwnerPicker,
    EntitySearchBar,
    EntityTagPicker,
    useEntityList,
    UserListPicker,
    catalogApiRef: actual.catalogApiRef,
    starredEntitiesApiRef: actual.starredEntitiesApiRef,
    MockStarredEntitiesApi: actual.MockStarredEntitiesApi,
  };
});

jest.mock('../../hooks', () => ({
  useIsSuperuser: () => ({
    isSuperuser: true,
    loading: false,
    error: null,
  }),
}));

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useRouteRef: () => () => '/self-service/collections',
}));

jest.mock('../../routes', () => ({
  rootRouteRef: { id: 'root-route-ref' },
}));

import { Entity } from '@backstage/catalog-model';
import { MemoryRouter } from 'react-router-dom';
import { CollectionsListPage, CollectionsContent } from './CollectionsListPage';

const theme = createTheme();

const mockEntity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'test-collection',
    uid: 'uid-1',
    annotations: {
      'ansible.io/discovery-source-id': 'src-1',
      'ansible.io/collection-source': 'pah',
      'ansible.io/collection-source-repository': 'repo1',
      'ansible.io/is-latest-version': 'true',
    },
  },
  spec: {
    type: 'ansible-collection',
    collection_full_name: 'ns.collection',
    collection_namespace: 'ns',
    collection_name: 'collection',
    collection_version: '1.0.0',
  } as any,
};

const mockCatalogApi = {
  getEntities: jest.fn(),
  queryEntities: jest.fn(),
  getEntityFacets: jest.fn().mockResolvedValue({ facets: {} }),
};

const mockDiscoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue('http://localhost:7007/api/catalog'),
};
// Needed by useIsSuperuser (called internally by EmptyState and PageHeaderSection
// from @ansible/backstage-rhaap-react). This test uses plain render() (not
// renderInTestApp), so identityApiRef is not provided automatically.
const mockIdentityApi = {
  getBackstageIdentity: jest.fn().mockResolvedValue({
    type: 'user',
    userEntityRef: 'user:default/test-user',
    ownershipEntityRefs: [],
  }),
  getProfileInfo: jest.fn().mockResolvedValue({ displayName: 'Test User' }),
  getCredentials: jest.fn().mockResolvedValue({ token: 'test-token' }),
  signOut: jest.fn().mockResolvedValue(undefined),
};

const mockFetchApi = {
  fetch: jest.fn(),
};

const renderListPage = (
  props?: {
    onSyncClick?: () => void;
    onSourcesStatusChange?: (v: boolean | null) => void;
  },
  starredApi?: InstanceType<typeof MockStarredEntitiesApi>,
) => {
  return render(
    <ThemeProvider theme={theme}>
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [starredEntitiesApiRef, starredApi ?? new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <MemoryRouter>
          <EntityListProvider>
            <CollectionsListPage {...props} />
          </EntityListProvider>
        </MemoryRouter>
      </TestApiProvider>
    </ThemeProvider>,
  );
};

describe('CollectionsListPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogApi.getEntityFacets.mockImplementation(
      async (req: { facets: string[] }) => {
        if (
          req.facets.includes(
            'metadata.annotations.ansible.io/collection-source-repository',
          )
        ) {
          return {
            facets: {
              'metadata.annotations.ansible.io/collection-source-repository': [
                { value: 'repo1', count: 1 },
              ],
            },
          };
        }
        return { facets: {} };
      },
    );
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [mockEntity],
      totalItems: 1,
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              lastSyncTime: null,
              lastFailedSyncTime: null,
            },
          ],
        },
      }),
    });
  });

  it('shows progress while loading with UI shell visible', async () => {
    mockCatalogApi.queryEntities.mockImplementation(
      () => new Promise(() => {}),
    );
    mockCatalogApi.getEntityFacets.mockImplementation(
      () => new Promise(() => {}),
    );

    renderListPage();

    await waitFor(() => {
      expect(mockCatalogApi.queryEntities).toHaveBeenCalled();
    });

    // UI shell should be visible during loading
    expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
    expect(screen.getByTestId('entity-owner-picker')).toBeInTheDocument();
    expect(screen.getByTestId('entity-tag-picker')).toBeInTheDocument();
    // Empty state should not be shown during loading
    expect(
      screen.queryByText('No content sources configured'),
    ).not.toBeInTheDocument();
    // Collection count should not show number while loading
    expect(screen.getByText('Ansible Collections')).toBeInTheDocument();
  });

  it('renders EmptyState when no entities and sources not configured', async () => {
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [],
      totalItems: 0,
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: false,
    });

    renderListPage();

    await waitFor(() => {
      expect(
        screen.getByText('No content sources configured'),
      ).toBeInTheDocument();
    });
  });

  it('renders collection cards when entities loaded', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    expect(screen.getByText('v1.0.0')).toBeInTheDocument();
  });

  it('renders search input', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
  });

  it('filters by search query', async () => {
    const entities = [
      mockEntity,
      {
        ...mockEntity,
        metadata: { ...mockEntity.metadata, name: 'other', uid: 'uid-2' },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'other.other',
          collection_namespace: 'other',
          collection_name: 'other',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: entities,
      totalItems: entities.length,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Search');
    fireEvent.change(searchInput, { target: { value: 'other' } });

    expect(
      await screen.findByText('other.other', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('keeps search and filters visible when search matches no collections', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    // After initial load, make queryEntities return empty for non-matching search
    mockCatalogApi.queryEntities.mockImplementation(async (req: any) => {
      if (req.fullTextFilter?.term) {
        return { items: [], totalItems: 0 };
      }
      return { items: [mockEntity], totalItems: 1 };
    });

    const searchInput = screen.getByPlaceholderText('Search');
    fireEvent.change(searchInput, {
      target: { value: 'does-not-exist-xyz' },
    });

    await waitFor(() => {
      expect(
        screen.getByText('No collections match your search or filters.'),
      ).toBeInTheDocument();
    });

    expect(screen.queryByText('No Collections Found')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Ansible Collections \(0 of 1\)/),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search')).not.toBeDisabled();
    expect(screen.getByTestId('catalog-filters')).toBeInTheDocument();
  });

  it('filters by search query matching entity tag', async () => {
    const entityWithTag = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        name: 'tagged-collection',
        uid: 'uid-tagged',
        tags: ['ansible', 'automation'],
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: 'ns.tagged',
        collection_namespace: 'ns',
        collection_name: 'tagged',
        collection_version: '1.0.0',
      } as any,
    };
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [entityWithTag],
      totalItems: 1,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Search');
    fireEvent.change(searchInput, { target: { value: 'autom' } });

    await waitFor(() => {
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
    });
    expect(screen.getByText('v1.0.0')).toBeInTheDocument();
  });

  it('renders collection card when entity has no uid', async () => {
    const entityNoUid = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        uid: undefined,
      },
    };
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [entityNoUid],
      totalItems: 1,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
  });

  it('resets source filter to All when value is cleared', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    const sourceInput = screen.getByPlaceholderText('Search sources...');
    fireEvent.focus(sourceInput);
    fireEvent.keyDown(sourceInput, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(screen.getByText('repo1')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('repo1'));

    let clearButton: Element | null | undefined;
    await waitFor(() => {
      clearButton = sourceInput
        .closest('.MuiAutocomplete-root')
        ?.querySelector('.MuiAutocomplete-clearIndicator');
      expect(clearButton).toBeTruthy();
    });
    fireEvent.click(clearButton!);

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
  });

  it('calls onSourcesStatusChange when sync status is fetched', async () => {
    const onSourcesStatusChange = jest.fn();

    renderListPage({ onSourcesStatusChange });

    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(onSourcesStatusChange).toHaveBeenCalled();
    });
  });

  it('shows error message when queryEntities rejects', async () => {
    mockCatalogApi.queryEntities.mockRejectedValue(new Error('Catalog error'));

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText(/Error: Catalog error/)).toBeInTheDocument();
    });
  });

  it('handles queryEntities returning items array', async () => {
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [mockEntity],
      totalItems: 1,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
  });

  it('calls onSourcesStatusChange with false when sync status fetch is not ok', async () => {
    mockFetchApi.fetch.mockResolvedValue({ ok: false });
    const onSourcesStatusChange = jest.fn();

    renderListPage({ onSourcesStatusChange });

    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(onSourcesStatusChange).toHaveBeenCalledWith(false);
    });
  });

  it('calls onSourcesStatusChange with false when sync status fetch rejects', async () => {
    mockFetchApi.fetch
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValue({
        ok: true,
        json: async () => ({ content: { providers: [] } }),
      });
    const onSourcesStatusChange = jest.fn();

    renderListPage({ onSourcesStatusChange });

    await waitFor(() => {
      expect(onSourcesStatusChange).toHaveBeenCalledWith(false);
    });
  });

  it('shows pagination when more than PAGE_SIZE entities', async () => {
    const entities = Array.from({ length: 14 }, (_, i) => ({
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        name: `col-${i}`,
        uid: `uid-${i}`,
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: `ns.col${i}`,
        collection_namespace: 'ns',
        collection_name: `col${i}`,
        collection_version: '1.0.0',
      } as any,
    }));
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: entities,
      totalItems: entities.length,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Next page')).not.toBeDisabled();
    expect(screen.getByLabelText('Previous page')).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Next page'));

    await waitFor(() => {
      expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Previous page')).not.toBeDisabled();
    expect(screen.getByLabelText('Next page')).toBeDisabled();
  });

  it('clear search button clears search query', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
    const searchInput = screen.getByPlaceholderText('Search');
    fireEvent.change(searchInput, { target: { value: 'test' } });
    expect(searchInput).toHaveValue('test');

    const clearButton = screen.getByLabelText('Clear search');
    fireEvent.click(clearButton);

    expect(searchInput).toHaveValue('');
  });

  it('filters by tag when tag is selected from dropdown', async () => {
    const entityWithTag = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        name: 'tagged-col',
        uid: 'uid-tagged',
        tags: ['network', 'security'],
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: 'ns.tagged',
      } as any,
    };
    const entityNoTag = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        name: 'plain-col',
        uid: 'uid-plain',
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: 'ns.plain',
      } as any,
    };
    mockCatalogApi.queryEntities.mockImplementation(async (req: any) => {
      if (req?.filter?.['metadata.tags'] === 'network') {
        return { items: [entityWithTag], totalItems: 1, pageInfo: {} };
      }
      return {
        items: [entityWithTag, entityNoTag],
        totalItems: 2,
        pageInfo: {},
      };
    });
    mockCatalogApi.getEntityFacets.mockImplementation(
      async (req: { facets: string[] }) => {
        if (req.facets.includes('metadata.tags')) {
          return {
            facets: {
              'metadata.tags': [
                { value: 'network', count: 1 },
                { value: 'security', count: 1 },
              ],
            },
          };
        }
        return { facets: {} };
      },
    );

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
      expect(screen.getByText('ns.plain')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('apply-tag-network'));

    await waitFor(() => {
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
      expect(screen.queryByText('ns.plain')).not.toBeInTheDocument();
    });
  });

  it('resets tag filter to All when tag value is cleared', async () => {
    const entityWithTag = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        name: 'tagged-col',
        uid: 'uid-tagged',
        tags: ['network'],
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: 'ns.tagged',
      } as any,
    };
    mockCatalogApi.queryEntities.mockImplementation(async (req: any) => {
      if (req?.filter?.['metadata.tags'] === 'network') {
        return { items: [entityWithTag], totalItems: 1, pageInfo: {} };
      }
      return {
        items: [mockEntity, entityWithTag],
        totalItems: 2,
        pageInfo: {},
      };
    });
    mockCatalogApi.getEntityFacets.mockImplementation(
      async (req: { facets: string[] }) => {
        if (req.facets.includes('metadata.tags')) {
          return {
            facets: {
              'metadata.tags': [{ value: 'network', count: 1 }],
            },
          };
        }
        return { facets: {} };
      },
    );

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('apply-tag-network'));

    await waitFor(() => {
      expect(screen.queryByText('ns.collection')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('clear-tag-filter'));

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
      expect(screen.getByText('ns.tagged')).toBeInTheDocument();
    });
  });

  it('Show latest version only checkbox toggles filter', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
    const checkbox = screen.getByLabelText('Show latest version only');
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });

  it('source filter can be changed', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });
    const sourceInput = screen.getByPlaceholderText('Search sources...');
    fireEvent.focus(sourceInput);
    fireEvent.keyDown(sourceInput, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(screen.getByText('repo1')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('repo1'));
    expect(sourceInput.closest('input')).toHaveValue('repo1');
  });

  it('when starred filter is active only starred entities are shown', async () => {
    const starredApi = new MockStarredEntitiesApi();
    starredApi.toggleStarred('component:default/test-collection');

    const entities = [
      mockEntity,
      {
        ...mockEntity,
        metadata: { ...mockEntity.metadata, name: 'other', uid: 'uid-2' },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'other.other',
          collection_namespace: 'other',
          collection_name: 'other',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: entities,
      totalItems: entities.length,
    });

    renderListPage(undefined, starredApi);

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('starred-filter'));

    await waitFor(() => {
      expect(screen.queryByText('other.other')).not.toBeInTheDocument();
    });
    expect(screen.getByText('ns.collection')).toBeInTheDocument();
  });

  it('when all filter is active all entities are shown', async () => {
    const entities = [
      mockEntity,
      {
        ...mockEntity,
        metadata: { ...mockEntity.metadata, name: 'other', uid: 'uid-2' },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'other.other',
          collection_namespace: 'other',
          collection_name: 'other',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: entities,
      totalItems: entities.length,
    });

    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
      expect(screen.getByText('other.other')).toBeInTheDocument();
    });
  });
});

describe('CatalogFilterLayout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogApi.getEntityFacets.mockResolvedValue({ facets: {} });
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [mockEntity],
      totalItems: 1,
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              lastSyncTime: null,
              lastFailedSyncTime: null,
            },
          ],
        },
      }),
    });
  });

  it('is rendered when CollectionsListPage renders with entities', async () => {
    renderListPage();

    await waitFor(() => {
      expect(screen.getByText('ns.collection')).toBeInTheDocument();
    });

    expect(screen.getByTestId('catalog-filter-layout')).toBeInTheDocument();
  });
});

describe('CollectionsContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogApi.getEntityFacets.mockResolvedValue({ facets: {} });
  });

  it('renders when provided with router and APIs', async () => {
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: [],
      totalItems: 0,
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: false,
    });

    const { container } = render(
      <ThemeProvider theme={theme}>
        <TestApiProvider
          apis={[
            [catalogApiRef, mockCatalogApi],
            [discoveryApiRef, mockDiscoveryApi],
            [fetchApiRef, mockFetchApi],
            [starredEntitiesApiRef, new MockStarredEntitiesApi()],
            [permissionApiRef, mockApis.permission()],
            [identityApiRef, mockIdentityApi],
          ]}
        >
          <MemoryRouter>
            <CollectionsContent />
          </MemoryRouter>
        </TestApiProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('No content sources configured'),
      ).toBeInTheDocument();
    });
    expect(container).toBeInTheDocument();
  });
});

describe('CollectionsListPage with filterByRepositoryEntity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogApi.getEntityFacets.mockResolvedValue({ facets: {} });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              lastSyncTime: null,
              lastFailedSyncTime: null,
            },
          ],
        },
      }),
    });
  });

  const renderWithRepoFilter = (repoEntity: Entity) => {
    return render(
      <ThemeProvider theme={theme}>
        <TestApiProvider
          apis={[
            [catalogApiRef, mockCatalogApi],
            [discoveryApiRef, mockDiscoveryApi],
            [fetchApiRef, mockFetchApi],
            [starredEntitiesApiRef, new MockStarredEntitiesApi()],
            [permissionApiRef, mockApis.permission()],
            [identityApiRef, mockIdentityApi],
          ]}
        >
          <MemoryRouter>
            <EntityListProvider>
              <CollectionsListPage filterByRepositoryEntity={repoEntity} />
            </EntityListProvider>
          </MemoryRouter>
        </TestApiProvider>
      </ThemeProvider>,
    );
  };

  it('filters collections by repository_collections spec (lines 145-146)', async () => {
    const collections = [
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-a',
          uid: 'uid-a',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-a',
        } as any,
      },
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-b',
          uid: 'uid-b',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-b',
        } as any,
      },
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-c',
          uid: 'uid-c',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-c',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: collections,
      totalItems: collections.length,
    });

    const repoEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'my-repo' },
      spec: {
        repository_collections: ['collection-a', 'collection-c'],
      },
    };

    renderWithRepoFilter(repoEntity);

    await waitFor(() => {
      expect(screen.getByText('ns.collection-a')).toBeInTheDocument();
      expect(screen.getByText('ns.collection-c')).toBeInTheDocument();
    });
    expect(screen.queryByText('ns.collection-b')).not.toBeInTheDocument();
  });

  it('filters collections by SCM annotations (lines 145-146)', async () => {
    const collections = [
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-a',
          uid: 'uid-a',
          annotations: {
            'ansible.io/scm-provider': 'github',
            'ansible.io/scm-host': 'github.com',
            'ansible.io/scm-organization': 'my-org',
            'ansible.io/scm-repository': 'my-repo',
            'ansible.io/discovery-source-id': 'src-1',
          },
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-a',
        } as any,
      },
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-b',
          uid: 'uid-b',
          annotations: {
            'ansible.io/scm-provider': 'github',
            'ansible.io/scm-host': 'github.com',
            'ansible.io/scm-organization': 'other-org',
            'ansible.io/scm-repository': 'other-repo',
            'ansible.io/discovery-source-id': 'src-2',
          },
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-b',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: collections,
      totalItems: collections.length,
    });

    const repoEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'my-repo',
        annotations: {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'my-org',
          'ansible.io/scm-repository': 'my-repo',
        },
      },
      spec: {},
    };

    renderWithRepoFilter(repoEntity);

    await waitFor(() => {
      expect(screen.getByText('ns.collection-a')).toBeInTheDocument();
    });
    expect(screen.queryByText('ns.collection-b')).not.toBeInTheDocument();
  });

  it('sorts collections when filterByRepositoryEntity is set (lines 216-219)', async () => {
    const collections = [
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'z-collection',
          uid: 'uid-z',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.z-collection',
        } as any,
      },
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'a-collection',
          uid: 'uid-a',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.a-collection',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: collections,
      totalItems: collections.length,
    });

    const repoEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'my-repo' },
      spec: {
        repository_collections: ['z-collection', 'a-collection'],
      },
    };

    renderWithRepoFilter(repoEntity);

    await waitFor(() => {
      const cards = screen.getAllByText(/ns\./);
      expect(cards[0]).toHaveTextContent('ns.a-collection');
      expect(cards[1]).toHaveTextContent('ns.z-collection');
    });
  });

  it('shows empty state when no collections match repository filter', async () => {
    const collections = [
      {
        ...mockEntity,
        metadata: {
          ...mockEntity.metadata,
          name: 'collection-x',
          uid: 'uid-x',
        },
        spec: {
          ...mockEntity.spec,
          collection_full_name: 'ns.collection-x',
        } as any,
      },
    ];
    mockCatalogApi.queryEntities.mockResolvedValue({
      items: collections,
      totalItems: collections.length,
    });

    const repoEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'my-repo' },
      spec: {
        repository_collections: ['non-existent'],
      },
    };

    renderWithRepoFilter(repoEntity);

    await waitFor(() => {
      expect(
        screen.getByText('No collections discovered from this repository'),
      ).toBeInTheDocument();
    });
  });
});
