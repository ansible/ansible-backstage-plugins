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

jest.mock('@ansible/portal-extension-host/alpha', () => ({
  ...jest.requireActual('@ansible/portal-extension-host/alpha'),
  useNativeEntityPage: () => ({ tabs: [], cards: [], actions: [] }),
  NativeEntityActionMenu: () => null,
}));

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  FavoriteEntity: () => null,
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => ({ templateName: 'ee-saved' }),
  useNavigate: () => jest.fn(),
}));

import { EEDetailsPage } from './EEDetailsPage';

describe('EEDetailsPage', () => {
  it('loads and renders a saved definition from the catalog', async () => {
    const entity = {
      kind: 'Component',
      metadata: {
        name: 'ee-saved',
        description: 'A saved execution environment',
        annotations: {},
        tags: [],
      },
      spec: { type: 'execution-environment', owner: 'user:default/team' },
    };
    const catalogApi = {
      getEntities: jest.fn().mockResolvedValue({ items: [entity] }),
      getEntityByRef: jest.fn().mockResolvedValue({
        metadata: { name: 'team', title: 'Team' },
      }),
    };

    render(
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

    expect(
      await screen.findByText('A saved execution environment'),
    ).toBeInTheDocument();
    expect(screen.getByText('Team')).toBeInTheDocument();
  });
});
