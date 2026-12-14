const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { before, test } = require('node:test');
const { pathToFileURL } = require('node:url');

// Override only when testing a freshly extracted Yarn patch before linking.
let tar;
before(async () => {
  const packagePath = process.env.TAR_SECURITY_PACKAGE || 'tar';
  tar = process.env.TAR_SECURITY_ESM
    ? await import(
        pathToFileURL(
          require.resolve(packagePath).replace('/commonjs/', '/esm/'),
        ).href
      )
    : require(packagePath);
});

function archive(linkpath, type = 'SymbolicLink') {
  const pax = new tar.Pax({ linkpath }).encode();
  const header = Buffer.alloc(512);
  new tar.Header({
    path: 'link',
    type,
    linkpath: 'target',
  }).encode(header);
  return Buffer.concat([pax, header, Buffer.alloc(1024)]);
}

for (const sync of [false, true]) {
  for (const type of ['SymbolicLink', 'Link']) {
    for (const [name, target, options, warning] of [
      [
        'deep target',
        'a/'.repeat(1100) + 'target',
        {},
        'linkpath excessively deep',
      ],
      ['custom depth', 'a/b/c/d', { maxDepth: 3 }, 'linkpath excessively deep'],
      ['long target', 'a'.repeat(32769), {}, 'linkpath excessively long'],
    ]) {
      test(`${
        sync ? 'sync' : 'stream'
      } extraction rejects ${type} ${name}`, async () => {
        const cwd = await mkdtemp(path.join(tmpdir(), 'tar-security-'));
        const warnings = [];
        try {
          const opts = {
            cwd,
            ...options,
            onwarn: (_code, message) => warnings.push(message),
          };
          if (sync) {
            new tar.UnpackSync(opts).end(archive(target, type));
          } else {
            await pipeline(
              Readable.from([archive(target, type)]),
              tar.extract(opts),
            );
          }
          assert.ok(warnings.includes(warning), JSON.stringify(warnings));
          const { lstat } = require('node:fs/promises');
          await assert.rejects(lstat(path.join(cwd, 'link')), {
            code: 'ENOENT',
          });
        } finally {
          await rm(cwd, { recursive: true, force: true });
        }
      });
    }
  }
}

test('Backstage-style stream creation, parsing and extraction remain compatible', async () => {
  const { writeFile, symlink, readlink } = require('node:fs/promises');
  const source = await mkdtemp(path.join(tmpdir(), 'tar-source-'));
  const dest = await mkdtemp(path.join(tmpdir(), 'tar-dest-'));
  try {
    await writeFile(path.join(source, 'file'), 'content');
    await symlink('file', path.join(source, 'link'));
    const chunks = [];
    for await (const chunk of tar.create({ cwd: source }, ['file', 'link']))
      chunks.push(chunk);
    const data = Buffer.concat(chunks);
    const entries = [];
    const parser = new tar.Parser();
    parser.on('entry', entry => {
      entries.push(entry.path);
      entry.resume();
    });
    await pipeline(Readable.from([data]), parser);
    assert.deepEqual(entries.sort(), ['file', 'link']);
    await pipeline(Readable.from([data]), tar.extract({ cwd: dest }));
    assert.equal(await readFile(path.join(dest, 'file'), 'utf8'), 'content');
    assert.equal(await readlink(path.join(dest, 'link')), 'file');
  } finally {
    await Promise.all([
      rm(source, { recursive: true, force: true }),
      rm(dest, { recursive: true, force: true }),
    ]);
  }
});
