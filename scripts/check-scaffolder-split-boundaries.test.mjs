import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rhaap = '@ansible/backstage-rhaap-common';

function manifest(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

function directDeps(pkg) {
  return {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.peerDependencies,
  };
}

const decoupled = [
  'workspaces/content-development/plugins/content-development-common/package.json',
  'workspaces/content-development/plugins/scaffolder-backend-module-content-development/package.json',
  'workspaces/content-development/plugins/portal-scaffolder-common/package.json',
];

test('decoupled content-development packages do not depend on backstage-rhaap-common', () => {
  for (const path of decoupled) {
    const pkg = manifest(path);
    assert.equal(
      directDeps(pkg)[rhaap],
      undefined,
      `${pkg.name} must not depend on ${rhaap}`,
    );
  }
});

test('portal-scaffolder still depends on backstage-rhaap-common', () => {
  const pkg = manifest(
    'workspaces/content-development/plugins/portal-scaffolder/package.json',
  );
  assert.ok(directDeps(pkg)[rhaap], `${pkg.name} should keep ${rhaap}`);
});

test('content scaffolder dynamic export embeds Portal SDK once and not AAP common', () => {
  const script = manifest(
    'workspaces/content-development/plugins/scaffolder-backend-module-content-development/package.json',
  ).scripts['export-dynamic'];
  assert.match(script, /--embed-package @ansible\/portal-plugin-node\b/);
  assert.equal(script.split('--embed-package @ansible/portal-plugin-node').length - 1, 1);
  assert.doesNotMatch(script, /backstage-rhaap-common/);
});

test('content catalog dynamic export embeds Portal SDK once', () => {
  const script = manifest(
    'workspaces/content-management/plugins/catalog-backend-module-content/package.json',
  ).scripts['export-dynamic'];
  assert.equal(script.split('--embed-package @ansible/portal-plugin-node').length - 1, 1);
});

test('portal backend composes the split catalog and scaffolder modules', () => {
  const source = readFileSync(
    join(root, 'workspaces/portal-core/packages/backend/src/index.ts'),
    'utf8',
  );
  for (const name of [
    '@ansible/backstage-plugin-catalog-backend-module-aap',
    '@ansible/plugin-scaffolder-backend-module-aap',
    '@ansible/backstage-plugin-catalog-backend-module-content',
    '@ansible/plugin-scaffolder-backend-module-content-development',
  ]) {
    assert.match(source, new RegExp(name.replaceAll('/', '\\/')));
  }
  assert.doesNotMatch(source, /scaffolder-backend-module-backstage-rhaap/);
});
