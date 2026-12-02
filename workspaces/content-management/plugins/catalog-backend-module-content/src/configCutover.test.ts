/**
 * @jest-environment node
 */
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import {
  PortalCatalogStatusSources,
  portalCatalogStatusSourcesServiceRef,
} from '@ansible/portal-plugin-node';
import { catalogModuleContent } from './module';
import { contentCatalogRegistration } from './contentCatalogRegistration';

it('allows the split content module with leftover legacy configuration', async () => {
  const statusSources = new PortalCatalogStatusSources();
  const createProviders = jest
    .spyOn(contentCatalogRegistration, 'createProviders')
    .mockResolvedValue({
      pahCollectionProviders: [],
      ansibleGitContentsProviders: [],
    });
  const backend = await startTestBackend({
    features: [
      catalogPlugin,
      catalogModuleContent,
      createServiceFactory({
        service: portalCatalogStatusSourcesServiceRef,
        deps: {},
        factory: () => statusSources,
      }),
      mockServices.rootConfig.factory({
        data: {
          catalog: {
            providers: { content: { development: {} }, rhaap: { legacy: {} } },
          },
        },
      }),
    ],
  });
  try {
    expect(createProviders).toHaveBeenCalled();
    const contentStatus = statusSources.get('content.catalog-sync');
    expect(contentStatus.isReady()).toBe(true);
    expect(contentStatus.getStatus()).toEqual({
      syncInProgress: false,
      providers: [],
    });
  } finally {
    await backend.stop();
    createProviders.mockRestore();
  }
});
