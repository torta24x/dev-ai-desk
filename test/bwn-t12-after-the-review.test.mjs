// BWN-T12 [sev:high] Dev Desk T-0397 (D19), rulings R25 to R29 after the server review (rulings-r2.md).
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T12 s1 R25 counts.window = { total, more, archived }: total and more leave the archived-only rows out; archived counts them.
// BWN-T12 s2 R26 the cap is 1,000; archived-only rows are cut first, so no live row is lost.
// BWN-T12 s3 R27 ledger tags stay null until the first good tag read, which writes 0 for each; a failed first read, a damaged or an old state file never date an old tag as new.
// BWN-T12 s4 R28 no gone row for anybody before a good git read of the project (a restart, a missing folder).
// BWN-T12 s5 W1 the remote address is part of the ledger key: another address is a new baseline, no deletion.
// BWN-T12 s6 W2 remote heads unknown: a merged branch with a tracking ref is not called gone.
// BWN-T12 s7 W3 a stale tracking ref does not make a tag a copy.
// BWN-T12 s8 W4 two tags with one shown name: the newer one dates the row.
// BWN-T12 s9 W5 an event later than now + 1 day is ignored.
// BWN-T12 s10 W6 a guest gets every complete merged row of p.rows, each id once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DAY, GUEST, H, MIN, NOW, allRows, box, byBranch, desk, repoOf, repoRow, seedState } from './helpers/bwn-box.mjs';
import { windowAnswer } from './helpers/bwn-answer.mjs';
import { whenOf } from '../src/branch-when.mjs';

const fails = (d, f) => d.say((file, args) => { if (file === 'git' && f(args)) throw Object.assign(new Error('boom'), { code: 128, stderr: 'fatal' }); });
const tagRead = (a) => a.includes('refs/tags/archive');
const archivedOnly = (r) => r.state === 'gone' && r.gone === 'archived' && ['archived', 'archived-commit'].includes(r.when.kind);

test('BWN-T12 s1 R25 archived-only rows are counted apart', async (t) => {
  const x = box(t); x.init('alpha'); x.cut('alpha', 'work/live', 'main', NOW - DAY); x.commit('alpha', 'live', NOW - DAY); x.leave('alpha');
  for (let i = 0; i < 3; i++) x.tagged('alpha', `archive/work/only-${i}`, NOW - (2 + i) * DAY);
  const d = desk(t, x, [repoRow(x)]); await d.read(); const a = await d.window('7'), c = repoOf(a).counts.window, rows = allRows(a);
  assert.equal(rows.filter(archivedOnly).length, 3, 'the three tags are sent'); assert.equal(c.archived, 3);
  assert.equal(c.total, rows.filter((r) => !archivedOnly(r)).length, 'total leaves them out'); assert.equal(c.more, 0);
  const s = windowAnswer().repos[0].counts.window; assert.equal(typeof s.archived, 'number', 'the sample answer has the field too');
});

test('BWN-T12 s2 R26 1,000 rows; the archived-only rows go first', async (t) => {
  const x = box(t); x.init('alpha'); x.bulk('alpha', { heads: Array.from({ length: 990 }, (_, i) => [`work/live-${i}`, NOW - DAY - i * 1000]), tags: Array.from({ length: 30 }, (_, i) => [`archive/work/old-${i}`, NOW - 5 * DAY - i * 1000]) });
  const d = desk(t, x, [repoRow(x)]); await d.read(); const a = await d.window('7'), rows = allRows(a), c = repoOf(a).counts.window;
  assert.equal(rows.length, 1000, 'the cap is 1,000'); assert.equal(rows.filter((r) => r.branch.startsWith('work/live-')).length, 990, 'no live row is cut');
  assert.equal(c.archived, 30, 'archived counts before the cut'); assert.equal(c.more, 0, 'more leaves archived-only rows out'); assert.equal(c.total, rows.filter((r) => !archivedOnly(r)).length);
});

test('BWN-T12 s3 R27 a tag read that failed first, then a good one: old tags are not new', async (t) => {
  const x = box(t); x.init('alpha'); for (let i = 0; i < 5; i++) x.tagged('alpha', `archive/work/old-${i}`, NOW - (60 + i) * DAY);
  const d = desk(t, x, [repoRow(x)]); fails(d, tagRead); await d.read(); assert.equal(d.state().ledger.alpha.tags, null, 'null until a good read');
  d.say(null); await d.read(); assert.deepEqual(allRows(await d.window('today')).filter((r) => r.gone), [], 'nothing archived today');
  assert.deepEqual(Object.values(d.state().ledger.alpha.tags), [0, 0, 0, 0, 0], 'that read wrote 0 for each tag');
});
test('BWN-T12 s3b R27 a damaged tags value reads as null; an old state file with no ledger', async (t) => {
  const x = box(t); x.init('alpha'); for (let i = 0; i < 4; i++) x.tagged('alpha', `archive/work/old-${i}`, NOW - (60 + i) * DAY);
  const d = desk(t, x, [repoRow(x)]); await d.read(); const s = d.state(); s.ledger.alpha.tags = 'damaged'; writeFileSync(join(x.top, 'data', 'branches-state.json'), JSON.stringify(s));
  d.restart(); assert.deepEqual(allRows(await d.window('today', {}, '&peek=1')).filter((r) => r.gone), [], 'peek');
  await d.read(); assert.deepEqual(allRows(await d.window('today')).filter((r) => r.gone), [], 'a damaged value: not new');
  const y = box(t); y.init('alpha'); for (let i = 0; i < 4; i++) y.tagged('alpha', `archive/work/old-${i}`, NOW - (60 + i) * DAY); seedState(y, { merged: {} });
  const e = desk(t, y, [repoRow(y)]); await e.read(); assert.deepEqual(allRows(await e.window('today')).filter((r) => r.gone), [], 'an old file with no ledger');
  // a ledger with refs but no tags key (the shape of before)
  const s2 = e.state(); delete s2.ledger.alpha.tags; writeFileSync(join(y.top, 'data', 'branches-state.json'), JSON.stringify(s2)); e.restart(); await e.read();
  assert.deepEqual(allRows(await e.window('today')).filter((r) => r.gone), [], 'a ledger with no tags key');
});

test('BWN-T12 s4 R28 no gone row before a good git read', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/again', 'main', NOW - 2 * DAY); const s = x.commit('alpha', 'again', NOW - 2 * DAY); x.leave('alpha'); x.push('alpha', ['main', 'work/again'], NOW - 2 * DAY);
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha' })], { prs: { alpha: [{ number: 4, branch: 'work/again', head: s, state: 'closed', closedAt: NOW - DAY }] } }); await d.read();
  d.restart(); const gone = (a) => allRows(a).filter((r) => r.state === 'gone' || r.gone);
  assert.deepEqual(gone(await d.window('7', {}, '&peek=1')), [], 'a restarted desk, owner'); assert.deepEqual(gone(await d.window('7', GUEST, '&peek=1')), [], 'and a guest');
  renameSync(join(x.top, 'alpha'), join(x.top, 'away')); d.restart(); await d.read(); await d.read(); assert.deepEqual(gone(await d.window('7')), [], 'the folder is missing');
});

test('BWN-T12 s5 W1 another remote address is a new baseline: no deletion', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); for (const b of ['work/a', 'work/b']) { x.cut('alpha', b, 'main', NOW - 2 * DAY); x.commit('alpha', b, NOW - 2 * DAY); x.leave('alpha'); }
  x.push('alpha', ['main', 'work/a', 'work/b']); const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh' })]); await d.read(); await d.read();
  for (const b of ['work/a', 'work/b']) x.git('alpha', ['branch', '-q', '-D', b]); x.git('alpha', ['update-ref', '-d', 'refs/remotes/gh/work/a']); x.git('alpha', ['update-ref', '-d', 'refs/remotes/gh/work/b']);
  execFileSync('git', ['init', '-q', '--bare', join(x.top, 'other.git')]); x.git('alpha', ['push', '-q', join(x.top, 'other.git'), 'main']); x.git('alpha', ['remote', 'set-url', 'gh', join(x.top, 'other.git')]);
  await d.read(); await d.read(); await d.read(); assert.deepEqual(Object.keys(d.state().ledger.alpha.gone), [], 'nothing recorded as deleted'); assert.deepEqual(allRows(await d.window('7')).filter((r) => r.gone), []);
});

test('BWN-T12 s6 W2 heads unknown: a merged branch with a tracking ref is not gone', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/m', 'main', NOW - 3 * DAY); const s = x.commit('alpha', 'm', NOW - 3 * DAY); x.leave('alpha'); x.push('alpha', ['main', 'work/m'], NOW - 3 * DAY); x.git('alpha', ['branch', '-q', '-D', 'work/m']);
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha' })], { prs: { alpha: [{ number: 5, branch: 'work/m', head: s, state: 'merged', mergedAt: NOW - 2 * DAY }] } });
  fails(d, (a) => a[0] === 'ls-remote'); await d.read(); await d.read(); const r = byBranch(await d.window('7'), 'work/m'); assert.equal(r.length, 1); assert.equal(r[0].gone, null, 'its tracking ref still stands');
});

test('BWN-T12 s7 W3 a stale tracking ref does not hide a tag as a copy', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/lost', 'main', NOW - 2 * DAY); x.commit('alpha', 'lost', NOW - 2 * DAY); x.leave('alpha'); x.push('alpha', ['main', 'work/lost'], NOW - 2 * DAY);
  x.tag('alpha', 'archive/work/lost-round2', 'work/lost', { annotated: true, at: NOW - DAY }); x.git('alpha', ['branch', '-q', '-D', 'work/lost']); execFileSync('git', ['update-ref', '-d', 'refs/heads/work/lost'], { cwd: join(x.top, 'alpha.git') });
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh' })]); await d.read(); await d.read(); assert.equal(byBranch(await d.window('all'), 'work/lost-round2').length, 1, 'the tag is a row');
});

test('BWN-T12 s8 W4 two tags, one shown name: the newer dates the row', async (t) => {
  const x = box(t); x.init('alpha'); x.tagged('alpha', 'archive/2026-12-28/spike', NOW - 2 * DAY); x.tagged('alpha', 'archive/spike', NOW - 40 * DAY);
  const d = desk(t, x, [repoRow(x)]); await d.read(); const r = byBranch(await d.window('all'), 'spike'); assert.equal(r.length, 1); assert.equal(r[0].when.at, NOW - 2 * DAY);
  assert.equal(byBranch(await d.window('7'), 'spike').length, 1, 'in the last 7 days');
});

test('BWN-T12 s9 W5 an event more than a day ahead is ignored', async (t) => {
  assert.deepEqual(whenOf({ live: true, now: NOW, commit: NOW + 900 * DAY, created: NOW - 9 * DAY }), { at: NOW - 9 * DAY, kind: 'created' });
  assert.deepEqual(whenOf({ live: true, now: NOW, commit: NOW + 900 * DAY }), { at: null, kind: null });
  assert.deepEqual(whenOf({ live: true, now: NOW, commit: NOW + H }), { at: NOW + H, kind: 'commit' }, 'a little skew is allowed');
  const x = box(t); x.init('alpha'); x.cut('alpha', 'work/future', 'main', NOW - 9 * DAY); x.commit('alpha', 'f', NOW + 900 * DAY); x.leave('alpha');
  const d = desk(t, x, [repoRow(x)]); await d.read(); assert.deepEqual(byBranch(await d.window('today'), 'work/future'), [], 'not in today'); const r = byBranch(await d.window('all'), 'work/future')[0];
  assert.ok(r.when.at === null || r.when.at <= NOW + DAY, 'no date from the future');
});

test('BWN-T12 s10 W6 a guest gets all complete merged rows, each id once', async (t) => {
  const x = box(t); x.init('alpha'); for (let i = 0; i < 14; i++) { const b = `feature/m${i}`; x.cut('alpha', b, 'main', NOW - 5 * DAY); x.commit('alpha', b, NOW - 5 * DAY + i * 1000); x.leave('alpha'); x.git('alpha', ['checkout', '-q', 'main']); x.git('alpha', ['merge', '-q', '--no-ff', '-m', `merge ${b}`, b], NOW - 4 * DAY + i * 1000); }
  x.leave('alpha'); const d = desk(t, x, [repoRow(x, 'alpha', { private: false })]); await d.read();
  const merged = (a) => allRows(a).filter((r) => r.state === 'merged' && r.branch.startsWith('feature/m')), g = merged(await d.window('7', GUEST)), o = merged(await d.window('7'));
  assert.equal(o.length, 14); assert.equal(g.length, 14, 'the guest has them all'); assert.equal(new Set(g.map((r) => r.id)).size, 14);
});

// BWN-T12 s11 N1 a new baseline (another folder) starts its tags from null: the old tags of the new folder are not "archived today".
// BWN-T12 s12 N2 between the git read and the first build nothing is called gone, and that early answer is not kept.
// BWN-T12 s13 N3 heads unknown: no gone row from a closed pull request or a merge into another base.
// BWN-T12 s14 N4 a token or user name in the remote address is not part of the ledger key; the scp form is stable too.
test('BWN-T12 s11 N1 another folder under one name: its old tags stay old', async (t) => {
  const x = box(t); x.init('alpha'); x.init('beta'); x.tagged('alpha', 'archive/work/a', NOW - 60 * DAY); for (let i = 0; i < 3; i++) x.tagged('beta', `archive/work/old-${i}`, NOW - (80 + i) * DAY);
  const d = desk(t, x, [repoRow(x)]); await d.read(); d.restart([{ ...repoRow(x, 'beta'), name: 'alpha' }]); await d.read();
  assert.deepEqual(allRows(await d.window('today')).filter((r) => r.gone), [], 'nothing archived today'); assert.deepEqual(Object.values(d.state().ledger.alpha.tags), [0, 0, 0]);
});

test('BWN-T12 s12 N2 an answer before the first build has no gone row and is not kept', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/again', 'main', NOW - 2 * DAY); x.commit('alpha', 'again', NOW - 2 * DAY); x.leave('alpha'); x.push('alpha', ['main', 'work/again'], NOW - 2 * DAY);
  x.tag('alpha', 'archive/work/again-1229', 'work/again');
  const row = repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha', deploy: { kind: 'head', dir: join(x.top, 'alpha'), from: 'main' } }); const d = desk(t, x, [row]); await d.read();
  d.restart(); let got = null; d.say((file, args) => { if (file === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD' && !got) got = (async () => { await new Promise((r) => setImmediate(r)); return d.window('all', {}, '&peek=1'); })(); });
  await d.read(0 + MIN); const early = allRows(await got); assert.deepEqual(early.filter((r) => r.gone || r.state === 'gone'), [], 'no gone row early');
  const late = byBranch(await d.window('all', {}, '&peek=1'), 'work/again'); assert.equal(late.length, 1); assert.equal(late[0].gone, null, 'the early answer is not kept; the branch is live');
});

test('BWN-T12 s13 N3 heads unknown: no gone row from a closed or other-base pull request', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/theirs', 'main', NOW - 2 * DAY); const s = x.commit('alpha', 'th', NOW - 2 * DAY); x.leave('alpha'); x.push('alpha', ['main', 'work/theirs']);
  x.git('alpha', ['branch', '-q', '-D', 'work/theirs']); x.git('alpha', ['update-ref', '-d', 'refs/remotes/gh/work/theirs']);
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha' })], { prs: { alpha: [{ number: 4, branch: 'work/theirs', head: s, state: 'closed', closedAt: NOW - DAY }, { number: 5, branch: 'work/theirs2', head: s, state: 'merged', base: 'rel', mergedAt: NOW - DAY }] } });
  fails(d, (a) => a[0] === 'ls-remote'); await d.read(); await d.read(); assert.deepEqual(allRows(await d.window('7')).filter((r) => r.gone || r.state === 'gone'), []);
  execFileSync('git', ['update-ref', '-d', 'refs/heads/work/theirs'], { cwd: join(x.top, 'alpha.git') }); d.say(null); await d.read(30 * MIN); assert.equal(byBranch(await d.window('7'), 'work/theirs').length, 1, 'with the heads known the closed one shows');
});

test('BWN-T12 s14 N4 a token in the remote address is not a new baseline', async (t) => {
  const x = box(t); x.init('alpha'); x.remote('alpha'); x.push('alpha', ['main']); const set = (u) => x.git('alpha', ['remote', 'set-url', 'gh', u]);
  const m = x.sha('alpha', 'main'); // the address is not real: the answer of ls-remote is given
  const key = async (u) => { set(u); const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh' })]); d.say((f, a) => (a[0] === 'ls-remote' ? `${m}\trefs/heads/main\n` : undefined)); await d.read(); return d.state().ledger.alpha.of; };
  const a = await key('https://someone:ghp_FIRSTTOKEN@example.invalid/a.git'), b = await key('https://someone:ghp_ROTATED@example.invalid/a.git'), c = await key('https://example.invalid/a.git'), e = await key('https://example.invalid/other.git');
  assert.equal(a, b, 'a new token'); assert.equal(a, c, 'no user part'); assert.notEqual(a, e, 'another path is another remote');
  assert.equal(await key('git@example.invalid:a/b.git'), await key('deploy@example.invalid:a/b.git'), 'scp form'); assert.doesNotMatch(JSON.stringify(d0(x)), /ghp_/, 'no token in the state file');
});
const d0 = (x) => JSON.parse(readFileSync(join(x.top, 'data', 'branches-state.json'), 'utf8'));
