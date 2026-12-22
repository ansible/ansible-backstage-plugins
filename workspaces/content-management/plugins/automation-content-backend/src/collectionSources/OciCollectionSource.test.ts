/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { OciCollectionSource } from './OciCollectionSource';
import type { RegistryConnection } from '@ansible/automation-content-common';
import type { LoggerService } from '@backstage/backend-plugin-api';

const HOST = 'https://mock.registry';
const REPOSITORY = 'ansible/mysql';

const COLLECTION_INFO = {
  namespace: 'ansible',
  name: 'mysql',
  version: '5.2.1',
  description: 'MySQL collection',
  authors: ['Some One <some@example.com>'],
  license: ['GPL-3.0-or-Later'],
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

/** A LoggerService stand-in that stays quiet unless a test replaces it. */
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
 * Serve a registry with one collection artifact at one tag: the tagged
 * manifest, its MANIFEST.json layer blob. Tag listing and _catalog are
 * minimal but shaped like zot's responses.
 */
function registryFor(serve: (path: string) => Response | undefined) {
  const fetch = async (url: string | URL | Request) => {
    const full = new URL(String(url));
    const path = full.pathname;
    const res = serve(path);
    if (res) return res;
    return new Response(null, { status: 404 });
  };
  return { fetch: fetch as never };
}

function manifestResponse(raw: string, digest: string): Response {
  return new Response(raw, {
    headers: {
      'content-type': 'application/vnd.oci.image.manifest.v1+json',
      'docker-content-digest': digest,
    },
  });
}

describe('OciCollectionSource', () => {
  it('emits a collection entity with dependencies from MANIFEST.json', async () => {
    const manifestBytes = Buffer.from(
      JSON.stringify({ collection_info: COLLECTION_INFO, format: 1 }),
    );
    const manifestLayer = {
      digest: digestOf(manifestBytes),
      size: manifestBytes.length,
      mediaType: 'application/json',
      annotations: { 'org.opencontainers.image.title': 'MANIFEST.json' },
    };
    const tag = '5.2.1';
    const ociManifest = {
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      artifactType: 'application/vnd.ansible.collection.v1',
      config: { digest: digestOf('{}'), size: 2, mediaType: 'application/vnd.oci.empty.v1+json' },
      layers: [manifestLayer],
    };
    const raw = JSON.stringify(ociManifest);
    const digest = digestOf(raw);

    const source = new OciCollectionSource(
      [connection({ repositories: [REPOSITORY] })],
      silentLogger(),
    );
    const client = registryFor(path => {
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(JSON.stringify({ name: REPOSITORY, tags: [tag] }));
      if (path === `/v2/${REPOSITORY}/manifests/${tag}`)
        return manifestResponse(raw, digest);
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return manifestResponse(raw, digest);
      if (path === `/v2/${REPOSITORY}/blobs/${manifestLayer.digest}`)
        return new Response(manifestBytes);
      return undefined;
    });
    // Inject the fetch-backed client factory.
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(1);
    const [entity] = result.entities;
    expect(entity.spec?.type).toBe('ansible-collection');
    expect(entity.spec?.collection_dependencies).toEqual(
      COLLECTION_INFO.dependencies,
    );
    expect(entity.spec?.collection_namespace).toBe('ansible');
    expect(entity.spec?.collection_name).toBe('mysql');
    expect(entity.spec?.collection_version).toBe('5.2.1');
    expect(entity.metadata.annotations?.['ansible.com/digest']).toBe(digest);
    expect(
      entity.metadata.annotations?.['ansible.io/is-latest-version'],
    ).toBeUndefined();
  });

  it('skips an artifact without a readable MANIFEST.json layer', async () => {
    const tag = '1.0.0';
    const ociManifest = {
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      artifactType: 'application/vnd.ansible.collection.v1',
      config: { digest: digestOf('{}'), size: 2, mediaType: 'application/vnd.oci.empty.v1+json' },
      layers: [],
    };
    const raw = JSON.stringify(ociManifest);
    const digest = digestOf(raw);

    const source = new OciCollectionSource(
      [connection({ repositories: [REPOSITORY] })],
      silentLogger(),
    );
    const client = registryFor(path => {
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(JSON.stringify({ name: REPOSITORY, tags: [tag] }));
      if (path === `/v2/${REPOSITORY}/manifests/${tag}`)
        return manifestResponse(raw, digest);
      if (path === `/v2/${REPOSITORY}/manifests/${digest}`)
        return manifestResponse(raw, digest);
      return undefined;
    });
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(true);
    expect(result.entities).toHaveLength(0);
  });

  it('marks the scan incomplete when a repository scan fails', async () => {
    const source = new OciCollectionSource(
      [connection({ repositories: [REPOSITORY] })],
      silentLogger(),
    );
    const client = registryFor(path => {
      if (path === `/v2/${REPOSITORY}/tags/list`)
        return new Response(null, { status: 500 });
      return undefined;
    });
    (source as unknown as { clientFactory: unknown }).clientFactory = client;

    const result = await source.scan();
    expect(result.complete).toBe(false);
    expect(result.entities).toHaveLength(0);
  });
});
