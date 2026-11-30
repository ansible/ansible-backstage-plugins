import { Navigate } from 'react-router-dom';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { createPermission } from '@backstage/plugin-permission-common';
import { useApmeEnabled } from '../../hooks/useApmeEnabled';

// Request the content owner's existing permission through the generic API.
const repositoryViewPermissionRequest = createPermission({
  name: 'ansible.git-repositories.view',
  attributes: {},
});

/** Compatibility entry into the host's existing contributed catalog tab. */
export function ContentQualityPage({
  catalogTabId,
}: Readonly<{ catalogTabId: string }>) {
  const enabled = useApmeEnabled();
  return (
    <RequirePermission
      permission={repositoryViewPermissionRequest}
      errorPage={
        <p role="alert">You do not have permission to view Content Quality.</p>
      }
    >
      {enabled ? (
        <Navigate
          replace
          to={{
            // Bypass the catalog index redirect, which does not preserve search.
            pathname: '/self-service/repositories/catalog',
            search: `?${new URLSearchParams({ catalogTab: catalogTabId })}`,
          }}
        />
      ) : (
        <output>
          Content Quality is unavailable because APME is disabled.
        </output>
      )}
    </RequirePermission>
  );
}
