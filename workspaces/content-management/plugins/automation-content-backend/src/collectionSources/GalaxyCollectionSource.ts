import type { Entity } from '@backstage/catalog-model';
import { entityName, isValidUrl } from '../collectionEntityHelpers';
import type {
  CollectionSource,
  CollectionScanResult,
} from './CollectionSource';

export interface GalaxyConfig {
  /** Display name used in entity names and the `collection-source` annotation. */
  name?: string;
  baseUrl: string;
  /** Override the default Galaxy v3 collections index path. */
  apiPath?: string;
  /** Bearer token for authenticated endpoints. */
  token?: string;
  /** SSO token exchange config for offline tokens (e.g. console.redhat.com). */
  sso?: {
    url: string;
    clientId: string;
    offlineToken: string;
  };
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
const DEFAULT_API_PATH =
  '/api/v3/plugin/ansible/content/published/collections/index/';

export class GalaxyCollectionSource implements CollectionSource {
  readonly name: string;
  private readonly collectionsPath: string;
  private headers: Record<string, string> = {};

  constructor(
    private readonly config: GalaxyConfig,
    private readonly fetchApi: { fetch: typeof fetch } = {
      fetch: globalThis.fetch,
    },
  ) {
    this.name = config.name ?? 'galaxy';
    this.collectionsPath = config.apiPath ?? DEFAULT_API_PATH;
  }

  private async resolveHeaders(): Promise<Record<string, string>> {
    if (this.config.sso) {
      const accessToken = await this.exchangeToken(this.config.sso);
      return { Authorization: `Bearer ${accessToken}` };
    }
    if (this.config.token) {
      return { Authorization: `Bearer ${this.config.token}` };
    }
    return {};
  }

  private async exchangeToken(
    sso: NonNullable<GalaxyConfig['sso']>,
  ): Promise<string> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: sso.clientId,
      refresh_token: sso.offlineToken,
    });
    const res = await this.fetchApi.fetch(sso.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(
        `SSO token exchange failed: ${res.status} ${res.statusText}`,
      );
    }
    const data: { access_token: string } = await res.json();
    return data.access_token;
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await this.fetchApi.fetch(url, { headers: this.headers });
    if (!res.ok) {
      throw new Error(`Galaxy API error: ${res.status} ${res.statusText}`);
    }
    return res.json() as Promise<T>;
  }

  async scan(): Promise<CollectionScanResult> {
    this.headers = await this.resolveHeaders();
    const entities: Entity[] = [];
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
            entities.push(this.toEntity(detail));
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
        entities.push(this.toEntity(detail));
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
    let path = `${this.collectionsPath}?namespace=${encodeURIComponent(namespace)}&limit=${PAGE_SIZE}&offset=0`;

    while (path) {
      const page = await this.fetchJson<GalaxyCollectionIndex>(
        `${this.config.baseUrl}${path}`,
      );
      all.push(...page.data);
      path = page.links.next ?? '';
    }

    return all;
  }

  private async getCollection(fqcn: string): Promise<GalaxyCollectionEntry> {
    const [namespace, name] = fqcn.split('.');
    const path = `${this.collectionsPath}${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/`;
    return this.fetchJson<GalaxyCollectionEntry>(
      `${this.config.baseUrl}${path}`,
    );
  }

  private async getVersionDetail(
    namespace: string,
    name: string,
    version: string,
  ): Promise<GalaxyVersionDetail> {
    const path = `${this.collectionsPath}${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/`;
    return this.fetchJson<GalaxyVersionDetail>(`${this.config.baseUrl}${path}`);
  }

  private toEntity(detail: GalaxyVersionDetail): Entity {
    const collNamespace = detail.namespace.name;
    const collName = detail.name;
    const collVersion = detail.version;
    const meta = detail.metadata;

    const name = entityName([this.name, collNamespace, collName, collVersion]);
    const galaxyUrl = `${this.config.baseUrl}/ui/repo/published/${collNamespace}/${collName}`;
    const location = `${this.name}:${collNamespace}/${collName}@${collVersion}`;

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
          'ansible.io/collection-source': this.name,
          'ansible.io/is-latest-version': 'true',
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
