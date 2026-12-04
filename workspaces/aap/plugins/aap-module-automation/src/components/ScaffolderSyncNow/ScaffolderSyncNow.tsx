import { useCallback, useEffect, useState } from 'react';
import {
  discoveryApiRef,
  errorApiRef,
  fetchApiRef,
  type FetchApi,
  useApi,
} from '@backstage/core-plugin-api';
import {
  NotificationProvider,
  NotificationStack,
  useIsSuperuser,
  useNotifications,
} from '@ansible/portal-plugin-sdk';
import { useRefreshControllerTemplateAccess } from '../../scaffolder/ControllerTemplateAccess';
import { SyncNowButton, type SyncNowLastSyncTime } from './SyncNowButton';
import { SyncNowDialog, type SyncNowDialogOption } from './SyncNowDialog';

type AapSyncType = 'orgsUsersTeams' | 'jobTemplates';

const SYNC_LABELS: Record<AapSyncType, string> = {
  orgsUsersTeams: 'Organizations, Users, and Teams',
  jobTemplates: 'Job Templates',
};

interface AapProviderSyncStatus {
  configured: boolean;
  operations?: Record<
    string,
    {
      state: 'pending' | 'running' | 'success' | 'failure';
      executionId?: string;
    }
  >;
  syncInProgress: boolean;
  lastSync: string | null;
  lastFailedSyncTime: string | null;
  lastSyncStatus: 'success' | 'failure' | null;
}

interface AapSyncStatus {
  orgsUsersTeams: AapProviderSyncStatus;
  jobTemplates: AapProviderSyncStatus;
}

type PendingSyncs = Map<AapSyncType, { requestId: string }>;

interface SyncStatusResponse {
  aap?: {
    orgsUsersTeams?: Partial<AapProviderSyncStatus>;
    jobTemplates?: Partial<AapProviderSyncStatus>;
  };
}

interface SyncStartResponse {
  status?: string;
  error?: string;
}

type SyncStartResult =
  | { state: 'confirmed' }
  | { state: 'unconfirmed' | 'rejected'; error: Error };

const EMPTY_PROVIDER_STATUS: AapProviderSyncStatus = {
  configured: false,
  syncInProgress: false,
  lastSync: null,
  lastFailedSyncTime: null,
  lastSyncStatus: null,
};

const AAP_SYNC_STATUS_PATH = '/ansible/sync/status/aap';
const LEGACY_SYNC_STATUS_PATH = '/ansible/sync/status?aap_entities=true';
const SYNC_STATUS_POLL_INTERVAL_MS = 1500;
const SYNC_REQUEST_TIMEOUT_MS = 10_000;
const STATUS_TIMEOUT_MESSAGE = 'Timed out checking AAP sync status';
const MAX_SYNC_STATUS_POLLS = 120;

type SyncPhase = 'idle' | 'syncing' | 'recovering';
type SyncListener = (phase: SyncPhase, status?: AapSyncStatus) => void;

function createSyncOperation() {
  let phase: SyncPhase = 'idle';
  let revision = 0;
  let status: AapSyncStatus | undefined;
  const listeners = new Set<SyncListener>();
  const jobTemplateSuccessListeners = new Set<() => void>();

  return {
    get revision() {
      return revision;
    },
    get phase() {
      return phase;
    },
    update(nextPhase: SyncPhase, nextStatus = status) {
      revision += 1;
      phase = nextPhase;
      status = phase === 'idle' ? undefined : nextStatus;
      listeners.forEach(listener => listener(phase, nextStatus));
    },
    subscribe(listener: SyncListener) {
      listeners.add(listener);
      listener(phase, status);
      return () => {
        listeners.delete(listener);
      };
    },
    notifyJobTemplateSuccess() {
      jobTemplateSuccessListeners.forEach(listener => listener());
    },
    subscribeToJobTemplateSuccess(listener: () => void) {
      jobTemplateSuccessListeners.add(listener);
      return () => {
        jobTemplateSuccessListeners.delete(listener);
      };
    },
  };
}

// All mounts in the same app share one operation, including during recovery.
const syncOperations = new WeakMap<
  FetchApi,
  ReturnType<typeof createSyncOperation>
>();

function getSyncOperation(fetchApi: FetchApi) {
  const existing = syncOperations.get(fetchApi);
  if (existing) return existing;
  const operation = createSyncOperation();
  syncOperations.set(fetchApi, operation);
  return operation;
}

export function subscribeToJobTemplateSuccess(
  fetchApi: FetchApi,
  listener: () => void,
) {
  return getSyncOperation(fetchApi).subscribeToJobTemplateSuccess(listener);
}

async function withSyncRequestDeadline<T>(
  timeoutError: Error,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(timeoutError);
      controller.abort();
    }, SYNC_REQUEST_TIMEOUT_MS);
  });

  try {
    return await Promise.race([request(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function parseSyncStatus(
  response: Response,
): Promise<SyncStatusResponse> {
  if (!response.ok) {
    throw new Error(`Failed to check sync status (${response.status})`);
  }
  return (await response.json()) as SyncStatusResponse;
}

async function readSyncStatus(
  fetchApi: FetchApi,
  baseUrl: string,
): Promise<SyncStatusResponse> {
  const primary = await withSyncRequestDeadline(
    new Error(STATUS_TIMEOUT_MESSAGE),
    async signal => {
      const response = await fetchApi.fetch(
        `${baseUrl}${AAP_SYNC_STATUS_PATH}`,
        {
          signal,
        },
      );
      // Older combined catalog installs expose only the legacy query endpoint.
      if (response.status === 404) return undefined;
      return { status: await parseSyncStatus(response) };
    },
  );

  if (primary) return primary.status;

  return withSyncRequestDeadline(
    new Error(STATUS_TIMEOUT_MESSAGE),
    async signal =>
      parseSyncStatus(
        await fetchApi.fetch(`${baseUrl}${LEGACY_SYNC_STATUS_PATH}`, {
          signal,
        }),
      ),
  );
}

function normalizeStatus(status: SyncStatusResponse): AapSyncStatus {
  if (!status.aap) {
    throw new Error('AAP sync status is unavailable');
  }

  return {
    orgsUsersTeams: {
      ...EMPTY_PROVIDER_STATUS,
      ...status.aap.orgsUsersTeams,
      configured:
        status.aap.orgsUsersTeams?.configured ??
        Boolean(status.aap.orgsUsersTeams),
    },
    jobTemplates: {
      ...EMPTY_PROVIDER_STATUS,
      ...status.aap.jobTemplates,
      configured:
        status.aap.jobTemplates?.configured ?? Boolean(status.aap.jobTemplates),
    },
  };
}

function configuredTypes(status: AapSyncStatus): AapSyncType[] {
  return (Object.keys(SYNC_LABELS) as AapSyncType[]).filter(
    type => status[type].configured,
  );
}

function getLastSyncTimes(status: AapSyncStatus): SyncNowLastSyncTime[] {
  return configuredTypes(status).map(type => ({
    label: SYNC_LABELS[type],
    time: status[type].lastSync,
  }));
}

function getDialogOptions(status: AapSyncStatus): SyncNowDialogOption[] {
  return configuredTypes(status).map(type => ({
    value: type,
    label: SYNC_LABELS[type],
    lastSyncTime: status[type].lastSync,
  }));
}

function hasRunningSync(status: AapSyncStatus): boolean {
  return (
    status.orgsUsersTeams.syncInProgress || status.jobTemplates.syncInProgress
  );
}

function collectSyncOutcomes(
  pending: PendingSyncs,
  status: AapSyncStatus,
  onSuccess: (type: AapSyncType) => void,
) {
  const failures: Error[] = [];
  for (const [type, tracked] of pending) {
    const receipt = status[type].operations?.[tracked.requestId];
    // Unknown receipts (older hosts, restarts, or another replica) are not
    // completion evidence. Continue bounded recovery without another POST.
    if (!receipt?.executionId) continue;
    if (receipt.state !== 'success' && receipt.state !== 'failure') continue;
    pending.delete(type);
    if (receipt.state === 'failure')
      failures.push(new Error(`${type} sync failed`));
    else onSuccess(type);
  }
  return failures;
}

async function requestProviderSync(
  fetchApi: FetchApi,
  baseUrl: string,
  type: AapSyncType,
  requestId: string,
): Promise<SyncStartResult> {
  const endpoint =
    type === 'orgsUsersTeams'
      ? '/ansible/sync/from-aap/orgs_users_teams'
      : '/ansible/sync/from-aap/job_templates';
  const timeoutError = new Error(
    `Timed out starting ${type} sync. Checking whether it started.`,
  );
  const unconfirmedMessage = `Could not confirm whether ${type} sync started. Checking sync status.`;
  let rejectedStatus: number | undefined;

  try {
    const result = await withSyncRequestDeadline(timeoutError, async signal => {
      const response = await fetchApi.fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'X-Portal-Sync-Request-Id': requestId },
        signal,
      });
      if (!response.ok) rejectedStatus = response.status;
      return (await response.json()) as SyncStartResponse | null;
    });
    if (rejectedStatus !== undefined) {
      return {
        state: 'rejected',
        error: new Error(
          result?.error ?? `Failed to start sync (${rejectedStatus})`,
        ),
      };
    }
    if (
      result?.status === 'sync_started' ||
      result?.status === 'already_syncing'
    ) {
      return { state: 'confirmed' };
    }
    return { state: 'unconfirmed', error: new Error(unconfirmedMessage) };
  } catch (error) {
    if (rejectedStatus !== undefined) {
      return {
        state: 'rejected',
        error: new Error(`Failed to start sync (${rejectedStatus})`),
      };
    }
    return {
      state: 'unconfirmed',
      error:
        error === timeoutError
          ? timeoutError
          : new Error(unconfirmedMessage, { cause: error }),
    };
  }
}

async function startSelectedSyncs(
  selected: readonly AapSyncType[],
  readStatus: () => Promise<{ baseUrl: string; status: AapSyncStatus }>,
  start: (
    baseUrl: string,
    type: AapSyncType,
    requestId: string,
  ) => Promise<SyncStartResult>,
) {
  const pending: PendingSyncs = new Map();
  const errors: Error[] = [];
  const warnings: Error[] = [];

  // Start providers in selection order and keep going if one fails.
  await selected.reduce(
    (previous, type) =>
      previous.then(async () => {
        let beforeStart: Awaited<ReturnType<typeof readStatus>>;
        try {
          // Recheck provider availability before each request.
          beforeStart = await readStatus();
        } catch (error) {
          errors.push(
            error instanceof Error
              ? error
              : new Error(
                  `Failed to check status before starting ${type} sync`,
                ),
          );
          return;
        }
        const provider = beforeStart.status[type];
        if (!provider.configured || !provider.operations) {
          errors.push(
            new Error(
              `Tracked ${type} sync is unavailable. Check the AAP catalog backend installation.`,
            ),
          );
          return;
        }
        const requestId = Array.from(
          crypto.getRandomValues(new Uint8Array(16)),
          byte => byte.toString(16).padStart(2, '0'),
        ).join('');
        const result = await start(beforeStart.baseUrl, type, requestId);
        if (result.state === 'rejected') {
          errors.push(result.error);
          return;
        }
        if (result.state === 'unconfirmed') warnings.push(result.error);
        pending.set(type, { requestId });
      }),
    Promise.resolve(),
  );

  return { pending, errors, warnings };
}

function monitorSyncs(
  pending: PendingSyncs,
  refresh: () => Promise<AapSyncStatus>,
  errors: Error[],
  onSuccess: (type: AapSyncType) => void,
): Promise<void> {
  async function poll(remaining: number): Promise<void> {
    if (pending.size === 0) return;
    if (remaining === 0) {
      throw new Error('Timed out waiting for AAP sync to finish');
    }

    await new Promise(resolve =>
      setTimeout(resolve, SYNC_STATUS_POLL_INTERVAL_MS),
    );
    errors.push(...collectSyncOutcomes(pending, await refresh(), onSuccess));
    await poll(remaining - 1);
  }

  return poll(MAX_SYNC_STATUS_POLLS);
}

function recoverSyncs(
  pending: PendingSyncs,
  refresh: () => Promise<AapSyncStatus>,
  report: (error: Error) => void,
  onSuccess: (type: AapSyncType) => void,
): Promise<void> {
  async function poll(unconfirmedPolls: number): Promise<void> {
    await new Promise(resolve =>
      setTimeout(resolve, SYNC_STATUS_POLL_INTERVAL_MS),
    );
    const status = await refresh().catch(() => undefined);
    if (status) {
      collectSyncOutcomes(pending, status, onSuccess).forEach(report);
    }

    if (pending.size === 0) return;
    const confirmedRunning =
      status &&
      [...pending].some(
        ([type, { requestId }]) =>
          status[type].operations?.[requestId]?.state === 'running',
      );
    const unconfirmed = confirmedRunning ? 0 : unconfirmedPolls + 1;
    if (unconfirmed >= MAX_SYNC_STATUS_POLLS) {
      report(new Error('Timed out confirming AAP sync status'));
      return;
    }
    await poll(unconfirmed);
  }

  return poll(0);
}

/** AAP sync action with source selection for the native Scaffolder templates page. */
export function ScaffolderSyncNow() {
  return (
    <NotificationProvider>
      <ScaffolderSyncNowAction />
    </NotificationProvider>
  );
}

function ScaffolderSyncNowAction() {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const errorApi = useApi(errorApiRef);
  const { notifications, showNotification, removeNotification } =
    useNotifications();
  const { isSuperuser, loading: checkingPermission } = useIsSuperuser();
  const refreshControllerAccess = useRefreshControllerTemplateAccess();
  const operation = getSyncOperation(fetchApi);
  const [phase, setPhase] = useState(operation.phase);
  const [statusLoading, setStatusLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<AapSyncStatus>({
    orgsUsersTeams: EMPTY_PROVIDER_STATUS,
    jobTemplates: EMPTY_PROVIDER_STATUS,
  });
  const syncInProgress = hasRunningSync(syncStatus);
  const syncBusy = syncInProgress || phase !== 'idle';

  const fetchCurrentStatus = useCallback(async () => {
    const baseUrl = await discoveryApi.getBaseUrl('catalog');
    const response = await readSyncStatus(fetchApi, baseUrl);
    return { baseUrl, status: normalizeStatus(response) };
  }, [discoveryApi, fetchApi]);

  useEffect(() => {
    if (checkingPermission || !isSuperuser) return undefined;
    if (operation.phase !== 'idle') {
      setStatusLoading(false);
      return undefined;
    }

    let mounted = true;
    const revision = operation.revision;
    setStatusLoading(true);
    void fetchCurrentStatus()
      .then(({ status }) => {
        if (
          mounted &&
          operation.phase === 'idle' &&
          operation.revision === revision
        )
          setSyncStatus(status);
      })
      .catch(error => {
        if (mounted) {
          errorApi.post(
            error instanceof Error
              ? error
              : new Error('Failed to load AAP sync status'),
          );
        }
      })
      .finally(() => {
        if (mounted) setStatusLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [
    checkingPermission,
    errorApi,
    fetchCurrentStatus,
    isSuperuser,
    operation,
  ]);

  useEffect(
    () =>
      operation.subscribe((nextPhase, status) => {
        setPhase(nextPhase);
        if (status) setSyncStatus(status);
      }),
    [operation],
  );

  useEffect(() => {
    if (
      checkingPermission ||
      !isSuperuser ||
      phase !== 'idle' ||
      !syncInProgress
    ) {
      return undefined;
    }

    let cancelled = false;
    let timer = setTimeout(refresh, SYNC_STATUS_POLL_INTERVAL_MS);

    async function refresh() {
      // Keep the last known running status on a transient refresh failure.
      const revision = operation.revision;
      const result = await fetchCurrentStatus().catch(() => undefined);
      if (
        cancelled ||
        operation.phase !== 'idle' ||
        operation.revision !== revision
      )
        return;

      if (result) setSyncStatus(result.status);
      if (!result || hasRunningSync(result.status)) {
        timer = setTimeout(refresh, SYNC_STATUS_POLL_INTERVAL_MS);
      }
    }

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    checkingPermission,
    fetchCurrentStatus,
    isSuperuser,
    operation,
    phase,
    syncInProgress,
  ]);

  const handleOpenDialog = useCallback(() => {
    setDialogOpen(true);
    const revision = operation.revision;
    void fetchCurrentStatus()
      .then(({ status }) => {
        if (operation.phase === 'idle' && operation.revision === revision)
          setSyncStatus(status);
      })
      .catch(error => {
        errorApi.post(
          error instanceof Error
            ? error
            : new Error('Failed to load AAP sync status'),
        );
      });
  }, [errorApi, fetchCurrentStatus, operation]);

  const handleSync = useCallback(
    async (selectedValues: string[]) => {
      setDialogOpen(false);
      if (selectedValues.length === 0 || operation.phase !== 'idle') return;

      const selected = selectedValues.filter(
        (value): value is AapSyncType =>
          value === 'orgsUsersTeams' || value === 'jobTemplates',
      );
      if (selected.length === 0) return;

      const errors: Error[] = [];
      let pending: PendingSyncs | undefined;
      operation.update('syncing');
      const readAndPublishStatus = async () => {
        const result = await fetchCurrentStatus();
        operation.update(operation.phase, result.status);
        return result;
      };
      const refresh = async () => (await readAndPublishStatus()).status;
      const notifySuccess = (type: AapSyncType) => {
        showNotification({
          title: 'Sync completed',
          description: `${SYNC_LABELS[type]} synced successfully.`,
          severity: 'success',
        });
        if (type !== 'jobTemplates') return;
        const refreshList = operation.notifyJobTemplateSuccess;
        if (refreshControllerAccess) {
          void refreshControllerAccess().then(refreshList, refreshList);
        } else {
          refreshList();
        }
      };

      try {
        try {
          const started = await startSelectedSyncs(
            selected,
            readAndPublishStatus,
            (baseUrl, type, requestId) =>
              requestProviderSync(fetchApi, baseUrl, type, requestId),
          );
          pending = started.pending;
          errors.push(...started.errors);
          for (const warning of started.warnings) errorApi.post(warning);

          await monitorSyncs(pending, refresh, errors, notifySuccess);
        } catch (error) {
          errors.push(
            error instanceof Error
              ? error
              : new Error('Failed to sync AAP resources'),
          );
        }
        if (errors.length > 0) {
          errorApi.post(
            errors.length === 1
              ? errors[0]
              : new Error(errors.map(error => error.message).join('; ')),
          );
        }
        if (pending?.size) {
          operation.update('recovering');
          await recoverSyncs(
            pending,
            refresh,
            error => errorApi.post(error),
            notifySuccess,
          );
        }
      } finally {
        operation.update('idle');
      }
    },
    [
      errorApi,
      fetchApi,
      fetchCurrentStatus,
      operation,
      refreshControllerAccess,
      showNotification,
    ],
  );

  if (!checkingPermission && !isSuperuser) return null;

  const lastSyncTimes = getLastSyncTimes(syncStatus);
  const options = getDialogOptions(syncStatus);

  return (
    <>
      <SyncNowButton
        onClick={handleOpenDialog}
        disabled={checkingPermission || statusLoading || syncBusy}
        loading={phase === 'syncing'}
        checkingPermission={checkingPermission || statusLoading}
        disabledReason={syncBusy ? 'Sync in progress...' : undefined}
        lastSyncTimes={lastSyncTimes}
      />
      <SyncNowDialog
        open={dialogOpen}
        title="AAP synchronization options"
        options={options}
        onCancel={() => setDialogOpen(false)}
        onConfirm={selected => void handleSync(selected)}
      />
      <NotificationStack
        notifications={notifications}
        onClose={removeNotification}
      />
    </>
  );
}
