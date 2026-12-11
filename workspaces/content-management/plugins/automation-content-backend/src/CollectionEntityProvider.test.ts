/** @jest-environment node */
import type { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { ConfigReader } from '@backstage/config';
import {
  makeImage,
  MockRegistry,
  OCIClient,
  type FetchLike,
} from '@ansible/automation-content-common';
import { CollectionEntityProvider } from './CollectionEntityProvider';

jest.mock('@ansible/automation-content-common', () => ({
  ...jest.requireActual('@ansible/automation-content-common'),
  OCIClient: jest.fn(),
}));

const { OCIClient: RealOCIClient } = jest.requireActual<
  typeof import('@ansible/automation-content-common')
>('@ansible/automation-content-common');

function collection(annotations: Record<string, string> = {}) {
  const image = makeImage({ tag: '1.0.0' });
  return {
    ...image,
    manifest: {
      ...image.manifest,
      artifactType: 'application/vnd.ansible.collection.v1',
      annotations: {
        'org.opencontainers.image.namespace': 'demo',
        'org.opencontainers.image.name': 'example',
        ...annotations,
      },
    },
  };
}

async function connectProvider(registries: Record<string, FetchLike>) {
  jest
    .mocked(OCIClient)
    .mockImplementation(
      connection =>
        new RealOCIClient(connection, { fetch: registries[connection.name] }),
    );
  const provider = new CollectionEntityProvider(
    new ConfigReader({
      catalog: {
        providers: {
          automationContent: {
            registries: Object.keys(registries).map(name => ({
              name,
              url: `https://${name}.example`,
            })),
          },
        },
      },
    }),
  );
  const applyMutation = jest
    .fn<
      ReturnType<EntityProviderConnection['applyMutation']>,
      Parameters<EntityProviderConnection['applyMutation']>
    >()
    .mockResolvedValue(undefined);
  await provider.connect({ applyMutation, refresh: jest.fn() });
  return { provider, applyMutation };
}

describe('CollectionEntityProvider', () => {
  it('publishes a collection without optional tags or authors', async () => {
    const registry = new MockRegistry({
      catalogEnabled: true,
      repositories: { 'demo/example': [collection()] },
    });
    const { provider, applyMutation } = await connectProvider({
      primary: registry.fetch,
    });

    await provider.run();

    expect(applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: [
        {
          locationKey: 'CollectionEntityProvider',
          entity: expect.objectContaining({
            spec: expect.objectContaining({
              collection_full_name: 'demo.example',
              collection_tags: [],
              collection_authors: [],
            }),
          }),
        },
      ],
    });
  });

  it.each([
    ['repository listing', '/v2/_catalog?n=100', 'GET', null],
    ['tag listing', '/v2/demo/example/tags/list?n=100', 'GET', null],
    ['manifest HEAD', '/v2/demo/example/manifests/1.0.0', 'HEAD', null],
    [
      'manifest fetch',
      `/v2/demo/example/manifests/${collection().digest}`,
      'GET',
      null,
    ],
    [
      'manifest validation',
      `/v2/demo/example/manifests/${collection().digest}`,
      'GET',
      '{}',
    ],
  ])(
    'retains the previous snapshot when %s fails',
    async (_, path, method, body) => {
      const options = {
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({
              'org.opencontainers.image.tags': 'demo,networking',
              'org.opencontainers.image.authors': 'Example',
            }),
          ],
        },
      };
      const healthy = new MockRegistry(options);
      const interrupted = new MockRegistry(options);
      let failScan = false;
      const { provider, applyMutation } = await connectProvider({
        healthy: healthy.fetch,
        interrupted: (url, init) => {
          const requestUrl = new URL(url);
          if (
            failScan &&
            requestUrl.pathname + requestUrl.search === path &&
            (init?.method ?? 'GET') === method
          ) {
            return Promise.resolve(
              body === null
                ? new Response(null, { status: 503 })
                : new Response(body),
            );
          }
          return interrupted.fetch(url, init);
        },
      });
      await provider.run();
      expect(applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: [expect.any(Object), expect.any(Object)],
      });

      failScan = true;
      await expect(provider.run()).rejects.toThrow(
        'Collection entity scan incomplete; catalog snapshot unchanged',
      );
      expect(applyMutation).toHaveBeenCalledTimes(1);
    },
  );

  it('clears the previous snapshot after a successful empty inventory', async () => {
    const repositories = {
      'demo/example': [
        collection({
          'org.opencontainers.image.tags': 'demo',
          'org.opencontainers.image.authors': 'Example',
        }),
      ],
    };
    const populated = new MockRegistry({ catalogEnabled: true, repositories });
    const empty = new MockRegistry({ catalogEnabled: true, repositories: {} });
    let registry = populated;
    const { provider, applyMutation } = await connectProvider({
      primary: (url, init) => registry.fetch(url, init),
    });
    await provider.run();
    expect(applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: [expect.any(Object)],
    });

    registry = empty;
    await provider.run();

    expect(applyMutation).toHaveBeenCalledTimes(2);
    expect(applyMutation).toHaveBeenLastCalledWith({
      type: 'full',
      entities: [],
    });
  });
});
