import { useRouteRef } from '@backstage/frontend-plugin-api';
import { Navigate, useLocation, useMatch } from 'react-router-dom';
import { eeDefinitionsRouteRef } from '../../../routes';

export function LegacyEEDetailRedirect() {
  const definitionsRoute = useRouteRef(eeDefinitionsRouteRef);
  // Match only EE task links. Namespaced template details share this prefix.
  const match = useMatch({
    path: '/self-service/catalog/:templateName',
    end: true,
  });
  const templateName = match?.params.templateName;
  const { search, hash } = useLocation();

  if (!templateName || !definitionsRoute) return null;

  return (
    <Navigate
      to={{
        pathname: `${definitionsRoute()}/${encodeURIComponent(templateName)}`,
        search,
        hash,
      }}
      replace
    />
  );
}
