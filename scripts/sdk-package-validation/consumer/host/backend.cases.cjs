/** @jest-environment node */
const { createRequire } = require('node:module');
const { realpathSync } = require('node:fs');
const { relative, resolve } = require('node:path');
const {
  createBackendPlugin,
  createServiceRef,
} = require('@backstage/backend-plugin-api');
const { startTestBackend } = require('@backstage/backend-test-utils');
const {
  portalCatalogEntityProvidersServiceRef,
} = require('@ansible/portal-plugin-node');
const requiredProviders = createServiceRef({
  id: portalCatalogEntityProvidersServiceRef.id,
  scope: 'root',
});

// Dynamic backend discovery prefers the generated alpha package. Resolve
// its entry using Node just as an external host would.
const pluginRoot = resolve('dynamic', 'portal-operations-backend');
const requireFromArtifact = createRequire(resolve(pluginRoot, 'package.json'));
const { default: feature } = requireFromArtifact('./alpha');

function consumer(pluginId, receive) {
  return createBackendPlugin({
    pluginId,
    register(reg) {
      reg.registerInit({
        deps: { providers: requiredProviders },
        async init({ providers }) {
          receive(providers);
        },
      });
    },
  });
}

test('an exported factory shares the provider registry across plugins', async () => {
  const embeddedSdk = realpathSync(
    requireFromArtifact.resolve('@ansible/portal-plugin-node'),
  );
  expect(relative(realpathSync(pluginRoot), embeddedSdk)).toMatch(
    /^node_modules[\\/]/,
  );
  expect(embeddedSdk).not.toBe(
    realpathSync(require.resolve('@ansible/portal-plugin-node')),
  );

  const instances = [];
  const receive = providers => instances.push(providers);
  const backend = await startTestBackend({
    features: [
      feature,
      consumer('first', receive),
      consumer('second', receive),
    ],
  });
  try {
    expect(instances).toHaveLength(2);
    const [first, second] = instances;
    const provider = {
      isReady: () => true,
      async withEntityMutation() {
        throw new Error('The fixture only checks provider registration');
      },
    };
    first.register({ id: 'example.provider', provider });
    expect(second).toBe(first);
    expect(second.get('example.provider').isReady()).toBe(true);
    expect(() => second.register({ id: 'example.provider', provider })).toThrow(
      /Duplicate catalog entity provider: example\.provider/,
    );
  } finally {
    await backend.stop();
  }
});

test('the default artifact entry does not satisfy the required root factory', async () => {
  const { default: defaultEntry } = requireFromArtifact('.');
  await expect(
    startTestBackend({
      features: [defaultEntry, consumer('probe', () => {})],
    }),
  ).rejects.toThrow(/portal\.catalog-entity-providers/);
});
