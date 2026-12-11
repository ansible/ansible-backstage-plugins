// Shared package ESLint config (see .config/eslint-package-config.js) plus
// the automation-content credential boundary (AAP-96687).
module.exports = require('../../../../.config/eslint-package-config')(
  __dirname,
  {
    ...require('../../../../.config/eslint-architecture')
      .contentCredentialBoundary,
  },
);
