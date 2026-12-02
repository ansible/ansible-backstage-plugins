// Jest's jsdom environment does not expose these browser globals.
// eslint-disable-next-line no-restricted-imports
import { TextDecoder, TextEncoder } from 'util';
import { createTarArchive } from './tarArchiveUtils';

Object.assign(globalThis, { TextDecoder, TextEncoder });

describe('createTarArchive', () => {
  it('writes files with UTF-8 content, headers, and block padding', () => {
    const archive = createTarArchive([
      { name: 'ee.yml', content: 'hello 🌍' },
      { name: 'readme.md', content: 'x'.repeat(512) },
    ]);
    const header = new TextDecoder().decode(archive.slice(0, 512));

    expect(header.slice(0, 6)).toBe('ee.yml');
    expect(header.slice(257, 263)).toBe('ustar\0');
    expect(parseInt(header.slice(124, 135), 8)).toBe(
      new TextEncoder().encode('hello 🌍').length,
    );
    expect(new TextDecoder().decode(archive.slice(512, 522))).toBe('hello 🌍');
    expect(
      archive
        .slice(512 + new TextEncoder().encode('hello 🌍').length, 1024)
        .every(byte => byte === 0),
    ).toBe(true);
    expect(archive.slice(-1024).every(byte => byte === 0)).toBe(true);
  });

  it('returns the two-block terminator for an empty archive', () => {
    const archive = createTarArchive([]);

    expect(archive).toHaveLength(1024);
    expect(archive.every(byte => byte === 0)).toBe(true);
  });
});
