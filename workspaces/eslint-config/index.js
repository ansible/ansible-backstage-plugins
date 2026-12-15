/**
 * Shared ESLint configuration for every Backstage package in the monorepo.
 *
 * Wraps the Backstage eslint-factory with the repo's architecture import
 * boundaries (./eslint-architecture.js) and, for packages with a tsconfig,
 * type-aware rules. Consumers call it from their `.eslintrc.js`:
 *
 *   module.exports = require('@repo/eslint-config')(__dirname, extraConfig);
 *
 * `extraConfig` accepts everything the factory accepts (e.g. `rules`,
 * `overrides`, `restrictedSrcSyntax`); special policies like
 * `contentCredentialBoundary` are available as properties on the export.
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
  // The factory's frontend role overwrites no-restricted-syntax with its
  // React import warnings, dropping anything passed through the restricted
  // syntax keys — so boundary selectors must be merged in after the call.
  // A credential boundary is a security control and must fail lint: the
  // shared array cannot express per-selector severities, so raise the whole
  // rule to error for packages that carry one. The guard tests hold the
  // package to that standard.
  const credentialSelectors = [
    ...(Array.isArray(extraConfig.restrictedSyntax)
      ? extraConfig.restrictedSyntax
      : []),
    ...(Array.isArray(extraConfig.restrictedSrcSyntax)
      ? extraConfig.restrictedSrcSyntax
      : []),
  ];
  return arch.mergeRestrictedSyntax(
    withTestPatterns,
    [...credentialSelectors, ...arch.frontendBoundarySelectors],
    credentialSelectors.length > 0 ? 'error' : undefined,
  );
}

module.exports = Object.assign(createPackageConfig, {
  contentCredentialBoundary: arch.contentCredentialBoundary,
});
