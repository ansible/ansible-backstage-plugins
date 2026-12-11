/**
 * Shared ESLint configuration for every package in the monorepo.
 *
 * Replaces the per-package `.eslintrc.js` calls into the Backstage
 * eslint-factory with a single entry point that layers, in order:
 *
 *   1. the package role config from `@backstage/cli/config/eslint-factory`
 *      (auto-detected from `backstage.role` in package.json)
 *   2. the architecture import boundaries from `eslint-architecture.js`
 *     (frontend / backend / common), previously opt-in per package
 *   3. for frontend packages: the legacy-common migration selector and the
 *      PatternFly import ban
 *   4. for packages with a `tsconfig.json`: type-aware rules
 *     (`no-floating-promises`, `no-misused-promises`, `deprecation`),
 *     scoped to `src` (gap 2)
 *
 * Packages pass the same extraConfig the factory accepts, so special
 * policies like `contentCredentialBoundary` keep working:
 *
 *   module.exports = require('../../../../.config/eslint-package-config')(
 *     __dirname,
 *     require('../../../../.config/eslint-architecture').contentCredentialBoundary,
 *   );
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
 * PatternFly is not a supported UI kit for new Automation Portal UI. New
 * imports are banned repo-wide at error level; the APME plugin keeps its
 * recorded Appendix B exception via inline directives on its legacy imports.
 * See docs/architecture/bui-ui-decision-tree.md and the Appendix B record.
 * @type {string[]}
 */
const PATTERNFLY_IMPORT_PATTERNS = ['@patternfly/*'];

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
 * @param {string} dir - the package directory (like `__dirname` from its `.eslintrc.js`)
 * @param {Record<string, unknown>} [extraConfig] - factory extraConfig, merged after the role preset
 * @returns {Record<string, unknown>} the package ESLint configuration
 */
function createPackageConfig(dir, extraConfig = {}) {
  const pkg = require(joinPath(dir, 'package.json'));
  const role = pkg.backstage?.role;
  const isFrontend = FRONTEND_ROLES.has(role);
  const isBackend = BACKEND_ROLES.has(role);

  const preset = isFrontend
    ? arch.frontend
    : isBackend
      ? arch.backend
      : arch.common;

  const config = {
    ...extraConfig,
    restrictedImportPatterns: [
      ...(preset.restrictedImportPatterns ?? []),
      ...(isFrontend ? PATTERNFLY_IMPORT_PATTERNS : []),
      ...(extraConfig.restrictedImportPatterns ?? []),
    ],
  };
  if (extraConfig.plugins) {
    config.plugins = extraConfig.plugins;
  }

  const tsconfigPath = joinPath(dir, 'tsconfig.json');
  const hasTsconfig = existsSync(tsconfigPath);
  if (hasTsconfig) {
    // The project is attached per-override instead of at the top level so
    // files outside the package tsconfig (config.d.ts, dev/, migrations/,
    // e2e-tests/) never require a TypeScript program. Packages whose
    // tsconfig excludes test files add their own later override with
    // `project: null` for them.
    config.overrides = [
      {
        files: ['src/**/*.ts', 'src/**/*.tsx'],
        parserOptions: { project: tsconfigPath },
        rules: {
          ...typeAwareSrcRules,
          ...extraConfig.typeAwareRules,
        },
      },
      ...(extraConfig.overrides ?? []),
    ];
  }

  const factoryConfig = require('@backstage/cli/config/eslint-factory')(dir, {
    ...preset,
    ...config,
  });

  if (!isFrontend) {
    return factoryConfig;
  }
  return arch.mergeRestrictedSyntax(
    factoryConfig,
    arch.frontendBoundarySelectors,
  );
}

module.exports = createPackageConfig;
