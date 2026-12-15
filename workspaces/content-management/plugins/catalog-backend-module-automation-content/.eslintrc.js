// Shared package ESLint config plus the automation-content credential
// boundary (AAP-96687).
const config = require('@ansible/eslint-config');

module.exports = config(__dirname, {
  ...config.contentCredentialBoundary,
});
