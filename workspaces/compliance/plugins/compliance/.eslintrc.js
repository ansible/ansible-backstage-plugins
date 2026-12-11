// Ported-UI debt from aap-compliance-pipelines, waived until the annotated
// expiry (2027-06-30).
const config = require('../../../../.config/eslint-package-config')(__dirname, {
  rules: {
    // TODO(eslint-gaps): route through Backstage logger/toast instead.
    'no-console': 'off',
    'no-nested-ternary': 'off',
    'consistent-return': 'off',
    eqeqeq: 'off',
    '@typescript-eslint/no-use-before-define': 'off',
    '@typescript-eslint/no-shadow': 'off',
    // TODO(eslint-gaps): 7 findings; changing deps alters behavior, fix with tests.
    'react-hooks/exhaustive-deps': 'off',
    'jsx-a11y/click-events-have-key-events': 'off',
    'jsx-a11y/no-static-element-interactions': 'off',
    'default-case': 'off',
    'react/sort-comp': 'off',
  },
  overrides: [
    // Tests are excluded from this tsconfig; keep them untyped for now.
    {
      files: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      parserOptions: { project: null },
      rules: {
        '@typescript-eslint/no-floating-promises': 'off',
        '@typescript-eslint/no-misused-promises': 'off',
        'deprecation/deprecation': 'off',
      },
    },
  ],
});

module.exports = config;
