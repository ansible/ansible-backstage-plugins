import { act, screen, fireEvent, waitFor } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { ThemeProvider, createTheme } from '@material-ui/core/styles';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  contributionRegistry,
  EXTENSION_POINTS,
} from '@ansible/portal-extension-api';
import { catalogSyncEvents } from '../common/UnifiedCatalogSync';
import { GitRepositoriesPage } from './GitRepositoriesPage';

jest.mock('@backstage/plugin-permission-react', () => ({
  usePermission: () => ({ allowed: true }),
  RequirePermission: (props: any) => props.children,
}));

const mockStartTracking = jest.fn();
const mockUseSyncStatusPolling = jest.fn().mockReturnValue({
  isSyncInProgress: false,
  startTracking: mockStartTracking,
});

jest.mock('../../hooks', () => ({
  useIsSuperuser: () => ({
    isSuperuser: true,
    loading: false,
    error: null,
  }),
  useSyncStatusPolling: () => mockUseSyncStatusPolling(),
}));

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useRouteRef: () => () => '/self-service/repositories',
}));

jest.mock('../../routes', () => ({
  rootRouteRef: { id: 'root-route-ref' },
  gitRepositoriesRouteRef: { id: 'automation-content.git-repositories' },
}));

jest.mock('./RepositoriesTable', () => ({
  RepositoriesTable: () => (
    <div data-testid="repositories-table">RepositoriesTable</div>
  ),
}));

jest.mock('./RepositoriesCIActivityTab', () => ({
  RepositoriesCIActivityTab: () => (
    <div data-testid="ci-activity-tab">CI Activity Tab</div>
  ),
}));

const mockDiscoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue('http://localhost:7007/api/catalog'),
};
// Needed by useIsSuperuser (called internally by PageHeaderSection from
// @ansible/backstage-rhaap-react). identityApiRef is provided automatically
// by renderInTestApp; catalogApiRef must be provided explicitly.
// Return a superuser entity so the hook resolves immediately without retries.
// Without a resolved entity, useIsSuperuser keeps loading=true, which disables
// the Sync Now button in PageHeaderSection and breaks interaction tests.
const mockCatalogApi = {
  getEntityByRef: jest.fn().mockResolvedValue({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: {
      name: 'test-user',
      namespace: 'default',
      annotations: { 'aap.platform/is_superuser': 'true' },
    },
    spec: { profile: {} },
  }),
};
const mockFetchApi = {
  fetch: jest.fn().mockResolvedValue({
    ok: true,
    json: () =>
      Promise.resolve({
        content: {
          syncInProgress: false,
          providers: [
            {
              sourceId: 'source-1',
              syncInProgress: false,
              lastSyncTime: '2024-06-15T10:00:00Z',
              lastFailedSyncTime: null,
            },
          ],
        },
      }),
  }),
};

const theme = createTheme();

// Base API set shared by every test case. Add new APIs here, not in individual tests.
const baseApis = [
  [discoveryApiRef, mockDiscoveryApi],
  [fetchApiRef, mockFetchApi],
  [catalogApiRef, mockCatalogApi],
] as const;

describe('GitRepositoriesPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSyncStatusPolling.mockReturnValue({
      isSyncInProgress: false,
      startTracking: mockStartTracking,
    });
  });

  it('renders page with Git Repositories header', async () => {
    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByText('Git Repositories')).toBeInTheDocument();
  });

  it('renders RepositoriesTable by default', async () => {
    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('repositories-table')).toBeInTheDocument();
  });

  it('refreshes repository sync times when masthead sync settles', async () => {
    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );
    expect(
      screen.queryByRole('button', { name: 'Sync Now' }),
    ).not.toBeInTheDocument();
    mockFetchApi.fetch.mockClear();
    await act(async () => {
      catalogSyncEvents.dispatchEvent(new Event('settled'));
    });
    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/ansible/sync/status'),
    );
  });

  it('renders tab navigation with Catalog and CI Activity tabs', async () => {
    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByText('Catalog')).toBeInTheDocument();
    expect(screen.getByText('CI Activity')).toBeInTheDocument();
  });

  it('handles sync status fetch returning non-ok response', async () => {
    mockFetchApi.fetch.mockResolvedValue({
      ok: false,
      status: 500,
    });

    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('repositories-table')).toBeInTheDocument();
  });

  it('handles sync status fetch throwing error', async () => {
    mockFetchApi.fetch.mockRejectedValue(new Error('Network error'));

    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('repositories-table')).toBeInTheDocument();
  });

  it('refetches sync status when sync completes', async () => {
    mockUseSyncStatusPolling.mockReturnValue({
      isSyncInProgress: true,
      startTracking: mockStartTracking,
    });

    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('repositories-table')).toBeInTheDocument();

    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/ansible/sync/status'),
    );
  });

  it('triggers fetchSyncStatus when isSyncInProgress changes from true to false', async () => {
    mockUseSyncStatusPolling.mockReturnValue({
      isSyncInProgress: true,
      startTracking: mockStartTracking,
    });

    const { unmount } = await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalled();
    });

    const initialCallCount = mockFetchApi.fetch.mock.calls.length;

    unmount();

    mockUseSyncStatusPolling.mockReturnValue({
      isSyncInProgress: false,
      startTracking: mockStartTracking,
    });

    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(mockFetchApi.fetch.mock.calls.length).toBeGreaterThan(
        initialCallCount,
      );
    });
  });

  it('handles sync status response with no content field', async () => {
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });

    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('repositories-table')).toBeInTheDocument();
  });

  it('navigates to CI Activity tab when selected', async () => {
    await renderInTestApp(
      <TestApiProvider apis={baseApis}>
        <ThemeProvider theme={theme}>
          <GitRepositoriesPage />
        </ThemeProvider>
      </TestApiProvider>,
      { routeEntries: ['/self-service/repositories/catalog'] },
    );

    const ciActivityTab = screen.getByText('CI Activity');
    fireEvent.click(ciActivityTab);

    expect(screen.getByTestId('ci-activity-tab')).toBeInTheDocument();
  });

  describe('extension tabs (GIT_REPO_LIST_TABS)', () => {
    beforeEach(() => {
      contributionRegistry.reset();
    });

    afterEach(() => {
      contributionRegistry.reset();
    });

    it('renders no extra tabs when no contributions are registered', async () => {
      await renderInTestApp(
        <TestApiProvider apis={baseApis}>
          <ThemeProvider theme={theme}>
            <GitRepositoriesPage />
          </ThemeProvider>
        </TestApiProvider>,
      );

      expect(screen.getByText('Catalog')).toBeInTheDocument();
      expect(screen.getByText('CI Activity')).toBeInTheDocument();
      expect(screen.queryByText('My Plugin Tab')).not.toBeInTheDocument();
    });

    it('renders extension tab label when a contribution is registered', async () => {
      contributionRegistry.registerTab(EXTENSION_POINTS.GIT_REPO_LIST_TABS, {
        id: 'test.git-list.my-plugin',
        label: 'My Plugin Tab',
        component: () => (
          <div data-testid="ext-tab-content">Plugin content</div>
        ),
      });

      await renderInTestApp(
        <TestApiProvider apis={baseApis}>
          <ThemeProvider theme={theme}>
            <GitRepositoriesPage />
          </ThemeProvider>
        </TestApiProvider>,
      );

      expect(screen.getByText('My Plugin Tab')).toBeInTheDocument();
    });

    it('renders extension tab content when extension tab is clicked', async () => {
      contributionRegistry.registerTab(EXTENSION_POINTS.GIT_REPO_LIST_TABS, {
        id: 'test.git-list.my-plugin',
        label: 'My Plugin Tab',
        component: () => (
          <div data-testid="ext-tab-content">Plugin content</div>
        ),
      });

      await renderInTestApp(
        <TestApiProvider apis={baseApis}>
          <ThemeProvider theme={theme}>
            <GitRepositoriesPage />
          </ThemeProvider>
        </TestApiProvider>,
      );

      // Initially built-in Catalog content is visible.
      expect(screen.getByTestId('repositories-table')).toBeInTheDocument();

      // Click the extension tab.
      fireEvent.click(screen.getByText('My Plugin Tab'));

      expect(screen.getByTestId('ext-tab-content')).toBeInTheDocument();
      expect(
        screen.queryByTestId('repositories-table'),
      ).not.toBeInTheDocument();
    });

    it('returns to built-in tab content when a built-in tab is clicked after an extension tab', async () => {
      contributionRegistry.registerTab(EXTENSION_POINTS.GIT_REPO_LIST_TABS, {
        id: 'test.git-list.my-plugin',
        label: 'My Plugin Tab',
        component: () => (
          <div data-testid="ext-tab-content">Plugin content</div>
        ),
      });

      await renderInTestApp(
        <TestApiProvider apis={baseApis}>
          <ThemeProvider theme={theme}>
            <GitRepositoriesPage />
          </ThemeProvider>
        </TestApiProvider>,
      );

      // Switch to extension tab.
      fireEvent.click(screen.getByText('My Plugin Tab'));
      expect(screen.getByTestId('ext-tab-content')).toBeInTheDocument();

      // Switch back to a built-in tab.
      fireEvent.click(screen.getByText('Catalog'));
      expect(screen.getByTestId('repositories-table')).toBeInTheDocument();
      expect(screen.queryByTestId('ext-tab-content')).not.toBeInTheDocument();
    });
  });
});
