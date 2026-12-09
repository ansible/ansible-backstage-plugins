/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import { loadConfigSchema } from '@backstage/config-loader';

describe('catalog-backend-module-content config schema', () => {
  const loadSchema = () =>
    loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

  it.each(['content', 'rhaap'])(
    'accepts disabled PAH sync without repositories (%s)',
    async root => {
      const schema = await loadSchema();

      expect(() =>
        schema.process([
          {
            context: 'test',
            data: {
              catalog: {
                providers: {
                  [root]: {
                    development: {
                      sync: { pahCollections: { enabled: false } },
                    },
                  },
                },
              },
            },
          },
        ]),
      ).not.toThrow();
    },
  );

  it.each(['content', 'rhaap'])(
    'rejects enabled PAH sync without repositories (%s)',
    async root => {
      const schema = await loadSchema();

      expect(() =>
        schema.process([
          {
            context: 'test',
            data: {
              catalog: {
                providers: {
                  [root]: {
                    development: {
                      sync: { pahCollections: { enabled: true } },
                    },
                  },
                },
              },
            },
          },
        ]),
      ).toThrow(/repositories/);
    },
  );
});
