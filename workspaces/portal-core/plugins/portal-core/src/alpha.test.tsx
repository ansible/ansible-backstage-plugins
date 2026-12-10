import { act, screen, waitFor, within } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { RequirePermission } from '@backstage/plugin-permission-react';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import portalPlugin from './alpha';

const templates = createFrontendPlugin({
  pluginId: 'portal-scaffolder',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/create',
        loader: async () => <div>Templates landing</div>,
      },
    }),
  ],
});

const otherPlugin = createFrontendPlugin({
  pluginId: 'independent',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/independent',
        loader: async () => <div>Independent destination</div>,
      },
    }),
  ],
});

it('keeps the contribution APIs without a duplicate Portal catalog or entity UI', () => {
  const extensions = (
    portalPlugin as unknown as { extensions: Array<{ id: string }> }
  ).extensions;
  expect(extensions.map(extension => extension.id)).toEqual([
    'app-root-element:portal/theme-baseline',
    'page:portal/landing',
    'api:portal/contributions',
    'api:portal/operations',
    'api:portal/entitlements',
  ]);
});

it('routes the app root to Templates with no Portal content sidebar entry', async () => {
  await renderTestApp({
    features: [portalPlugin, templates],
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Templates landing')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Portal content' })).toBeNull();
});

it('shows the host fallback without portal-scaffolder installed', async () => {
  await renderTestApp({
    features: [portalPlugin],
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Welcome to Automation Portal')).toBeTruthy();
  const icon = screen.getByRole('img', { name: 'Ansible' });
  expect(icon.getAttribute('src')).toBeTruthy();
  expect(icon.getAttribute('width')).toBe('48');
  expect(icon.getAttribute('height')).toBe('48');
  expect(screen.queryByText(/404/)).toBeNull();
});

it('uses a configured installed page without portal-scaffolder', async () => {
  await renderTestApp({
    features: [portalPlugin, otherPlugin],
    config: { portal: { landingPage: '/independent' } },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Independent destination')).toBeTruthy();
});

it('prefers the configured page over the default Templates page', async () => {
  await renderTestApp({
    features: [portalPlugin, templates, otherPlugin],
    config: { portal: { landingPage: '/independent' } },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Independent destination')).toBeTruthy();
  expect(screen.queryByText('Templates landing')).toBeNull();
});

it.each([
  '/missing',
  '/',
  '//example.com',
  'https://example.com',
  '/independent/missing',
  '/independent?next=//example.com',
])(
  'shows a safe fallback for invalid or unavailable destination %s',
  async landingPage => {
    await renderTestApp({
      features: [portalPlugin, templates, otherPlugin],
      config: { portal: { landingPage } },
      initialRouteEntries: ['/'],
    });
    expect(
      await screen.findByText('Welcome to Automation Portal'),
    ).toBeTruthy();
    expect(screen.queryByText('Templates landing')).toBeNull();
    expect(screen.queryByText('Independent destination')).toBeNull();
  },
);

it('does not redirect to a disabled page', async () => {
  await renderTestApp({
    features: [portalPlugin, templates],
    config: { app: { extensions: [{ 'page:portal-scaffolder': false }] } },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Welcome to Automation Portal')).toBeTruthy();
});

it('uses the effective page path after an NFS path override', async () => {
  await renderTestApp({
    features: [portalPlugin, templates],
    config: {
      portal: { landingPage: '/templates' },
      app: {
        extensions: [
          { 'page:portal-scaffolder': { config: { path: '/templates' } } },
        ],
      },
    },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Templates landing')).toBeTruthy();
});

it('does not treat the old default path as installed after its page is moved', async () => {
  await renderTestApp({
    features: [portalPlugin, templates],
    config: {
      app: {
        extensions: [
          { 'page:portal-scaffolder': { config: { path: '/templates' } } },
        ],
      },
    },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Welcome to Automation Portal')).toBeTruthy();
  expect(screen.queryByText('Templates landing')).toBeNull();
});

it('does not load an unrelated installed page to decide the fallback', async () => {
  const loader = jest.fn(async () => <div>Unused destination</div>);
  const unused = createFrontendPlugin({
    pluginId: 'unused',
    extensions: [PageBlueprint.make({ params: { path: '/unused', loader } })],
  });
  await renderTestApp({
    features: [portalPlugin, unused],
    config: { portal: { landingPage: '/missing' } },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Welcome to Automation Portal')).toBeTruthy();
  expect(loader).not.toHaveBeenCalled();
});

it('preserves the destination permission boundary', async () => {
  const permission = createPermission({
    name: 'portal.landing-test.view',
    attributes: { action: 'read' },
  });
  const restricted = createFrontendPlugin({
    pluginId: 'restricted',
    extensions: [
      PageBlueprint.make({
        params: {
          path: '/restricted',
          loader: async () => (
            <RequirePermission
              permission={permission}
              errorPage={<div>Access denied</div>}
            >
              <div>Restricted content</div>
            </RequirePermission>
          ),
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, restricted],
    config: { portal: { landingPage: '/restricted' } },
    apis: [mockApis.permission({ authorize: AuthorizeResult.DENY })],
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Access denied')).toBeTruthy();
  expect(screen.queryByText('Restricted content')).toBeNull();
});

it.each([
  '/portal/catalog',
  '/portal/entity/default/component/repo',
  '/portal/start',
])('does not register the removed route %s', async path => {
  await renderTestApp({
    features: [portalPlugin, templates],
    initialRouteEntries: [path],
  });
  expect(await screen.findByText(/404/)).toBeTruthy();
  expect(screen.queryByText('Templates landing')).toBeNull();
});

// Exercise the real collector, page metadata and sidebar together; no feature imports.
it.each([true, false])(
  'resolves owner-declared page eligibility (allowed=%s)',
  async allowed => {
    const { PageAccessBlueprint } = await import(
      '@ansible/portal-extension-api/alpha'
    );
    const { default: appNav } = await import('./appNav');
    const restricted = createFrontendPlugin({
      pluginId: 'guarded',
      extensions: [
        PageBlueprint.make({
          params: {
            path: '/guarded',
            routeRef: createRouteRef(),
            title: 'Guarded page',
            icon: <span />,
            loader: async () => <div>Guarded destination</div>,
          },
        }),
        PageAccessBlueprint.make({
          params: {
            page: 'page:guarded',
            authorization: { type: 'custom', check: async () => allowed },
          },
        }),
      ],
    });
    await renderTestApp({
      features: [portalPlugin, appNav, restricted, otherPlugin],
      config: {
        app: { extensions: [{ 'nav-content:app/portal': true }] },
        portal: {
          landingPage: '/guarded',
          navigation: {
            items: [
              {
                id: 'administration',
                title: 'Administration',
                children: [{ id: 'guarded', page: 'page:guarded' }],
              },
              { id: 'fallback', page: 'page:independent' },
            ],
          },
        },
      },
      initialRouteEntries: ['/'],
    });
    expect(
      await screen.findByText(
        allowed ? 'Guarded destination' : 'Independent destination',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        Boolean(screen.queryByRole('button', { name: 'Administration' })),
      ).toBe(allowed),
    );
  },
);

it('shows a safe landing when all configured pages are denied without loading them', async () => {
  const { PageAccessBlueprint } = await import(
    '@ansible/portal-extension-api/alpha'
  );
  const loader = jest.fn(async () => <div>Hidden destination</div>);
  const denied = createFrontendPlugin({
    pluginId: 'denied',
    extensions: [
      PageBlueprint.make({ params: { path: '/denied', loader } }),
      PageAccessBlueprint.make({
        params: {
          page: 'page:denied',
          authorization: { type: 'custom', check: async () => false },
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, denied],
    initialRouteEntries: ['/'],
    config: { portal: { landingPage: '/denied' } },
  });
  expect(await screen.findByText(/No accessible landing page/)).toBeTruthy();
  expect(loader).not.toHaveBeenCalled();
});

it('keeps shared Self-service visible and as landing when feature permissions deny access', async () => {
  const { default: appNav } = await import('./appNav');
  const sharedScaffolder = createFrontendPlugin({
    pluginId: 'scaffolder',
    extensions: [
      PageBlueprint.make({
        params: {
          path: '/create',
          title: 'Self-service',
          icon: <span />,
          routeRef: createRouteRef(),
          loader: async () => <div>No templates available</div>,
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, appNav, sharedScaffolder],
    config: {
      permission: { enabled: true },
      app: { extensions: [{ 'nav-content:app/portal': true }] },
      portal: {
        navigation: {
          items: [{ id: 'self-service', page: 'page:scaffolder' }],
        },
      },
    },
    apis: [mockApis.permission({ authorize: AuthorizeResult.DENY })],
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('No templates available')).toBeTruthy();
  const selfService = await within(
    screen.getByRole('navigation', { name: 'sidebar nav' }),
  ).findByRole('link', { name: 'Self-service' });
  expect(selfService.getAttribute('href')).toBe('/create');
});

it.each([false, true])(
  'does not wait for a stalled fallback when the preferred page is allowed (guarded=%s)',
  async guarded => {
    const { PageAccessBlueprint } = await import(
      '@ansible/portal-extension-api/alpha'
    );
    const stalledCheck = jest.fn(() => new Promise<boolean>(() => {}));
    const landing = createFrontendPlugin({
      pluginId: 'fast',
      extensions: [
        PageBlueprint.make({
          params: {
            path: '/fast',
            loader: async () => <div>Fast landing</div>,
          },
        }),
        ...(guarded
          ? [
              PageAccessBlueprint.make({
                params: {
                  page: 'page:fast',
                  authorization: { type: 'custom', check: async () => true },
                },
              }),
            ]
          : []),
      ],
    });
    const stalled = createFrontendPlugin({
      pluginId: 'slow',
      extensions: [
        PageBlueprint.make({
          params: {
            path: '/slow',
            loader: async () => <div>Slow landing</div>,
          },
        }),
        PageAccessBlueprint.make({
          params: {
            page: 'page:slow',
            authorization: { type: 'custom', check: stalledCheck },
          },
        }),
      ],
    });
    await renderTestApp({
      features: [portalPlugin, landing, stalled],
      config: {
        portal: {
          landingPage: '/fast',
          navigation: { items: [{ id: 'slow', page: 'page:slow' }] },
        },
      },
      initialRouteEntries: ['/'],
    });
    expect(await screen.findByText('Fast landing')).toBeTruthy();
    expect(screen.queryByText('Slow landing')).toBeNull();
  },
);
it('does not authorize unrelated pages to choose a landing destination', async () => {
  const { PageAccessBlueprint } = await import(
    '@ansible/portal-extension-api/alpha'
  );
  const check = jest.fn(() => new Promise<boolean>(() => {}));
  const unrelated = createFrontendPlugin({
    pluginId: 'unrelated',
    extensions: [
      PageBlueprint.make({
        params: {
          path: '/unrelated',
          loader: async () => <div>Unrelated page</div>,
        },
      }),
      PageAccessBlueprint.make({
        params: {
          page: 'page:unrelated',
          authorization: { type: 'custom', check },
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, otherPlugin, unrelated],
    config: { portal: { landingPage: '/independent' } },
    initialRouteEntries: ['/'],
  });
  expect(await screen.findByText('Independent destination')).toBeTruthy();
  expect(check).not.toHaveBeenCalled();
});

it('waits for the preferred candidate before using an accessible fallback', async () => {
  const { PageAccessBlueprint } = await import(
    '@ansible/portal-extension-api/alpha'
  );
  let resolve!: (allowed: boolean) => void;
  const decision = new Promise<boolean>(done => {
    resolve = done;
  });
  const preferredLoader = jest.fn(async () => <div>Preferred content</div>);
  const guarded = createFrontendPlugin({
    pluginId: 'preferred',
    extensions: [
      PageBlueprint.make({
        params: { path: '/preferred', loader: preferredLoader },
      }),
      PageAccessBlueprint.make({
        params: {
          page: 'page:preferred',
          authorization: { type: 'custom', check: () => decision },
        },
      }),
    ],
  });
  await renderTestApp({
    features: [portalPlugin, guarded, otherPlugin],
    config: {
      portal: {
        landingPage: '/preferred',
        navigation: { items: [{ id: 'fallback', page: 'page:independent' }] },
      },
    },
    initialRouteEntries: ['/'],
  });
  expect(screen.queryByText('Independent destination')).toBeNull();
  expect(preferredLoader).not.toHaveBeenCalled();
  await act(async () => resolve(false));
  expect(await screen.findByText('Independent destination')).toBeTruthy();
  expect(preferredLoader).not.toHaveBeenCalled();
});

it('skips missing page entries and unsafe paths before using a configured path fallback', async () => {
  await renderTestApp({
    features: [portalPlugin, otherPlugin],
    initialRouteEntries: ['/'],
    config: {
      portal: {
        landingPage: '/missing',
        navigation: {
          items: [
            { id: 'missing', page: 'page:not-installed' },
            { id: 'unsafe', path: '//external.example' },
            { id: 'fallback', path: '/independent' },
          ],
        },
      },
    },
  });
  expect(await screen.findByText('Independent destination')).toBeTruthy();
});
