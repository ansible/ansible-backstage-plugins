import { screen } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import portalPlugin from '@ansible/portal-core/alpha';
import {
  createPortalCatalogImportModule,
  createPortalScaffolderModule,
} from './index';

const nativePageWait = { timeout: 10_000 };

const template = {
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name: 'example', title: 'Example template' },
  spec: { type: 'service', owner: 'group:default/platform' },
};

async function renderRegistration(
  path: string,
  allowed: boolean,
  loading = false,
  scaffolderPath = '/create',
) {
  const useRegistrationAccess = () => ({ allowed, loading });
  await renderTestApp({
    features: [
      portalPlugin,
      catalogPlugin,
      catalogImportPlugin,
      scaffolderPlugin,
      createPortalScaffolderModule({ useRegistrationAccess }),
      createPortalCatalogImportModule({ useRegistrationAccess }),
    ],
    initialRouteEntries: [path],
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
          { 'page:scaffolder': { config: { path: scaffolderPath } } },
          {
            'plugin-header-action:scaffolder/register-existing-component': true,
          },
          { 'page:catalog-import': { config: { path: '/register' } } },
          { 'sub-page:scaffolder/templates': { config: { path: '/library' } } },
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
          async *streamEntities() {
            yield [template];
          },
        },
      ],
    ],
  });
}

it('hides Add template if the host denies registration access despite create permission', async () => {
  await renderRegistration('/create/library', false);
  expect(
    await screen.findByText('Example template', {}, nativePageWait),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Add template' })).toBeNull();
}, 30_000);

it.each(['/create', '/workflows'])(
  'returns direct Catalog Import visitors denied by the host to Templates under %s',
  async scaffolderPath => {
    await renderRegistration('/register', false, false, scaffolderPath);
    expect(
      await screen.findByText('Example template', {}, nativePageWait),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
  },
  30_000,
);

it('renders the stock Catalog Import page for an authorized visitor', async () => {
  await renderRegistration('/register', true);
  expect(
    await screen.findByRole('button', { name: 'Analyze' }, nativePageWait),
  ).toBeTruthy();
}, 30_000);

it('keeps Catalog Import hidden while registration access is loading', async () => {
  await renderRegistration('/register', false, true);
  expect(await screen.findByRole('progressbar')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
  expect(screen.queryByText('Example template')).toBeNull();
}, 10_000);
