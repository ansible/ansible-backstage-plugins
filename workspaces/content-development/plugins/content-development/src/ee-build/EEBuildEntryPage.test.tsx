import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { scmAuthApiRef } from '@backstage/integration-react';
import {
  Route,
  Routes,
  MemoryRouter,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { usePermission } from '@backstage/plugin-permission-react';

jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRef: () => () => '/catalog/component/team-a/same-name',
}));
import type { Entity } from '@backstage/catalog-model';
import { NotificationProvider, notificationStore } from '../notifications';
import { EE_BUILD_PENDING_SESSION_KEY } from './eeBuildSession';

jest.mock('@backstage/plugin-permission-react', () => ({
  ...jest.requireActual('@backstage/plugin-permission-react'),
  usePermission: jest.fn(() => ({ allowed: true, loading: false })),
}));

let mockDialogClose: () => void;
jest.mock('./EEBuildDialog', () => ({
  EEBuildDialog: ({
    open,
    onClose,
  }: {
    open: boolean;
    onClose: () => void;
  }) => {
    mockDialogClose = onClose;
    return <div data-testid="build-dialog">{open ? 'open' : 'closed'}</div>;
  },
}));

import { EEBuildEntryPage } from './EEBuildEntryPage';

const mockGetCredentials = jest.fn();
const mockGetEntityByRef = jest.fn();

const selectedEntity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'same-name',
    namespace: 'team-a',
    annotations: {
      'backstage.io/source-location':
        'url:https://github.com/team-a/selected-repo/tree/main/ee',
      'ansible.io/scm-provider': 'github',
    },
  },
  spec: { type: 'execution-environment' },
};

function TestLocation() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function LeaveBuildRoute() {
  const navigate = useNavigate();
  return <button onClick={() => navigate('/outside')}>Leave build</button>;
}

function renderBuildEntry() {
  const catalogApi = { getEntityByRef: mockGetEntityByRef };
  const scmAuthApi = { getCredentials: mockGetCredentials };

  return render(
    <TestApiProvider
      apis={[
        [catalogApiRef, catalogApi as never],
        [scmAuthApiRef, scmAuthApi as never],
      ]}
    >
      <NotificationProvider>
        <MemoryRouter
          initialEntries={[
            '/develop/ee/build/component:team-a%2Fsame-name?returnTo=%2Fcontent%2Fee%2Fdefinitions%2Fteam-a%2Fsame-name',
          ]}
        >
          <Routes>
            <Route
              path="/develop/ee/build/:entityRef"
              element={
                <>
                  <EEBuildEntryPage />
                  <LeaveBuildRoute />
                </>
              }
            />
            <Route path="/outside" element={<TestLocation />} />
            <Route
              path="/content/ee/definitions/:namespace/:templateName"
              element={<TestLocation />}
            />
          </Routes>
        </MemoryRouter>
      </NotificationProvider>
    </TestApiProvider>,
  );
}

describe('EEBuildEntryPage', () => {
  beforeEach(() => {
    jest.mocked(usePermission).mockReturnValue({
      allowed: true,
      loading: false,
    });
    sessionStorage.clear();
    notificationStore.clearAll();
    mockGetEntityByRef.mockReset();
    mockGetCredentials.mockReset().mockResolvedValue({ token: 'git-token' });
  });

  it('starts the selected namespace entity and resumes pending OAuth once', async () => {
    sessionStorage.setItem(
      EE_BUILD_PENDING_SESSION_KEY,
      JSON.stringify({
        entityRef: 'component:team-a/same-name',
        savedAt: Date.now(),
      }),
    );
    mockGetEntityByRef.mockImplementation(async (entityRef: string) =>
      entityRef === 'component:team-a/same-name' ? selectedEntity : undefined,
    );

    renderBuildEntry();

    await waitFor(() => {
      expect(screen.getByTestId('build-dialog')).toHaveTextContent('open');
    });
    expect(mockGetEntityByRef).toHaveBeenCalledWith(
      'component:team-a/same-name',
    );
    expect(mockGetCredentials).toHaveBeenCalledTimes(1);
    expect(mockGetCredentials).toHaveBeenCalledWith({
      url: 'https://github.com/team-a/selected-repo',
    });
  });

  it('does not resume credentials for a different namespace entity', async () => {
    sessionStorage.setItem(
      EE_BUILD_PENDING_SESSION_KEY,
      JSON.stringify({
        entityRef: 'component:team-b/same-name',
        savedAt: Date.now(),
      }),
    );
    mockGetEntityByRef.mockResolvedValue(selectedEntity);
    renderBuildEntry();
    await waitFor(() =>
      expect(screen.getByTestId('build-dialog')).toHaveTextContent('open'),
    );
    expect(mockGetEntityByRef).not.toHaveBeenCalledWith(
      'component:team-b/same-name',
    );
    expect(mockGetCredentials).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(EE_BUILD_PENDING_SESSION_KEY)).toBeNull();
  });

  it('returns to the definition when resumed credentials are rejected', async () => {
    sessionStorage.setItem(
      EE_BUILD_PENDING_SESSION_KEY,
      JSON.stringify({
        entityRef: 'component:team-a/same-name',
        savedAt: Date.now(),
      }),
    );
    mockGetEntityByRef.mockResolvedValue(selectedEntity);
    mockGetCredentials.mockRejectedValue(new Error('authentication failed'));

    renderBuildEntry();

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/content/ee/definitions/team-a/same-name',
      );
    });
    expect(mockGetCredentials).toHaveBeenCalledTimes(1);
  });

  it('returns to the definition when resumed credentials have no token', async () => {
    sessionStorage.setItem(
      EE_BUILD_PENDING_SESSION_KEY,
      JSON.stringify({
        entityRef: 'component:team-a/same-name',
        savedAt: Date.now(),
      }),
    );
    mockGetEntityByRef.mockResolvedValue(selectedEntity);
    mockGetCredentials.mockResolvedValue({ token: '  ' });

    renderBuildEntry();

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/content/ee/definitions/team-a/same-name',
      );
    });
    expect(mockGetCredentials).toHaveBeenCalledTimes(1);
  });

  it('returns to the same namespace detail route when startup fails', async () => {
    mockGetEntityByRef.mockResolvedValue({
      ...selectedEntity,
      metadata: { ...selectedEntity.metadata, annotations: {} },
    });

    renderBuildEntry();

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/content/ee/definitions/team-a/same-name',
      );
    });
  });

  it('does not redirect after the build page is left during startup', async () => {
    let rejectCredentials: (error: Error) => void = () => {};
    mockGetEntityByRef.mockResolvedValue(selectedEntity);
    mockGetCredentials.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectCredentials = reject;
        }),
    );

    renderBuildEntry();

    await waitFor(() => {
      expect(mockGetCredentials).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Leave build' }));
    expect(await screen.findByTestId('location')).toHaveTextContent('/outside');

    await act(async () => {
      rejectCredentials(new Error('authentication failed'));
    });
    expect(screen.getByTestId('location')).toHaveTextContent('/outside');
  });
  it('ignores a late successful dialog close after leaving the workflow', async () => {
    mockGetEntityByRef.mockResolvedValue(selectedEntity);
    renderBuildEntry();
    await waitFor(() =>
      expect(screen.getByTestId('build-dialog')).toHaveTextContent('open'),
    );
    const completeBuild = mockDialogClose;
    fireEvent.click(screen.getByRole('button', { name: 'Leave build' }));
    await act(async () => completeBuild());
    expect(screen.getByTestId('location')).toHaveTextContent('/outside');
  });
});
