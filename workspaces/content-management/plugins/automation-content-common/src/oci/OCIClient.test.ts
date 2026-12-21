/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { OCIClient, nextLink, type FetchLike } from './OCIClient';
import { CredentialRedactor } from '../security/CredentialRedactor';
import {
  ImageManifest,
  MediaTypes,
  RegistryConnection,
  isOciAttachmentTag,
  isOciImageConfig,
  isOciManifest,
} from './types';
import {
  MockRegistry,
  makeImage,
  makeLabelledImage,
} from '../testing/MockRegistry';
import { fakeRegistryCredentials } from '../testing/fakeCredentials';

const HOST = 'https://mock.registry';
const FAKE_CREDENTIALS = fakeRegistryCredentials();
const FAKE_REGISTRY_PASSWORD = FAKE_CREDENTIALS.password;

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

function clientFor(registry: MockRegistry, conn = connection()): OCIClient {
  return new OCIClient(conn, { fetch: registry.fetch });
}

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), init);
}

describe('nextLink', () => {
  it('extracts a rel="next" target', () => {
    expect(nextLink('</v2/x/tags/list?n=2&last=b>; rel="next"')).toBe(
      '/v2/x/tags/list?n=2&last=b',
    );
  });

  it('tolerates an unquoted rel and multiple links', () => {
    expect(nextLink('</a>; rel=prev, </b>; rel=next')).toBe('/b');
  });

  it('returns undefined when absent', () => {
    expect(nextLink(null)).toBeUndefined();
    expect(nextLink('</a>; rel="prev"')).toBeUndefined();
  });
});

describe('OCIClient.parseChallenge', () => {
  it('parses a bearer challenge', () => {
    const challenge = OCIClient.parseChallenge(
      'Bearer realm="https://auth.docker.io/token",service="registry.docker.io",scope="repository:library/nginx:pull"',
    );
    expect(challenge).toEqual({
      realm: 'https://auth.docker.io/token',
      service: 'registry.docker.io',
      scope: 'repository:library/nginx:pull',
    });
  });

  it('ignores non-bearer schemes', () => {
    expect(OCIClient.parseChallenge('Basic realm="x"')).toBeUndefined();
  });
});

describe('authentication', () => {
  it('preserves the original 401 body when token exchange fails', async () => {
    const body = 'registry authentication failed';
    const client = new OCIClient(connection(), {
      fetch: async url =>
        url.includes('/token')
          ? new Response('unavailable', { status: 503 })
          : new Response(body, {
              status: 401,
              headers: {
                'www-authenticate':
                  'Bearer realm="https://mock.registry/token",service="registry"',
              },
            }),
    });

    const response = await client.request(
      '/v2/team/collection/manifests/latest',
    );

    expect(response.status).toBe(401);
    await expect(response.text()).resolves.toBe(body);
  });

  it('completes the 401 → token → retry flow and caches the token', async () => {
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [makeImage({ tag: 'latest' })] },
      auth: 'bearer-challenge',
      catalogEnabled: true,
    });
    const client = clientFor(registry);

    const first = await client.getManifest('ansible/ee', 'latest');
    expect(first.digest).toBeTruthy();
    expect(registry.tokensIssued).toBe(1);

    // Second call must reuse the cached token rather than re-challenging.
    await client.getManifest('ansible/ee', 'latest');
    expect(registry.tokensIssued).toBe(1);
  });

  it('sends basic credentials when configured', async () => {
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [makeImage({ tag: 'latest' })] },
      auth: 'basic-required',
    });
    const client = clientFor(
      registry,
      connection({ auth: { type: 'basic', username: 'u', password: 'p' } }),
    );

    const artifact = await client.getManifest('ansible/ee', 'latest');
    expect(artifact.repository).toBe('ansible/ee');
  });
});

describe('listRepositories', () => {
  it('enumerates when _catalog is available', async () => {
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [], 'ansible/other': [] },
      catalogEnabled: true,
    });
    const found: string[] = [];
    for await (const repo of clientFor(registry).listRepositories())
      found.push(repo);
    expect(found).toEqual(['ansible/ee', 'ansible/other']);
  });

  it('yields nothing when _catalog is disabled, rather than throwing', async () => {
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [] },
      catalogEnabled: false,
    });
    const found: string[] = [];
    for await (const repo of clientFor(registry).listRepositories())
      found.push(repo);
    expect(found).toEqual([]);
  });
});

describe('listTags', () => {
  it('follows Link-header pagination', async () => {
    const images = ['a', 'b', 'c'].map(tag => makeImage({ tag }));
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': images },
      paginate: true,
    });

    const found: string[] = [];
    for await (const tag of clientFor(registry).listTags('ansible/ee', 2)) {
      found.push(tag);
    }
    expect(found).toEqual(['a', 'b', 'c']);
  });

  it('rejects a malformed second page instead of swallowing it', async () => {
    // Non-strict discovery is lax about page contents but never about
    // failures: a body that cannot be read or parsed must reject the
    // listing, not look like an empty final page.
    const fetchImpl: FetchLike = async input => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/tags/list') && url.searchParams.has('last')) {
        return new Response('{"tags": ["a", "b"', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.pathname.endsWith('/tags/list')) {
        return jsonResponse(
          { name: 'ansible/ee', tags: ['a', 'b'] },
          {
            headers: {
              link: '<https://mock.registry/v2/ansible/ee/tags/list?last=b>; rel="next"',
            },
          },
        );
      }
      return new Response(null, { status: 404 });
    };
    const client = new OCIClient(connection(), { fetch: fetchImpl });

    const tags: string[] = [];
    await expect(
      (async () => {
        for await (const tag of client.listTags('ansible/ee')) {
          tags.push(tag);
        }
      })(),
    ).rejects.toThrow(/failed to parse/);
    expect(tags).toEqual(['a', 'b']);
  });

  it('rejects a null second page instead of treating it as empty', async () => {
    // JSON null is a valid parse result but not a valid page: dropping
    // it would truncate discovery silently. It must reject the listing.
    const fetchImpl: FetchLike = async input => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/tags/list') && url.searchParams.has('last')) {
        return new Response('null', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.pathname.endsWith('/tags/list')) {
        return jsonResponse(
          { name: 'ansible/ee', tags: ['a', 'b'] },
          {
            headers: {
              link: '<https://mock.registry/v2/ansible/ee/tags/list?last=b>; rel="next"',
            },
          },
        );
      }
      return new Response(null, { status: 404 });
    };
    const client = new OCIClient(connection(), { fetch: fetchImpl });

    const tags: string[] = [];
    await expect(
      (async () => {
        for await (const tag of client.listTags('ansible/ee')) {
          tags.push(tag);
        }
      })(),
    ).rejects.toThrow(/was not a JSON object/);
    expect(tags).toEqual(['a', 'b']);
  });

  it('returns an empty list for an unknown repository', async () => {
    const registry = new MockRegistry({ repositories: {} });
    const found: string[] = [];
    for await (const tag of clientFor(registry).listTags('nope'))
      found.push(tag);
    expect(found).toEqual([]);
  });
});

describe('strict inventory discovery', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const strict = { strict: true } as const;

  it('accepts complete paginated tags and a valid empty listing', async () => {
    const registry = new MockRegistry({
      repositories: {
        'ansible/ee': ['a', 'b', 'c'].map(tag => makeImage({ tag })),
        'ansible/empty': [],
      },
      paginate: true,
    });
    const client = clientFor(registry);

    const found: string[] = [];
    for await (const tag of client.listTags('ansible/ee', 2, strict)) {
      found.push(tag);
    }
    expect(found).toEqual(['a', 'b', 'c']);
    await expect(
      client.listTags('ansible/empty', 2, strict).next(),
    ).resolves.toMatchObject({ done: true });
  });

  it('rejects a tag listing interrupted by a later 404', async () => {
    const client = new OCIClient(connection(), {
      fetch: async input =>
        new URL(input).searchParams.has('last')
          ? new Response(null, { status: 404 })
          : jsonResponse(
              { name: 'ansible/ee', tags: ['a'] },
              {
                headers: { link: '<?n=1&last=a>; rel="next"' },
              },
            ),
    });
    const tags = client.listTags('ansible/ee', 1, strict);

    await expect(tags.next()).resolves.toMatchObject({ value: 'a' });
    await expect(tags.next()).rejects.toThrow('tag listing failed');
  });

  it.each([{ repositories: null }, { repositories: ['ansible/ee', {}] }, {}])(
    'rejects a malformed catalog body %j',
    async body => {
      const client = new OCIClient(connection(), {
        fetch: async () => jsonResponse(body),
      });

      await expect(client.listRepositories(100, strict).next()).rejects.toThrow(
        'catalog listing',
      );
    },
  );

  it('does not mistake a malformed continuation for a complete catalog', async () => {
    const client = new OCIClient(connection(), {
      fetch: async () =>
        jsonResponse(
          { repositories: [] },
          {
            headers: { link: 'missing-target; rel="next"' },
          },
        ),
    });

    await expect(client.listRepositories(100, strict).next()).rejects.toThrow(
      'pagination',
    );
  });

  it('rejects a repeated catalog continuation', async () => {
    const client = new OCIClient(connection(), {
      fetch: async () =>
        jsonResponse(
          { repositories: ['ansible/ee'] },
          {
            headers: { link: '<?n=100>; rel="next"' },
          },
        ),
    });
    const repositories = client.listRepositories(100, strict);

    await expect(repositories.next()).resolves.toMatchObject({
      value: 'ansible/ee',
    });
    await expect(repositories.next()).rejects.toThrow('pagination');
  });

  it.each([
    { status: 404, header: digest },
    { status: 200, header: '' },
    { status: 200, header: 'sha256:invalid' },
  ])('rejects an invalid image tag HEAD (%j)', async ({ status, header }) => {
    const client = new OCIClient(connection(), {
      fetch: async () =>
        new Response(null, {
          status,
          headers: { 'docker-content-digest': header },
        }),
    });

    await expect(
      client.headManifest('ansible/ee', 'latest', strict),
    ).rejects.toThrow('manifest HEAD');
  });

  it('returns the actual observed Last-Modified in ISO format', async () => {
    const client = new OCIClient(connection(), {
      fetch: async () =>
        new Response(null, {
          headers: {
            'docker-content-digest': digest,
            'last-modified': 'Thu, 12 Nov 2026 13:00:00 GMT',
          },
        }),
    });

    await expect(
      client.headManifest('ansible/ee', 'latest', strict),
    ).resolves.toMatchObject({
      digest,
      lastModified: '2026-11-12T13:00:00.000Z',
    });
  });

  it('does not invent an observation date from a malformed Last-Modified header', async () => {
    const client = new OCIClient(connection(), {
      fetch: async () =>
        new Response(null, {
          headers: {
            'docker-content-digest': digest,
            'last-modified': '1',
          },
        }),
    });

    const head = await client.headManifest('ansible/ee', 'latest', strict);
    expect(head.lastModified).toBeUndefined();
  });
});

describe('signature discovery', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const signatureTag = `sha256-${'a'.repeat(64)}.sig`;
  const signatureType = 'application/vnd.dev.cosign.artifact.sig.v1+json';
  const bundleType = 'application/vnd.dev.sigstore.bundle.v0.3+json';
  const descriptor = {
    digest: `sha256:${'b'.repeat(64)}`,
    mediaType: MediaTypes.ociManifest,
    size: 100,
  };

  function index(artifactType?: string) {
    return {
      schemaVersion: 2,
      mediaType: MediaTypes.ociIndex,
      manifests: artifactType ? [{ ...descriptor, artifactType }] : [],
    };
  }

  it.each([
    { artifactType: signatureType, state: 'signed', outcome: 'found' },
    { artifactType: bundleType, state: 'undetermined', outcome: 'ambiguous' },
    { artifactType: undefined, state: 'not-signed', outcome: 'absent' },
  ])(
    'distinguishes successful referrer outcomes (%j)',
    async ({ artifactType, state, outcome }) => {
      const client = new OCIClient(connection(), {
        fetch: async () => jsonResponse(index(artifactType)),
      });

      const result = await client.inspectReferrersAndSigning(
        'ansible/ee',
        digest,
        new Set(['latest']),
      );

      expect(result.referrers).toHaveLength(artifactType ? 1 : 0);
      expect(result.signing).toMatchObject({
        state,
        observedAt: expect.any(String),
        mechanisms: [
          { mechanism: 'oci-referrers', outcome },
          { mechanism: 'cosign-signature-tag', outcome: 'absent' },
        ],
      });
    },
  );

  it('reports unsupported referrers without claiming negative discovery', async () => {
    const client = new OCIClient(connection(), {
      fetch: async () => new Response(null, { status: 404 }),
    });

    const { signing } = await client.inspectReferrersAndSigning(
      'ansible/ee',
      digest,
      new Set(['latest']),
    );
    expect(signing).toMatchObject({
      state: 'undetermined',
      mechanisms: [
        { mechanism: 'oci-referrers', outcome: 'unavailable' },
        { mechanism: 'cosign-signature-tag', outcome: 'absent' },
      ],
    });
  });

  it('reports an interrupted referrers listing as failed', async () => {
    const client = new OCIClient(connection(), {
      fetch: async input =>
        new URL(input).searchParams.has('last')
          ? new Response(null, { status: 404 })
          : jsonResponse(index(), {
              headers: { link: '<?last=next>; rel="next"' },
            }),
    });

    const { signing } = await client.inspectReferrersAndSigning(
      'ansible/ee',
      digest,
      new Set(['latest']),
    );
    expect(signing).toMatchObject({
      state: 'undetermined',
      mechanisms: [
        { mechanism: 'oci-referrers', outcome: 'failed' },
        { mechanism: 'cosign-signature-tag', outcome: 'absent' },
      ],
    });
  });

  it('reads the OCI referrers fallback even when it is absent from the listing', async () => {
    const events: string[] = [];
    const cancel = async () => {
      events.push('cancel');
    };
    const client = new OCIClient(connection(), {
      fetch: async input => {
        const { pathname } = new URL(input);
        if (pathname === '/v2/') return new Response(null);
        if (pathname.endsWith(`/manifests/sha256-${'a'.repeat(64)}`)) {
          events.push('fallback');
          return jsonResponse(index(signatureType));
        }
        const response = new Response('Not found', { status: 404 });
        Object.defineProperty(response, 'body', {
          value: { cancel },
        });
        return response;
      },
    });

    const { signing } = await client.inspectReferrersAndSigning(
      'ansible/ee',
      digest,
      new Set(['latest']),
    );
    expect(events).toEqual(['cancel', 'fallback']);
    expect(signing).toMatchObject({
      state: 'signed',
      mechanisms: [
        { mechanism: 'oci-referrers', outcome: 'found' },
        { mechanism: 'cosign-signature-tag', outcome: 'absent' },
      ],
    });
  });

  it('recognizes a Cosign layer behind a digest-derived signature tag', async () => {
    const client = new OCIClient(connection(), {
      fetch: async input =>
        new URL(input).pathname.endsWith(`/manifests/${signatureTag}`)
          ? jsonResponse({
              schemaVersion: 2,
              config: { ...descriptor, mediaType: MediaTypes.ociConfig },
              layers: [
                {
                  ...descriptor,
                  mediaType: 'application/vnd.dev.cosign.simplesigning.v1+json',
                  annotations: { 'dev.cosignproject.cosign/signature': 'c2ln' },
                },
              ],
            })
          : new Response(null, { status: 404 }),
    });

    const { signing } = await client.inspectReferrersAndSigning(
      'ansible/ee',
      digest,
      new Set(['latest', signatureTag]),
    );
    expect(signing).toMatchObject({
      state: 'signed',
      mechanisms: [
        { mechanism: 'oci-referrers', outcome: 'unavailable' },
        { mechanism: 'cosign-signature-tag', outcome: 'found' },
      ],
    });
    expect(JSON.stringify(signing)).not.toContain('c2ln');
  });

  it('identifies digest-derived attachments without discarding user image tags', () => {
    const attachment = `sha256-${'a'.repeat(64)}`;
    for (const suffix of ['', '.sig', '.att', '.sbom']) {
      expect(isOciAttachmentTag(`${attachment}${suffix}`)).toBe(true);
    }
    expect(isOciAttachmentTag('release.sig')).toBe(false);
  });
});

describe('OCI classification inputs', () => {
  it('accepts an image config with or without classification labels', () => {
    expect(isOciImageConfig({ architecture: 'amd64' })).toBe(true);
    expect(isOciImageConfig({ config: { Labels: { release: '1.0' } } })).toBe(
      true,
    );
  });

  it.each([[], { config: [] }, { config: { Labels: { release: 1 } } }])(
    'rejects a malformed config body %j',
    config => {
      expect(isOciImageConfig(config)).toBe(false);
    },
  );

  it('distinguishes a valid index from a malformed image or index', () => {
    expect(isOciManifest({ schemaVersion: 2, manifests: [] })).toBe(true);
    expect(isOciManifest({ schemaVersion: 2, manifests: [{}] })).toBe(false);
    expect(isOciManifest({ schemaVersion: 2, config: null, layers: [] })).toBe(
      false,
    );
  });
});

describe('manifests', () => {
  it('retains a valid non-sha256 digest when the response omits the digest header', async () => {
    const digest = `sha512:${'a'.repeat(128)}`;
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [makeImage({ tag: 'latest', digest })] },
      omitDigestHeader: true,
    });
    const client = clientFor(registry);
    const artifact = await client.getManifest('ansible/ee', digest);
    expect(artifact.digest).toBe(digest);
    expect(client.pullReference(artifact)).toBe(
      `mock.registry/ansible/ee@${digest}`,
    );
  });

  it('resolves a tag to an immutable digest via HEAD', async () => {
    const image = makeImage({ tag: 'latest' });
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
    });

    const head = await clientFor(registry).headManifest('ansible/ee', 'latest');
    expect(head.status).toBe(200);
    expect(head.digest).toBe(image.digest);
  });

  it('falls back to the reference when the digest header is omitted', async () => {
    const image = makeImage({ tag: 'latest' });
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      omitDigestHeader: true,
    });

    const byDigest = await clientFor(registry).getManifest(
      'ansible/ee',
      image.digest,
    );
    expect(byDigest.digest).toBe(image.digest);
  });

  it('throws a RegistryError carrying the status', async () => {
    const registry = new MockRegistry({ repositories: {} });
    await expect(
      clientFor(registry).getManifest('ansible/ee', 'latest'),
    ).rejects.toMatchObject({ name: 'RegistryError', status: 404 });
  });

  it('rejects a manifest that parses to a JSON array', async () => {
    // Arrays are valid JSON but not a valid manifest: the object guard
    // must reject them instead of letting getManifest return one cast
    // to Manifest. Unbounded read; the guard is shared with bounded.
    const fetchImpl: FetchLike = async () =>
      jsonResponse(['not', 'a', 'manifest'], {
        headers: {
          'content-type': 'application/vnd.oci.image.manifest.v1+json',
        },
      });
    const client = new OCIClient(connection(), { fetch: fetchImpl });

    await expect(
      client.getManifest('ansible/ee', 'latest'),
    ).rejects.toMatchObject({
      name: 'RegistryVerificationError',
    });
  });
});

describe('bounded blob reads', () => {
  it('uses decoded bytes rather than compressed Content-Length for the limit', async () => {
    const body = Buffer.from('valid decoded README');
    const compressed = gzipSync(body);
    const digest = `sha256:${createHash('sha256').update(body).digest('hex')}`;
    const fetchImpl = async (url: string) => {
      if (new URL(url).pathname === '/v2/') return new Response('{}');
      return new Response(body, {
        headers: {
          'content-encoding': 'gzip',
          'content-length': String(compressed.length),
        },
      });
    };
    const client = new OCIClient(connection(), { fetch: fetchImpl as never });

    await expect(
      client.getBlob(
        'team/collection',
        {
          digest,
          mediaType: 'text/markdown',
          size: body.length,
        },
        { maxBytes: body.length },
      ),
    ).resolves.toEqual(body);
  });
});

describe('config blobs', () => {
  it('reads OCI labels from the config blob', async () => {
    const image = makeLabelledImage('latest', {
      'com.redhat.component': 'ee-minimal',
      'io.ansible.collections': 'community.general,ansible.posix',
    });
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
    });
    const client = clientFor(registry);

    const artifact = await client.getManifest('ansible/ee', 'latest');
    const config = await client.getConfigBlob(
      'ansible/ee',
      (artifact.manifest as ImageManifest).config,
    );

    expect(config?.config?.Labels?.['io.ansible.collections']).toBe(
      'community.general,ansible.posix',
    );
  });

  it('returns undefined rather than throwing when the blob is unavailable', async () => {
    const image = makeLabelledImage('latest', { a: 'b' });
    const configDigest = (image.manifest as { config: { digest: string } })
      .config.digest;
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      failConfigBlobs: [configDigest],
    });
    const client = clientFor(registry);

    const artifact = await client.getManifest('ansible/ee', 'latest');
    const config = await client.getConfigBlob(
      'ansible/ee',
      (artifact.manifest as ImageManifest).config,
    );
    expect(config).toBeUndefined();
  });

  it('costs exactly one extra request per manifest — the fetch-side enumeration cost', async () => {
    const image = makeLabelledImage('latest', { a: 'b' });
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
    });
    const client = clientFor(registry);

    registry.reset();
    const artifact = await client.getManifest('ansible/ee', 'latest');
    await client.getConfigBlob(
      'ansible/ee',
      (artifact.manifest as ImageManifest).config,
    );

    expect(registry.countRequests('/manifests/')).toBe(1);
    expect(registry.countRequests('/blobs/')).toBe(1);
  });
});

describe('referrers', () => {
  const referrerDigest = `sha256:${'ref'.padEnd(64, '0')}`;
  const payloadDigest = `sha256:${'pay'.padEnd(64, '0')}`;

  function imageWithReferrer() {
    const base = makeImage({ tag: 'latest' });
    return {
      ...base,
      referrers: [
        {
          mediaType: MediaTypes.ociManifest,
          digest: referrerDigest,
          size: 200,
          artifactType: 'application/vnd.ansible.content-manifest.v1+json',
        },
      ],
      referrerPayloads: {
        [payloadDigest]: {
          collections: [{ name: 'community.general', version: '8.0.0' }],
        },
      },
    };
  }

  it('uses the native referrers endpoint when available', async () => {
    const image = imageWithReferrer();
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      referrersMode: 'native',
    });

    const result = await clientFor(registry).getReferrers(
      'ansible/ee',
      image.digest,
    );
    expect(result.via).toBe('native');
    expect(result.referrers).toHaveLength(1);
  });

  it('falls back to the sha256- tag schema when the endpoint is absent', async () => {
    const image = imageWithReferrer();
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      referrersMode: 'tag-fallback',
    });

    const result = await clientFor(registry).getReferrers(
      'ansible/ee',
      image.digest,
    );
    expect(result.via).toBe('tag-fallback');
    expect(result.referrers).toHaveLength(1);
  });

  it('reports none on a registry with no referrer support at all', async () => {
    const image = imageWithReferrer();
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      referrersMode: 'none',
    });

    const result = await clientFor(registry).getReferrers(
      'ansible/ee',
      image.digest,
    );
    expect(result.via).toBe('none');
    expect(result.referrers).toEqual([]);
  });

  it('reads a build-time content manifest payload', async () => {
    const image = imageWithReferrer();
    const registry = new MockRegistry({
      repositories: { 'ansible/ee': [image] },
      referrersMode: 'native',
    });
    const client = clientFor(registry);

    const { referrers } = await client.getReferrers('ansible/ee', image.digest);
    const payload = await client.getReferrerPayload('ansible/ee', referrers[0]);

    expect(payload).toEqual({
      collections: [{ name: 'community.general', version: '8.0.0' }],
    });
  });
});

describe('pullReference', () => {
  it('uses @ for digests and : for tags — Portal is never in the data path', () => {
    const client = clientFor(new MockRegistry({ repositories: {} }));
    expect(
      client.pullReference({
        registry: 'mock',
        repository: 'ansible/ee',
        reference: 'latest',
      }),
    ).toBe('mock.registry/ansible/ee:latest');
    expect(
      client.pullReference({
        registry: 'mock',
        repository: 'ansible/ee',
        reference: 'sha256:abc',
      }),
    ).toBe('mock.registry/ansible/ee@sha256:abc');
  });

  it('fails closed when the configured URL cannot be parsed', () => {
    const client = new OCIClient(
      connection({
        url: `https://ci:${FAKE_REGISTRY_PASSWORD}@mock.registry:99999`,
      }),
    );

    expect(
      client.pullReference({
        registry: 'mock',
        repository: 'ansible/ee',
        reference: 'latest',
      }),
    ).toBe('(unparseable URL)/ansible/ee:latest');
  });
});

describe('auth priming', () => {
  /**
   * A registry that accepts Bearer only on /v2/, as Quay does.
   *
   * Presenting Basic there earns 400 with no WWW-Authenticate header, so a client that
   * sends credentials eagerly never learns where to exchange them and fails every
   * request. This was not hypothetical: it broke discovery against a local Quay, and
   * the symptom was "tag listing failed: 400" with no hint of the cause.
   */
  function bearerOnlyRegistry() {
    const seen: Array<{ path: string; auth: string | undefined }> = [];
    const fetchImpl = async (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => {
      const path = new URL(url).pathname + new URL(url).search;
      const auth = init?.headers?.Authorization;
      seen.push({ path, auth });

      const reply = (
        status: number,
        body: unknown,
        headers: Record<string, string> = {},
      ) => new Response(JSON.stringify(body), { status, headers });

      if (path.startsWith('/v2/auth')) {
        return auth?.startsWith('Basic ')
          ? reply(200, { token: 'issued-token' })
          : reply(401, { error: 'auth required' });
      }
      if (!auth) {
        return reply(
          401,
          {},
          {
            'www-authenticate':
              'Bearer realm="https://mock.registry/v2/auth",service="quay"',
          },
        );
      }
      if (!auth.startsWith('Bearer ')) {
        return reply(400, { error: 'Invalid bearer token format' });
      }
      return reply(200, { name: 'demo/ee', tags: ['dev'] });
    };
    return { seen, fetchImpl: fetchImpl as never };
  }

  it('primes /v2/ without credentials', async () => {
    const { seen, fetchImpl } = bearerOnlyRegistry();
    const client = new OCIClient(
      connection({ auth: { type: 'basic', username: 'u', password: 'p' } }),
      { fetch: fetchImpl },
    );

    await client.request('/v2/demo/ee/tags/list');

    const prime = seen.find(r => r.path === '/v2/');
    expect(prime).toBeDefined();
    expect(prime?.auth).toBeUndefined();
  });

  it('reaches a bearer-only registry that rejects Basic outright', async () => {
    const { seen, fetchImpl } = bearerOnlyRegistry();
    const client = new OCIClient(
      connection({ auth: { type: 'basic', username: 'u', password: 'p' } }),
      { fetch: fetchImpl },
    );

    const res = await client.request('/v2/demo/ee/tags/list');

    expect(res.status).toBe(200);
    // Basic is legitimate at the token endpoint and nowhere else: carrying it to any
    // other /v2/ path is what earns the 400.
    const misuse = seen.filter(
      r => !r.path.startsWith('/v2/auth') && r.auth?.startsWith('Basic '),
    );
    expect(misuse).toEqual([]);
  });

  it('primes once, not per request', async () => {
    const { seen, fetchImpl } = bearerOnlyRegistry();
    const client = new OCIClient(
      connection({ auth: { type: 'basic', username: 'u', password: 'p' } }),
      { fetch: fetchImpl },
    );

    await Promise.all([
      client.request('/v2/demo/ee/tags/list'),
      client.request('/v2/demo/ee/tags/list'),
    ]);

    expect(seen.filter(r => r.path === '/v2/')).toHaveLength(1);
  });

  it('ping observes the challenge rather than suppressing it', async () => {
    // The probe exists to read the auth scheme. Sending credentials is what hides it:
    // the registry answers 400 instead of challenging, and the probe concludes
    // "anonymous" about a registry that requires a token.
    const { seen, fetchImpl } = bearerOnlyRegistry();
    const client = new OCIClient(
      connection({ auth: { type: 'basic', username: 'u', password: 'p' } }),
      { fetch: fetchImpl },
    );

    const result = await client.ping();

    expect(result.status).toBe(401);
    expect(result.challenge).toContain('Bearer');
    expect(seen.every(r => r.auth === undefined)).toBe(true);
  });
});

describe('auth realm rewriting (rewriteAuthRealmHost)', () => {
  /**
   * A TLS registry whose advertised token endpoint is wrong, as Quay behind a
   * TLS-terminating proxy behaves: the client connects to https://mock.registry,
   * but the challenge points the token exchange at a plain-HTTP address.
   *
   * This was not hypothetical: against a real local Quay fronted by a TLS proxy,
   * the refusal check for plaintext realms ran before the rewrite, the token
   * exchange never happened, and every request failed 401 — reading exactly like
   * a credentials or certificate problem (found 2026-10-27, PR #945).
   *
   * `realmOrigin` varies the defect's shape: a different internal host with a
   * port, and the registry's own public host on plain HTTP.
   */
  function tlsRegistryAdvertisingPlainRealm(realmOrigin: string) {
    const seen: Array<{ url: string; auth: string | undefined }> = [];
    const fetchImpl = async (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => {
      const auth = init?.headers?.Authorization;
      seen.push({ url, auth });

      const reply = (
        status: number,
        body: unknown,
        headers: Record<string, string> = {},
      ) => new Response(JSON.stringify(body), { status, headers });

      // The advertised token endpoint, in both its shapes.
      if (url.startsWith(`${realmOrigin}/v2/auth`)) {
        return auth?.startsWith('Basic ')
          ? reply(200, { token: 'issued-token', expires_in: 300 })
          : reply(401, { error: 'auth required' });
      }
      // The registry's real endpoints, over TLS.
      if (url.startsWith(`${HOST}/v2/auth`)) {
        return auth?.startsWith('Basic ')
          ? reply(200, { token: 'rewritten-token', expires_in: 300 })
          : reply(401, { error: 'auth required' });
      }
      if (!auth) {
        return reply(
          401,
          {},
          {
            'www-authenticate': `Bearer realm="${realmOrigin}/v2/auth",service="quay"`,
          },
        );
      }
      if (!auth.startsWith('Bearer ')) {
        return reply(400, { error: 'Invalid bearer token format' });
      }
      return reply(200, { name: 'demo/ee', tags: ['dev'] });
    };
    return { seen, fetchImpl: fetchImpl as never };
  }

  const basic = { type: 'basic' as const, username: 'u', password: 'p' };

  it.each([
    ['a different internal host', 'http://internal.registry:8080'],
    ['the same host on plain HTTP', 'http://mock.registry'],
  ])(
    'rewrites a plain-HTTP realm (%s) so the token exchange stays on TLS',
    async (_label, realmOrigin) => {
      const { seen, fetchImpl } = tlsRegistryAdvertisingPlainRealm(realmOrigin);
      const client = new OCIClient(
        connection({ auth: basic, rewriteAuthRealmHost: true }),
        { fetch: fetchImpl },
      );

      const res = await client.request('/v2/demo/ee/tags/list');

      expect(res.status).toBe(200);
      // The exchange went to the configured TLS registry, not the advertised
      // plaintext address, and the real endpoints saw the resulting token.
      const exchanges = seen.filter(r => r.url.startsWith(`${HOST}/v2/auth`));
      expect(exchanges).toHaveLength(1);
      expect(exchanges[0].auth).toMatch(/^Basic /);
      const plaintextExchanges = seen.filter(r =>
        r.url.startsWith(`${realmOrigin}/v2/auth`),
      );
      expect(plaintextExchanges).toEqual([]);
    },
  );

  it('still refuses a plain-HTTP realm when rewriting is not enabled', async () => {
    const { seen, fetchImpl } = tlsRegistryAdvertisingPlainRealm(
      'http://internal.registry:8080',
    );
    const client = new OCIClient(connection({ auth: basic }), {
      fetch: fetchImpl,
    });

    const res = await client.request('/v2/demo/ee/tags/list');

    // Without the opt-in, no token is acquired; the registry rejects the
    // static credentials (Quay-style 400 here — the exact status is the
    // stub's, the point is the request did not succeed).
    expect([400, 401]).toContain(res.status);

    // The security property: nothing was ever sent to the advertised
    // plaintext realm — the Basic credentials never left TLS.
    const plaintext = seen.filter(r => r.url.startsWith('http://'));
    expect(plaintext).toEqual([]);
  });

  it('leaves a correct TLS realm untouched', async () => {
    // A realm already on the right origin exercises the no-rewrite path.
    const { seen, fetchImpl } = tlsRegistryAdvertisingPlainRealm(HOST);
    const client = new OCIClient(
      connection({ auth: basic, rewriteAuthRealmHost: true }),
      { fetch: fetchImpl },
    );

    const res = await client.request('/v2/demo/ee/tags/list');

    expect(res.status).toBe(200);
    expect(seen.filter(r => r.url.includes('/v2/auth'))).toHaveLength(1);
  });
});

describe('SSRF refusals', () => {
  /**
   * A registry that answers every request with the given bearer challenge.
   *
   * `https://auth.example/token` is the legitimate shape this suite exercises:
   * registries legitimately use separate auth hosts, so the challenge — not the
   * configured URL — decides where the token exchange goes. That is exactly why
   * the realm is the interesting attack surface: it is registry-controlled
   * input that directs a credential-bearing request.
   */
  function challengingRegistry(challenge: string) {
    const seen: Array<{ url: string; auth: string | undefined }> = [];
    const fetchImpl = async (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => {
      seen.push({ url, auth: init?.headers?.Authorization });
      if (url.startsWith('https://auth.example/')) {
        return new Response(JSON.stringify({ token: 'issued-token' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response('{}', { status: 200 });
      if (!init?.headers?.Authorization?.startsWith('Bearer ')) {
        return new Response('unauthorized', {
          status: 401,
          headers: { 'www-authenticate': challenge },
        });
      }
      return new Response(
        JSON.stringify({ name: 'ansible/ee', tags: ['dev'] }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      );
    };
    return { seen, fetchImpl: fetchImpl as never };
  }

  it('refuses an auth realm whose scheme is not http(s)', async () => {
    // A `file:` realm would direct the credential-bearing token request at the
    // local filesystem. The refusal must leave the original request standing at
    // 401 rather than retrying, and no request may leave the configured registry.
    const { seen, fetchImpl } = challengingRegistry(
      'Bearer realm="file:///etc/shadow",service="x"',
    );
    const warn = jest.fn();
    const client = new OCIClient(connection(), {
      fetch: fetchImpl,
      logger: { debug: () => {}, warn },
    });

    const res = await client.request('/v2/ansible/ee/tags/list');

    expect(res.status).toBe(401);
    // The branch-specific diagnostic, not just the 401: an unparsed challenge
    // would look identical from the response alone.
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('refusing auth realm with protocol'),
    );
    // Compare origins, not prefixes: a plain startsWith would also accept
    // https://mock.registry.attacker.example as "staying on the mock host".
    expect(
      seen.every(r => new URL(r.url).origin === 'https://mock.registry'),
    ).toBe(true);
  });

  it('refuses a plaintext auth realm for an HTTPS registry', async () => {
    // Sending Basic credentials to an http:// realm would leak them to anyone
    // watching the wire. Same contract as above: 401 stands, nothing is sent.
    const { seen, fetchImpl } = challengingRegistry(
      'Bearer realm="http://auth.example/token",service="x"',
    );
    const warn = jest.fn();
    const client = new OCIClient(connection(), {
      fetch: fetchImpl,
      logger: { debug: () => {}, warn },
    });

    const res = await client.request('/v2/ansible/ee/tags/list');

    expect(res.status).toBe(401);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('refusing non-TLS auth realm'),
    );
    expect(seen.some(r => r.url.startsWith('http://'))).toBe(false);
  });

  it('still exchanges tokens with a separate HTTPS auth host — the deliberate exemption', async () => {
    // The realm origin check is intentionally NOT applied to auth realms:
    // registries legitimately use dedicated auth hosts (auth.docker.io,
    // auth.example). This pins that exemption as intended behaviour, so a future
    // tightening has to argue with this test, not silently regress it.
    const { seen, fetchImpl } = challengingRegistry(
      'Bearer realm="https://auth.example/token",service="x"',
    );
    const client = new OCIClient(connection(), { fetch: fetchImpl });

    const res = await client.request('/v2/ansible/ee/tags/list');

    expect(res.status).toBe(200);
    expect(seen.some(r => r.url.startsWith('https://auth.example/'))).toBe(
      true,
    );
  });

  /**
   * Link headers are registry controlled, and a hostile one can take any
   * reference form. The origin check must authorize the *parsed* target:
   * scheme-relative links swap the authority outright, so they are refused
   * like absolute ones. (Same-origin absolute Links are the allowed case —
   * the "follows Link-header pagination" test above covers those.)
   */
  it.each([
    [
      'absolute HTTPS link',
      'https://evil.example/v2/ansible/ee/tags/list?n=100&last=a',
    ],
    [
      'scheme-relative link',
      '//evil.example/v2/ansible/ee/tags/list?n=100&last=a',
    ],
  ])(
    'refuses a %s that points away from the configured registry',
    async (_label, hostileLink) => {
      const seen: string[] = [];
      const fetchImpl = async (url: string) => {
        seen.push(url);
        const path = new URL(url).pathname;
        if (path === '/v2/') return new Response('{}', { status: 200 });
        if (path.endsWith('/tags/list')) {
          return new Response(
            JSON.stringify({ name: 'ansible/ee', tags: ['a'] }),
            {
              status: 200,
              headers: {
                'content-type': 'application/json',
                link: `<${hostileLink}>; rel="next"`,
              },
            },
          );
        }
        return new Response('{}', { status: 404 });
      };
      const client = new OCIClient(connection(), { fetch: fetchImpl as never });

      const tags: string[] = [];
      await expect(async () => {
        for await (const tag of client.listTags('ansible/ee')) tags.push(tag);
      }).rejects.toThrow();

      // The first page was served before the hostile Link was refused.
      expect(tags).toEqual(['a']);
      expect(seen.every(url => new URL(url).origin === HOST)).toBe(true);
    },
  );

  /**
   * The suffix tricks against authority concatenation. Under the previous
   * string-concatenation resolution, `.attacker.example/v2/...` glued onto the
   * configured host (`https://mock.registry.attacker.example/...`) and a
   * `:444/...` link changed the port — both redirecting a credential-bearing
   * request to an attacker-chosen destination. Resolved as relative references
   * they cannot touch the authority: the request stays on the configured
   * origin, merely with a longer path. The guarantee under test is the origin.
   */
  it.each([
    [
      'hostname-suffixed link',
      '.attacker.example/v2/ansible/ee/tags/list?n=100&last=a',
      '/.attacker.example/',
    ],
    [
      'port-suffixed link',
      ':444/v2/ansible/ee/tags/list?n=100&last=a',
      '/:444/',
    ],
  ])(
    'neutralizes a %s as a path under the configured registry',
    async (_label, hostileLink, resolvedPath) => {
      const seen: string[] = [];
      const fetchImpl = async (url: string) => {
        seen.push(url);
        const path = new URL(url).pathname;
        if (path === '/v2/') return new Response('{}', { status: 200 });
        if (path === '/v2/ansible/ee/tags/list') {
          return new Response(
            JSON.stringify({ name: 'ansible/ee', tags: ['a'] }),
            {
              status: 200,
              headers: {
                'content-type': 'application/json',
                link: `<${hostileLink}>; rel="next"`,
              },
            },
          );
        }
        // The hostile target, resolved: same origin, odd path. Serve a plain
        // page with no further Link so pagination terminates.
        return new Response(
          JSON.stringify({ name: 'ansible/ee', tags: ['b'] }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      };
      const client = new OCIClient(connection(), { fetch: fetchImpl as never });

      const tags: string[] = [];
      for await (const tag of client.listTags('ansible/ee')) tags.push(tag);

      expect(tags).toEqual(['a', 'b']);
      expect(seen.every(url => new URL(url).hostname === 'mock.registry')).toBe(
        true,
      );
      // The suffix trick landed in the path, never in the authority.
      expect(seen.some(url => url.includes(resolvedPath))).toBe(true);
    },
  );
});

describe('sub-path mounted registries', () => {
  // A registry behind a reverse proxy mounted under a sub-path. Every request
  // must keep the prefix: dropping it turns the registry's 404s into what
  // looks like an empty catalog, with no error anywhere.
  const PREFIXED_URL = 'https://registry.example.com/harbor-proxy';
  const PREFIX = '/harbor-proxy';

  function tagsRegistry(link?: string): {
    seen: string[];
    fetchImpl: ReturnType<() => typeof fetch>;
  } {
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      const full = new URL(url);
      seen.push(full.pathname + full.search);
      if (full.pathname === `${PREFIX}/v2/`) {
        return new Response('{}', { status: 200 });
      }
      if (full.pathname === `${PREFIX}/v2/ansible/ee/tags/list`) {
        const pageTwo = full.search.includes('last=');
        return new Response(
          JSON.stringify({ name: 'ansible/ee', tags: pageTwo ? ['b'] : ['a'] }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              ...(pageTwo || !link ? {} : { link }),
            },
          },
        );
      }
      return new Response('{}', { status: 404 });
    };
    return { seen, fetchImpl: fetchImpl as never };
  }

  it('keeps the configured base path on the first /v2 request and every data request', async () => {
    const { seen, fetchImpl } = tagsRegistry();
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl,
    });

    const tags: string[] = [];
    for await (const tag of client.listTags('ansible/ee')) tags.push(tag);

    expect(tags).toEqual(['a']);
    // The priming probe and the data request both landed under the prefix.
    expect(seen).toEqual([
      `${PREFIX}/v2/`,
      `${PREFIX}/v2/ansible/ee/tags/list?n=100`,
    ]);
  });

  it('does not double the prefix when a same-origin Link already carries it', async () => {
    // The allowed pagination case: an absolute Link that already includes the
    // configured prefix. It must be followed as-is, not prefixed again.
    const { seen, fetchImpl } = tagsRegistry(
      `<${PREFIXED_URL}/v2/ansible/ee/tags/list?n=100&last=a>; rel="next"`,
    );
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl,
    });

    const tags: string[] = [];
    for await (const tag of client.listTags('ansible/ee')) tags.push(tag);

    expect(tags).toEqual(['a', 'b']);
    expect(seen.every(url => url.startsWith(PREFIX))).toBe(true);
    expect(seen.some(url => url.includes(`${PREFIX}${PREFIX}`))).toBe(false);
  });

  it('still refuses a Link that points away from a prefixed registry', async () => {
    const { seen, fetchImpl } = tagsRegistry(
      `<https://evil.example/v2/ansible/ee/tags/list?n=100&last=a>; rel="next"`,
    );
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl,
    });

    const tags: string[] = [];
    await expect(async () => {
      for await (const tag of client.listTags('ansible/ee')) tags.push(tag);
    }).rejects.toThrow();

    // The first page was served before the hostile Link was refused, and
    // nothing left the prefixed registry.
    expect(tags).toEqual(['a']);
    expect(seen.every(url => url.startsWith(PREFIX))).toBe(true);
  });

  it('does not double the prefix when a root-relative Link already carries it', async () => {
    // The other legitimate shape from a sub-path proxy: a Link that already
    // includes the external prefix, but without the scheme or host. Doubling
    // it would request a path the registry answers with 404 — which reads as
    // a short result list, not an error.
    const { seen, fetchImpl } = tagsRegistry(
      `<${PREFIX}/v2/ansible/ee/tags/list?n=100&last=a>; rel="next"`,
    );
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl,
    });

    const tags: string[] = [];
    for await (const tag of client.listTags('ansible/ee')) tags.push(tag);

    expect(tags).toEqual(['a', 'b']);
    expect(seen.some(url => url.includes(`${PREFIX}${PREFIX}`))).toBe(false);
  });

  it('resolves a query-only Link against the page that carried it', async () => {
    // A Link of just `?last=a` means "the same page, next query". Resolving
    // it against anything but the current page loses the page's path.
    const { seen, fetchImpl } = tagsRegistry(`<?n=100&last=a>; rel="next"`);
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl,
    });

    const tags: string[] = [];
    for await (const tag of client.listTags('ansible/ee')) tags.push(tag);

    expect(tags).toEqual(['a', 'b']);
    // The third request (after the /v2/ priming probe and the first page)
    // kept the page's path and only changed the query.
    expect(seen[2]).toBe(`${PREFIX}/v2/ansible/ee/tags/list?n=100&last=a`);
  });

  it('refuses a client-built path that escapes the mount', async () => {
    // Client-built paths are this client's own constants, so this branch is
    // defense in depth: a `..` segment must not be able to leave the
    // configured path while staying same-origin. The fetch is never issued.
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      seen.push(url);
      return new Response('{}', { status: 200 });
    };
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl as never,
    });

    await expect(client.request('/../escape')).rejects.toThrow(
      'refusing request path that leaves the configured registry path',
    );
    expect(seen).toEqual([]);
  });

  it('keeps the prefix on non-paginated requests too', async () => {
    // Manifest and referrer requests go through the same resolver as the
    // paginated listings; this pins the guarantee for their path shape.
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      const full = new URL(url);
      seen.push(full.pathname);
      if (full.pathname === `${PREFIX}/v2/`)
        return new Response('{}', { status: 200 });
      if (full.pathname === `${PREFIX}/v2/ansible/ee/manifests/sha256:abc`) {
        return new Response(null, {
          status: 200,
          headers: { 'docker-content-digest': 'sha256:abc' },
        });
      }
      return new Response('{}', { status: 404 });
    };
    const client = new OCIClient(connection({ url: PREFIXED_URL }), {
      fetch: fetchImpl as never,
    });

    const res = await client.headManifest('ansible/ee', 'sha256:abc');

    expect(res.status).toBe(200);
    expect(seen).toContain(`${PREFIX}/v2/ansible/ee/manifests/sha256:abc`);
  });
});

describe('refusal messages carry no registry-controlled text', () => {
  /**
   * The Link header is chosen by the registry. Whatever it contains must not
   * reach the logs: the refusal messages are fixed wording naming only the
   * registry (which is our configuration, not theirs).
   */
  function hostileLinkRegistry(link: string) {
    const fetchImpl = async (url: string) => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response('{}', { status: 200 });
      if (path === '/v2/ansible/ee/tags/list') {
        return new Response(
          JSON.stringify({ name: 'ansible/ee', tags: ['a'] }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              link,
            },
          },
        );
      }
      return new Response('{}', { status: 404 });
    };
    return { fetchImpl: fetchImpl as never };
  }

  async function refusalMessage(link: string): Promise<string> {
    const { fetchImpl } = hostileLinkRegistry(link);
    const client = new OCIClient(connection(), { fetch: fetchImpl });
    let thrown: unknown;
    try {
      for await (const _tag of client.listTags('ansible/ee')) {
        // drain
      }
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    return (thrown as Error).message;
  }

  it('refuses a malformed link without echoing its contents', async () => {
    const secret = 'hunter2-top-secret';
    const message = await refusalMessage(
      `<https://[invalid-${secret}>; rel="next"`,
    );

    expect(message).toContain('refusing to follow malformed pagination link');
    expect(message).not.toContain(secret);
    expect(message).toContain('[mock]');
  });

  it('refuses a cross-origin link without naming either host', async () => {
    const secret = 'hunter2-top-secret';
    const message = await refusalMessage(
      `<https://evil-${secret}.example/v2/ansible/ee/tags/list>; rel="next"`,
    );

    expect(message).toContain(
      'refusing pagination link that points away from the configured registry',
    );
    expect(message).not.toContain(secret);
    expect(message).not.toContain('evil');
    expect(message).not.toContain(HOST);
  });

  it('refuses a scheme-relative link that swaps the host outright', async () => {
    const message = await refusalMessage(
      `<//evil.example/v2/ansible/ee/tags/list>; rel="next"`,
    );

    expect(message).toContain(
      'refusing pagination link that points away from the configured registry',
    );
  });
});

describe('auth failure logs carry no registry-controlled text', () => {
  /**
   * The auth realm and its response body are chosen by the registry. Both
   * must stay out of the logs — the same rule the pagination refusals
   * follow. Each test embeds a fake secret in the registry-controlled parts
   * and asserts it never reaches a log line.
   */
  it('logs a failed token exchange without the realm URL or response body', async () => {
    const secret = 'hunter2-top-secret';
    const warn = jest.fn();
    const fetchImpl = async (url: string) => {
      if (url.includes('auth')) {
        // The advertised realm, answering with a body built to look like a
        // forged log line.
        return new Response(`[ERROR] leaked ${secret}`, { status: 500 });
      }
      return new Response('{}', {
        status: 401,
        headers: {
          'www-authenticate': `Bearer realm="https://auth-${secret}.example/token",service="mock"`,
        },
      });
    };
    const client = new OCIClient(connection(), {
      fetch: fetchImpl as never,
      logger: { debug: () => {}, warn },
    });

    await expect(client.listTags('ansible/ee').next()).rejects.toThrow();

    const messages = warn.mock.calls.map(call => call.join(' '));
    expect(messages.some(m => m.includes('token exchange failed: 500'))).toBe(
      true,
    );
    expect(messages.some(m => m.includes(secret))).toBe(false);
  });

  it('refuses a non-TLS realm without echoing its URL', async () => {
    const secret = 'hunter2-top-secret';
    const warn = jest.fn();
    const fetchImpl = async () =>
      new Response('{}', {
        status: 401,
        headers: {
          'www-authenticate': `Bearer realm="http://plain-${secret}.example/token",service="mock"`,
        },
      });
    const client = new OCIClient(connection(), {
      fetch: fetchImpl as never,
      logger: { debug: () => {}, warn },
    });

    const res = await client.request('/v2/ansible/ee/tags/list');

    expect(res.status).toBe(401);
    const messages = warn.mock.calls.map(call => call.join(' '));
    expect(messages.some(m => m.includes('refusing non-TLS auth realm'))).toBe(
      true,
    );
    expect(messages.some(m => m.includes(secret))).toBe(false);
  });
});

describe('runtime token redaction capacity', () => {
  /**
   * The cache is keyed by the registry-controlled challenge scope, so a
   * registry issuing a unique scope per response could otherwise grow it
   * without limit. The redactor and cache must evict together so the client
   * continues authenticating after its bounded budget is full.
   */
  it('continues authenticating after the registry has issued too many scopes', async () => {
    const tokenHits: Record<string, number> = {};
    const tokenForScope = (scope: string) =>
      Buffer.from(scope).toString('base64url');
    const warn = jest.fn();
    const fetchImpl = async (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => {
      const target = new URL(url);
      if (target.pathname === '/token') {
        const scope = target.searchParams.get('scope') ?? '<none>';
        tokenHits[scope] = (tokenHits[scope] ?? 0) + 1;
        return new Response(
          JSON.stringify({ token: tokenForScope(scope), expires_in: 300 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (target.pathname === '/v2/')
        return new Response('{}', { status: 200 });
      const repository = target.pathname
        .replace(/^\/v2\//, '')
        .replace(/\/tags\/list$/, '');
      const scope = `repository:${repository}:pull`;
      const challenge = {
        'www-authenticate': `Bearer realm="https://mock.registry/token",service="mock",scope="${scope}"`,
      };
      // A token scoped to another repository is rejected, as real registries
      // do — which makes failed token acquisition observable.
      if (init?.headers?.Authorization !== `Bearer ${tokenForScope(scope)}`) {
        return new Response('{}', { status: 401, headers: challenge });
      }
      return new Response(JSON.stringify({ name: repository, tags: ['a'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const client = new OCIClient(connection(), {
      fetch: fetchImpl as never,
      logger: { debug: () => {}, warn },
    });

    // One scope per repository exercises both cache and redactor eviction.
    for (let i = 0; i < 1_000; i++) {
      for await (const tag of client.listTags(`flood/${i}`)) void tag;
    }

    await expect(
      (async () => {
        for await (const tag of client.listTags('flood/1000')) void tag;
      })(),
    ).resolves.toBeUndefined();

    expect(tokenHits['repository:flood/1000:pull']).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('uses a conservative cache lifetime for an invalid expiry', async () => {
    jest.useFakeTimers();
    try {
      const tokenHits: string[] = [];
      const fetchImpl = async (
        url: string,
        init?: { headers?: Record<string, string> },
      ) => {
        const target = new URL(url);
        if (target.pathname === '/token') {
          const token = `invalid-expiry-token-${tokenHits.length}`;
          tokenHits.push(token);
          return new Response(
            JSON.stringify({ token, expires_in: 'not-a-number' }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (init?.headers?.Authorization) {
          return new Response('{}', { status: 200 });
        }
        return new Response('{}', {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer realm="https://mock.registry/token",service="mock",scope="repository:demo:pull"',
          },
        });
      };
      const client = new OCIClient(connection(), {
        fetch: fetchImpl as never,
      });

      await client.request('/v2/demo/manifests/latest');
      jest.advanceTimersByTime(300_001);
      await client.request('/v2/demo/manifests/latest');

      expect(tokenHits).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('registry-controlled names cannot forge log lines', () => {
  it('keeps a hostile repository name on one line in error messages', async () => {
    const fetchImpl = async (url: string) => {
      const path = new URL(url).pathname;
      if (path === '/v2/') return new Response('{}', { status: 200 });
      return new Response('{}', { status: 500 });
    };
    const client = new OCIClient(connection(), { fetch: fetchImpl as never });

    let thrown: unknown;
    try {
      for await (const _tag of client.listTags('evil\n[ERROR] forged line')) {
        // drain
      }
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toContain('evil');
    expect((thrown as Error).message).not.toContain('\n');
  });
});

describe('credential redaction', () => {
  const FAKE_PASSWORD = FAKE_CREDENTIALS.password;
  const RUNTIME_TOKEN = FAKE_CREDENTIALS.token;
  const basic = {
    type: 'basic' as const,
    username: 'u',
    password: FAKE_PASSWORD,
  };

  /** A bearer-only registry, as in the priming tests, issuing one token. */
  function bearerOnlyRegistry() {
    const fetchImpl = async (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => {
      const auth = init?.headers?.Authorization;
      const path = new URL(url).pathname;
      if (path.startsWith('/v2/auth')) {
        return auth?.startsWith('Basic ')
          ? new Response(JSON.stringify({ token: RUNTIME_TOKEN }), {
              status: 200,
            })
          : new Response(JSON.stringify({ error: 'auth required' }), {
              status: 401,
            });
      }
      if (!auth) {
        return new Response('{}', {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer realm="https://mock.registry/v2/auth",service="quay"',
          },
        });
      }
      if (!auth.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'bad format' }), {
          status: 400,
        });
      }
      return new Response(JSON.stringify({ name: 'demo/ee', tags: ['dev'] }), {
        status: 200,
      });
    };
    return fetchImpl as never;
  }

  it('registers an exchanged token with the redactor the moment it arrives', async () => {
    const redactor = new CredentialRedactor();
    const client = new OCIClient(connection({ auth: basic }), {
      fetch: bearerOnlyRegistry(),
      redactor,
    });

    await client.request('/v2/demo/ee/tags/list');

    // The token is a credential the process now holds; anything that quotes
    // it later — a log line, an error — must have it recognised.
    expect(redactor.redact(`Authorization: Bearer ${RUNTIME_TOKEN}`)).toBe(
      'Authorization: Bearer [REDACTED]',
    );
  });

  it('redacts its own log lines, including priming failures', async () => {
    const lines: string[] = [];
    const client = new OCIClient(connection({ auth: basic }), {
      fetch: () =>
        Promise.reject(
          new Error(`fetch failed: socket hung up after ${FAKE_PASSWORD}`),
        ),
      logger: {
        debug: m => lines.push(m),
        warn: m => lines.push(m),
      },
    });

    await client.request('/v2/demo/ee/tags/list').catch(() => {});

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(FAKE_PASSWORD);
    expect(lines.join('\n')).toContain('[REDACTED]');
  });

  it('redacts the messages of errors it throws', async () => {
    const client = new OCIClient(connection({ auth: basic }), {
      fetch: async () => new Response('boom', { status: 500 }),
    });

    // A repository name quoting the credential: registry-controlled input,
    // exactly the channel through which a secret could reach an error.
    await expect(
      client.getManifest(`${FAKE_PASSWORD}/ee`, 'latest'),
    ).rejects.toThrow(/manifest fetch failed for \[REDACTED\]\/ee/);
  });

  it('sanitizes registry-controlled names in manifest errors', async () => {
    const client = new OCIClient(connection({ auth: basic }), {
      fetch: async () => new Response('boom', { status: 500 }),
    });

    let error: unknown;
    try {
      await client.getManifest('evil\n[ERROR] forged', 'tag\u001b[31m');
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('\n');
    expect((error as Error).message).not.toContain('\u001b');
  });

  it('strips credentials embedded in the registry URL from pull references', () => {
    const client = new OCIClient(
      connection({ url: `https://ci:${FAKE_PASSWORD}@mock.registry` }),
    );

    expect(
      client.pullReference({
        registry: 'mock',
        repository: 'ansible/ee',
        reference: 'latest',
      }),
    ).toBe('mock.registry/ansible/ee:latest');
  });
});
