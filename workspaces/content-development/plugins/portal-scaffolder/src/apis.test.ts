import { AnsibleApiClient, AAPApis, ansibleApiRef } from './apis.ts';
import { AuthenticationError } from '@backstage/errors';
import { _resetSplitOnlyCache } from '@ansible/portal-plugin-sdk';

const mockRhaapAuthApi = {
  getAccessToken: jest.fn().mockResolvedValue('mock-aap-access-token'),
};

const createAnsibleApiClient = (options: {
  discoveryApi: { getBaseUrl: jest.Mock };
  fetchApi: { fetch: jest.Mock };
}) =>
  new AnsibleApiClient({
    discoveryApi: options.discoveryApi as any,
    fetchApi: options.fetchApi as any,
    rhaapAuthApi: mockRhaapAuthApi as any,
  });

describe('Ansible API module', () => {
  afterEach(() => {
    _resetSplitOnlyCache();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('AnsibleApiClient.syncTemplates returns true when sync starts', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        json: jest.fn().mockResolvedValue({ status: 'sync_started' }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncTemplates();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/from-aap/job_templates',
      { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    );
    expect(result).toBe(true);
  });

  it('AnsibleApiClient.syncTemplates returns true when already syncing', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        json: jest.fn().mockResolvedValue({ status: 'already_syncing' }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncTemplates();
    expect(result).toBe(true);
  });

  it('AnsibleApiClient.syncTemplates returns false when fetch throws', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockRejectedValue(new Error('network error')),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncTemplates();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/from-aap/job_templates',
      { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    );
    expect(result).toBe(false);
  });

  it('AnsibleApiClient.syncTemplates returns false when status is failed', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        json: jest.fn().mockResolvedValue({ status: 'failed' }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncTemplates();
    expect(result).toBe(false);
  });

  it('AnsibleApiClient.syncOrgsUsersTeam returns true when sync starts', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        json: jest.fn().mockResolvedValue({ status: 'sync_started' }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncOrgsUsersTeam();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/from-aap/orgs_users_teams',
      { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    );
    expect(result).toBe(true);
  });

  it('AnsibleApiClient.syncOrgsUsersTeam returns false when fetch throws', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockRejectedValue(new Error('network error')),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.syncOrgsUsersTeam();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/from-aap/orgs_users_teams',
      { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    );
    expect(result).toBe(false);
  });

  it('AnsibleApiClient.getSyncStatus returns sync status when fetch succeeds', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          aap: {
            orgsUsersTeams: {
              lastSync: '2024-01-15T10:00:00Z',
              syncInProgress: false,
            },
            jobTemplates: {
              lastSync: '2024-01-15T11:00:00Z',
              syncInProgress: false,
            },
          },
        }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.getSyncStatus();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/status?aap_entities=true',
    );
    expect(result).toEqual({
      aap: {
        orgsUsersTeams: {
          lastSync: '2024-01-15T10:00:00Z',
          syncInProgress: false,
        },
        jobTemplates: {
          lastSync: '2024-01-15T11:00:00Z',
          syncInProgress: false,
        },
      },
    });
  });

  it('AnsibleApiClient.getSyncStatus uses split route when monolithic status is 404', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const splitPayload = {
      aap: {
        orgsUsersTeams: {
          lastSync: '2024-02-01T10:00:00Z',
          syncInProgress: false,
        },
        jobTemplates: { lastSync: null, syncInProgress: true },
      },
    };
    const mockFetch = {
      fetch: jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          json: jest.fn(),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue(splitPayload),
        }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.getSyncStatus();

    expect(mockFetch.fetch).toHaveBeenNthCalledWith(
      1,
      'http://example.com/ansible/sync/status?aap_entities=true',
    );
    expect(mockFetch.fetch).toHaveBeenNthCalledWith(
      2,
      'http://example.com/ansible/sync/status/aap',
    );
    expect(result).toEqual(splitPayload);
  });

  it('AnsibleApiClient.getSyncStatus returns default values when fetch throws', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockRejectedValue(new Error('network error')),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.getSyncStatus();

    expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/ansible/sync/status?aap_entities=true',
    );
    expect(result).toEqual({
      aap: {
        orgsUsersTeams: { lastSync: null, syncInProgress: false },
        jobTemplates: { lastSync: null, syncInProgress: false },
      },
    });
  });

  it('AnsibleApiClient.getUserJobTemplates sends the AAP access token header', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          items: [{ id: 1, name: 'Template 1' }],
        }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    const result = await client.getUserJobTemplates();

    expect(mockRhaapAuthApi.getAccessToken).toHaveBeenCalled();
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      'http://example.com/rhaap/user-job-templates',
      {
        credentials: 'include',
        headers: { 'X-RHAAP-Access-Token': 'mock-aap-access-token' },
      },
    );
    expect(result).toEqual({ items: [{ id: 1, name: 'Template 1' }] });
  });

  it('AnsibleApiClient.getUserJobTemplates rejects when no access token is available', async () => {
    mockRhaapAuthApi.getAccessToken.mockResolvedValueOnce('   ');

    const client = createAnsibleApiClient({
      discoveryApi: { getBaseUrl: jest.fn() } as any,
      fetchApi: { fetch: jest.fn() } as any,
    });

    await expect(client.getUserJobTemplates()).rejects.toThrow(
      'Your AAP sign-in session expired. Sign out and sign in again.',
    );
  });

  it('classifies a missing AAP token as session expiry', async () => {
    mockRhaapAuthApi.getAccessToken.mockResolvedValueOnce('');
    const client = createAnsibleApiClient({
      discoveryApi: { getBaseUrl: jest.fn() },
      fetchApi: { fetch: jest.fn() },
    });

    await expect(client.getUserJobTemplates()).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it('classifies a Templates 401 as session expiry', async () => {
    const client = createAnsibleApiClient({
      discoveryApi: {
        getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
      },
      fetchApi: {
        fetch: jest.fn().mockResolvedValue({
          ok: false,
          status: 401,
          json: jest.fn().mockResolvedValue({ error: 'token revoked' }),
        }),
      },
    });

    await expect(client.getUserJobTemplates()).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it('classifies confirmed invalid_grant refresh failure as session expiry', async () => {
    mockRhaapAuthApi.getAccessToken.mockRejectedValueOnce(
      new Error('OAuth refresh failed: invalid_grant'),
    );
    const client = createAnsibleApiClient({
      discoveryApi: { getBaseUrl: jest.fn() },
      fetchApi: { fetch: jest.fn() },
    });

    await expect(client.getUserJobTemplates()).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it('preserves transient AAP refresh failures', async () => {
    const failure = new Error(
      'Auth refresh request failed, network unavailable',
    );
    mockRhaapAuthApi.getAccessToken.mockRejectedValueOnce(failure);
    const client = createAnsibleApiClient({
      discoveryApi: { getBaseUrl: jest.fn() },
      fetchApi: { fetch: jest.fn() },
    });

    await expect(client.getUserJobTemplates()).rejects.toBe(failure);
  });

  it('AnsibleApiClient.getUserJobTemplates surfaces generic API failures', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: jest.fn().mockRejectedValue(new Error('invalid json')),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    await expect(client.getUserJobTemplates()).rejects.toThrow(
      'Request failed (502)',
    );
  });

  it('AnsibleApiClient.getUserJobTemplates preserves non-session API errors', async () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: jest.fn().mockResolvedValue({ error: { code: 'upstream' } }),
      }),
    };

    const client = createAnsibleApiClient({
      discoveryApi: mockDiscovery,
      fetchApi: mockFetch,
    });

    await expect(client.getUserJobTemplates()).rejects.toThrow(
      'Request failed (500)',
    );
  });

  it.each([
    'AAP token exchange failed: invalid_grant',
    'OAuth refresh failed: invalid_grant',
  ])(
    'AnsibleApiClient.getUserJobTemplates maps %s to a sign-in message',
    async apiError => {
      const mockDiscovery = {
        getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
      };
      const mockFetch = {
        fetch: jest.fn().mockResolvedValue({
          ok: false,
          status: 401,
          json: jest.fn().mockResolvedValue({ error: apiError }),
        }),
      };

      const client = createAnsibleApiClient({
        discoveryApi: mockDiscovery,
        fetchApi: mockFetch,
      });

      await expect(client.getUserJobTemplates()).rejects.toThrow(
        'Your AAP sign-in session expired. Sign out and sign in again.',
      );
    },
  );

  it('AAPApis factory produces an AnsibleApiClient wired with the provided apis', () => {
    const mockDiscovery = {
      getBaseUrl: jest.fn().mockResolvedValue('http://example.com'),
    };
    const mockFetch = { fetch: jest.fn() };

    const instance = AAPApis.factory({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
      rhaapAuthApi: mockRhaapAuthApi as any,
    });

    expect(instance).toBeInstanceOf(AnsibleApiClient);

    // the created instance should call through to provided discovery/fetch when used:
    // stub fetch.json to return sync_started for syncTemplates
    (mockFetch.fetch as jest.Mock).mockResolvedValue({
      json: jest.fn().mockResolvedValue({ status: 'sync_started' }),
    });
    return instance.syncTemplates().then(result => {
      expect(result).toBe(true);
      expect(mockDiscovery.getBaseUrl).toHaveBeenCalledWith('catalog');
      expect(mockFetch.fetch).toHaveBeenCalled();
    });
  });

  it('exports api refs', () => {
    expect(ansibleApiRef).toBeDefined();
    expect(require('./apis')).not.toHaveProperty('rhAapAuthApiRef');
    expect(require('./apis')).not.toHaveProperty('AapAuthApi');
  });
});
