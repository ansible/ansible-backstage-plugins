import { createExtensionTester } from '@backstage/frontend-test-utils';
import { PageAccessBlueprint, pageAccessDataRef } from './PageAccessBlueprint';

it('emits the owner policy with extension metadata controlled by the app tree', () => {
  const check = jest.fn(async () => true);
  const extension = PageAccessBlueprint.make({
    name: 'guarded',
    params: {
      page: 'page:example',
      authorization: { type: 'custom', check },
      ...{ id: 'forged', ownerPlugin: 'forged' },
    },
  });
  const result = createExtensionTester(extension).get(pageAccessDataRef);
  expect(result.page).toBe('page:example');
  expect(result.authorization).toEqual({ type: 'custom', check });
  expect(result.id).toContain('page-access:');
  expect(result.ownerPlugin).toBeTruthy();
  expect(result.id).not.toBe('forged');
  expect(result.ownerPlugin).not.toBe('forged');
  expect(check).not.toHaveBeenCalled();
});
