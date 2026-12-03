import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  reportStatus,
  resolvePullRequest,
  statusContext,
} from './sonar-status.mjs';

const repository = 'ansible/ansible-backstage-plugins';
const sha = 'a'.repeat(40);
const targetUrl = `https://github.com/${repository}/actions/runs/123/attempts/1`;
const run = {
  event: 'pull_request',
  conclusion: 'success',
  head_sha: sha,
  head_branch: 'fix/fork-branch',
  head_repository: { full_name: 'contributor/plugins' },
};
const pr = {
  number: 12,
  state: 'open',
  base: { repo: { full_name: repository } },
  head: {
    sha,
    ref: run.head_branch,
    repo: { full_name: run.head_repository.full_name },
  },
};
function fixture({ prs = [pr], previous = targetUrl, statusPages } = {}) {
  const calls = [];
  const api = async (path, options) => {
    calls.push({ path, options });
    if (path.includes('/pulls?')) return prs;
    if (path.includes('/status?')) {
      const query = new URL(path, 'https://api.github.com').searchParams;
      assert.equal(query.get('per_page'), '100');
      return {
        statuses: statusPages
          ? (statusPages[Number(query.get('page')) - 1] ?? [])
          : [{ context: statusContext, target_url: previous }],
      };
    }
    assert.equal(options.method, 'POST');
    return {};
  };
  return { api, calls, options: { api, repository, run, targetUrl } };
}

test('pending approval is linked to the exact fork PR SHA, never the workflow default-branch SHA', async () => {
  const { calls, options } = fixture();
  assert.equal(await reportStatus({ ...options, phase: 'pending' }), true);
  assert.equal(calls.at(-1).path, `/repos/${repository}/statuses/${sha}`);
  assert.deepEqual(calls.at(-1).options.body, {
    context: statusContext,
    state: 'pending',
    description: 'Awaiting sonarcloud-analysis approval or analysis',
    target_url: targetUrl,
  });
});

for (const base of ['release-2.3', 'release-2.4', 'release-2.5']) {
  test(`PRs targeting ${base} retain the same exact-head reporting and approval boundary`, async () => {
    const releasePr = { ...pr, base: { ...pr.base, ref: base } };
    const { calls, options } = fixture({ prs: [releasePr] });
    assert.equal(await reportStatus({ ...options, phase: 'pending' }), true);
    assert.equal(calls.at(-1).path, `/repos/${repository}/statuses/${sha}`);
    assert.equal(calls.at(-1).options.body.state, 'pending');
    assert.match(
      calls.at(-1).options.body.description,
      /Awaiting sonarcloud-analysis approval/,
    );
  });
}

for (const [result, state] of [
  ['success', 'success'],
  ['failure', 'failure'],
  ['cancelled', 'failure'],
  ['skipped', 'failure'],
  [undefined, 'failure'],
]) {
  test(`scan result ${result} is reported as ${state}`, async () => {
    const { calls, options } = fixture();
    assert.equal(
      await reportStatus({ ...options, phase: 'complete', result }),
      true,
    );
    assert.equal(calls.at(-1).options.body.state, state);
  });
}

const unrelatedStatuses = Array.from({ length: 100 }, (_, index) => ({
  context: `other-check-${index}`,
  target_url: 'https://example.com/check',
}));

test('completion finds Sonar on a later status page and stops at that page', async () => {
  const { calls, options } = fixture({
    statusPages: [
      unrelatedStatuses,
      [{ context: statusContext, target_url: targetUrl }],
    ],
  });
  assert.equal(
    await reportStatus({ ...options, phase: 'complete', result: 'success' }),
    true,
  );
  const reads = calls.filter(c => c.path.includes('/status?'));
  assert.equal(reads.length, 2);
  assert(reads[1].path.endsWith('page=2'));
  assert.equal(calls.at(-1).options.body.state, 'success');
});

test('a later-page Sonar status still requires the current run owner', async () => {
  const { calls, options } = fixture({
    statusPages: [
      unrelatedStatuses,
      [
        {
          context: statusContext,
          target_url: targetUrl.replace('/123/', '/124/'),
        },
      ],
    ],
  });
  assert.equal(
    await reportStatus({ ...options, phase: 'complete', result: 'success' }),
    false,
  );
  assert(!calls.some(c => c.options?.method === 'POST'));
});

test('completion exhausts status pages without posting when Sonar is absent', async () => {
  const { calls, options } = fixture({
    statusPages: [unrelatedStatuses, unrelatedStatuses],
  });
  assert.equal(
    await reportStatus({ ...options, phase: 'complete', result: 'success' }),
    false,
  );
  assert.equal(calls.filter(c => c.path.includes('/status?')).length, 3);
  assert(!calls.some(c => c.options?.method === 'POST'));
});

test('later-page API failures do not publish a completion status', async () => {
  const { api, calls, options } = fixture({ statusPages: [unrelatedStatuses] });
  await assert.rejects(
    reportStatus({
      ...options,
      phase: 'complete',
      result: 'success',
      api: async (path, request) => {
        if (path.endsWith('page=2')) throw new Error('API unavailable');
        return api(path, request);
      },
    }),
    /API unavailable/,
  );
  assert(!calls.some(c => c.options?.method === 'POST'));
});

test('superseded or closed PR heads and mismatched source repositories do not receive statuses', async () => {
  for (const wrong of [
    { ...pr, head: { ...pr.head, sha: 'b'.repeat(40) } },
    { ...pr, head: { ...pr.head, ref: 'different-branch' } },
    { ...pr, head: { ...pr.head, repo: { full_name: 'other/plugins' } } },
    { ...pr, state: 'closed' },
    { ...pr, base: { repo: { full_name: 'other/repository' } } },
  ]) {
    const { calls, options } = fixture({ prs: [wrong] });
    assert.equal(await reportStatus({ ...options, phase: 'pending' }), false);
    assert(!calls.some(c => c.options?.method === 'POST'));
  }
});

test('multiple PRs for the same head are rejected instead of guessing a base', async () => {
  const { options } = fixture({ prs: [pr, { ...pr, number: 13 }] });
  await assert.rejects(
    reportStatus({ ...options, phase: 'pending' }),
    /Ambiguous/,
  );
});

test('older runs and attempts cannot overwrite newer results', async () => {
  for (const previous of [
    targetUrl.replace('/123/', '/124/'),
    targetUrl.replace('/attempts/1', '/attempts/2'),
  ]) {
    const { calls, options } = fixture({ previous });
    assert.equal(
      await reportStatus({ ...options, phase: 'complete', result: 'success' }),
      false,
    );
    assert(!calls.some(c => c.options?.method === 'POST'));
  }
});

test('failed-job retries complete without rerunning the successful pending reporter', async () => {
  for (const previousAttempt of [1, 2]) {
    const { calls, options } = fixture({
      previous: targetUrl.replace(
        '/attempts/1',
        `/attempts/${previousAttempt}`,
      ),
    });
    const retryUrl = targetUrl.replace('/attempts/1', '/attempts/3');
    assert.equal(
      await reportStatus({
        ...options,
        targetUrl: retryUrl,
        phase: 'complete',
        result: 'success',
      }),
      true,
    );
    assert.equal(calls.at(-1).options.body.state, 'success');
    assert.equal(calls.at(-1).options.body.target_url, retryUrl);
  }
});

test('completion requires an existing status owned by this exact workflow run', async () => {
  for (const previous of [
    null,
    'not-a-run-url',
    targetUrl.replace('/attempts/1', '/attempts/0'),
    targetUrl.replace(repository, 'other/repository'),
    targetUrl.replace('github.com', 'example.com'),
    targetUrl.replace('/123/', '/122/'),
  ]) {
    const { calls, options } = fixture({ previous });
    assert.equal(
      await reportStatus({ ...options, phase: 'complete', result: 'success' }),
      false,
    );
    assert(!calls.some(c => c.options?.method === 'POST'));
  }
});

test('backports, failed tests and non-PR events never publish a status', async () => {
  for (const changes of [
    { head_branch: 'patchback/backports/1' },
    { conclusion: 'failure' },
    { event: 'push' },
  ]) {
    const { calls, options } = fixture();
    assert.equal(
      await reportStatus({
        ...options,
        run: { ...run, ...changes },
        phase: 'pending',
      }),
      false,
    );
    assert.equal(calls.length, 0);
  }
});

test('fork branch metacharacters remain query data and malformed SHAs fail before API calls', async () => {
  const branch = 'feature/quote"&page=50';
  let query;
  await resolvePullRequest(
    async path => {
      query = new URL(path, 'https://api.github.com');
      return [];
    },
    repository,
    { ...run, head_branch: branch },
  );
  assert.equal(query.searchParams.get('head'), `contributor:${branch}`);
  assert.equal(query.searchParams.get('page'), '1');
  const { api, calls } = fixture();
  await assert.rejects(
    resolvePullRequest(api, repository, { ...run, head_sha: 'bad-sha' }),
    /Invalid source SHA/,
  );
  assert.equal(calls.length, 0);
});

test('API failures cannot produce a green status', async () => {
  const { options } = fixture();
  await assert.rejects(
    reportStatus({
      ...options,
      phase: 'pending',
      api: async () => {
        throw new Error('API unavailable');
      },
    }),
    /API unavailable/,
  );
});
