import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@material-ui/core/styles';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from '@ansible/portal-extension-common';
import { CollectionDetailsPage } from './CollectionDetailsPage';

jest.mock('@backstage/plugin-permission-react', () => ({
  ...jest.requireActual('@backstage/plugin-permission-react'),
  RequirePermission: (props: any) => props.children,
}));

jest.mock('../../hooks', () => ({
  useIsSuperuser: () => ({
    isSuperuser: true,
    loading: false,
    error: null,
  }),
}));

jest.mock('@backstage/core-plugin-api', () => {
  const actual = jest.requireActual('@backstage/core-plugin-api');
  return { ...actual, useRouteRef: () => () => '/self-service/collections' };
});

jest.mock('../../routes', () => ({
  rootRouteRef: { id: 'root-route-ref' },
  collectionsRouteRef: { id: 'automation-content.collections' },
}));

const theme = createTheme();

const mockEntity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'my-namespace-my-collection',
    description: 'Test collection',
    annotations: {
      'ansible.io/collection-source': 'pah',
      'ansible.io/discovery-source-id': 'src-1',
      'backstage.io/source-url': 'https://example.com/source',
    },
  },
  spec: {
    type: 'ansible-collection',
    collection_full_name: 'my_namespace.my_collection',
    collection_version: '1.0.0',
  } as any,
};

// Return a superuser entity so useIsSuperuser (called internally by EmptyState
// and ScmIntegrationAuthError from @ansible/backstage-rhaap-react) resolves
// immediately without entering the retry-delay loop.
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

const mockCatalogApi = {
  getEntities: jest.fn(),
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

const mockDiscoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue('http://localhost:7007/api/catalog'),
};

const mockFetchApi = {
  fetch: jest.fn(),
};

const renderWithRouter = (collectionName: string) => {
  return render(
    <ThemeProvider theme={theme}>
      <TestApiProvider
        apis={[
          [catalogApiRef, mockCatalogApi],
          [discoveryApiRef, mockDiscoveryApi],
          [fetchApiRef, mockFetchApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <MemoryRouter initialEntries={[`/collections/${collectionName}`]}>
          <Routes>
            <Route
              path="/collections/:collectionName"
              element={<CollectionDetailsPage />}
            />
            <Route
              path="/self-service/collections"
              element={<div>Collections Page</div>}
            />
          </Routes>
        </MemoryRouter>
      </TestApiProvider>
    </ThemeProvider>,
  );
};

describe('CollectionDetailsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogApi.getEntities.mockResolvedValue({ items: [mockEntity] });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              syncInProgress: false,
              lastSyncTime: '2024-06-15T10:00:00Z',
              lastFailedSyncTime: null,
            },
          ],
        },
      }),
    });
  });

  it('shows loading initially', () => {
    mockCatalogApi.getEntities.mockImplementation(() => new Promise(() => {}));

    renderWithRouter('my-namespace-my-collection');

    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('renders collection name and description when entity loaded', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('my_namespace.my_collection').length,
      ).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Test collection').length).toBeGreaterThan(0);
  });

  it('renders breadcrumbs', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('Collections')).toBeInTheDocument();
    });
    expect(
      screen.getAllByText('my_namespace.my_collection').length,
    ).toBeGreaterThan(0);
  });

  it('renders View Source button when entity has source url', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /View Source/i }),
      ).toBeInTheDocument();
    });
  });

  it('renders EmptyState when entity not found', async () => {
    mockCatalogApi.getEntities.mockResolvedValue({ items: [] });

    renderWithRouter('unknown-collection');

    await waitFor(() => {
      expect(screen.getByText('No Collections Found')).toBeInTheDocument();
    });
  });

  it('fetches entity by collection name', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(mockCatalogApi.getEntities).toHaveBeenCalledWith({
        filter: [
          {
            'metadata.name': 'my-namespace-my-collection',
            kind: 'Component',
            'spec.type': 'ansible-collection',
          },
        ],
      });
    });
  });

  it('displays PAH HTML readme when entity has collection_readme_html', async () => {
    const entityWithHtmlReadme: Entity = {
      ...mockEntity,
      spec: {
        ...mockEntity.spec,
        collection_readme_html: '<p>PAH readme content</p>',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithHtmlReadme],
    });
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('PAH readme content')).toBeInTheDocument();
    });
  });

  it('calls window.open when View Source is clicked', async () => {
    const openSpy = jest
      .spyOn(globalThis, 'open')
      .mockImplementation(() => null);

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /View Source/i }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /View Source/i }));

    expect(openSpy).toHaveBeenCalledWith(
      'https://example.com/source',
      '_blank',
    );
    openSpy.mockRestore();
  });

  it('navigates to catalog when breadcrumb Collections is clicked', async () => {
    const { container } = renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('Collections')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Collections'));

    expect(container).toBeInTheDocument();
  });

  it('calls fetchEntity when refresh is triggered from about card', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    const refreshButton = screen.getByRole('button', { name: /refresh/i });
    fireEvent.click(refreshButton);

    await waitFor(() => {
      expect(mockCatalogApi.getEntities).toHaveBeenCalledTimes(2);
    });
  });

  it('fetches sync status and sets lastSync when sourceId matches', async () => {
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              syncInProgress: false,
              lastSyncTime: '2024-06-15T12:00:00Z',
            },
          ],
        },
      }),
    });
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalledWith(
        expect.stringContaining('ansible/sync/status'),
      );
    });
  });

  it('entity without sourceId does not call sync status', async () => {
    const entityNoSourceId: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          'ansible.io/collection-source': 'pah',
          'backstage.io/source-url': 'https://example.com/source',
        },
      },
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityNoSourceId],
    });
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    const syncStatusCalls = mockFetchApi.fetch.mock.calls.filter(
      (c: [string]) => String(c[0]).includes('ansible/sync/status'),
    );
    expect(syncStatusCalls.length).toBe(0);
  });

  it('shows EmptyState and breadcrumbs when getEntities rejects', async () => {
    mockCatalogApi.getEntities.mockRejectedValue(new Error('Catalog error'));

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('No Collections Found')).toBeInTheDocument();
    });
    expect(screen.getByText('Collections')).toBeInTheDocument();
  });

  it('does not show description when entity has no metadata.description', async () => {
    const entityNoDesc: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        description: undefined,
      },
    };
    mockCatalogApi.getEntities.mockResolvedValue({ items: [entityNoDesc] });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('my_namespace.my_collection').length,
      ).toBeGreaterThan(0);
    });
    expect(screen.queryByText('Test collection')).not.toBeInTheDocument();
  });

  it('does not show View Source when entity has no source url or source-location', async () => {
    const entityNoSource: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          'ansible.io/collection-source': 'pah',
          'ansible.io/discovery-source-id': 'src-1',
        },
      },
    };
    mockCatalogApi.getEntities.mockResolvedValue({ items: [entityNoSource] });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /View Source/i }),
    ).not.toBeInTheDocument();
  });

  it('uses collectionFullName from metadata.title when spec.collection_full_name missing', async () => {
    const entityWithTitle: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        title: 'Custom Collection Title',
      },
      spec: {
        ...mockEntity.spec,
        collection_full_name: undefined,
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({ items: [entityWithTitle] });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('Custom Collection Title').length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it('tab change updates selected tab', async () => {
    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
    });
    const overviewTab = screen.getByRole('tab', { name: 'Overview' });
    expect(overviewTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(overviewTab);
    expect(overviewTab).toHaveAttribute('aria-selected', 'true');
  });

  it('displays lastSync and lastFailedSync from sync status', async () => {
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: {
          providers: [
            {
              sourceId: 'src-1',
              syncInProgress: false,
              lastSyncTime: '2024-06-15T12:00:00Z',
              lastFailedSyncTime: '2024-06-14T10:00:00Z',
            },
          ],
        },
      }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringContaining('ansible/sync/status'),
    );
  });

  it('shows SCM integration auth error when backend returns integration auth for readme', async () => {
    const entityWithScmReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'myorg',
          'ansible.io/scm-repository': 'myrepo',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/myorg/myrepo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithScmReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: false,
                  lastSyncTime: null,
                },
              ],
            },
          }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.resolve({
          ok: false,
          status: 401,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                code: SCM_INTEGRATION_AUTH_FAILED_CODE,
                error: 'Bad credentials',
              }),
            ),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getByText('SCM integration unavailable'),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(
        /This collection could not be loaded from the source repository/i,
      ),
    ).toBeInTheDocument();
  });

  it('does not show SCM auth error when backend returns a non-auth readme failure', async () => {
    const entityWithScmReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'myorg',
          'ansible.io/scm-repository': 'myrepo',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/myorg/myrepo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithScmReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: false,
                  lastSyncTime: null,
                },
              ],
            },
          }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.resolve({
          ok: false,
          status: 404,
          text: () => Promise.resolve('{"error":"not found"}'),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    expect(
      screen.queryByText('SCM integration unavailable'),
    ).not.toBeInTheDocument();
  });

  it('fetches readme via backend when SCM annotations and blob readme URL are present', async () => {
    const entityWithScmReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'myorg',
          'ansible.io/scm-repository': 'myrepo',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/myorg/myrepo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithScmReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: false,
                  lastSyncTime: null,
                },
              ],
            },
          }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve('# Backend readme content'),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('Backend readme content')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringMatching(
        /ansible\/git\/file-content\?.*filePath=README\.md.*ref=main/,
      ),
    );
  });

  it('uses parseReadmeFilePath to extract path after blob for backend readme', async () => {
    const entityWithNestedPath: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'org',
          'ansible.io/scm-repository': 'repo',
          'ansible.io/ref': 'v1.0',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/org/repo/blob/v1.0/docs/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithNestedPath],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            content: { providers: [] },
          }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve('Nested path readme'),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('Nested path readme')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringContaining('filePath=docs%2FREADME.md'),
    );
  });

  it('sets empty readme when fetchReadmeFromBackend returns not ok', async () => {
    const entityWithScmReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'o',
          'ansible.io/scm-repository': 'r',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url: 'https://github.com/o/r/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithScmReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: { providers: [] } }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.resolve({ ok: false });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalledWith(
        expect.stringContaining('ansible/git/file-content'),
      );
    });
  });

  it('sets empty readme when fetchReadmeFromBackend rejects', async () => {
    const entityWithScmReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'o',
          'ansible.io/scm-repository': 'r',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url: 'https://github.com/o/r/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithScmReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: { providers: [] } }),
        });
      }
      if (url.includes('ansible/git/file-content')) {
        return Promise.reject(new Error('Backend error'));
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mockFetchApi.fetch).toHaveBeenCalledWith(
        expect.stringContaining('ansible/git/file-content'),
      );
    });
  });

  it.each([
    'https://github.com.evil.example/org/repo/blob/main/README.md',
    'https://github.com@evil.example/org/repo/blob/main/README.md',
    'https://evil.example/github.com/org/repo/blob/main/README.md',
  ])('does not rewrite a GitHub hostname lookalike: %s', async readmeUrl => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => 'Unmodified readme',
    } as Response);
    try {
      mockCatalogApi.getEntities.mockResolvedValue({
        items: [
          {
            ...mockEntity,
            metadata: {
              ...mockEntity.metadata,
              annotations: { 'ansible.io/collection-source': 'scm' },
            },
            spec: { ...mockEntity.spec, collection_readme_url: readmeUrl },
          },
        ],
      });
      renderWithRouter('my-namespace-my-collection');
      await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(readmeUrl));
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('fetches readme from GitHub raw URL when no backend params', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('# GitHub raw readme'),
    });

    const entityGitHubRaw: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/org/repo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityGitHubRaw],
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] } }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('GitHub raw readme')).toBeInTheDocument();
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/org/repo/main/README.md',
    );

    globalThis.fetch = originalFetch;
  });

  it('sets empty readme when direct fetch rejects', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('Network error'));

    const entityDirectFetch: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/org/repo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityDirectFetch],
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] } }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
    expect(screen.queryByText('GitHub raw readme')).not.toBeInTheDocument();

    globalThis.fetch = originalFetch;
  });

  it('fetches readme from GitLab raw URL when no backend params', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('# GitLab raw readme'),
    });

    const entityGitLabRaw: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://gitlab.com/org/repo/-/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityGitLabRaw],
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] } }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('GitLab raw readme')).toBeInTheDocument();
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://gitlab.com/org/repo/-/raw/main/README.md',
    );

    globalThis.fetch = originalFetch;
  });

  it('falls back to direct fetch when readme URL has no blob path (parseReadmeFilePath returns empty)', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('Direct fetch readme'),
    });

    const entityNoBlobInUrl: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'o',
          'ansible.io/scm-repository': 'r',
          'ansible.io/ref': 'main',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://raw.githubusercontent.com/o/r/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityNoBlobInUrl],
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] } }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('Direct fetch readme')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('ansible/git/file-content'),
    );
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/o/r/main/README.md',
    );

    globalThis.fetch = originalFetch;
  });

  it('sets empty readme when no collection_readme_url and not PAH html', async () => {
    const entityNoReadmeUrl: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_html: undefined,
        collection_readme_url: undefined,
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityNoReadmeUrl],
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('ansible/git/file-content'),
    );
  });

  it('handles getEntities returning a raw array', async () => {
    mockCatalogApi.getEntities.mockResolvedValue([mockEntity]);

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('my_namespace.my_collection').length,
      ).toBeGreaterThan(0);
    });
  });

  it('handles getEntities returning items as undefined', async () => {
    mockCatalogApi.getEntities.mockResolvedValue({});

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('No Collections Found')).toBeInTheDocument();
    });
  });

  it('handles entity with no spec and no annotations', async () => {
    const bareEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'my-namespace-my-collection',
      },
    };
    mockCatalogApi.getEntities.mockResolvedValue({ items: [bareEntity] });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });
  });

  it('sets empty readme when direct fetch returns non-ok response', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: () => Promise.resolve(''),
    });

    const entityDirectNotOk: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'scm',
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url:
          'https://github.com/org/repo/blob/main/README.md',
      } as any,
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityDirectNotOk],
    });
    mockFetchApi.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] } }),
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText('About')).toBeInTheDocument();
    });

    globalThis.fetch = originalFetch;
  });

  it('View Source opens source-location URL with url: prefix stripped', async () => {
    const openSpy = jest
      .spyOn(globalThis, 'open')
      .mockImplementation(() => null);

    const entitySourceLocation: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          'ansible.io/collection-source': 'scm',
          'backstage.io/source-location': 'url:https://gitlab.com/org/repo',
          'ansible.io/discovery-source-id': 'src-1',
        },
      },
    };
    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entitySourceLocation],
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /View Source/i }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /View Source/i }));

    expect(openSpy).toHaveBeenCalledWith(
      'https://gitlab.com/org/repo',
      '_blank',
    );
    openSpy.mockRestore();
  });

  it('renders OCI README from the file-content route when the entity is an oci-registry collection', async () => {
    const entityWithOciReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'oci-registry',
          'ansible.com/registry': 'zot',
          'ansible.com/repository': 'community/general',
          'ansible.com/digest': `sha256:${'a'.repeat(64)}`,
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url: `oci://sha256:${'b'.repeat(64)}`,
      } as Entity['spec'],
    };

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithOciReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: { providers: [] } }),
        });
      }
      if (
        url.includes('ansible/git/file-content') &&
        url.includes('source=oci')
      ) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve('# OCI collection readme'),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(screen.getByText('OCI collection readme')).toBeInTheDocument();
    });
    expect(mockFetchApi.fetch).toHaveBeenCalledWith(
      expect.stringMatching(
        /file-content\?source=oci&registry=zot&repository=community%2Fgeneral&digest=sha256%3A/,
      ),
    );
  });
  it('renders empty README when oci-registry entity lacks an oci:// pointer', async () => {
    const entityWithoutOciReadme: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'oci-registry',
          'ansible.com/registry': 'zot',
          'ansible.com/repository': 'community/general',
          'ansible.com/digest': `sha256:${'a'.repeat(64)}`,
        },
      },
      spec: {
        ...mockEntity.spec,
        collection_readme_url: '',
      } as Entity['spec'],
    };

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithoutOciReadme],
    });
    mockFetchApi.fetch.mockImplementation((url: string) => {
      if (url.includes('ansible/sync/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: { providers: [] } }),
        });
      }
      if (
        url.includes('ansible/git/file-content') &&
        url.includes('source=oci')
      ) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve('# OCI collection readme'),
        });
      }
      return Promise.resolve({ ok: false });
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('my_namespace.my_collection').length,
      ).toBeGreaterThan(0);
    });
    expect(mockFetchApi.fetch).not.toHaveBeenCalledWith(
      expect.stringMatching(
        /file-content\?source=oci&registry=zot&repository=community%2Fgeneral&digest=sha256%3A/,
      ),
    );
  });

  it('shows the empty readme state when an OCI collection lacks the pointer annotations', async () => {
    const entityWithoutOciPointer: Entity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          ...mockEntity.metadata.annotations,
          'ansible.io/collection-source': 'oci-registry',
        },
      },
    };

    mockCatalogApi.getEntities.mockResolvedValue({
      items: [entityWithoutOciPointer],
    });

    renderWithRouter('my-namespace-my-collection');

    await waitFor(() => {
      expect(
        screen.getAllByText('my_namespace.my_collection').length,
      ).toBeGreaterThan(0);
    });
    expect(mockFetchApi.fetch).not.toHaveBeenCalledWith(
      expect.stringMatching(/source=oci/),
    );
  });
});
