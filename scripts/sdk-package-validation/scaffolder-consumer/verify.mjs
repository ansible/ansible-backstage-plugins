import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, relative, resolve } from 'node:path';
import cssEscape from 'css.escape';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

const require = createRequire(import.meta.url);
const consumer = realpathSync(process.cwd());
const lockfile = readFileSync('yarn.lock', 'utf8');
assert.match(
  lockfile,
  /resolution: "@backstage\/plugin-scaffolder@npm:1\.38\.2"/,
);
assert.doesNotMatch(lockfile, /plugin-scaffolder@patch:/);
assert.doesNotMatch(
  lockfile,
  /@ansible\/plugin-backstage-rhaap@/,
  'Ansible Overview must be absent from the installed package graph',
);
const contributor = require('@ansible/plugin-aap-module-automation/package.json');
assert.equal(contributor.backstage.role, 'frontend-plugin-module');
assert.equal(contributor.backstage.pluginId, 'scaffolder');
assert.equal(
  contributor.backstage.features['./alpha'],
  '@backstage/FrontendModule',
);

const result = await build({
  entryPoints: ['render.mjs'],
  outfile: 'build/render.cjs',
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'cjs',
  external: ['react', 'react-dom', '@testing-library/react'],
  loader: { '.css': 'empty', '.svg': 'file', '.png': 'file' },
  metafile: true,
  logLevel: 'warning',
});

for (const input of Object.keys(result.metafile.inputs)) {
  const location = relative(consumer, realpathSync(resolve(input)));
  assert(
    !location.startsWith('..') && !isAbsolute(location),
    `Consumer escaped its install: ${input}`,
  );
}

const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', error => {
  // The structural test uses no styles. JSDOM 20 cannot parse BUI's CSS layers.
  if (error.type !== 'css parsing') console.error(error);
});
const { window } = new JSDOM('', {
  url: 'http://localhost:3000/create/templates',
  pretendToBeVisual: true,
  virtualConsole,
});
for (const [name, descriptor] of Object.entries(
  Object.getOwnPropertyDescriptors(window),
)) {
  if (!(name in globalThis))
    Object.defineProperty(globalThis, name, descriptor);
}
globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
globalThis.CSS = { escape: cssEscape };
globalThis.addEventListener = window.addEventListener.bind(window);
globalThis.removeEventListener = window.removeEventListener.bind(window);
window.scrollTo = () => {};

try {
  await require('./build/render.cjs').verifyScaffolderMasthead();
  console.log(
    'The packed RHDH masthead action opened Sync Resources on stock Scaffolder and synced Job Templates.',
  );
} finally {
  window.close();
}
