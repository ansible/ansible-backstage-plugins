import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { SyncOperations } from './SyncOperations';
import { isError } from '@backstage/errors';
import type { SignalsService } from '@backstage/plugin-signals-node';

export const SYNC_SIGNAL_CHANNEL = 'catalog:aap-sync-status';

export type SyncStatus = 'success' | 'failure' | null;

export type SyncSuccessDetails = {
  duplicateEntityCount?: number;
  missingOrganizations?: string[];
};

// Project scalar cause fields rather than serializing request/response objects.
function aggregateCauseDetails(cause: unknown) {
  if (!isError(cause)) {
    return { name: 'NonError', message: 'Non-Error rejection' };
  }
  const status = (cause.response as { status?: unknown } | undefined)?.status;
  return {
    name: cause.name,
    message: cause.message,
    ...(typeof status === 'number' || typeof status === 'string'
      ? { status }
      : {}),
  };
}

export class SyncStateTracker {
  readonly operations = new SyncOperations();
  private lastSyncTime: string | null = null;
  private lastFailedSyncTime: string | null = null;
  private lastSyncStatus: SyncStatus = null;
  // Number of duplicate entities skipped during most recent sync.
  private lastDuplicateEntityCount = 0;
  // Configured org names that were not present in AAP during most recent sync.
  private lastMissingOrganizations: string[] = [];
  private isSyncing = false;
  private taskId: string | undefined;
  private signals?: SignalsService;
  private providerName?: string;

  setSignals(signals: SignalsService, providerName: string): void {
    this.signals = signals;
    this.providerName = providerName;
  }

  private publishSyncSignal(syncInProgress: boolean): void {
    this.signals
      ?.publish({
        recipients: { type: 'broadcast' },
        channel: SYNC_SIGNAL_CHANNEL,
        message: {
          provider: this.providerName ?? 'unknown',
          syncInProgress,
          lastSyncTime: this.lastSyncTime,
          lastSyncStatus: this.lastSyncStatus,
          lastDuplicateEntityCount: this.lastDuplicateEntityCount,
          lastMissingOrganizations: this.lastMissingOrganizations,
          lastFailedSyncTime: this.lastFailedSyncTime,
        },
      })
      .catch(() => {});
  }

  getLastSyncTime(): string | null {
    return this.lastSyncTime;
  }

  getLastFailedSyncTime(): string | null {
    return this.lastFailedSyncTime;
  }

  getLastSyncStatus(): SyncStatus {
    return this.lastSyncStatus;
  }

  getLastDuplicateEntityCount(): number {
    return this.lastDuplicateEntityCount;
  }

  getLastMissingOrganizations(): string[] {
    return this.lastMissingOrganizations;
  }

  getIsSyncing(): boolean {
    return this.isSyncing;
  }

  getTaskId(): string | undefined {
    return this.taskId;
  }

  markSyncStarted(): void {
    this.operations.started();
    this.lastDuplicateEntityCount = 0;
    this.lastMissingOrganizations = [];
    this.isSyncing = true;
    this.publishSyncSignal(true);
  }

  // Preserve duplicate / missing-org details so consumers can surface them.
  markSyncSucceeded(details: SyncSuccessDetails | number = {}): void {
    const options: SyncSuccessDetails =
      typeof details === 'number' ? { duplicateEntityCount: details } : details;
    this.lastDuplicateEntityCount = options.duplicateEntityCount ?? 0;
    this.lastMissingOrganizations = [...(options.missingOrganizations ?? [])];
    this.lastSyncTime = new Date().toISOString();
    this.lastSyncStatus = 'success';
    this.operations.completed('success');
    this.isSyncing = false;
    this.publishSyncSignal(false);
  }

  markSyncFailed(): void {
    this.lastFailedSyncTime = new Date().toISOString();
    this.lastSyncStatus = 'failure';
    this.operations.completed('failure');
    this.isSyncing = false;
    this.publishSyncSignal(false);
  }

  createScheduleFn(
    taskRunner: SchedulerServiceTaskRunner,
    providerName: string,
    runFn: (signal?: AbortSignal) => Promise<unknown>,
    logger: LoggerService,
    errorContext: string,
  ): () => Promise<void> {
    return async () => {
      const taskId = `${providerName}:run`;
      try {
        await taskRunner.run({
          id: taskId,
          fn: async (signal?: AbortSignal) => {
            try {
              await runFn(signal);
            } catch (error) {
              if (isError(error)) {
                logger.error(
                  `Error while syncing resources from ${errorContext}`,
                  {
                    name: error.name,
                    message: error.message,
                    stack: error.stack,
                    status: (error.response as { status?: string })?.status,
                    ...(error instanceof AggregateError
                      ? { errors: error.errors.map(aggregateCauseDetails) }
                      : {}),
                  },
                );
              }
              throw error;
            }
          },
        });
        this.taskId = taskId;
      } catch (error) {
        this.taskId = undefined;
        throw error;
      }
    };
  }
}
