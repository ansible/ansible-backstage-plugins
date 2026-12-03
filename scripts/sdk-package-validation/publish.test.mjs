import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { emptyAuditExceptions, verifyAudit } from './audit-exceptions.mjs';
import {
  createSecurityScope,
  scopeDigest,
  securityPolicy,
} from './security-scope.mjs';

const version = '0.1.0-alpha.2';
const sha = 'a'.repeat(40);
const json = (path, data) => writeFileSync(path, JSON.stringify(data));
const digest = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex');
const oidc = {
  GITHUB_ACTIONS: 'true',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REPOSITORY: 'ansible/ansible-backstage-plugins',
  GITHUB_REF: 'refs/heads/main',
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.invalid',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'test-context',
};

function releaseFixture(
  t,
  ref = 'refs/heads/main',
  names = ['example', 'common'],
  candidateVersion = version,
) {
  const root = mkdtempSync(join(tmpdir(), 'sdk-publish-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scripts = join(root, 'scripts/sdk-package-validation');
  mkdirSync(scripts, { recursive: true });
  for (const name of [
    'publish.mjs',
    'release.mjs',
    'validate-archive.mjs',
    'sbom.mjs',
    'security.mjs',
    'security-scope.mjs',
    'audit-exceptions.mjs',
  ]) {
    copyFileSync(new URL(name, import.meta.url), join(scripts, name));
  }
  json(join(scripts, 'audit-exceptions.json'), emptyAuditExceptions());
  writeFileSync(join(root, 'LICENSE'), 'test license');
  const directory = join(root, 'release');
  mkdirSync(join(directory, 'artifacts'), { recursive: true });
  mkdirSync(join(directory, 'sboms'));
  mkdirSync(join(root, 'package'));
  const candidates = [];
  const index = [];
  const paths = [];
  // Deliberately list the consumer first so sorting bugs cannot pass by accident.
  for (const name of names) {
    const path = `workspaces/portal-core/plugins/${name}`;
    paths.push(path);
    mkdirSync(join(root, path), { recursive: true });
    const manifest = {
      name: `@ansible/${name}`,
      version: candidateVersion,
      private: false,
      license: 'Apache-2.0',
      publishConfig: { access: 'public' },
      repository: {
        type: 'git',
        url: 'https://github.com/ansible/ansible-backstage-plugins.git',
        directory: path,
      },
      main: 'index.js',
      types: 'index.d.ts',
      ...(name !== 'common'
        ? { dependencies: { '@ansible/common': candidateVersion } }
        : {}),
    };
    json(join(root, path, 'package.json'), manifest);
    json(join(root, 'package/package.json'), manifest);
    for (const file of ['LICENSE', 'index.js', 'index.d.ts'])
      writeFileSync(
        join(root, 'package', file),
        file === 'LICENSE' ? 'test license' : '',
      );
    const archive = join(directory, `artifacts/${name}.tgz`);
    execFileSync('tar', ['-czf', archive, '-C', root, 'package']);
    const candidate = {
      name: manifest.name,
      version: candidateVersion,
      sha256: digest(archive),
    };
    candidates.push(candidate);
    const sbomName = `${name}.spdx.json`;
    const sbom = join(directory, 'sboms', sbomName);
    json(sbom, {
      spdxVersion: 'SPDX-2.3',
      packages: [
        {
          name: manifest.name,
          versionInfo: candidateVersion,
          externalRefs: [
            {
              referenceType: 'purl',
              referenceLocator: `pkg:npm/${manifest.name}@${candidateVersion}`,
            },
          ],
        },
      ],
    });
    index.push({
      name: manifest.name,
      version: candidateVersion,
      archiveSha256: candidate.sha256,
      sbom: sbomName,
      sbomSha256: digest(sbom),
    });
  }
  json(join(scripts, 'packages.json'), paths);
  const report = {
    commit: sha,
    includesUncommittedChanges: false,
    packages: candidates,
  };
  json(join(directory, 'report.json'), report);
  json(join(directory, 'sboms/index.json'), index);
  const security = join(directory, 'security');
  mkdirSync(security);
  const securityFiles = [];
  const scope = createSecurityScope(paths);
  for (const [offset, category] of [
    '/language:javascript-typescript',
    '/language:actions',
  ].entries()) {
    const id = offset + 1;
    const metadata = `codeql-${id}.metadata.json`;
    const summary = `codeql-${id}.summary.json`;
    json(join(security, metadata), {
      analysis_key: 'codeql-default-setup',
      id,
      category,
      commit_sha: sha,
      ref,
      tool: { name: 'CodeQL' },
      rules_count: 1,
      results_count: 0,
      error: '',
    });
    json(join(security, summary), {
      policy: securityPolicy,
      scopeSha256: scopeDigest(scope),
      sourceSarifSha256: 'a'.repeat(64),
      reportedFindings: 0,
      excludedFindings: 0,
      blockingFindings: 0,
    });
    securityFiles.push(metadata, summary);
  }
  writeFileSync(
    join(security, 'consumer.yarn.lock'),
    'isolated consumer lockfile',
  );
  writeFileSync(
    join(security, 'yarn-audit.ndjson'),
    JSON.stringify({ type: 'info', data: 'No audit suggestions' }),
  );
  securityFiles.push('consumer.yarn.lock', 'yarn-audit.ndjson');
  json(
    join(security, 'dependency-audit.summary.json'),
    verifyAudit(readFileSync(join(security, 'yarn-audit.ndjson'), 'utf8'), 0, {
      lockSha256: digest(join(security, 'consumer.yarn.lock')),
    }),
  );
  securityFiles.push('dependency-audit.summary.json');
  json(join(security, 'report.json'), {
    commit: sha,
    ref,
    policy: securityPolicy,
    scope,
    packages: candidates,
    auditExitCode: 0,
    files: securityFiles.map(name => ({
      name,
      sha256: digest(join(security, name)),
    })),
  });

  const events = join(root, 'events.jsonl');
  const preload = join(root, 'registry-stub.mjs');
  writeFileSync(
    preload,
    String.raw`
    import assert from 'node:assert/strict';
    import { appendFileSync, readFileSync } from 'node:fs';
    import { createHash } from 'node:crypto';
    import { join } from 'node:path';
    if (process.env.TEST_CLOCK_BEFORE) Date.now = () => Date.parse(process.env.TEST_CLOCK_BEFORE);
    let pendingReads = 0;
    if (process.env.TEST_TIMEOUT_DURATION_MS) {
      const start = Date.now();
      Date.now = () => start + Number(process.env.TEST_TIMEOUT_DURATION_MS) *
        readFileSync(process.env.PUBLISH_EVENTS, 'utf8').split('\n').filter(line => line.includes('"kind":"verify"')).length;
    }
    if (process.env.TEST_UPLOAD_DURATION_MS) {
      const start = Date.now();
      Date.now = () => start + Number(process.env.TEST_UPLOAD_DURATION_MS) *
        readFileSync(process.env.PUBLISH_EVENTS, 'utf8').split('\n').filter(line => line.includes('"kind":"publish"')).length;
    }
    if (process.env.REGISTRY_CASE?.startsWith('pending') || process.env.REGISTRY_CASE?.includes('timeout')) {
      globalThis.setTimeout = callback => { queueMicrotask(callback); return 0; };
    }
    globalThis.fetch = async url => {
      assert(url.startsWith('https://registry.npmjs.org/'));
      const path = decodeURIComponent(new URL(url).pathname.slice(1));
      const versionUrl = path.endsWith('/' + process.env.SDK_RELEASE_VERSION);
      const name = versionUrl ? path.slice(0, -process.env.SDK_RELEASE_VERSION.length - 1) : path;
      if (versionUrl) {
        appendFileSync(process.env.PUBLISH_EVENTS, JSON.stringify({ kind: 'verify', name }) + '\n');
        if (process.env.REGISTRY_CASE === 'body-timeout-once' && ++pendingReads === 1) {
          return { status: 200, json: async () => { throw new DOMException('body timeout', 'TimeoutError'); } };
        }
        if (process.env.REGISTRY_CASE === 'fatal-network') throw new Error('non-transient network failure');
        if (process.env.REGISTRY_CASE === 'timeout-once' && ++pendingReads === 1) {
          throw new DOMException('simulated transient timeout', 'TimeoutError');
        }
        if (process.env.REGISTRY_CASE === 'timeout-forever') {
          throw new DOMException('simulated transient timeout', 'TimeoutError');
        }
        if (process.env.REGISTRY_CASE === 'pending-forever' ||
            (process.env.REGISTRY_CASE === 'pending' && ++pendingReads <= 3)) {
          return new Response('{}', { status: process.env.REGISTRY_CASE === 'pending-forever' ? 404 : [404, 429, 503][pendingReads - 1] });
        }
        const archive = join(process.env.SDK_VALIDATION_DIR, 'artifacts', name.split('/')[1] + '.tgz');
        const integrity = 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64');
        return new Response(JSON.stringify({ name, version: process.env.SDK_RELEASE_VERSION, dist: { integrity: process.env.REGISTRY_CASE?.endsWith('tampered') ? 'bad' : integrity } }));
      }
      appendFileSync(process.env.PUBLISH_EVENTS, JSON.stringify({ kind: 'precheck', name, url }) + '\n');
      const failing = name === '@ansible/example';
      const bootstrap = name === '@ansible/portal-scaffolder-module' && process.env.REGISTRY_CASE?.startsWith('bootstrap');
      const exists = (failing && process.env.REGISTRY_CASE === 'existing') || bootstrap;
      if (failing && process.env.TEST_CLOCK_AFTER_PREFLIGHT) Date.now = () => Date.parse(process.env.TEST_CLOCK_AFTER_PREFLIGHT);
      const versions = exists ? { [process.env.SDK_RELEASE_VERSION]: {} } : {};
      const placeholderCase = bootstrap && process.env.REGISTRY_CASE?.startsWith('bootstrap-placeholder');
      if (placeholderCase) {
        const placeholder = {
          name,
          version: '0.0.0-stage',
          stub: true,
          dist: { integrity: 'sha512-VD72rROf2jf2Hn7DTgEtsCjzhsowGJTrZJeo9NoaomhiJhoclkO2o30Lr3Lmn9vJnfxwpKqO4XHPYOq5o+f4mw==' },
        };
        switch (process.env.REGISTRY_CASE) {
          case 'bootstrap-placeholder-no-marker': delete placeholder.stub; break;
          case 'bootstrap-placeholder-false-marker': placeholder.stub = false; break;
          case 'bootstrap-placeholder-name': placeholder.name = '@ansible/other'; break;
          case 'bootstrap-placeholder-version': placeholder.version = '0.0.1'; break;
          case 'bootstrap-placeholder-integrity': placeholder.dist.integrity = 'bad'; break;
          case 'bootstrap-placeholder-no-integrity': delete placeholder.dist; break;
        }
        versions['0.0.0-stage'] = process.env.REGISTRY_CASE === 'bootstrap-placeholder-null' ? null : placeholder;
      }
      if (bootstrap && process.env.REGISTRY_CASE?.endsWith('history')) versions['0.1.0-alpha.1'] = {};
      return new Response(JSON.stringify({ versions, 'dist-tags': { next: process.env.REGISTRY_CASE?.endsWith('wrong-tag') ? 'old' : process.env.SDK_RELEASE_VERSION, ...(placeholderCase ? { latest: process.env.SDK_RELEASE_VERSION } : {}) } }), {
        status: failing && process.env.REGISTRY_CASE === 'missing' ? 404 : 200,
      });
    };
  `,
  );
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'npm'),
    String.raw`#!${process.execPath}
    const { appendFileSync } = require('node:fs');
    if (process.env.REGISTRY_CASE === 'publish-failure' && process.argv[2] === 'publish') process.exit(1);
    require('node:assert/strict').equal(process.argv[2], 'publish', 'Only next-tag publication is permitted');
    appendFileSync(process.env.PUBLISH_EVENTS, JSON.stringify({ kind: 'publish', args: process.argv.slice(2) }) + '\n');
  `,
    { mode: 0o755 },
  );

  return {
    directory,
    report,
    index,
    run(args = [], env = {}) {
      writeFileSync(events, '');
      // Every invocation stubs fetch and npm, including rejection tests: no registry writes.
      const result = spawnSync(
        process.execPath,
        ['--import', preload, join(scripts, 'publish.mjs'), ...args],
        {
          encoding: 'utf8',
          env: {
            PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`,
            PUBLISH_EVENTS: events,
            SDK_VALIDATION_DIR: directory,
            SDK_RELEASE_VERSION: candidateVersion,
            GITHUB_SHA: sha,
            GITHUB_REF: ref,
            ...env,
          },
        },
      );
      return {
        ...result,
        events: readFileSync(events, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(line => JSON.parse(line)),
      };
    },
  };
}

test('publisher validates real archives and fails closed on tampering', t => {
  const fixture = releaseFixture(t);
  const { directory, report, index, run } = fixture;
  assert.equal(run().status, 0);
  assert.notEqual(
    run(['--publish']).status,
    0,
    'Publishing requires GitHub OIDC context',
  );
  for (const key of ['NPM_TOKEN', 'NODE_AUTH_TOKEN']) {
    assert.match(
      run(['--publish'], { ...oidc, [key]: 'forbidden-test-credential' })
        .stderr,
      /Static npm authentication/,
    );
  }
  json(join(directory, 'report.json'), { ...report, commit: 'b'.repeat(40) });
  assert.match(run().stderr, /revision mismatch/);
  json(join(directory, 'report.json'), {
    ...report,
    includesUncommittedChanges: true,
  });
  assert.match(run().stderr, /clean release commit/);
  json(join(directory, 'report.json'), report);
  const securityReport = join(directory, 'security/report.json');
  const originalSecurity = readFileSync(securityReport, 'utf8');
  rmSync(securityReport);
  assert.match(run().stderr, /ENOENT/);
  writeFileSync(securityReport, originalSecurity);
  const changedSecurity = JSON.parse(originalSecurity);
  changedSecurity.commit = 'b'.repeat(40);
  json(securityReport, changedSecurity);
  assert.match(run().stderr, /Security source revision mismatch/);
  writeFileSync(securityReport, originalSecurity);
  const oldPolicy = JSON.parse(originalSecurity);
  oldPolicy.policy = 'block-all-findings';
  json(securityReport, oldPolicy);
  assert.match(run().stderr, /Security policy mismatch/);
  writeFileSync(securityReport, originalSecurity);
  const changedScope = JSON.parse(originalSecurity);
  changedScope.scope.paths = [];
  json(securityReport, changedScope);
  assert.match(run().stderr, /Security release scope mismatch/);
  writeFileSync(securityReport, originalSecurity);
  const sarifPath = join(directory, 'security/codeql-1.summary.json');
  const originalSarif = readFileSync(sarifPath, 'utf8');
  writeFileSync(sarifPath, '{}');
  assert.match(run().stderr, /Security evidence changed/);
  writeFileSync(sarifPath, originalSarif);
  const sbom = join(directory, 'sboms/example.spdx.json');
  const originalSbom = readFileSync(sbom, 'utf8');
  writeFileSync(sbom, `${originalSbom}\n`);
  assert.match(run().stderr, /SBOM digest mismatch/);
  // A matching digest must not make an SBOM for a different package acceptable.
  json(sbom, {
    spdxVersion: 'SPDX-2.3',
    packages: [
      {
        name: '@ansible/unrelated',
        versionInfo: version,
        externalRefs: [
          {
            referenceType: 'purl',
            referenceLocator: `pkg:npm/@ansible/unrelated@${version}`,
          },
        ],
      },
    ],
  });
  index[0].sbomSha256 = digest(sbom);
  json(join(directory, 'sboms/index.json'), index);
  assert.match(run().stderr, /SBOM does not describe the packed npm package/);
  writeFileSync(join(directory, 'artifacts/example.tgz'), 'tampered');
  assert.match(run().stderr, /archive changed/);
});

test('checks the entire registry set before publishing exact archives in dependency order', t => {
  const { directory, run } = releaseFixture(t);
  const result = run(['--publish'], oidc);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.events, [
    ...['common', 'example'].map(name => ({
      kind: 'precheck',
      name: `@ansible/${name}`,
      url: `https://registry.npmjs.org/${encodeURIComponent(
        `@ansible/${name}`,
      )}`,
    })),
    ...['common', 'example'].map(name => ({
      kind: 'publish',
      args: [
        'publish',
        join(directory, `artifacts/${name}.tgz`),
        '--registry',
        'https://registry.npmjs.org/',
        '--access',
        'public',
        '--tag',
        'next',
        '--provenance',
        '--ignore-scripts',
      ],
    })),
    ...['example', 'common'].map(name => ({
      kind: 'verify',
      name: `@ansible/${name}`,
    })),
  ]);
});

for (const scenario of ['publish-failure', 'tampered']) {
  test(`fails closed on ${scenario} during publication`, t => {
    const { run } = releaseFixture(t);
    const result = run(['--publish'], { ...oidc, REGISTRY_CASE: scenario });
    assert.notEqual(result.status, 0);
    for (const event of result.events.filter(
      event => event.kind === 'publish',
    )) {
      assert.equal(event.args[event.args.indexOf('--tag') + 1], 'next');
      assert.equal(event.args.includes('latest'), false);
    }
  });
}

test('publisher rechecks accepted findings and expiry after registry preflight', t => {
  const { directory, run } = releaseFixture(t);
  const scripts = join(directory, '../scripts/sdk-package-validation');
  const security = join(directory, 'security');
  const now = Date.parse('2026-11-27T12:00:00Z');
  const exceptions = {
    schemaVersion: 1,
    consumerLockSha256: digest(join(security, 'consumer.yarn.lock')),
    exceptions: [
      {
        advisory: 'GHSA-x7hr-w5r2-h6wg',
        package: 'prismjs',
        versions: ['1.27.0'],
        severity: 'moderate',
        disposition: 'risk-accepted',
        owner: '@ansible/automation-portal-engineers',
        createdOn: '2026-11-27',
        expiresOn: '2026-12-27',
        rationale:
          'A reviewed test-only preview decision for this synthetic dependency graph.',
        evidence: ['https://github.com/wooorm/refractor/pull/82'],
      },
    ],
  };
  const audit = JSON.stringify({
    value: 'prismjs',
    children: {
      ID: 1105770,
      Issue: 'DOM clobbering',
      URL: 'https://github.com/advisories/GHSA-x7hr-w5r2-h6wg',
      Severity: 'moderate',
      'Vulnerable Versions': '<1.30.0',
      'Tree Versions': ['1.27.0'],
      Dependents: ['refractor@npm:3.6.0'],
    },
  });
  json(join(scripts, 'audit-exceptions.json'), exceptions);
  writeFileSync(join(security, 'yarn-audit.ndjson'), audit);
  json(
    join(security, 'dependency-audit.summary.json'),
    verifyAudit(audit, 1, {
      exceptions,
      lockSha256: exceptions.consumerLockSha256,
      now,
    }),
  );
  const evidence = JSON.parse(readFileSync(join(security, 'report.json')));
  evidence.auditExitCode = 1;
  for (const file of evidence.files)
    file.sha256 = digest(join(security, file.name));
  json(join(security, 'report.json'), evidence);
  const env = { ...oidc, TEST_CLOCK_BEFORE: '2026-11-27T12:00:00Z' };
  const accepted = run(['--publish'], env);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.equal(
    accepted.events.filter(event => event.kind === 'publish').length,
    2,
  );
  const expired = run(['--publish'], {
    ...env,
    TEST_CLOCK_AFTER_PREFLIGHT: '2026-12-27T00:00:00Z',
  });
  assert.notEqual(expired.status, 0);
  assert.match(expired.stderr, /expired/);
  assert.deepEqual(
    expired.events.map(event => event.kind),
    ['precheck', 'precheck'],
  );
});

for (const scenario of ['missing', 'existing']) {
  test(`a ${scenario} package stops the release before any npm invocation`, t => {
    const { run } = releaseFixture(t);
    const result = run(['--publish'], { ...oidc, REGISTRY_CASE: scenario });
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      scenario === 'missing' ? /package must already exist/ : /already exists/,
    );
    assert.deepEqual(
      result.events.map(event => event.kind),
      ['precheck', 'precheck'],
    );
  });
}

test('publishes release-branch archives only with evidence from that same branch', t => {
  const ref = 'refs/heads/release-2.1';
  const { run } = releaseFixture(t, ref);
  const success = run(['--publish'], { ...oidc, GITHUB_REF: ref });
  assert.equal(success.status, 0, success.stderr);
  assert.equal(
    success.events.filter(event => event.kind === 'publish').length,
    2,
  );
  const mismatch = run(['--publish'], oidc);
  assert.match(mismatch.stderr, /Security source branch mismatch/);
  assert.deepEqual(mismatch.events, []);
});

test('rejects unapproved branch and tag refs before registry access', t => {
  const { run } = releaseFixture(t);
  for (const ref of [
    'refs/heads/feature/example',
    'refs/heads/release-',
    'refs/heads/release-2.1/hotfix',
    'refs/tags/release-2.1',
  ]) {
    const result = run(['--publish'], { ...oidc, GITHUB_REF: ref });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Release requires/);
    assert.deepEqual(result.events, []);
  }
});

for (const scenario of [
  'bootstrap',
  'bootstrap-placeholder',
  'bootstrap-tampered',
  'bootstrap-wrong-tag',
  'bootstrap-placeholder-no-marker',
  'bootstrap-placeholder-false-marker',
  'bootstrap-placeholder-name',
  'bootstrap-placeholder-version',
  'bootstrap-placeholder-integrity',
  'bootstrap-placeholder-no-integrity',
  'bootstrap-placeholder-null',
  'bootstrap-placeholder-history',
  'bootstrap-placeholder-tampered',
  'bootstrap-placeholder-wrong-tag',
]) {
  test(`explicit Scaffolder bootstrap selection: ${scenario}`, t => {
    const { run } = releaseFixture(t, 'refs/heads/main', [
      'portal-scaffolder-module',
      'common',
    ]);
    const result = run(['--publish'], {
      ...oidc,
      SDK_USE_BOOTSTRAPPED_SCAFFOLDER: 'true',
      REGISTRY_CASE: scenario,
    });
    const accepted = ['bootstrap', 'bootstrap-placeholder'].includes(scenario);
    assert.equal(result.status === 0, accepted, result.stderr);
    if (!accepted) {
      const failure = [
        ['tampered', /Registry integrity mismatch/],
        ['wrong-tag', /Bootstrap next tag mismatch/],
        ['history', /sole published version/],
        ['no-marker', /Invalid staged placeholder marker/],
        ['false-marker', /Invalid staged placeholder marker/],
        ['name', /Staged placeholder name mismatch/],
        ['version', /Staged placeholder version mismatch/],
        ['null', /Missing staged placeholder metadata/],
        ['integrity', /Unreviewed staged placeholder archive/],
      ].find(([suffix]) => scenario.endsWith(suffix))?.[1];
      assert(failure, 'Missing expected rejection reason');
      assert.match(result.stderr, failure);
    }
    const uploads = result.events.filter(event => event.kind === 'publish');
    assert.equal(uploads.length, accepted ? 1 : 0);
    if (uploads.length) {
      assert.match(uploads[0].args[1], /common\.tgz$/);
      assert.equal(
        uploads[0].args[uploads[0].args.indexOf('--tag') + 1],
        'next',
      );
      assert.equal(uploads[0].args.includes('latest'), false);
    }
  });
}

test('Scaffolder bootstrap requires explicit selection and never waives other collisions', t => {
  const { run } = releaseFixture(t, 'refs/heads/main', [
    'portal-scaffolder-module',
    'common',
  ]);
  for (const scenario of ['bootstrap', 'bootstrap-placeholder']) {
    const result = run(['--publish'], { ...oidc, REGISTRY_CASE: scenario });
    assert.match(result.stderr, /already exists/);
    assert.equal(
      result.events.some(event => event.kind === 'publish'),
      false,
    );
  }
  const ordinary = releaseFixture(t);
  const result = ordinary.run(['--publish'], {
    ...oidc,
    REGISTRY_CASE: 'existing',
    SDK_USE_BOOTSTRAPPED_SCAFFOLDER: 'true',
  });
  assert.match(result.stderr, /already exists/);
  assert.equal(
    result.events.some(event => event.kind === 'publish'),
    false,
  );
});

for (const scenario of ['pending', 'pending-forever']) {
  test(`registry processing visibility is bounded: ${scenario}`, t => {
    const { run } = releaseFixture(t);
    const result = run(['--publish'], { ...oidc, REGISTRY_CASE: scenario });
    assert.equal(result.status === 0, scenario === 'pending', result.stderr);
    assert.equal(
      result.events.filter(event => event.kind === 'publish').length,
      2,
    );
    if (scenario === 'pending-forever') {
      assert.match(result.stderr, /did not become available/);
      assert.equal(
        result.events.filter(event => event.kind === 'verify').length,
        30,
      );
    }
  });
}

test('bootstrap preflight and slow uploads do not consume the final verification budget', t => {
  const { run } = releaseFixture(t, 'refs/heads/main', [
    'portal-scaffolder-module',
    'common',
  ]);
  const result = run(['--publish'], {
    ...oidc,
    SDK_USE_BOOTSTRAPPED_SCAFFOLDER: 'true',
    REGISTRY_CASE: 'bootstrap',
    TEST_UPLOAD_DURATION_MS: String(11 * 60 * 1000),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.events.filter(e => e.kind === 'verify').length, 3);
});

test('bootstrap cannot skip a module with previous registry versions', t => {
  const { run } = releaseFixture(t, 'refs/heads/main', [
    'portal-scaffolder-module',
    'common',
  ]);
  const result = run(['--publish'], {
    ...oidc,
    SDK_USE_BOOTSTRAPPED_SCAFFOLDER: 'true',
    REGISTRY_CASE: 'bootstrap-history',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /sole published version/);
  assert.equal(
    result.events.some(e => e.kind === 'publish'),
    false,
  );
});

test('bootstrap selection rejects a later coordinated release before registry access', t => {
  const { run } = releaseFixture(
    t,
    'refs/heads/main',
    ['portal-scaffolder-module', 'common'],
    '0.1.0-alpha.3',
  );
  const result = run(['--publish'], {
    ...oidc,
    SDK_USE_BOOTSTRAPPED_SCAFFOLDER: 'true',
    REGISTRY_CASE: 'bootstrap',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /bootstrap is limited to alpha.2/);
  assert.deepEqual(result.events, []);
});

for (const scenario of [
  'timeout-once',
  'body-timeout-once',
  'timeout-forever',
]) {
  test(`transient fetch timeout retry: ${scenario}`, t => {
    const { run } = releaseFixture(t);
    const result = run(['--publish'], { ...oidc, REGISTRY_CASE: scenario });
    assert.equal(
      result.status === 0,
      scenario !== 'timeout-forever',
      result.stderr,
    );
    if (scenario === 'timeout-forever') {
      assert.equal(result.events.filter(e => e.kind === 'verify').length, 30);
    }
  });
}

test('transient request timeouts cannot extend the final shared deadline', t => {
  const { run } = releaseFixture(t);
  const result = run(['--publish'], {
    ...oidc,
    REGISTRY_CASE: 'timeout-forever',
    TEST_TIMEOUT_DURATION_MS: '31000',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /verification deadline exceeded/);
  assert.equal(result.events.filter(e => e.kind === 'verify').length, 20);
});

test('non-transient fetch errors remain blocking without retries', t => {
  const { run } = releaseFixture(t);
  const result = run(['--publish'], {
    ...oidc,
    REGISTRY_CASE: 'fatal-network',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /non-transient network failure/);
  assert.equal(result.events.filter(e => e.kind === 'verify').length, 1);
});
