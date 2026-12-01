import { screen } from '@testing-library/react';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import portalScaffolderModule from './scaffolder';
import portalPlugin from './alpha';

it('leaves a host without Scaffolder usable without adding a Templates page', async () => {
  const independent = createFrontendPlugin({
    pluginId: 'independent',
    extensions: [
      PageBlueprint.make({
        params: {
          path: '/independent',
          loader: async () => <div>Independent host page</div>,
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, portalScaffolderModule, independent],
    initialRouteEntries: ['/independent'],
  });
  expect(await screen.findByText('Independent host page')).toBeTruthy();
  expect(
    screen.queryByRole('link', { name: /^(Create|Templates|Self-service)$/ }),
  ).toBeNull();
});
