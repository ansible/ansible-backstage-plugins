import { Entity } from '@backstage/catalog-model';
import {
  formatTimeAgo,
  buildSourceString,
  getSourceUrl,
  getCollectionFullName,
  compareVersions,
  sortEntities,
  filterLatestVersions,
  getUniqueFilters,
  filterCollectionsByRepository,
} from './utils';

describe('CollectionsCatalog utils', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-06-15T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('formatTimeAgo', () => {
    it('returns "Unknown" for undefined', () => {
      expect(formatTimeAgo(undefined)).toBe('Unknown');
    });

    it('returns "Unknown" for null-like', () => {
      expect(formatTimeAgo(undefined)).toBe('Unknown');
    });

    it('returns "Just now" for dates within the last minute', () => {
      const d = new Date('2024-06-15T11:59:30Z');
      expect(formatTimeAgo(d)).toBe('Just now');
      expect(formatTimeAgo(d.toISOString())).toBe('Just now');
    });

    it('returns "X minute(s) ago" for last hour', () => {
      expect(formatTimeAgo(new Date('2024-06-15T11:30:00Z'))).toBe(
        '30 minutes ago',
      );
      expect(formatTimeAgo(new Date('2024-06-15T11:59:00Z'))).toBe(
        '1 minute ago',
      );
    });

    it('returns "X hour(s) ago" for last day', () => {
      expect(formatTimeAgo(new Date('2024-06-15T10:00:00Z'))).toBe(
        '2 hours ago',
      );
      expect(formatTimeAgo(new Date('2024-06-15T11:00:00Z'))).toBe(
        '1 hour ago',
      );
    });

    it('returns "X day(s) ago" for last ~30 days', () => {
      expect(formatTimeAgo(new Date('2024-06-14T12:00:00Z'))).toBe('1 day ago');
      expect(formatTimeAgo(new Date('2024-06-13T12:00:00Z'))).toBe(
        '2 days ago',
      );
    });

    it('returns "X month(s) ago" for older', () => {
      expect(formatTimeAgo(new Date('2024-05-15T12:00:00Z'))).toBe(
        '1 month ago',
      );
      expect(formatTimeAgo(new Date('2024-04-15T12:00:00Z'))).toBe(
        '2 months ago',
      );
    });
  });

  describe('buildSourceString', () => {
    it('returns "Private Automation Hub" for PAH without repository', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: { 'ansible.io/collection-source': 'pah' },
        },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe('Private Automation Hub');
    });

    it('returns "Private Automation Hub (repo)" for PAH with repository', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: {
            'ansible.io/collection-source': 'pah',
            'ansible.io/collection-source-repository': 'my-repo',
          },
        },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe(
        'Private Automation Hub (my-repo)',
      );
    });

    it('returns "unknown" when no annotations at all', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe('unknown');
    });

    it('returns scmProvider only when host/repo missing', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: { 'ansible.io/scm-provider': 'github' },
        },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe('github');
    });

    it('returns "scmProvider@host/repo.git" for SCM with host and repo', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: {
            'ansible.io/scm-provider': 'github',
            'ansible.io/scm-host': 'github.com',
            'ansible.io/scm-repository': 'org/repo',
          },
        },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe('github@github.com/org/repo.git');
    });

    it('returns "OCI Registry (name)" for oci repositories', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'zot-namespace-name-version',
          annotations: {
            'ansible.io/collection-source': 'oci-registry',
            'ansible.com/registry': 'zot',
          },
        },
        spec: {},
      };
      expect(buildSourceString(entity)).toBe('OCI Registry (zot)');
    });
  });

  describe('getSourceUrl', () => {
    it('returns undefined when no source url', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: {},
      };
      expect(getSourceUrl(entity)).toBeUndefined();
    });

    it('returns backstage.io/source-url for PAH', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: {
            'ansible.io/collection-source': 'pah',
            'backstage.io/source-url': 'https://example.com/source',
          },
        },
        spec: {},
      };
      expect(getSourceUrl(entity)).toBe('https://example.com/source');
    });

    it('strips "url:" prefix from backstage.io/source-location', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: {
            'backstage.io/source-location': 'url:https://github.com/org/repo',
          },
        },
        spec: {},
      };
      expect(getSourceUrl(entity)).toBe('https://github.com/org/repo');
    });

    it('returns source-location as-is when not url: prefix', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'c',
          annotations: {
            'backstage.io/source-location': 'https://github.com/org/repo',
          },
        },
        spec: {},
      };
      expect(getSourceUrl(entity)).toBe('https://github.com/org/repo');
    });
  });

  describe('getCollectionFullName', () => {
    it('uses spec.collection_full_name when present', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: { collection_full_name: 'MyNamespace.MyCollection' } as any,
      };
      expect(getCollectionFullName(entity)).toBe('mynamespace.mycollection');
    });

    it('builds from namespace and name when full_name missing', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: {
          collection_namespace: 'Ns',
          collection_name: 'Col',
        } as any,
      };
      expect(getCollectionFullName(entity)).toBe('ns.col');
    });

    it('handles empty spec', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: {},
      };
      expect(getCollectionFullName(entity)).toBe('.');
    });

    it('handles undefined spec', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
      } as Entity;
      expect(getCollectionFullName(entity)).toBe('.');
    });

    it('handles non-string namespace and name', () => {
      const entity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'c' },
        spec: {
          collection_namespace: 123,
          collection_name: null,
        } as any,
      };
      expect(getCollectionFullName(entity)).toBe('.');
    });
  });

  describe('compareVersions', () => {
    it('returns 0 for equal versions', () => {
      expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
      expect(compareVersions('2.1.3', '2.1.3')).toBe(0);
    });

    it('returns 1 when first is greater', () => {
      expect(compareVersions('2.0.0', '1.0.0')).toBe(1);
      expect(compareVersions('1.1.0', '1.0.0')).toBe(1);
      expect(compareVersions('1.0.1', '1.0.0')).toBe(1);
    });

    it('returns -1 when second is greater', () => {
      expect(compareVersions('1.0.0', '2.0.0')).toBe(-1);
      expect(compareVersions('1.0.0', '1.1.0')).toBe(-1);
    });

    it('handles different segment lengths', () => {
      expect(compareVersions('1.0', '1.0.0')).toBe(0);
      expect(compareVersions('1.0.1', '1.0')).toBe(1);
    });
  });

  describe('sortEntities', () => {
    it('sorts by collection full name', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'z' },
          spec: { collection_full_name: 'z.z' } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'a' },
          spec: { collection_full_name: 'a.a' } as any,
        },
      ];
      const sorted = sortEntities(entities);
      expect(getCollectionFullName(sorted[0])).toBe('a.a');
      expect(getCollectionFullName(sorted[1])).toBe('z.z');
    });

    it('does not mutate original array', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'b' },
          spec: { collection_full_name: 'b.b' } as any,
        },
      ];
      sortEntities(entities);
      expect(entities[0].metadata.name).toBe('b');
    });
  });

  describe('filterLatestVersions', () => {
    it('keeps one entity per fullName+sourceId with highest version', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-1',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-2',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '2.0.0',
          } as any,
        },
      ];
      const result = filterLatestVersions(entities);
      expect(result).toHaveLength(1);
      expect(result[0].spec?.collection_version).toBe('2.0.0');
    });

    it('uses fallback version when collection_version is missing', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-1',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
          } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-2',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
      ];
      const result = filterLatestVersions(entities);
      expect(result).toHaveLength(1);
      expect(result[0].spec?.collection_version).toBe('1.0.0');
    });

    it('uses fallback source-id when discovery-source-id is missing', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'a-1' },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'a-2' },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '2.0.0',
          } as any,
        },
      ];
      const result = filterLatestVersions(entities);
      expect(result).toHaveLength(1);
      expect(result[0].spec?.collection_version).toBe('2.0.0');
    });

    it('keeps existing entity when it has higher version', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-2',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '2.0.0',
          } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a-1',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
      ];
      const result = filterLatestVersions(entities);
      expect(result).toHaveLength(1);
      expect(result[0].spec?.collection_version).toBe('2.0.0');
    });

    it('keeps separate entities for different sourceIds', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a',
            annotations: { 'ansible.io/discovery-source-id': 'src1' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'b',
            annotations: { 'ansible.io/discovery-source-id': 'src2' },
          },
          spec: {
            collection_full_name: 'ns.col',
            collection_version: '1.0.0',
          } as any,
        },
      ];
      const result = filterLatestVersions(entities);
      expect(result).toHaveLength(2);
    });
  });

  describe('getUniqueFilters', () => {
    it('returns empty arrays when entities is empty', () => {
      const { sources, tags } = getUniqueFilters([]);
      expect(sources).toEqual([]);
      expect(tags).toEqual([]);
    });

    it('extracts unique sources and tags from entities', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a',
            tags: ['tag1', 'ansible-collection'],
            annotations: {
              'ansible.io/collection-source': 'pah',
              'ansible.io/collection-source-repository': 'repo1',
            },
          },
          spec: {},
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'b',
            tags: ['tag2'],
            annotations: {
              'ansible.io/scm-host-name': 'github.com',
            },
          },
          spec: {},
        },
      ];
      const { sources, tags } = getUniqueFilters(entities);
      expect(sources).toEqual(expect.arrayContaining(['repo1', 'github.com']));
      expect(sources).toHaveLength(2);
      expect(tags).toEqual(expect.arrayContaining(['tag1', 'tag2']));
      expect(tags).not.toContain('ansible-collection');
    });

    it('excludes PAH entity when repository is not a string', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a',
            tags: [],
            annotations: {
              'ansible.io/collection-source': 'pah',
              'ansible.io/collection-source-repository': 123 as any,
            },
          },
          spec: {},
        },
      ];
      const { sources } = getUniqueFilters(entities);
      expect(sources).toHaveLength(0);
    });

    it('excludes entity when scm-host-name is not a string', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a',
            tags: [],
            annotations: {
              'ansible.io/scm-host-name': null as unknown as string,
            },
          },
          spec: {},
        },
      ];
      const { sources } = getUniqueFilters(entities);
      expect(sources).toHaveLength(0);
    });

    it('handles entities with no annotations', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'a', tags: ['t1'] },
          spec: {},
        },
      ];
      const { sources, tags } = getUniqueFilters(entities);
      expect(sources).toHaveLength(0);
      expect(tags).toEqual(['t1']);
    });

    it('sorts sources and tags', () => {
      const entities: Entity[] = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'b',
            tags: ['z-tag'],
            annotations: { 'ansible.io/scm-host-name': 'z-host' },
          },
          spec: {},
        },
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'a',
            tags: ['a-tag'],
            annotations: { 'ansible.io/scm-host-name': 'a-host' },
          },
          spec: {},
        },
      ];
      const { sources, tags } = getUniqueFilters(entities);
      expect(sources).toEqual(['a-host', 'z-host']);
      expect(tags).toEqual(['a-tag', 'z-tag']);
    });
  });

  describe('filterCollectionsByRepository', () => {
    const createCollection = (
      name: string,
      annotations: Record<string, string> = {},
    ): Entity => ({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name, annotations },
      spec: {},
    });

    const createRepoEntity = (
      name: string,
      annotations: Record<string, string> = {},
      spec: Record<string, unknown> = {},
    ): Entity => ({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name, annotations },
      spec: spec as Entity['spec'],
    });

    it('filters by repository_collections when present in spec', () => {
      const collections = [
        createCollection('collection-a'),
        createCollection('collection-b'),
        createCollection('collection-c'),
      ];

      const repoEntity = createRepoEntity(
        'my-repo',
        {},
        { repository_collections: ['collection-a', 'collection-c'] },
      );

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(2);
      expect(result.map(c => c.metadata.name)).toEqual([
        'collection-a',
        'collection-c',
      ]);
    });

    it('filters by SCM annotations when no repository_collections', () => {
      const collections = [
        createCollection('collection-a', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'my-org',
          'ansible.io/scm-repository': 'my-repo',
        }),
        createCollection('collection-b', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'other-org',
          'ansible.io/scm-repository': 'other-repo',
        }),
      ];

      const repoEntity = createRepoEntity('my-repo', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'my-org',
        'ansible.io/scm-repository': 'my-repo',
      });

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(1);
      expect(result[0].metadata.name).toBe('collection-a');
    });

    it('handles case insensitive provider matching', () => {
      const collections = [
        createCollection('collection-a', {
          'ansible.io/scm-provider': 'GITHUB',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'my-org',
          'ansible.io/scm-repository': 'my-repo',
        }),
      ];

      const repoEntity = createRepoEntity('my-repo', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'my-org',
        'ansible.io/scm-repository': 'my-repo',
      });

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(1);
    });

    it('returns empty array when no collections match', () => {
      const collections = [
        createCollection('collection-a', {
          'ansible.io/scm-provider': 'gitlab',
          'ansible.io/scm-host': 'gitlab.com',
          'ansible.io/scm-organization': 'other-org',
          'ansible.io/scm-repository': 'other-repo',
        }),
      ];

      const repoEntity = createRepoEntity('my-repo', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'my-org',
        'ansible.io/scm-repository': 'my-repo',
      });

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(0);
    });

    it('filters non-string values from repository_collections', () => {
      const collections = [
        createCollection('collection-a'),
        createCollection('collection-b'),
      ];

      const repoEntity = createRepoEntity(
        'my-repo',
        {},
        {
          repository_collections: [
            'collection-a',
            null,
            undefined,
            123,
          ] as unknown as string[],
        },
      );

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(1);
      expect(result[0].metadata.name).toBe('collection-a');
    });

    it('returns all matching collections when annotations match', () => {
      const collections = [
        createCollection('collection-a', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'my-org',
          'ansible.io/scm-repository': 'my-repo',
        }),
        createCollection('collection-b', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'my-org',
          'ansible.io/scm-repository': 'my-repo',
        }),
        createCollection('collection-c', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'other-org',
          'ansible.io/scm-repository': 'my-repo',
        }),
      ];

      const repoEntity = createRepoEntity('my-repo', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'my-org',
        'ansible.io/scm-repository': 'my-repo',
      });

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(2);
      expect(result.map(c => c.metadata.name)).toEqual([
        'collection-a',
        'collection-b',
      ]);
    });

    it('falls back to annotation matching when spec has no repository_collections', () => {
      const collections = [
        createCollection('c1', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'org',
          'ansible.io/scm-repository': 'repo',
        }),
      ];
      const repoEntity = createRepoEntity('r', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'org',
        'ansible.io/scm-repository': 'repo',
      });
      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(1);
    });

    it('handles repo entity with undefined spec and mismatched annotations', () => {
      const collections = [
        createCollection('c1', {
          'ansible.io/scm-provider': 'github',
          'ansible.io/scm-host': 'github.com',
          'ansible.io/scm-organization': 'org',
          'ansible.io/scm-repository': 'repo',
        }),
      ];
      const repoEntity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'r' },
      } as Entity;
      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(0);
    });

    it('handles collection with no annotations object during annotation matching', () => {
      const collections = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'c1' },
          spec: {},
        } as Entity,
      ];
      const repoEntity = createRepoEntity('r', {
        'ansible.io/scm-provider': 'github',
        'ansible.io/scm-host': 'github.com',
        'ansible.io/scm-organization': 'org',
        'ansible.io/scm-repository': 'repo',
      });
      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(0);
    });

    it('handles collection without metadata name', () => {
      const collections = [
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: undefined as unknown as string },
        } as Entity,
      ];

      const repoEntity = createRepoEntity(
        'my-repo',
        {},
        { repository_collections: ['collection-a'] },
      );

      const result = filterCollectionsByRepository(collections, repoEntity);
      expect(result).toHaveLength(0);
    });
  });
});
