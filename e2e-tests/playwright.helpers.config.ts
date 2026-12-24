import { defineConfig } from '@playwright/test';

// Isolated helper regressions: no browser fixture, credentials or AAP setup.
export default defineConfig({
  testDir: './playwright/tests/helpers',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: 'playwright-results/helper-tests',
});
