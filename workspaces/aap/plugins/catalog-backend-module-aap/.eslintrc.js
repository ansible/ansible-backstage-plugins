// Literal req.path dispatch mis-handles trailing slashes (PR 1239); select
// behavior at route registration instead. The selectors match only the
// comparison operands themselves (direct children), so nested uses of
// req.path — req.path.length, req.path === join(...), foo(req.path) — stay
// legal. Behavioural probes: workspaces/eslint-config/eslint-path-dispatch-guards.test.cjs
const dispatchMessage =
  'Do not dispatch on request.path against a string literal: Express matching is trailing-slash insensitive, select behavior at route registration instead (see PR 1239).';

module.exports = require('@repo/eslint-config')(__dirname, {
  restrictedSrcSyntax: [
    {
      // Both operand orders, both literal kinds, and the computed spelling
      // req['path'] — in every equality/inequality operator.
      message: dispatchMessage,
      selector:
        "BinaryExpression[operator=/^[=!]={1,2}$/]:has(> MemberExpression[object.name=/^(req|request)$/][property.name='path'], > MemberExpression[object.name=/^(req|request)$/][computed=true][property.value='path']):has(> Literal, > TemplateLiteral[expressions.length=0])",
    },
    {
      message: dispatchMessage,
      selector:
        "SwitchStatement[discriminant.object.name=/^(req|request)$/][discriminant.property.name='path']:has(SwitchCase[test.type='Literal'], SwitchCase[test.type='TemplateLiteral'][test.expressions.length=0])",
    },
    {
      message: dispatchMessage,
      selector:
        "SwitchStatement[discriminant.object.name=/^(req|request)$/][discriminant.computed=true][discriminant.property.value='path']:has(SwitchCase[test.type='Literal'], SwitchCase[test.type='TemplateLiteral'][test.expressions.length=0])",
    },
    {
      message: dispatchMessage,
      selector:
        "CallExpression[callee.object.type='ArrayExpression'][callee.property.name='includes'][arguments.0.object.name=/^(req|request)$/][arguments.0.property.name='path']",
    },
    {
      message: dispatchMessage,
      selector:
        "CallExpression[callee.object.type='ArrayExpression'][callee.property.name='includes'][arguments.0.computed=true][arguments.0.property.value='path']",
    },
  ],
});
