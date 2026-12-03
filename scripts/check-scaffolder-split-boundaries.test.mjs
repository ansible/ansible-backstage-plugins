import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rhaap = '@ansible/backstage-rhaap-common';
const portalSdk = '@ansible/portal-plugin-node';

function manifest(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

function directDeps(pkg) {
  return {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.peerDependencies,
    ...pkg.optionalDependencies,
  };
}

function embedPackageArgs(script) {
  const tokens = script.trim().split(/\s+/);
  const args = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === '--embed-package') {
      args.push(tokens[i + 1]);
    } else if (tokens[i].startsWith('--embed-package=')) {
      args.push(tokens[i].slice('--embed-package='.length));
    }
  }
  return args;
}

function assertPortalSdkEmbeddedOnce(script) {
  assert.deepEqual(
    embedPackageArgs(script).filter(value => value === portalSdk),
    [portalSdk],
  );
}

function executableSource(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function backendAddImports(source) {
  const code = executableSource(source);
  const names = [];
  const add = /backend\.add\(/g;
  for (let match = add.exec(code); match; match = add.exec(code)) {
    let depth = 1;
    let end = match.index + match[0].length;
    for (; end < code.length && depth > 0; end++) {
      if (code[end] === '(') depth++;
      else if (code[end] === ')') depth--;
    }
    const body = code.slice(match.index + match[0].length, end - 1);
    const imported = body.match(/import\(\s*['"]([^'"]+)['"]\s*\)/);
    if (imported) names.push(imported[1]);
  }
  return names;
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

test('portal-scaffolder does not depend on the removed backstage-rhaap-common package', () => {
  const pkg = manifest(
    'workspaces/content-development/plugins/portal-scaffolder/package.json',
  );
  assert.equal(
    directDeps(pkg)[rhaap],
    undefined,
    `${pkg.name} must not depend on ${rhaap}`,
  );
});

test('portal-scaffolder has no runtime dependencies on AAP workspace packages', () => {
  const aapPlugins = 'workspaces/aap/plugins';
  const aapPackages = readdirSync(join(root, aapPlugins))
    .map(directory => join(aapPlugins, directory, 'package.json'))
    .filter(path => existsSync(join(root, path)))
    .map(path => manifest(path).name);
  const pkg = manifest(
    'workspaces/content-development/plugins/portal-scaffolder/package.json',
  );
  const runtimeDeps = {
    ...pkg.dependencies,
    ...pkg.peerDependencies,
    ...pkg.optionalDependencies,
  };

  assert.deepEqual(
    aapPackages.filter(name => Object.hasOwn(runtimeDeps, name)),
    [],
  );
});

test('content scaffolder dynamic export embeds Portal SDK once and not AAP common', () => {
  const script = manifest(
    'workspaces/content-development/plugins/scaffolder-backend-module-content-development/package.json',
  ).scripts['export-dynamic'];
  assertPortalSdkEmbeddedOnce(script);
  assert.equal(
    embedPackageArgs(script).includes(rhaap),
    false,
    'content scaffolder export must not embed AAP common',
  );
});

test('content catalog dynamic export embeds Portal SDK once', () => {
  const script = manifest(
    'workspaces/content-management/plugins/catalog-backend-module-content/package.json',
  ).scripts['export-dynamic'];
  assertPortalSdkEmbeddedOnce(script);
});

test('portal backend composes the split catalog and scaffolder modules', () => {
  const names = backendAddImports(
    readFileSync(
      join(root, 'workspaces/portal-core/packages/backend/src/index.ts'),
      'utf8',
    ),
  );
  for (const name of [
    '@ansible/backstage-plugin-catalog-backend-module-aap',
    '@ansible/plugin-scaffolder-backend-module-aap',
    '@ansible/backstage-plugin-catalog-backend-module-content',
    '@ansible/plugin-scaffolder-backend-module-content-development',
  ]) {
    assert.ok(names.includes(name), `missing backend.add import ${name}`);
  }
  assert.equal(
    names.includes('@ansible/plugin-scaffolder-backend-module-backstage-rhaap'),
    false,
  );
});
