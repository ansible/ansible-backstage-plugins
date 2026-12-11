// Shared package ESLint config (see .config/eslint-package-config.js) plus
// the automation-content credential boundary (AAP-96687). The
// relative-import dispensation predates the workspace split.
const arch = require('../../../../.config/eslint-architecture');
module.exports = require('../../../../.config/eslint-package-config')(
  __dirname,
  {
    ...arch.contentCredentialBoundary,
    rules: { '@backstage/no-relative-monorepo-imports': 'off' },
  },
);
