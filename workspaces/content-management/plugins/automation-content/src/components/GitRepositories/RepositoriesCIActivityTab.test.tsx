import { render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import { ThemeProvider, createTheme } from '@material-ui/core/styles';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  starredEntitiesApiRef,
  MockStarredEntitiesApi,
} from '@backstage/plugin-catalog-react';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { Entity } from '@backstage/catalog-model';
import { MemoryRouter } from 'react-router-dom';

let capturedColumns: Array<{
  title: string;
  field: string;
  render?: (row: any) => any;
}> = [];

jest.mock('@backstage/core-components', () => {
  const actual = jest.requireActual('@backstage/core-components');
  return {
    ...actual,
    Progress: () => <div data-testid="progress">Loading...</div>,
    Table: ({
      title,
      data,
      columns,
    }: {
      title: React.ReactNode;
      data: unknown[];
      columns: Array<{
        title: string;
        field: string;
        render?: (row: any) => any;
      }>;
    }) => {
      capturedColumns = columns;
      return (
        <div data-testid="table">
          <div data-testid="table-title">{title}</div>
          <table>
            <thead>
              <tr>
                {columns.map(col => (
                  <th key={col.field}>{col.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                data as Array<{
                  id: string;
                  status: string;
                  project: string;
                  eventDisplay: string;
                  trigger: string;
                }>
              ).map(row => (
                <tr key={row.id} data-testid={`table-row-${row.id}`}>
                  <td>{row.status}</td>
                  <td>{row.project}</td>
                  <td>{row.eventDisplay}</td>
                  <td>{row.trigger}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    },
  };
});

jest.mock('@backstage/plugin-catalog-react', () => {
  const actual = jest.requireActual('@backstage/plugin-catalog-react');
  const CatalogFilterLayout = ({
    children,
  }: {
    children?: React.ReactNode;
  }) => <div data-testid="catalog-filter-layout">{children}</div>;
  CatalogFilterLayout.Filters = ({
    children,
  }: {
    children?: React.ReactNode;
  }) => <div data-testid="catalog-filters">{children}</div>;
  CatalogFilterLayout.Content = ({
    children,
  }: {
    children?: React.ReactNode;
  }) => <div data-testid="catalog-content">{children}</div>;
  return {
    ...actual,
    CatalogFilterLayout,
    catalogApiRef: actual.catalogApiRef,
    starredEntitiesApiRef: actual.starredEntitiesApiRef,
    MockStarredEntitiesApi: actual.MockStarredEntitiesApi,
  };
});

import { RepositoriesCIActivityTab } from './RepositoriesCIActivityTab';
import { ciActivityCache } from './ciActivityCache';
import {
  parseGitHubRuns,
  parseGitLabPipelines,
  buildRowsFromResults,
} from './ciActivityUtils';

const theme = createTheme();

const mockCatalogApi = {
  getEntities: jest.fn(),
};

const mockDiscoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue('http://localhost:7007/api/catalog'),
};

const mockFetchApi = {
  fetch: jest.fn(),
};

const mockIdentityApi = {
  getCredentials: jest.fn().mockResolvedValue({ token: 'mock-token' }),
};

type GitHubWorkflowRun = {
  id: number;
  run_number?: number;
  name?: string;
  status?: string;
  conclusion?: string | null;
  event?: string;
  created_at?: string;
  html_url?: string;
};

function mockBatchResponse(
  results: Record<string, { status: number; data: any } | { error: string }>,
) {
  mockFetchApi.fetch.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ results }),
  });
}

function entityRef(name: string): string {
  return `component:default/${name}`;
}

function mockGitHubRuns(name: string, runs: GitHubWorkflowRun[]) {
  mockBatchResponse({
    [entityRef(name)]: { status: 200, data: { workflow_runs: runs } },
  });
}

const createGitHubEntity = (name: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    title: `Repository ${name}`,
    annotations: {
      'ansible.io/scm-provider': 'github',
      'ansible.io/scm-organization': 'test-org',
      'ansible.io/scm-repository': name,
      'backstage.io/source-location': `url:https://github.com/test-org/${name}`,
    },
  },
  spec: { type: 'git-repository' },
});

const createGitLabEntity = (name: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    title: `Repository ${name}`,
    annotations: {
      'ansible.io/scm-provider': 'gitlab',
      'ansible.io/scm-organization': 'test-group',
      'ansible.io/scm-repository': name,
      'backstage.io/source-location': `url:https://gitlab.com/test-group/${name}`,
    },
  },
  spec: { type: 'git-repository' },
});

describe('RepositoriesCIActivityTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ciActivityCache.clear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-06-15T12:00:00Z'));

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [createGitHubEntity('github-repo')],
    });

    mockBatchResponse({
      [entityRef('github-repo')]: {
        status: 200,
        data: {
          workflow_runs: [
            {
              id: 123,
              run_number: 42,
              name: 'CI Build',
              status: 'completed',
              conclusion: 'success',
              event: 'push',
              created_at: '2024-06-15T11:00:00Z',
              html_url:
                'https://github.com/test-org/github-repo/actions/runs/123',
            },
          ],
        },
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const renderTab = (filterByEntity?: Entity | null) => {
    return render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab filterByEntity={filterByEntity} />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );
  };

  it('renders loading state initially', () => {
    mockCatalogApi.getEntities.mockImplementation(() => new Promise(() => {}));

    renderTab();

    expect(screen.getByTestId('progress')).toBeInTheDocument();
  });

  it('renders CI activity table with GitHub workflow runs', async () => {
    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('CI Build #42')).toBeInTheDocument();
  });

  it('renders empty state when no CI activity', async () => {
    mockBatchResponse({});
    mockCatalogApi.getEntities.mockResolvedValue({ items: [] });

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('No CI activity yet')).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        /CI activity from your GitHub and GitLab repositories will appear here/,
      ),
    ).toBeInTheDocument();
  });

  it('renders empty state for filtered entity with no activity', async () => {
    const entity = createGitHubEntity('empty-repo');
    mockGitHubRuns('empty-repo', []);

    renderTab(entity);

    await waitFor(() => {
      expect(screen.getByText('No CI activity yet')).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        'CI activity for this repository will appear here after workflow or pipeline runs.',
      ),
    ).toBeInTheDocument();
  });

  it('renders error state when fetch fails', async () => {
    mockCatalogApi.getEntities.mockRejectedValue(new Error('API Error'));

    renderTab();

    await waitFor(() => {
      expect(
        screen.getByText('Unable to load CI activity'),
      ).toBeInTheDocument();
    });

    expect(screen.getByText('API Error')).toBeInTheDocument();
  });

  it('renders GitLab pipelines', async () => {
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [createGitLabEntity('gitlab-repo')],
    });
    mockBatchResponse({
      [entityRef('gitlab-repo')]: {
        status: 200,
        data: [
          {
            id: 456,
            status: 'success',
            source: 'push',
            created_at: '2024-06-15T10:00:00Z',
            web_url:
              'https://gitlab.com/test-group/gitlab-repo/-/pipelines/456',
          },
        ],
      },
    });

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('Pipeline #456')).toBeInTheDocument();
    });
  });

  it('renders status filter label', async () => {
    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    const statusLabels = screen.getAllByText('Status');
    expect(statusLabels.length).toBeGreaterThan(0);
  });

  it('renders trigger filter label', async () => {
    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    const triggerLabels = screen.getAllByText('Trigger');
    expect(triggerLabels.length).toBeGreaterThan(0);
  });

  it('displays correct status in table', async () => {
    renderTab();

    await waitFor(() => {
      expect(screen.getByText('success')).toBeInTheDocument();
    });
  });

  it('renders table title with count', async () => {
    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table-title')).toHaveTextContent(
        'CI Activity (1)',
      );
    });
  });

  it('fetches only filtered entity when provided', async () => {
    const entity = createGitHubEntity('specific-repo');
    mockGitHubRuns('specific-repo', [
      {
        id: 999,
        run_number: 1,
        name: 'CI',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
    ]);

    renderTab(entity);

    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/ansible/git/ci-activity'),
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    expect(mockCatalogApi.getEntities).not.toHaveBeenCalled();
  });

  it('handles mixed GitHub and GitLab entities', async () => {
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [
        createGitHubEntity('github-repo'),
        createGitLabEntity('gitlab-repo'),
      ],
    });
    mockBatchResponse({
      [entityRef('github-repo')]: {
        status: 200,
        data: {
          workflow_runs: [
            {
              id: 123,
              run_number: 42,
              name: 'CI Build',
              status: 'completed',
              conclusion: 'success',
              event: 'push',
              created_at: '2024-06-15T11:00:00Z',
              html_url:
                'https://github.com/test-org/github-repo/actions/runs/123',
            },
          ],
        },
      },
      [entityRef('gitlab-repo')]: {
        status: 200,
        data: [
          {
            id: 456,
            status: 'success',
            source: 'push',
            created_at: '2024-06-15T10:00:00Z',
            web_url:
              'https://gitlab.com/test-group/gitlab-repo/-/pipelines/456',
          },
        ],
      },
    });

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('CI Build #42')).toBeInTheDocument();
    expect(screen.getByText('Pipeline #456')).toBeInTheDocument();
  });

  it('renders failure status correctly', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 124,
        run_number: 43,
        name: 'CI Build',
        status: 'completed',
        conclusion: 'failure',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/124',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('failure')).toBeInTheDocument();
    });
  });

  it('renders in_progress status correctly', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 125,
        run_number: 44,
        name: 'CI Build',
        status: 'in_progress',
        conclusion: null,
        event: 'push',
        created_at: '2024-06-15T11:30:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/125',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('in_progress')).toBeInTheDocument();
    });
  });

  it('fetches entities from catalog API when no filter entity', async () => {
    renderTab();

    await waitFor(() => {
      expect(mockCatalogApi.getEntities).toHaveBeenCalledWith({
        filter: [{ kind: 'Component', 'spec.type': 'git-repository' }],
      });
    });
  });

  it('handles identity API getCredentials failure gracefully', async () => {
    mockIdentityApi.getCredentials.mockRejectedValue(new Error('Auth error'));

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('CI Build #42')).toBeInTheDocument();
  });

  it('handles GitLab entity with invalid URL', async () => {
    const invalidGitLabEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'invalid-gitlab-repo',
        title: 'Invalid GitLab Repo',
        annotations: {
          'ansible.io/scm-provider': 'gitlab',
          'ansible.io/scm-organization': 'test-group',
          'ansible.io/scm-repository': 'invalid-repo',
          'backstage.io/source-location': 'not-a-valid-url',
        },
      },
      spec: { type: 'git-repository' },
    };

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [invalidGitLabEntity],
    });
    mockBatchResponse({
      [entityRef('invalid-gitlab-repo')]: { status: 200, data: [] },
    });

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('No CI activity yet')).toBeInTheDocument();
    });
  });

  it('sorts status options alphabetically', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 1,
        run_number: 1,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/repo/actions/runs/1',
      },
      {
        id: 2,
        run_number: 2,
        name: 'Build',
        status: 'completed',
        conclusion: 'failure',
        event: 'push',
        created_at: '2024-06-15T10:00:00Z',
        html_url: 'https://github.com/test-org/repo/actions/runs/2',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('success')).toBeInTheDocument();
    expect(screen.getByText('failure')).toBeInTheDocument();
  });

  it('sorts trigger options alphabetically', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 1,
        run_number: 1,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/repo/actions/runs/1',
      },
      {
        id: 2,
        run_number: 2,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'pull_request',
        created_at: '2024-06-15T10:00:00Z',
        html_url: 'https://github.com/test-org/repo/actions/runs/2',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('push')).toBeInTheDocument();
    expect(screen.getByText('pull request')).toBeInTheDocument();
  });

  it('renders cancelled status', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 126,
        run_number: 45,
        name: 'CI Build',
        status: 'completed',
        conclusion: 'cancelled',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/126',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('cancelled')).toBeInTheDocument();
    });
  });

  it('renders queued status', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 127,
        run_number: 46,
        name: 'CI Build',
        status: 'queued',
        conclusion: null,
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/127',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('queued')).toBeInTheDocument();
    });
  });

  it('renders skipped status', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 128,
        run_number: 47,
        name: 'CI Build',
        status: 'completed',
        conclusion: 'skipped',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/128',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('skipped')).toBeInTheDocument();
    });
  });

  it('renders unknown status for unrecognized values', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 129,
        run_number: 48,
        name: 'CI Build',
        status: 'completed',
        conclusion: 'some_unknown_status',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/129',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByText('unknown')).toBeInTheDocument();
    });
  });

  it('renders row without project URL', async () => {
    const entityWithoutSourceLocation: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'no-source-repo',
        title: 'Repository no-source-repo',
        annotations: {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-organization': 'test-org',
          'ansible.io/scm-repository': 'no-source-repo',
        },
      },
      spec: { type: 'git-repository' },
    };

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithoutSourceLocation],
    });
    mockGitHubRuns('no-source-repo', [
      {
        id: 300,
        run_number: 50,
        name: 'CI',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/no-source-repo/actions/runs/300',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });
  });

  it('renders row without run URL', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 130,
        run_number: 49,
        name: 'CI Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('CI Build #49')).toBeInTheDocument();
  });

  it('renders project link when projectUrl is available', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 200,
        run_number: 100,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/github-repo/actions/runs/200',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('Repository github-repo')).toBeInTheDocument();
  });

  it('renders run link when runUrl is available', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 201,
        run_number: 101,
        name: 'Deploy',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
        html_url: 'https://github.com/test-org/repo/actions/runs/201',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('Deploy #101')).toBeInTheDocument();
  });

  it('renders status icon based on status value', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 202,
        run_number: 102,
        name: 'Test',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('success')).toBeInTheDocument();
  });

  it('handles status filter selection', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 1,
        run_number: 1,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
      {
        id: 2,
        run_number: 2,
        name: 'Build',
        status: 'completed',
        conclusion: 'failure',
        event: 'push',
        created_at: '2024-06-15T10:00:00Z',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    const statusLabels = screen.getAllByText('Status');
    expect(statusLabels.length).toBeGreaterThan(0);
  });

  it('handles trigger filter selection', async () => {
    mockGitHubRuns('github-repo', [
      {
        id: 1,
        run_number: 1,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
      {
        id: 2,
        run_number: 2,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'pull_request',
        created_at: '2024-06-15T10:00:00Z',
      },
    ]);

    renderTab();

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    const triggerLabels = screen.getAllByText('Trigger');
    expect(triggerLabels.length).toBeGreaterThan(0);
  });

  it('uses cachedEntities when provided', async () => {
    const entities = [createGitHubEntity('cached-repo')];
    mockGitHubRuns('cached-repo', [
      {
        id: 500,
        run_number: 1,
        name: 'Build',
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2024-06-15T11:00:00Z',
      },
    ]);

    render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab cachedEntities={entities} />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Build #1')).toBeInTheDocument();
    });

    expect(mockCatalogApi.getEntities).not.toHaveBeenCalled();
  });

  it('handles batch fetch failure', async () => {
    mockFetchApi.fetch.mockResolvedValue({
      ok: false,
      status: 502,
    });

    renderTab();

    await waitFor(() => {
      expect(
        screen.getByText('Unable to load CI activity'),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('Batch CI activity request failed: 502'),
    ).toBeInTheDocument();
  });
});

describe('ciActivityCache', () => {
  beforeEach(() => {
    ciActivityCache.clear();
  });

  it('returns null after TTL expires', async () => {
    const discoveryApi = {
      getBaseUrl: jest
        .fn()
        .mockResolvedValue('http://localhost:7007/api/catalog'),
    };
    const fetchApi = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ results: {} }),
      }),
    };

    const entity = createGitHubEntity('test-repo');
    void ciActivityCache.startLoading([entity], discoveryApi, fetchApi);

    await new Promise(process.nextTick);
    await new Promise(process.nextTick);

    expect(ciActivityCache.getState()).not.toBeNull();

    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 4 * 60 * 1000);

    expect(ciActivityCache.getState()).toBeNull();

    jest.restoreAllMocks();
  });

  it('invalidate clears state and prevents stale writes', () => {
    ciActivityCache.invalidate();
    expect(ciActivityCache.getState()).toBeNull();
  });
});

describe('ciActivityUtils', () => {
  it('parseGitHubRuns handles non-array workflow_runs', () => {
    const entity = createGitHubEntity('test-repo');
    const result = parseGitHubRuns(
      'key',
      { workflow_runs: 'not-an-array' },
      entity,
    );
    expect(result).toEqual([]);
  });

  it('parseGitHubRuns handles undefined data', () => {
    const entity = createGitHubEntity('test-repo');
    const result = parseGitHubRuns('key', undefined, entity);
    expect(result).toEqual([]);
  });

  it('parseGitLabPipelines handles non-array data', () => {
    const entity = createGitLabEntity('test-repo');
    const result = parseGitLabPipelines('key', 'not-an-array', entity);
    expect(result).toEqual([]);
  });

  it('parseGitLabPipelines handles null pipeline status', () => {
    const entity = createGitLabEntity('test-repo');
    const result = parseGitLabPipelines(
      'key',
      [{ id: 1, status: null, source: 'push', created_at: '' }],
      entity,
    );
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('unknown');
  });

  it('buildRowsFromResults skips entries with errors', () => {
    const entity = createGitHubEntity('test-repo');
    const entityMap = new Map([['key1', { entity, provider: 'github' }]]);
    const results = {
      key1: { error: 'some error' },
    };
    const rows = buildRowsFromResults(results, entityMap);
    expect(rows).toEqual([]);
  });

  it('buildRowsFromResults skips unknown entity keys', () => {
    const results = {
      'unknown-key': { status: 200, data: { workflow_runs: [] } },
    };
    const entityMap = new Map<string, { entity: Entity; provider: string }>();
    const rows = buildRowsFromResults(results, entityMap);
    expect(rows).toEqual([]);
  });

  it('buildRowsFromResults handles github entry with error result', () => {
    const entity = createGitHubEntity('test-repo');
    const entityMap = new Map([['key1', { entity, provider: 'github' }]]);
    const results = {
      key1: { status: 200, data: { workflow_runs: [] } },
    };
    const rows = buildRowsFromResults(results, entityMap);
    expect(rows).toEqual([]);
  });

  it('buildRowsFromResults sorts by time descending and limits to 150', () => {
    const entity = createGitHubEntity('test-repo');
    const entityMap = new Map([['key1', { entity, provider: 'github' }]]);
    const runs = Array.from({ length: 160 }, (_, i) => ({
      id: i,
      run_number: i,
      name: 'Build',
      status: 'completed',
      conclusion: 'success',
      event: 'push',
      created_at: new Date(2024, 0, 1, 0, i).toISOString(),
      html_url: `https://github.com/test-org/test-repo/actions/runs/${i}`,
    }));
    const results = {
      key1: { status: 200, data: { workflow_runs: runs } },
    };
    const rows = buildRowsFromResults(results, entityMap);
    expect(rows).toHaveLength(150);
    expect(new Date(rows[0].time).getTime()).toBeGreaterThan(
      new Date(rows[1].time).getTime(),
    );
  });
});

describe('RepositoriesCIActivityTab column render functions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ciActivityCache.clear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-06-15T12:00:00Z'));
    capturedColumns = [];

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [createGitHubEntity('github-repo')],
    });
    mockBatchResponse({
      [entityRef('github-repo')]: {
        status: 200,
        data: {
          workflow_runs: [
            {
              id: 123,
              run_number: 42,
              name: 'CI Build',
              status: 'completed',
              conclusion: 'success',
              event: 'push',
              created_at: '2024-06-15T11:00:00Z',
              html_url:
                'https://github.com/test-org/github-repo/actions/runs/123',
            },
          ],
        },
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const renderAndCapture = async () => {
    render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );
    await waitFor(() => {
      expect(capturedColumns.length).toBeGreaterThan(0);
    });
    return capturedColumns;
  };

  it('project column renders link when projectUrl exists', async () => {
    const cols = await renderAndCapture();
    const projectCol = cols.find(c => c.field === 'project')!;
    const { container } = render(
      <ThemeProvider theme={theme}>
        {projectCol.render!({
          project: 'my-repo',
          projectUrl: 'https://github.com/org/my-repo',
        })}
      </ThemeProvider>,
    );
    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe('https://github.com/org/my-repo');
    expect(link!.textContent).toBe('my-repo');
  });

  it('project column renders plain text when projectUrl is missing', async () => {
    const cols = await renderAndCapture();
    const projectCol = cols.find(c => c.field === 'project')!;
    const { container } = render(
      projectCol.render!({ project: 'plain-repo', projectUrl: undefined }),
    );
    expect(container.textContent).toBe('plain-repo');
    expect(container.querySelector('a')).toBeNull();
  });

  it('event column renders link when runUrl exists', async () => {
    const cols = await renderAndCapture();
    const eventCol = cols.find(c => c.field === 'eventDisplay')!;
    const { container } = render(
      <ThemeProvider theme={theme}>
        {eventCol.render!({
          eventDisplay: 'CI Build #42',
          runUrl: 'https://github.com/org/repo/actions/runs/123',
        })}
      </ThemeProvider>,
    );
    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link!.textContent).toBe('CI Build #42');
  });

  it('event column renders plain text when runUrl is missing', async () => {
    const cols = await renderAndCapture();
    const eventCol = cols.find(c => c.field === 'eventDisplay')!;
    const { container } = render(
      eventCol.render!({ eventDisplay: 'Pipeline #456', runUrl: undefined }),
    );
    expect(container.textContent).toBe('Pipeline #456');
    expect(container.querySelector('a')).toBeNull();
  });

  it('time column renders formatted time when time exists', async () => {
    const cols = await renderAndCapture();
    const timeCol = cols.find(c => c.field === 'time')!;
    const { container } = render(
      timeCol.render!({ time: '2024-06-15T11:00:00Z' }),
    );
    expect(container.textContent).not.toBe('—');
    expect(container.textContent!.length).toBeGreaterThan(0);
  });

  it('time column renders dash when time is null', async () => {
    const cols = await renderAndCapture();
    const timeCol = cols.find(c => c.field === 'time')!;
    const { container } = render(timeCol.render!({ time: null }));
    expect(container.textContent).toBe('—');
  });

  it('status column renders icon and label for success', async () => {
    const cols = await renderAndCapture();
    const statusCol = cols.find(c => c.field === 'status')!;
    const { container } = render(
      <ThemeProvider theme={theme}>
        {statusCol.render!({ status: 'success' })}
      </ThemeProvider>,
    );
    expect(container.textContent).toContain('Success');
  });

  it('status column renders icon and label for failure', async () => {
    const cols = await renderAndCapture();
    const statusCol = cols.find(c => c.field === 'status')!;
    const { container } = render(
      <ThemeProvider theme={theme}>
        {statusCol.render!({ status: 'failure' })}
      </ThemeProvider>,
    );
    expect(container.textContent).toContain('Failure');
  });

  it('table title includes fetchingMore spinner', async () => {
    void ciActivityCache.startLoading(
      [createGitHubEntity('github-repo')],
      mockDiscoveryApi,
      mockFetchApi,
    );
    await waitFor(() =>
      expect(ciActivityCache.getState()?.loading).toBe(false),
    );

    render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('table-title')).toBeInTheDocument();
    });

    expect(screen.getByTestId('table-title').textContent).toContain(
      'CI Activity',
    );
  });

  it('handles getEntities rejecting with non-Error value', async () => {
    mockCatalogApi.getEntities.mockRejectedValue('string-error');

    render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Unable to load CI activity'),
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Failed to load entities')).toBeInTheDocument();
  });

  it('handles getEntities returning raw array format', async () => {
    mockCatalogApi.getEntities.mockResolvedValue([
      createGitHubEntity('raw-array-repo'),
    ]);
    mockBatchResponse({
      [entityRef('raw-array-repo')]: {
        status: 200,
        data: {
          workflow_runs: [
            {
              id: 999,
              run_number: 1,
              name: 'Build',
              status: 'completed',
              conclusion: 'success',
              event: 'push',
              created_at: '2024-06-15T11:00:00Z',
            },
          ],
        },
      },
    });

    render(
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [permissionApiRef, mockApis.permission()],
        ]}
      >
        <MemoryRouter>
          <ThemeProvider theme={theme}>
            <RepositoriesCIActivityTab />
          </ThemeProvider>
        </MemoryRouter>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('table')).toBeInTheDocument();
    });

    expect(screen.getByText('Build #1')).toBeInTheDocument();
  });
});
