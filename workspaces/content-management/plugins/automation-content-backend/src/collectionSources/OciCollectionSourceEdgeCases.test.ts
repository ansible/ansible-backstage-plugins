/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { OciCollectionSource } from './OciCollectionSource';
import type { RegistryConnection } from '@ansible/automation-content-common';
import type { LoggerService } from '@backstage/backend-plugin-api';

const HOST = 'https://mock.registry';

const COLLECTION_INFO = {
  namespace: 'ansible',
  name: 'mysql',
  version: '5.2.1',
  description: 'MySQL collection',
  authors: ['Some One <some@example.com>'],
  license: ['GPL-3.0-or-later'],
  tags: ['database', 'mysql'],
  dependencies: { 'community.general': '>=6.0.0' },
  readme: 'README.md',
  repository: 'https://github.com/ansible-collections/community.mysql',
};

function connection(
  overrides: Partial<RegistryConnection> = {},
): RegistryConnection {
  return {
    name: 'zot',
    url: HOST,
    auth: { type: 'anonymous' },
    ...overrides,
  };
}

function digestOf(bytes: Buffer | string): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** A LoggerService stand-in that records warn calls. */
function recordingLogger(): LoggerService & {
  warn: ReturnType<typeof jest.fn>;
} {
  const logger = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    child: () => logger,
  };
  return logger as unknown as LoggerService & {
    warn: ReturnType<typeof jest.fn>;
  };
}

/** A LoggerService stand-in that stays quiet. */
function silentLogger(): LoggerService {
  return {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    child: () => silentLogger(),
  } as unknown as LoggerService;
}

/**
 * Serve a registry: tag listing, manifest HEAD/GET, layer blobs.
 * Unhandled paths 404.
 */
function registryFor(serve: (path: string) => Response | undefined) {
  const requested: string[] = [];
  const fetch = async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    requested.push(path);
    const res = serve(path);
    if (res) return res;
    return new Response(null, { status: 404 });
  };
  return { fetch: fetch as never, requested };
}

function manifestResponse(raw: string, digest: string): Response {
  return new Response(raw, {
    headers: {
      'content-type': 'application/vnd.oci.image.manifest.v1+json',
      'docker-content-digest': digest,
    },
  });
}

/** A full collection artifact manifest: one MANIFEST.json layer. */
function collectionArtifact() {
  const manifestBytes = Buffer.from(
    JSON.stringify({ collection_info: COLLECTION_INFO, format: 1 }),
  );
  const layer = {
    digest: digestOf(manifestBytes),
    size: manifestBytes.length,
    mediaType: 'application/json',
    annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
  };
  const ociManifest = {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    artifactType: 'application/vnd.ansible.collection.v1',
    config: {
      digest: digestOf('{}'),
      size: 2,
      mediaType: 'application/vnd.oci.empty.v1+json',
    },
    layers: [layer],
  };
  const raw = JSON.stringify(ociManifest);
  return { manifestBytes, layer, ociManifest, raw, digest: digestOf(raw) };
}

/** Serve one repository hosting the given artifacts by tag. */
function serveRepository(opts: {
  repository: string;
  tags: string[];
  headDigestByTag: Record<string, string>;
  manifestByDigest: Record<
    string,
    { raw: string; digest: string; realDigest: string }
  >;
  blobByDigest?: Record<string, Buffer>;
}) {
  const artifact = collectionArtifact();
  const blobByDigest = opts.blobByDigest ?? {
    [artifact.layer.digest]: artifact.manifestBytes,
  };
  return (path: string): Response | undefined => {
    if (path === `/v2/${opts.repository}/tags/list`)
      return new Response(
        JSON.stringify({ name: opts.repository, tags: opts.tags }),
      );
    for (const [tag, digest] of Object.entries(opts.headDigestByTag)) {
      if (path === `/v2/${opts.repository}/manifests/${tag}`)
        return new Response(null, {
          status: 200,
          headers: { 'docker-content-digest': digest },
        });
    }
    for (const [digest, served] of Object.entries(opts.manifestByDigest)) {
      if (path === `/v2/${opts.repository}/manifests/${digest}`)
        // Serve bytes whose real digest may differ from the requested
        // one: bounded reads verify and throw RegistryVerificationError.
        return manifestResponse(served.raw, served.realDigest);
    }
    for (const [digest, bytes] of Object.entries(blobByDigest)) {
      if (path === `/v2/${opts.repository}/blobs/${digest}`)
        return new Response(bytes);
    }
    return undefined;
  };
}

describe('OciCollectionSource edge cases', () => {
  it('returns an empty complete scan with no registries configured', async () => {
    const source = new OciCollectionSource([], silentLogger());
    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('marks the scan incomplete when discovery exceeds the repository cap', async () => {
    // No explicit repositories: discovery walks _catalog, which lists
    // more than the cap, so resolveRepositories throws and the
    // registry loop marks the scan incomplete.
    const fetch = async (url: string | URL | Request) => {
      const path = new URL(String(url)).pathname;
      if (path === '/v2/') return new Response(null);
      if (path === '/v2/_catalog') {
        const repositories = Array.from(
          { length: 10_001 },
          (_, i) => `r${i}`,
        );
        return new Response(JSON.stringify({ repositories }), {
          status: 200,
          headers: {
            'content-type': 'application/json',
            // Force exactly one page: no Link header means no walk.
          },
        });
      }
      return new Response(null, { status: 404 });
    };

    const logger = recordingLogger();
    const source = new OciCollectionSource([connection()], logger);
    (source as unknown as { clientFactory: unknown }).clientFactory = {
      fetch: fetch as never,
    };

    const result = await source.scan();
    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
    const warnCalls = logger.warn.mock.calls.flat() as string[];
    expect(
      warnCalls.some(message =>
        String(message).includes('exceeded 10000 repositories'),
      ),
    ).toBe(true);
  });

  it('marks the scan incomplete when a repository exceeds the tag cap', async () => {
    // 20,001 tags: the cap throws before the 20,001st HEAD is issued.
    const tags = Array.from(
      { length: 20_001 },
      (_, i) => `v${(i + 1).toString(36)}`,
    );
    const fakeDigest = `sha256:${'a'.repeat(64)}`;
    let headRequests = 0;
    const fetch = async (url: string | URL | Request) => {
      const path = new URL(String(url)).pathname;
      if (path === '/v2/ansible/mysql/tags/list')
        return new Response(
          JSON.stringify({ name: 'ansible/mysql', tags }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      if (path.startsWith('/v2/ansible/mysql/manifests/')) {
        // A valid HEAD answer per tag: the walk must reach the 20,001st
        // tag, where the cap fires before its HEAD is issued.
        headRequests += 1;
        return new Response(null, {
          status: 200,
          headers: { 'docker-content-digest': fakeDigest },
        });
      }
      return new Response(null, { status: 404 });
    };

    const logger = recordingLogger();
    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      logger,
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = {
      fetch: fetch as never,
    };

    const result = await source.scan();
    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
    const warnCalls = logger.warn.mock.calls.flat() as string[];
    expect(
      warnCalls.some(message =>
        /exceeded .?20000/.test(String(message)),
      ),
    ).toBe(true);
    // Exactly MAX_DISCOVERY_TAGS_PER_REPO HEADs: the 20,001st tag
    // must fail before its HEAD request is issued.
    expect(headRequests).toBe(20_000);
  });

  it('skips a corrupt-digest manifest and keeps the scan complete', async () => {
    const good = collectionArtifact();
    // A second manifest whose served bytes do not hash to its descriptor.
    // Structurally valid collection artifact (different version)
    // whose bytes hash to badDigest, not the requested D_bad.
    // Only the bounded-read digest check can skip it: parsing,
    // artifactType, or digest-header checks alone would emit a
    // second entity and fail this test.
    const altInfo = { ...COLLECTION_INFO, version: '9.9.9' };
    const altManifestBytes = Buffer.from(
      JSON.stringify({ collection_info: altInfo, format: 1 }),
    );
    const altLayer = {
      digest: digestOf(altManifestBytes),
      size: altManifestBytes.length,
      mediaType: 'application/json',
      annotations: {
        'org.opencontainers.image.title': 'MANIFEST.json',
      },
    };
    const badBytes = Buffer.from(
      JSON.stringify({ ...good.ociManifest, layers: [altLayer] }),
    );
      const D_bad = digestOf(Buffer.from('corrupt-payload'));

    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      silentLogger(),
    );
    const client = registryFor(
      serveRepository({
        repository: 'ansible/mysql',
        tags: ['bad-tag', 'good-tag'],
        headDigestByTag: { 'bad-tag': D_bad, 'good-tag': good.digest },
        manifestByDigest: {
          // Bytes hash to badDigest, not D_bad: verification fails.
          [D_bad]: {
            raw: badBytes.toString(),
            digest: D_bad,
            realDigest: D_bad,
          },
          [good.digest]: {
            raw: good.raw,
            digest: good.digest,
            realDigest: good.digest,
          },
        },
        blobByDigest: {
          [good.layer.digest]: good.manifestBytes,
          [altLayer.digest]: altManifestBytes,
        },
      }),
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0]?.spec?.collection_version).toBe('5.2.1');
  });

  it('skips an artifact whose artifactType is not a collection', async () => {
    const good = collectionArtifact();
    const other = {
      ...good.ociManifest,
      artifactType: 'application/vnd.some.other',
    };
    const raw = JSON.stringify(other);
    const digest = digestOf(raw);

    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      silentLogger(),
    );
    const client = registryFor(
      serveRepository({
        repository: 'ansible/mysql',
        tags: ['1.0.0'],
        headDigestByTag: { '1.0.0': digest },
        manifestByDigest: {
          [digest]: { raw, digest, realDigest: digest },
        },
      }),
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('skips a digest whose served manifest reports a different digest', async () => {
    const good = collectionArtifact();
    // The bounded GET verifies the body hashes to the requested digest,
    // but the registry reports a different docker-content-digest: the
    // artifact's digest does not match the one the scan resolved.
    const otherDigest = digestOf(Buffer.from('some-other-bytes'));

    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      silentLogger(),
    );
    const client = registryFor(
      serveRepository({
        repository: 'ansible/mysql',
        tags: ['5.2.1'],
        headDigestByTag: { '5.2.1': good.digest },
        manifestByDigest: {
          [good.digest]: {
            raw: good.raw,
            digest: good.digest,
            realDigest: otherDigest,
          },
        },
      }),
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('skips a collection digest that resolves to an image index', async () => {
    const index = {
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [
        {
          digest: digestOf('child'),
          size: 2,
          mediaType: 'application/vnd.oci.image.manifest.v1+json',
        },
      ],
    };
    const raw = JSON.stringify(index);
    const digest = digestOf(raw);

    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      silentLogger(),
    );
    const client = registryFor(
      serveRepository({
        repository: 'ansible/mysql',
        tags: ['5.2.1'],
        headDigestByTag: { '5.2.1': digest },
        manifestByDigest: {
          [digest]: { raw, digest, realDigest: digest },
        },
      }),
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('drops duplicate entity refs across mirrored repositories', async () => {
    const artifact = collectionArtifact();

    // Both repositories serve the same artifact bytes. Digests are
    // computed from the same raw manifest, so both repos register the
    // same collection and the entity refs collide.
    const serveRepo = (repository: string) =>
      serveRepository({
        repository,
        tags: ['5.2.1'],
        headDigestByTag: { '5.2.1': artifact.digest },
        manifestByDigest: {
          [artifact.digest]: {
            raw: artifact.raw,
            digest: artifact.digest,
            realDigest: artifact.digest,
          },
        },
      });

    const logger = recordingLogger();
    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql', 'mirror/mysql'] })],
      logger,
    );

    const requested: string[] = [];
    const fetch = async (url: string | URL | Request) => {
      const path = new URL(String(url)).pathname;
      requested.push(path);
      const repo = path.startsWith('/v2/ansible/mysql/')
        ? 'ansible/mysql'
        : 'mirror/mysql';
      const serve = serveRepo(repo);
      const res = serve(path);
      if (res) return res;
      return new Response(null, { status: 404 });
    };
    (source as unknown as { clientFactory: unknown }).clientFactory = {
      fetch: fetch as never,
    };

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    const warnCalls = logger.warn.mock.calls.flat() as string[];
    expect(
      warnCalls.some(message => String(message).includes('duplicate')),
    ).toBe(true);
      expect(requested.some(p => p.startsWith('/v2/ansible/mysql/'))).toBe(true);
      expect(requested.some(p => p.startsWith('/v2/mirror/mysql/'))).toBe(true);
  });

  it('never resolves attachment tags to manifests', async () => {
    const artifact = collectionArtifact();
    const sigTag = `sha256-${artifact.digest.slice('sha256:'.length)}.sig`;

    const source = new OciCollectionSource(
      [connection({ repositories: ['ansible/mysql'] })],
      silentLogger(),
    );
    const client = registryFor(
      serveRepository({
        repository: 'ansible/mysql',
        tags: ['5.2.1', sigTag],
        headDigestByTag: { '5.2.1': artifact.digest },
        manifestByDigest: {
          [artifact.digest]: {
            raw: artifact.raw,
            digest: artifact.digest,
            realDigest: artifact.digest,
          },
        },
      }),
    );
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    expect(
      client.requested.some(
        path => path === `/v2/ansible/mysql/manifests/${sigTag}`,
      ),
    ).toBe(false);
  });
});
