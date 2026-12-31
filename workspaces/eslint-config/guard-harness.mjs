/**
 * Shared harness for the behavioural lint-guard tests.
 *
 * A clean lint run proves the existing code complies; it cannot prove the
 * guards would catch anything. These helpers lint small, deliberately
 * violating snippets against the real package ESLint configurations — the
 * same config chain `yarn lint` resolves — and assert the specific guard
 * diagnostic fires at error severity, while legitimate spellings stay clean.
 *
 * Probing a package's own configuration means a package that stops wiring
 * in a policy fails these tests too.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

// One shared engine. Config resolution happens through the real .eslintrc.js
// chain of each package, driven by the synthetic probe path below. The
// probes exercise syntax selectors only, so disable the type-aware rules and
// project lookup that require checked-in files.
const eslint = new ESLint({
  cwd: repoRoot,
  cache: false,
  overrideConfig: {
    parserOptions: { project: null },
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      'deprecation/deprecation': 'off',
    },
  },
});

async function guardMessages(pkg, code, { testFile = false, ruleId } = {}) {
  const filePath = path.join(
    pkg,
    testFile ? 'src/guard-probe.test.ts' : 'src/guard-probe.ts',
  );
  const [result] = await eslint.lintText(code, { filePath });

  // A parse failure silences every guard, so surface it rather than pass.
  const fatal = result.messages.filter(message => message.fatal);
  assert.deepEqual(
    fatal,
    [],
    `snippet must parse against the package config: ${code}`,
  );

  return result.messages.filter(
    message => message.ruleId === (ruleId ?? 'no-restricted-syntax'),
  );
}

async function expectViolation(pkg, code, marker, options) {
  const violations = await guardMessages(pkg, code, options);
  assert.ok(
    violations.some(
      violation =>
        violation.severity === 2 && violation.message.includes(marker),
    ),
    `expected an error-severity "${marker}" violation for: ${code}\nGot: ${JSON.stringify(
      violations,
    )}`,
  );
}

async function expectClean(pkg, code, options) {
  const violations = await guardMessages(pkg, code, options);
  assert.deepEqual(violations, [], `expected no guard violations for: ${code}`);
}

export { repoRoot, guardMessages, expectViolation, expectClean };
