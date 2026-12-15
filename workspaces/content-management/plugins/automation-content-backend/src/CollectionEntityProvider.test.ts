/** @jest-environment node */
import { createHash } from 'node:crypto';
import type { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { ConfigReader } from '@backstage/config';
import {
  makeImage,
  MockRegistry,
  MediaTypes,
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

function collection(
  annotations: Record<string, string> = {},
  readmePath: string | null = 'README.md',
  readmeLayers = [
    {
      mediaType: 'text/markdown',
      digest: `sha256:${'b'.repeat(64)}`,
      size: 12,
      annotations: { 'org.opencontainers.image.title': 'README.md' },
    },
  ],
) {
  const image = makeImage({ tag: '1.0.0' });
  return {
    ...image,
    manifest: {
      ...image.manifest,
      artifactType: 'application/vnd.ansible.collection.v1',
      annotations: {
        'org.opencontainers.image.namespace': 'demo',
        'org.opencontainers.image.name': 'example',
        ...(readmePath === null
          ? {}
          : { 'org.opencontainers.image.readme': readmePath }),
        ...annotations,
      },
      layers: [
        ...('layers' in image.manifest ? image.manifest.layers : []),
        ...readmeLayers,
      ],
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
  it('publishes the unique declared README layer digest without blob requests', async () => {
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
              collection_readme_url: `oci://sha256:${'b'.repeat(64)}`,
            }),
          }),
        },
      ],
    });
    expect(
      registry.requests.some(request => request.path.includes('/blobs/')),
    ).toBe(false);
  });

  it('emits an annotated collection index in a full snapshot without README discovery', async () => {
    const image = collection();
    const manifest = {
      schemaVersion: 2,
      mediaType: MediaTypes.ociIndex,
      artifactType: 'application/vnd.ansible.collection.v1',
      annotations: {
        'org.opencontainers.image.namespace': 'demo',
        'org.opencontainers.image.name': 'example',
        'org.opencontainers.image.readme': 'README.md',
      },
      manifests: [
        {
          mediaType: MediaTypes.ociManifest,
          digest: image.digest,
          size: 1,
        },
      ],
    };
    const indexedCollection = {
      ...image,
      manifest,
      digest: `sha256:${createHash('sha256')
        .update(JSON.stringify(manifest))
        .digest('hex')}`,
    };
    const registry = new MockRegistry({
      catalogEnabled: true,
      repositories: { 'demo/example': [indexedCollection] },
    });
    const { provider, applyMutation } = await connectProvider({
      primary: registry.fetch,
    });

    await expect(provider.run()).resolves.toBeUndefined();

    expect(applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: [
        {
          locationKey: 'CollectionEntityProvider',
          entity: expect.objectContaining({
            spec: expect.objectContaining({
              collection_full_name: 'demo.example',
            }),
          }),
        },
      ],
    });
    const mutation = applyMutation.mock.calls[0][0];
    if (mutation.type !== 'full') throw new Error('Expected full mutation');
    expect(mutation.entities[0].entity.spec).not.toHaveProperty(
      'collection_readme_url',
    );
  });

  it.each([
    ['missing annotation', null, []],
    [
      'invalid digest',
      'README.md',
      [
        {
          mediaType: 'text/markdown',
          digest: 'invalid',
          size: 1,
          annotations: { 'org.opencontainers.image.title': 'README.md' },
        },
      ],
    ],
    [
      'ambiguous title',
      'README.md',
      [
        {
          mediaType: 'text/markdown',
          digest: `sha256:${'b'.repeat(64)}`,
          size: 1,
          annotations: { 'org.opencontainers.image.title': 'README.md' },
        },
        {
          mediaType: 'text/plain',
          digest: `sha256:${'c'.repeat(64)}`,
          size: 1,
          annotations: { 'org.opencontainers.image.title': 'README.md' },
        },
      ],
    ],
    [
      'non-text layer',
      'README.md',
      [
        {
          mediaType: 'application/octet-stream',
          digest: `sha256:${'b'.repeat(64)}`,
          size: 1,
          annotations: { 'org.opencontainers.image.title': 'README.md' },
        },
      ],
    ],
    [
      'oversized README layer',
      'README.md',
      [
        {
          mediaType: 'text/markdown',
          digest: `sha256:${'b'.repeat(64)}`,
          size: 1024 * 1024 + 1,
          annotations: { 'org.opencontainers.image.title': 'README.md' },
        },
      ],
    ],
  ])(
    'omits README pointer for %s and makes no blob requests',
    async (_, path, layers) => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [collection({}, path, layers)],
        },
      });
      const { provider, applyMutation } = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const mutation = applyMutation.mock.calls[0][0];
      if (mutation.type !== 'full') throw new Error('Expected full mutation');
      const entities = mutation.entities;
      expect(entities[0].entity.spec).not.toHaveProperty(
        'collection_readme_url',
      );
      expect(
        registry.requests.some(request => request.path.includes('/blobs/')),
      ).toBe(false);
    },
  );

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
