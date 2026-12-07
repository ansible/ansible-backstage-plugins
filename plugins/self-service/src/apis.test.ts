import {
  AnsibleApiClient,
  AAPApis,
  AapAuthApi,
  EEBuildApiClient,
  ansibleApiRef,
  rhAapAuthApiRef,
} from './apis.ts';
import { OAuth2 } from '@backstage/core-app-api';
import { AuthenticationError } from '@backstage/errors';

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
        json: jest.fn().mockResolvedValue({
          aap: {
            orgsUsersTeams: { lastSync: '2024-01-15T10:00:00Z' },
            jobTemplates: { lastSync: '2024-01-15T11:00:00Z' },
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
        orgsUsersTeams: { lastSync: '2024-01-15T10:00:00Z' },
        jobTemplates: { lastSync: '2024-01-15T11:00:00Z' },
      },
    });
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

  it('AapAuthApi factory calls OAuth2.create with expected options and returns the created provider', () => {
    // spy on OAuth2.create and provide a fake return
    const fakeProvider = { providerId: 'fake' };
    const createSpy = jest
      .spyOn(OAuth2, 'create' as any)
      .mockReturnValue(fakeProvider as any);

    const mockDiscovery = { getBaseUrl: jest.fn() };
    const mockOAuthReq = {};
    const mockConfig = {
      getOptionalString: jest.fn().mockReturnValue('development'),
    } as any;

    const factoryResult = AapAuthApi.factory({
      discoveryApi: mockDiscovery as any,
      oauthRequestApi: mockOAuthReq as any,
      configApi: mockConfig as any,
    });

    expect(createSpy).toHaveBeenCalled();
    expect(factoryResult).toBe(fakeProvider);

    // Inspect the args passed to OAuth2.create
    const calledWith = createSpy.mock.calls[0][0] as any;
    expect(calledWith).toHaveProperty('configApi', mockConfig);
    expect(calledWith).toHaveProperty('discoveryApi', mockDiscovery);
    expect(calledWith).toHaveProperty('oauthRequestApi', mockOAuthReq);
    expect(calledWith.provider).toMatchObject({ id: 'rhaap', title: 'RH AAP' });
  });

  it('exports api refs', () => {
    expect(ansibleApiRef).toBeDefined();
    expect(rhAapAuthApiRef).toBeDefined();
  });
});

describe('EEBuildApiClient', () => {
  const mockDiscovery = {
    getBaseUrl: jest.fn().mockResolvedValue('http://catalog.example'),
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('parses workflowId from JSON body on success', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({ workflowId: 'run-123', message: 'queued' }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://registry.example/pah',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'ghp_test_token', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: true,
      workflowId: 'run-123',
      workflowUrl: undefined,
      message: 'queued',
    });
    expect(mockFetch.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Github-Token': 'ghp_test_token',
        }),
        body: expect.stringContaining(
          '"customRegistryUrl":"https://registry.example/pah"',
        ),
      }),
    );
  });

  it('parses workflow_id (snake_case) from JSON body on success', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ workflow_id: 999 }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: true,
      workflowId: '999',
      workflowUrl: undefined,
      message: undefined,
    });
  });

  it('parses workflow_url (snake_case) on success', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            message: 'Build started',
            workflow_id: 42,
            workflow_url: 'https://github.com/acme/repo/actions/runs/42',
          }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: true,
      workflowId: '42',
      workflowUrl: 'https://github.com/acme/repo/actions/runs/42',
      message: 'Build started',
    });
  });

  it('ignores workflowId when it is a non-primitive JSON value', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({ workflowId: { nested: 'x' }, message: 'ok' }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: true,
      workflowId: undefined,
      workflowUrl: undefined,
      message: 'ok',
    });
  });

  it('accepts success with empty body', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () => '',
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: true,
      workflowId: undefined,
      workflowUrl: undefined,
      message: undefined,
    });
  });

  it('handles boolean workflowId true in JSON body', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ workflowId: true, message: 'ok' }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result.workflowId).toBe('true');
  });

  it('handles boolean workflowId false in JSON body', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ workflowId: false }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result.workflowId).toBe('false');
  });

  it('treats whitespace-only workflowId as undefined', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ workflowId: '   ', message: 'ok' }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result.workflowId).toBeUndefined();
  });

  it('treats whitespace-only workflowUrl as undefined', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            workflowId: '42',
            workflow_url: '   ',
            message: 'ok',
          }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result.workflowUrl).toBeUndefined();
  });

  it('falls back to raw text on non-OK response with empty JSON message', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => 'Internal Server Error',
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: false,
      message: 'Internal Server Error',
    });
  });

  it('falls back to status code message on non-OK response with empty body', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: false,
        status: 502,
        text: async () => '',
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: false,
      message: 'Request failed (502)',
    });
  });

  it('returns error message when fetch throws', async () => {
    const mockFetch = {
      fetch: jest.fn().mockRejectedValue(new Error('network timeout')),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: false,
      message: 'Error: network timeout',
    });
  });

  it('uses JSON error field on non-OK response instead of raw body', async () => {
    const mockFetch = {
      fetch: jest.fn().mockResolvedValue({
        ok: false,
        status: 422,
        text: async () =>
          JSON.stringify({
            error: 'GitHub workflow_dispatch failed: invalid inputs',
          }),
      }),
    };
    const client = new EEBuildApiClient({
      discoveryApi: mockDiscovery as any,
      fetchApi: mockFetch as any,
    });

    const result = await client.triggerBuild(
      {
        entityRef: 'component:default/ee1',
        registryType: 'pah',
        customRegistryUrl: 'https://r.example',
        imageName: 'ns/ee',
        imageTag: '1',
        verifyTls: true,
      },
      { scmToken: 'tok', scmProvider: 'github' as const },
    );

    expect(result).toEqual({
      accepted: false,
      message: 'GitHub workflow_dispatch failed: invalid inputs',
    });
  });
});
