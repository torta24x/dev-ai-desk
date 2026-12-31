// OSS-T13 [sev:medium] Dev Desk T-0413 (B2): scripts/map-commit-ids.mjs turns each old short commit id in test/, e2e/ and scripts/ into the id of the same commit in the clean history.
// Ask in one plain line: the old ids written in tests must point at the same commits in the new history, and nothing else may change.
// OSS-T13 s1 a 7, a 12 and a 40 character id in test/, e2e/ and scripts/: each becomes the new id of the same length.
// OSS-T13 s2 an id inside the name of a tracked file, and an import of that file: both stay.
// OSS-T13 s3 a token that starts two old ids, a gone commit, a token that also starts a new id, a hex word that is no id: they stay, counted under the right reason.
// OSS-T13 s4 --dry: no file changes; the same table.
// OSS-T13 s5 a second run changes 0 files.
// OSS-T13 s6 a file outside the paths and a binary file: not touched.
// OSS-T13 s7 a new id that is not in the repo: exit 1 and "not-one".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'map-commit-ids.mjs');
const hex = (seed, n = 40) => { let s = ''; for (let i = 0; s.length < n; i++) s += ((seed.charCodeAt(i % seed.length) * 2654435761 + i * 40503) >>> 0).toString(16).padStart(8, '0'); return s.slice(0, n); };
const OLD = { a: 'a1b2c3d' + hex('a', 33), b: 'b1b2c3d' + hex('b', 33), c: 'c1d2e3f' + hex('c', 33), d1: 'd1e2f30' + hex('d1', 33), d2: 'd1e2f30' + hex('d2', 33), g: '9a8b7c6' + hex('g', 33) };

// A repo with four commits; the map says old -> the real ids of those commits.
function rig(t, { files = {}, mapMore = '', tweak = (x) => x } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'oss-t13-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: top, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: top, GIT_CONFIG_NOSYSTEM: '1' } }).trim();
  git('init', '-q'); const ids = [];
  for (let i = 0; i < 4; i++) { writeFileSync(join(top, 'seed'), String(i)); git('add', 'seed'); git('commit', '-q', '-m', `c${i}`); ids.push(git('rev-parse', 'HEAD')); }
  const NEW = { a: ids[0], b: ids[1], c: ids[2], d1: ids[3], d2: ids[3] };
  const alsoOld = NEW.c.slice(0, 7) + hex('x', 33); // an old id that starts like the new id of c: the token "also-new"
  const lines = ['old new', `${OLD.a} ${NEW.a}`, `${OLD.b} ${NEW.b}`, `${OLD.c} ${NEW.c}`, `${OLD.d1} ${NEW.d1}`, `${OLD.d2} ${NEW.d2}`, `${OLD.g} ${'0'.repeat(40)}`, `${alsoOld} ${NEW.d1}`];
  const map = join(top, '..', `${top.split('/').pop()}-map`); writeFileSync(map, tweak(lines.join('\n') + '\n' + mapMore)); t.after(() => rmSync(map, { force: true }));
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(top, name)), { recursive: true }); writeFileSync(join(top, name), text); }
  git('add', '.'); git('commit', '-q', '-m', 'files');
  const run = (...more) => { const r = spawnSync('node', [SCRIPT, '--map', map, '--repo', top, ...more], { encoding: 'utf8', env: { PATH: process.env.PATH } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  return { top, NEW, OLD, alsoOld, run, read: (f) => readFileSync(join(top, f), 'utf8') };
}
const count = (out, word) => Number(new RegExp(`^${word}: (\\d+)$`, 'm').exec(out)?.[1] ?? NaN);

test('OSS-T13 s1 ids of 7, 12 and 40 characters in test, e2e and scripts become the new id of the same length', (t) => {
  const g = rig(t, { files: { 'test/a.txt': `x ${OLD.a.slice(0, 7)} y\n`, 'e2e/b.sh': `echo ${OLD.b.slice(0, 12)}\n`, 'scripts/c.json': `{"sha":"${OLD.c}"}\n` } });
  const r = g.run(); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(g.read('test/a.txt'), `x ${g.NEW.a.slice(0, 7)} y\n`); assert.equal(g.read('e2e/b.sh'), `echo ${g.NEW.b.slice(0, 12)}\n`); assert.equal(g.read('scripts/c.json'), `{"sha":"${g.NEW.c}"}\n`);
  assert.equal(count(r.out, 'files changed'), 3); assert.match(r.out, new RegExp(`${OLD.a.slice(0, 7)} -> ${g.NEW.a.slice(0, 7)}`));
});
test('OSS-T13 s2 an id in the name of a tracked file and the import of that file stay', (t) => {
  const name = `collector-${OLD.a.slice(0, 7)}.mjs`; const imp = `import { x } from './fixtures/${name}';\n`;
  const g = rig(t, { files: { [`test/fixtures/${name}`]: `// ${name} is ${OLD.a.slice(0, 7)}\nexport const x = 1;\n`, 'test/uses.mjs': `${imp}// the commit ${OLD.b.slice(0, 7)}\n` } });
  const r = g.run(); assert.equal(r.code, 0, r.err + r.out); const use = g.read('test/uses.mjs');
  assert.ok(use.startsWith(imp), 'the import is whole'); assert.ok(use.includes(g.NEW.b.slice(0, 7)), 'the plain id next to it is mapped'); assert.ok(g.read(`test/fixtures/${name}`).startsWith(`// ${name} is `), 'the name in its own text stays');
  assert.ok(count(r.out, 'file-name') >= 2, r.out);
});
test('OSS-T13 s3 two-old, gone, also-new and no-id tokens stay, each under its reason', (t) => {
  const g = rig(t, { files: { 'test/t.txt': '' } }); const body = `two ${OLD.d1.slice(0, 7)}\ngone ${OLD.g.slice(0, 7)}\nalso ${g.NEW.c.slice(0, 7)}\nword deadbee cafe1234\nfine ${OLD.b.slice(0, 7)}\n`;
  writeFileSync(join(g.top, 'test/t.txt'), body); const r = g.run(); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(g.read('test/t.txt'), body.replace(OLD.b.slice(0, 7), g.NEW.b.slice(0, 7)), 'only the clear one changes');
  assert.equal(count(r.out, 'two-old'), 1); assert.equal(count(r.out, 'gone'), 1); assert.equal(count(r.out, 'also-new'), 1); assert.ok(count(r.out, 'not-id') >= 2);
});
test('OSS-T13 s4 --dry writes nothing and prints the same table', (t) => {
  const g = rig(t, { files: { 'test/a.txt': `x ${OLD.a.slice(0, 7)}\n` } }); const dry = g.run('--dry'); assert.equal(dry.code, 0, dry.err); assert.equal(g.read('test/a.txt'), `x ${OLD.a.slice(0, 7)}\n`);
  const real = g.run(); assert.equal(real.out, dry.out, 'the same table'); assert.equal(count(dry.out, 'files changed'), 1); assert.notEqual(g.read('test/a.txt'), `x ${OLD.a.slice(0, 7)}\n`);
});
test('OSS-T13 s5 a second run changes 0 files', (t) => {
  const g = rig(t, { files: { 'test/a.txt': `x ${OLD.a.slice(0, 7)} ${OLD.b}\n` } }); assert.equal(g.run().code, 0); const once = g.read('test/a.txt'); const again = g.run();
  assert.equal(again.code, 0, again.err + again.out); assert.equal(count(again.out, 'files changed'), 0); assert.equal(g.read('test/a.txt'), once);
});
test('OSS-T13 s6 a file outside the paths and a binary file are not touched, nor is the mode lost', (t) => {
  const bin = `a\0${OLD.a.slice(0, 7)}`; const g = rig(t, { files: { 'docs/a.md': `${OLD.a.slice(0, 7)}\n`, 'test/bin.dat': bin, 'test/run.sh': `${OLD.a.slice(0, 7)}\n` } });
  chmodSync(join(g.top, 'test/run.sh'), 0o755); const r = g.run(); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(g.read('docs/a.md'), `${OLD.a.slice(0, 7)}\n`); assert.equal(g.read('test/bin.dat'), bin); assert.equal(g.read('test/run.sh'), `${g.NEW.a.slice(0, 7)}\n`); assert.equal(statSync(join(g.top, 'test/run.sh')).mode & 0o777, 0o755);
});
test('OSS-T13 s7 a new id that is not in the repo makes exit 1 and says not-one', (t) => {
  const stray = hex('stray'); const g = rig(t, { files: { 'test/a.txt': `x ${OLD.a.slice(0, 7)}\n` }, tweak: (m) => m.replace(/^(a1b2c3d\S*) \S+$/m, `$1 ${stray}`) });
  const r = g.run(); assert.equal(r.code, 1, r.out + r.err); assert.equal(count(r.out, 'not-one'), 1); assert.ok(r.out.includes(stray.slice(0, 7)));
  assert.equal(g.run('--bogus').code, 2, 'bad usage'); assert.equal(spawnSync('node', [SCRIPT], { encoding: 'utf8' }).status, 2, 'no map');
});
