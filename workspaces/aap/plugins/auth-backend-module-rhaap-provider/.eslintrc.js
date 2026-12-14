// Module-ownership rule (PR 1224): auth provider modules must not create
// HTTP routers; business routes belong to aap-backend. The full rationale
// is in the selector message below.
const routerMessage =
  'Auth provider modules must not create HTTP routers; business routes belong to the owning backend plugin (aap-backend, see PR 1224).';

module.exports = require('../../../../.config/eslint-package-config')(
  __dirname,
  {
    restrictedSrcSyntax: [
      {
        message: routerMessage,
        selector: "CallExpression[callee.name='createHttpRouter']",
      },
      {
        message: routerMessage,
        selector: "CallExpression[callee.name='makeHttpRouter']",
      },
      {
        message: routerMessage,
        selector: "CallExpression[callee.name='createRouter']",
      },
      {
        message: routerMessage,
        selector: "CallExpression[callee.property.name='Router']",
      },
      {
        message: routerMessage,
        selector: "CallExpression[callee.name='Router']",
      },
    ],
  },
);
