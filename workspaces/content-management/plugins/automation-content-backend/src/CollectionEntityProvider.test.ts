/** @jest-environment node */
import { createHash } from 'node:crypto';
import type { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import {
  makeImage,
  MockRegistry,
  OCIClient,
  type FetchLike,
  type ImageManifest,
} from '@ansible/automation-content-common';
import { CollectionEntityProvider } from './CollectionEntityProvider';
import { OciCollectionSource } from './collectionSources';

jest.mock('@ansible/automation-content-common', () => ({
  ...jest.requireActual('@ansible/automation-content-common'),
  OCIClient: jest.fn(),
}));

const { OCIClient: RealOCIClient } = jest.requireActual<
  typeof import('@ansible/automation-content-common')
>('@ansible/automation-content-common');

function collection(
  annotations: Record<string, string> = {},
  readmeLayers: Array<{
    mediaType: string;
    digest: string;
    size: number;
    annotations?: Record<string, string>;
  }> = [],
  info: Record<string, unknown> = {
    namespace: 'demo',
    name: 'example',
    version: '1.0.0',
  },
) {
  const image = makeImage({ tag: '1.0.0' });
  const manifestBytes = Buffer.from(
    JSON.stringify({ collection_info: info, format: 1 }),
  );
  const manifestDigest = `sha256:${createHash('sha256')
    .update(manifestBytes)
    .digest('hex')}`;
  const manifestLayer = {
    mediaType: 'application/json',
    digest: manifestDigest,
    size: manifestBytes.length,
    annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
  };
  const manifest = {
    ...image.manifest,
    artifactType: 'application/vnd.ansible.collection.v1',
    annotations: {
      ...(readmeLayers.length > 0 ||
      annotations['org.opencontainers.image.readme'] === undefined
        ? { 'org.opencontainers.image.readme': 'README.md' }
        : {}),
      ...annotations,
    },
    layers: [
      ...(image.manifest as ImageManifest).layers,
      manifestLayer,
      ...readmeLayers,
    ],
  };
  // Bounded manifest reads verify served bytes against the image
  // digest, so the fixture must carry a digest matching the manifest JSON.
  const imageDigest = `sha256:${createHash('sha256')
    .update(Buffer.from(JSON.stringify(manifest)))
    .digest('hex')}`;

  return {
    ...image,
    digest: imageDigest,
    blobs: { [manifestDigest]: manifestBytes },
    manifest,
  };
}

async function connectProvider(registries: Record<string, FetchLike>) {
  jest
    .mocked(OCIClient)
    .mockImplementation(
      connection =>
        new RealOCIClient(connection, { fetch: registries[connection.name] }),
    );
  const connections = Object.keys(registries).map(name => ({
    name,
    url: `https://${name}.example`,
    auth: { type: 'anonymous' as const },
  }));
  const source = new OciCollectionSource(connections);
  const provider = new CollectionEntityProvider([source]);
  const applyMutation = jest
    .fn<
      ReturnType<EntityProviderConnection['applyMutation']>,
      Parameters<EntityProviderConnection['applyMutation']>
    >()
    .mockResolvedValue(undefined);
  await provider.connect({ applyMutation, refresh: jest.fn() });
  return [provider, applyMutation] as const;
}

describe('CollectionEntityProvider', () => {
  it('publishes a collection without optional tags or authors', async () => {
    const registry = new MockRegistry({
      catalogEnabled: true,
      repositories: { 'demo/example': [collection()] },
    });
    const [provider, applyMutation] = await connectProvider({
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
    ['repository listing', () => '/v2/_catalog?n=100', 'GET', null],
    ['tag listing', () => '/v2/demo/example/tags/list?n=100', 'GET', null],
    ['manifest HEAD', () => '/v2/demo/example/manifests/1.0.0', 'HEAD', null],
    ['manifest fetch', null, 'GET', null],
  ])(
    'retains previous snapshot when $label fails',
    async (_, pathFor, method, body) => {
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
      // The interrupt path must match the digest of the exact fixture this
      // test registers, so derive it from the image the registry serves.
      const path =
        pathFor === null
          ? `/v2/demo/example/manifests/${options.repositories['demo/example'][0].digest}`
          : pathFor();
      const healthy = new MockRegistry(options);
      const interrupted = new MockRegistry(options);
      let failScan = false;
      const [provider, applyMutation] = await connectProvider({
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

  it('skips digest and keeps snapshot complete when manifest bytes fail verification', async () => {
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
    const corrupt: FetchLike = (url, init) => {
      const requestUrl = new URL(url);
      if (
        requestUrl.pathname ===
          `/v2/demo/example/manifests/${options.repositories['demo/example'][0].digest}` &&
        (init?.method ?? 'GET') === 'GET'
      ) {
        // 200 OK but bytes do not match the verified digest.
        return Promise.resolve(new Response('{}'));
      }
      return healthy.fetch(url, init);
    };
    const [provider, applyMutation] = await connectProvider({
      healthy: corrupt,
    });
    await provider.run();
    // Corrupt manifest bytes: artifact skipped, scan complete, empty snapshot.
    expect(applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: [],
    });
  });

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
    const [provider, applyMutation] = await connectProvider({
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

  describe('README layer stamping', () => {
    const readmeLayer = {
      mediaType: 'text/markdown',
      digest: `sha256:${'b'.repeat(64)}`,
      size: 24,
      annotations: { 'org.opencontainers.image.title': 'README.md' },
    };

    it('stamps oci:// readme pointer for a verified single matching layer', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: { 'demo/example': [collection({}, [readmeLayer])] },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      expect(applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: [
          expect.objectContaining({
            entity: expect.objectContaining({
              spec: expect.objectContaining({
                collection_readme_url: `oci://${readmeLayer.digest}`,
              }),
            }),
          }),
        ],
      });
    });

    it('omits the pointer when no layer matches the declared readme path', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({ 'org.opencontainers.image.readme': 'DOCS.md' }, [
              readmeLayer,
            ]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();
      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });

    it('omits the pointer when two layers claim the readme title', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({}, [
              readmeLayer,
              { ...readmeLayer, digest: `sha256:${'c'.repeat(64)}` },
            ]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });

    it('omits the pointer when the readme layer exceeds the size ceiling', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({}, [{ ...readmeLayer, size: 1024 * 1024 + 1 }]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });

    it('omits the pointer when the layer media type is not renderable text', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({}, [
              { ...readmeLayer, mediaType: 'application/octet-stream' },
            ]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });

    it('omits the pointer when the layer digest is not a verified digest form', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({}, [{ ...readmeLayer, digest: 'not-a-digest' }]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });

    it('omits the pointer when the manifest declares no readme path', async () => {
      const registry = new MockRegistry({
        catalogEnabled: true,
        repositories: {
          'demo/example': [
            collection({ 'org.opencontainers.image.readme': '' }, [
              readmeLayer,
            ]),
          ],
        },
      });
      const [provider, applyMutation] = await connectProvider({
        primary: registry.fetch,
      });

      await provider.run();

      const entity = (
        jest.mocked(applyMutation).mock.calls[0][0] as {
          type: string;
          entities: Array<{ entity: { spec?: Record<string, unknown> } }>;
        }
      ).entities[0].entity;
      expect(entity.spec?.collection_readme_url).toBe('');
    });
  });
});
