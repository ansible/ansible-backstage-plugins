import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateArchive } from './validate-archive.mjs';
import { verifyArchiveDigest, verifySbom } from './sbom.mjs';
import { verifySecurityEvidence } from './security.mjs';
import {
  publicationOrder,
  registry,
  repository,
  validateReleaseManifests,
  validateReleaseRef,
} from './release.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const directory = resolve(process.env.SDK_VALIDATION_DIR);
const version = process.env.SDK_RELEASE_VERSION;
const ref = validateReleaseRef(process.env.GITHUB_REF);
const execute = process.argv.includes('--publish');
const useBootstrappedScaffolder = process.env.SDK_USE_BOOTSTRAPPED_SCAFFOLDER;
assert(
  [undefined, 'false', 'true'].includes(useBootstrappedScaffolder),
  'Invalid bootstrapped Scaffolder selection',
);
if (useBootstrappedScaffolder === 'true') {
  assert.equal(
    version,
    '0.1.0-alpha.2',
    'Scaffolder bootstrap is limited to alpha.2',
  );
}
assert(
  process.argv.slice(2).every(arg => arg === '--publish'),
  'Unknown argument',
);
const paths = readJson(
  join(repo, 'scripts/sdk-package-validation/packages.json'),
);
const sources = paths.map(path => readJson(join(repo, path, 'package.json')));
validateReleaseManifests(sources, version);
const report = readJson(join(directory, 'report.json'));
assert.equal(
  report.commit,
  process.env.GITHUB_SHA,
  'Artifact source revision mismatch',
);
assert.equal(
  report.includesUncommittedChanges,
  false,
  'Artifacts must come from a clean release commit',
);
assert.equal(report.packages.length, sources.length, 'Incomplete artifact set');
assert.deepEqual(
  new Set(report.packages.map(p => p.name)),
  new Set(sources.map(p => p.name)),
  'Artifact allowlist mismatch',
);
const index = readJson(join(directory, 'sboms/index.json'));
assert.equal(index.length, sources.length, 'Incomplete SBOM set');
const manifests = [];
for (const source of sources) {
  const candidate = report.packages.find(p => p.name === source.name);
  assert.equal(candidate.version, version);
  const archive = verifyArchiveDigest(directory, candidate);
  const manifest = JSON.parse(
    execFileSync('tar', ['-xOf', archive, 'package/package.json'], {
      encoding: 'utf8',
    }),
  );
  for (const field of ['main', 'types']) {
    assert(
      !manifest.publishConfig?.[field] ||
        manifest.publishConfig[field] === manifest[field],
      `Packed publishConfig.${field} differs from validated entry point`,
    );
  }
  validateArchive({
    manifest,
    expected: {
      ...source,
      license: readFileSync(join(repo, 'LICENSE'), 'utf8'),
    },
    files: execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })
      .trim()
      .split('\n'),
    license: execFileSync('tar', ['-xOf', archive, 'package/LICENSE'], {
      encoding: 'utf8',
    }),
    candidates: new Set(sources.map(p => p.name)),
  });
  const sbomName = `${source.name.split('/')[1]}.spdx.json`;
  const sbom = readFileSync(join(directory, 'sboms', sbomName));
  const entry = index.find(p => p.name === source.name);
  assert(
    entry && entry.version === version && entry.sbom === sbomName,
    'SBOM index mismatch',
  );
  assert.equal(entry.archiveSha256, candidate.sha256);
  assert.equal(
    entry.sbomSha256,
    createHash('sha256').update(sbom).digest('hex'),
    'SBOM digest mismatch',
  );
  verifySbom(JSON.parse(sbom), candidate);
  manifests.push(manifest);
}
validateReleaseManifests(manifests, version);
verifySecurityEvidence(directory, report, ref);
const ordered = publicationOrder(manifests);
console.log(`Verified ${ordered.length} archives for ${version} under next`);

function verifyScaffolderBootstrapHistory(metadata, name) {
  const versions = Object.keys(metadata.versions).sort();
  const hasPlaceholder = versions.includes('0.0.0-stage');
  assert.deepEqual(
    versions,
    hasPlaceholder ? ['0.0.0-stage', '0.1.0-alpha.2'] : ['0.1.0-alpha.2'],
    'Scaffolder bootstrap requires alpha.2 to be the sole published version (excluding the verified staged placeholder)',
  );
  if (hasPlaceholder) {
    const placeholder = metadata.versions['0.0.0-stage'];
    assert(placeholder, 'Missing staged placeholder metadata');
    assert.equal(placeholder.name, name, 'Staged placeholder name mismatch');
    assert.equal(
      placeholder.version,
      '0.0.0-stage',
      'Staged placeholder version mismatch',
    );
    assert.equal(placeholder.stub, true, 'Invalid staged placeholder marker');
    // Pin the inspected, non-executable placeholder archive from this bootstrap.
    // A version name or a stub marker alone must not waive an extra publication.
    assert.equal(
      placeholder.dist?.integrity,
      'sha512-VD72rROf2jf2Hn7DTgEtsCjzhsowGJTrZJeo9NoaomhiJhoclkO2o30Lr3Lmn9vJnfxwpKqO4XHPYOq5o+f4mw==',
      'Unreviewed staged placeholder archive',
    );
  }
}

const verificationBudgetMs = 10 * 60 * 1000;
// npm may acknowledge an upload before its public metadata becomes available.
async function verifyPublished(candidate, verificationDeadline) {
  const expected = `sha512-${createHash('sha512')
    .update(readFileSync(verifyArchiveDigest(directory, candidate)))
    .digest('base64')}`;
  for (let attempt = 0; attempt < 30; attempt++) {
    assert(
      Date.now() < verificationDeadline,
      'Registry verification deadline exceeded',
    );
    let response;
    let metadata;
    try {
      response = await fetch(
        `${registry}${encodeURIComponent(candidate.name)}/${version}`,
        {
          cache: 'no-store',
          signal: AbortSignal.timeout(
            Math.max(1, Math.min(30000, verificationDeadline - Date.now())),
          ),
        },
      );
      if (response.status === 200) metadata = await response.json();
    } catch (error) {
      // Only retry transient timeouts; other transport errors remain blocking.
      if (
        !['TimeoutError', 'AbortError'].includes(error.name) &&
        ![
          'ETIMEDOUT',
          'UND_ERR_CONNECT_TIMEOUT',
          'UND_ERR_HEADERS_TIMEOUT',
        ].includes(error.cause?.code)
      ) {
        throw error;
      }
      response = undefined;
    }
    if (response?.status === 200) {
      assert.equal(metadata.name, candidate.name);
      assert.equal(metadata.version, version);
      assert.equal(
        metadata.dist?.integrity,
        expected,
        'Registry integrity mismatch',
      );
      return;
    }
    assert(
      !response ||
        response.status === 404 ||
        response.status === 429 ||
        response.status >= 500,
      `Registry verification failed: HTTP ${response?.status}`,
    );
    const remaining = verificationDeadline - Date.now();
    if (attempt < 29 && remaining > 0) {
      await new Promise(resolve =>
        setTimeout(resolve, Math.min(20000, remaining)),
      );
    }
  }
  assert.fail(`${candidate.name}: published version did not become available`);
}

if (execute) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  assert.equal(process.env.GITHUB_REPOSITORY, repository);
  assert(
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL &&
      process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    'OIDC credentials required',
  );
  for (const key of Object.keys(process.env)) {
    assert(
      !/^(?:NODE_AUTH_TOKEN|NPM_TOKEN)$/i.test(key) &&
        !/^npm_config_(?:.*auth.*|.*token.*|provenance_file)$/i.test(key),
      'Static npm authentication or provenance override is forbidden',
    );
  }
  const bootstrapped = new Set();
  // Verify every name is already bootstrapped before making the first registry write.
  for (const manifest of ordered) {
    const response = await fetch(
      `${registry}${encodeURIComponent(manifest.name)}`,
    );
    assert.equal(
      response.status,
      200,
      `${manifest.name}: package must already exist with its trusted publisher configured`,
    );
    const metadata = await response.json();
    if (
      metadata.versions?.[version] &&
      useBootstrappedScaffolder === 'true' &&
      manifest.name === '@ansible/portal-scaffolder-module'
    ) {
      verifyScaffolderBootstrapHistory(metadata, manifest.name);
      await verifyPublished(
        report.packages.find(p => p.name === manifest.name),
        Date.now() + verificationBudgetMs,
      );
      assert.equal(
        metadata['dist-tags']?.next,
        version,
        'Bootstrap next tag mismatch',
      );
      bootstrapped.add(manifest.name);
      console.log(
        `Verified interactive bootstrap for ${manifest.name}@${version}; skipping upload (no npm OIDC provenance for this first publication)`,
      );
      continue;
    }
    assert(
      !metadata.versions?.[version],
      `${manifest.name}@${version} already exists. Review any partial release before retrying.`,
    );
  }
  for (const manifest of ordered) {
    if (bootstrapped.has(manifest.name)) continue;
    // Approval and registry preflight can cross an exception's expiry time.
    verifySecurityEvidence(directory, report, ref);
    const archive = verifyArchiveDigest(
      directory,
      report.packages.find(p => p.name === manifest.name),
    );
    execFileSync(
      'npm',
      [
        'publish',
        archive,
        '--registry',
        registry,
        '--access',
        'public',
        '--tag',
        'next',
        '--provenance',
        '--ignore-scripts',
      ],
      { stdio: 'inherit' },
    );
  }
  // Verify the complete release against the exact approved archives.
  // Upload time and bootstrap preflight must not consume this phase's budget.
  const verificationDeadline = Date.now() + verificationBudgetMs;
  for (const candidate of report.packages) {
    await verifyPublished(candidate, verificationDeadline);
  }
}
