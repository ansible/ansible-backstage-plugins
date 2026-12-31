/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import {
  type ConfigVisibility,
  loadConfigSchema,
} from '@backstage/config-loader';

describe('catalog-backend-module-rhaap config schema', () => {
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
                token: 'catalog-schema-secret-token-value',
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
                token: 'catalog-schema-secret-token-value',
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
});
