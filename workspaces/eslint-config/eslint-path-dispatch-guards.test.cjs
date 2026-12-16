/**
 * Behavioural checks for the req.path literal-dispatch guards (PR 1239).
 *
 * The guards live in the AAP catalog module's .eslintrc.js and ban dispatch
 * on request.path against string literals — Express matching is
 * trailing-slash insensitive, so behavior must be selected at route
 * registration instead. The selectors match only the comparison operands
 * themselves, so ordinary uses of req.path keep compiling and linting.
 */
const path = require('node:path');
const { test } = require('node:test');

const {
  repoRoot,
  expectViolation,
  expectClean,
} = require('./guard-harness.cjs');

const pkg = path.join(
  repoRoot,
  'workspaces/aap/plugins/catalog-backend-module-aap',
);

const MARKER = 'Do not dispatch on request.path';

/** Every dispatch spelling the guards must catch, per PR review. */
const DISPATCHES = [
  // Comparison, every operator, both operand orders, both literal kinds,
  // and the computed property spelling.
  "if (req.path === '/sync') { handler(); }",
  "if (request.path === '/sync') { handler(); }",
  "if (req.path == '/sync') { handler(); }",
  "if (req.path != '/sync') { handler(); }",
  "if (req.path !== '/sync') { handler(); }",
  "if (req['path'] === '/sync') { handler(); }",
  "if (request['path'] === '/sync') { handler(); }",
  "if ('/sync' === req.path) { handler(); }",
  "if ('/sync' === req['path']) { handler(); }",
  'if (req.path === `/sync`) { handler(); }',
  // Switch dispatch on literal cases, both property spellings.
  "switch (req.path) { case '/sync': break; default: break; }",
  "switch (request['path']) { case '/sync': break; default: break; }",
  'switch (req.path) { case `/sync`: break; default: break; }',
  // Array-literal membership checks.
  "if (['/sync'].includes(req.path)) { handler(); }",
  "if (['/sync', '/other'].includes(request['path'])) { handler(); }",
];

/** Legitimate req.path uses the guards must not flag. */
const LEGITIMATE_USES = [
  // Nested expressions: the direct operand is not a path member or literal.
  'if (req.path.length === 0) { handler(); }',
  "if (req.path === join(base, 'x')) { handler(); }",
  "if (foo(req.path) === 'x') { handler(); }",
  'if (req.path === other.path) { handler(); }',
  'if (req.path.length > 2) { handler(); }',
  // Other request properties are unaffected.
  "if (req.url === '/sync') { handler(); }",
  "if (other.path === '/sync') { handler(); }",
  // Switches whose cases are not string literals.
  "const P = '/sync';\nswitch (req.path) { case P: break; default: break; }",
  // Arrays held in variables can change at runtime; only literal
  // membership checks are the trailing-slash bug class.
  "const allowed = ['/sync'];\nif (allowed.includes(req.path)) { handler(); }",
  // Plain reads.
  'const current = req.path;',
];

test('literal req.path dispatch is rejected', async () => {
  for (const code of DISPATCHES) {
    await expectViolation(pkg, code, MARKER);
  }
});

test('legitimate req.path uses stay clean', async () => {
  for (const code of LEGITIMATE_USES) {
    await expectClean(pkg, code);
  }
});

test('test files keep req.path comparisons (src-only guard)', async () => {
  await expectClean(pkg, "if (req.path === '/sync') { handler(); }", {
    testFile: true,
  });
});
