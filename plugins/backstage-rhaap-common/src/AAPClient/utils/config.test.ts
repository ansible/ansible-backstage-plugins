import { trimTrailingSlashes } from './config';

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
