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

  it('accepts disabled PAH sync without repositories', async () => {
    const schema = await loadSchema();

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: {
            catalog: {
              providers: {
                content: {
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
  });

  it('rejects enabled PAH sync without repositories', async () => {
    const schema = await loadSchema();

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: {
            catalog: {
              providers: {
                content: {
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
  });
});
