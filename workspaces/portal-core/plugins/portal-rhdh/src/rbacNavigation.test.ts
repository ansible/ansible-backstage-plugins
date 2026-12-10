import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/frontend-plugin-api';
import { MockConfigApi } from '@backstage/test-utils';
import { checkRbacAccess } from './rbacNavigation';

const values = new Map<string, unknown>();
const apis = { get: (ref: { id: string }) => values.get(ref.id) as never };
const fetch = jest.fn();
beforeEach(() => {
  values.clear();
  values.set(
    configApiRef.id,
    new MockConfigApi({ permission: { enabled: true } }),
  );
  values.set(discoveryApiRef.id, {
    getBaseUrl: async () => 'https://host/api/permission/',
  });
  values.set(identityApiRef.id, {
    getCredentials: async () => ({ token: 'test-token' }),
  });
  values.set(fetchApiRef.id, { fetch });
  fetch.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ status: 'Authorized' }),
  });
});
it('uses the same identity and authorization endpoint as RBAC itself', async () => {
  expect(await checkRbacAccess({ apis })).toBe(true);
  expect(fetch).toHaveBeenCalledWith('https://host/api/permission/', {
    headers: { Authorization: 'Bearer test-token' },
  });
});
it.each([401, 403])('hides RBAC for HTTP %s', async status => {
  fetch.mockResolvedValue({ status, ok: false });
  expect(await checkRbacAccess({ apis })).toBe(false);
});
it('hides RBAC when disabled, anonymous, or not authorized', async () => {
  fetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ status: 'Unauthorized' }),
  });
  expect(await checkRbacAccess({ apis })).toBe(false);
  values.set(identityApiRef.id, { getCredentials: async () => ({}) });
  expect(await checkRbacAccess({ apis })).toBe(false);
  values.set(
    configApiRef.id,
    new MockConfigApi({ permission: { enabled: false } }),
  );
  expect(await checkRbacAccess({ apis })).toBe(false);
});
it('reports unavailable host APIs and backend failures for fail-closed handling', async () => {
  fetch.mockResolvedValue({ status: 500, ok: false });
  await expect(checkRbacAccess({ apis })).rejects.toThrow('verify RBAC');
  values.delete(fetchApiRef.id);
  await expect(checkRbacAccess({ apis })).rejects.toThrow('host APIs');
});
