import { isValidUrl, entityName } from './collectionEntityHelpers';

describe('isValidUrl', () => {
  it.each([
    ['https://example.com', true],
    ['http://example.com', true],
    ['https://example.com/path?q=1', true],
    ['ftp://example.com', false],
    ['not-a-url', false],
    ['', false],
    ['://missing-scheme', false],
  ])('returns %s for "%s"', (input, expected) => {
    expect(isValidUrl(input)).toBe(expected);
  });
});

describe('entityName', () => {
  it('joins parts with hyphens and lowercases', () => {
    expect(entityName(['Registry', 'Namespace', 'Name', '1.0.0'])).toBe(
      'registry-namespace-name-1.0.0',
    );
  });

  it('strips invalid characters', () => {
    expect(entityName(['my registry!', 'coll@name'])).toBe(
      'my-registry--coll-name',
    );
  });

  it('truncates to 63 characters', () => {
    const long = Array.from({ length: 20 }, (_, i) => `part${i}`);
    const result = entityName(long);
    expect(result.length).toBeLessThanOrEqual(63);
  });

  it('preserves dots and underscores', () => {
    expect(entityName(['v1.2.3', 'my_name'])).toBe('v1.2.3-my_name');
  });

  it('returns the full name when exactly 63 characters', () => {
    const parts = ['a'.repeat(61)];
    expect(entityName(parts)).toBe('a'.repeat(61));
  });
});
