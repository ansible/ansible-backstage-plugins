import type {
  Choice,
  PickerDefinition,
} from '@ansible/portal-core/configurable-picker';
import type { CollectionItem } from './types';
import { getCachedVersionOptions } from '@ansible/automation-content-common/collectionVersionOptions';

export type Lookup = (
  resource: string,
  context?: Record<string, string>,
) => Promise<any[]>;
const choice = (id: string, data?: unknown): Choice => ({
  id,
  label: id,
  data,
});
const name = (item: any): string =>
  typeof item === 'string' ? item : item?.name || item?.label || item?.id || '';

export function collectionsDefinition(
  lookup: Lookup,
): PickerDefinition<CollectionItem> {
  return {
    mode: 'records',
    title: 'Collections',
    addLabel: 'Add collection',
    key: row => row.name,
    label: row => row.name,
    restore: row => ({
      collection: choice(row.name),
      source: choice(row.source),
      version: row.version ? choice(row.version) : null,
    }),
    build: selected =>
      selected.collection?.id.trim() && selected.source?.id.trim()
        ? {
            name: selected.collection.id.trim(),
            source: selected.source.id,
            ...(selected.version?.id ? { version: selected.version.id } : {}),
          }
        : undefined,
    fields: [
      {
        id: 'collection',
        label: 'Collection',
        required: true,
        load: async () => {
          const collections = await lookup('collections', {
            searchQuery: 'spec.type=ansible-collection',
          });
          return collections.map(item => choice(String(name(item)), item));
        },
      },
      {
        id: 'source',
        label: 'Source',
        required: true,
        customValue: true,
        dependsOn: ['collection'],
        load: async selected => {
          const item = selected.collection?.data as any;
          const sources = item?.sources?.length
            ? item.sources
            : await lookup('collection_sources', {
                collection: selected.collection!.id,
              });
          return sources.map((source: any) =>
            choice(String(name(source)), source),
          );
        },
      },
      {
        id: 'version',
        label: 'Version',
        customValue: true,
        dependsOn: ['collection', 'source'],
        load: async selected => {
          const item = selected.collection?.data as any;
          const versions =
            getCachedVersionOptions(item, selected.source!.id) ??
            (await lookup('collection_versions', {
              collection: selected.collection!.id,
              source: selected.source!.id,
            }));
          return versions.map((version: any) => ({
            ...choice(
              String(version.name || version.label || version.version || ''),
              version,
            ),
            aliases: [version.version, version.name, version.label].filter(
              (alias): alias is string => typeof alias === 'string' && !!alias,
            ),
          }));
        },
      },
    ],
  };
}
export type Inventory = {
  id: string | number;
  name: string;
  description?: string;
  [key: string]: unknown;
};
function singleAapRecordDefinition(
  lookup: Lookup,
  options: {
    resource?: string;
    id: string;
    label: string;
    title: string;
    describe?: (row: Inventory) => string | undefined;
    selectOnlyOption?: boolean;
  },
): PickerDefinition<Inventory> {
  const toChoice = (row: Inventory): Choice => ({
    id: String(row.id),
    label: row.name,
    description: options.describe?.(row) ?? row.description,
    data: row,
  });
  return {
    mode: 'single',
    title: options.title,
    key: row => String(row.id),
    label: row => row.name,
    restore: row => ({ [options.id]: toChoice(row) }),
    build: selected => selected[options.id]?.data as Inventory | undefined,
    fields: [
      {
        id: options.id,
        label: options.label,
        selectOnlyOption: options.selectOnlyOption,
        required: options.selectOnlyOption,
        load: async () => {
          if (!options.resource) return [];
          const rows = await lookup(options.resource);
          if (
            !rows.every(
              row =>
                row &&
                (typeof row.id === 'string' || typeof row.id === 'number') &&
                typeof row.name === 'string',
            )
          )
            throw Error(`Invalid ${options.label.toLowerCase()} response`);
          return rows.map(toChoice);
        },
      },
    ],
  };
}

export function aapUrlDefinition(lookup: Lookup) {
  return singleAapRecordDefinition(lookup, {
    resource: 'aaphostname',
    id: 'aapUrl',
    label: 'AAP URL',
    title: 'AAP URL',
    selectOnlyOption: true,
  });
}

export function inventoryDefinition(lookup: Lookup) {
  return singleAapRecordDefinition(lookup, {
    resource: 'inventories',
    id: 'inventory',
    label: 'Inventory',
    title: 'AAP Inventory',
  });
}

export function executionEnvironmentDefinition(
  lookup: Lookup,
  organizationId?: number,
) {
  return singleAapRecordDefinition(lookup, {
    resource:
      organizationId === undefined
        ? undefined
        : `execution_environments:${organizationId}`,
    id: 'execution_environment',
    label: 'Execution environment',
    title: 'AAP Execution Environment',
  });
}

export type Credential = {
  id: string | number;
  name: string;
  summary_fields?: { credential_type?: { name?: string } };
  credential_type_name?: string;
  type?: string;
  [key: string]: unknown;
};

function multiAapRecordDefinition<T extends Inventory>(
  lookup: Lookup,
  options: {
    resource: string;
    title: string;
    label: string;
    describe?: (row: T) => string | undefined;
  },
): PickerDefinition<T> {
  const { resource, title, label, describe } = options;
  const toChoice = (row: T): Choice => ({
    id: String(row.id),
    label: row.name,
    description: describe?.(row) ?? row.description,
    data: row,
  });
  return {
    mode: 'multiple',
    title,
    key: row => String(row.id),
    label: row => row.name,
    restore: row => ({ [resource]: toChoice(row) }),
    build: selected => selected[resource]?.data as T | undefined,
    fields: [
      {
        id: resource,
        label,
        load: async () => {
          const rows = await lookup(resource);
          if (
            !rows.every(
              row =>
                row &&
                (typeof row.id === 'number' || typeof row.id === 'string') &&
                typeof row.name === 'string',
            )
          ) {
            throw Error(`Invalid ${label.toLowerCase()} response`);
          }
          return rows.map(toChoice);
        },
      },
    ],
  };
}

export function credentialsDefinition(lookup: Lookup) {
  return multiAapRecordDefinition<Credential>(lookup, {
    resource: 'credentials',
    title: 'AAP Credentials',
    label: 'Credentials',
    describe: row =>
      row.summary_fields?.credential_type?.name ||
      row.credential_type_name ||
      row.type,
  });
}

export function instanceGroupsDefinition(lookup: Lookup) {
  return multiAapRecordDefinition<Inventory>(lookup, {
    resource: 'instance_groups',
    title: 'AAP Instance Groups',
    label: 'Instance groups',
  });
}

export function labelsDefinition(lookup: Lookup) {
  return multiAapRecordDefinition<Inventory>(lookup, {
    resource: 'labels',
    title: 'AAP Labels',
    label: 'Labels',
  });
}

export function organizationDefinition(lookup: Lookup) {
  return singleAapRecordDefinition(lookup, {
    resource: 'organizations',
    id: 'organization',
    label: 'Organization',
    title: 'AAP Organization',
  });
}

export function scmCredentialDefinition(lookup: Lookup) {
  return singleAapRecordDefinition(lookup, {
    resource: 'credentials',
    id: 'credential',
    label: 'SCM Credential',
    title: 'AAP SCM Credential',
    describe: row => {
      const credential = row as Credential;
      return (
        credential.summary_fields?.credential_type?.name ||
        credential.credential_type_name ||
        credential.type
      );
    },
  });
}
