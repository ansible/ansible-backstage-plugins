// Shared package ESLint config plus the automation-content credential
// boundary (AAP-96687).
const config = require('@repo/eslint-config');

module.exports = config(__dirname, {
  ...config.contentCredentialBoundary,
});
