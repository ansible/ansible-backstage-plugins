/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import type { JsonObject } from '@backstage/types';
import {
  type ConfigSchema,
  type ConfigVisibility,
  loadConfigSchema,
} from '@backstage/config-loader';

async function loadCatalogModuleSchema(): Promise<ConfigSchema> {
  return loadConfigSchema({
    dependencies: [],
    packagePaths: [resolve(__dirname, '../package.json')],
    excludePackageDependencies: true,
  });
}

function ansibleRhaapTokenVisibility(
  serialized: JsonObject,
): ConfigVisibility | undefined {
  const visit = (node: unknown): ConfigVisibility | undefined => {
    if (!node || typeof node !== 'object') {
      return undefined;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        const visibility = visit(item);
        if (visibility) {
          return visibility;
        }
      }
      return undefined;
    }

    const record = node as Record<string, unknown>;

    const ansible = (record.properties as Record<string, unknown> | undefined)
      ?.ansible;
    const ansibleRhaap =
      ansible && typeof ansible === 'object'
        ? ((
            (ansible as Record<string, unknown>).properties as
              | Record<string, unknown>
              | undefined
          )?.rhaap ?? (ansible as Record<string, unknown>).rhaap)
        : undefined;
    const rhaap =
      (record.rhaap as Record<string, unknown> | undefined) ?? ansibleRhaap;

    if (rhaap && typeof rhaap === 'object') {
      const rhaapRecord = rhaap as Record<string, unknown>;
      const token =
        (rhaapRecord.properties as Record<string, unknown> | undefined)
          ?.token ?? rhaapRecord.token;
      if (token && typeof token === 'object' && 'visibility' in token) {
        return (token as { visibility: ConfigVisibility }).visibility;
      }
    }

    for (const value of Object.values(record)) {
      const visibility = visit(value);
      if (visibility) {
        return visibility;
      }
    }

    return undefined;
  };

  return visit(serialized);
}

const aapOnlyJobTemplateConfig = {
  catalog: {
    providers: {
      rhaap: {
        development: {
          sync: {
            jobTemplates: {
              enabled: true,
            },
          },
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
};

describe('catalog-backend-module-aap config schema', () => {
  it('compiles ansible.rhaap.token with secret visibility', async () => {
    const schema = await loadCatalogModuleSchema();

    expect(ansibleRhaapTokenVisibility(schema.serialize())).toBe('secret');
  });

  it('omits ansible.rhaap.token from frontend-visible config', async () => {
    const schema = await loadCatalogModuleSchema();
    const token = 'catalog-schema-secret-token-value';
    const input = [
      {
        context: 'test',
        data: {
          catalog: {
            providers: {
              aap: {
                development: {
                  sync: { jobTemplates: { enabled: false } },
                },
              },
            },
          },
          ansible: {
            rhaap: {
              baseUrl: 'https://aap.example.test',
              token,
            },
          },
        },
      },
    ];

    const frontendVisible = schema.process(structuredClone(input), {
      visibility: ['frontend'],
      ignoreSchemaErrors: true,
    });

    expect(JSON.stringify(frontendVisible)).not.toContain(token);
    expect(JSON.stringify(frontendVisible)).not.toContain('aap.example.test');
  });

  it('accepts AAP job-template sync without any PAH configuration', async () => {
    const schema = await loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: aapOnlyJobTemplateConfig,
        },
      ]),
    ).not.toThrow();
  });

  it('accepts disabled job-template sync without a schedule', async () => {
    const schema = await loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: {
            catalog: {
              providers: {
                aap: {
                  development: {
                    sync: { jobTemplates: { enabled: false } },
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

  it.each(['aap', 'rhaap'])(
    'accepts disabled identity sync without a schedule (%s)',
    async root => {
      const schema = await loadConfigSchema({
        dependencies: [],
        packagePaths: [resolve(__dirname, '../package.json')],
        excludePackageDependencies: true,
      });

      expect(() =>
        schema.process([
          {
            context: 'test',
            data: {
              catalog: {
                providers: {
                  [root]: {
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
    },
  );

  it('rejects an aap job-template sync block that omits its schedule', async () => {
    const schema = await loadConfigSchema({
      dependencies: [],
      packagePaths: [resolve(__dirname, '../package.json')],
      excludePackageDependencies: true,
    });

    expect(() =>
      schema.process([
        {
          context: 'test',
          data: {
            catalog: {
              providers: {
                aap: {
                  development: {
                    sync: { jobTemplates: { enabled: true } },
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
    ).toThrow(/schedule/);
  });
});
