import { createExtensionTester } from '@backstage/frontend-test-utils';
import {
  LegacyScaffolderRedirectBlueprint,
  legacyScaffolderRedirectDataRef,
} from './LegacyScaffolderRedirectBlueprint';

it('exposes the feature descriptor to the legacy Scaffolder page', () => {
  const descriptor = {
    routes: [{ path: 'old-bookmark', component: () => null }],
  };
  const extension = LegacyScaffolderRedirectBlueprint.make({
    name: 'feature-bookmarks',
    params: descriptor,
  });

  expect(
    createExtensionTester(extension).get(legacyScaffolderRedirectDataRef),
  ).toStrictEqual(descriptor);
});
