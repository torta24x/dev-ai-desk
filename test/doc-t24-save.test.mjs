// DOC-T24 [sev:high] Dev Desk D27 (T-0408): an MD file is saved from the Docs page.
// Owner words: "make the file editable and make it work two-way round ... it should change the same thing on the repo as well."
// DOC-T24 s1 a line with a hidden part keeps its real text, and cannot be changed, moved, doubled, taken out or brought into sight. s2 line ends and odd files. s3 the file is written where it lives, with its rights; a stale version is refused and nothing is written.
// DOC-T24 s4 a repo file: only the change goes on the docs work branch; checkout, index and other branches stay. s5 no commit: not on the base, clash, branch open somewhere. s6 the route: owner, own page, switched on; a link or another kind of file is refused.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const S = await import('../src/docs-save.mjs'); const { openDocs } = await import('../src/docs-api.mjs');
const HOME = '/home/marlowe', NOW = new Date(2026, 0, 31, 12).getTime(), BRANCH = 'work/2026-01-31-docs-edits-saved-on-the-docs-page-of-the-dev-desk';
const RAW = '# Rules\n\nThe folder is /home/marlowe/code.\nplain line\npassword: hunter22xyz\nlast\n';
const top = (t) => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'doc-t24-'))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('DOC-T24 s1 hidden parts keep their real text and stay hidden', () => {
  const at = S.lockedOf(RAW, HOME), seen = at.masked.join('\n'); assert.deepEqual(at.locked, [3, 5]); assert.ok(!seen.includes('hunter22xyz') && !seen.includes('marlowe'));
  assert.equal(S.compose(RAW, seen.replace('plain line', 'new line\nand one more'), HOME).text, RAW.replace('plain line', 'new line\nand one more')); assert.equal(S.compose(RAW, seen, HOME).text, RAW);
  const rows = seen.split('\n'), without = (i) => rows.filter((_, k) => k !== i).join('\n');
  for (const [what, text] of [['changed', seen.replace(rows[4], 'password: other')], ['taken out', without(4)], ['doubled', `${seen}\n${rows[4]}`], ['moved', [rows[4], ...rows.filter((_, k) => k !== 4)].join('\n')], ['part of it', seen.replace('~/code', '~/other')]]) assert.deepEqual(S.compose(RAW, text, HOME), { why: 'locked' }, what);
  const table = '| User | Password |\n|---|---|\n| ann | Zebra-77-kite |\n', masked = S.lockedOf(table, HOME); assert.ok(masked.locked.includes(3)); assert.deepEqual(S.compose(table, masked.masked.join('\n').replace('Password', 'Colour'), HOME), { why: 'locked' }, 'another head would bring the word into sight');
});
test('DOC-T24 s2 line ends stay; an odd file is closed', () => {
  assert.equal(S.compose('a\r\nb\r\n', 'a\nc\n', HOME).text, 'a\r\nc\r\n'); assert.equal(S.compose('a\nb', 'a\nb\n', HOME).text, 'a\nb\n'); for (const odd of ['a\r\nb\n', 'a\rb', 'a\0b', 'a�b']) assert.deepEqual(S.compose(odd, 'x', HOME), { why: 'closed' }, JSON.stringify(odd));
});

const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function repo(t, text = 'one\ntwo\nthree\nfour\nfive\nsix\n') {
  const root = join(top(t), 'r'); mkdirSync(join(root, 'docs'), { recursive: true }); execFileSync('git', ['init', '-q', root]); git(root, 'symbolic-ref', 'HEAD', 'refs/heads/dev'); git(root, 'config', 'user.name', 'Ann'); git(root, 'config', 'user.email', 'ann@example.com');
  writeFileSync(join(root, 'docs', 'a.md'), text); writeFileSync(join(root, 'b.md'), 'b\n'); git(root, 'add', 'docs/a.md', 'b.md'); git(root, 'commit', '-qm', 'first'); return { root, file: join(root, 'docs', 'a.md') };
}
const { revOf } = await import('../src/docs-scan.mjs');
const save = (root, file, text, o = {}) => S.saveDoc({ path: file, real: o.real ?? realpathSync(file), root }, { rev: o.rev ?? revOf(statSync(file)), text, words: o.words ?? 'two is now 2' }, { home: HOME, maxFileBytes: 100_000, repo: o.repo === undefined ? { root, base: 'dev' } : o.repo, now: NOW });

test('DOC-T24 s3 written where it lives; a stale version writes nothing', (t) => {
  const d = top(t), f = join(d, 'a.md'); writeFileSync(f, RAW); chmodSync(f, 0o640); const old = revOf(statSync(f)), seen = S.lockedOf(RAW, HOME).masked.join('\n');
  assert.deepEqual(save(d, f, seen.replace('last', 'end'), { repo: null }), { saved: true, commit: null }); assert.equal(readFileSync(f, 'utf8'), RAW.replace('last', 'end')); assert.equal(statSync(f).mode & 0o777, 0o640); assert.deepEqual(readdirSync(d), ['a.md'], 'no half file stays');
  assert.deepEqual(save(d, f, 'x\n', { repo: null, rev: old }), { saved: false, why: 'changed' }); assert.deepEqual(save(d, f, seen.replace('password', 'word'), { repo: null }), { saved: false, why: 'locked' }); assert.equal(readFileSync(f, 'utf8'), RAW.replace('last', 'end'));
  assert.deepEqual(save(d, f, 'x'.repeat(100_001), { repo: null }).why, 'locked'); writeFileSync(f, 'a\n'); assert.equal(save(d, f, 'x'.repeat(100_001), { repo: null }).why, 'big');
  const link = join(d, 'l.md'), out = join(top(t), 'o.md'); writeFileSync(out, 'out\n'); symlinkSync(out, link); assert.equal(save(d, link, 'x', { repo: null }), null, 'a link out of the home'); assert.equal(readFileSync(out, 'utf8'), 'out\n'); const other = join(d, 'c.sh'); writeFileSync(other, 'x'); assert.equal(save(d, other, 'y', { repo: null }), null, 'MD files only');
});
test('DOC-T24 s4 the change alone goes on the docs work branch', (t) => {
  const { root, file } = repo(t); git(root, 'checkout', '-qb', 'feature/x'); writeFileSync(file, 'one\ntwo\nthree\nfour\nfive\nSIX not committed\n'); writeFileSync(join(root, 'b.md'), 'staged\n'); git(root, 'add', 'b.md'); const head = git(root, 'rev-parse', 'HEAD'), staged = git(root, 'diff', '--cached');
  const r = save(root, file, 'one\n2\nthree\nfour\nfive\nSIX not committed\n'); assert.equal(r.saved, true); assert.equal(r.commit.branch, BRANCH); assert.ok(BRANCH.length >= 50 && BRANCH.length <= 100);
  assert.equal(git(root, 'show', `${BRANCH}:docs/a.md`), 'one\n2\nthree\nfour\nfive\nsix', 'the words of somebody else stay out'); assert.equal(git(root, 'log', '-1', '--format=%s|%an', BRANCH), 'two is now 2|Ann'); assert.equal(git(root, 'diff', '--name-only', 'dev', BRANCH), 'docs/a.md');
  assert.deepEqual([git(root, 'branch', '--show-current'), git(root, 'rev-parse', 'HEAD'), git(root, 'diff', '--cached'), git(root, 'rev-parse', 'dev')], ['feature/x', head, staged, head]);
  const again = save(root, file, 'ONE\n2\nthree\nfour\nfive\nSIX not committed\n', { words: 'one is loud' }); assert.equal(git(root, 'rev-list', '--count', `dev..${BRANCH}`), '2', 'the second save stands on the first'); assert.ok(git(root, 'rev-parse', BRANCH).startsWith(again.commit.sha));
});
test('DOC-T24 s5 no commit, and it says why; the file is saved all the same', (t) => {
  const { root, file } = repo(t); const fresh = join(root, 'docs', 'new.md'); writeFileSync(fresh, 'x\n'); assert.deepEqual(save(root, fresh, 'y\n').commit, { why: 'not_there' }); assert.equal(readFileSync(fresh, 'utf8'), 'y\n');
  writeFileSync(file, 'one\nzwei\nthree\n'); assert.deepEqual(save(root, file, 'one\ndeux\nthree\n').commit, { why: 'too_far' }); assert.equal(readFileSync(file, 'utf8'), 'one\ndeux\nthree\n'); assert.equal(git(root, 'branch', '--list', 'work/*'), '');
  git(root, 'checkout', '-q', '--', 'docs/a.md'); git(root, 'checkout', '-qb', BRANCH); assert.equal(save(root, file, 'one\n2\nthree\nfour\nfive\nsix\n').commit.why, 'branch_open'); assert.equal(git(root, 'rev-parse', BRANCH), git(root, 'rev-parse', 'dev'));
  assert.equal(save(root, file, 'one\n2\n3\nfour\nfive\nsix\n', { repo: { root, base: 'nowhere/dev' } }).commit.why, 'branch_open');
});
test('DOC-T24 s6 the route', async (t) => {
  const { root, file } = repo(t, '# A\n\ntwo\n'), home = join(top(t), 'marlowe'); mkdirSync(home); const base = { docs: { enabled: true, homes: [{ repos: true, kind: 'repo', include: ['**/*.md'] }] }, branches: { repos: [{ name: 'R', dir: root, dev: 'dev' }] } };
  const on = openDocs({ config: { ...base, docs: { ...base.docs, edit: true } }, home, log: () => {} }), shut = openDocs({ config: base, home, log: () => {} }); t.after(() => Promise.all([on.close(), shut.close()]));
  const get = async (d, path, q = '') => JSON.parse((await d.route({ method: 'GET', path, query: new URLSearchParams(q), isOwner: true })).text), post = (d, body, o = {}) => d.route({ method: 'POST', path: '/api/docs/save', query: new URLSearchParams(), isOwner: true, ownPage: true, readBody: async () => body, ...o });
  await on.reader.ready(); const map = await get(on, '/api/docs/map'), id = map.files.find((f) => f[map.fileCols.indexOf('name')] === 'a.md')[0], one = await get(on, '/api/docs/file', `id=${id}`); assert.deepEqual(one.edit, { locked: [] }); const body = { id, rev: one.rev, text: '# A\n\n2\n', words: 'two\nis 2' };
  await assert.rejects(post(on, body, { isOwner: false }), { code: 'docs_off' }); await assert.rejects(post(on, body, { publicMode: true }), { code: 'docs_off' }); await assert.rejects(post(on, body, { ownPage: false }), { code: 'bad_origin' }); await assert.rejects(post(shut, body), { code: 'not_found' }); assert.equal(readFileSync(file, 'utf8'), '# A\n\ntwo\n');
  for (const b of [{ ...body, id: '../a' }, { ...body, rev: 1 }, { ...body, text: 5 }, { ...body, text: 'a\0' }, null]) await assert.rejects(post(on, b), { code: 'bad_input' }); await assert.rejects(post(on, { ...body, id: 'f_000000000000' }), { code: 'not_found' });
  const r = JSON.parse((await post(on, body)).text); assert.equal(r.saved, true); assert.equal(r.file.text, '# A\n\n2\n'); assert.equal(readFileSync(file, 'utf8'), '# A\n\n2\n'); assert.equal(git(root, 'log', '-1', '--format=%s', r.commit.branch), 'two is 2');
  const old = JSON.parse((await post(on, { ...body, text: 'mine\n' })).text); assert.deepEqual([old.saved, old.why, old.file.text], [false, 'changed', '# A\n\n2\n']); assert.ok(!JSON.stringify([r, old]).includes(root), 'no answer holds a path');
  await shut.reader.ready(); assert.ok(!('edit' in await get(shut, '/api/docs/file', `id=${id}`)), 'switched off: the answer is the old one'); assert.ok(existsSync(file));
});
