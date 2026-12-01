module.exports = {
  rootDir: '..',
  testMatch: ['<rootDir>/host/*.cases.*'],
  testEnvironment: 'jsdom',
  transform: { '\\.(jsx?|mjs)$': '<rootDir>/host/transform.cjs' },
  transformIgnorePatterns: [],
  moduleNameMapper: {
    '/style-inject\\.es\\.esm\\.js$': '<rootDir>/host/style.cjs',
    '\\.(css|svg|png)$': '<rootDir>/host/asset.cjs',
  },
};
