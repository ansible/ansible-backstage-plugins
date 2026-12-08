import { ErrorPage } from '@backstage/core-components';
import { Navigate, useLocation } from 'react-router-dom';
import { RequireCatalogImportAccess } from './RequireCatalogImportAccess';

export function CatalogImportRedirect({ to }: { readonly to?: string }) {
  const { pathname, search, hash } = useLocation();

  return (
    <RequireCatalogImportAccess>
      {to && to !== pathname ? (
        <Navigate to={{ pathname: to, search, hash }} replace />
      ) : (
        <ErrorPage status="404" statusMessage="Catalog Import is unavailable" />
      )}
    </RequireCatalogImportAccess>
  );
}
