import { screen } from '@testing-library/react';
import {
  createFrontendPlugin,
  PageBlueprint,
  useApi,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  PageAccessBlueprint,
  portalContributionsApiRef,
} from '@ansible/portal-extension-api/alpha';
import { createPortalContributionProvider } from './createPortalContributionProvider';

it('collects page policies with actual contributor identity without executing checks', async () => {
  const check = jest.fn(async () => true);
  function Probe() {
    const api = useApi(portalContributionsApiRef);
    return <pre>{JSON.stringify(api.pageAccess)}</pre>;
  }
  await renderTestApp({
    features: [
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          PageBlueprint.make({
            params: { path: '/probe', loader: async () => <Probe /> },
          }),
        ],
      }),
      createFrontendPlugin({
        pluginId: 'contributor',
        extensions: [
          PageAccessBlueprint.make({
            name: 'access',
            params: {
              page: 'page:contributor',
              authorization: { type: 'custom', check },
            },
          }),
        ],
      }),
    ],
    initialRouteEntries: ['/probe'],
  });
  expect(
    await screen.findByText(/page-access:contributor\/access/),
  ).toHaveTextContent('"ownerPlugin":"contributor"');
  expect(check).not.toHaveBeenCalled();
});
