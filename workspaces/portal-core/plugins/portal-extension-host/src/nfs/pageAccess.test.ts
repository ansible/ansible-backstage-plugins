import { configApiRef } from '@backstage/core-plugin-api';
import { MockConfigApi } from '@backstage/test-utils';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import type { PageAccessDescriptor } from '@ansible/portal-extension-api/alpha';
import { collectPageAccess, checkPageAccess } from './pageAccess';

const permission = createPermission({ name: 'example.view', attributes: {} });
const rule: PageAccessDescriptor = {
  id: 'page-access:example/main',
  ownerPlugin: 'example',
  page: 'page:example',
  authorization: { type: 'permission', requirement: permission },
};
const authorize = jest.fn();
const values = new Map<string, unknown>();
const apis = { get: (ref: { id: string }) => values.get(ref.id) as never };
beforeEach(() => {
  values.clear();
  values.set(
    configApiRef.id,
    new MockConfigApi({ permission: { enabled: true } }),
  );
  values.set(permissionApiRef.id, { authorize });
  authorize.mockReset().mockResolvedValue({ result: AuthorizeResult.ALLOW });
});
it('rejects duplicate policies and malformed requirements instead of making pages public', () => {
  expect(collectPageAccess([rule])).toEqual([rule]);
  expect(() => collectPageAccess([rule, rule])).toThrow('duplicate');
  for (const page of ['example', 'page:', 'page:example/main/extra']) {
    expect(() => collectPageAccess([{ ...rule, page }])).toThrow();
  }
  for (const requirement of [
    undefined,
    {},
    { name: '' },
    { permission, resourceRef: '' },
  ]) {
    expect(() =>
      collectPageAccess([
        {
          ...rule,
          authorization: { type: 'permission', requirement },
        } as PageAccessDescriptor,
      ]),
    ).toThrow();
  }
});
it.each([AuthorizeResult.DENY, AuthorizeResult.CONDITIONAL])(
  'hides %s decisions',
  async result => {
    authorize.mockResolvedValue({ result });
    expect(await checkPageAccess(rule, apis)).toBe(false);
  },
);
it('authorizes basic and resource-scoped requirements without losing resource identity', async () => {
  expect(await checkPageAccess(rule, apis)).toBe(true);
  expect(authorize).toHaveBeenLastCalledWith({ permission });
  const scoped = {
    permission: createPermission({
      name: 'example.read',
      attributes: { action: 'read' },
      resourceType: 'example',
    }),
    resourceRef: 'example:default/one',
  };
  expect(
    await checkPageAccess(
      { ...rule, authorization: { type: 'permission', requirement: scoped } },
      apis,
    ),
  ).toBe(true);
  expect(authorize).toHaveBeenLastCalledWith(scoped);
});
it('requires the host permission API unless permissions are explicitly disabled', async () => {
  values.delete(permissionApiRef.id);
  await expect(checkPageAccess(rule, apis)).rejects.toThrow('permission API');
  values.set(
    configApiRef.id,
    new MockConfigApi({ permission: { enabled: false } }),
  );
  expect(await checkPageAccess(rule, apis)).toBe(true);
});
it('delegates custom rules to their owner and requires an explicit true', async () => {
  const check = jest.fn().mockResolvedValue(true);
  const custom: PageAccessDescriptor = {
    ...rule,
    authorization: { type: 'custom', check },
  };
  expect(await checkPageAccess(custom, apis)).toBe(true);
  expect(check).toHaveBeenCalledWith({ apis });
  check.mockResolvedValue('yes');
  expect(await checkPageAccess(custom, apis)).toBe(false);
  check.mockRejectedValue(new Error('offline'));
  await expect(checkPageAccess(custom, apis)).rejects.toThrow('offline');
});
