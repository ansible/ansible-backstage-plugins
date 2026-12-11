import { useEffect, useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createFrontendModule,
  ApiBlueprint,
  useApi,
  PageBlueprint,
  PluginHeaderActionBlueprint,
} from '@backstage/frontend-plugin-api';
import portalScaffolderModule from './index';
import portalPlugin from '@ansible/portal-core/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  formFieldsApiRef,
  createFormField,
} from '@backstage/plugin-scaffolder-react/alpha';

it('renders Add template before Sync Now and opens Catalog Import', async () => {
  const template = {
    apiVersion: 'scaffolder.backstage.io/v1beta3',
    kind: 'Template',
    metadata: { name: 'example', title: 'Example template' },
    spec: { type: 'service', owner: 'group:default/platform' },
  };
  const syncNowModule = createFrontendModule({
    pluginId: 'scaffolder',
    extensions: [
      PluginHeaderActionBlueprint.make({
        name: 'aap-sync-now',
        params: { loader: async () => <button type="button">Sync Now</button> },
      }),
    ],
  });
  await renderTestApp({
    features: [
      catalogPlugin,
      catalogImportPlugin,
      scaffolderPlugin,
      syncNowModule,
      portalPlugin,
      portalScaffolderModule,
    ],
    initialRouteEntries: ['/create/templates'],
    config: {
      app: {
        baseUrl: 'http://localhost:3000',
        routes: {
          bindings: {
            'scaffolder.registerComponent':
              'portal.disabledScaffolderRegistration',
          },
        },
        extensions: [
          {
            'plugin-header-action:scaffolder/register-existing-component': true,
          },
          { 'page:catalog-import': { config: { path: '/register' } } },
        ],
      },
      backend: { baseUrl: 'http://localhost:7007' },
    },
    apis: [
      mockApis.permission(),
      [
        catalogApiRef,
        {
          getEntities: async () => ({ items: [template] }),
          getEntitiesByRefs: async () => ({ items: [] }),
          getEntityFacets: async () => ({ facets: {} }),
          queryEntities: async () => ({
            items: [],
            totalItems: 0,
            pageInfo: {},
          }),
          async *streamEntities() {
            yield [template];
          },
        },
      ],
    ],
  });

  // Wait for the stock Templates body before checking that its button is gone.
  await screen.findByText('Example template', {}, { timeout: 5_000 });
  const syncNow = await screen.findByRole('button', { name: 'Sync Now' });
  const toolbar = syncNow.closest<HTMLElement>(
    '.bui-PluginHeaderToolbarControls',
  )!;
  const register = await within(toolbar).findByRole('link', {
    name: 'Add template',
  });
  expect(
    screen.queryByRole('button', { name: 'Register Existing Component' }),
  ).toBeNull();
  expect(register.compareDocumentPosition(syncNow)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(register.getAttribute('href')).toBe('/register');

  fireEvent.click(register);
  expect(
    await screen.findByRole('button', { name: 'Analyze' }, { timeout: 5_000 }),
  ).toBeTruthy();
}, 10_000);

it('hides Add template when the host has no Templates sub-page', async () => {
  const customScaffolder = createFrontendPlugin({
    pluginId: 'scaffolder',
    extensions: [
      PageBlueprint.make({
        params: {
          path: '/create',
          loader: () => Promise.resolve(<h2>Custom Scaffolder page</h2>),
        },
      }),
    ],
  });
  await renderTestApp({
    features: [
      catalogPlugin,
      catalogImportPlugin,
      customScaffolder,
      portalScaffolderModule,
    ],
    initialRouteEntries: ['/create'],
    config: {
      app: {
        baseUrl: 'http://localhost:3000',
        extensions: [
          {
            'plugin-header-action:scaffolder/register-existing-component': true,
          },
        ],
      },
      backend: { baseUrl: 'http://localhost:7007' },
    },
    apis: [mockApis.permission()],
  });

  expect(
    await screen.findByRole(
      'heading',
      { name: 'Custom Scaffolder page' },
      { timeout: 5_000 },
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Add template' })).toBeNull();
}, 10_000);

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

function HostApiProbe() {
  const api = useApi(formFieldsApiRef);
  const [count, setCount] = useState<number>();
  useEffect(() => {
    void api.loadFormFields().then(fields => setCount(fields.length));
  }, [api]);
  return <div>Host field API: {count}</div>;
}

it.each(['before', 'after'])(
  'preserves a custom host API with Portal Core %s the override and no optional artifact',
  async order => {
    const loadFormFields = jest.fn(async () => [
      createFormField({
        name: 'HostOwnedField',
        component: () => <div>Host field</div>,
      }),
    ]);
    const customModule = createFrontendModule({
      pluginId: 'scaffolder',
      extensions: [
        ApiBlueprint.make({
          name: 'form-fields',
          params: define =>
            define({
              api: formFieldsApiRef,
              deps: {},
              factory: () => ({ loadFormFields }),
            }),
        }),
      ],
    });
    const probe = createFrontendPlugin({
      pluginId: 'upgrade-probe',
      extensions: [
        PageBlueprint.make({
          params: {
            path: '/upgrade-probe',
            loader: async () => <HostApiProbe />,
          },
        }),
      ],
    });
    // Represents an RHDH installation retaining Portal Core but omitting the
    // independently selectable validation artifact. Do not disable the shared API.
    await renderTestApp({
      features: [
        scaffolderPlugin,
        ...(order === 'before'
          ? [portalPlugin, customModule]
          : [customModule, portalPlugin]),
        probe,
      ],
      initialRouteEntries: ['/upgrade-probe'],
    });
    expect(await screen.findByText('Host field API: 1')).toBeTruthy();
    expect(loadFormFields).toHaveBeenCalledTimes(1);
  },
);
