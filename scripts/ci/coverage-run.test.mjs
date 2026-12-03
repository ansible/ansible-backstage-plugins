import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { load } from 'js-yaml';

const workflow = load(
  readFileSync(
    new URL('../../.github/workflows/code-quality.yml', import.meta.url),
    'utf8',
  ),
);
const step = workflow.jobs.sonarcloud.steps.find(s => s.id === 'get-run-id');
const repository = 'ansible/ansible-backstage-plugins';
const sha = 'a'.repeat(40);
const runPath = `/repos/${repository}/actions/runs/123`;
const pushRunsPath = `/repos/${repository}/actions/workflows/push.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=1`;
const producer = (overrides = {}) => ({
  id: 123,
  run_attempt: 1,
  head_sha: sha,
  head_branch: 'feature/content',
  event: 'pull_request',
  path: '.github/workflows/pr.yml',
  repository: { full_name: repository },
  head_repository: { full_name: 'contributor/ansible-backstage-plugins' },
  status: 'completed',
  conclusion: 'success',
  ...overrides,
});

/** Execute the workflow's real shell with no network or actual waiting. */
function execute(t, routes, env = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sonar-coverage-run-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const fixture = join(root, 'routes.json');
  const state = join(root, 'state.json');
  const output = join(root, 'output');
  writeFileSync(fixture, JSON.stringify(routes));
  writeFileSync(state, JSON.stringify({ calls: [], counts: {} }));
  writeFileSync(output, '');
  writeFileSync(
    join(bin, 'gh'),
    `#!${process.execPath}\n` +
      String.raw`
const fs = require('node:fs');
const args = process.argv.slice(2);
const routes = JSON.parse(fs.readFileSync(process.env.FAKE_GH_ROUTES, 'utf8'));
const state = JSON.parse(fs.readFileSync(process.env.FAKE_GH_STATE, 'utf8'));
const endpoint = args.find(arg => arg.startsWith('/repos/'));
state.calls.push(args);
const index = state.counts[endpoint] || 0;
state.counts[endpoint] = index + 1;
fs.writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify(state));
const responses = routes[endpoint];
if (args[0] !== 'api' || !responses) {
  console.error('Unexpected GitHub request');
  process.exit(2);
}
const response = responses[Math.min(index, responses.length - 1)];
if (response.error) {
  console.error(response.error);
  process.exit(1);
}
process.stdout.write(typeof response.value === 'string'
  ? response.value : JSON.stringify(response.value));
`,
    { mode: 0o755 },
  );
  writeFileSync(join(bin, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const result = spawnSync('bash', ['-c', step.run], {
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_TOKEN: 'test-fixture',
      GITHUB_REPOSITORY: repository,
      EVENT_NAME: 'workflow_run',
      WORKFLOW_RUN_ID: '123',
      WORKFLOW_RUN_ATTEMPT: '1',
      HEAD_SHA: sha,
      HEAD_BRANCH: 'feature/content',
      HEAD_REPOSITORY: 'contributor/ansible-backstage-plugins',
      GITHUB_OUTPUT: output,
      FAKE_GH_ROUTES: fixture,
      FAKE_GH_STATE: state,
      ...env,
    },
  });
  assert.ifError(result.error);
  return {
    ...result,
    output: readFileSync(output, 'utf8'),
    ...JSON.parse(readFileSync(state, 'utf8')),
  };
}

function assertRejected(result, message) {
  assert.notEqual(result.status, 0);
  assert.equal(result.output, '');
  assert.match(result.stdout + result.stderr, message);
}

test('successful triggering PR run ignores a cancelled sibling on the same SHA', t => {
  const result = execute(t, {
    [runPath]: [{ value: producer() }],
    [`/repos/${repository}/commits/${sha}/check-runs`]: [
      { value: { check_runs: [{ conclusion: 'cancelled' }] } },
    ],
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.output, 'run_id=123\n');
  assert.equal(result.calls.length, 1);
  assert(result.calls[0].includes(runPath));
});

test('push discovery retries startup races and waits only for the selected push run', t => {
  const push = producer({
    event: 'push',
    path: '.github/workflows/push.yml',
    head_branch: 'main',
    head_repository: { full_name: repository },
  });
  const result = execute(
    t,
    {
      [pushRunsPath]: [{ value: null }, { value: 123 }],
      [runPath]: [
        { value: { ...push, status: 'in_progress', conclusion: null } },
        { value: push },
      ],
    },
    {
      EVENT_NAME: 'push',
      HEAD_BRANCH: 'main',
      HEAD_REPOSITORY: repository,
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.output, 'run_id=123\n');
  assert.equal(result.counts[pushRunsPath], 2);
  assert.equal(result.counts[runPath], 2);
  assert(result.calls[0].includes('.workflow_runs[0].id'));
});

for (const branch of ['release-2.3', 'release-2.4', 'release-2.5']) {
  test(`${branch} analysis accepts only coverage produced for the same branch and source SHA`, t => {
    const filtered = `/repos/${repository}/actions/workflows/push.yml/runs?head_sha=${sha}&event=push&branch=${branch}&per_page=1`;
    for (const producerBranch of [branch, 'main']) {
      const result = execute(
        t,
        {
          [filtered]: [{ value: 123 }],
          [runPath]: [
            {
              value: producer({
                event: 'push',
                path: '.github/workflows/push.yml',
                head_branch: producerBranch,
                head_repository: { full_name: repository },
              }),
            },
          ],
        },
        {
          EVENT_NAME: 'push',
          HEAD_BRANCH: branch,
          HEAD_REPOSITORY: repository,
        },
      );
      assert.equal(result.counts[filtered], 1);
      if (producerBranch === branch) {
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.output, 'run_id=123\n');
      } else {
        assertRejected(result, /identity or attempt does not match/);
      }
    }
  });
}

for (const [name, overrides] of [
  ['run ID', { id: 999 }],
  ['source SHA', { head_sha: 'b'.repeat(40) }],
  ['event', { event: 'push' }],
  ['workflow', { path: '.github/workflows/unrelated.yml' }],
  ['repository', { repository: { full_name: 'other/repository' } }],
  ['head repository', { head_repository: { full_name: 'other/fork' } }],
  ['branch', { head_branch: 'other-branch' }],
  ['attempt', { run_attempt: 2 }],
]) {
  test(`rejects coverage from a different ${name}`, t => {
    const result = execute(t, { [runPath]: [{ value: producer(overrides) }] });
    assertRejected(result, /identity or attempt does not match/);
  });
}

for (const conclusion of ['failure', 'cancelled', 'skipped', null]) {
  test(`rejects the selected producer with conclusion ${conclusion}`, t => {
    const result = execute(t, {
      [runPath]: [{ value: producer({ conclusion }) }],
    });
    assertRejected(result, /did not succeed/);
  });
}

test('rejects a producer attempt changing while its run is being awaited', t => {
  const result = execute(t, {
    [runPath]: [
      { value: producer({ status: 'in_progress', conclusion: null }) },
      { value: producer({ run_attempt: 2 }) },
    ],
  });
  assertRejected(result, /identity or attempt does not match/);
});

test('GitHub API errors fail without selecting a different producer', t => {
  const result = execute(t, { [runPath]: [{ error: 'API unavailable' }] });
  assertRejected(result, /API unavailable/);
  assert.equal(result.calls.length, 1);
});

test('missing push runs fail after bounded discovery', t => {
  const result = execute(
    t,
    { [pushRunsPath]: [{ value: null }] },
    { EVENT_NAME: 'push', HEAD_BRANCH: 'main' },
  );
  assertRejected(result, /No coverage workflow run found/);
  assert.equal(result.counts[pushRunsPath], 30);
});

test('unfinished producers fail after bounded polling', t => {
  const result = execute(t, {
    [runPath]: [
      { value: producer({ status: 'in_progress', conclusion: null }) },
    ],
  });
  assertRejected(result, /Timed out/);
  assert.equal(result.counts[runPath], 180);
});

for (const env of [
  { WORKFLOW_RUN_ID: '123; exit 0' },
  { WORKFLOW_RUN_ATTEMPT: '0' },
  { HEAD_SHA: 'not-a-sha' },
  { EVENT_NAME: 'workflow_dispatch' },
]) {
  test(`invalid producer inputs fail before API access: ${JSON.stringify(
    env,
  )}`, t => {
    const result = execute(t, {}, env);
    assert.notEqual(result.status, 0);
    assert.equal(result.output, '');
    assert.equal(result.calls.length, 0);
  });
}

test('push discovery filters and encodes the branch before selecting a producer on the same SHA', t => {
  const branch = 'stable/release+fix';
  const unfiltered = `/repos/${repository}/actions/workflows/push.yml/runs?head_sha=${sha}&event=push&per_page=1`;
  const filtered = `/repos/${repository}/actions/workflows/push.yml/runs?head_sha=${sha}&event=push&branch=stable%2Frelease%2Bfix&per_page=1`;
  const result = execute(
    t,
    {
      // Without the branch filter, a newer devel run would be chosen and rejected.
      [unfiltered]: [{ value: 999 }],
      [filtered]: [{ value: 123 }],
      [`/repos/${repository}/actions/runs/999`]: [
        {
          value: producer({
            id: 999,
            event: 'push',
            path: '.github/workflows/push.yml',
            head_branch: 'devel',
            head_repository: { full_name: repository },
          }),
        },
      ],
      [runPath]: [
        {
          value: producer({
            event: 'push',
            path: '.github/workflows/push.yml',
            head_branch: branch,
            head_repository: { full_name: repository },
          }),
        },
      ],
    },
    { EVENT_NAME: 'push', HEAD_BRANCH: branch, HEAD_REPOSITORY: repository },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.output, 'run_id=123\n');
  assert.equal(result.counts[filtered], 1);
  assert.equal(result.counts[unfiltered], undefined);
  assert.equal(
    result.counts[`/repos/${repository}/actions/runs/999`],
    undefined,
  );
});
