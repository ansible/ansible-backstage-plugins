import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  closeSync,
  openSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateArchive } from './validate-archive.mjs';
import { validateReleaseManifests } from './release.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = realpathSync(resolve(here, '../..'));
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const rootManifest = readJson(join(repo, 'package.json'));
const paths = readJson(join(here, 'packages.json'));
const packages = paths.map(path => ({
  path,
  manifest: readJson(join(repo, path, 'package.json')),
}));
const candidates = new Set(packages.map(p => p.manifest.name));
const releaseVersion = process.env.SDK_RELEASE_VERSION;
if (releaseVersion || packages.some(p => p.manifest.private !== true)) {
  validateReleaseManifests(
    packages.map(p => p.manifest),
    releaseVersion ?? packages[0].manifest.version,
  );
}
const output = process.env.SDK_VALIDATION_DIR
  ? resolve(process.env.SDK_VALIDATION_DIR)
  : mkdtempSync(join(tmpdir(), 'portal-sdk-validation-'));
mkdirSync(output, { recursive: true });
const outside = relative(repo, realpathSync(output));
assert(
  outside === '..' || outside.startsWith('../') || isAbsolute(outside),
  'Output must be outside the repository',
);
assert(
  !existsSync(join(output, 'consumer')),
  'Use a fresh output directory for each run',
);
for (const directory of ['artifacts', 'logs'])
  mkdirSync(join(output, directory));
const consumer = join(output, 'consumer');
const hostIntegration = process.argv.includes('--host-integration');
const scaffolderConsumer = join(output, 'scaffolder-consumer');
console.log(`SDK validation output: ${output}`);

async function run(command, args, cwd, label) {
  const log = join(output, 'logs', `${label}.log`);
  console.log(label);
  // No shell interpolation. Child output stays in logs, including verbose installs.
  const fd = openSync(log, 'w');
  try {
    await new Promise((resolveRun, reject) => {
      const child = spawn(command, args, {
        cwd,
        env: { ...process.env, NODE_PATH: '' },
        stdio: ['ignore', fd, fd],
      });
      child.on('error', reject);
      child.on('close', code => {
        if (code === 0) resolveRun();
        else reject(new Error(`${label} failed (${code}); see ${log}`));
      });
    });
  } finally {
    closeSync(fd);
  }
  return readFileSync(log, 'utf8');
}

async function exportCandidate(name, options) {
  const { path, manifest } = packages.find(pkg => pkg.manifest.name === name);
  const packageName = name.split('/')[1];
  await run(
    'yarn',
    ['workspace', name, 'export-dynamic', '--clean', ...options],
    repo,
    `export-${packageName}`,
  );

  const target = join(consumer, 'dynamic', packageName);
  cpSync(join(repo, path, 'dist-dynamic'), target, { recursive: true });
  const exported = readJson(join(target, 'package.json'));
  assert.equal(exported.name, `${name}-dynamic`);
  assert.equal(exported.version, manifest.version);
  const archive = join(output, `${packageName}-dynamic.tgz`);
  await run(
    'tar',
    ['-czf', archive, '-C', target, '.'],
    consumer,
    `archive-${packageName}`,
  );
  return {
    target,
    identity: {
      name: exported.name,
      version: exported.version,
      sha256: createHash('sha256').update(readFileSync(archive)).digest('hex'),
    },
  };
}

async function verifyHost() {
  const backend = await exportCandidate('@ansible/portal-operations-backend', [
    '--no-build',
  ]);
  const frontend = await exportCandidate('@ansible/portal-core', []);
  const scaffolder = await exportCandidate(
    '@ansible/portal-scaffolder-module',
    [],
  );
  for (const [candidate, entryPoint] of [
    [frontend, './alpha'],
    [scaffolder, '.'],
  ]) {
    const assets = join(candidate.target, 'dist');
    const federation = readJson(join(assets, 'mf-manifest.json'));
    const exposed = federation.exposes.find(entry => entry.path === entryPoint);
    assert(
      exposed?.assets.js.sync.length,
      `Missing frontend export: ${entryPoint}`,
    );
    const remote = federation.metaData.remoteEntry;
    for (const asset of [
      join(remote.path, remote.name),
      ...exposed.assets.js.sync,
    ]) {
      assert(
        readFileSync(join(assets, asset)).length > 0,
        `Empty frontend asset: ${asset}`,
      );
    }
  }

  await run(
    'yarn',
    ['jest', '--config', 'host/jest.config.cjs', '--runInBand'],
    consumer,
    'external-host',
  );

  return {
    backstage: readJson(join(repo, 'backstage.json')).version,
    exporter: (
      await run(
        'yarn',
        ['rhdh-cli', '--version'],
        repo,
        'dynamic-exporter-version',
      )
    ).trim(),
    dynamicBackend: backend.identity,
    dynamicFrontend: frontend.identity,
    dynamicScaffolder: scaffolder.identity,
    frontend: 'packed native field and catalog action composition in jsdom',
    backend:
      'exported alpha loader and required provider registry in a test backend',
  };
}

async function verifyScaffolderConsumer() {
  const contributor = '@ansible/plugin-aap-module-automation';
  const archive = join(output, 'scaffolder-contributor.tgz');
  await run(
    'yarn',
    ['workspace', contributor, 'build'],
    repo,
    'build-scaffolder-contributor',
  );
  await run(
    'yarn',
    ['workspace', contributor, 'pack', '--out', archive],
    repo,
    'pack-scaffolder-contributor',
  );

  // The runtime fixture and contributor are separate from the SDK release set.
  cpSync(join(here, 'scaffolder-consumer'), scaffolderConsumer, {
    recursive: true,
  });
  const manifestPath = join(scaffolderConsumer, 'package.json');
  const fixture = readJson(manifestPath);
  fixture.packageManager = rootManifest.packageManager;
  fixture.dependencies[contributor] = 'file:../scaffolder-contributor.tgz';
  // Force every transitive SDK dependency to the exact candidate archive.
  for (const { manifest } of packages) {
    const archive = `file:../artifacts/${manifest.name.split('/')[1]}.tgz`;
    fixture.dependencies[manifest.name] = archive;
    fixture.resolutions[manifest.name] = archive;
  }
  writeFileSync(manifestPath, `${JSON.stringify(fixture, null, 2)}\n`);
  writeFileSync(
    join(scaffolderConsumer, '.yarnrc.yml'),
    'nodeLinker: node-modules\nenableScripts: false\n',
  );
  await run(
    'yarn',
    ['install', '--no-immutable'],
    scaffolderConsumer,
    'scaffolder-consumer-install',
  );
  await run(
    'yarn',
    ['node', 'verify.mjs'],
    scaffolderConsumer,
    'scaffolder-consumer-runtime',
  );
}

async function main() {
  await run('yarn', ['tsc'], repo, 'declarations');
  const manifests = [];
  for (const { path, manifest } of packages) {
    const name = manifest.name.split('/')[1];
    const source = join(repo, path, 'package.json');
    const before = readFileSync(source, 'utf8');
    const archive = join(output, 'artifacts', `${name}.tgz`);
    await run(
      'yarn',
      ['workspace', manifest.name, 'build'],
      repo,
      `build-${name}`,
    );
    await run(
      'yarn',
      ['workspace', manifest.name, 'pack', '--out', archive],
      repo,
      `pack-${name}`,
    );
    assert.equal(
      readFileSync(source, 'utf8'),
      before,
      `Prepack did not restore ${source}`,
    );
    const packed = JSON.parse(
      await run(
        'tar',
        ['-xOf', archive, 'package/package.json'],
        repo,
        `manifest-${name}`,
      ),
    );
    const files = (await run('tar', ['-tzf', archive], repo, `files-${name}`))
      .trim()
      .split('\n');
    const license = await run(
      'tar',
      ['-xOf', archive, 'package/LICENSE'],
      repo,
      `license-${name}`,
    );
    try {
      validateArchive({
        manifest: packed,
        files,
        license,
        expected: {
          ...manifest,
          license: readFileSync(join(repo, 'LICENSE'), 'utf8'),
        },
        candidates,
      });
    } catch (error) {
      throw new Error(`${manifest.name}: ${error.message}`, { cause: error });
    }
    manifests.push(packed);
  }

  cpSync(join(here, 'consumer'), consumer, { recursive: true });
  const fixture = readJson(join(consumer, 'package.json'));
  fixture.packageManager = rootManifest.packageManager;
  if (hostIntegration) {
    fixture.devDependencies = readJson(
      join(consumer, 'host', 'dependencies.json'),
    );
  }
  fixture.resolutions = {
    '@backstage/core-app-api':
      rootManifest.resolutions['@backstage/core-app-api'],
  };
  for (const manifest of manifests) {
    const archive = `file:../artifacts/${manifest.name.split('/')[1]}.tgz`;
    fixture.dependencies[manifest.name] = archive;
    fixture.resolutions[manifest.name] = archive;
    for (const name of Object.keys(manifest.peerDependencies ?? {})) {
      assert(
        candidates.has(name) || fixture.dependencies[name],
        `Missing explicit consumer peer: ${name}`,
      );
    }
  }
  writeFileSync(
    join(consumer, 'package.json'),
    `${JSON.stringify(fixture, null, 2)}\n`,
  );
  writeFileSync(
    join(consumer, '.yarnrc.yml'),
    'nodeLinker: node-modules\nenableScripts: false\n',
  );
  await run(
    'yarn',
    ['install', '--no-immutable'],
    consumer,
    'consumer-install',
  );
  await run('yarn', ['tsc'], consumer, 'consumer-types');
  await run(
    'yarn',
    ['node', 'verify.mjs', ...(hostIntegration ? ['--host-integration'] : [])],
    consumer,
    'consumer-runtime',
  );
  const host = hostIntegration ? await verifyHost() : undefined;
  await verifyScaffolderConsumer();
  const commit = (
    await run('git', ['rev-parse', 'HEAD'], repo, 'revision')
  ).trim();
  writeFileSync(
    join(output, 'report.json'),
    `${JSON.stringify(
      {
        commit,
        includesUncommittedChanges: Boolean(
          (
            await run(
              'git',
              ['status', '--porcelain', '--untracked-files=no'],
              repo,
              'working-tree',
            )
          ).trim(),
        ),
        node: process.version,
        packages: manifests.map(p => ({
          name: p.name,
          version: p.version,
          sha256: createHash('sha256')
            .update(
              readFileSync(
                join(output, 'artifacts', `${p.name.split('/')[1]}.tgz`),
              ),
            )
            .digest('hex'),
        })),
        host,
        checks: [
          'archive contents and metadata',
          'isolated install',
          'consumer TypeScript',
          'frontend bundles',
          'packed Sync Now action in the stock Scaffolder header',
          'backend health smoke',
        ],
        limitations: [
          'No live RHDH discovery or OAuth test',
          'No dependency vulnerability or secret-content scan',
          'Consumer install scripts disabled',
          'Consumer skipLibCheck enabled',
          'External dependency lockfile generated per run',
        ],
      },
      null,
      2,
    )}\n`,
  );
  console.log(
    `All ${packages.length} SDK candidates passed. Report: ${join(
      output,
      'report.json',
    )}`,
  );
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
