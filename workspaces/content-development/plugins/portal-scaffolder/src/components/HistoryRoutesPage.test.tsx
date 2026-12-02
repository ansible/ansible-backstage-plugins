import type { PropsWithChildren } from 'react';
import { render, screen } from '@testing-library/react';
import { RequirePermission } from '@backstage/plugin-permission-react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import { historyViewPermission } from './permissionRequests';
import { HistoryRoutesPage } from './HistoryRoutesPage';

jest.mock('@backstage/plugin-permission-react', () => ({
  RequirePermission: jest.fn(),
}));

const requirePermission = jest.mocked(RequirePermission);

function CurrentRoute() {
  const { pathname, search, hash } = useLocation();
  const navigationType = useNavigationType();
  return <div>{`${navigationType} ${pathname}${search}${hash}`}</div>;
}

function renderHistory(path: string) {
  return render(
    <MemoryRouter
      initialEntries={[`/self-service/create/tasks${path}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route
          path="/self-service/create/tasks/*"
          element={<HistoryRoutesPage />}
        />
        <Route path="/create/tasks/:taskId" element={<CurrentRoute />} />
        <Route path="/self-service/catalog" element={<CurrentRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('HistoryRoutesPage', () => {
  beforeEach(() => {
    requirePermission.mockReset();
    requirePermission.mockImplementation(({ children }: PropsWithChildren) => (
      <>{children}</>
    ));
  });

  it('replaces a legacy task URL with the Backstage task URL', async () => {
    renderHistory('/task-123%23attempt?source=legacy#logs');

    expect(
      await screen.findByText(
        'REPLACE /create/tasks/task-123%23attempt?source=legacy#logs',
      ),
    ).toBeInTheDocument();
  });

  it.each(['', '/unrecognized/extra'])('returns %j to the catalog', path => {
    renderHistory(path);

    expect(
      screen.getByText('REPLACE /self-service/catalog'),
    ).toBeInTheDocument();
  });

  it('requires the history permission before redirecting', () => {
    requirePermission.mockReturnValue(<div>Permission denied</div>);

    renderHistory('/task-123');

    expect(screen.getByText('Permission denied')).toBeInTheDocument();
    expect(screen.queryByText(/REPLACE/)).not.toBeInTheDocument();
    expect(requirePermission.mock.calls[0][0].permission).toBe(
      historyViewPermission,
    );
  });
});
