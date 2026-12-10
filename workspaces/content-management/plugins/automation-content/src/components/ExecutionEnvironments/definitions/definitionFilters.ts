import type { Entity } from '@backstage/catalog-model';
import { EntityTagFilter } from '@backstage/plugin-catalog-react';

/** URL query values are untrusted and may contain nested objects or arrays. */
export function normalizeDefinitionFilterValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      values.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      ),
    ),
  ];
}

/** Match the Catalog backend's OR semantics for both rows and pagination/counts. */
export class EEAnyTagFilter extends EntityTagFilter {
  filterEntity(entity: Entity): boolean {
    const tags = (entity.metadata.tags ?? []).map(tag =>
      tag.toLocaleLowerCase('en-US'),
    );
    return (
      this.values.length === 0 ||
      this.values.some(value =>
        tags.includes(value.trim().toLocaleLowerCase('en-US')),
      )
    );
  }
}
