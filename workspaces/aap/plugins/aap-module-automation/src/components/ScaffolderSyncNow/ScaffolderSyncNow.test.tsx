import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import {
  discoveryApiRef,
  errorApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { TemplatesSyncTestEntry } from './TemplatesSync.test-utils';

const postToast = jest.fn();

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: jest.fn(),
}));

jest.mock('@ansible/portal-plugin-sdk', () => ({
  ...jest.requireActual('@ansible/portal-plugin-sdk'),
  useIsSuperuser: () => ({ isSuperuser: true, loading: false }),
}));

afterEach(() => {
  postToast.mockClear();
  jest.useRealTimers();
});

const baseUrl = 'http://localhost:7007/api/catalog';
const statusUrl = `${baseUrl}/ansible/sync/status/aap`;
const legacyStatusUrl = `${baseUrl}/ansible/sync/status?aap_entities=true`;
const orgsUrl = `${baseUrl}/ansible/sync/from-aap/orgs_users_teams`;
const jobsUrl = `${baseUrl}/ansible/sync/from-aap/job_templates`;

type ProviderFixture = {
  syncInProgress?: boolean;
  lastSync?: string | null;
  lastFailedSyncTime?: string | null;
  lastSyncStatus?: string | null;
};

// Existing scenarios describe execution transitions through status fixtures.
// Supply explicit request receipts for those transitions, as the backend now
// does. Receipt-specific regressions below use raw responses instead.
function withReceiptFixtures(
  fetch: (url: string, init?: RequestInit) => Promise<unknown>,
) {
  const requests = new Map<
    string,
    { id: string; before?: ProviderFixture; running: boolean; state: string }
  >();
  let latest: Record<string, ProviderFixture> = {};
  return async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const type = url === jobsUrl ? 'jobTemplates' : 'orgsUsersTeams';
      requests.set(type, {
        id: new Headers(init.headers).get('X-Portal-Sync-Request-Id')!,
        before: latest[type],
        running: false,
        state: 'pending',
      });
    }
    const response = (await fetch(url, init)) as Response;
    if (url !== statusUrl && url !== legacyStatusUrl) return response;
    return {
      ...response,
      json: async () => {
        const payload = await response.json();
        if (!payload.aap) return payload;
        latest = payload.aap;
        for (const [type, provider] of Object.entries(payload.aap) as [
          string,
          ProviderFixture,
        ][]) {
          const receipt = requests.get(type);
          if (receipt) {
            if (provider.syncInProgress) {
              receipt.running = true;
              receipt.state = 'running';
            } else if (
              provider.lastFailedSyncTime &&
              provider.lastFailedSyncTime !== receipt.before?.lastFailedSyncTime
            )
              receipt.state = 'failure';
            else if (
              receipt.running ||
              (provider.lastSync &&
                provider.lastSync !== receipt.before?.lastSync)
            )
              receipt.state = 'success';
          }
          payload.aap[type] = {
            ...provider,
            configured: true,
            operations: receipt
              ? {
                  [receipt.id]: {
                    state: receipt.state,
                    executionId:
                      receipt.state === 'pending'
                        ? undefined
                        : 'fixture-execution',
                  },
                }
              : {},
          };
        }
        return payload;
      },
    };
  };
}

function mockSyncNowApis(
  fetch: (url: string, init?: RequestInit) => Promise<unknown>,
  raw = false,
) {
  const post = jest.fn();
  const apis = new Map<unknown, unknown>([
    [discoveryApiRef, { getBaseUrl: async () => baseUrl }],
    [errorApiRef, { post }],
    [toastApiRef, { post: postToast }],
    [fetchApiRef, { fetch: raw ? fetch : withReceiptFixtures(fetch) }],
  ]);
  jest.mocked(useApi).mockImplementation(ref => apis.get(ref) as never);
  return post;
}

function renderSyncNow(
  fetch: (url: string, init?: RequestInit) => Promise<unknown>,
  raw = false,
) {
  const post = mockSyncNowApis(fetch, raw);
  render(<TemplatesSyncTestEntry />);
  return post;
}

function syncStatus(
  running: boolean,
  lastFailedSyncTime?: string,
  orgsRunning = false,
) {
  return {
    ok: true,
    json: async () => ({
      aap: {
        orgsUsersTeams: { syncInProgress: orgsRunning },
        jobTemplates: {
          syncInProgress: running,
          lastFailedSyncTime: lastFailedSyncTime ?? null,
          lastSyncStatus: lastFailedSyncTime ? 'failure' : null,
        },
      },
    }),
  };
}

function confirmJobSync() {
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(
    dialog.getByRole('button', { name: 'Expand Software Templates' }),
  );
  fireEvent.click(dialog.getByRole('checkbox', { name: /job templates/i }));
  fireEvent.click(dialog.getByRole('button', { name: 'Start sync' }));
}

it.each([
  ['during normal polling', false],
  ['after a status check fails', true],
] as const)(
  'shows Sync completed once %s',
  async (_scenario, failFirstPoll) => {
    jest.useFakeTimers();
    const previousSync = '2026-11-30T10:00:00Z';
    const completedSync = '2026-11-30T11:00:00Z';
    let lastSync = previousSync;
    let failNextRead = false;
    const fetch = jest.fn(async (url: string) => {
      if (url === jobsUrl) {
        failNextRead = failFirstPoll;
        return { ok: true, json: async () => ({ status: 'sync_started' }) };
      }
      if (url !== statusUrl) throw new Error(`Unexpected request: ${url}`);
      if (failNextRead) {
        failNextRead = false;
        throw new Error('Temporary status failure');
      }
      return {
        ok: true,
        json: async () => ({
          aap: {
            jobTemplates: {
              syncInProgress: false,
              lastSync,
              lastSyncStatus: 'success',
            },
          },
        }),
      };
    });
    renderSyncNow(fetch);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    confirmJobSync();

    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(postToast).not.toHaveBeenCalled();

    lastSync = completedSync;
    await act(async () => jest.advanceTimersByTimeAsync(4500));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(postToast).toHaveBeenCalledTimes(1);
    expect(postToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Sync completed',
        description: 'Job Templates synced successfully.',
        status: 'success',
      }),
    );
    expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
  },
);

it.each([
  ['status request fails', 1500, 'Failed to check sync status (503)'],
  ['sync times out', 180_000, 'Timed out waiting for AAP sync to finish'],
])(
  'reports the start failure when the %s',
  async (scenario, duration, error) => {
    jest.useFakeTimers();
    let jobStarted = false;
    const fetch = jest.fn(async (url: string) => {
      switch (url) {
        case orgsUrl:
          return {
            ok: false,
            status: 500,
            json: async () => ({ error: 'Could not start organization sync' }),
          };
        case jobsUrl:
          jobStarted = true;
          return { ok: true, json: async () => ({ status: 'sync_started' }) };
        case statusUrl:
          if (jobStarted && scenario === 'status request fails') {
            return { ok: false, status: 503 };
          }
          return syncStatus(jobStarted);
        default:
          throw new Error(`Unexpected request: ${url}`);
      }
    });
    const post = renderSyncNow(fetch);
    await act(async () => {});
    fireEvent.click(
      screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
    );
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(
      dialog.getByRole('button', { name: 'Expand Software Templates' }),
    );
    fireEvent.click(dialog.getByRole('checkbox', { name: /organizations/i }));
    fireEvent.click(dialog.getByRole('checkbox', { name: /job templates/i }));
    fireEvent.click(dialog.getByRole('button', { name: 'Start sync' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(duration);
    });

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0].message).toContain(
      'Could not start organization sync',
    );
    expect(post.mock.calls[0][0].message).toContain(error);
    expect(fetch.mock.calls.filter(([url]) => url !== statusUrl)).toEqual([
      [orgsUrl, expect.objectContaining({ method: 'POST' })],
      [jobsUrl, expect.objectContaining({ method: 'POST' })],
    ]);
  },
);

it('reenables Sync Now after an existing sync ends, even if a refresh fails', async () => {
  jest.useFakeTimers();
  const fetch = jest
    .fn(async (_url: string) => syncStatus(false))
    .mockResolvedValueOnce(syncStatus(true))
    .mockRejectedValueOnce(new Error('Temporary status failure'));
  renderSyncNow(fetch);
  await act(async () => {});

  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  expect(button).toHaveAttribute('aria-disabled', 'true');
  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).toHaveAttribute('aria-disabled', 'true');
  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).not.toHaveAttribute('aria-disabled', 'true');

  await act(async () => jest.advanceTimersByTimeAsync(4500));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    statusUrl,
    statusUrl,
    statusUrl,
  ]);
});

it('does not fall back to the legacy endpoint for an invalid successful status response', async () => {
  const fetch = jest.fn(async (_url: string) => ({
    ok: true,
    json: async () => null,
  }));
  const post = renderSyncNow(fetch);
  await act(async () => {});

  expect(post).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([statusUrl]);
});

it.each(['unreadable', 'stalled'])(
  'reports an HTTP start rejection with a %s body and stops polling',
  async body => {
    jest.useFakeTimers();
    const fetch = jest.fn(async (url: string) => {
      if (url === jobsUrl) {
        return {
          ok: false,
          status: 403,
          json:
            body === 'stalled'
              ? () => new Promise<never>(() => {})
              : jest.fn().mockRejectedValue(new SyntaxError('Invalid JSON')),
        };
      }
      return syncStatus(false);
    });
    const post = renderSyncNow(fetch);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    confirmJobSync();
    await act(async () => jest.advanceTimersByTimeAsync(13_000));

    expect(post).toHaveBeenCalledWith(new Error('Failed to start sync (403)'));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      statusUrl,
      statusUrl,
      statusUrl,
      jobsUrl,
    ]);
  },
);

it.each(['request', 'body'])(
  'aborts a stalled start %s, continues with the next provider, and monitors both',
  async stalled => {
    jest.useFakeTimers();
    const failureTime = '2026-11-30T11:00:00Z';
    const status = jest
      .fn(() => syncStatus(false))
      .mockReturnValueOnce(syncStatus(false))
      .mockReturnValueOnce(syncStatus(false))
      .mockReturnValueOnce(syncStatus(false))
      .mockReturnValueOnce(syncStatus(false))
      .mockReturnValueOnce(syncStatus(false))
      .mockReturnValueOnce(syncStatus(true, undefined, true))
      .mockReturnValueOnce(syncStatus(false, failureTime));
    const hanging = new Promise<never>(() => {});
    const fetch = jest.fn(async (url: string, _init?: RequestInit) => {
      if (url === statusUrl) return status();
      if (url === jobsUrl) {
        return stalled === 'request'
          ? hanging
          : { ok: true, json: () => hanging };
      }
      if (url === orgsUrl) {
        return { ok: true, json: async () => ({ status: 'sync_started' }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const post = renderSyncNow(fetch);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(
      dialog.getByRole('button', { name: 'Expand Software Templates' }),
    );
    fireEvent.click(dialog.getByRole('checkbox', { name: /job templates/i }));
    fireEvent.click(dialog.getByRole('checkbox', { name: /organizations/i }));
    fireEvent.click(dialog.getByRole('button', { name: 'Start sync' }));

    const starts = () =>
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
    await act(async () => jest.advanceTimersByTimeAsync(9999));
    expect(starts().map(([url]) => url)).toEqual([jobsUrl]);
    expect(post).not.toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-disabled', 'true');

    await act(async () => jest.advanceTimersByTimeAsync(1));
    expect(starts().map(([url]) => url)).toEqual([jobsUrl, orgsUrl]);
    expect(starts()[0][1]?.signal?.aborted).toBe(true);
    expect(post.mock.calls.map(([error]) => error.message)).toEqual([
      'Timed out starting jobTemplates sync. Checking whether it started.',
    ]);

    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(status).toHaveBeenCalledTimes(5);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).toHaveAttribute('aria-disabled', 'true');

    await act(async () => jest.advanceTimersByTimeAsync(6000));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(post.mock.calls.map(([error]) => error.message)).toEqual([
      'Timed out starting jobTemplates sync. Checking whether it started.',
      'jobTemplates sync failed',
    ]);
    expect(starts().map(([url]) => url)).toEqual([jobsUrl, orgsUrl]);
  },
);

it.each([
  [
    'the body cannot be read',
    async () => ({
      ok: true,
      status: 202,
      json: jest.fn().mockRejectedValue(new SyntaxError('Invalid JSON')),
    }),
  ],
  [
    'the body has no recognized status',
    async () => ({
      ok: true,
      status: 202,
      json: jest.fn().mockResolvedValue({}),
    }),
  ],
  [
    'the connection fails before headers arrive',
    jest.fn().mockRejectedValue(new TypeError('Connection lost')),
  ],
])('tracks an unconfirmed start when %s', async (_scenario, start) => {
  jest.useFakeTimers();
  const status = jest
    .fn(() => syncStatus(false))
    .mockReturnValueOnce(syncStatus(false))
    .mockReturnValueOnce(syncStatus(false))
    .mockReturnValueOnce(syncStatus(false))
    .mockReturnValueOnce(syncStatus(false))
    .mockReturnValueOnce(syncStatus(true));
  const fetch = jest.fn(async (url: string) => {
    if (url === jobsUrl) return start();
    return status();
  });
  const post = renderSyncNow(fetch);
  await act(async () => {});
  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  fireEvent.click(button);
  confirmJobSync();
  await act(async () => jest.advanceTimersByTimeAsync(1500));

  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(status).toHaveBeenCalledTimes(4);
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'Could not confirm whether jobTemplates sync started. Checking sync status.',
  ]);

  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(post).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
});

it('releases the button when continued recovery cannot confirm an accepted sync', async () => {
  jest.useFakeTimers();
  let jobStarted = false;
  let firstPoll = true;
  const fetch = jest.fn(async (url: string) => {
    if (url === jobsUrl) {
      jobStarted = true;
      return { ok: true, json: async () => ({ status: 'sync_started' }) };
    }
    if (jobStarted && firstPoll) {
      firstPoll = false;
      throw new Error('Temporary status failure');
    }
    return syncStatus(false);
  });
  const post = renderSyncNow(fetch);
  await act(async () => {});
  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  fireEvent.click(button);
  confirmJobSync();
  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).toHaveAttribute('aria-disabled', 'true');

  await act(async () => jest.advanceTimersByTimeAsync(180_000));
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'Temporary status failure',
    'Timed out confirming AAP sync status',
  ]);
  expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toEqual([
    [jobsUrl, expect.objectContaining({ method: 'POST' })],
  ]);
});

it('times out recovery when status checks keep failing after a running sync was observed', async () => {
  jest.useFakeTimers();
  let started = false;
  let observedRunning = false;
  let statusAvailable = false;
  const fetch = jest.fn(async (url: string) => {
    if (url === jobsUrl) {
      started = true;
      return { ok: true, json: async () => ({ status: 'sync_started' }) };
    }
    if (url !== statusUrl) throw new Error(`Unexpected request: ${url}`);
    if (!started || statusAvailable) return syncStatus(false);
    if (!observedRunning) {
      observedRunning = true;
      return syncStatus(true);
    }
    throw new Error('Status unavailable');
  });
  const post = mockSyncNowApis(fetch);
  const view = render(<TemplatesSyncTestEntry />);
  await act(async () => {});
  fireEvent.click(
    screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
  );
  confirmJobSync();

  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(post).toHaveBeenCalledWith(new Error('Status unavailable'));
  expect(
    screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
  ).toHaveAttribute('aria-disabled', 'true');

  await act(async () => jest.advanceTimersByTimeAsync(119 * 1500));
  expect(post).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'Status unavailable',
    'Timed out confirming AAP sync status',
  ]);

  view.unmount();
  statusAvailable = true;
  render(<TemplatesSyncTestEntry />);
  await act(async () => {});
  expect(
    screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
  ).not.toHaveAttribute('aria-disabled', 'true');
  expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
});

it.each([
  ['current', statusUrl],
  ['legacy', legacyStatusUrl],
])(
  'times out a stalled %s status request and recovers',
  async (_endpoint, stalledUrl) => {
    jest.useFakeTimers();
    let jobStarted = false;
    let stalledSignal: AbortSignal | null | undefined;
    const fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url === jobsUrl) {
        jobStarted = true;
        return { ok: true, json: async () => ({ status: 'sync_started' }) };
      }
      if (jobStarted && stalledSignal === undefined) {
        if (url === stalledUrl) {
          stalledSignal = init?.signal ?? null;
          return new Promise<never>(() => {});
        }
        if (url === statusUrl) return { ok: false, status: 404 };
      }
      if (url === statusUrl) {
        if (!jobStarted) return syncStatus(false);
        return {
          ok: true,
          json: async () => ({
            aap: {
              jobTemplates: {
                lastSync: '2026-11-30T11:00:00Z',
                lastSyncStatus: 'success',
              },
            },
          }),
        };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const post = renderSyncNow(fetch);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    confirmJobSync();

    await act(async () => jest.advanceTimersByTimeAsync(11_500));
    expect(post).toHaveBeenCalledWith(
      new Error('Timed out checking AAP sync status'),
    );
    expect(stalledSignal?.aborted).toBe(true);
    expect(button).toHaveAttribute('aria-disabled', 'true');

    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(post).toHaveBeenCalledTimes(1);
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toEqual([[jobsUrl, expect.objectContaining({ method: 'POST' })]]);
  },
);

const baselineFailure = '2026-11-30T10:00:00Z';

it('keeps tracking a queued provider after a scheduled run finishes during the preceding start', async () => {
  jest.useFakeTimers();
  let jobsFailure: string | undefined;
  let orgsRunning = false;
  const fetch = jest.fn(async (url: string) => {
    if (url === statusUrl) return syncStatus(false, jobsFailure, orgsRunning);
    if (url === orgsUrl) {
      jobsFailure = baselineFailure;
      orgsRunning = true;
    } else if (url !== jobsUrl) {
      throw new Error(`Unexpected request: ${url}`);
    }
    return { ok: true, json: async () => ({ status: 'sync_started' }) };
  });
  const post = renderSyncNow(fetch);
  await act(async () => {});
  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  fireEvent.click(button);
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(
    dialog.getByRole('button', { name: 'Expand Software Templates' }),
  );
  fireEvent.click(dialog.getByRole('checkbox', { name: /organizations/i }));
  fireEvent.click(dialog.getByRole('checkbox', { name: /job templates/i }));
  fireEvent.click(dialog.getByRole('button', { name: 'Start sync' }));

  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(post).not.toHaveBeenCalled();
  const requests = fetch.mock.calls.map(([url]) => url);
  expect(
    requests.slice(requests.indexOf(orgsUrl), requests.indexOf(jobsUrl) + 1),
  ).toEqual([orgsUrl, statusUrl, jobsUrl]);

  jobsFailure = '2026-11-30T11:00:00Z';
  orgsRunning = false;
  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'jobTemplates sync failed',
  ]);
});

it.each(['before', 'after'])(
  'continues recovery when the action remounts %s the first poll fails',
  async remount => {
    jest.useFakeTimers();
    let jobsFailure = baselineFailure;
    let failNextRead = false;
    const fetch = jest.fn(async (url: string) => {
      if (url === jobsUrl) {
        return { ok: true, json: async () => ({ status: 'sync_started' }) };
      }
      if (failNextRead) {
        failNextRead = false;
        throw new Error('Temporary status failure');
      }
      return syncStatus(false, jobsFailure);
    });
    const post = mockSyncNowApis(fetch);
    const view = render(<TemplatesSyncTestEntry />);
    await act(async () => {});
    fireEvent.click(
      screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
    );
    confirmJobSync();
    await act(async () => {});
    expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
    view.unmount();

    if (remount === 'after') {
      failNextRead = true;
      await act(async () => jest.advanceTimersByTimeAsync(1500));
    }
    render(<TemplatesSyncTestEntry />);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    if (remount === 'before') {
      failNextRead = true;
      await act(async () => jest.advanceTimersByTimeAsync(1500));
    }
    expect(post.mock.calls.map(([error]) => error.message)).toEqual([
      'Temporary status failure',
    ]);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    jobsFailure = '2026-11-30T11:00:00Z';
    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(post.mock.calls.map(([error]) => error.message)).toEqual([
      'Temporary status failure',
      'jobTemplates sync failed',
    ]);
    expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
  },
);

it('keeps monitoring an accepted sync when its first status poll fails', async () => {
  jest.useFakeTimers();
  const newFailure = '2026-11-30T11:00:00Z';
  const getStatus = jest
    .fn(async () => syncStatus(false, baselineFailure))
    .mockResolvedValueOnce(syncStatus(false, baselineFailure))
    .mockResolvedValueOnce(syncStatus(false, baselineFailure))
    .mockResolvedValueOnce(syncStatus(false, baselineFailure))
    .mockRejectedValueOnce(new Error('Temporary status failure'))
    .mockResolvedValueOnce(syncStatus(false, baselineFailure))
    .mockResolvedValueOnce(syncStatus(false, newFailure, true))
    .mockResolvedValueOnce(syncStatus(false, newFailure, true))
    .mockResolvedValueOnce(syncStatus(false, newFailure));
  const fetch = jest.fn(async (url: string) => {
    if (url === statusUrl) return getStatus();
    if (url === jobsUrl) {
      return { ok: true, json: async () => ({ status: 'sync_started' }) };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const post = renderSyncNow(fetch);
  await act(async () => {});
  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  fireEvent.click(button);
  confirmJobSync();

  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'Temporary status failure',
  ]);
  expect(button).toHaveAttribute('aria-disabled', 'true');

  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(getStatus).toHaveBeenCalledTimes(5);
  expect(post).toHaveBeenCalledTimes(1);
  expect(button).toHaveAttribute('aria-disabled', 'true');

  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(post.mock.calls.map(([error]) => error.message)).toEqual([
    'Temporary status failure',
    'jobTemplates sync failed',
  ]);

  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(getStatus).toHaveBeenCalledTimes(8);
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(post).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.filter(([url]) => url !== statusUrl)).toEqual([
    [jobsUrl, expect.objectContaining({ method: 'POST' })],
  ]);
});

it.each([
  ['a new failure', '2026-11-30T11:00:00Z', ['jobTemplates sync failed']],
  ['an earlier failure', baselineFailure, []],
  ['no failure', undefined, []],
])(
  'recovers a manually started sync with %s',
  async (_scenario, recoveryFailure, notifications) => {
    jest.useFakeTimers();
    const fetch = jest
      .fn(async (url: string) => {
        if (url === jobsUrl)
          return { ok: true, json: async () => ({ status: 'sync_started' }) };
        return syncStatus(false);
      })
      .mockResolvedValueOnce(syncStatus(false, baselineFailure))
      .mockResolvedValueOnce(syncStatus(false, baselineFailure))
      .mockResolvedValueOnce(syncStatus(false, baselineFailure))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 'sync_started' }),
      })
      .mockResolvedValueOnce(syncStatus(true, baselineFailure))
      .mockRejectedValueOnce(new Error('Temporary status failure'))
      .mockResolvedValueOnce(syncStatus(false, recoveryFailure, true))
      .mockResolvedValueOnce(syncStatus(false, recoveryFailure, true))
      .mockResolvedValueOnce(syncStatus(false, recoveryFailure));
    const post = renderSyncNow(fetch);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    confirmJobSync();

    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(post).toHaveBeenCalledWith(new Error('Temporary status failure'));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(post.mock.calls.map(([error]) => error.message)).toEqual([
      'Temporary status failure',
      ...notifications,
    ]);
    expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toEqual([
      [jobsUrl, expect.objectContaining({ method: 'POST' })],
    ]);
  },
);

it.each(['pending', 'missing'] as const)(
  'ignores unrelated completion while the manual receipt is %s and reports its later failure',
  async receiptState => {
    jest.useFakeTimers();
    let requestId: string | undefined;
    let completed = false;
    const fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url === jobsUrl) {
        requestId = new Headers(init?.headers).get('X-Portal-Sync-Request-Id')!;
        return { ok: true, json: async () => ({ status: 'sync_started' }) };
      }
      return {
        ok: true,
        json: async () => ({
          aap: {
            orgsUsersTeams: { configured: false, operations: {} },
            jobTemplates: {
              configured: true,
              syncInProgress: false,
              lastSync: requestId
                ? '2026-12-02T11:00:00Z'
                : '2026-12-02T10:00:00Z',
              lastSyncStatus: 'success',
              operations: {
                unrelated: {
                  state: 'success',
                  executionId: 'old-scheduled-run',
                },
                ...(requestId && (receiptState === 'pending' || completed)
                  ? {
                      [requestId]: completed
                        ? { state: 'failure', executionId: 'manual-run' }
                        : { state: 'pending' },
                    }
                  : {}),
              },
            },
          },
        }),
      };
    });
    const post = renderSyncNow(fetch, true);
    await act(async () => {});
    const button = screen.getByRole('button', {
      name: /^Sync resources(?: Loading)?$/,
    });
    fireEvent.click(button);
    confirmJobSync();
    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(postToast).not.toHaveBeenCalled();
    completed = true;
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(post).toHaveBeenCalledWith(new Error('jobTemplates sync failed'));
    expect(fetch.mock.calls.filter(([url]) => url === jobsUrl)).toHaveLength(1);
  },
);

it('offers only configured providers on a jobs-only host', async () => {
  renderSyncNow(
    async () => ({
      ok: true,
      json: async () => ({
        aap: {
          orgsUsersTeams: { configured: false, operations: {} },
          jobTemplates: { configured: true, operations: {} },
        },
      }),
    }),
    true,
  );
  await act(async () => {});
  fireEvent.click(
    screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
  );
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(
    dialog.getByRole('button', { name: 'Expand Software Templates' }),
  );
  expect(
    dialog.getByRole('checkbox', { name: /job templates/i }),
  ).toBeInTheDocument();
  expect(
    dialog.queryByRole('checkbox', { name: /organizations/i }),
  ).not.toBeInTheDocument();
});

it('does not start untrackable work on an older backend', async () => {
  const fetch = jest.fn(async (_url: string, _init?: RequestInit) =>
    syncStatus(false),
  );
  const post = renderSyncNow(fetch, true);
  await act(async () => {});
  fireEvent.click(
    screen.getByRole('button', { name: /^Sync resources(?: Loading)?$/ }),
  );
  confirmJobSync();
  await act(async () => {});
  expect(post.mock.calls[0][0].message).toContain(
    'Check the AAP catalog backend installation',
  );
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(0);
});

it('ignores a dialog read that resolves after a newer sync completes', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-02T12:00:00Z'));
  let requestId: string | undefined;
  let reads = 0;
  let resolveDialog!: (value: unknown) => void;
  const delayed = new Promise(resolve => {
    resolveDialog = resolve;
  });
  const payload = (time: string, operations = {}) => ({
    ok: true,
    json: async () => ({
      aap: {
        jobTemplates: {
          configured: true,
          operations,
          lastSync: time,
          syncInProgress: false,
        },
      },
    }),
  });
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (url === jobsUrl) {
      requestId = new Headers(init?.headers).get('X-Portal-Sync-Request-Id')!;
      return { ok: true, json: async () => ({ status: 'sync_started' }) };
    }
    reads++;
    if (reads === 2) return delayed;
    return payload(
      requestId ? '2026-12-02T12:00:00Z' : '2026-12-01T12:00:00Z',
      requestId
        ? {
            [requestId]: {
              state: 'success',
              executionId: 'completed-manual-run',
            },
          }
        : {},
    );
  });
  renderSyncNow(fetch, true);
  await act(async () => {});
  const button = screen.getByRole('button', {
    name: /^Sync resources(?: Loading)?$/,
  });
  fireEvent.click(button);
  confirmJobSync();
  await act(async () => jest.advanceTimersByTimeAsync(1500));
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(postToast).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'Sync completed' }),
  );
  await act(async () => {
    resolveDialog(payload('2026-12-01T12:00:00Z'));
  });
  act(() => button.blur());
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await user.tab();
  await act(async () => jest.advanceTimersByTimeAsync(700));
  const tooltip = within(screen.getByRole('tooltip'));
  expect(tooltip.getByText('Just now')).toBeVisible();
  expect(tooltip.queryByText('yesterday')).not.toBeInTheDocument();
});
