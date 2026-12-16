import type { Entity } from '@backstage/catalog-model';

export interface CollectionScanResult {
  entities: Entity[];
  complete: boolean;
}

export interface CollectionSource {
  readonly name: string;
  scan(): Promise<CollectionScanResult>;
}
