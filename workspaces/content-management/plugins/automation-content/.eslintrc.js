// Shared package ESLint config plus the automation-content credential
// boundary (AAP-96687). The relative-import dispensation predates the
// workspace split.
const config = require('@ansible/eslint-config');

module.exports = config(__dirname, {
  ...config.contentCredentialBoundary,
  rules: { '@backstage/no-relative-monorepo-imports': 'off' },
});
