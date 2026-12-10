import type { ApiHolder } from '@backstage/core-plugin-api';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import { PageAccessBlueprint } from '@ansible/portal-extension-api/alpha';

/** Use RBAC's public authorization endpoint, matching its own Administration entry. */
export const rbacPageAccess = PageAccessBlueprint.make({
  name: 'administration',
  params: {
    page: 'page:rbac',
    authorization: {
      type: 'custom',
      check: checkRbacAccess,
    },
  },
});

/** Install separately in source hosts; the dynamic artifact declares this feature too. */
export default createFrontendModule({
  pluginId: 'rbac',
  extensions: [rbacPageAccess],
});

export async function checkRbacAccess({
  apis,
}: {
  apis: ApiHolder;
}): Promise<boolean> {
  if (apis.get(configApiRef)?.getOptionalBoolean('permission.enabled') !== true)
    return false;
  const discovery = apis.get(discoveryApiRef);
  const fetch = apis.get(fetchApiRef);
  const identity = apis.get(identityApiRef);
  if (!discovery || !fetch || !identity)
    throw new Error('RBAC navigation requires host APIs');
  const { token } = await identity.getCredentials();
  if (!token) return false;
  const base = await discovery.getBaseUrl('permission');
  const response = await fetch.fetch(`${base.replace(/\/$/, '')}/`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error('Unable to verify RBAC access');
  return (await response.json()).status === 'Authorized';
}
