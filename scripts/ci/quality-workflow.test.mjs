import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { load } from 'js-yaml';

const read = path =>
  load(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const workflow = read('.github/workflows/code-quality.yml');

test('Sonar retains workflow_run and approval protection with trusted status reporters', () => {
  assert.equal(workflow.on.pull_request_target, undefined);
  assert.deepEqual(workflow.on.workflow_run, {
    workflows: ['PR'],
    types: ['completed'],
  });
  assert.equal(workflow.jobs.sonarcloud.needs, 'sonar-status');
  assert.match(workflow.jobs.sonarcloud.environment, /sonarcloud-analysis/);
  assert.match(workflow.jobs.sonarcloud.if, /!cancelled\(\)/);
  assert.match(workflow.jobs.sonarcloud.if, /outputs.eligible == 'true'/);
  assert.match(workflow.jobs['sonar-result'].if, /always\(\)/);
  for (const name of ['sonar-status', 'sonar-result']) {
    const job = workflow.jobs[name];
    assert.equal(job.environment, undefined);
    assert.equal(job.permissions.statuses, 'write');
    assert.equal(job.steps[0].with.ref, '${{ github.workflow_sha }}');
    assert.equal(job.steps[0].with['persist-credentials'], false);
    assert(!JSON.stringify(job).includes('SONAR_TOKEN'));
    assert(!JSON.stringify(job).includes('workflow_run.head_sha'));
  }
});

test('Codecov covers every workspace plugin and uploads only the intended LCOV file', () => {
  const config = read('.codecov.yml');
  assert.deepEqual(config.flags.plugins.paths, ['workspaces/*/plugins/**']);
  assert.equal(config.flags.plugins.carryforward, false);
  for (const path of [
    '.github/workflows/pr.yml',
    '.github/workflows/push.yml',
  ]) {
    const uploader = read(path).jobs.test.steps.find(s =>
      s.uses?.startsWith('codecov/codecov-action@'),
    );
    assert.equal(uploader.with.files, './coverage/lcov-plugins.info');
    assert.equal(uploader.with.disable_search, true);
    assert.equal(uploader.with.file, undefined);
    assert.equal(uploader.with.flags, 'plugins');
  }
});

test('Sonar downloads coverage only from its verified producer run', () => {
  const steps = workflow.jobs.sonarcloud.steps;
  assert(!JSON.stringify(steps).includes('wait-on-check-action'));
  const producerIndex = steps.findIndex(s => s.id === 'get-run-id');
  const downloadIndex = steps.findIndex(
    s => s.name === 'Download coverage artifacts',
  );
  assert(producerIndex >= 0 && producerIndex < downloadIndex);
  const producer = steps[producerIndex];
  assert.equal(
    producer.env.WORKFLOW_RUN_ID,
    '${{ github.event.workflow_run.id }}',
  );
  assert.equal(
    producer.env.WORKFLOW_RUN_ATTEMPT,
    '${{ github.event.workflow_run.run_attempt }}',
  );
  assert(producer['timeout-minutes'] > 0);
  assert.match(
    steps[downloadIndex].with.command,
    /steps.get-run-id.outputs.run_id/,
  );
  assert.match(steps[downloadIndex].with.command, /coverage-report-22/);
  assert.equal(
    steps.find(s => s.name === 'Run tests with coverage (manual dispatch)').if,
    "github.event_name == 'workflow_dispatch'",
  );
});
