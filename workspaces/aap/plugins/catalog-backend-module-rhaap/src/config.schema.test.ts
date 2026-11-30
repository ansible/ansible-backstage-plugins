/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import { loadConfigSchema } from '@backstage/config-loader';

describe('catalog-backend-module-rhaap config schema', () => {
  const loadSchema = () =>
    loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

  it('accepts disabled identity sync without a schedule', async () => {
    const schema = await loadSchema();

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: {
            catalog: {
              providers: {
                rhaap: {
                  development: {
                    sync: { orgsUsersTeams: { enabled: false } },
                  },
                },
              },
            },
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'test-token',
              },
            },
          },
        },
      ]),
    ).not.toThrow();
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
                rhaap: {
                  development: {
                    sync: { pahCollections: { enabled: false } },
                  },
                },
              },
            },
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'test-token',
              },
            },
          },
        },
      ]),
    ).not.toThrow();
  });
});
