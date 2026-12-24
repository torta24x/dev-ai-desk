// BRN-T79 [sev:high] Dev Desk T-0236: every branch owes a visual: which pictures, how many, and when nothing may be said. On real git, with commits that have real files.
// Owner words (2026-12-24, verbatim): "in all feature branches, make it very mandate to have screenshots. Until it is non-UI change or new feature doesn't require UI, it's more about database logic change. In that case, share the old and new logic in good flowchart, but it has to have some kind of visual understanding in screenshots"
// Still in force (2026-12-22): "make it mandate to take ss of feature build for current and future branches , the ss count can be based on no of feature"
// BRN-T79 s1 ci, docs, prune, live/, integ/ and plain names owe pictures; only merged, base and no-commit rows do not.
// BRN-T79 s2 a screen change owes one screenshot for each feature, fix or design ticket.
// BRN-T79 s3 no screen change owes a flowchart and a result picture; plain ones count for nothing there.
// BRN-T79 s4 both kinds of file: screenshots only, a flowchart does not stand in for them.
// BRN-T79 s5 no net change (empty commits, merges alone): asked by its kind, and the other full set counts too.
// BRN-T79 s6 only the branch's own commits count: not those of the branch below it, of the base or of a branch it took in.
// BRN-T79 s7 a git read that failed or did not come yet is "not known", never "missing"; later the last answer holds.
// BRN-T79 s8 no path of a changed file leaves the reader. s9 the number of git calls does not grow with the branches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { branchesRoute } from '../src/branches-api.mjs';
import { shotsOf } from '../src/branch-stages.mjs';
import { deskOn, gitBox, H, MIN, png, ticket } from './brn-visual-box.mjs';

const RULE = { 'src/rule.mjs': 'export const x = 2;\n' }; const LOOK = { 'public/page.css': 'b{}\n' }; const FLOW = 't0001-rule-flowchart-old-vs-new.png'; const RESULT = 't0001-rule-test-results.png';
const pick = (s) => s && { need: s.need, have: s.have, state: s.state, want: s.want, lack: s.lack };
const LOGIC = (have, lack) => ({ need: 2, have, state: lack.length ? 'missing' : 'ok', want: 'logic', lack }); const SCREENS = (need, have) => ({ need, have, state: have >= need ? 'ok' : 'missing', want: 'screens', lack: have >= need ? [] : ['screenshot'] });
const NONE = { need: 0, have: 0, state: 'none_needed', want: null, lack: [] }; const UNKNOWN = { ...NONE, state: 'unknown' };

test('BRN-T79 s1 no kind is let off: ci, docs, prune, live, integ and a plain name owe the flowchart and the result; merged, base and empty ones owe nothing', async (t) => {
  const g = gitBox(t); const owe = { 'work/ci-speed': { '.github/workflows/x.yml': 'a\n' }, 'work/docs-tidy': { 'docs/a.md': 'b\n' }, 'work/prune-old-code': { 'src/start.mjs': null }, 'live/reading-room': RULE, 'integ/all': RULE, 'plain-name': RULE, 'work/feature-of-rules': RULE };
  for (const [name, files] of Object.entries(owe)) g.branch(name, [['a', files]]); g.branch('work/landed', [['a page', LOOK]]); g.branch('work/empty'); g.merge('main', 'work/landed'); g.tree(...Object.keys(owe), 'work/landed', 'work/empty'); deskOn(t, g); await g.read();
  const kinds = Object.keys(owe).map((n) => g.row(n).kind); assert.deepEqual(kinds, ['ci', 'docs', 'docs', 'other', 'other', 'other', 'feature'], 'the kinds are there');
  for (const n of Object.keys(owe)) assert.deepEqual([n, pick(g.shots(n))], [n, LOGIC(0, ['flowchart', 'result'])]);
  assert.deepEqual([g.row('work/landed').state, g.row('work/empty').state], ['merged', 'nocommits']); for (const n of ['work/landed', 'work/empty', 'main']) assert.deepEqual([n, pick(g.shots(n))], [n, NONE]);
});
test('BRN-T79 s2 a screen change owes one screenshot for each feature, fix or design ticket, at least one, whatever its kind', async (t) => {
  const g = gitBox(t); const tickets = [ticket('0901', 'Feature'), ticket('0902', 'Bug'), ticket('0903', 'Design'), ticket('0904', 'Docs')];
  g.branch('work/t-0901-page', [['T-0902: a rule', RULE], ['T-0903 and T-0904: a look', LOOK]]); g.branch('work/docs-look', [['a', LOOK]]); g.branch('fix/gone-page', [['a', { 'public/look.css': null }]]); g.tree('work/t-0901-page', 'work/docs-look', 'fix/gone-page'); deskOn(t, g, { tickets });
  g.put('work/t-0901-page', 'one.png'); g.put('work/t-0901-page', 'two.png'); g.put('work/docs-look', 'one.png'); await g.read();
  assert.deepEqual(pick(g.shots('work/t-0901-page')), SCREENS(3, 2)); assert.deepEqual(pick(g.shots('work/docs-look')), SCREENS(1, 1), 'a docs branch that changes a screen'); assert.deepEqual(pick(g.shots('fix/gone-page')), SCREENS(1, 0), 'a deleted screen file is a change of a screen');
  g.put('work/t-0901-page', 'three.png'); await g.later(6 * MIN); assert.deepEqual(pick(g.shots('work/t-0901-page')), SCREENS(3, 3));
});
test('BRN-T79 s3 no screen change: a flowchart and a result, the answer names the one that is not there; tickets and plain screenshots change nothing', async (t) => {
  const g = gitBox(t); const names = ['work/t-0901-none', 'work/t-0901-plain', 'work/t-0901-flow', 'work/t-0901-result', 'work/t-0901-both', 'work/only-e2e']; for (const n of names) g.branch(n, [[`T-0902 ${n}`, n === 'work/only-e2e' ? { 'e2e/page.html': 'a\n', 'src/__tests__/look.tsx': 'a\n' } : { [`src/${n.slice(-6)}.mjs`]: 'a\n' }]]);
  g.tree(...names); deskOn(t, g, { tickets: [ticket('0901', 'Feature'), ticket('0902', 'Feature')] }); for (let i = 0; i < 4; i++) g.put('work/t-0901-plain', `page-${i}.png`); g.put('work/t-0901-flow', FLOW); g.put('work/t-0901-flow', 'page.png'); g.put('work/t-0901-result', RESULT); g.put('work/t-0901-both', FLOW); g.put('work/t-0901-both', RESULT); await g.read();
  const want = [LOGIC(0, ['flowchart', 'result']), LOGIC(0, ['flowchart', 'result']), LOGIC(1, ['result']), LOGIC(1, ['flowchart']), LOGIC(2, []), LOGIC(0, ['flowchart', 'result'])]; names.forEach((n, i) => assert.deepEqual([n, pick(g.shots(n))], [n, want[i]]));
});
test('BRN-T79 s3 a picture that does not count for its size, its age or its name leaves the branch missing', async (t) => {
  const g = gitBox(t); const names = ['work/narrow', 'work/older', 'work/red-name']; for (const n of names) { g.branch(n, [['a', RULE]]); } g.tree(...names); deskOn(t, g);
  g.put('work/narrow', FLOW, { buf: png(1280, 800) }); g.put('work/older', FLOW, { at: Date.now() - 12 * H }); g.put('work/red-name', 'result-red-green.png'); for (const n of ['work/narrow', 'work/older']) g.put(n, RESULT); g.put('work/red-name', FLOW); await g.read();
  assert.deepEqual(names.map((n) => pick(g.shots(n))), [LOGIC(1, ['flowchart']), LOGIC(1, ['flowchart']), LOGIC(1, ['result'])]);
});
test('BRN-T79 s3 no worktree here or screenshots off: what is owed is known, what is there is not, so nothing is missing; a search cut short proves nothing', async (t) => {
  const g = gitBox(t); g.branch('work/away', [['a', RULE]]); g.branch('work/away-look', [['a', LOOK]]); deskOn(t, g); await g.read(); assert.deepEqual(pick(g.shots('work/away')), { need: 2, have: 0, state: 'unknown', want: 'logic', lack: [] }); assert.deepEqual(pick(g.shots('work/away-look')), { need: 1, have: 0, state: 'unknown', want: 'screens', lack: [] });
  const off = gitBox(t); off.branch('work/a', [['a', RULE]]); off.tree('work/a'); deskOn(t, off, { shots: { roots: [] } }); await off.read(); assert.equal(off.shots('work/a').state, 'unknown');
  const ask = shotsOf({ need: 2, want: 'logic' }); const by = (c) => { const s = shotsOf(ask, { have: 0, cut: false, flow: false, result: false, ...c }); return [s.state, s.have, s.lack]; }; assert.deepEqual([by({ cut: true, flow: true }).slice(0, 1), by({ cut: true, flow: true })[2], by({ cut: true, flow: true, result: true }), by({ have: 20, flow: true })], [['unknown'], [], ['ok', 2, []], ['missing', 1, ['result']]]);
  assert.deepEqual([shotsOf(2, { have: 1, cut: false }), shotsOf(2, { have: 3, cut: false })].map((s) => [s.need, s.have, s.state, s.want]), [[2, 1, 'missing', 'screens'], [2, 3, 'ok', 'screens']], 'a number is still a count of screenshots');
});
test('BRN-T79 s4 a branch with both kinds of file owes screenshots only: a flowchart and a result do not stand in for them, and are not asked for', async (t) => {
  const g = gitBox(t); for (const n of ['work/both-a', 'work/both-b', 'work/both-c']) g.branch(n, [['a rule', RULE], ['a look', LOOK], ['a rule again', { 'src/two.mjs': n }]]); g.branch('work/one-commit', [['all', { ...RULE, ...LOOK, 'docs/z.md': 'z\n' }]]); g.tree('work/both-a', 'work/both-b', 'work/both-c', 'work/one-commit'); deskOn(t, g);
  g.put('work/both-a', FLOW); g.put('work/both-a', RESULT); g.put('work/both-b', 'page.png'); await g.read(); assert.deepEqual(['work/both-a', 'work/both-b', 'work/both-c', 'work/one-commit'].map((n) => pick(g.shots(n))), [SCREENS(1, 0), SCREENS(1, 1), SCREENS(1, 0), SCREENS(1, 0)]);
});
test('BRN-T79 s5 no net change: the kind says which set, the other set counts when it is full', async (t) => {
  const g = gitBox(t); const feature = ['bare', 'plain', 'flow', 'flowres'].map((x) => `work/${x}`); const ci = ['bare', 'plain', 'flow', 'flowres'].map((x) => `work/ci-${x}`); for (const n of [...feature, ...ci]) g.branch(n, [['empty', {}]]);
  g.branch('work/side', [['a', LOOK]]); g.branch('work/merges-alone'); g.merge('work/merges-alone', 'work/side'); g.tree(...feature, ...ci, 'work/merges-alone'); deskOn(t, g); for (const p of ['work/', 'work/ci-']) { g.put(`${p}plain`, 'page.png'); g.put(`${p}flow`, FLOW); g.put(`${p}flowres`, FLOW); g.put(`${p}flowres`, RESULT); } await g.read();
  assert.deepEqual(feature.map((n) => pick(g.shots(n))), [SCREENS(1, 0), SCREENS(1, 1), SCREENS(1, 0), LOGIC(2, [])]); assert.deepEqual(ci.map((n) => pick(g.shots(n))), [LOGIC(0, ['flowchart', 'result']), SCREENS(1, 1), LOGIC(1, ['result']), LOGIC(2, [])]);
  assert.deepEqual([g.shots('work/bare').alt, g.shots('work/ci-bare').alt], [2, 1], 'the size of the other set'); assert.deepEqual(pick(g.shots('work/merges-alone')), SCREENS(1, 0), 'a merge lists no file of its own');
});
test('BRN-T79 s6 a rule branch on top of a screen branch, one that took in the base or a sibling with a screen, are rule branches', async (t) => {
  const g = gitBox(t); g.branch('work/page', [['a page', LOOK]]); g.branch('work/on-top', [['a rule', RULE]], 'work/page'); g.branch('work/took-base', [['a rule', { 'src/b.mjs': 'b\n' }]]); g.branch('work/took-side', [['a rule', { 'src/c.mjs': 'c\n' }]]); g.on('main', () => g.commit('a page on the base', { 'src/App.tsx': 'x\n' })); g.merge('work/took-base', 'main'); g.merge('work/took-side', 'work/page');
  const names = ['work/on-top', 'work/took-base', 'work/took-side']; g.tree('work/page', ...names); deskOn(t, g); for (const n of names) { g.put(n, FLOW); g.put(n, RESULT); } await g.read();
  for (const n of names) assert.deepEqual([n, pick(g.shots(n))], [n, LOGIC(2, [])]); assert.deepEqual(pick(g.shots('work/page')), SCREENS(1, 0), 'the one below still owes its own');
});
const down = (args) => (args.includes('--name-only') ? Object.assign(new Error('git'), { code: 128, stderr: 'fatal: made up' }) : null);
test('BRN-T79 s7 the read fails from the start: nothing is asked and nothing is missing; the next good read says it', async (t) => {
  for (const fail of [down, (a) => (a.includes('--name-only') ? Object.assign(new Error('late'), { killed: true, signal: 'SIGKILL' }) : null)]) {
    const g = gitBox(t); const names = ['work/rule', 'work/page', 'work/empties', 'work/ci-a']; g.branch(names[0], [['a', RULE]]); g.branch(names[1], [['a', LOOK]]); g.branch(names[2], [['a', {}]]); g.branch(names[3], [['a', RULE]]); g.branch('work/landed', [['a', { 'src/l.mjs': 'l\n' }]]); g.merge('main', 'work/landed'); g.tree(...names); deskOn(t, g); g.fail = fail; await g.read();
    assert.ok(g.nameCalls() >= 1, 'it was asked for'); for (const n of names) assert.deepEqual([n, pick(g.shots(n))], [n, UNKNOWN]); assert.deepEqual(pick(g.shots('main')), NONE, 'the base owes nothing in any case'); assert.deepEqual(pick(g.shots('work/landed')), NONE); assert.equal(g.view().repos[0].read.git.ok, false, 'the page says that git was not read in full');
    g.fail = () => null; await g.later(6 * MIN); assert.deepEqual(names.map((n) => pick(g.shots(n))), [LOGIC(0, ['flowchart', 'result']), SCREENS(1, 0), SCREENS(1, 0), LOGIC(0, ['flowchart', 'result'])]);
  }
});
test('BRN-T79 s7 it fails later: what is known of a commit holds, a new commit is not guessed, a known screen file stays one', async (t) => {
  const g = gitBox(t); g.branch('work/rule', [['a', RULE]]); g.branch('work/rule-goes-on', [['a', { 'src/r.mjs': 'r\n' }]]); g.branch('work/page', [['a', LOOK]]); g.tree('work/rule', 'work/rule-goes-on', 'work/page'); deskOn(t, g); await g.read(); g.fail = down;
  g.commit('more', { 'src/x.mjs': 'x\n' }, Date.now() - H, g.folder('work/rule-goes-on')); g.commit('more', { 'src/y.mjs': 'x\n' }, Date.now() - H, g.folder('work/page')); g.branch('work/new', [['a', { 'src/z.mjs': 'x\n' }]]); g.tree('work/new'); await g.later(6 * MIN);
  assert.deepEqual(pick(g.shots('work/rule')), LOGIC(0, ['flowchart', 'result']), 'the last answer'); assert.deepEqual(pick(g.shots('work/rule-goes-on')), UNKNOWN, 'its new commit could be a screen'); assert.deepEqual(pick(g.shots('work/page')), SCREENS(1, 0)); assert.deepEqual(pick(g.shots('work/new')), UNKNOWN);
  g.fail = () => null; await g.later(6 * MIN); assert.deepEqual(['work/rule-goes-on', 'work/new'].map((n) => pick(g.shots(n))), [LOGIC(0, ['flowchart', 'result']), LOGIC(0, ['flowchart', 'result'])]);
});
test('BRN-T79 s7 a branch that is only on GitHub, with a commit this copy does not have, is asked nothing', async (t) => {
  const g = gitBox(t); const far = join(g.top, 'far.git'); g.git(['init', '-q', '--bare', far]); g.git(['remote', 'add', 'gh', far]); g.git(['push', '-q', 'gh', 'main']); const other = join(g.top, 'other'); execFileSync('git', ['clone', '-q', far, other, '-b', 'main'], { env: g.env, stdio: 'ignore' }); g.git(['checkout', '-q', '-b', 'work/far'], g.began, other); g.commit('a page', LOOK, g.began, other); g.git(['push', '-q', 'origin', 'work/far'], g.began, other);
  deskOn(t, g, { repo: { remote: 'gh', main: 'gh/main' } }); await g.read(); assert.deepEqual(pick(g.shots('work/far')), UNKNOWN);
});
test('BRN-T79 s8 no path of a changed file, and no mark of the reader, is in the answer, the route, the kept file or the console', async (t) => {
  const g = gitBox(t); g.branch('work/rule', [['a', { 'src/zz-planted-rule.mjs': 'a\n' }]]); g.branch('work/page', [['a', { 'public/zz-planted-page.css': 'a\n' }]]); g.branch('work/empties', [['a', {}]]); g.branch('work/later', [['a', { 'src/zz-planted-later.mjs': 'a\n' }]]); g.tree('work/rule', 'work/page', 'work/empties'); deskOn(t, g); await g.read();
  const look = async (when) => { const file = join(g.top, 'data', 'branches-state.json'); const route = await branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams({ repo: 'alpha', all: '1' }), branches: g.b, isOwner: true }); assert.equal(route.status, 200); assert.ok(existsSync(file), 'the kept file is there'); for (const [what, text] of Object.entries({ view: JSON.stringify(g.view()), route: JSON.stringify(route), kept: readFileSync(file, 'utf8'), console: g.said.join('\n') })) assert.doesNotMatch(text, /zz-planted/, `${when}: ${what}`); };
  await look('good'); for (const r of g.view().repos[0].rows) { assert.ok(!('screen' in r), 'no screen on the row'); assert.deepEqual(Object.keys(r.shots).filter((k) => !['need', 'have', 'state', 'want', 'lack', 'alt'].includes(k)), [], r.branch); } assert.equal('alt' in g.shots('work/rule'), false, 'alt only without a net change'); assert.equal(g.nameCalls(), 1, 'the names were read');
  g.fail = down; g.git(['branch', 'work/again', 'work/later']); await g.later(2 * MIN); await look('failed');
});
test('BRN-T79 s9 as many git calls for 40 branches as for 4, one of them for the names, and none of those in a quiet round', async (t) => {
  const cost = async (n) => { const g = gitBox(t); for (let i = 0; i < n; i++) g.branch(`work/b-${i}`, [['a', i % 2 ? { [`src/${i}.mjs`]: 'a\n' } : { [`public/${i}.css`]: 'a\n' }]]); deskOn(t, g); await g.read(); const first = g.b.calls(); assert.equal(g.nameCalls(), 1, `${n} branches: one call for the names`); assert.deepEqual([g.shots('work/b-0').want, g.shots('work/b-1').want], ['screens', 'logic']); await g.later(2 * MIN); assert.equal(g.nameCalls(), 1, 'nothing changed, nothing asked'); return first; };
  assert.equal(await cost(4), await cost(40));
});
