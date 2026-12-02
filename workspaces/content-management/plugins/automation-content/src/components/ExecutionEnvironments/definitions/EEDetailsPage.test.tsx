const mockNavigate = jest.fn();
jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRef: () => () => '/custom/execution/saved',
}));
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import {
  catalogApiRef,
  MockStarredEntitiesApi,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';

const mockFetchGitFileContentFromBackend = jest.fn();

jest.mock('../../common', () => ({
  fetchGitFileContentFromBackend: (...args: unknown[]) =>
    mockFetchGitFileContentFromBackend(...args),
  ScmIntegrationAuthError: () => <div>SCM integration unavailable</div>,
}));

const mockUseNativeEntityPage = jest.fn();
const mockNativeEntityActionMenu = jest.fn((_props: unknown) => null);
const mockGetEntities = jest.fn();
const mockUseParams = jest.fn(
  (): {
    namespace?: string;
    templateName: string;
  } => ({
    templateName: 'ee-saved',
  }),
);

jest.mock('@ansible/portal-extension-host/alpha', () => ({
  ...jest.requireActual('@ansible/portal-extension-host/alpha'),
  useNativeEntityPage: (...args: unknown[]) => mockUseNativeEntityPage(...args),
  NativeEntityActionItems: (props: unknown) =>
    mockNativeEntityActionMenu(props),
}));

jest.mock('@ansible/portal-extension-host', () => ({
  ...jest.requireActual('@ansible/portal-extension-host'),
  ExtensionTabContent: ({ contribution }: { contribution: { id: string } }) => (
    <div data-testid="extension-tab">{contribution.id}</div>
  ),
  ExtensionCardContent: ({
    contribution,
  }: {
    contribution: { id: string };
  }) => <div data-testid="extension-card">{contribution.id}</div>,
}));

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  FavoriteEntity: () => null,
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => mockUseParams(),
  useNavigate: () => mockNavigate,
}));

import { EEDetailsPage } from './EEDetailsPage';

const buildableEntity = {
  kind: 'Component',
  metadata: {
    name: 'ee-saved',
    description: 'A saved execution environment',
    annotations: {
      'ansible.io/scm-provider': 'github',
      'backstage.io/source-location': 'url:https://github.com/org/repo',
    },
    tags: [],
  },
  spec: { type: 'execution-environment', owner: 'user:default/team' },
};

function renderPage(apis?: Partial<{ catalogApi: object }>) {
  const catalogApi = {
    getEntities: mockGetEntities,
    getEntityByRef: jest.fn().mockResolvedValue({
      metadata: { name: 'team', title: 'Team' },
    }),
    ...apis?.catalogApi,
  };

  return render(
    <MemoryRouter>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalogApi as never],
          [starredEntitiesApiRef, new MockStarredEntitiesApi()],
          [
            discoveryApiRef,
            { getBaseUrl: async () => '/api/catalog' } as never,
          ],
          [fetchApiRef, { fetch: jest.fn() } as never],
        ]}
      >
        <ThemeProvider theme={createMuiTheme()}>
          <EEDetailsPage />
        </ThemeProvider>
      </TestApiProvider>
    </MemoryRouter>,
  );
}

describe('EEDetailsPage', () => {
  beforeEach(() => {
    mockFetchGitFileContentFromBackend
      .mockReset()
      .mockResolvedValue({ ok: false, reason: 'other' });
    mockUseParams.mockReturnValue({ templateName: 'ee-saved' });
    mockUseNativeEntityPage.mockReturnValue({
      tabs: [],
      cards: [],
      actions: [],
    });
    mockNativeEntityActionMenu.mockClear();
    mockGetEntities.mockReset().mockResolvedValue({ items: [buildableEntity] });
  });

  it('loads and renders a saved definition from the catalog', async () => {
    renderPage();

    expect(
      await screen.findByText('A saved execution environment'),
    ).toBeInTheDocument();
    expect(screen.getByText('Team')).toBeInTheDocument();
    expect(screen.queryByText('Build')).not.toBeInTheDocument();
  });

  it('loads a namespaced definition by exact entity ref', async () => {
    const namespacedEntity = {
      ...buildableEntity,
      metadata: { ...buildableEntity.metadata, namespace: 'team-a' },
    };
    const getEntityByRef = jest.fn((entityRef: string) =>
      Promise.resolve(
        entityRef === 'component:team-a/ee-saved'
          ? namespacedEntity
          : { metadata: { name: 'team', title: 'Team' } },
      ),
    );
    mockUseParams.mockReturnValue({
      namespace: 'team-a',
      templateName: 'ee-saved',
    });

    renderPage({
      catalogApi: { getEntityByRef },
    });

    await screen.findByText('A saved execution environment');
    expect(getEntityByRef).toHaveBeenCalledWith('component:team-a/ee-saved');
    expect(screen.queryByText('Build')).not.toBeInTheDocument();
  });

  it('does not render a namespaced entity with a different type', async () => {
    const wrongTypeEntity = {
      ...buildableEntity,
      spec: { type: 'website' },
    };
    const getEntityByRef = jest.fn((entityRef: string) =>
      Promise.resolve(
        entityRef === 'component:team-a/ee-saved'
          ? wrongTypeEntity
          : { metadata: { name: 'team', title: 'Team' } },
      ),
    );
    mockUseParams.mockReturnValue({
      namespace: 'team-a',
      templateName: 'ee-saved',
    });

    renderPage({ catalogApi: { getEntityByRef } });

    expect(
      await screen.findByText(
        'There is no entity with the requested kind, namespace, and name.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Build' })).toBeNull();
  });

  it('renders native entity actions from the extension host', async () => {
    mockUseNativeEntityPage.mockReturnValue({
      tabs: [],
      cards: [],
      actions: [{ entryPointId: 'sdk-action' }],
      context: {},
      eligibleTabs: [],
      onSelect: jest.fn(),
    });

    renderPage();

    await screen.findByText('A saved execution environment');
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    expect(mockNativeEntityActionMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        contributions: expect.objectContaining({
          actions: expect.arrayContaining([
            expect.objectContaining({ entryPointId: 'sdk-action' }),
          ]),
        }),
      }),
    );
  });

  it('loads the README and definition from the entity source subdirectory', async () => {
    const sourceEntity = {
      ...buildableEntity,
      metadata: {
        ...buildableEntity.metadata,
        annotations: {
          ...buildableEntity.metadata.annotations,
          'backstage.io/source-location':
            'url:https://github.com/org/repo/tree/main/ee',
        },
      },
    };
    mockFetchGitFileContentFromBackend
      .mockResolvedValueOnce({ ok: true, data: '# fetched README' })
      .mockResolvedValueOnce({
        ok: true,
        data: 'images:\n  base_image:\n    name: quay.io/test/base:latest\n',
      });
    mockGetEntities.mockResolvedValueOnce({ items: [sourceEntity] });

    renderPage();

    expect(
      await screen.findByText('quay.io/test/base:latest'),
    ).toBeInTheDocument();
    expect(mockFetchGitFileContentFromBackend).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        scmProvider: 'github',
        scmHost: 'github.com',
        scmOrg: 'org',
        scmRepo: 'repo',
        filePath: 'ee/README.md',
        gitRef: 'main',
      }),
    );
    expect(mockFetchGitFileContentFromBackend).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ filePath: 'ee/ee-saved.yml' }),
    );
  });

  it('shows the SCM auth error if either fetched source file is unauthorized', async () => {
    mockFetchGitFileContentFromBackend
      .mockResolvedValueOnce({ ok: false, reason: 'integration_auth' })
      .mockResolvedValueOnce({ ok: true, data: 'images: {}' });

    renderPage();

    expect(
      await screen.findByText('SCM integration unavailable'),
    ).toBeInTheDocument();
  });

  it('retries the catalog lookup when the About card is refreshed', async () => {
    renderPage();
    await screen.findByText('A saved execution environment');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(mockGetEntities).toHaveBeenCalledTimes(2));
  });

  it('renders the not-found state when the catalog has no matching entity', async () => {
    mockGetEntities.mockResolvedValueOnce({ items: [] });

    renderPage();

    expect(
      await screen.findByText(
        'There is no entity with the requested kind, namespace, and name.',
      ),
    ).toBeInTheDocument();
  });

  it('renders native extension cards and their tab content', async () => {
    mockUseNativeEntityPage.mockReturnValue({
      tabs: [{ id: 'sdk-tab', label: 'SDK tab' }],
      cards: [
        { id: 'left-card', slot: 'overview-left' },
        { id: 'right-card', slot: 'overview-right' },
      ],
      actions: [],
    });

    renderPage();

    expect(await screen.findAllByTestId('extension-card')).toHaveLength(2);
    fireEvent.click(await screen.findByRole('tab', { name: 'SDK tab' }));
    expect(await screen.findByTestId('extension-tab')).toHaveTextContent(
      'sdk-tab',
    );
  });

  it('uses the definition in the entity spec without fetching source files', async () => {
    mockGetEntities.mockResolvedValueOnce({
      items: [
        {
          ...buildableEntity,
          spec: {
            ...buildableEntity.spec,
            readme: '# Existing README',
            definition:
              'images:\n  base_image:\n    name: quay.io/spec/base:latest\n',
          },
        },
      ],
    });

    renderPage();

    expect(
      await screen.findByText('quay.io/spec/base:latest'),
    ).toBeInTheDocument();
    expect(mockFetchGitFileContentFromBackend).not.toHaveBeenCalled();
  });

  it('shows archive links for the download experience', async () => {
    mockGetEntities.mockResolvedValueOnce({
      items: [
        {
          ...buildableEntity,
          metadata: {
            ...buildableEntity.metadata,
            annotations: {
              ...buildableEntity.metadata.annotations,
              'ansible.io/download-experience': 'true',
            },
          },
          spec: {
            ...buildableEntity.spec,
            readme: '# EE',
            definition: 'images: {}',
            template: 'FROM scratch',
          },
        },
      ],
    });

    renderPage();

    expect(await screen.findByText('Links')).toBeInTheDocument();
    expect(screen.getByText('Download EE files')).toBeInTheDocument();
  });

  it('skips source fetching when source metadata is missing or invalid', async () => {
    mockGetEntities.mockResolvedValueOnce({
      items: [
        {
          ...buildableEntity,
          metadata: {
            ...buildableEntity.metadata,
            annotations: {},
          },
        },
      ],
    });

    renderPage();
    await screen.findByText('A saved execution environment');

    expect(mockFetchGitFileContentFromBackend).not.toHaveBeenCalled();
  });

  it('handles a GitLab source and failed file fetches without an auth error', async () => {
    const gitlabEntity = {
      ...buildableEntity,
      metadata: {
        ...buildableEntity.metadata,
        annotations: {
          'ansible.io/scm-provider': 'gitlab',
          'backstage.io/source-location':
            'https://gitlab.example/org/repo/content',
        },
      },
    };
    mockGetEntities.mockResolvedValueOnce({ items: [gitlabEntity] });
    mockFetchGitFileContentFromBackend.mockRejectedValue(new Error('network'));

    renderPage();

    await screen.findByText('A saved execution environment');
    expect(mockFetchGitFileContentFromBackend).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        scmProvider: 'gitlab',
        scmHost: 'gitlab.example',
        filePath: 'content/README.md',
      }),
    );
    expect(
      screen.queryByText('SCM integration unavailable'),
    ).not.toBeInTheDocument();
  });
  it('returns to the configured Definitions route from the breadcrumb', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('Catalog'));
    expect(mockNavigate).toHaveBeenCalledWith('/custom/execution/saved');
  });
});
