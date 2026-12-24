// BRN-T76 [sev:high] Dev Desk T-0235: reading the proof files never holds up the desk.
// Owner words (2026-12-24, verbatim): "whatever iteration happened, we should show it in detail there." The desk has to answer everybody while it reads for that.
// BRN-T76 s1 200 logs and 80 reports of real size: no step between two awaits is longer than 20 ms (best of three), the reading and the grouping. s2 40 files a round at most; a file that did not change is not read again.
// BRN-T76 s3 of a long a3 log the last 32 KB are read, of an a4 log the last 4 KB, and the verdict is still found. s4 the reader of the CI tab, which opens job logs too, is not used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { H, LEDGER_NAME, MIN, a3Log, a4Log, e2e, replayReport, runsRig } from './brn-runs.mjs';

const T0 = Math.floor(Date.now() / 1000) * 1000; const shaOf = (i) => (0x10000000 + i * 7919).toString(16).padEnd(40, 'e'); const KB = 1024;
function folders(t) { const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t76-'))); t.after(() => rmSync(top, { recursive: true, force: true })); const g = { top, preflight: join(top, 'preflight'), replays: join(top, 'replays'), home: join(top, 'replay-home') }; for (const d of [g.preflight, g.replays, join(g.home, 'green')]) mkdirSync(d, { recursive: true }); g.put = (path, body, at) => { writeFileSync(path, body); utimesSync(path, at / 1000, at / 1000); return path; }; return g; }
// 100 commits with an a3 and an a4 log each, and 80 reports of 57 KB on the first 80 of them.
function full(t) {
  const g = folders(t); for (let i = 0; i < 100; i++) { const sha = shaOf(i), at = T0 - (i + 1) * 10 * MIN; g.put(join(g.preflight, `${sha.slice(0, 8)}-a3.log`), a3Log({ sha, vitest: i % 3 ? 'pass' : 'fail', pad: 7000 }), at); g.put(join(g.preflight, `${sha.slice(0, 8)}-a4.log`), a4Log(i % 5 ? 'pass' : 'fail', { pad: 6000 }), at + MIN);
    if (i < 80) { const stamp = `20261220-${100_000 + i}`; const r = replayReport({ stamp, sha, jobs: { [e2e(1 + i % 4)[0]]: i % 7 ? 'green' : 'red' }, startedAt: at - H, endedAt: at }); r.jobs[0].steps = Array.from({ length: 300 }, (_, k) => ({ label: `made-up step ${k} ${'y'.repeat(120)}`, result: 'green', seconds: k })); g.put(join(g.replays, `replay-${stamp}.json`), JSON.stringify(r), at); } }
  assert.ok(statSync(join(g.preflight, `${shaOf(0).slice(0, 8)}-a3.log`)).size > 8 * KB); const size = statSync(join(g.replays, 'replay-20261220-100000.json')).size; assert.ok(size > 50 * KB && size < 70 * KB, `${size}`); return g;
}
const reader = async (g, more = {}) => { const { openProofs } = await import('../src/branch-runs.mjs'); return openProofs({ preflightDir: g.preflight, replayRoots: [g.replays], replayHome: g.home, home: g.top, now: () => T0, everyMs: 0, ...more }); };

test('BRN-T76 s1 no step of the reading or of the grouping is longer than 20 ms', async (t) => {
  const g = full(t); const { newLog, walkBranch } = await import('../src/branch-runs.mjs'); const longest = [];
  for (let turn = 0; turn < 3; turn++) {
    const steps = []; const p = await reader(g, { onStep: (ms, what) => steps.push([ms, what]) }); let n = 0; do { await p.round(); n += 1; } while (p.waiting > 0 && n < 20); assert.ok(n >= 7 && n <= 8, `${n} rounds for 280 files`); assert.ok(p.ready); assert.ok(steps.length >= 280, 'the hook sees the work on each file'); for (const what of ['a3', 'a4', 'report']) assert.ok(steps.some((x) => x[1] === what), what);
    for (let i = 0; i < 100; i += 10) { const log = newLog(T0), from = performance.now(), got = walkBranch(log, Array.from({ length: 10 }, (_, k) => shaOf(i + k)), p); steps.push([performance.now() - from, 'ten commits of one branch']); assert.ok(got.list.length >= 10); }
    longest.push(steps.sort((a, b) => b[0] - a[0])[0]);
  } const best = longest.sort((a, b) => a[0] - b[0])[0]; assert.ok(best[0] < 20, `${best[0].toFixed(1)} ms: ${best[1]}`);
});
test('BRN-T76 s2 forty files a round, the newest first; then nothing; then only the one that changed', async (t) => {
  const g = full(t); const read = []; const p = await reader(g, { onRead: (path, bytes) => { if (basename(path) !== 'last.json') read.push([path, bytes]); } }); const round = async () => { read.length = 0; await p.round(); return read.length; };
  assert.equal(await round(), 40); const age = (path) => statSync(path).mtimeMs, first = read.map((x) => age(x[0])); const all = [g.preflight, g.replays].flatMap((d) => readdirSync(d).map((n) => age(join(d, n)))).sort((a, b) => b - a); assert.deepEqual(first.sort((a, b) => b - a), all.slice(0, 40)); assert.equal(p.ready, false); for (let i = 0; i < 6; i++) assert.equal(await round(), 40); assert.equal(await round(), 0); assert.equal(await round(), 0); assert.equal(p.ready, true);
  const path = join(g.preflight, `${shaOf(50).slice(0, 8)}-a4.log`); g.put(path, a4Log('fail'), T0); assert.equal(await round(), 1); assert.equal(read[0][0], path); assert.equal(await round(), 0);
});
test('BRN-T76 s2 inside two minutes the folders are not even listed', async (t) => {
  const g = folders(t); let now = T0; const read = []; const sha = shaOf(1); const p = await reader(g, { now: () => now, everyMs: 2 * MIN, onRead: (path) => read.push(basename(path)) }); await p.round(); g.put(join(g.preflight, `${sha.slice(0, 8)}-a4.log`), a4Log(), T0); now += MIN; await p.round(); assert.equal(read.length, 0); now += MIN; await p.round(); assert.deepEqual(read, [`${sha.slice(0, 8)}-a4.log`]);
});
test('BRN-T76 s2 the desk itself: a branch has no proof run before every waiting file is read, and then has them right', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (let i = 0; i < 60; i++) g.put2(join(g.preflight, `${shaOf(i).slice(0, 8)}-a4.log`), a4Log(), g.at('06:00') + i * 1000); g.feed(sha, { file: 'a3', from: '04:00', to: '05:00', o: { vitest: 'fail' } }); g.feed(sha, { file: 'a4', from: '06:50', to: '06:50', kind: 'pass' }); await g.readAt('07:00'); assert.deepEqual(g.row(LEDGER_NAME).runs.proof, [], 'its a4 is read, its a3 is the oldest file and still waits'); await g.read(2 * MIN + 1000); await g.read(2 * MIN + 1000); assert.deepEqual(g.row(LEDGER_NAME).runs.proof.map((r) => r.result), ['failed', 'partial']);
});
test('BRN-T76 s3 only the tail of a long log is read, and its verdict counts', async (t) => {
  const g = folders(t); const s8 = (i) => shaOf(i).slice(0, 8); g.put(join(g.preflight, `${s8(1)}-a3.log`), `${'old output line of vitest\n'.repeat(40_000)}${a3Log({ sha: shaOf(1), vitest: 'fail' })}`, T0); g.put(join(g.preflight, `${s8(1)}-a4.log`), a4Log('fail', { pad: 900 * KB }), T0); const read = new Map(); const p = await reader(g, { onRead: (path, bytes) => read.set(basename(path), bytes) }); await p.round();
  const a3 = read.get(`${s8(1)}-a3.log`), a4 = read.get(`${s8(1)}-a4.log`); assert.ok(a3 > 0 && a3 <= 32 * KB, `a3 ${a3}`); assert.ok(a4 > 0 && a4 <= 4 * KB, `a4 ${a4}`); const { newLog, walkBranch } = await import('../src/branch-runs.mjs'); const { list } = walkBranch(newLog(T0), [shaOf(1)], p); assert.equal(list[0].entry[1], 'failed'); assert.deepEqual([...list[0].entry[5]].sort(), ['Changed tests: 2 files failed', 'vitest']);
});
test('BRN-T76 s4 runs(ctx) of the CI tab is not used by the Branches code', () => {
  const dir = new URL('../src/', import.meta.url); const files = readdirSync(dir).filter((n) => /^branch.*\.mjs$/.test(n)); assert.ok(files.includes('branch-runs.mjs')); for (const n of files) { const text = readFileSync(new URL(n, dir), 'utf8'); for (const m of text.matchAll(/(?:import|export)\s*([^;]*?)\s*from\s*['"]\.\/ci-replay\.mjs['"]/g)) { const names = m[1].replace(/[{}]/g, '').split(',').map((x) => x.trim().split(/\s+as\s+/)[0]); for (const x of names) assert.ok(['readReport', 'RESULT_STATE'].includes(x), `${n} takes ${x}`); } assert.doesNotMatch(text, /import\(\s*['"]\.\/ci-replay/, n); }
});
