import { fireEvent, screen } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import { Link, useLocation } from 'react-router-dom';
import { LegacyScaffolderRedirectBlueprint } from '@ansible/portal-extension-api/alpha';
import { SWRConfig } from 'swr';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import defaultScaffolderModule, { createPortalScaffolderModule } from './index';

function Destination() {
  const { pathname, search, hash, state } = useLocation();
  return (
    <div data-testid="destination">
      {JSON.stringify({ pathname, search, hash, state })}
    </div>
  );
}

const root = createRouteRef();
const selectedTemplate = createRouteRef({
  params: ['namespace', 'templateName'],
});
const scaffolder = createFrontendPlugin({
  pluginId: 'scaffolder',
  routes: { root, selectedTemplate },
  extensions: [
    PageBlueprint.make({
      params: { path: '/workflows', routeRef: root, title: 'Workflows' },
    }),
    SubPageBlueprint.make({
      name: 'templates',
      attachTo: { id: 'page:scaffolder', input: 'pages' },
      params: {
        path: 'templates',
        title: 'Templates',
        loader: async () => <Destination />,
      },
    }),
    PageBlueprint.make({
      name: 'wizard',
      params: {
        path: '/workflows/templates/:namespace/:templateName',
        routeRef: selectedTemplate,
        title: 'Wizard',
        loader: async () => <Destination />,
      },
    }),
  ],
});
const importPage = createRouteRef();
const catalogImport = createFrontendPlugin({
  pluginId: 'catalog-import',
  routes: { importPage },
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/register',
        routeRef: importPage,
        title: 'Register',
        loader: async () => <Destination />,
      },
    }),
  ],
});
const fixtureRedirects = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [
    LegacyScaffolderRedirectBlueprint.make({
      name: 'bookmarks',
      params: {
        routes: [
          {
            path: 'legacy-feature',
            component: ({ Redirect }) => (
              <Redirect pathname="/register" search="source=feature" />
            ),
          },
          {
            path: 'missing-feature',
            component: ({ Redirect }) => <Redirect />,
          },
          {
            path: 'same-page',
            component: ({ Redirect }) => (
              <Redirect pathname="/self-service/same-page/" />
            ),
          },
          {
            path: 'relative-target',
            component: ({ Redirect }) => <Redirect pathname="register" />,
          },
          {
            path: 'external-target',
            component: ({ Redirect }) => (
              <Redirect pathname="//portal.example.com/register" />
            ),
          },
        ],
        templates: {
          matches: search => new URLSearchParams(search).has('feature'),
          component: ({ Redirect }) => <Redirect pathname="/register" />,
        },
        wizard: ({ search }) => ({ search, state: { approved: true } }),
      },
    }),
  ],
});
const launcher = createFrontendPlugin({
  pluginId: 'test-launcher',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/launch',
        title: 'Launch',
        loader: async () => (
          <Link
            to="/self-service/create/templates/team/controller?keep=value#step"
            state={{
              initialFormData: {
                name: 'example',
                image: 'image:latest',
                token: 'ignore-me',
              },
              controllerRepository: {
                registry: 'hub',
                repository: 'team/image',
              },
            }}
          >
            Launch old link
          </Link>
        ),
      },
    }),
  ],
});

const isolatePermissions = createFrontendModule({
  pluginId: 'app',
  extensions: [
    AppRootWrapperBlueprint.make({
      name: 'test-permissions-cache',
      params: {
        component: ({ children }) => (
          <SWRConfig value={{ provider: () => new Map() }}>
            {children}
          </SWRConfig>
        ),
      },
    }),
  ],
});

async function renderBookmark(
  path: string,
  allowed: boolean | 'default' = true,
  canCreate = true,
  withRedirects = false,
) {
  await renderTestApp({
    features: [
      isolatePermissions,
      scaffolder,
      catalogImport,
      ...(withRedirects ? [fixtureRedirects] : []),
      launcher,
      allowed === 'default'
        ? defaultScaffolderModule
        : createPortalScaffolderModule({
            useRegistrationAccess: () => ({ allowed, loading: false }),
          }),
    ],
    initialRouteEntries: [path],
    config: {
      app: { extensions: [{ 'page:scaffolder/legacy-self-service': true }] },
    },
    apis: [
      mockApis.permission({
        authorize: ({ permission }) =>
          permission.name === 'catalog.entity.create' && !canCreate
            ? 'DENY'
            : 'ALLOW',
      }),
    ],
  });
}

async function getDestination() {
  return JSON.parse(
    (await screen.findByTestId('destination', {}, { timeout: 10_000 }))
      .textContent!,
  );
}

it('redirects old template lists to the configured native list and keeps filters and fragments', async () => {
  await renderBookmark(
    '/self-service/catalog?filters%5Btext%5D=example#section',
  );
  expect(await getDestination()).toMatchObject({
    pathname: '/workflows/templates',
    search: '?filters%5Btext%5D=example',
    hash: '#section',
  });
}, 20_000);

it('does not recognize feature bookmarks without a redirect contribution', async () => {
  await renderBookmark('/self-service/ee/catalog?keep=value#section');
  expect(await screen.findByText(/page not found/i)).toBeTruthy();
  expect(screen.queryByTestId('destination')).toBeNull();
});

it.each([
  [false, null],
  [true, { approved: true }],
] as const)(
  'passes only contributed state to the wizard (feature installed: %s)',
  async (withRedirects, state) => {
    await renderBookmark('/launch', true, true, withRedirects);
    fireEvent.click(
      await screen.findByRole('link', { name: 'Launch old link' }),
    );
    expect(await getDestination()).toEqual({
      pathname: '/workflows/templates/team/controller',
      hash: '#step',
      search: '?keep=value',
      state,
    });
  },
  20_000,
);

it.each([
  ['/self-service/catalog-import', true, '/register'],
  ['/self-service/register', false, '/workflows/templates'],
])(
  'redirects %s with the host registration check',
  async (path, allowed, pathname) => {
    await renderBookmark(path, allowed);
    expect(await getDestination()).toMatchObject({ pathname });
  },
  20_000,
);

it('keeps the Catalog create permission on the legacy import link', async () => {
  await renderBookmark('/self-service/catalog-import', true, false);
  expect(await screen.findByText(/page not found/i)).toBeTruthy();
  expect(screen.queryByTestId('destination')).toBeNull();
});

describe.each(['/self-service/register', '/self-service/catalog-import'])(
  '%s with the default Scaffolder module',
  path => {
    it('redirects when Catalog create permission is allowed', async () => {
      await renderBookmark(path, 'default', true);
      expect(await getDestination()).toMatchObject({ pathname: '/register' });
    }, 20_000);

    it('blocks the redirect when Catalog create permission is denied', async () => {
      await renderBookmark(path, 'default', false);
      expect(await screen.findByText(/page not found/i)).toBeTruthy();
      expect(screen.queryByTestId('destination')).toBeNull();
    }, 20_000);
  },
);

it.each([
  ['/self-service/legacy-feature?keep=value#section', '?source=feature'],
  ['/self-service/catalog?feature=true#section', '?feature=true'],
])(
  'applies the contribution for %s',
  async (path, search) => {
    await renderBookmark(path, true, true, true);
    expect(await getDestination()).toMatchObject({
      pathname: '/register',
      search,
      hash: '#section',
    });
  },
  20_000,
);

it.each([
  '/self-service/missing-feature',
  '/self-service/same-page',
  '/self-service/relative-target',
  '/self-service/external-target',
])(
  'handles an unavailable or self-referencing contribution at %s',
  async path => {
    await renderBookmark(path, true, true, true);
    expect(await screen.findByText(/page not found/i)).toBeTruthy();
    expect(screen.queryByTestId('destination')).toBeNull();
  },
  20_000,
);
