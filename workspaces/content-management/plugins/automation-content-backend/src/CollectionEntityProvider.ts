import type {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import type { Entity } from '@backstage/catalog-model';
import type { CollectionSource } from './collectionSources';

export class CollectionEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;

  constructor(private readonly sources: CollectionSource[]) {}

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

    if (this.sources.length === 0) return;

    const allEntities: Entity[] = [];
    let incomplete = false;

    for (const source of this.sources) {
      try {
        const result = await source.scan();
        allEntities.push(...result.entities);
        if (!result.complete) incomplete = true;
      } catch {
        incomplete = true;
      }
    }

    if (incomplete) {
      throw new Error(
        'Collection entity scan incomplete; catalog snapshot unchanged',
      );
    }

    await this.connection.applyMutation({
      type: 'full',
      entities: allEntities.map(entity => ({
        entity,
        locationKey: this.getProviderName(),
      })),
    });
  }
}
