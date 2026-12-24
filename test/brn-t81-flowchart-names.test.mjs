// BRN-T81 [sev:high] Dev Desk T-0236: which saved picture is a flowchart, which is a result, and that many screenshots never hide one of them.
// Owner words (2026-12-24, verbatim): "in all feature branches, make it very mandate to have screenshots. Until it is non-UI change or new feature doesn't require UI, it's more about database logic change. In that case, share the old and new logic in good flowchart, but it has to have some kind of visual understanding in screenshots"
// BRN-T81 s1 the names, those in use on 12-24 too. The lead's ruling of 12-24: the whole word "result" or "results" anywhere in the name is a result.
// BRN-T81 s2 a flowchart may have a word of a failure in its name; a result may not; the other refusals hold for both.
// BRN-T81 s3 more than 20 newer screenshots hide neither; the window still has 20; the number of opened files is bounded.
// BRN-T81 s4 how many plain ones there are is counted without the other two.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { open as openFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as walk from '../src/branch-shots.mjs';
import { H, MIN, png, put, S } from './brn-visual-box.mjs';

const kind = (n) => walk.shotClass(n);
const NAMES = {
  flow: ['t0151-prune-old-vs-new-logic', 'wbs-ship-reds-old-vs-new-logic', 't0221-review-job-flow-old-vs-new', 't0228-vitest-docker-mem-flow-old-vs-new', 'Flowchart-X', 'flowchart', 'a_flowchart_b', 'a.flowchart.b', 'OLD-VS-NEW', 't0001-test-results-flowchart', 'result-flowchart', 't0236-rule-change-flowchart-old-vs-new'],
  result: ['t0151-prune-tests-pass-dev', 'wbs-ship-reds-test-results', 't0236-rule-change-test-results', 'result-page', 'Results', 't0149-2-result-lnd-t01', 't0155-pra-2-result-budget', 'x_test-result', 'a.results.b', 'TESTS-PASS'],
  shot: ['t0155-pra-1-flow-spend-gate-and-gantt', 'x-flowcharts', 'reflowchart', 'old-vs-newer', 'bold-vs-new', 'resulting-page', 'search-noresult', 'tests-passage', 'page', 'flow', 'old-new', 'tests', ''],
};
test('BRN-T81 s1 each name has one class, with and without .png, in any case', () => { for (const [want, list] of Object.entries(NAMES)) for (const n of list) for (const x of [n, `${n}.png`, `${n.toUpperCase()}.PNG`]) assert.equal(kind(x), want, x); });

function folder(t) { const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t81-'))); t.after(() => rmSync(top, { recursive: true, force: true })); const dir = join(top, 'wt'); mkdirSync(dir); return { top, dir, ask: { dir, roots: [top], since: Date.now() - 10 * H }, put: (name, ago = H, more = {}) => put(dir, S + name, { at: Date.now() - ago, ...more }) }; }
const has = async (g) => { const c = await walk.countShots(g.ask); return [c.have, c.flow, c.result, c.cut]; };
test('BRN-T81 s2 a flowchart about a retry, an error or a failure counts; a result that tells of a red one does not', async (t) => {
  const names = ['retry-logic-flowchart-old-vs-new.png', 't0001-error-diff-old-vs-new.png', 'red-gate-flowchart.png']; for (const n of names) { const g = folder(t); g.put(n); assert.deepEqual([n, ...(await has(g))], [n, 0, true, false, false]); }
  for (const n of ['result-red-green.png', 't0001-failed-test-results.png', 'x-error-result.png', 'retry-tests-pass.png', 'login-error.png', 'x-diff.png']) { const g = folder(t); g.put(n); assert.deepEqual([n, ...(await has(g))], [n, 0, false, false, false]); }
});
test('BRN-T81 s2 a flowchart has to be a whole 1920 page in an allowed folder, newer than the branch, and no link', async (t) => {
  const bad = { narrow: (g) => g.put('a-flowchart.png', H, { buf: png(1919, 1080) }), strip: (g) => g.put('a-flowchart.png', H, { buf: png(1920, 300) }), text: (g) => g.put('a-flowchart.png', H, { buf: Buffer.alloc(9000, 32) }), small: (g) => g.put('a-flowchart.png', H, { buf: png().subarray(0, 3000) }), old: (g) => g.put('a-flowchart.png', 11 * H), jpg: (g) => g.put('a-flowchart.jpg'), 'failed folder': (g) => g.put('trace/a-flowchart.png'), 'test-results': (g) => g.put('test-results/a-flowchart.png'), 'flowchart folder': (g) => g.put('old-vs-new-error/page.png'),
    link: (g) => { const far = put(g.top, 'far.png'); mkdirSync(join(g.dir, S)); symlinkSync(far, join(g.dir, S, 'a-flowchart.png')); }, twin: (g) => { const far = put(g.top, 'far.png'); mkdirSync(join(g.dir, S)); linkSync(far, join(g.dir, S, 'b-flowchart.png')); } };
  for (const [what, make] of Object.entries(bad)) { const g = folder(t); make(g); assert.deepEqual([what, ...(await has(g))], [what, 0, false, false, false]); }
  const g = folder(t); g.put('new-flowchart.png', MIN, { buf: png(1280, 800) }); g.put('old-flowchart.png', 2 * H); assert.equal((await has(g))[1], true, 'a small one does not stand in the way of a good one');
});
// Counts the opened files by the reads of their first bytes.
async function opens(t, g, fn) { const p = g.put('zz/probe.txt', H, { buf: Buffer.from('x') }); const fh = await openFile(p); const proto = Object.getPrototypeOf(fh); await fh.close(); const stat = proto.stat; let n = 0; const m = t.mock.method(proto, 'stat', function (...a) { n += 1; return stat.apply(this, a); }); const v = await fn(); m.mock.restore(); return [n, v]; }
test('BRN-T81 s3 25 newer screenshots, then an older flowchart and result: both are seen, 20 are counted, the window has 20, few files are opened', async (t) => {
  const g = folder(t); for (let i = 0; i < 25; i++) g.put(`page-${String(i).padStart(2, '0')}.png`, (i + 1) * MIN); g.put('t1-flowchart-old-vs-new.png', 3 * H); g.put('t1-test-results.png', 4 * H); g.put('t1-second-flowchart.png', 5 * H);
  const [n, c] = await opens(t, g, () => has(g)); assert.deepEqual(c, [20, true, true, false]); assert.ok(n >= 22 && n <= 24, `${n} files opened for 22 that matter`);
  const pick = (k) => walk.pickShot({ ...g.ask, n: k }); const first = await pick(0); assert.deepEqual([first.total, first.name, (await pick(19)).name, await pick(20)], [20, 'page-00.png', 'page-19.png', null], 'the window is as before');
});
test('BRN-T81 s3 122 screenshots and no flowchart cost no more than the first 20', async (t) => { const g = folder(t); const small = png(1920, 1080, 'x', 5000); for (let i = 0; i < 122; i++) g.put(`page-${i}.png`, (i + 1) * MIN, { buf: small }); const [n, c] = await opens(t, g, () => has(g)); assert.deepEqual(c, [20, false, false, false]); assert.ok(n <= 21, `${n} files opened`); });
test('BRN-T81 s4 flowcharts and results are not screenshots, also when more than 20 of them are newer; the same name counts once', async (t) => {
  const g = folder(t); for (let i = 0; i < 22; i++) g.put(`a-${i}-flowchart.png`, (i + 1) * MIN); g.put('t1-test-results.png', 2 * H); for (const [i, n] of ['one', 'two', 'three'].entries()) g.put(`${n}.png`, (3 + i) * H); g.put('run2/one.png', 7 * H); assert.deepEqual(await has(g), [3, true, true, false]); const only = folder(t); only.put('page.png'); assert.deepEqual(await has(only), [1, false, false, false]); const none = folder(t); assert.deepEqual(await has(none), [0, false, false, false]);
});
test('BRN-T81 s4 a folder that may not be read has no answer, not an empty one', async (t) => { const g = folder(t); g.put('a-flowchart.png'); assert.equal(await walk.countShots({ ...g.ask, roots: ['/nowhere-at-all'] }), null); });
