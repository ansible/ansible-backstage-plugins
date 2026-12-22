import type { Entity } from '@backstage/catalog-model';
import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  RegistryError,
  CredentialRedactor,
  isIndex,
  isOciAttachmentTag,
  isOciManifest,
  isCollectionReadmeMediaType,
  isVerifiedOciDigest,
  readCollectionManifest,
  redactorForConnections,
  MAX_COLLECTION_README_BYTES,
  OCIClient,
  RegistryVerificationError,
  type CollectionInfo,
  type ResolvedArtifact,
  type RegistryConnection,
  type ImageManifest,
} from '@ansible/automation-content-common';
import { entityName, isValidUrl } from '../collectionEntityHelpers';
import type {
  CollectionSource,
  CollectionScanResult,
} from './CollectionSource';

const COLLECTION_ARTIFACT_TYPES = new Set([
  'application/vnd.ansible.collection.v1',
]);

/** Upper bound for an inventory manifest fetched during a scan. */
const MAX_INVENTORY_MANIFEST_BYTES = 4 * 1024 * 1024;

/** Aggregate discovery caps: a registry demanding more than this is
 * either hostile or misconfigured; fail the scan rather than absorb it. */
const MAX_DISCOVERY_REPOSITORIES = 10_000;
const MAX_DISCOVERY_TAGS_PER_REPO = 20_000;

/**
 * OCI annotations are transport metadata. The manifest's MANIFEST.json
 * layer is the metadata authority for a collection: namespace, name,
 * version, tags, authors, dependencies. An artifact without a readable
 * MANIFEST.json is not catalogued as a collection.
 */
export class OciCollectionSource implements CollectionSource {
  readonly name = 'oci-registry';

  constructor(
    private readonly registries: RegistryConnection[],
    private readonly logger?: LoggerService,
    /** Injectable client transport for tests. */
    private readonly clientFactory?: { fetch: never },
  ) {}

  private newClient(
    registry: RegistryConnection,
    /** Shared scan redactor so runtime-minted bearer tokens are recognised
     * in every log line and entity field, not just this client's own. */
    redactor: CredentialRedactor,
  ): OCIClient {
    return this.clientFactory
      ? new OCIClient(registry, { fetch: this.clientFactory.fetch, redactor })
      : new OCIClient(registry, { redactor });
  }

  async scan(): Promise<CollectionScanResult> {
    if (this.registries.length === 0) {
      return { entities: [], complete: true };
    }

    // One redactor across every registry: any client can mint a bearer
    // token at runtime, and all logs and entity fields must recognise it.
    const redactor = redactorForConnections(this.registries);

    const entities: Entity[] = [];
    let complete = true;

    for (const registry of this.registries) {
      try {
        const scanned = await this.scanRegistry(registry, redactor);
        if (scanned) {
          entities.push(...scanned);
        } else {
          complete = false;
        }
      } catch (error) {
        this.logger?.warn(
          `[oci-registry] ${registry.name}: scan failed: ${this.safeErrorText(
            error,
            redactor,
          )}`,
        );
        complete = false;
      }
    }

    // Deduplicate by canonical entity ref before returning: two
    // repositories can carry the same collection version, and a `full`
    // mutation with duplicate refs is undefined behaviour in Backstage.
    const seen = new Set<string>();
    const unique = entities.filter(entity => {
      const ref = `${entity.kind}:${entity.metadata.namespace ?? 'default'}/${
        entity.metadata.name
      }`;
      if (seen.has(ref)) return false;
      seen.add(ref);
      return true;
    });
    if (unique.length < entities.length) {
      this.logger?.warn(
        `[oci-registry] dropped ${
          entities.length - unique.length
        } duplicate entity ref(s)`,
      );
    }

    return { entities: unique, complete };
  }

  /** Error text is registry-controlled; redact before it reaches a log. */
  private safeErrorText(error: unknown, redactor: CredentialRedactor): string {
    try {
      return redactor.redactErrorText(error);
    } catch {
      return 'unknown error';
    }
  }

  private async scanRegistry(
    registry: RegistryConnection,
    redactor: CredentialRedactor,
  ): Promise<Entity[] | undefined> {
    const client = this.newClient(registry, redactor);

    const repositories = await this.resolveRepositories(client, registry);

    const entities: Entity[] = [];
    let incomplete = false;
    for (const repo of repositories) {
      try {
        entities.push(
          ...(await this.scanRepository(client, registry, repo, redactor)),
        );
      } catch (error) {
        this.logger?.warn(
          `[oci-registry] ${
            registry.name
          }: repository scan failed, keeping previous view: ${this.safeErrorText(
            error,
            redactor,
          )}`,
        );
        incomplete = true;
      }
    }
    return incomplete ? undefined : entities;
  }

  private async resolveRepositories(
    client: OCIClient,
    registry: RegistryConnection,
  ): Promise<string[]> {
    if (registry.repositories?.length) {
      return registry.repositories;
    }
    const discovered: string[] = [];
    for await (const repo of client.listRepositories(100, { strict: true })) {
      discovered.push(repo);
      if (discovered.length > MAX_DISCOVERY_REPOSITORIES) {
        throw new RegistryError(
          `registry ${registry.name} exceeded ${MAX_DISCOVERY_REPOSITORIES} repositories`,
        );
      }
    }
    return discovered;
  }

  private async scanRepository(
    client: OCIClient,
    registry: RegistryConnection,
    repository: string,
    redactor: CredentialRedactor,
  ): Promise<Entity[]> {
    const entities: Entity[] = [];
    const byDigest = new Map<string, Set<string>>();
    let tagsSeen = 0;

    for await (const tag of client.listTags(repository, 100, {
      strict: true,
    })) {
      // Count before any per-tag work: attachment tags count against
      // the cap too, and the 20,001st tag must fail before its HEAD
      // request is issued.
      tagsSeen += 1;
      if (tagsSeen > MAX_DISCOVERY_TAGS_PER_REPO) {
        throw new RegistryError(
          `repository ${repository} on ${registry.name} exceeded ` +
            `${MAX_DISCOVERY_TAGS_PER_REPO} tags`,
        );
      }
      if (isOciAttachmentTag(tag)) continue;
      const head = await client.headManifest(repository, tag, {
        strict: true,
      });
      const tags = byDigest.get(head.digest) ?? new Set<string>();
      tags.add(tag);
      byDigest.set(head.digest, tags);
    }

    for (const [digest] of byDigest) {
      // Digest-verified bounded read: a registry must not be able to
      // exhaust memory before the collection-layer limits apply. Same
      // discipline as the README route.
      let artifact: ResolvedArtifact | undefined;
      try {
        artifact = await client.getManifest(repository, digest, {
          maxBytes: MAX_INVENTORY_MANIFEST_BYTES,
        });
      } catch (error) {
        // Bounded-read digest verification failure is corrupt registry
        // data: skip this digest and keep the scan complete. Transport
        // failures propagate to mark the scan incomplete.
        if (error instanceof RegistryVerificationError) {
          this.logger?.warn(
            `[oci-registry] ${registry.name}: skipping collection inventory manifest for ${repository.length}b-repository: ${error.message}`,
          );
          continue;
        }
        throw error;
      }
      if (artifact.digest !== digest || !isOciManifest(artifact.manifest)) {
        this.logger?.warn(
          `[oci-registry] ${registry.name}: skipping invalid collection inventory manifest for ${repository.length}b-repository`,
        );
        continue;
      }

      if (isIndex(artifact.manifest)) {
        // An image index never carries collection layers; a registry
        // that returns one for a collection digest is corrupt or
        // misconfigured. Skip, do not fail the scan.
        this.logger?.warn(
          `[oci-registry] ${registry.name}: skipping collection inventory manifest that is an image index`,
        );
        continue;
      }
      const ociManifest = artifact.manifest as ImageManifest;
      if (
        !ociManifest.artifactType ||
        !COLLECTION_ARTIFACT_TYPES.has(ociManifest.artifactType)
      )
        continue;

      // The manifest layer is the metadata authority; annotations are
      // transport metadata only. An absent or malformed MANIFEST.json
      // (undefined) means the artifact is not catalogued as a collection.
      // A transient blob-fetch failure throws and propagates to the
      // repository handler, marking the scan incomplete so the provider
      // retains the previous snapshot.
      const info = await readCollectionManifest(
        client,
        repository,
        ociManifest.layers,
      );
      if (!info) {
        this.logger?.warn(
          `[oci-registry] ${registry.name}: skipping collection artifact without readable MANIFEST.json`,
        );
        continue;
      }

      // The manifest is registry-controlled data. Redact it once, after
      // reading and before construction, and everything downstream is
      // built from clean text.
      const clean = redactor.redactValue(info, {
        maxDepth: 16,
      }) as CollectionInfo;

      entities.push(
        this.toEntity(registry, repository, digest, clean, ociManifest),
      );
    }

    return entities;
  }

  private toEntity(
    registry: RegistryConnection,
    repository: string,
    digest: string,
    info: CollectionInfo,
    ociManifest: ImageManifest,
  ): Entity {
    const collNamespace = info.namespace;
    const collName = info.name;
    const collVersion = info.version;
    const collTitle = `${collNamespace}.${collName}`;
    const sourceUrl =
      info.repository && isValidUrl(info.repository)
        ? info.repository
        : undefined;

    // README layer location follows the same policy as the backend README
    // route: the manifest annotation names the file, the matching layer's
    // digest becomes the URL. The browser never talks to the registry.
    const readmePath =
      ociManifest.annotations?.['org.opencontainers.image.readme'];
    const readmeLayers =
      typeof readmePath === 'string' && readmePath.length > 0
        ? ociManifest.layers.filter(
            layer =>
              layer.annotations?.['org.opencontainers.image.title'] ===
              readmePath,
          )
        : [];
    const [readmeLayer] = readmeLayers;
    const readmeDigest = readmeLayer?.digest;
    const readmeUrl =
      readmeLayers.length === 1 &&
      !!readmeLayer &&
      isCollectionReadmeMediaType(readmeLayer.mediaType) &&
      isVerifiedOciDigest(readmeDigest) &&
      Number.isSafeInteger(readmeLayer.size) &&
      readmeLayer.size >= 0 &&
      readmeLayer.size <= MAX_COLLECTION_README_BYTES
        ? `oci://${readmeDigest}`
        : undefined;

    const name = entityName([
      registry.name,
      collNamespace,
      collName,
      collVersion,
    ]);
    const location = `oci-registry:${registry.name}/${repository}@${digest}`;

    return {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name,
        title: `${collTitle} ${collVersion}`,
        description:
          info.description ??
          `Ansible collection ${collNamespace}.${collName} v${collVersion}`,
        // Backstage tags: [a-z0-9+#-] words, 63 chars max. MANIFEST.json
        // tags are free-form (spaces, underscores, capitals) so they pass
        // through a collapsing sanitiser; an empty result omits the
        // property, which catalog validation prefers over an empty list.
        ...(() => {
          const seen = new Set<string>();
          const clean: string[] = ['ansible-collection'];
          for (const raw of info.tags ?? []) {
            const t = raw
              .toLowerCase()
              .replace(/[^a-z0-9+#]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 63);
            if (t.length === 0 || seen.has(t)) continue;
            seen.add(t);
            clean.push(t);
          }
          return { tags: clean };
        })(),
        ...(sourceUrl ? { links: [{ url: sourceUrl, title: 'Source' }] } : {}),
        annotations: {
          'backstage.io/managed-by-location': location,
          'backstage.io/managed-by-origin-location': location,
          'ansible.com/registry': registry.name,
          'ansible.com/repository': repository,
          'ansible.com/digest': digest,
          'ansible.com/collection': `${collNamespace}.${collName}`,
          'ansible.com/version': collVersion,
          'ansible.io/collection-source': 'oci-registry',
        },
      },
      spec: {
        type: 'ansible-collection',
        lifecycle: 'production',
        // Collections are owned by their namespace; authors from
        // MANIFEST.json are listed separately in collection_authors.
        owner: collNamespace,
        collection_namespace: collNamespace,
        collection_name: collName,
        collection_version: collVersion,
        collection_full_name: `${collNamespace}.${collName}`,
        collection_tags: info.tags ?? [],
        collection_dependencies: info.dependencies ?? {},
        collection_authors: info.authors ?? [],
        collection_license: info.license ? info.license.join(', ') : '',
        collection_description: info.description ?? '',
        collection_readme_url: readmeUrl ?? '',
      },
    };
  }
}
