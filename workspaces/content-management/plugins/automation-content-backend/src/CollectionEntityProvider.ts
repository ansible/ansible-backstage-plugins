import type {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import type { Entity } from '@backstage/catalog-model';
import {
  CapabilityProbe,
  isOciAttachmentTag,
  isOciManifest,
  OCIClient,
  type RegistryConnection,
  type ImageManifest,
} from '@ansible/automation-content-common';
import { readRegistryConfigs } from '@ansible/plugin-catalog-backend-module-automation-content';
import type { Config } from '@backstage/config';

const COLLECTION_ARTIFACT_TYPES = new Set([
  'application/vnd.ansible.collection.v1',
]);

function isValidUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export class CollectionEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;
  private readonly registries: RegistryConnection[];

  constructor(config: Config) {
    const entries = readRegistryConfigs(config);
    this.registries = entries.map(e => e.connection);
  }

  getProviderName(): string {
    return 'CollectionEntityProvider';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
  }

  async run(): Promise<void> {
    if (!this.connection) {
      throw new Error('CollectionEntityProvider not initialized');
    }

    if (this.registries.length === 0) return;

    const entities: Entity[] = [];

    for (const registry of this.registries) {
      try {
        entities.push(...(await this.scanRegistry(registry)));
      } catch {
        // skip failed registries
      }
    }

    await this.connection.applyMutation({
      type: 'full',
      entities: entities.map(entity => ({
        entity,
        locationKey: this.getProviderName(),
      })),
    });
  }

  private async scanRegistry(registry: RegistryConnection): Promise<Entity[]> {
    const client = new OCIClient(registry);

    await new CapabilityProbe(client, {
      sampleRepository: registry.repositories?.[0],
    }).probe();

    const repositories = await this.resolveRepositories(client, registry);

    const entities: Entity[] = [];
    for (const repo of repositories) {
      try {
        entities.push(...(await this.scanRepository(client, registry, repo)));
      } catch {
        // skip failed repos
      }
    }
    return entities;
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
    }
    return discovered;
  }

  private async scanRepository(
    client: OCIClient,
    registry: RegistryConnection,
    repository: string,
  ): Promise<Entity[]> {
    const entities: Entity[] = [];
    const byDigest = new Map<string, string[]>();

    for await (const tag of client.listTags(repository, 100, {
      strict: true,
    })) {
      if (isOciAttachmentTag(tag)) continue;
      const head = await client.headManifest(repository, tag, { strict: true });
      if (!head.digest) continue;
      byDigest.set(head.digest, [...(byDigest.get(head.digest) ?? []), tag]);
    }

    for (const [digest, tags] of byDigest) {
      const artifact = await client.getManifest(repository, digest);
      if (!isOciManifest(artifact.manifest)) continue;

      const ociManifest = artifact.manifest as ImageManifest;
      if (
        !ociManifest.artifactType ||
        !COLLECTION_ARTIFACT_TYPES.has(ociManifest.artifactType)
      )
        continue;

      const annotations = ociManifest.annotations ?? {};
      const collNamespace =
        annotations['org.opencontainers.image.namespace'] ?? 'unknown';
      const collName =
        annotations['org.opencontainers.image.name'] ?? repository;
      const collVersion =
        annotations['org.opencontainers.image.version'] ?? tags[0] ?? 'unknown';
      const collTitle =
        annotations['org.opencontainers.image.title'] ??
        `${collNamespace}.${collName}`;
      const sourceUrl = annotations['org.opencontainers.image.source'];
      const collTags = annotations['org.opencontainers.image.tags'].split(',');

      const name = this.entityName([
        registry.name,
        collNamespace,
        collName,
        collVersion,
      ]);
      const location = `oci-registry:${registry.name}/${repository}@${digest}`;

      entities.push({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name,
          title: `${collTitle} ${collVersion}`,
          description: `Ansible collection ${collNamespace}.${collName} v${collVersion}`,
          tags: ['ansible-collection'],
          ...(sourceUrl && isValidUrl(sourceUrl)
            ? { links: [{ url: sourceUrl, title: 'Source' }] }
            : {}),
          annotations: {
            'backstage.io/managed-by-location': location,
            'backstage.io/managed-by-origin-location': location,
            'ansible.com/registry': registry.name,
            'ansible.com/repository': repository,
            'ansible.com/digest': digest,
            'ansible.com/tags': tags.join(','),
            'ansible.com/collection': `${collNamespace}.${collName}`,
            'ansible.com/version': collVersion,
            'ansible.io/collection-source': 'oci-registry',
            'ansible.io/is-latest-version': 'true',
          },
        },
        spec: {
          type: 'ansible-collection',
          lifecycle: 'production',
          owner: 'unknown',
          collection_namespace: collNamespace,
          collection_name: collName,
          collection_version: collVersion,
          collection_full_name: `${collNamespace}.${collName}`,
          collection_tags: collTags,
        },
      });
    }

    return entities;
  }

  private entityName(parts: string[]): string {
    const raw = parts
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-');
    return raw.length <= 63 ? raw : raw.slice(0, 63);
  }
}
