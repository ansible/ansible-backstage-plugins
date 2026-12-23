import {
  findMissingConfiguredOrganizations,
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
