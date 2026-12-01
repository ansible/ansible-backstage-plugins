import { syncPollingService } from './syncPollingService';
import { notificationStore } from './notificationStore';
import {
  TRACKING_TIMEOUT_MS,
  FAST_POLL_INTERVAL_MS,
  SLOW_POLL_INTERVAL_MS,
} from '../common/constants';

jest.mock('./notificationStore', () => ({
  notificationStore: {
    showNotification: jest.fn(),
  },
}));

jest.mock('../CollectionsCatalog/collectionsInvalidation', () => ({
  invalidateCollections: jest.fn(),
}));

import { invalidateCollections } from '../CollectionsCatalog/collectionsInvalidation';

const mockShowNotification = notificationStore.showNotification as jest.Mock;
const mockInvalidateFetchedData = invalidateCollections as jest.MockedFunction<
  typeof invalidateCollections
>;

describe('syncPollingService', () => {
  let mockDiscoveryApi: { getBaseUrl: jest.Mock };
  let mockFetchApi: { fetch: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockInvalidateFetchedData.mockClear();
    syncPollingService.clear();
    // Register the mock as an invalidator so the service calls it when it
    // invalidates caches (mirrors what RouteView does in production).
    syncPollingService.addInvalidator(mockInvalidateFetchedData);

    mockDiscoveryApi = {
      getBaseUrl: jest
        .fn()
        .mockResolvedValue('http://localhost:7007/api/catalog'),
    };
    mockFetchApi = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ content: { providers: [] } }),
      }),
    };
  });

  afterEach(() => {
    syncPollingService.clear();
    jest.useRealTimers();
  });

  describe('initialize', () => {
    it('retries when the polling operation unexpectedly rejects', async () => {
      const poll = jest
        .spyOn(syncPollingService as any, 'checkSyncStatus')
        .mockRejectedValueOnce(new Error('Poll failed'));
      try {
        syncPollingService.initialize(mockDiscoveryApi, mockFetchApi);
        await jest.advanceTimersByTimeAsync(0);
        expect(poll).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);
        expect(poll).toHaveBeenCalledTimes(2);
      } finally {
        poll.mockRestore();
      }
    });

    it('does not revive cleared polling after a stale rejection', async () => {
      let rejectPoll!: (error: Error) => void;
      const poll = jest
        .spyOn(syncPollingService as any, 'checkSyncStatus')
        .mockReturnValueOnce(
          new Promise((_resolve, reject) => {
            rejectPoll = reject;
          }),
        );
      try {
        syncPollingService.initialize(mockDiscoveryApi, mockFetchApi);
        syncPollingService.clear();
        rejectPoll(new Error('Stale poll failed'));
        await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS * 2);
        expect(poll).toHaveBeenCalledTimes(1);
      } finally {
        poll.mockRestore();
      }
    });

    it('stores the APIs', async () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);

      expect(mockDiscoveryApi.getBaseUrl).toHaveBeenCalledWith('catalog');
    });

    it('does not start a second poll loop when initialize is called again', async () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);

      expect(mockFetchApi.fetch.mock.calls.length).toBe(1);
    });

    it('starts polling on first init', async () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);

      expect(mockFetchApi.fetch).toHaveBeenCalled();
    });

    it('does not start duplicate polling on re-init', async () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const callCount = mockFetchApi.fetch.mock.calls.length;

      // Re-initialize - should not start a new poll since one is already scheduled
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      // Should be same or slightly more (but not doubled)
      expect(mockFetchApi.fetch.mock.calls.length).toBeLessThanOrEqual(
        callCount + 1,
      );
    });
  });

  describe('subscribe', () => {
    it('immediately notifies listener with current state', () => {
      const listener = jest.fn();
      syncPollingService.subscribe(listener);

      expect(listener).toHaveBeenCalledWith(false);
    });

    it('returns unsubscribe function that stops future notifications', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: { providers: [] },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const listener = jest.fn();
      const unsubscribe = syncPollingService.subscribe(listener);
      expect(listener).toHaveBeenCalledWith(false);
      listener.mockClear();

      unsubscribe();

      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      await jest.advanceTimersByTimeAsync(SLOW_POLL_INTERVAL_MS);

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('getIsSyncInProgress', () => {
    it('returns false initially', () => {
      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
    });

    it('returns true when sync is in progress', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
    });
  });

  describe('startTracking', () => {
    it('does nothing when syncs array is empty', () => {
      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.startTracking([]);

      expect(listener).not.toHaveBeenCalled();
    });

    it('immediately sets isSyncInProgress to true', () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      expect(listener).toHaveBeenCalledWith(true);
      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
    });

    it('does not notify if already in progress', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);

      const listener = jest.fn();
      syncPollingService.subscribe(listener);

      // listener is called immediately with current state (true)
      expect(listener).toHaveBeenCalledWith(true);
      listener.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-2',
          displayName: 'Source 2',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      // Since already in progress, startTracking should not notify again
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('sync completion notifications', () => {
    it('shows success notification when sync completes successfully', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          // First call: sync in progress
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        // Subsequent calls: sync completed
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 5,
                    collectionsDelta: 2,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      // Advance timer to trigger next poll
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockInvalidateFetchedData).toHaveBeenCalled();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync completed',
          severity: 'success',
          description: expect.stringContaining('5 collections synced'),
        }),
      );
    });

    it('sets isSyncInProgress to false in the same poll when the last tracked sync completes', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount <= 2) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 1,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);
      expect(syncPollingService.getIsSyncInProgress()).toBe(true);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
      expect(listener).toHaveBeenCalledWith(false);
    });

    it('shows failure notification when sync fails', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'failure',
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockInvalidateFetchedData).toHaveBeenCalled();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          description: 'Failed to sync content from Source 1.',
          autoHideDuration: 0,
        }),
      );
    });

    it('shows warning when sync completes with unknown lastSyncStatus', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: null,
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync finished',
          severity: 'warning',
        }),
      );
    });

    it('treats terminal failure as completion even when lastSyncTime is unchanged', async () => {
      const t0 = '2024-01-01T10:00:00Z';
      const failedAt = '2024-01-01T11:00:00Z';
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: false,
                  lastSyncTime: t0,
                  lastSyncStatus: 'failure',
                  lastFailedSyncTime: failedAt,
                  collectionsFound: 0,
                  collectionsDelta: 0,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: t0,
          lastSyncStatus: 'success',
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
      expect(listener).toHaveBeenCalledWith(false);
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          description: 'Failed to sync content from Source 1.',
        }),
      );
    });

    it('does not treat unchanged prior failure as completion when retrying sync', async () => {
      const t0 = '2024-01-01T10:00:00Z';
      const f0 = '2024-01-01T10:05:00Z';
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: false,
                  lastSyncTime: t0,
                  lastSyncStatus: 'failure',
                  lastFailedSyncTime: f0,
                  collectionsFound: 0,
                  collectionsDelta: 0,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      mockShowNotification.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: t0,
          lastSyncStatus: 'failure',
          lastFailedSyncTime: f0,
        },
      ]);

      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
      expect(
        mockShowNotification.mock.calls.some(
          c => c[0]?.title === 'Sync failed',
        ),
      ).toBe(false);
    });

    it('shows tracked failure and invalidates when lastSyncTime is unchanged', async () => {
      const t0 = '2024-01-01T10:00:00Z';
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: false,
                      lastSyncTime: t0,
                    },
                  ],
                },
              }),
          });
        }
        if (callCount === 2) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: t0,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: t0,
                    lastSyncStatus: 'failure',
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: t0,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockInvalidateFetchedData).toHaveBeenCalled();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
        }),
      );
    });

    it('includes delta in message for non-first sync', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 10,
                    collectionsDelta: 3,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: '2024-01-01T10:00:00Z',
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('+3 since last sync'),
        }),
      );
    });

    it('shows negative delta correctly', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 5,
                    collectionsDelta: -2,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: '2024-01-01T10:00:00Z',
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('-2 since last sync'),
        }),
      );
    });

    it('shows no change message when delta is 0', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 5,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: '2024-01-01T10:00:00Z',
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('no change since last sync'),
        }),
      );
    });

    it('uses singular "collection" when only 1 found', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 1,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('1 collection synced'),
        }),
      );
    });

    it('invalidates collections cache once when two tracked providers complete in the same poll', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount <= 2) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                    {
                      sourceId: 'src-2',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 2,
                    collectionsDelta: 0,
                  },
                  {
                    sourceId: 'src-2',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:01:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
        {
          sourceId: 'src-2',
          displayName: 'Source 2',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);

      mockInvalidateFetchedData.mockClear();
      mockShowNotification.mockClear();

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
      expect(mockShowNotification).toHaveBeenCalledTimes(2);
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync completed',
          severity: 'success',
          description: expect.stringContaining('Source 1'),
        }),
      );
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync completed',
          severity: 'success',
          description: expect.stringContaining('Source 2'),
        }),
      );
    });
  });

  describe('scheduled (untracked) sync and collections cache', () => {
    it('does not invalidate on the first status poll (baseline only)', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-sched',
                  syncInProgress: false,
                  lastSyncTime: '2024-01-01T10:00:00Z',
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      expect(mockInvalidateFetchedData).not.toHaveBeenCalled();
    });

    it('invalidates collections cache when an untracked provider lastSyncTime advances', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-sched',
                      syncInProgress: false,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-sched',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T11:00:00Z',
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(mockInvalidateFetchedData).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(SLOW_POLL_INTERVAL_MS);
      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });

    it('invalidates when an untracked sync ends with same lastSyncTime (in-progress transition)', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-sched',
                      syncInProgress: true,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-sched',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T10:00:00Z',
                    lastSyncStatus: 'failure',
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(mockInvalidateFetchedData).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);
      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });

    it('shows Sync completed toast for untracked provider that finishes with success (page-refresh scenario)', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 5,
                    collectionsDelta: 2,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(mockShowNotification).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync completed',
          severity: 'success',
          category: 'sync-completed',
        }),
      );
      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });

    it('shows Sync failed toast for untracked provider that finishes with failure (page-refresh scenario)', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: '2024-01-01T10:00:00Z',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T10:00:00Z',
                    lastSyncStatus: 'failure',
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(mockShowNotification).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          category: 'sync-failed',
          description: expect.stringContaining('src-1'),
        }),
      );
      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });

    it('shows notifications for all untracked providers that finish in the same poll', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-a',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                    {
                      sourceId: 'src-b',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-a',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 1,
                  },
                  {
                    sourceId: 'src-b',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'failure',
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      const titles = mockShowNotification.mock.calls.map(
        (c: [{ title?: string }]) => c[0]?.title,
      );
      expect(titles).toContain('Sync completed');
      expect(titles).toContain('Sync failed');
      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });

    it('does not fire a second notification when a tracked provider also appears as untracked due to sourceId mismatch', async () => {
      // Simulates the scenario where the dialog tracked the source using a short
      // sourceId ('short-id') but the polling API returns the same logical source
      // under a full Backstage entity reference sourceId
      // ('development:gitlab:gitlab-public:test-portal').
      // trackedProvidersAtStart will NOT block the untracked path (different IDs),
      // so notifiedDisplayNames is the guard that prevents the duplicate toast.
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'short-id',
                      syncInProgress: true,
                      lastSyncTime: null,
                      hostName: 'gitlab-public',
                      organization: 'test-portal',
                    },
                    {
                      sourceId: 'development:gitlab:gitlab-public:test-portal',
                      syncInProgress: true,
                      lastSyncTime: null,
                      hostName: 'gitlab-public',
                      organization: 'test-portal',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'short-id',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 0,
                    hostName: 'gitlab-public',
                    organization: 'test-portal',
                  },
                  {
                    sourceId: 'development:gitlab:gitlab-public:test-portal',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 0,
                    hostName: 'gitlab-public',
                    organization: 'test-portal',
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      // Dialog tracked with a SHORT sourceId; polling API uses the full entity
      // reference. trackedProvidersAtStart won't match, so notifiedDisplayNames
      // is what prevents the second notification.
      syncPollingService.startTracking([
        {
          sourceId: 'short-id',
          displayName: 'gitlab-public:test-portal',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      const completionCalls = mockShowNotification.mock.calls.filter(
        (c: [{ title?: string }]) => c[0]?.title === 'Sync completed',
      );
      expect(completionCalls).toHaveLength(1);
    });

    it('notifyTrackedFailure dedupe guard suppresses second notification for same display name', async () => {
      // Two tracked sources share the same displayName. The first timeout fires a
      // notification and adds the name to notifiedDisplayNames. The second should
      // be suppressed by the guard inside notifyTrackedFailure.
      const dateNowSpy = jest.spyOn(Date, 'now');
      let currentTime = 3000000;
      dateNowSpy.mockImplementation(() => currentTime);

      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-a',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
                {
                  sourceId: 'src-b',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      // Both share the same displayName deliberately
      syncPollingService.startTracking([
        {
          sourceId: 'src-a',
          displayName: 'shared-display-name',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
        {
          sourceId: 'src-b',
          displayName: 'shared-display-name',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);

      mockShowNotification.mockClear();

      currentTime = 3000000 + TRACKING_TIMEOUT_MS + 1;
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      const failCalls = mockShowNotification.mock.calls.filter(
        (c: [{ title?: string }]) => c[0]?.title === 'Sync failed',
      );
      // Only one notification despite two timeouts with the same displayName
      expect(failCalls).toHaveLength(1);

      dateNowSpy.mockRestore();
    });

    it('backfills syncProgress with pending entry for in-progress provider after page refresh', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-refresh',
                      syncInProgress: true,
                      lastSyncTime: null,
                      hostName: 'github.com',
                      organization: 'my-org',
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-refresh',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 1,
                  },
                ],
              },
            }),
        });
      });

      const progressListener = jest.fn();

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.subscribeProgress(progressListener);
      progressListener.mockClear();

      // After first poll, backfill should have added a pending entry
      const initialProgress = syncPollingService.getSyncProgress();
      expect(initialProgress).toHaveLength(1);
      expect(initialProgress[0]).toMatchObject({
        sourceId: 'src-refresh',
        displayName: 'github.com:my-org',
        outcome: 'pending',
      });

      // After second poll, outcome should update to success
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync completed',
          severity: 'success',
        }),
      );

      const finalProgress = syncPollingService.getSyncProgress();
      expect(finalProgress[0].outcome).toBe('success');
    });

    it('invalidates only once when sync completes via startTracking (scheduled path skipped for that source)', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount <= 2) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                providers: [
                  {
                    sourceId: 'src-1',
                    syncInProgress: false,
                    lastSyncTime: '2024-01-01T12:00:00Z',
                    lastSyncStatus: 'success',
                    collectionsFound: 3,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);

      mockInvalidateFetchedData.mockClear();
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockInvalidateFetchedData).toHaveBeenCalledTimes(1);
    });
  });

  describe('tracking timeout', () => {
    it('removes tracked sync after timeout', async () => {
      const dateNowSpy = jest.spyOn(Date, 'now');
      let currentTime = 1000000;
      dateNowSpy.mockImplementation(() => currentTime);

      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      // Advance time past timeout
      currentTime = 1000000 + TRACKING_TIMEOUT_MS + 1000;

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          category: 'sync-failed',
        }),
      );

      dateNowSpy.mockRestore();
    });
  });

  describe('polling intervals', () => {
    it('uses fast polling when sync is in progress', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const callsBefore = mockFetchApi.fetch.mock.calls.length;

      // Advance by fast poll interval
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockFetchApi.fetch.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    it('uses slow polling when no sync is in progress', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: { providers: [] },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const callsBefore = mockFetchApi.fetch.mock.calls.length;

      // Advance by fast poll interval - should not poll yet
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      // Since no sync in progress, should use slow interval
      const callsAfterFast = mockFetchApi.fetch.mock.calls.length;
      // Should not have polled yet since slow interval is longer
      expect(callsAfterFast).toBe(callsBefore);

      // Advance to slow poll interval
      await jest.advanceTimersByTimeAsync(
        SLOW_POLL_INTERVAL_MS - FAST_POLL_INTERVAL_MS,
      );

      expect(mockFetchApi.fetch.mock.calls.length).toBeGreaterThan(
        callsAfterFast,
      );
    });
  });

  describe('error handling', () => {
    it('does not change sync state when fetch fails on poll', async () => {
      mockFetchApi.fetch.mockRejectedValue(new Error('Network error'));

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
    });

    it('does not change sync state when response is not ok', async () => {
      mockFetchApi.fetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
    });

    it('preserves in-progress flag and tracking when a later poll fails', async () => {
      const inProgressPayload = {
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      };

      mockFetchApi.fetch
        .mockResolvedValueOnce(inProgressPayload)
        .mockRejectedValue(new Error('Network error'));

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
      expect(mockShowNotification).not.toHaveBeenCalled();

      // Further scheduled polls also fail — state must not reset to empty providers.
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
      expect(mockShowNotification).not.toHaveBeenCalled();
    });

    it('clears in-progress from stale tracking when fetches keep failing and tracking has timed out', async () => {
      const dateNowSpy = jest.spyOn(Date, 'now');
      let currentTime = 2000000;
      dateNowSpy.mockImplementation(() => currentTime);

      mockFetchApi.fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            content: {
              providers: [
                {
                  sourceId: 'src-1',
                  syncInProgress: true,
                  lastSyncTime: null,
                },
              ],
            },
          }),
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      await jest.advanceTimersByTimeAsync(0);
      expect(syncPollingService.getIsSyncInProgress()).toBe(true);

      mockFetchApi.fetch.mockResolvedValue({ ok: false, status: 500 });

      currentTime = 2000000 + TRACKING_TIMEOUT_MS + 1000;
      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
      expect(listener).toHaveBeenCalledWith(false);
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          category: 'sync-failed',
          description: expect.stringContaining('Source 1'),
        }),
      );
      expect(mockInvalidateFetchedData).toHaveBeenCalled();

      dateNowSpy.mockRestore();
    });

    it('returns false when not initialized', () => {
      // Don't initialize - just check status
      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
    });
  });

  describe('clear', () => {
    it('stops polling', async () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      const callsBefore = mockFetchApi.fetch.mock.calls.length;

      syncPollingService.clear();

      await jest.advanceTimersByTimeAsync(SLOW_POLL_INTERVAL_MS * 2);

      expect(mockFetchApi.fetch.mock.calls.length).toBe(callsBefore);
    });

    it('does not reschedule polling when clear runs while fetch is in flight', async () => {
      let finishFetch!: (value: unknown) => void;
      const fetchGate = new Promise(resolve => {
        finishFetch = resolve;
      });

      mockFetchApi.fetch.mockImplementation(() =>
        fetchGate.then(() => ({
          ok: true,
          json: () => Promise.resolve({ content: { providers: [] } }),
        })),
      );

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);
      expect(mockFetchApi.fetch).toHaveBeenCalledTimes(1);

      syncPollingService.clear();
      finishFetch(undefined);

      await jest.advanceTimersByTimeAsync(0);

      await jest.advanceTimersByTimeAsync(SLOW_POLL_INTERVAL_MS * 2);

      expect(mockFetchApi.fetch.mock.calls.length).toBe(1);
    });

    it('clears tracked syncs', () => {
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      syncPollingService.clear();

      expect(syncPollingService.getIsSyncInProgress()).toBe(false);
    });

    it('clears listeners', () => {
      const listener = jest.fn();
      syncPollingService.subscribe(listener);
      listener.mockClear();

      syncPollingService.clear();
      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      // Listener should not be called since it was cleared
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('provider not found', () => {
    it('removes tracked sync when provider disappears', async () => {
      let callCount = 0;
      mockFetchApi.fetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                content: {
                  providers: [
                    {
                      sourceId: 'src-1',
                      syncInProgress: true,
                      lastSyncTime: null,
                    },
                  ],
                },
              }),
          });
        }
        // Provider disappeared
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: { providers: [] },
            }),
        });
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);

      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      await jest.advanceTimersByTimeAsync(FAST_POLL_INTERVAL_MS);

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Sync failed',
          severity: 'error',
          category: 'sync-failed',
        }),
      );
    });
  });

  describe('concurrent check protection', () => {
    it('prevents concurrent checks', async () => {
      let resolveFirst!: () => void;
      const firstFetchPromise = new Promise<void>(resolve => {
        resolveFirst = resolve;
      });

      mockFetchApi.fetch.mockImplementation(() => {
        return firstFetchPromise.then(() => ({
          ok: true,
          json: () => Promise.resolve({ content: { providers: [] } }),
        }));
      });

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );

      await jest.advanceTimersByTimeAsync(0);
      expect(mockFetchApi.fetch).toHaveBeenCalledTimes(1);

      // While first fetch is still pending, startTracking triggers another
      // checkSyncStatus; it must await the same in-flight request (no second fetch).
      syncPollingService.startTracking([
        {
          sourceId: 'src-1',
          displayName: 'Source 1',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);

      expect(mockFetchApi.fetch).toHaveBeenCalledTimes(1);
      expect(syncPollingService.getIsSyncInProgress()).toBe(true);

      resolveFirst();
      await jest.advanceTimersByTimeAsync(0);
    });

    it('does not leave sync state stale false when startTracking runs during first poll', async () => {
      let resolveFirst!: () => void;
      const firstFetchPromise = new Promise<void>(resolve => {
        resolveFirst = resolve;
      });

      mockFetchApi.fetch.mockImplementation(() =>
        firstFetchPromise.then(() => ({
          ok: true,
          json: () =>
            Promise.resolve({
              content: {
                syncInProgress: true,
                providers: [
                  {
                    sourceId: 'rh-certified',
                    providerName: 'rh-certified',
                    syncInProgress: true,
                    lastSyncTime: null,
                    lastSyncStatus: null,
                    collectionsFound: 0,
                    collectionsDelta: 0,
                  },
                ],
              },
            }),
        })),
      );

      syncPollingService.initialize(
        mockDiscoveryApi as any,
        mockFetchApi as any,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(mockFetchApi.fetch).toHaveBeenCalledTimes(1);

      syncPollingService.startTracking([
        {
          sourceId: 'other',
          displayName: 'Other',
          lastSyncTime: null,
          lastSyncStatus: null,
          lastFailedSyncTime: null,
        },
      ]);
      expect(mockFetchApi.fetch).toHaveBeenCalledTimes(1);

      resolveFirst();
      await jest.advanceTimersByTimeAsync(0);

      expect(syncPollingService.getIsSyncInProgress()).toBe(true);
    });
  });
});
