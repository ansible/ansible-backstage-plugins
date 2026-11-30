import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

const root = path.resolve(__dirname, '../../../../..');
const legacy = '@ansible/backstage-rhaap-common';
const ignored = new Set([
  'node_modules',
  'dist',
  'dist-dynamic',
  'dist-types',
  'coverage',
  'build',
]);
function files(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (ignored.has(entry.name)) return [];
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  });
}
it('keeps workspace plugins independent of legacy common', () => {
  const violations: string[] = [];
  for (const file of files(path.join(root, 'workspaces'))) {
    if (!/\.[cm]?[jt]sx?$/.test(file) && path.basename(file) !== 'package.json')
      continue;
    const source = fs.readFileSync(file, 'utf8');
    const relative = path.relative(root, file);
    if (path.basename(file) === 'package.json') {
      const manifest = JSON.parse(source);
      if (
        manifest.name !== legacy &&
        source.includes(legacy)
      )
        violations.push(relative);
      continue;
    }
    const parsed = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const check = (node: ts.Node | undefined) => {
      if (
        node &&
        ts.isStringLiteralLike(node) &&
        (node.text === legacy || node.text.startsWith(`${legacy}/`))
      )
        violations.push(`${relative}::${node.text}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        check(node.moduleSpecifier);
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        check(node.argument.literal);
      if (
        ts.isCallExpression(node) &&
        [
          'require',
          'require.resolve',
          'import',
          'jest.mock',
          'jest.doMock',
          'jest.requireActual',
        ].includes(node.expression.getText(parsed))
      )
        check(node.arguments[0]);
      ts.forEachChild(node, visit);
    };
    visit(parsed);
  }
  expect(violations).toEqual([]);
});
