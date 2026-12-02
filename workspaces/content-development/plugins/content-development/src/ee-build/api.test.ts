import { EEBuildApiClient } from './api';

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
