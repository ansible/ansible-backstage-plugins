import { ConfigReader } from '@backstage/config';

import {
  DEFAULT_AAP_REQUEST_TIMEOUT_MS,
  MAX_AAP_REQUEST_TIMEOUT_MS,
  findMissingConfiguredOrganizations,
  getAnsibleConfig,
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

describe('getAnsibleConfig', () => {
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
