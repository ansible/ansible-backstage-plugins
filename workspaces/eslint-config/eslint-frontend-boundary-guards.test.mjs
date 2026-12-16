/**
 * Behavioural checks for the shared frontend boundary selectors
 * (frontendBoundarySelectors in eslint-architecture.js) and their
 * interaction with the factory's test/story overrides.
 *
 * The wrapper merges the boundary into the base rule after the factory
 * call, and patches the test override so the ban reaches test files in
 * every package shape: option-carrying overrides (packages that pass
 * restrictedSyntax) replace the rule options outright and would otherwise
 * drop it, while bare severity-only overrides keep the base options.
 */
import path from 'node:path';
import { test } from 'node:test';

import { repoRoot, expectViolation } from './guard-harness.mjs';

/** Frontend packages in both override shapes: option-carrying (credential boundary) and bare. */
const PACKAGES = [
  'workspaces/content-management/plugins/automation-content',
  'workspaces/aap/plugins/backstage-rhaap',
].map(dir => path.join(repoRoot, dir));

const RETIRED_IMPORT =
  "import { permissions } from '@ansible/backstage-rhaap-common';";
const MARKER = 'Use the owner package for this import';

for (const pkg of PACKAGES) {
  const name = path.relative(repoRoot, pkg);

  test(`retired common imports are banned in test files too (${name})`, async () => {
    await expectViolation(pkg, RETIRED_IMPORT, MARKER, { testFile: true });
  });
}

// The credential package's whole rule — boundary included — is error-level
// in src files.
test('boundary is error-level in the credential package src', async () => {
  const pkg = path.join(
    repoRoot,
    'workspaces/content-management/plugins/automation-content',
  );
  await expectViolation(pkg, RETIRED_IMPORT, MARKER);
});

// Bare overrides are left untouched so severity-only semantics keep the
// factory's React deprecation selectors in plain frontend test files.
test("plain frontend test files keep the factory's React deprecation guard", async () => {
  const pkg = path.join(repoRoot, 'workspaces/aap/plugins/backstage-rhaap');
  await expectViolation(
    pkg,
    "import React from 'react';",
    'React default imports are deprecated',
    { testFile: true },
  );
});
