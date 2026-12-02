import { RequirePermission } from '@backstage/plugin-permission-react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { historyViewPermission } from './permissionRequests';

function LegacyTaskRedirect() {
  const { taskId } = useParams<'taskId'>();
  const { search, hash } = useLocation();

  if (!taskId) return null;

  return (
    <Navigate
      to={{
        pathname: `/create/tasks/${encodeURIComponent(taskId)}`,
        search,
        hash,
      }}
      replace
    />
  );
}

/** Redirect old task links from hosts that still mount the HistoryPage export. */
export function HistoryRoutesPage() {
  return (
    <RequirePermission permission={historyViewPermission}>
      <Routes>
        <Route path=":taskId" element={<LegacyTaskRedirect />} />
        <Route
          path="*"
          element={<Navigate to="/self-service/catalog" replace />}
        />
      </Routes>
    </RequirePermission>
  );
}
