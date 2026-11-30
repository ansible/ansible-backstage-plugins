import { ApiFactoryRegistry, ApiResolver } from '@backstage/core-app-api';
import { configApiRef, createApiFactory } from '@backstage/core-plugin-api';
import { mockApis } from '@backstage/frontend-test-utils';
import { gitRepositoriesExtensionsApiFactory } from '@ansible/plugin-backstage-apme';
import { gitRepositoriesExtensionsApiRef } from '@ansible/plugin-automation-content/gitRepositoriesExtensions';

function resolveCatalogApi(enabled: boolean) {
  const factories = new ApiFactoryRegistry();
  factories.register(
    'app',
    createApiFactory({
      api: configApiRef,
      deps: {},
      factory: () =>
        mockApis.config({
          data: {
            ansible: {
              apme: { enabled, baseUrl: 'https://apme.example.test' },
            },
          },
        }),
    }),
  );
  factories.register('app', gitRepositoriesExtensionsApiFactory);
  return new ApiResolver(factories).get(gitRepositoriesExtensionsApiRef);
}

it('resolves APME legacy contributions through the content-owned API ID', () => {
  const api = resolveCatalogApi(true)!;
  expect(api.getPageTabs().map(tab => tab.id)).toEqual([
    'quality',
    'quality-settings',
  ]);
  expect(api.getCatalogColumns().map(column => column.id)).toEqual([
    'violations',
  ]);
  expect(api.getDetailTabs().map(tab => tab.id)).toEqual([
    'quality',
    'quality-activity',
    'dependencies',
  ]);
});

it('keeps the existing empty legacy contribution defaults when APME is disabled', () => {
  const api = resolveCatalogApi(false)!;
  for (const method of [
    'getPageTabs',
    'getPageHeaderActions',
    'getDetailTabs',
    'getDetailOverviewSlots',
    'getDetailHeaderMenuItems',
    'getDetailOverlays',
    'getCatalogOverlays',
    'getCatalogRowSlots',
    'getCatalogRowMenuItems',
    'getCatalogColumns',
  ] as const) {
    expect(api[method]()).toEqual([]);
  }
});
