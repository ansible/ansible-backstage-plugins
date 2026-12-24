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

const read = path =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const quality = load(read('.github/workflows/code-quality.yml'));
const layout = quality.jobs.sonarcloud.steps.find(s => s.id === 'sonar-layout');
const sources = [
  'workspaces/aap/plugins',
  'workspaces/compliance/plugins',
  'workspaces/content-development/plugins',
  'workspaces/content-management/plugins',
  'workspaces/portal-core/plugins',
];
const paths = value => value.split(',').sort();

function execute(t, directories) {
  const root = mkdtempSync(join(tmpdir(), 'sonar-source-layout-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of directories) {
    mkdirSync(join(root, directory), { recursive: true });
  }
  const output = join(root, 'output');
  writeFileSync(output, '');
  const result = spawnSync('bash', ['-c', layout.run], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_OUTPUT: output },
  });
  assert.ifError(result.error);
  return { ...result, output: readFileSync(output, 'utf8') };
}

test('all Sonar source and test lists cover the same remaining plugin workspaces', () => {
  for (const file of [
    '.github/workflows/code-quality.yml',
    '.github/workflows/push.yml',
    'sonar-project.properties',
  ]) {
    const text = read(file);
    for (const key of ['sources', 'tests']) {
      const matches = [
        ...text.matchAll(
          new RegExp(`sonar\\.${key}=(workspaces/[^\\s]+)`, 'g'),
        ),
      ];
      assert(matches.length > 0, `${file}: sonar.${key}`);
      for (const match of matches) {
        assert.deepEqual(paths(match[1]), sources, `${file}: sonar.${key}`);
      }
    }
  }
});

test('trusted native layout selects every remaining workspace without APME', t => {
  const result = execute(t, sources);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(
    paths(result.output.trim().replace(/^sources=/, '')),
    sources,
  );
});

test('trusted legacy layout keeps the root plugins fallback', t => {
  const result = execute(t, ['plugins']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.output, 'sources=plugins\n');
});

for (const missing of sources) {
  test(`rejects partial native layout missing ${missing} despite legacy fallback`, t => {
    const result = execute(t, [
      ...sources.filter(path => path !== missing),
      'plugins',
    ]);
    assert.notEqual(result.status, 0);
    assert.equal(result.output, '');
    assert.match(
      result.stdout + result.stderr,
      /Partial workspace plugin layout/,
    );
  });
}

test('rejects an empty layout', t => {
  const result = execute(t, []);
  assert.notEqual(result.status, 0);
  assert.equal(result.output, '');
  assert.match(
    result.stdout + result.stderr,
    /No supported plugin source layout/,
  );
});

test('PR scanning consumes the trusted layout output instead of fixed workspace paths', () => {
  const scanner = quality.jobs.sonarcloud.steps.find(
    step => step.name === 'SonarCloud Scan (Pull Request)',
  );
  assert(scanner);
  for (const key of ['sources', 'tests']) {
    assert(
      scanner.with.args.includes(
        `-Dsonar.${key}=` + '${{ steps.sonar-layout.outputs.sources }}',
      ),
    );
  }
});
