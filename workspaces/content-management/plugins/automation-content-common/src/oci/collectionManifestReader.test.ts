/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { OCIClient } from './OCIClient';
import { readCollectionManifest } from './collectionManifestReader';
import type { RegistryConnection, Descriptor } from './types';

const HOST = 'https://mock.registry';
const REPOSITORY = 'ansible/mysql';

/** A real-world style collection_info with dependencies. */
const COLLECTION_INFO = {
  namespace: 'ansible',
  name: 'mysql',
  version: '5.2.1',
  description: 'MySQL collection',
  authors: ['Some One <some@example.com>'],
  license: ['GPL-3.0-or-later'],
  tags: ['database', 'mysql'],
  dependencies: {
    'community.general': '>=6.0.0',
    'ansible.posix': '*',
  },
  readme: 'README.md',
  repository: 'https://github.com/ansible-collections/community.mysql',
};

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

function manifestBytes(): Buffer {
  return Buffer.from(
    JSON.stringify({
      collection_info: COLLECTION_INFO,
      file_version: '1.0.0',
      format: 1,
    }),
  );
}

/** Build a tar archive containing one file. */
function tarWith(filename: string, contents: Buffer): Buffer {
  const header = Buffer.alloc(512);
  header.write(filename, 0, 100, 'utf8');
  header.write(sizeOctal(contents.length), 124, 12, 'utf8');
  header.write('ustar\0', 257, 6, 'utf8');
  header.write('00', 263, 2, 'utf8');
  header.write('644', 100, 4, 'utf8');
  header.write('0', 108, 4, 'utf8');
  // checksum: spaces then computed
  header.write('        ', 148, 8, 'utf8');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')  }\0 `, 148, 8, 'utf8');

  const data = Buffer.concat([
    header,
    contents,
    Buffer.alloc((512 - (contents.length % 512)) % 512),
  ]);
  return Buffer.concat([data, Buffer.alloc(1024)]);
}

function sizeOctal(size: number): string {
  return `${size.toString(8).padStart(11, '0')  }\0`;
}

function layerFor(
  bytes: Buffer,
  overrides: Partial<Descriptor> = {},
): Descriptor {
  return {
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
    size: bytes.length,
    mediaType: 'application/vnd.oci.image.layer.v1.tar',
    ...overrides,
  };
}

function clientFor(
  serve: (path: string) => Response | undefined,
): OCIClient {
  const fetch = async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    const res = serve(path);
    if (res) return res;
    return new Response(null, { status: 404 });
  };
  return new OCIClient(connection(), { fetch: fetch as never });
}

describe('readCollectionManifest', () => {
  it('reads collection_info and dependencies from a titled JSON layer', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(bytes);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('reads the manifest from the collection manifest media type when untitled', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/vnd.ansible.collection.manifest.v1+json',
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(bytes);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('extracts MANIFEST.json from a tar layer', async () => {
    const bytes = manifestBytes();
    const tar = tarWith('MANIFEST.json', bytes);
    const layer = layerFor(tar, {
      mediaType: 'application/vnd.oci.image.layer.v1.tar',
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('extracts MANIFEST.json from a gzipped tar layer', async () => {
    const bytes = manifestBytes();
    const tar = tarWith('MANIFEST.json', bytes);
    const gz = gzipSync(tar);
    const layer = layerFor(gz, {
      mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip',
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(gz);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('extracts MANIFEST.json from a tarball wrapping the whole collection', async () => {
    const bytes = manifestBytes();
    // Registry-push style: the tar member lives under a directory prefix.
    const tar = tarWith('ansible-mysql-5.2.1/MANIFEST.json', bytes);
    const layer = layerFor(tar, {
      mediaType: 'application/vnd.oci.image.layer.v1.tar',
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('returns undefined when no layer is the manifest', async () => {
    const bytes = Buffer.from('not a manifest');
    const layer = layerFor(bytes, {
      mediaType: 'application/octet-stream',
      annotations: { 'org.opencontainers.image.title': 'README.md' },
    });
    const oci = clientFor(() => new Response(null));

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the manifest is malformed JSON', async () => {
    const bytes = Buffer.from('{ not json');
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(bytes);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when collection_info is missing required fields', async () => {
    const bytes = Buffer.from(
      JSON.stringify({ collection_info: { namespace: 'ansible' }, format: 1 }),
    );
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(bytes);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the declared size exceeds the bound', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
      size: 5 * 1024 * 1024,
    });
    const oci = clientFor(() => {
      throw new Error('must not fetch');
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the descriptor size is absent', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const { size: _size, ...noSize } = layer;
    const oci = clientFor(() => {
      throw new Error('must not fetch');
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [noSize as Descriptor]),
    ).resolves.toBeUndefined();
  });

  it('throws when the blob GET fails after the descriptor validated', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const oci = clientFor(() => new Response(null, { status: 500 }));

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).rejects.toThrow();
  });
});
