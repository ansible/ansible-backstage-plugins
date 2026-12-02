import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { fetch } from 'undici';
import { PAHClient } from './PAHClient';

jest.mock('undici', () => ({ Agent: jest.fn(), fetch: jest.fn() }));

describe('PAH collections transport', () => {
  let client: PAHClient;
  const mockLogger = mockServices.logger.mock();
  const mockFetch = fetch as jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new PAHClient({
      rootConfig: new ConfigReader({
        ansible: {
          rhaap: {
            baseUrl: 'https://test.example.com',
            token: 'test-token',
            checkSSL: true,
          },
        },
      }),
      logger: mockLogger,
    });
  });

  it('joins the configured URL and page path with one slash', async () => {
    const pagedClient = new PAHClient({
      rootConfig: new ConfigReader({
        ansible: { rhaap: { baseUrl: 'https://test.example.com///' } },
      }),
      logger: mockLogger,
    });
    mockFetch.mockResolvedValueOnce({ ok: true });

    await pagedClient.executeGetRequest('/initial', 'token', '///next?page=2');

    expect(mockFetch).toHaveBeenCalledWith(
      'https://test.example.com/next?page=2',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      }),
    );
  });

  it.each([
    [403, 'Insufficient privileges. Please contact your administrator.'],
    [500, 'Failed to fetch data.'],
  ])('reports a PAH HTTP %s error', async (status, message) => {
    mockFetch.mockResolvedValueOnce({ ok: false, status });

    await expect(
      client.executeGetRequest('/collections', null),
    ).rejects.toThrow(message);
  });

  it('reports transport failure without leaking connection details', async () => {
    mockFetch.mockRejectedValueOnce(new Error('private connection details'));

    await expect(
      client.executeGetRequest('/collections', null),
    ).rejects.toThrow('Failed to send GET request.');
  });

  describe('isValidPAHRepository', () => {
    it('should return true for a valid repository', async () => {
      const mockResponse = {
        ok: true,
        json: jest.fn().mockResolvedValue({
          results: [{ name: 'validated', pulp_href: '/api/pulp/repo/1/' }],
        }),
      };
      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.isValidPAHRepository('validated');

      expect(result).toBe(true);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://test.example.com/api/galaxy/pulp/api/v3/repositories?name=validated',
        expect.any(Object),
      );
    });

    it('should return false for an invalid repository', async () => {
      const mockResponse = {
        ok: true,
        json: jest.fn().mockResolvedValue({
          results: [],
        }),
      };
      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.isValidPAHRepository('nonexistent');

      expect(result).toBe(false);
    });

    it('should return true when multiple repositories match', async () => {
      const mockResponse = {
        ok: true,
        json: jest.fn().mockResolvedValue({
          results: [
            { name: 'repo1', pulp_href: '/api/pulp/repo/1/' },
            { name: 'repo2', pulp_href: '/api/pulp/repo/2/' },
          ],
        }),
      };
      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.isValidPAHRepository('repo');

      expect(result).toBe(true);
    });

    it('should encode repository name in request URL', async () => {
      const mockResponse = {
        ok: true,
        json: jest.fn().mockResolvedValue({ results: [] }),
      };
      mockFetch.mockResolvedValue(mockResponse);

      await client.isValidPAHRepository('repo&name=value');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://test.example.com/api/galaxy/pulp/api/v3/repositories?name=repo%26name%3Dvalue',
        expect.any(Object),
      );
    });
  });
  describe('syncCollectionsByRepositories', () => {
    it('should handle authors as non-array gracefully', async () => {
      jest.spyOn(client, 'isValidPAHRepository').mockResolvedValueOnce(true);

      const mockCollectionsData = {
        data: [
          {
            collection_version: {
              namespace: 'ansible',
              name: 'test',
              version: '1.0.0',
              pulp_href: '/pulp/api/v3/content/1/',
            },
            repository: { name: 'repo1' },
          },
        ],
        links: { next: null },
      };

      const mockDetailData = {
        docs_blob: null,
        authors: 'single-author-string', // Not an array
      };

      jest
        .spyOn(client, 'executeGetRequest')
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue(mockCollectionsData),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue(mockDetailData),
        });

      const result = await client.syncCollectionsByRepositories(['repo1'], 100);

      expect(result).toHaveLength(1);
      expect(result[0].authors).toBeNull(); // Should be null since authors is not an array
    });

    it('should throw when AbortSignal is aborted during pagination', async () => {
      jest.spyOn(client, 'isValidPAHRepository').mockResolvedValue(true);

      const controller = new AbortController();
      controller.abort();

      await expect(
        client.syncCollectionsByRepositories(['repo1'], 100, controller.signal),
      ).rejects.toThrow(
        /Sync aborted, stopping pagination after 0 collections/,
      );

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining(
          'Sync aborted, stopping pagination after 0 collections',
        ),
      );
    });
  });
});
