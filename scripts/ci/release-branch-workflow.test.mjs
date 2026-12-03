import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { load } from 'js-yaml';

const read = name =>
  load(
    readFileSync(
      new URL(`../../.github/workflows/${name}.yml`, import.meta.url),
      'utf8',
    ),
  );
const runs = (job, event, ref, inputs = {}) =>
  runInNewContext(job.if, { github: { event_name: event, ref }, inputs });

test('release-2.4 receives pre-commit and matching coverage producer/analysis triggers', () => {
  assert(read('test').on.pull_request.branches.includes('release-2.4'));
  for (const name of ['push', 'code-quality', 'sdk-package-validation']) {
    const workflow = read(name);
    assert(workflow.on.push.branches.includes('main'));
    assert(workflow.on.push.branches.includes('release-2.4'));
    assert(!workflow.on.push.branches.includes('release-*'));
    assert.equal(workflow.on.pull_request_target, undefined);
  }
  const push = read('push');
  assert(push.jobs.docs.steps.some(step => step.run === 'mkdocs build'));
  const coverage = push.jobs.test.steps.find(
    step =>
      step.uses?.startsWith('actions/upload-artifact@') &&
      step.with.name === 'coverage-report-${{ matrix.node-version }}',
  );
  assert(
    coverage,
    'Release pushes must produce the existing coverage artifact',
  );
  assert(
    push.jobs.test.steps.some(
      step => step.run === 'node --test scripts/ci/*.test.mjs',
    ),
    'Push validation must exercise its workflow regression tests',
  );
});

test('release docs build without replacing the existing GitHub Pages deployment', () => {
  const steps = read('push').jobs.docs.steps;
  const build = steps.find(step => step.run === 'mkdocs build');
  assert(build);
  assert.equal(runs(build, 'push', 'refs/heads/release-2.4'), true);
  const deployment = steps.find(step => step.run?.includes('mkdocs gh-deploy'));
  assert(deployment);
  assert.equal(runs(deployment, 'push', 'refs/heads/release-2.4'), false);
  // Preserve existing deployment behavior outside the new release branch.
  for (const ref of [
    'refs/heads/main',
    'refs/heads/devel',
    'refs/heads/stable/2.3',
  ]) {
    assert.equal(runs(deployment, 'push', ref), true);
  }
});

test('release SDK pushes remain read-only while main keeps signed candidate validation', () => {
  const workflow = read('sdk-package-validation');
  const unsigned = workflow.jobs.packages;
  const signed = workflow.jobs['attested-packages'];
  const boundary = read('sdk-package-validation-run').jobs.validate.steps.find(
    step => step.name === 'Enforce signing boundary',
  );
  assert(boundary);
  assert.equal(unsigned.with.attest, false);
  assert.deepEqual(unsigned.permissions, { contents: 'read' });
  assert.deepEqual(unsigned.strategy.matrix.node, ['22', '24']);
  assert.equal(signed.with.attest, true);
  for (const [event, ref, expectUnsigned, expectSigned] of [
    ['push', 'refs/heads/release-2.4', true, false],
    ['push', 'refs/heads/main', false, true],
    ['pull_request', 'refs/pull/42/merge', true, false],
    ['workflow_dispatch', 'refs/heads/release-2.4', true, false],
    ['workflow_dispatch', 'refs/heads/main', false, true],
    ['push', 'refs/heads/feature/example', false, false],
  ]) {
    assert.equal(
      runs(unsigned, event, ref),
      expectUnsigned,
      `${event}: ${ref}`,
    );
    assert.equal(runs(signed, event, ref), expectSigned, `${event}: ${ref}`);
    if (expectSigned)
      assert.equal(runs(boundary, event, ref, { attest: true }), false);
  }
  assert.equal(
    runs(boundary, 'push', 'refs/heads/release-2.4', { attest: true }),
    true,
    'The reusable workflow must reject a release-branch signing request',
  );
  assert.equal(unsigned.environment, undefined);
  assert.equal(unsigned.permissions['id-token'], undefined);
  assert.equal(unsigned.permissions.attestations, undefined);
});
