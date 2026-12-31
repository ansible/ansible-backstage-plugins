/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { OCIClient } from './OCIClient';
import { readOciCollectionReadme } from './readme';
import { RegistryConnection } from './types';

const HOST = 'https://mock.registry';
const REPOSITORY = 'community/general';
const README_TEXT = '# Collection README\n\nRendered from an OCI layer.\n';

function connection(
  overrides: Partial<RegistryConnection> = {},
): RegistryConnection {
  return {
    name: 'mock',
    url: HOST,
    auth: { type: 'anonymous' },
    ...overrides,
  };
}

function readmeLayer(overrides: Record<string, unknown> = {}) {
  const bytes = Buffer.from(README_TEXT);
  const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  return {
    digest,
    size: bytes.length,
    mediaType: 'text/markdown',
    annotations: { 'org.opencontainers.image.title': 'README.md' },
    ...overrides,
  };
}

function collectionManifest(
  layers: unknown[],
  annotations: Record<string, string> = {},
) {
  const manifest = {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    artifactType: 'application/vnd.ansible.collection.v1',
    config: {
      mediaType: 'application/vnd.oci.empty.v1+json',
      digest: `sha256:${'c'.repeat(64)}`,
      size: 2,
    },
    layers,
    annotations: {
      'org.opencontainers.image.readme': 'README.md',
      ...annotations,
    },
  };
  const raw = JSON.stringify(manifest);
  return {
    manifest,
    digest: `sha256:${createHash('sha256').update(raw).digest('hex')}`,
    raw,
  };
}

function clientFor(serve: (path: string) => Response | undefined): OCIClient {
  const fetch = async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    const res = serve(path);
    if (res) return res;
    return new Response(null, { status: 404 });
  };
  return new OCIClient(connection(), { fetch: fetch as never });
}

describe('readOciCollectionReadme', () => {
  it('serves the titled README layer as text', async () => {
    const layer = readmeLayer();
    const { digest, raw } = collectionManifest([layer]);
    const blobBytes = Buffer.from(README_TEXT);

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: {
            'content-type': 'application/vnd.oci.image.manifest.v1+json',
            'docker-content-digest': digest,
          },
        });
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(blobBytes);
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toEqual({
      text: README_TEXT,
      mediaType: 'text/markdown',
    });
  });

  it('returns undefined when no layer matches the declared title', async () => {
    const layer = readmeLayer({
      annotations: { 'org.opencontainers.image.title': 'other.md' },
    });
    const { digest, raw } = collectionManifest([layer]);

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: { 'docker-content-digest': digest },
        });
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when two layers share the declared title', async () => {
    const a = readmeLayer();
    const b = readmeLayer();
    const { digest, raw } = collectionManifest([a, b]);

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: { 'docker-content-digest': digest },
        });
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the layer media type is not accepted text', async () => {
    const layer = readmeLayer({ mediaType: 'application/octet-stream' });
    const { digest, raw } = collectionManifest([layer]);

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: { 'docker-content-digest': digest },
        });
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the manifest is not a collection artifact', async () => {
    const layer = readmeLayer();
    const manifest = {
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      config: { digest: `sha256:${'c'.repeat(64)}`, size: 2 },
      layers: [layer],
      annotations: { 'org.opencontainers.image.readme': 'README.md' },
    };
    const raw = JSON.stringify(manifest);
    const digest = `sha256:${createHash('sha256').update(raw).digest('hex')}`;

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: { 'docker-content-digest': digest },
        });
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the blob is not valid UTF-8 text', async () => {
    const bytes = Buffer.from([0xff, 0xfe, 0x00, 0x01]);
    const digestOfBlob = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    const layer = readmeLayer({
      digest: digestOfBlob,
      size: bytes.length,
    });
    const { digest, raw } = collectionManifest([layer]);

    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return new Response(raw, {
          headers: { 'docker-content-digest': digest },
        });
      if (path === `/v2/${REPOSITORY}/blobs/${digestOfBlob}`)
        return new Response(bytes);
      return undefined;
    });

    await expect(
      readOciCollectionReadme(oci, { repository: REPOSITORY, digest }),
    ).resolves.toBeUndefined();
  });

  it('returns undefined for a tag reference instead of a verified digest', async () => {
    const oci = clientFor(() => new Response('{}'));
    await expect(
      readOciCollectionReadme(oci, {
        repository: REPOSITORY,
        digest: 'latest',
      }),
    ).resolves.toBeUndefined();
  });
});
