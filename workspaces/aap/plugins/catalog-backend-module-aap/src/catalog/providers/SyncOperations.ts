import { randomUUID } from 'node:crypto';
import { ConflictError } from '@backstage/errors';

export type SyncOperation = {
  state: 'pending' | 'running' | 'success' | 'failure';
  executionId?: string;
};

const RETENTION_MS = 60 * 60 * 1000;
const MAX_OPERATIONS = 100;

/**
 * Correlates manual requests with the provider execution they join. A request
 * joins the active execution, or the next execution if the provider is idle.
 * Receipts have the same process lifetime as the provider's other sync status.
 * A missing receipt must never be interpreted as successful completion.
 */
export class SyncOperations {
  private executionId?: string;
  private readonly operations = new Map<
    string,
    SyncOperation & { updatedAt: number }
  >();

  reserve(id: string): { existing: boolean; running: boolean } {
    this.prune();
    const previous = this.operations.get(id);
    if (previous)
      return { existing: true, running: previous.state === 'running' };
    if (this.operations.size >= MAX_OPERATIONS) {
      throw new ConflictError('Too many tracked sync requests. Retry later.');
    }
    this.operations.set(id, {
      state: this.executionId ? 'running' : 'pending',
      executionId: this.executionId,
      updatedAt: Date.now(),
    });
    return { existing: false, running: Boolean(this.executionId) };
  }

  started(): void {
    this.executionId = randomUUID();
    for (const operation of this.operations.values()) {
      if (operation.state === 'pending') {
        operation.state = 'running';
        operation.executionId = this.executionId;
        operation.updatedAt = Date.now();
      }
    }
  }

  completed(state: 'success' | 'failure'): void {
    for (const operation of this.operations.values()) {
      if (
        operation.state === 'running' &&
        operation.executionId === this.executionId
      ) {
        operation.state = state;
        operation.updatedAt = Date.now();
      }
    }
    this.executionId = undefined;
  }

  reject(id: string): void {
    // A trigger error must not discard a request already claimed by a run.
    if (this.operations.get(id)?.state === 'pending')
      this.operations.delete(id);
  }

  snapshot(): Record<string, SyncOperation> {
    this.prune();
    return Object.fromEntries(
      [...this.operations].map(([id, { state, executionId }]) => [
        id,
        { state, executionId },
      ]),
    );
  }

  private prune(): void {
    const cutoff = Date.now() - RETENTION_MS;
    for (const [id, operation] of this.operations) {
      if (operation.updatedAt < cutoff) this.operations.delete(id);
    }
  }
}
