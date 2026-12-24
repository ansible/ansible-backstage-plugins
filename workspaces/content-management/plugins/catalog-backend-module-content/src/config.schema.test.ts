/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import {
  type ConfigVisibility,
  loadConfigSchema,
} from '@backstage/config-loader';

describe('catalog-backend-module-content config schema', () => {
  const loadSchema = () =>
    loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

  it('compiles ansible.rhaap.token with secret visibility', async () => {
    const schema = await loadSchema();
    let tokenVisibility: ConfigVisibility | undefined;

    schema.process(
      [
        {
          context: 'test',
          data: {
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'content-schema-secret-token-value',
              },
            },
          },
        },
      ],
      {
        valueTransform: (value, { path, visibility }) => {
          if (path === 'ansible.rhaap.token') {
            tokenVisibility = visibility;
          }
          return value;
        },
      },
    );

    expect(tokenVisibility).toBe('secret');
  });

  it('omits ansible.rhaap connection settings from frontend config', async () => {
    const schema = await loadSchema();
    const frontendVisible = schema.process(
      [
        {
          context: 'test',
          data: {
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'content-schema-secret-token-value',
                checkSSL: true,
              },
            },
          },
        },
      ],
      { visibility: ['frontend'] },
    );

    expect(frontendVisible).toEqual([{ context: 'test', data: {} }]);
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
