/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { OCIClient } from './OCIClient';
import { readCollectionManifest } from './collectionManifestReader';
import { RegistryVerificationError } from './types';
import type { RegistryConnection, Descriptor } from './types';

const HOST = 'https://mock.registry';
const REPOSITORY = 'ansible/mysql';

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

function sizeOctal(size: number): string {
  return `${size.toString(8).padStart(11, '0')  }\0`;
}

/** Build a tar header block for one member, without any data blocks. */
function tarHeader(
  filename: string,
  sizeField: string,
): Buffer {
  const header = Buffer.alloc(512);
  header.write(filename, 0, 100, 'utf8');
  header.write(sizeField, 124, 12, 'utf8');
  header.write('ustar\0', 257, 6, 'utf8');
  header.write('00', 263, 2, 'utf8');
  header.write('644', 100, 4, 'utf8');
  header.write('0', 108, 4, 'utf8');
  header.write('        ', 148, 8, 'utf8');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')  }\0 `, 148, 8, 'utf8');
  return header;
}

/** Build a complete tar archive containing one file. */
function tarWith(filename: string, contents: Buffer): Buffer {
  const header = tarHeader(filename, sizeOctal(contents.length));
  const data = Buffer.concat([
    header,
    contents,
    Buffer.alloc((512 - (contents.length % 512)) % 512),
  ]);
  return Buffer.concat([data, Buffer.alloc(1024)]);
}

/** A tar whose data section stops short of the size the header declares. */
function truncatedTar(filename: string, declaredSize: number): Buffer {
  return Buffer.concat([
    tarHeader(filename, sizeOctal(declaredSize)),
    Buffer.alloc(16),
  ]);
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

/** A client whose transport must never be called. */
function silentRefusingClient(): OCIClient {
  const fetch = async () => {
    throw new Error('must not fetch');
  };
  return new OCIClient(connection(), { fetch: fetch as never });
}

describe('readCollectionManifest edge cases', () => {
  it('returns undefined when the titled layer blob fails digest verification', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    // Same length as declared, different content: digest mismatch, not size.
    const other = Buffer.alloc(bytes.length, 1);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(other);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('throws when the titled layer blob GET fails after the descriptor validated', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const oci = clientFor(() => new Response(null, { status: 500 }));

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).rejects.toThrow('collection manifest layer unreadable');
  });

  it('skips a registry-push artifact whose sole layer digest is not an OCI digest', async () => {
    const tar = tarWith('ansible-mysql-5.2.1/MANIFEST.json', manifestBytes());
    const layer = layerFor(tar, { digest: 'not-a-digest' });
    const oci = silentRefusingClient();

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('skips a registry-push artifact whose sole layer exceeds the decompression cap', async () => {
    const tar = tarWith('ansible-mysql-5.2.1/MANIFEST.json', manifestBytes());
    const layer = layerFor(tar, {
      size: 64 * 1024 * 1024 + 1,
    });
    const oci = silentRefusingClient();

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the tarball layer blob fails digest verification', async () => {
    const tar = tarWith('ansible-mysql-5.2.1/MANIFEST.json', manifestBytes());
    const layer = layerFor(tar);
    // Same length as declared, different content: digest mismatch.
    const other = Buffer.alloc(tar.length, 1);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(other);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('throws when the tarball layer blob GET fails after the descriptor validated', async () => {
    const tar = tarWith('ansible-mysql-5.2.1/MANIFEST.json', manifestBytes());
    const layer = layerFor(tar);
    const oci = clientFor(() => new Response(null, { status: 500 }));

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).rejects.toThrow('collection tarball unreadable');
  });

  it('skips a tar whose member data is truncated relative to its header', async () => {
    // Header declares 4096 bytes of data; only 16 follow it.
    const tar = truncatedTar('MANIFEST.json', 4096);
    const layer = layerFor(tar);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('skips a tar whose member size field is not octal', async () => {
    // '9' is not an octal digit: the parsed size is NaN, not a number.
    const tar = Buffer.concat([
      tarHeader('MANIFEST.json', '99999999999'),
      Buffer.alloc(1024),
    ]);
    const layer = layerFor(tar);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('skips a tar that ends before a MANIFEST.json member is found', async () => {
    // One unrelated member, no end-of-archive marker: the scan loop
    // runs out of blocks without a match.
    const readme = Buffer.from('readme body');
    const header = tarHeader('README.md', sizeOctal(readme.length));
    const tar = Buffer.concat([
      header,
      readme,
      Buffer.alloc((512 - (readme.length % 512)) % 512),
    ]);
    const layer = layerFor(tar);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });

  it('extracts MANIFEST.json from a tar with an earlier unrelated member', async () => {
    const bytes = manifestBytes();
    const readme = Buffer.from('readme body');
    const readmeBlock = Buffer.concat([
      tarHeader('README.md', sizeOctal(readme.length)),
      readme,
      Buffer.alloc((512 - (readme.length % 512)) % 512),
    ]);
    const manifestBlock = tarWith(
      'ansible-mysql-5.2.1/MANIFEST.json',
      bytes,
    ).subarray(0, -1024);
    const tar = Buffer.concat([readmeBlock, manifestBlock, Buffer.alloc(1024)]);
    const layer = layerFor(tar);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(tar);
      return undefined;
    });

    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toEqual(COLLECTION_INFO);
  });

  it('skips a gzip layer whose payload is not valid gzip', async () => {
    // Gzip magic bytes followed by garbage: gunzipSync must reject it.
    const bytes = Buffer.from([0x1f, 0x8b, 0xff, 0xff, 0xff]);
    const layer = layerFor(bytes, {
      mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip',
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

  it('surfaces RegistryVerificationError class distinction on titled layers', async () => {
    const bytes = manifestBytes();
    const layer = layerFor(bytes, {
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    });
    const other = Buffer.alloc(bytes.length, 2);
    const oci = clientFor(path => {
      if (path === `/v2/${REPOSITORY}/blobs/${layer.digest}`)
        return new Response(other);
      return undefined;
    });

    // The reader swallows the verification error itself; assert the
    // underlying behaviour holds by re-driving the client directly.
    await expect(
      oci.getBlob(REPOSITORY, layer, { maxBytes: 4 * 1024 * 1024 }),
    ).rejects.toThrow(RegistryVerificationError);
    await expect(
      readCollectionManifest(oci, REPOSITORY, [layer]),
    ).resolves.toBeUndefined();
  });
});
