import { fireEvent, screen } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import { Link, useLocation } from 'react-router-dom';
import { SWRConfig } from 'swr';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { createPortalScaffolderModule } from './index';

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
const eeDefinitions = createRouteRef();
const controllerTemplates = createRouteRef();
const content = createFrontendPlugin({
  pluginId: 'automation-content',
  routes: { eeDefinitions, controllerTemplates },
  extensions: [
    PageBlueprint.make({
      name: 'definitions',
      params: {
        path: '/environments/definitions',
        routeRef: eeDefinitions,
        title: 'Definitions',
        loader: async () => <Destination />,
      },
    }),
    PageBlueprint.make({
      name: 'controllers',
      params: {
        path: '/environments/use-in-controller',
        routeRef: controllerTemplates,
        title: 'Controller templates',
        loader: async () => <Destination />,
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

async function renderBookmark(path: string, allowed = true, canCreate = true) {
  await renderTestApp({
    features: [
      isolatePermissions,
      scaffolder,
      catalogImport,
      content,
      launcher,
      createPortalScaffolderModule({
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

it('keeps only the Controller handoff values in the native wizard and preserves bookmark context', async () => {
  await renderBookmark('/launch');
  fireEvent.click(await screen.findByRole('link', { name: 'Launch old link' }));
  const dest = await getDestination();
  expect(dest).toMatchObject({
    pathname: '/workflows/templates/team/controller',
    hash: '#step',
    state: {
      controllerRepository: { registry: 'hub', repository: 'team/image' },
    },
  });
  expect(Object.fromEntries(new URLSearchParams(dest.search))).toEqual({
    keep: 'value',
    formData: JSON.stringify({ name: 'example', image: 'image:latest' }),
  });
}, 20_000);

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

it.each([
  [
    '/self-service/ee/catalog?keep=value#definitions',
    '/environments/definitions',
    '?keep=value',
    '#definitions',
  ],
  [
    '/self-service/catalog/network-ee?keep=value#build',
    '/environments/definitions/network-ee',
    '?keep=value',
    '#build',
  ],
  [
    '/self-service/catalog?create=use-in-controller&eeName=network-ee#pick',
    '/environments/use-in-controller',
    '?create=use-in-controller&eeName=network-ee',
    '#pick',
  ],
  [
    '/self-service/ee/create?filters%5Btype%5D=execution-environment&keep=value#create',
    '/workflows/templates',
    '?keep=value&filters%5Bkind%5D=template&filters%5Btags%5D=execution-environment',
    '#create',
  ],
])(
  'redirects %s with its bookmark context',
  async (path, pathname, search, hash) => {
    await renderBookmark(path);
    expect(await getDestination()).toMatchObject({ pathname, search, hash });
  },
  20_000,
);
