import { render, screen } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import {
  catalogApiRef,
  MockStarredEntitiesApi,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';

const mockUseNativeEntityPage = jest.fn();
const mockNativeEntityActionMenu = jest.fn((_props: unknown) => null);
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
  NativeEntityActionMenu: (props: unknown) => mockNativeEntityActionMenu(props),
}));

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  FavoriteEntity: () => null,
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => mockUseParams(),
  useNavigate: () => jest.fn(),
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

function renderPage(
  entity = buildableEntity,
  apis?: Partial<{ catalogApi: object }>,
) {
  const catalogApi = {
    getEntities: jest.fn().mockResolvedValue({ items: [entity] }),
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
    mockUseParams.mockReturnValue({ templateName: 'ee-saved' });
    mockUseNativeEntityPage.mockReturnValue({
      tabs: [],
      cards: [],
      actions: [],
    });
    mockNativeEntityActionMenu.mockClear();
  });

  it('loads and renders a saved definition from the catalog', async () => {
    renderPage();

    expect(
      await screen.findByText('A saved execution environment'),
    ).toBeInTheDocument();
    expect(screen.getByText('Team')).toBeInTheDocument();
    const build = screen.getByRole('button', { name: 'Build' });
    expect(build.closest('a')).toHaveAttribute(
      'href',
      '/self-service/ee/build/default/ee-saved',
    );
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

    renderPage(namespacedEntity, {
      catalogApi: { getEntityByRef },
    });

    const build = await screen.findByRole('button', { name: 'Build' });
    expect(getEntityByRef).toHaveBeenCalledWith('component:team-a/ee-saved');
    expect(build.closest('a')).toHaveAttribute(
      'href',
      '/self-service/ee/build/team-a/ee-saved',
    );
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
});
