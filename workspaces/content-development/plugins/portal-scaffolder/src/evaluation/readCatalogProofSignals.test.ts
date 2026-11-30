import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { readCatalogProofSignals } from './readCatalogProofSignals';

jest.mock('@ansible/portal-plugin-sdk', () => ({
  fetchContentSyncStatus: (api: FetchApi, base: string) =>
    api.fetch(`${base}/ansible/sync/status?ansible_contents=true`),
  formatTimeAgo: (timestamp: string) => timestamp,
}));
const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'test-repo',
    annotations: {
      'backstage.io/source-location': 'url:https://github.com/team/repo',
      'ansible.io/scm-provider': 'github',
      'ansible.io/discovery-source-id': 'github-source',
    },
  },
  spec: { type: 'git-repository' },
};
const discovery = {
  getBaseUrl: async () => 'http://catalog.test',
} as DiscoveryApi;

it('keeps unavailable read services distinct from zero findings or no activity', async () => {
  const fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 });
  const result = await readCatalogProofSignals(
    [entity],
    discovery,
    { fetch },
    true,
  );
  expect(result['component:default/test-repo']).toEqual({
    findings: 'Unavailable',
    activity: 'Unavailable',
    synced: 'Unavailable',
  });
  expect(
    fetch.mock.calls.every(
      ([url]) =>
        url.includes('sync/status') ||
        url.endsWith('ci-activity') ||
        url.includes('/apme/lookup'),
    ),
  ).toBe(true);
});

it('uses real response fields and leaves disabled APME untouched', async () => {
  const fetch = jest.fn().mockImplementation(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes('sync/status')
        ? {
            content: {
              providers: [
                {
                  sourceId: 'github-source',
                  lastSyncTime: '2026-11-27T08:00:00Z',
                },
              ],
            },
          }
        : {
            results: {
              'component:default/test-repo': {
                status: 200,
                data: {
                  workflow_runs: [{ created_at: '2026-11-27T09:00:00Z' }],
                },
              },
            },
          },
  }));
  const result = await readCatalogProofSignals(
    [entity],
    discovery,
    { fetch },
    false,
  );
  expect(result['component:default/test-repo']).toEqual({
    findings: 'Not enabled',
    activity: '2026-11-27T09:00:00Z',
    synced: '2026-11-27T08:00:00Z',
  });
  expect(fetch.mock.calls.some(([url]) => url.includes('/apme/'))).toBe(false);
  const request = JSON.parse(fetch.mock.calls[1][1].body);
  expect(request.items[0]).toMatchObject({
    provider: 'github',
    owner: 'team',
    repo: 'repo',
    per_page: 1,
  });
});
