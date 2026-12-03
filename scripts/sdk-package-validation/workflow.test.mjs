import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const workflow = readFileSync(
  new URL('../../.github/workflows/sdk-package-publish.yml', import.meta.url),
  'utf8',
);

for (const name of ['sdk-package-publish', 'sdk-package-validation-run']) {
  const source = readFileSync(
    new URL(`../../.github/workflows/${name}.yml`, import.meta.url),
    'utf8',
  );

  test(`${name} isolates native caches by installed Node version and platform`, () => {
    const setup = source.match(
      /- uses: actions\/setup-node@[^\n]+\n([\s\S]*?)(?=\n      -)/,
    )?.[1];
    assert(setup, 'Missing Node setup before dependency installation');
    assert.match(setup, /id: node\n/);
    const install = source.match(
      /- uses: backstage\/actions\/yarn-install@[^\n]+\n([\s\S]*?)(?=\n      -)/,
    )?.[1];
    assert(install, 'Missing SDK dependency installation');
    const prefix = install.match(/cache-prefix: (.+)/)?.[1];
    assert(prefix, 'Native dependency caches require a non-empty prefix');
    assert.match(prefix, /^sdk-native-v1-/);
    const render = (os, arch, version) => {
      const context = {
        'runner.os': os,
        'runner.arch': arch,
        'steps.node.outputs.node-version': version,
      };
      return prefix.replace(/\$\{\{ ([^}]+) \}\}/g, (_, key) => {
        assert(Object.hasOwn(context, key), `Unexpected cache input: ${key}`);
        return context[key];
      });
    };
    const baseline = render('Linux', 'X64', 'v22.22.3');
    assert.equal(baseline, 'sdk-native-v1-Linux-X64-v22.22.3');
    for (const environment of [
      ['Linux', 'X64', 'v24.22.3'],
      ['Linux', 'X64', 'v22.22.4'],
      ['Linux', 'ARM64', 'v22.22.3'],
      ['macOS', 'X64', 'v22.22.3'],
    ]) {
      assert.notEqual(render(...environment), baseline);
    }
    assert(source.indexOf('id: node') < source.indexOf('cache-prefix:'));
  });

  test(`${name} checks SQLite after installation and fails closed on an incompatible binary`, () => {
    const probePosition = source.indexOf(
      '- name: Verify native SQLite runtime',
    );
    assert(
      probePosition > source.indexOf('uses: backstage/actions/yarn-install'),
    );
    const guardedStep =
      name === 'sdk-package-publish'
        ? '- name: Run repository tests'
        : '- name: Build, pack, audit, and exercise isolated consumers';
    assert(probePosition < source.indexOf(guardedStep));
    const probe = source.slice(probePosition).split('\n      - ')[0];
    assert.doesNotMatch(probe, /continue-on-error|if:/);
    const script = probe
      .split("node <<'NODE'\n")[1]
      .split('\n          NODE')[0]
      .split('\n')
      .map(line => line.replace(/^ {10}/, ''))
      .join('\n');
    const success = spawnSync(process.execPath, ['-e', script], {
      encoding: 'utf8',
    });
    assert.equal(success.status, 0, success.stderr);
    assert.match(success.stdout, /SQLite verified on Node/);
    const broken = spawnSync(
      process.execPath,
      [
        '-e',
        `
      const Module = require('node:module');
      const load = Module._load;
      Module._load = function(name, ...args) {
        if (name === 'better-sqlite3') throw new Error('simulated incompatible SQLite ABI');
        return load.call(this, name, ...args);
      };
      ${script}
    `,
      ],
      { encoding: 'utf8' },
    );
    assert.notEqual(broken.status, 0);
    assert.match(broken.stderr, /simulated incompatible SQLite ABI/);
  });
}

test('the publisher allows both verification phases and setup/upload headroom', () => {
  const publisher = workflow.split('\n  publish:\n')[1];
  const timeout = publisher.match(/^    timeout-minutes: (\d+)$/m);
  assert(timeout, 'The protected publisher needs an explicit job timeout');
  const verificationPhasesMinutes = 2 * 10;
  const setupAndUploadsMinutes = 20;
  assert(
    Number(timeout[1]) >= verificationPhasesMinutes + setupAndUploadsMinutes,
    'Publisher timeout must cover both verification budgets plus setup and uploads',
  );
});

test('the pre-checkout shell gate rejects differently cased and disallowed refs', () => {
  const block = workflow
    .split('- name: Validate release branch\n')[1]
    .split('      - name:')[0];
  const script = block
    .split('run: |\n')[1]
    .split('\n')
    .map(line => line.replace(/^ {10}/, ''))
    .join('\n');
  assert(
    workflow.indexOf('Validate release branch') <
      workflow.indexOf('uses: actions/checkout'),
  );
  for (const [ref, allowed] of [
    ['refs/heads/main', true],
    ['refs/heads/release-1', true],
    ['refs/heads/Main', false],
    ['refs/heads/Release-1', false],
    ['refs/heads/release-', false],
    ['refs/heads/release-1/nested', false],
    ['refs/tags/release-1', false],
    ['refs/heads/feature', false],
  ]) {
    const result = spawnSync('bash', ['-c', script], {
      env: { GITHUB_REF: ref },
      encoding: 'utf8',
    });
    assert.equal(result.status === 0, allowed, `${ref}: ${result.stderr}`);
  }
});

test('public diagnostics are sanitized and reruns retain distinct evidence', () => {
  const diagnostics = workflow
    .split('- name: Retain security diagnostics')[1]
    .split('- name: Verify complete release set')[0];
  assert.match(
    diagnostics,
    /name: sdk-security-diagnostics-\$\{\{ github.run_attempt \}\}/,
  );
  assert.deepEqual(
    [
      ...diagnostics.matchAll(
        /\$\{\{ runner.temp \}\}\/sdk-release\/security\/(\S+)/g,
      ),
    ].map(match => match[1]),
    [
      'scan-status.json',
      'consumer.yarn.lock',
      'yarn-audit.ndjson',
      'dependency-audit.summary.json',
    ],
  );
  assert.match(
    workflow,
    /name: sdk-npm-preview-\$\{\{ github.run_attempt \}\}/,
  );
  assert.match(
    workflow,
    /artifact-ids: \$\{\{ needs.build.outputs.artifact-id \}\}/,
  );
});

test('signed evidence must be uploaded successfully before any registry write', () => {
  const upload = workflow.indexOf('- name: Upload signed release evidence');
  const publish = workflow.indexOf(
    '- name: Publish exact archives through npm OIDC',
  );
  assert(
    upload >
      workflow.indexOf('- name: Sign archive, SBOM and report provenance'),
  );
  assert(publish > upload);
  assert.doesNotMatch(workflow.slice(upload, publish), /if: always/);
  assert.doesNotMatch(workflow.slice(publish), /if: always/);
  assert.match(workflow.slice(upload, publish), /if-no-files-found: error/);
});

test('bootstrap preparation retains review, scans and attestations while skipping publication', () => {
  assert.match(
    workflow,
    /prepare_bootstrap:\n\s+description:.*\n\s+required: false\n\s+type: boolean\n\s+default: false/,
  );
  const publisher = workflow.split('\n  publish:\n')[1];
  assert.match(publisher, /environment: npm-preview/);
  const publishStep = publisher.split(
    '- name: Publish exact archives through npm OIDC',
  )[1];
  assert.match(publishStep, /if: \$\{\{ !inputs.prepare_bootstrap \}\}/);
  assert.match(publishStep, /publish\.mjs" --publish/);
  const protectedSteps = publisher.slice(
    0,
    publisher.indexOf('- name: Publish exact archives through npm OIDC'),
  );
  assert.match(protectedSteps, /Revalidate approved archive bytes/);
  assert.match(protectedSteps, /Sign archive, SBOM and report provenance/);
  assert.match(protectedSteps, /Upload signed release evidence/);
  assert.doesNotMatch(protectedSteps, /prepare_bootstrap/);
});

test('exact Scaffolder bootstrap is opt-in and reaches only the protected publisher', () => {
  assert.match(
    workflow,
    /use_bootstrapped_scaffolder:\n\s+description:.*\n\s+required: false\n\s+type: boolean\n\s+default: false/,
  );
  const [build, publisher] = workflow.split('\n  publish:\n');
  assert.doesNotMatch(build, /SDK_USE_BOOTSTRAPPED_SCAFFOLDER:/);
  assert.match(
    publisher,
    /SDK_USE_BOOTSTRAPPED_SCAFFOLDER: \$\{\{ inputs.use_bootstrapped_scaffolder \}\}/,
  );
  assert.match(publisher, /environment: npm-preview/);
});
