import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { build } from 'esbuild';
import semver from 'semver';

const require = createRequire(import.meta.url);
const consumer = realpathSync(process.cwd());
function assertInsideConsumer(path) {
  const location = relative(consumer, realpathSync(path));
  assert(
    !location.startsWith('..') && !isAbsolute(location),
    `Consumer escaped its install: ${path}`,
  );
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const packedPackages = [];
for (const name of Object.keys(manifest.dependencies).filter(n =>
  n.startsWith('@ansible/'),
)) {
  assertInsideConsumer(require.resolve(name));
  const packed = require(`${name}/package.json`);
  packedPackages.push({
    manifest: packed,
    directory: dirname(realpathSync(require.resolve(`${name}/package.json`))),
  });
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    for (const [dependency, range] of Object.entries(packed[field] ?? {})) {
      if (!dependency.startsWith('@ansible/')) continue;
      const installed = require(`${dependency}/package.json`);
      assert(
        semver.satisfies(installed.version, range),
        `Internal version mismatch: ${name} requires ${dependency}@${range}, installed ${installed.version}`,
      );
    }
  }
}

// The consumer installs all candidate tarballs. Check direct imports too,
// so a sibling installed at the consumer root cannot hide a missing declaration.
const declaredRuntimeImports = {
  name: 'declared-runtime-imports',
  setup(buildContext) {
    buildContext.onResolve({ filter: /^@ansible\// }, args => {
      if (!args.importer) return;
      const owner = packedPackages.find(packed => {
        const location = relative(packed.directory, args.importer);
        return !location.startsWith('..') && !isAbsolute(location);
      });
      if (!owner) return;
      const dependency = args.path.split('/').slice(0, 2).join('/');
      if (
        dependency === owner.manifest.name ||
        ['dependencies', 'peerDependencies', 'optionalDependencies'].some(
          field => Object.hasOwn(owner.manifest[field] ?? {}, dependency),
        )
      ) {
        return;
      }
      return {
        errors: [
          {
            text: `${owner.manifest.name} imports undeclared runtime package ${dependency}`,
          },
        ],
      };
    });
  },
};

const result = await build({
  entryPoints: [
    'frontend.tsx',
    'host-frontend.ts',
    'auth-split.ts',
    'auth-settings.tsx',
  ],
  bundle: true,
  platform: 'browser',
  loader: { '.svg': 'file', '.png': 'file' },
  format: 'esm',
  outdir: 'build',
  metafile: true,
  logLevel: 'warning',
  plugins: process.argv.includes('--host-integration')
    ? [declaredRuntimeImports]
    : [],
});
for (const input of Object.keys(result.metafile.inputs)) {
  // esbuild represents browser:false mappings as virtual empty modules.
  if (!input.startsWith('(disabled):')) assertInsideConsumer(resolve(input));
}
writeFileSync(
  'bundle-metafile.json',
  `${JSON.stringify(result.metafile, null, 2)}\n`,
);

// Exercise public APIs from installed archives without starting a host or native DB.
const {
  createPortalPlugin,
  PortalHealth,
  PortalCatalogEntityProviders,
  portalCatalogEntityProvidersServiceRef,
} = require('@ansible/portal-plugin-node');
const health = new PortalHealth();
const sdk = createPortalPlugin({ pluginId: 'external-consumer', health });
sdk.pushHealthStatus({
  state: 'READY',
  message: 'Packed consumer initialized',
});
assert.equal(health.snapshot()['external-consumer'].state, 'READY');

// Exercise the new public API from archives, not a workspace source alias.
// These serial test providers are not production lock implementations.
const providers = new PortalCatalogEntityProviders();
assert.equal(portalCatalogEntityProvidersServiceRef.scope, 'root');
function addTestProvider(id) {
  const entities = new Map();
  const states = new Map();
  providers.register({
    id,
    provider: {
      isReady: () => true,
      async withEntityMutation({ entityRef }, operation) {
        let held = true;
        const assertLockHeld = () => {
          assert(held, 'Provider lock has ended');
        };
        try {
          return await operation({
            assertLockHeld,
            get registrationState() {
              return states.get(entityRef) ?? 'none';
            },
            async upsert(entity) {
              assertLockHeld();
              entities.set(entityRef, entity);
              states.set(entityRef, 'registered');
            },
            async remove() {
              assertLockHeld();
              entities.delete(entityRef);
              states.delete(entityRef);
            },
            async clearRegistration() {
              assertLockHeld();
              states.delete(entityRef);
            },
          });
        } finally {
          held = false;
        }
      },
    },
  });
  return entities;
}
const first = addTestProvider('external.components');
const second = addTestProvider('another.resources');
for (const [id, kind] of [
  ['external.components', 'Component'],
  ['another.resources', 'Resource'],
]) {
  const entityRef = `${kind.toLowerCase()}:consumer/example`;
  await providers.get(id).withEntityMutation({ entityRef }, async mutation => {
    assert.equal(mutation.registrationState, 'none');
    await mutation.upsert({
      apiVersion: 'backstage.io/v1alpha1',
      kind,
      metadata: { namespace: 'consumer', name: 'example' },
    });
    assert.equal(mutation.registrationState, 'registered');
  });
}
assert.deepEqual([...first.keys()], ['component:consumer/example']);
assert.deepEqual([...second.keys()], ['resource:consumer/example']);
assert.ok(require('@ansible/portal-health-backend').default);
assert.ok(require('@ansible/portal-operations-backend').default);
console.log(
  'Packed frontend bundles, backend health and catalog providers passed without workspace links.',
);
