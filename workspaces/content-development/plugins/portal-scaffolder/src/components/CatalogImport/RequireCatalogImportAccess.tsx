import type { ReactNode } from 'react';
import { CircularProgress } from '@material-ui/core';
import { Navigate } from 'react-router-dom';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { useIsSuperuser } from '../../hooks';

function RequireSuperuser({ children }: Readonly<{ children: ReactNode }>) {
  const { isSuperuser, loading, error } = useIsSuperuser();
  if (loading) {
    return (
      <div
        data-testid="superuser-loading"
        style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}
      >
        <CircularProgress />
      </div>
    );
  }
  if (error || !isSuperuser) {
    return <Navigate to="/self-service/catalog" replace />;
  }
  return <>{children}</>;
}

export function RequireCatalogImportAccess({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <RequirePermission permission={catalogEntityCreatePermission}>
      <RequireSuperuser>{children}</RequireSuperuser>
    </RequirePermission>
  );
}
