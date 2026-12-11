module.exports = require('../../../../.config/eslint-package-config')(
  __dirname,
  {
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
  },
);
