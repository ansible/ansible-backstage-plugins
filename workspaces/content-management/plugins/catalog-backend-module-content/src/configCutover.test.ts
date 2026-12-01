/**
 * @jest-environment node
 */
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { catalogModuleContent } from './module';
import { contentCatalogRegistration } from './contentCatalogRegistration';

it('allows the split content module with leftover legacy configuration', async () => {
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
  } finally {
    await backend.stop();
    createProviders.mockRestore();
  }
});
