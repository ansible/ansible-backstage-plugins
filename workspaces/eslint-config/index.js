/**
 * Shared ESLint config for the monorepo's Backstage packages: the Backstage
 * eslint-factory wrapped with the repo's architecture import boundaries
 * (./eslint-architecture.js). Consumers call it from their `.eslintrc.js`:
 *
 *   module.exports = require('@repo/eslint-config')(__dirname, extraConfig);
 *
 * `extraConfig` accepts everything the factory accepts (e.g. `rules`,
 * `overrides`, `restrictedSrcSyntax`); special policies such as
 * `contentCredentialBoundary` hang off the export itself.
 */

const { join: joinPath } = require('node:path');
const { existsSync } = require('node:fs');
const arch = require('./eslint-architecture');

const FRONTEND_ROLES = new Set([
  'web-library',
  'frontend',
  'frontend-plugin',
  'frontend-plugin-module',
  'frontend-dynamic-container',
]);

const BACKEND_ROLES = new Set([
  'cli',
  'cli-module',
  'node-library',
  'backend',
  'backend-plugin',
  'backend-plugin-module',
]);

/**
 * Type-aware rules that need a TypeScript program; scoped to `src` so files
 * outside the package tsconfig (`config.d.ts`, `dev/`, `migrations/`) keep
 * linting without a project (they are covered by the repo-wide tsc run).
 * @type {Record<string, unknown>}
 */
const typeAwareSrcRules = {
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-misused-promises': [
    'error',
    { checksVoidReturn: false },
  ],
  // The deprecation plugin is loaded by the factory but disabled by default
  // because the rule needs type information. Turn it on now that a project is
  // attached; warn only so the existing backlog stays non-blocking.
  'deprecation/deprecation': 'warn',
};

/**
 * The factory's test/story override rebuilds no-restricted-imports with a
 * paths-only configuration, which drops the shared patterns (PatternFly and
 * the architecture import bans) from test files. Restore the shared
 * patterns while keeping the factory's test-import path allowances; the
 * base test-file bans (*.test*, __testUtils__) stay test-only.
 * @param {Record<string, unknown>} config - eslint-factory output
 * @param {string[]} patterns - the merged shared restrictedImportPatterns
 * @returns {Record<string, unknown>} config with patched test override
 */
function retainImportPatternsInTestOverride(config, patterns) {
  if (!patterns || patterns.length === 0) return config;

  const override = config.overrides?.find(
    o => Array.isArray(o.files) && o.files.some(f => f.includes('*.test.*')),
  );
  const rule = override?.rules?.['no-restricted-imports'];
  if (!Array.isArray(rule) || !rule[1]?.paths) return config;

  override.rules['no-restricted-imports'] = [rule[0], { ...rule[1], patterns }];
  return config;
}

/**
 * Rebuild the factory's test/story no-restricted-syntax override so test
 * files enforce exactly the selectors that apply to them: the package's
 * `restrictedSyntax`, the shared boundary selectors, and the factory's
 * `restrictedTestSyntax` — never `restrictedSrcSyntax`.
 *
 * An options-carrying override replaces the base rule's options for test
 * files, so packages that pass `restrictedSyntax` lose the boundary
 * selectors merged into the base rule unless they are added here too. A
 * bare `['error']` override keeps the base options instead — including,
 * for a package that passes only `restrictedSrcSyntax`, src-only selectors
 * that must not reach tests — so in that case the override is given
 * explicit options. Other bare overrides are left alone: severity-only
 * semantics keep the base options (boundary included).
 *
 * @param {Record<string, unknown>} config - eslint-factory output
 * @param {Array<{selector: string, message: string}>} selectors - syntax selectors that apply in test files
 * @param {boolean} carriesSrcOnlySelectors - whether the base rule merged `restrictedSrcSyntax`
 * @returns {Record<string, unknown>} config with patched test override
 */
function retainSyntaxSelectorsInTestOverride(
  config,
  selectors,
  carriesSrcOnlySelectors,
) {
  if (!selectors || selectors.length === 0) return config;

  const override = config.overrides?.find(
    o => Array.isArray(o.files) && o.files.some(f => f.includes('*.test.*')),
  );
  const rule = override?.rules?.['no-restricted-syntax'];
  if (!Array.isArray(rule)) return config;

  const existing = rule.slice(1);
  if (rule.length < 2 && !carriesSrcOnlySelectors) return config;

  const existingSelectors = new Set(
    existing.map(option =>
      typeof option === 'string' ? option : option.selector,
    ),
  );
  const missing = selectors.filter(
    option => !existingSelectors.has(option.selector),
  );
  // When the override is bare, reaching here means the base options would
  // leak src-only selectors into tests; missing is always non-empty then,
  // because the boundary selectors are unconditional.
  if (missing.length > 0) {
    override.rules['no-restricted-syntax'] = [rule[0], ...existing, ...missing];
  }
  return config;
}

/**
 * @param {string} dir - the package directory (like `__dirname` from its `.eslintrc.js`)
 * @param {Record<string, unknown>} [extraConfig] - factory extraConfig, merged after the role preset
 * @returns {Record<string, unknown>} the package ESLint configuration
 */
function createPackageConfig(dir, extraConfig = {}) {
  const role = require(joinPath(dir, 'package.json')).backstage?.role;
  const isFrontend = FRONTEND_ROLES.has(role);
  const preset = isFrontend
    ? arch.frontend
    : BACKEND_ROLES.has(role)
      ? arch.backend
      : arch.common;

  // Merge preset and consumer patterns under one key: the factory appends
  // this list after its own base and role entries.
  const config = {
    ...extraConfig,
    restrictedImportPatterns: [
      ...(preset.restrictedImportPatterns ?? []),
      ...(extraConfig.restrictedImportPatterns ?? []),
    ],
  };

  const tsconfigPath = joinPath(dir, 'tsconfig.json');
  if (existsSync(tsconfigPath)) {
    // The project is attached per-override instead of at the top level so
    // files outside the package tsconfig (config.d.ts, dev/, migrations/,
    // e2e-tests/) never require a TypeScript program. Packages whose
    // tsconfig excludes test files add their own later override with
    // `project: null` for them.
    config.overrides = [
      {
        files: ['src/**/*.ts', 'src/**/*.tsx'],
        parserOptions: { project: tsconfigPath },
        rules: { ...typeAwareSrcRules },
      },
      ...(extraConfig.overrides ?? []),
    ];
  }

  const factoryConfig = require('@backstage/cli/config/eslint-factory')(dir, {
    ...preset,
    ...config,
  });

  const withTestPatterns = retainImportPatternsInTestOverride(
    factoryConfig,
    config.restrictedImportPatterns,
  );

  if (!isFrontend) {
    return withTestPatterns;
  }

  const restrictedSyntax = Array.isArray(extraConfig.restrictedSyntax)
    ? extraConfig.restrictedSyntax
    : [];
  const restrictedSrcSyntax = Array.isArray(extraConfig.restrictedSrcSyntax)
    ? extraConfig.restrictedSrcSyntax
    : [];
  const credentialSelectors = [...restrictedSyntax, ...restrictedSrcSyntax];

  // The factory's frontend role overwrites no-restricted-syntax with its
  // React import warnings, dropping anything passed through the restricted
  // syntax keys — so boundary selectors must be merged in after the call.
  // A credential boundary is a security control and must fail lint: the
  // shared array cannot express per-selector severities, so raise the whole
  // rule to error for packages that carry one. The guard tests hold the
  // package to that standard.
  const withBoundary = arch.mergeRestrictedSyntax(
    withTestPatterns,
    [...credentialSelectors, ...arch.frontendBoundarySelectors],
    credentialSelectors.length > 0 ? 'error' : undefined,
  );

  return retainSyntaxSelectorsInTestOverride(
    withBoundary,
    [...restrictedSyntax, ...arch.frontendBoundarySelectors],
    restrictedSrcSyntax.length > 0,
  );
}

module.exports = Object.assign(createPackageConfig, {
  contentCredentialBoundary: arch.contentCredentialBoundary,
});
