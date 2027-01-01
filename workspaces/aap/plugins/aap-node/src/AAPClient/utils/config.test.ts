import { ConfigReader } from '@backstage/config';

import {
  DEFAULT_AAP_REQUEST_TIMEOUT_MS,
  MAX_AAP_REQUEST_TIMEOUT_MS,
  findMissingConfiguredOrganizations,
  getAnsibleConfig,
  getCatalogConfig,
  trimTrailingSlashes,
} from './config';

describe('trimTrailingSlashes', () => {
  it('removes only trailing slashes and preserves the host and path prefix', () => {
    const base = 'https://aap.example.com/api';
    expect(trimTrailingSlashes(base)).toBe(base);
    expect(trimTrailingSlashes(`${base}///`)).toBe(base);
    expect(trimTrailingSlashes('')).toBe('');
  });

  it('preserves long runs of slashes inside a path', () => {
    const base = `https://aap.example.com/${'/'.repeat(10000)}api`;
    expect(trimTrailingSlashes(`${base}/`)).toBe(base);
  });
});

describe('findMissingConfiguredOrganizations', () => {
  it('returns empty when all configured orgs exist in AAP', () => {
    expect(
      findMissingConfiguredOrganizations(
        ['Default', 'Engineering'],
        ['Default', 'Engineering'],
      ),
    ).toEqual([]);
  });

  it('is case-insensitive when matching', () => {
    expect(
      findMissingConfiguredOrganizations(['default'], ['Default']),
    ).toEqual([]);
  });

  it('returns configured spelling for missing orgs', () => {
    expect(
      findMissingConfiguredOrganizations(
        ['Default', 'Engineering'],
        ['Default'],
      ),
    ).toEqual(['Engineering']);
  });

  it('returns all configured orgs when AAP returns none', () => {
    expect(findMissingConfiguredOrganizations(['Default', 'Ops'], [])).toEqual([
      'Default',
      'Ops',
    ]);
  });
});

describe('getCatalogConfig', () => {
  it('reads organizations from catalog.providers.aap without a legacy rhaap copy', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          aap: {
            development: {
              multiOrgEnabled: true,
              orgs: ['Engineering', 'Finance'],
            },
          },
        },
      },
    });

    expect(getCatalogConfig(config).organizations).toEqual([
      'engineering',
      'finance',
    ]);
  });

  it('prefers catalog.providers.aap when both roots are present', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          aap: { dev: { orgs: ['Platform'] } },
          rhaap: { dev: { orgs: ['Engineering'] } },
        },
      },
    });

    expect(getCatalogConfig(config).organizations).toEqual(['platform']);
  });

  it('falls back to catalog.providers.rhaap when aap is unset', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          rhaap: { dev: { orgs: ['Engineering'] } },
        },
      },
    });

    expect(getCatalogConfig(config).organizations).toEqual(['engineering']);
  });

  it('keeps rhaap job-template filters when the aap root is empty', () => {
    const config = new ConfigReader({
      catalog: {
        providers: {
          aap: {},
          rhaap: {
            development: {
              orgs: ['Default'],
              sync: {
                jobTemplates: {
                  enabled: true,
                  surveyEnabled: true,
                  labels: ['production'],
                  excludeLabels: ['internal'],
                },
              },
            },
          },
        },
      },
    });

    expect(getCatalogConfig(config)).toEqual({
      organizations: ['default'],
      surveyEnabled: true,
      jobTemplateLabels: ['production'],
      jobTemplateExcludeLabels: ['internal'],
    });
  });
});

describe('getAnsibleConfig', () => {
  it('reads canonical showcase keys without treating removed schema spellings as aliases', () => {
    const config = new ConfigReader({
      ansible: {
        rhaap: {
          showCaseLocation: {
            type: 'file',
            target: '/tmp/showcase',
            gitBranch: 'showcase',
            gitUser: 'example',
            gitEmail: 'example@example.com',
            githubBranch: 'ignored-branch',
            githubUser: 'ignored-user',
            githubEmail: 'ignored@example.com',
          },
        },
      },
    });
    expect(getAnsibleConfig(config).rhaap?.showCaseLocation).toEqual({
      type: 'file',
      target: '/tmp/showcase',
      gitBranch: 'showcase',
      gitUser: 'example',
      gitEmail: 'example@example.com',
    });
  });

  it('starts when the ansible block is omitted', () => {
    expect(getAnsibleConfig(new ConfigReader({})).rhaap?.checkSSL).toBe(true);
  });

  it('uses a five-minute AAP request timeout by default', () => {
    const config = new ConfigReader({ ansible: { rhaap: {} } });

    expect(getAnsibleConfig(config).rhaap?.requestTimeoutMs).toBe(
      DEFAULT_AAP_REQUEST_TIMEOUT_MS,
    );
  });

  it('reads a configured AAP request timeout', () => {
    const config = new ConfigReader({
      ansible: { rhaap: { requestTimeoutMs: 120_000 } },
    });

    expect(getAnsibleConfig(config).rhaap?.requestTimeoutMs).toBe(120_000);
  });

  it('accepts the maximum Node.js timer delay', () => {
    const config = new ConfigReader({
      ansible: {
        rhaap: { requestTimeoutMs: MAX_AAP_REQUEST_TIMEOUT_MS },
      },
    });

    expect(getAnsibleConfig(config).rhaap?.requestTimeoutMs).toBe(
      MAX_AAP_REQUEST_TIMEOUT_MS,
    );
  });

  it.each([0, -1, 1.5, MAX_AAP_REQUEST_TIMEOUT_MS + 1])(
    'rejects invalid AAP request timeout %s',
    value => {
      const config = new ConfigReader({
        ansible: { rhaap: { requestTimeoutMs: value } },
      });

      expect(() => getAnsibleConfig(config)).toThrow(
        `ansible.rhaap.requestTimeoutMs must be an integer between 1 and ${MAX_AAP_REQUEST_TIMEOUT_MS}`,
      );
    },
  );
});
