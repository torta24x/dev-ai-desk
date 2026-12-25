// BRN-T97 [sev:high] Dev Desk T-0246 point 7: a throwaway branch (a CI try) makes no row and no number; the config names the prefixes.
// Owner words: none (a review point of 24 December). New key branches.hidePrefixes, default ["ci-try/", "e2e-try/"]. Real git in a temp folder.
// BRN-T97 s1 by default a ci-try/ and an e2e-try/ branch, here or only on GitHub, is in no row, done row, count, stuck number, folder or list of left out names.
// BRN-T97 s2 the same after its merge, by git or by a pull request with the branch deleted.
// BRN-T97 s3 pin: [] hides none.
// BRN-T97 s4 an entry that is no text or is empty is left out, it does not match all.
// BRN-T97 s5 the proof of a commit that a hidden branch shares stands on the real branch.
// BRN-T97 s6 pin: save/ and backup/ keep their rows: helperPrefixes hides nothing.
// BRN-T97 s7 pin: only the start of the whole name counts, case kept; a real branch at the commit of a hidden one stays.
// BRN-T97 s8 a trunk is never hidden, whatever the prefix.
// BRN-T97 s9 a hidden name ends no line of another branch, also when helperPrefixes does not have it: in the rows and in the events.
// BRN-T97 s10 the default stands in config.example.json, and docs/config.md names the key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBranchEvents } from '../src/branch-events.mjs';
import { rowId } from '../src/branch-stages.mjs';
import { H, gitBox, reader, ticket } from './fixtures/branches/t0246/git-box.mjs';

// One branch per name, cut from main with one commit; that commit was proved 5 h ago and is not pushed, so each is "stuck". Returns name -> tip.
function box(t, names, { remote = true, proved = true } = {}) {
  const x = gitBox(t, 'brn-t97-'); x.init('alpha'); if (remote) x.remote('alpha'); const tip = {};
  for (const n of names) { x.cut('alpha', n); tip[n] = x.commit('alpha', `work of ${n}`, null, 5 * H); if (proved) x.proved(tip[n], 5 * H); }
  x.leave('alpha'); if (remote) x.git('alpha', ['push', '-q', 'gh', 'main']); return { x, tip };
}
const ALPHA = (x, more = {}) => [{ name: 'alpha', dir: join(x.top, 'alpha'), main: 'main', remote: 'gh', proof: true, ...more }];
const names = (r) => r.repo().rows.map((q) => q.branch).filter((b) => b !== 'main').sort();
const noTrace = (r, words = ['ci-try/', 'e2e-try/']) => { for (const v of [r.b.view(), r.b.view({ repo: 'alpha', all: true })]) for (const w of words) assert.ok(!JSON.stringify(v).includes(w), `${w} is nowhere in the answer`); };

test('BRN-T97 s1 by default a try branch is in no row, count, stuck number or folder', async (t) => {
  const long = `ci-try/${'a'.repeat(210)}`, { x } = box(t, ['work/real', 'ci-try/x', 'e2e-try/y', long]);
  x.git('alpha', ['push', '-q', 'gh', 'main:refs/heads/seen', 'ci-try/x:refs/heads/ci-try/far']);
  for (const n of ['ci-try/x', 'work/real']) x.git('alpha', ['worktree', 'add', '-q', join(x.top, 'wt', n.replace('/', '-')), n]);
  const r = reader(x, ALPHA(x)); await r.read();
  const c = r.repo().counts; noTrace(r); assert.deepEqual(names(r), ['seen', 'work/real']);
  assert.equal(r.row('work/real').state, 'stuck', 'the shape of the fixture: such a branch is stuck');
  assert.deepEqual([c.stuck, c.total, c.local, c.githubOnly, c.skipped], [1, 3, 2, 1, 0], 'work/real, main and seen; a hidden name is not a skipped one');
  assert.ok(r.b.shotSource(rowId('alpha', 'work/real')), 'the real one has a folder'); assert.equal(r.b.shotSource(rowId('alpha', 'ci-try/x')), null); assert.equal(r.b.eventSource(rowId('alpha', 'ci-try/x')), null);
});

test('BRN-T97 s2 after a merge: in no row, done row or count', async (t) => {
  const { x, tip } = box(t, ['work/real', 'ci-try/x', 'e2e-try/y'], { proved: false }), sha = (c) => c.repeat(40);
  x.git('alpha', ['checkout', '-q', 'main']); for (const n of Object.keys(tip)) x.git('alpha', ['merge', '-q', '--no-ff', '-m', 'one more in', n]); x.leave('alpha');
  // Two pull requests the desk knows as merged, their branches deleted.
  const kept = (number, branch) => ({ number, base: 'main', mergedAt: Date.now() - H, mergeOid: sha('f'), branch });
  writeFileSync(join(x.top, 'data', 'branches-state.json'), JSON.stringify({ v: 1, seen: {}, merged: { alpha: { [sha('a')]: kept(1, 'work/gone'), [sha('b')]: kept(2, 'ci-try/gone') } } }));
  const r = reader(x, ALPHA(x, { github: 'acme/alpha' })); await r.read(); const v = r.repo();
  assert.deepEqual(names(r), ['work/gone', 'work/real'], 'the real ones are there'); assert.deepEqual(v.done.map((q) => q.branch).sort(), ['work/gone', 'work/real']);
  noTrace(r); assert.deepEqual([v.counts.done, v.counts.waiting, v.counts.hidden.merged, v.counts.merged], [2, 0, 0, 2]);
});

test('BRN-T97 s3 pin: [] hides none', async (t) => {
  const { x } = box(t, ['work/real', 'ci-try/x', 'e2e-try/y']), r = reader(x, ALPHA(x), { hidePrefixes: [] }); await r.read();
  assert.deepEqual(names(r), ['ci-try/x', 'e2e-try/y', 'work/real']); assert.equal(r.repo().counts.stuck, 3);
});

test('BRN-T97 s4 a bad entry is left out and matches nothing', async (t) => {
  const { x } = box(t, ['work/real', 'ci-try/x', '1/one', 'tmp/z']), of = async (hidePrefixes) => { const r = reader(x, ALPHA(x), { hidePrefixes }); await r.read(); return names(r); };
  assert.deepEqual(await of([1, '', null, 'tmp/']), ['1/one', 'ci-try/x', 'work/real'], 'a list of the config takes the place of the default'); assert.deepEqual(await of(['tmp/']), ['1/one', 'ci-try/x', 'work/real']);
});

test('BRN-T97 s5 the proof of the shared commit stands on the real branch', async (t) => {
  const { x, tip } = box(t, ['work/real']); x.git('alpha', ['branch', 'ci-try/x', tip['work/real']]); const r = reader(x, ALPHA(x)); await r.read();
  assert.deepEqual(names(r), ['work/real']); const p = r.row('work/real').cells.proof; assert.deepEqual([p.s, p.tone], ['green', 'good']);
});

test('BRN-T97 s6 pin: save/ and backup/ keep their rows', async (t) => {
  const { x } = box(t, ['save/x', 'backup/x', 'tmp/x']), r = reader(x, ALPHA(x)); await r.read(); assert.deepEqual(names(r), ['backup/x', 'save/x', 'tmp/x']);
});

test('BRN-T97 s7 pin: only the start of the whole name, case kept; a real branch at the same commit stays', async (t) => {
  const { x, tip } = box(t, ['feature/ci-try-x', 'work/ci-try/x', 'CI-TRY/up', 'ci-try-old', 'ci-try/x']); x.git('alpha', ['branch', 'work/twin', tip['ci-try/x']]);
  const r = reader(x, ALPHA(x)); await r.read(); assert.deepEqual(names(r).filter((n) => n !== 'ci-try/x'), ['CI-TRY/up', 'ci-try-old', 'feature/ci-try-x', 'work/ci-try/x', 'work/twin']);
});

test('BRN-T97 s8 a trunk stays with a prefix that fits its name', async (t) => {
  const { x } = box(t, ['dev', 'draft/one', 'work/real'], { proved: false }), r = reader(x, ALPHA(x, { dev: 'dev' }), { hidePrefixes: ['d', 'm'] }); await r.read();
  assert.deepEqual(r.repo().rows.map((q) => q.branch).sort(), ['dev', 'main', 'work/real'], 'draft/one goes, dev and main stay');
});

test('BRN-T97 s9 a hidden name ends no line, also when helperPrefixes does not have it', async (t) => {
  const { x } = box(t, []), tickets = [1, 2, 3].map((n) => ticket(`T-090${n}`));
  x.cut('alpha', 'work/a'); x.commit('alpha', 'T-0901 one'); x.git('alpha', ['branch', 'ci-try/a']); x.commit('alpha', 'T-0902 two'); x.git('alpha', ['branch', 'e2e-try/a']); x.commit('alpha', 'T-0903 three'); x.leave('alpha');
  rmSync(x.log('alpha', 'work/a')); // no record of the cut: then only the ends of other branches can end the line
  const said = async (more) => {
    const r = reader(x, ALPHA(x), { tickets, ...more }); await r.read(); const id = r.row('work/a').id;
    const e = await openBranchEvents({ branches: r.b, config: { branches: more }, home: join(x.top, 'home'), env: x.env }).events(id);
    return [r.row('work/a').features, e.events.filter((q) => q.kind === 'commit').length, r.row('work/a').trail.git.filter(([k]) => k === 'commit').length];
  };
  const all = [['T-0903', 'T-0902', 'T-0901'], 3, 3];
  assert.deepEqual(await said({}), all, 'the default'); assert.deepEqual(await said({ helperPrefixes: [] }), all, 'hidden, and not in helperPrefixes');
  assert.deepEqual(await said({ hidePrefixes: [] }), all, 'e2e-try/ is in the default of helperPrefixes too');
  assert.deepEqual(await said({ helperPrefixes: [], hidePrefixes: [] }), [['T-0903'], 1, 1], 'neither: every branch ends the line, as before');
});

test('BRN-T97 s9b the place of the cut is not told by the name of a hidden branch', async (t) => {
  const { x } = box(t, []); x.cut('alpha', 'e2e-try/base'); x.commit('alpha', 'one'); x.git('alpha', ['checkout', '-q', '--detach']); x.git('alpha', ['checkout', '-q', '-b', 'work/up']); x.commit('alpha', 'two');
  x.git('alpha', ['checkout', '-q', 'e2e-try/base']); x.commit('alpha', 'three'); x.leave('alpha');
  const cut = async (more) => { const r = reader(x, ALPHA(x), more); await r.read(); const e = await openBranchEvents({ branches: r.b, config: { branches: more }, home: join(x.top, 'home'), env: x.env }).events(rowId('alpha', 'work/up')); return e.events.find((q) => q.kind === 'cut').note; };
  assert.equal(await cut({ helperPrefixes: [], hidePrefixes: [] }), 'cut from e2e-try/base', 'the shape of the fixture');
  assert.equal(await cut({ helperPrefixes: [] }), 'cut from another branch');
});

test('BRN-T97 s10 the example and the docs have the key', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), b = JSON.parse(read('config.example.json')).branches;
  assert.deepEqual(b.hidePrefixes, ['ci-try/', 'e2e-try/']); assert.deepEqual(b.helperPrefixes.toSorted(), ['backup/', 'ci-try/', 'e2e-try/', 'tmp/']);
  assert.match(read('docs/config.md'), /^\| hidePrefixes \|/m);
});
