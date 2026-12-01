const { transformSync } = require('esbuild');

module.exports = {
  process(source, sourcefile) {
    return transformSync(source, {
      sourcefile,
      loader: sourcefile.endsWith('.jsx') ? 'jsx' : 'js',
      jsx: 'automatic',
      format: 'cjs',
      target: 'node22',
      supported: { 'dynamic-import': false },
    });
  },
};
