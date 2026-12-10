import { screen, waitFor } from '@testing-library/react';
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
import { usePageAccess } from './usePageAccess';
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

it.each(['duplicate', 'authorization', 'page'] as const)(
  'keeps the shared provider and an unrelated route available with invalid %s declarations',
  async mode => {
    const check = jest.fn(async () => true);
    function Probe() {
      const api = useApi(portalContributionsApiRef);
      const access = usePageAccess([
        'page:contributor',
        'page:healthy',
        'page:public',
      ]);
      return (
        <>
          <h1>Unrelated route</h1>
          <pre data-testid="allowed">
            {JSON.stringify([...access.allowed].sort())}
          </pre>
          <pre data-testid="diagnostics">
            {JSON.stringify(api.pageAccessErrors)}
          </pre>
          <pre data-testid="provider">{JSON.stringify(api.tabs)}</pre>
        </>
      );
    }
    await renderTestApp({
      features: [
        createFrontendPlugin({
          pluginId: 'portal',
          extensions: [
            createPortalContributionProvider(),
            PageBlueprint.make({
              params: { path: '/unrelated', loader: async () => <Probe /> },
            }),
          ],
        }),
        createFrontendPlugin({
          pluginId: 'contributor',
          extensions: [
            PageAccessBlueprint.make({
              name: 'bad',
              params: {
                page: mode === 'page' ? 'page:' : 'page:contributor',
                authorization: {
                  type: 'custom',
                  check:
                    mode === 'authorization' ? (undefined as never) : check,
                },
              },
            }),
            ...(mode === 'duplicate'
              ? [
                  PageAccessBlueprint.make({
                    name: 'duplicate',
                    params: {
                      page: 'page:contributor',
                      authorization: { type: 'custom', check },
                    },
                  }),
                ]
              : []),
            PageAccessBlueprint.make({
              name: 'healthy',
              params: {
                page: 'page:healthy',
                authorization: { type: 'custom', check: async () => true },
              },
            }),
          ],
        }),
      ],
      initialRouteEntries: ['/unrelated'],
    });
    expect(
      await screen.findByRole('heading', { name: 'Unrelated route' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('allowed')).toHaveTextContent(
        mode === 'page' ? '[]' : '["page:healthy","page:public"]',
      ),
    );
    expect(screen.getByTestId('provider')).toHaveTextContent('[]');
    expect(screen.getByTestId('diagnostics')).toHaveTextContent(
      'page-access:contributor/bad',
    );
    expect(screen.getByTestId('diagnostics')).toHaveTextContent(
      '"ownerPlugin":"contributor"',
    );
    expect(check).not.toHaveBeenCalled();
  },
);
