// Shared package ESLint config; relative-import dispensation predates the
// workspace split.
module.exports = require('@repo/eslint-config')(__dirname, {
  rules: { '@backstage/no-relative-monorepo-imports': 'off' },
});
