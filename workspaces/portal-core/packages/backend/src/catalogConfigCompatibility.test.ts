/**
 * @jest-environment node
 */
import { resolve } from 'node:path';
import { loadConfigSchema } from '@backstage/config-loader';

const ownerPackages = [
  'aap/plugins/catalog-backend-module-aap',
  'aap/plugins/aap-node',
  'content-management/plugins/catalog-backend-module-content',
  'content-development/plugins/scaffolder-backend-module-content-development',
];

it('preserves legacy configuration and visibility using only owner schemas', async () => {
  const schema = await loadConfigSchema({
    dependencies: [],
    packagePaths: ownerPackages.map(owner =>
      resolve(__dirname, '../../../../', owner, 'package.json'),
    ),
    excludePackageDependencies: true,
  });
  const legacyProvider = {
    multiOrgEnabled: true,
    orgs: ['Default', 'Engineering'],
    sync: {
      orgsUsersTeams: { enabled: false },
      // Legacy job-template scheduling remains optional in the schema.
      jobTemplates: { enabled: true },
      pahCollections: { enabled: false },
      ansibleGitContents: {
        providers: {
          github: [
            { name: 'GitHub', host: 'github.com', orgs: [{ name: 'ansible' }] },
          ],
        },
      },
    },
  };
  const input = [
    {
      context: 'test',
      data: {
        catalog: {
          eeBuild: { allowedServiceSubjects: ['external:builder'] },
          providers: { rhaap: { development: legacyProvider } },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://aap.example.test',
            token: 'private-token',
          },
        },
      },
    },
  ];
  expect(() => schema.process(input)).not.toThrow();
  const frontend = schema.process(input, { visibility: ['frontend'] });
  expect(frontend[0].data.catalog).toEqual({
    providers: {
      rhaap: {
        development: {
          sync: { ansibleGitContents: legacyProvider.sync.ansibleGitContents },
        },
      },
    },
  });
  expect(JSON.stringify(frontend)).not.toContain('private-token');
  expect(JSON.stringify(frontend)).not.toContain('external:builder');
});

it('validates the EE build service allowlist in its Content Development owner', async () => {
  const schema = await loadConfigSchema({
    dependencies: [],
    packagePaths: [
      resolve(
        __dirname,
        '../../../../content-development/plugins/scaffolder-backend-module-content-development/package.json',
      ),
    ],
    excludePackageDependencies: true,
  });
  expect(() =>
    schema.process([
      {
        context: 'test',
        data: {
          catalog: {
            eeBuild: {
              allowedServiceSubjects: [{ subject: 'external:builder' }],
            },
          },
        },
      },
    ]),
  ).toThrow(/allowedServiceSubjects/);
});

it('accepts canonical showcase keys and rejects removed spellings in strict schema mode', async () => {
  const schema = await loadConfigSchema({
    dependencies: [],
    packagePaths: [
      resolve(__dirname, '../../../../aap/plugins/aap-node/package.json'),
    ],
    excludePackageDependencies: true,
    noUndeclaredProperties: true,
  });
  const input = (showCaseLocation: Record<string, string>) => [
    {
      context: 'test',
      data: {
        ansible: { rhaap: { showCaseLocation } },
      },
    },
  ];
  const canonical = {
    type: 'file',
    target: '/tmp/showcase',
    gitBranch: 'showcase',
    gitUser: 'example',
    gitEmail: 'example@example.com',
  };
  expect(() => schema.process(input(canonical))).not.toThrow();
  for (const key of ['githubBranch', 'githubUser', 'githubEmail']) {
    expect(() =>
      schema.process(input({ ...canonical, [key]: 'unused' })),
    ).toThrow(new RegExp(key));
  }
});
