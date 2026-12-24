// BRN-T80 [sev:high] Dev Desk T-0236: what a screen change is: which paths count, and how the changed files of all own commits are read from real git in one call.
// Owner words (2026-12-24, verbatim): "in all feature branches, make it very mandate to have screenshots. Until it is non-UI change or new feature doesn't require UI, it's more about database logic change. In that case, share the old and new logic in good flowchart, but it has to have some kind of visual understanding in screenshots"
// BRN-T80 s1 the paths that are a screen and the ones that only look like it.
// BRN-T80 s2 the project's own list `screens` adds folders and never takes one away; a bad entry changes nothing.
// BRN-T80 s3 real git output: names with spaces, quotes, a newline and letters outside ASCII, a rename, a merge, an empty commit.
// BRN-T80 s4 only a map of commits comes out; a broken record is dropped, never thrown on; a bad base is never asked.
// BRN-T80 s5 on a screen branch a picture with "result" in its name is a screenshot too (lead's ruling after the review); a flowchart is not, and a branch with no screen change is counted as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rd from '../src/branch-read.mjs';
import { deskOn, gitBox, ticket } from './brn-visual-box.mjs';

test('BRN-T80 s1 a screen: pages, styles, drawings, and scripts of a public folder', () => {
  for (const p of ['apps/web/src/App.tsx', 'src/a.jsx', 'public/page.css', 'a/b.scss', 'index.html', 'logo.svg', 'a.vue', 'a.svelte', 'src/LOOK.CSS', 'src/App.TSX', 'public/branches.js', 'public/branch-dial.mjs', 'apps/web/public/sw.js', 'src/latest/a.tsx', 'src/contest.tsx', 'src/testing-room/a.css', 'my docs/a page.tsx', 'src/a "b".css']) assert.equal(rd.screenPath(p), true, p);
});
test('BRN-T80 s1 no screen: server code, tests, docs, examples, built files, folders with a dot, and names that only look like one', () => {
  for (const p of ['src/rule.mjs', 'src/rule.ts', 'src/route.js', 'db/0113_add.sql', 'README.md', 'public/data.json', 'public/ANATOMY-LICENSE.txt', 'src/public.js', 'republic/a.js', 'public-api/a.js', 'src/tsx', 'src/a.tsx.md', 'src/css/rule.ts',
    'src/__tests__/a.tsx', 'test/a.html', 'apps/web/tests/a.css', 'e2e/a.css', 'docs/a.html', 'examples/a.tsx', 'dist/public/a.js', 'docs/public/a.js', 'src/App.test.tsx', 'src/App.spec.tsx', 'public/a.test.mjs', '.github/a.html', '.claude/skills/round-report/template.html', 'apps/web/.cache/a.css', '']) assert.equal(rd.screenPath(p), false, p);
});
test('BRN-T80 s2 `screens` of the project adds what starts with an entry; tests in it stay out; the rest of the rule holds', () => {
  const more = ['config/look/', 'theme.json']; for (const p of ['config/look/a.json', 'config/look/deep/a.ts', 'theme.json', 'src/a.css']) assert.equal(rd.screenPath(p, more), true, p); for (const p of ['config/a.json', 'src/config/look/a.json', 'config/look/__tests__/a.ts', 'src/a.ts']) assert.equal(rd.screenPath(p, more), false, p); assert.equal(rd.screenPath('config/look/a.json'), false, 'not without the key');
});
test('BRN-T80 s2 the key works from the config to the row, and a bad value makes no branch a screen branch', async (t) => {
  const g = gitBox(t); g.branch('work/look', [['a', { 'config/look/a.json': '{}\n' }]]); g.branch('work/rule', [['a', { 'src/rule.mjs': '1\n' }]]);
  const want = async (screens) => { deskOn(t, g, { repo: { screens } }); await g.read(); return ['work/look', 'work/rule'].map((n) => g.shots(n).want); };
  assert.deepEqual(await want(['config/look/']), ['screens', 'logic']); assert.deepEqual(await want(undefined), ['logic', 'logic']);
  for (const bad of ['config/', [''], [42, null], ['../alpha/src/', '/src/'], ['src/../src/'], [`src/${'a'.repeat(200)}`], { 0: 'src/' }]) assert.deepEqual(await want(bad), ['logic', 'logic'], JSON.stringify(bad).slice(0, 40));
  assert.ok(g.ran.every((a) => !a.some((x) => String(x).includes('config/look'))), 'the key never reaches git');
});

async function read(t, make, isScreen = (p) => rd.screenPath(p)) {
  const g = gitBox(t); const ids = make(g); const seen = []; const args = []; let out = ''; const run = rd.makeRun(); const at = { dir: g.dir, env: rd.childEnv(g.env, g.env.HOME), run: async (f, a, o) => { args.push(a); out = await run(f, a, o); return out; } }; const base = g.git(['rev-parse', 'main']); const map = await rd.gitTouched(at, { base, remote: null, isScreen: (p) => { seen.push(p); return isScreen(p); } }); return { g, ids, map, out, args, seen, base };
}
test('BRN-T80 s3 each own commit says no file, files, or a screen, also with names that git would quote or that hold a newline', async (t) => {
  const odd = { space: 'src/a page here.tsx', quote: 'src/say "hi".css', tick: "src/it's.scss", line: 'src/two\nlines.html', first: '\nstarts.svg', letters: 'src/büro-図.tsx', back: 'src/a\\b.css' }; const plain = { space: 'src/a page.tsx here.mjs', line: 'src/x.tsx\nrule.mjs', quote: 'src/x.css"', letters: 'src/büro.ts' };
  const { ids, map, seen } = await read(t, (g) => { const v = {}; for (const [k, f] of Object.entries(odd)) [v[`odd ${k}`]] = g.branch(`work/odd-${k}`, [['a', { [f]: 'a\n' }]]); for (const [k, f] of Object.entries(plain)) [v[`plain ${k}`]] = g.branch(`work/plain-${k}`, [['a', { [f]: 'a\n' }]]); [v.last] = g.branch('work/last', [['a', { 'a.md': 'a\n', 'b.md': 'a\n', 'z.css': 'a\n' }]]); return v; });
  for (const [k, id] of Object.entries(ids)) assert.deepEqual([k, map.get(id)], [k, k.startsWith('plain') ? 1 : 2]); for (const f of [...Object.values(odd), ...Object.values(plain)]) if (!f.startsWith('\n')) assert.ok(seen.includes(f), `whole and as it is: ${JSON.stringify(f)}`);
});
test('BRN-T80 s3 a merge and an empty commit list no file; a rename and a delete name the old file; the base and other commits are not in it', async (t) => {
  const { ids, map, base, args, g } = await read(t, (g) => { const v = {}; [v.page] = g.branch('work/side', [['a', { 'src/a.tsx': 'a\n' }]]); [v.rule, v.empty] = g.branch('work/x', [['a', { 'src/b.mjs': 'b\n' }], ['b', {}]]); v.merge = g.merge('work/x', 'work/side'); [v.stacked] = g.branch('work/top', [['c', { 'src/c.mjs': 'c\n' }]], 'work/x');
    v.rename = (g.git(['checkout', '-q', '-b', 'work/moved', 'main']), g.git(['mv', 'public/look.css', 'src/look.txt']), g.git(['commit', '-q', '-m', 'moved']), g.git(['rev-parse', 'HEAD'])); g.git(['checkout', '-q', '--detach', 'main']); [v.gone] = g.branch('work/gone', [['d', { 'public/look.css': null }]]); return v; });
  assert.deepEqual(Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, map.get(id)])), { page: 2, rule: 1, empty: 0, merge: 0, stacked: 1, rename: 2, gone: 2 }); assert.equal(map.size, 7); assert.equal(map.has(base), false);
  const start = g.git(['rev-list', '--max-parents=0', 'main']); assert.equal(map.has(start), false); assert.equal(args.length, 1, 'one call');
});
test('BRN-T80 s3 no own commit at all is an empty map, and commits that only the remote has are in it', async (t) => {
  const { map } = await read(t, () => ({})); assert.equal(map.size, 0); const g = gitBox(t); const [id] = g.branch('work/far', [['a', { 'a.css': 'a\n' }]]); g.git(['update-ref', 'refs/remotes/gh/work/far', id]); g.git(['branch', '-D', 'work/far']); const at = { dir: g.dir, env: rd.childEnv(g.env, g.env.HOME), run: rd.makeRun() }; const base = g.git(['rev-parse', 'main']);
  assert.equal((await rd.gitTouched(at, { base, remote: 'gh', isScreen: rd.screenPath })).get(id), 2); assert.equal((await rd.gitTouched(at, { base, remote: null, isScreen: rd.screenPath })).has(id), false);
});
test('BRN-T80 s4 out comes a map of full shas to 0, 1 or 2 and nothing else', async (t) => {
  const { map, out } = await read(t, (g) => { g.branch('work/a', [['a', { 'src/zz-name.css': 'a\n' }], ['b', { 'src/zz-name.mjs': 'a\n' }], ['c', {}]]); }); assert.ok(out.includes('zz-name'), 'git did name them'); assert.ok(map instanceof Map); assert.deepEqual([...map.values()].toSorted(), [0, 1, 2]); for (const k of map.keys()) assert.match(k, /^[0-9a-f]{40}$/); assert.doesNotMatch(JSON.stringify([...map]), /zz-name/); assert.deepEqual([...rd.parseTouched(out, rd.screenPath)].toSorted(), [...map].toSorted(), 'the parse alone gives the same');
});
test('BRN-T80 s4 a record that can not be read is dropped and the others stay; no answer is an empty map', () => {
  const a = 'a'.repeat(40); const b = 'b'.repeat(40); const map = rd.parseTouched(`warning: x\n\x01${a}\0\nsrc/a.mjs\0\x01not a commit\0\nsrc/b.css\0\x01${'c'.repeat(12)}\0\x01${b}\0\nsrc/b.mjs\0`, rd.screenPath); assert.deepEqual([...map], [[a, 1], [b, 1]], 'the files of a broken record go to no other commit');
  for (const x of ['', '\n', '\0\0', `%x01${a}\n%x01${b}\n`]) assert.equal(rd.parseTouched(x, rd.screenPath).size, 0, JSON.stringify(x).slice(0, 20));
});
test('BRN-T80 s4 a base that is not a full sha never reaches git', async () => {
  let ran = 0; const at = { dir: '/', env: {}, run: async () => { ran += 1; return ''; } }; for (const base of [null, 'main', '--output=x', 'a'.repeat(39)]) await assert.rejects(async () => rd.gitTouched(at, { base, remote: null, isScreen: () => false }), { why: 'bad answer' }, String(base)); assert.equal(ran, 0);
});
test('BRN-T80 s5 names of today with "result" in them count as screenshots of a screen branch; a flowchart does not; a rule branch still wants both of its own', async (t) => {
  const REAL = ['1920-result-shown-once.png', 'tacc-t34-1920-4-result.png', 't0149-2-result-lnd-t01.png']; const tickets = ['0901', '0902', '0903', '0904'].map((n) => ticket(n, 'Feature')); const say = 'T-0901 T-0902 T-0903 T-0904';
  const g = gitBox(t); g.branch('work/look', [[say, { 'public/a.css': 'a\n' }]]); g.branch('work/rule', [[say, { 'src/a.mjs': 'a\n' }]]); g.tree('work/look', 'work/rule'); deskOn(t, g, { tickets }); const of = (n) => { const { need, have, state, want, lack } = g.shots(n); return [need, have, state, want, lack]; };
  for (const n of ['work/look', 'work/rule']) { for (const f of REAL) g.put(n, f); } g.put('work/look', 'a-flowchart.png'); g.put('work/look', 't0901-test-results.png'); await g.read();
  assert.deepEqual(of('work/look'), [4, 3, 'missing', 'screens', ['screenshot']], 'three results; the flowchart and the picture of the test run are none'); assert.deepEqual(of('work/rule'), [2, 1, 'missing', 'logic', ['flowchart']], 'three results are one of the two');
  g.put('work/look', 'page.png'); await g.later(6 * 60_000); assert.deepEqual(of('work/look'), [4, 4, 'ok', 'screens', []], 'plain and result together');
});
