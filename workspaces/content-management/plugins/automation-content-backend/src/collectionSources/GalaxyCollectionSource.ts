import type { Entity } from '@backstage/catalog-model';
import { entityName, isValidUrl } from '../collectionEntityHelpers';
import type {
  CollectionSource,
  CollectionScanResult,
} from './CollectionSource';

export interface GalaxyConfig {
  baseUrl: string;
  namespaces?: string[];
  collections?: string[];
}

interface GalaxyCollectionEntry {
  namespace: string;
  name: string;
  deprecated: boolean;
  highest_version: { version: string };
}

interface GalaxyCollectionIndex {
  meta: { count: number };
  links: { next: string | null };
  data: GalaxyCollectionEntry[];
}

interface GalaxyVersionDetail {
  version: string;
  namespace: { name: string };
  name: string;
  metadata: {
    authors?: string[];
    description?: string;
    tags?: string[];
    repository?: string;
    documentation?: string;
    homepage?: string;
    issues?: string;
  };
}

const PAGE_SIZE = 100;
/** Ceiling on followed pagination links: hostile or broken Galaxies must not loop. */
const MAX_PAGE_HOPS = 1000;
const COLLECTIONS_PATH =
  '/api/v3/plugin/ansible/content/published/collections/index/';

export class GalaxyCollectionSource implements CollectionSource {
  readonly name = 'galaxy';

  constructor(
    private readonly config: GalaxyConfig,
    private readonly fetchApi: { fetch: typeof fetch } = {
      fetch: globalThis.fetch,
    },
  ) {}

  async scan(): Promise<CollectionScanResult> {
    const entities: Entity[] = [];
    const seen = new Set<string>();
    let complete = true;

    for (const namespace of this.config.namespaces ?? []) {
      try {
        const collections = await this.listCollections(namespace);
        for (const collection of collections) {
          if (collection.deprecated) continue;
          try {
            const detail = await this.getVersionDetail(
              collection.namespace,
              collection.name,
              collection.highest_version.version,
            );
            const entity = this.toEntity(detail);
            // A collection can be reachable via both a namespace walk
            // and the explicit fqcn list; one entity per ref.
            if (!seen.has(entity.metadata.name)) {
              seen.add(entity.metadata.name);
              entities.push(entity);
            }
          } catch {
            complete = false;
          }
        }
      } catch {
        complete = false;
      }
    }

    for (const fqcn of this.config.collections ?? []) {
      try {
        const entry = await this.getCollection(fqcn);
        if (entry.deprecated) continue;
        const detail = await this.getVersionDetail(
          entry.namespace,
          entry.name,
          entry.highest_version.version,
        );
        const entity = this.toEntity(detail);
        // A collection can be reachable via both a namespace walk
        // and the explicit fqcn list; one entity per ref.
        if (!seen.has(entity.metadata.name)) {
          seen.add(entity.metadata.name);
          entities.push(entity);
        }
      } catch {
        complete = false;
      }
    }

    return { entities, complete };
  }

  private async listCollections(
    namespace: string,
  ): Promise<GalaxyCollectionEntry[]> {
    const all: GalaxyCollectionEntry[] = [];
    let path = `${COLLECTIONS_PATH}?namespace=${encodeURIComponent(
      namespace,
    )}&limit=${PAGE_SIZE}&offset=0`;
    let hops = 0;

    while (path) {
      // links.next is registry-controlled. Resolve it against the configured
      // base URL and refuse anything that leaves that origin, and cap the
      // hop count: a hostile or broken Galaxy must not loop the scan forever.
      const url = new URL(path, this.config.baseUrl);
      if (url.origin !== new URL(this.config.baseUrl).origin) {
        throw new Error(
          'Galaxy API returned a next link off the configured origin',
        );
      }
      const res = await this.fetchApi.fetch(url.toString());
      if (!res.ok) {
        throw new Error(`Galaxy API error: ${res.status} ${res.statusText}`);
      }
      const page: GalaxyCollectionIndex = await res.json();
      all.push(...page.data);
      path = page.links.next ?? '';
      hops += 1;
      if (hops > MAX_PAGE_HOPS) {
        throw new Error(
          `Galaxy API pagination exceeded ${MAX_PAGE_HOPS} pages`,
        );
      }
    }

    return all;
  }

  private async getCollection(fqcn: string): Promise<GalaxyCollectionEntry> {
    const [namespace, name] = fqcn.split('.');
    const path = `${COLLECTIONS_PATH}${encodeURIComponent(
      namespace,
    )}/${encodeURIComponent(name)}/`;
    const url = `${this.config.baseUrl}${path}`;
    const res = await this.fetchApi.fetch(url);
    if (!res.ok) {
      throw new Error(`Galaxy API error: ${res.status} ${res.statusText}`);
    }
    return res.json();
  }

  private async getVersionDetail(
    namespace: string,
    name: string,
    version: string,
  ): Promise<GalaxyVersionDetail> {
    const path = `${COLLECTIONS_PATH}${encodeURIComponent(
      namespace,
    )}/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/`;
    const url = `${this.config.baseUrl}${path}`;
    const res = await this.fetchApi.fetch(url);
    if (!res.ok) {
      throw new Error(`Galaxy API error: ${res.status} ${res.statusText}`);
    }
    return res.json();
  }

  private toEntity(detail: GalaxyVersionDetail): Entity {
    const collNamespace = detail.namespace.name;
    const collName = detail.name;
    const collVersion = detail.version;
    const meta = detail.metadata;

    const name = entityName(['galaxy', collNamespace, collName, collVersion]);
    const galaxyUrl = `${this.config.baseUrl}/ui/repo/published/${collNamespace}/${collName}`;
    const location = `galaxy:${collNamespace}/${collName}@${collVersion}`;

    const links: Array<{ url: string; title: string }> = [
      { url: galaxyUrl, title: 'Galaxy' },
    ];
    if (meta.repository && isValidUrl(meta.repository)) {
      links.push({ url: meta.repository, title: 'Repository' });
    }
    if (meta.documentation && isValidUrl(meta.documentation)) {
      links.push({ url: meta.documentation, title: 'Documentation' });
    }
    if (meta.homepage && isValidUrl(meta.homepage)) {
      links.push({ url: meta.homepage, title: 'Homepage' });
    }

    return {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name,
        title: `${collNamespace}.${collName} ${collVersion}`,
        description:
          meta.description ??
          `Ansible collection ${collNamespace}.${collName} v${collVersion}`,
        tags: ['ansible-collection'],
        links,
        annotations: {
          'backstage.io/managed-by-location': location,
          'backstage.io/managed-by-origin-location': location,
          'ansible.com/collection': `${collNamespace}.${collName}`,
          'ansible.com/version': collVersion,
          'ansible.io/collection-source': 'galaxy',
        },
      },
      spec: {
        type: 'ansible-collection',
        lifecycle: 'production',
        owner: collNamespace,
        collection_namespace: collNamespace,
        collection_name: collName,
        collection_version: collVersion,
        collection_full_name: `${collNamespace}.${collName}`,
        collection_tags: meta.tags ?? [],
        collection_authors: meta.authors ?? [],
      },
    };
  }
}
