// BRN-T85 [sev:high] Dev Desk T-0244: the before and after pictures that a branch commits under docs/before-after/<branch>/ count as its visual.
// Owner words (2026-12-24, verbatim): "one screenshot that has both the segment in one screenshot. Left will be the previous one, the right will be the new one"
// BRN-T85 s1 on a screen branch each picture of its own folder is a screenshot, with its "-close" twin still one; a flowchart name and the picture of a test run are none.
// BRN-T85 s2 with no screen change a picture there is the flowchart, and one with "result" in its name is the result and only that.
// BRN-T85 s3 only the row's own folder: not another branch's folder beside, under or above it, also when `shots.dirs` names docs.
// BRN-T85 s4 the folder decides and not the time; size, form, links and the number of opened files are limited as in the other folders.
// BRN-T85 s5 a branch name never leads out of docs/before-after. s6 the window shows them, in front of the others.
// BRN-T85 s7 the folder may also have the branch name with each slash as a dash (lead's ruling 12-24: 13 real worktrees do); a branch that has exactly that name keeps it for itself.
// BRN-T85 s8 a word such as error, diff or red in the name of the branch never hides its pictures, in both spellings of the folder.
// BRN-T85 s9 a picture there with "flowchart" or "old-vs-new" in its name is the flowchart and only that: it pays no screenshot (lead's ruling 12-24, change A).
// BRN-T85 s10 pictures with the same time stand in the order of their file names, the same on each ask.
// BRN-T85 s11 a full `.cache` does not hide the own pictures, the count then says that there may be more; a very long branch name counts nothing and breaks nothing.
// BRN-T85 s12 the visuals of a row have the same fields as before T-0244, for each kind of row (T-0235 reads them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { open as openFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { branchesRoute } from '../src/branches-api.mjs';
import { countShots, pickShot, shotSettings } from '../src/branch-shots.mjs';
import { deskOn, gitBox, H, MIN, png, put, S, ticket } from './brn-visual-box.mjs';

const BA = 'docs/before-after/'; const page = (mark) => png(1920, 1080, mark, 5000);
const pick = (s) => [s.need, s.have, s.state, s.want, s.lack];
function folder(t) { const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t85-'))); t.after(() => rmSync(top, { recursive: true, force: true })); const dir = join(top, 'wt'); mkdirSync(dir); const g = { top, dir, ask: { dir, roots: [top], branch: 'work/a', since: Date.now() - 10 * H } }; g.put = (file, { ago = H, buf = page(file) } = {}) => put(dir, file, { at: Date.now() - ago, buf }); g.count = async (more = {}) => { const c = await countShots({ ...g.ask, ...more }); return [c.have + c.results, c.flow, c.result]; }; return g; }

test('BRN-T85 s1 committed pictures of a screen branch: one for each feature, a close twin does not count twice, a flowchart and a test run are none', async (t) => {
  const g = gitBox(t); const own = `${BA}work/t-0901-look/`; const files = { 'public/a.css': 'a\n' }; for (const n of ['shelves.png', 'shelves-close.png', 'labels-old-vs-new.png', 'error-list.png', 'all-test-results.png', 'short-close.png']) files[own + n] = page(n);
  g.branch('work/t-0901-look', [['T-0902 T-0903 T-0904 T-0905', files]]); g.tree('work/t-0901-look'); deskOn(t, g, { tickets: ['0901', '0902', '0903', '0904', '0905'].map((n) => ticket(n, 'Feature')) }); await g.read();
  assert.deepEqual(pick(g.shots('work/t-0901-look')), [5, 3, 'missing', 'screens', ['screenshot']], 'shelves, error-list and short-close, which has no twin; labels-old-vs-new is a flowchart');
  g.put('work/t-0901-look', 'page.png'); await g.later(6 * MIN); assert.deepEqual(pick(g.shots('work/t-0901-look')), [5, 4, 'missing', 'screens', ['screenshot']], 'together with one of the other folders');
  put(g.folder('work/t-0901-look'), `${own}rows.png`); await g.later(6 * MIN); assert.deepEqual(pick(g.shots('work/t-0901-look')), [5, 5, 'ok', 'screens', []], 'one more plain picture');
});
test('BRN-T85 s1 a twin counts when its first picture does not, and a name that is in two folders counts once', async (t) => {
  const g = folder(t); g.put(`${BA}work/a/x.png`, { buf: png(1280, 800) }); g.put(`${BA}work/a/x-close.png`); assert.deepEqual(await g.count(), [1, true, false]); g.put(`${BA}work/a/y.png`, { ago: 5 * H }); g.put(`${S}y.png`); assert.deepEqual(await g.count(), [2, true, false]);
});
test('BRN-T85 s2 no screen change: a picture there is the flowchart, one with "result" in its name the result; one picture is never both', async (t) => {
  const g = gitBox(t); const make = { 'work/none': [], 'work/flow': ['no-recompute.png'], 'work/result': ['a-wtp-t46-result.png'], 'work/both': ['no-recompute.png', 'a-wtp-t46-result.png'], 'work/run': ['x-test-results.png'], 'work/red': ['result-red-green.png'] };
  for (const [n, list] of Object.entries(make)) g.branch(n, [['a', { [`src/${n.slice(5)}.mjs`]: 'a\n', ...Object.fromEntries(list.map((f) => [`${BA}${n}/${f}`, page(f)])) }]]); g.tree(...Object.keys(make)); deskOn(t, g); await g.read();
  const L = (have, lack) => [2, have, lack.length ? 'missing' : 'ok', 'logic', lack]; assert.deepEqual(Object.keys(make).map((n) => pick(g.shots(n))), [L(0, ['flowchart', 'result']), L(1, ['result']), L(1, ['flowchart']), L(2, []), L(1, ['flowchart']), L(0, ['flowchart', 'result'])]);
});
test('BRN-T85 s3 the folder of another branch in the same worktree counts for nothing', async (t) => {
  const g = gitBox(t); g.branch('work/one', [['a', { 'public/a.css': 'a\n', [`${BA}work/one/x.png`]: page('x') }]]); g.branch('work/two', [['b', { 'public/b.css': 'b\n' }]], 'work/one'); g.tree('work/one', 'work/two'); deskOn(t, g); await g.read(); assert.deepEqual([g.shots('work/one').state, g.shots('work/two').state], ['ok', 'missing']);
  const f = folder(t); for (const n of ['work/a/b/x.png', 'work/x.png', 'x.png', 'work/ab/x.png', 'work-a-b/x.png', 'work-ab/x.png']) f.put(BA + n); assert.deepEqual(await f.count(), [0, false, false]); assert.deepEqual(await f.count({ branch: undefined }), [0, false, false]);
  for (const dirs of [['docs'], ['docs/before-after'], ['docs/before-after/work'], ['docs/before-after/work/ab']]) assert.deepEqual([dirs, await f.count({ dirs })], [dirs, [0, false, false]]); f.put('docs/other/y.png'); assert.deepEqual(await f.count({ dirs: ['docs'] }), [1, false, false], 'the rest of docs is searched when it is named');
});
test('BRN-T85 s4 the time does not decide there; the size, the form and links do', async (t) => {
  const g = folder(t); g.put(`${BA}work/a/old.png`, { ago: 500 * H }); g.put(`${S}old-too.png`, { ago: 500 * H }); assert.deepEqual(await g.count(), [1, true, false]);
  const own = `${BA}work/a/`; const far = (x) => put(x.top, 'far.png', { buf: page('far') }); const bad = { narrow: (x) => x.put(`${own}a.png`, { buf: png(1919, 1080) }), strip: (x) => x.put(`${own}a.png`, { buf: png(1920, 300) }), text: (x) => x.put(`${own}a.png`, { buf: Buffer.alloc(9000, 32) }), small: (x) => x.put(`${own}a.png`, { buf: page('a').subarray(0, 3000) }), jpg: (x) => x.put(`${own}a.jpg`),
    link: (x) => { mkdirSync(join(x.dir, own), { recursive: true }); symlinkSync(far(x), join(x.dir, own, 'a.png')); }, twin: (x) => { mkdirSync(join(x.dir, own), { recursive: true }); linkSync(far(x), join(x.dir, own, 'a.png')); } };
  for (const at of ['docs', 'docs/before-after', 'docs/before-after/work', 'docs/before-after/work/a']) bad[`linked ${at}`] = (x) => { const rest = `${own}a.png`.slice(at.length + 1); put(join(x.top, 'out'), rest, { buf: page('a') }); mkdirSync(dirname(join(x.dir, at)), { recursive: true }); symlinkSync(join(x.top, 'out'), join(x.dir, at)); };
  for (const [what, make] of Object.entries(bad)) { const x = folder(t); make(x); assert.deepEqual([what, await x.count()], [what, [0, false, false]]); }
  const full = folder(t); mkdirSync(join(full.top, 'out')); for (let i = 0; i < 3100; i++) writeFileSync(join(full.top, 'out', `f-${i}.png`), ''); mkdirSync(join(full.dir, BA, 'work'), { recursive: true }); symlinkSync(join(full.top, 'out'), join(full.dir, BA, 'work/a'));
  full.put(`${S}page.png`); const c = await countShots(full.ask); assert.deepEqual([c.have, c.cut], [1, false], 'a linked folder is not even read: it would use up the search');
  const big = folder(t); big.put(`${own}a.png`); assert.deepEqual(await big.count({ maxBytes: 5000 }), [0, false, false]);
});
test('BRN-T85 s4 no more files are opened than before, also with many pictures there', async (t) => {
  const g = folder(t); for (let i = 0; i < 60; i++) g.put(`${BA}work/a/p-${i}.png`); for (let i = 0; i < 60; i++) g.put(`${S}q-${i}.png`); const probe = await openFile(g.put('probe.txt', { buf: Buffer.from('x') })); const proto = Object.getPrototypeOf(probe); await probe.close();
  let n = 0; const stat = proto.stat; t.mock.method(proto, 'stat', function (...a) { n += 1; return stat.apply(this, a); }); assert.deepEqual(await g.count(), [20, true, false]); assert.ok(n >= 20 && n <= 21, `${n} files opened`);
});
test('BRN-T85 s5 a name with odd characters finds its own folder and no name leads out', async (t) => {
  const g = folder(t); for (const [i, n] of ['work/büro-図', 'work/a b&(c)#1', 'work/$HOME', 'work/a\\..\\b', 'work/test-results', 'work/...'].entries()) { g.put(`${BA}${n}/x${i}.png`); assert.deepEqual([n, await g.count({ branch: n })], [n, [1, true, false]]); }
  g.put('docs/x.png'); g.put('x.png'); g.put(`${BA}x.png`); g.put(`${BA}work/x.png`); put(g.top, 'x.png', { buf: page('out') });
  for (const n of ['..', '../..', '../../..', 'work/../..', 'work/..', 'work/.', '.', '', '/', '/work', 'work/', 'work//', g.top, `../../../`, 'work/\0', null, 7, {}, ['work']]) assert.deepEqual([n, await g.count({ branch: n })], [n, [0, false, false]]);
});
test('BRN-T85 s6 the window shows them, in front of newer ones of the other folders, with the count', async (t) => {
  const g = gitBox(t); g.branch('work/look', [['a', { 'public/a.css': 'a\n', [`${BA}work/look/shelves.png`]: page('shelves') }]]); g.tree('work/look'); deskOn(t, g); g.put('work/look', 'page.png', { at: Date.now() + MIN }); await g.read();
  const ask = (n) => branchesRoute({ method: 'GET', path: '/api/branches/shot', query: new URLSearchParams({ id: g.row('work/look').id, n: String(n) }), branches: g.b, isOwner: true, shots: shotSettings(g.block.shots, { home: g.top }) }); const [one, two, three] = [await ask(0), await ask(1), await ask(2)];
  assert.deepEqual([one.status, one.image?.name, one.image?.total, two.image?.name, three.status], [200, 'shelves.png', 2, 'page.png', 404]); assert.ok(one.image.buf.equals(page('shelves')));
  const f = folder(t); f.put(`${BA}work/a/x.png`); f.put(`${BA}work/a/x-close.png`); assert.equal((await pickShot({ ...f.ask })).total, 2, 'a twin can be looked at'); assert.doesNotMatch(JSON.stringify(g.view()), /before-after|shelves/, 'no path goes out');
});
test('BRN-T85 s7 the folder with dashes counts too; both together count both, one file name once', async (t) => {
  const g = folder(t); g.put(`${BA}work-a/x.png`); assert.deepEqual(await g.count(), [1, true, false]); g.put(`${BA}work/a/x.png`); g.put(`${BA}work/a/x-close.png`); assert.deepEqual(await g.count(), [1, true, false], 'one name, and its twin'); g.put(`${BA}work/a/y.png`); g.put(`${BA}work-a/z-result.png`, { ago: 500 * H }); assert.deepEqual(await g.count(), [3, true, true]);
  g.put(`${BA}one-two-three/x.png`); assert.deepEqual(await g.count({ branch: 'one/two/three' }), [1, true, false]); assert.deepEqual(await g.count({ branch: 'one/two-three/more' }), [0, false, false]);
  g.put(`${BA}..-../x.png`); g.put(`${BA}work-../x.png`); for (const branch of ['../..', 'work/..']) assert.deepEqual(await g.count({ branch }), [0, false, false], branch);
  const far = folder(t); put(join(far.top, 'out'), 'x.png', { buf: page('x') }); mkdirSync(join(far.dir, BA), { recursive: true }); symlinkSync(join(far.top, 'out'), join(far.dir, BA, 'work-a')); assert.deepEqual(await far.count(), [0, false, false], 'a link that leads out');
});
test('BRN-T85 s7 a branch named exactly like the dash folder has it alone, in the count and in the window', async (t) => {
  const g = gitBox(t); const dash = { 'public/a.css': 'a\n', [`${BA}work-look/x.png`]: page('x') }; const other = { 'public/b.css': 'b\n', [`${BA}work-shelf/x.png`]: page('x') }; g.branch('work-look', [['a', dash]]); g.branch('work/look', [['b', dash]]); g.branch('work/shelf', [['c', other]]); g.tree('work/look', 'work/shelf'); g.git(['worktree', 'add', '-q', join(g.top, 'wt', 'dash'), 'work-look']); deskOn(t, g); await g.read();
  assert.deepEqual(['work-look', 'work/look', 'work/shelf'].map((n) => g.shots(n).have), [1, 0, 1]); const ask = (n) => branchesRoute({ method: 'GET', path: '/api/branches/shot', query: new URLSearchParams({ id: g.row(n).id }), branches: g.b, isOwner: true, shots: shotSettings(g.block.shots, { home: g.top }) }); assert.deepEqual([(await ask('work-look')).status, (await ask('work/look')).status, (await ask('work/shelf')).status], [200, 404, 200]);
});
test('BRN-T85 s8 a word of a failure in the name of the branch does not hide its pictures', async (t) => {
  for (const branch of ['fix/actual-error-retry', 'feature/x-diff', 'fix/expected-fail-trace', 'work/mutant', 'work/node_modules', 'work/test-results', 'a/red/b']) for (const at of [branch, branch.replaceAll('/', '-')]) {
    const g = folder(t); g.put(`${BA}${at}/one.png`, { ago: 500 * H }); assert.deepEqual([at, await g.count({ branch })], [at, [1, true, false]]);
    const shot = await pickShot({ ...g.ask, branch }); assert.deepEqual([at, shot?.name, shot?.total], [at, 'one.png', 1]);
  }
});
test('BRN-T85 s9 a flowchart name in the folder is the flowchart and no screenshot, a plain name is both', async (t) => {
  for (const name of ['flowchart-x.png', 'x-old-vs-new.png', 'flowchart-error-retry.png', 'x-old-vs-new-close.png']) for (const at of ['work/a', 'work-a']) {
    const g = folder(t); g.put(`${BA}${at}/${name}`); assert.deepEqual([at, name, await g.count()], [at, name, [0, true, false]]);
    g.put(`${BA}${at}/page.png`); assert.deepEqual([at, name, await g.count()], [at, name, [1, true, false]], 'with one plain picture');
  }
});
test('BRN-T85 s10 pictures with the same time stand in the order of their names, twice the same', async (t) => {
  const g = folder(t); const at = Date.now() - H; const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((n) => `${n}.png`);
  const look = async (from, count) => { const out = []; for (let n = from; n < from + count; n++) out.push((await pickShot({ ...g.ask, n }))?.name); return out; };
  for (const n of ['f', 'b', 'h', 'd', 'a', 'g', 'c', 'e']) put(g.dir, `${BA}${'aceg'.includes(n) ? 'work/a' : 'work-a'}/${n}.png`, { at, buf: page(n) });
  assert.deepEqual(await look(0, 8), names, 'in the two spellings of the folder together'); assert.deepEqual(await look(0, 8), names, 'the second time');
  put(g.dir, `${BA}work/a/z-new.png`, { at: at + MIN, buf: page('z') }); for (const n of ['a1', 'a0']) put(g.dir, `${S}${n}.png`, { at, buf: page(n) });
  assert.deepEqual(await look(0, 11), ['z-new.png', ...names, 'a0.png', 'a1.png'], 'own first, then the time, then the name');
});
test('BRN-T85 s11 a full .cache does not hide the own pictures, and a very long branch name does not break the count', async (t) => {
  const g = folder(t); for (let i = 0; i < 5; i++) g.put(`${BA}work/a/p-${i}.png`); mkdirSync(join(g.dir, '.cache')); for (let i = 0; i < 3100; i++) writeFileSync(join(g.dir, '.cache', `f-${i}.png`), '');
  const c = await countShots(g.ask); assert.deepEqual([c.have, c.flow, c.cut], [5, true, true], 'the search stopped at its limit, so there may be more'); assert.equal((await pickShot(g.ask)).total, 5);
  const small = folder(t); small.put(`${BA}work/a/x.png`); for (const branch of ['b'.repeat(300), `work/${'b'.repeat(300)}`, `work/${'b/'.repeat(3000)}b`]) {
    const got = await countShots({ ...small.ask, branch }); assert.deepEqual([branch.length, got.have, got.flow, got.cut], [branch.length, 0, false, false]); assert.equal(await pickShot({ ...small.ask, branch }), null); }
});
test('BRN-T85 s12 the visuals of a row have the same fields as before', async (t) => {
  const g = gitBox(t); const own = (n) => ({ [`${BA}${n}/a.png`]: page(n), [`${BA}${n}/a-result.png`]: page(`${n} result`) }); const css = (n) => ({ [`public/${n}.css`]: 'a\n' }), code = (n) => ({ [`src/${n}.mjs`]: 'a\n' });
  g.branch('work/screen', [['a', { ...css('s'), ...own('work/screen') }]]); g.branch('work/logic', [['a', { ...code('l'), ...own('work/logic') }]]); g.branch('work/lacks', [['a', css('m')]]); g.branch('work/away', [['a', code('w')]]); g.branch('work/empty');
  g.tree('work/screen', 'work/logic', 'work/lacks', 'work/empty'); deskOn(t, g); await g.read(); const five = ['need', 'have', 'state', 'want', 'lack']; // written down from 096faa7
  assert.deepEqual(['work/screen', 'work/logic', 'work/lacks', 'work/away', 'work/empty', 'main'].map((n) => [n, g.shots(n).state, Object.keys(g.shots(n))]), [['work/screen', 'ok', five], ['work/logic', 'ok', five], ['work/lacks', 'missing', five], ['work/away', 'unknown', five], ['work/empty', 'none_needed', five], ['main', 'none_needed', five]]);
});
// BRN-T85 s13 two real branches of 2026-12-24 saved the picture of their test run as "<name>-tests.png": at the end of the name "tests" is a test run too, and no screenshot of a page.
test('BRN-T85 s13 a name that ends in "-tests" is the picture of a test run; the word elsewhere is not', async () => {
  const { shotClass } = await import('../src/branch-shots.mjs');
  for (const n of ['t0228-vitest-docker-mem-tests.png', 't0221-review-job-tests.png', 'loan-rule-test-results.png']) assert.equal(shotClass(n), 'result', n);
  for (const n of ['tests-page.png', 'contests.png', 'load-tests-page.png', 'loan-list.png']) assert.equal(shotClass(n), 'shot', n); assert.equal(shotClass('flowchart-tests.png'), 'flow');
});
