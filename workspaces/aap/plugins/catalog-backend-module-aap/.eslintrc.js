// Literal req.path comparisons mis-dispatch on trailing slashes (PR 1239);
// select behavior at route registration instead.
module.exports = require('../../../../.config/eslint-package-config')(
  __dirname,
  {
    restrictedSrcSyntax: [
      {
        message:
          'Do not dispatch on request.path by comparing it to a string literal: Express matching is trailing-slash insensitive, select behavior at route registration instead (see PR 1239).',
        selector:
          "BinaryExpression[operator=/^[=!]==$/]:has(MemberExpression[property.name='path'][object.name=/^(req|request)$/]):has(Literal)",
      },
      {
        message:
          'Do not dispatch on request.path by comparing it to a string literal: Express matching is trailing-slash insensitive, select behavior at route registration instead (see PR 1239).',
        selector:
          "BinaryExpression[operator=/^[=!]==$/]:has(MemberExpression[property.name='path'][object.name=/^(req|request)$/]):has(TemplateLiteral[expressions.length=0])",
      },
    ],
  },
);
