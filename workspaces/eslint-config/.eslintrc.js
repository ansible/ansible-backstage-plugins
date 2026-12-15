// Self-lint for the shared config package. It has no `backstage.role`, so it
// cannot consume the factory it provides; keep this minimal and
// dependency-free. Behavioural coverage lives in
// eslint-credential-guards.test.cjs.
module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parserOptions: { ecmaVersion: 2022, sourceType: 'script' },
  rules: {
    'no-undef': 'error',
    'no-unused-vars': 'error',
  },
};
