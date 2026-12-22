// FRZ-T9 [sev:med] Dev Desk T-0215: the small rules of the reader: when numbers are old, what the log says, the limits.
// Owner words: none (review findings of the builder; his checks, moved here).
// §1 failing after a good scan: old from the third failure, one log line per change of code, ended by a good scan.
// §2 old by age (over 2 min plus the scan's own time) until the next good scan; a step of the wall clock changes nothing.
// §3 a kept file that cannot be written: in the status, and one log line however often.
// §4 the heap limit: 512 MB at least, 1536 when it is no number.
// §5 a kept file with a broken summary is not shown.
// §6 a server made without the reader says once that it reads inside each request; with a reader, or with no folder, nothing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpRoot, cleanUp, smallTree, readerModule, until, CONFIG } from './helpers/frz-fixture.mjs';

after(cleanUp);
// A made-up worker: body answers message m; res() is a whole result.
function worker(body) {
  const root = tmpRoot(); const file = join(root, 'worker.mjs');
  writeFileSync(file, `import { parentPort, resourceLimits } from 'node:worker_threads'; let k = 0;
const res = (seq) => ({ type: 'result', seq, now: Date.now(), at: 1, ms: 1, activity: { summary: { lim: resourceLimits.maxOldGenerationSizeMb }, sessions: [], byBranch: {} }, top: { h5: [], d7: [] } });
parentPort.on('message', (m) => { k++; ${body} });`); return { dir: join(root, 'logs'), workerFile: file };
}
const GOOD = 'parentPort.postMessage(res(m.seq));';
async function reader(t, o) { const mod = await readerModule(); assert.ok(mod, 'src/activity-reader.mjs is there'); const lines = []; const r = mod.createActivityReader({ log: (l) => lines.push(l), ...o }); t.after(() => r.stop()); return { r, lines }; }

test('FRZ-T9 §1 failing after a good scan', async (t) => {
  const c = { t: 0 }; const { r, lines } = await reader(t, { ...worker(`if (k === 1 || k === 5) ${GOOD} else parentPort.postMessage({ type: 'error', seq: m.seq, message: (k < 4 ? 'EACCES' : 'EIO') + ' /x' + k });`), refreshMs: 1, now: () => c.t }); await r.ready();
  const step = async (failures, stale) => { c.t += 5; r.activity(); await until('an answer', () => !r.status().running); assert.deepEqual([r.status().failures, r.status().stale], [failures, stale]); };
  assert.equal(r.status().stale, false); await step(1, false); await step(2, false); await step(3, true); await step(0, false);
  assert.deepEqual(lines, ['activity scan failed: EACCES', 'activity scan failed: EIO'], 'per code, with no path');
});
test('FRZ-T9 §2 old by age until the next good scan', async (t) => {
  const c = { t: 0 }; const { r } = await reader(t, { ...worker(GOOD), now: () => c.t }); await r.ready();
  c.t = 119_000; assert.equal(r.status().stale, false); c.t = 121_000; assert.equal(r.status().stale, true); assert.equal(r.top().stale, true);
  await until('the scan top() asked for', () => r.status().scans === 2); assert.equal(r.status().stale, false); assert.equal(r.top().stale, false);
});
test('FRZ-T9 §2 a step of the wall clock neither ages the numbers nor starts a scan', async (t) => {
  const { r } = await reader(t, worker(GOOD)); await r.ready(); const real = Date.now;
  try { Date.now = () => real() + 9 * 3_600_000; assert.equal(r.status().stale, false); r.activity(); assert.equal(r.status().running, false); } finally { Date.now = real; }
  assert.ok(Math.abs(r.status().receivedAt - Date.now()) < 5000, 'receivedAt is a wall time');
});
test('FRZ-T9 §3 a kept file that cannot be written', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); const { r, lines } = await reader(t, { dir: join(root, 'logs'), keptFile: join(root, 'none', 'k.json') });
  await r.ready(); await r.refresh(); assert.equal(r.status().keptError, 'ENOENT'); assert.deepEqual(lines, ['activity result not kept: ENOENT']);
});
test('FRZ-T9 §4 the heap limit', async (t) => {
  for (const [maxMb, is] of [[32, 512], ['x', 1536], [700, 700]]) { const { r } = await reader(t, { ...worker(GOOD), maxMb }); await r.ready(); assert.equal(r.activity().summary.lim, is, `maxMb ${maxMb}`); }
});
test('FRZ-T9 §5 a kept file with a broken summary', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); const keptFile = join(root, 'k.json'); const o = { dir: join(root, 'logs'), keptFile }; const a = await reader(t, o); await a.r.ready(); await a.r.stop(); const good = readFileSync(keptFile, 'utf8');
  for (const x of [null, 'byRepo', 'byModel', 'total']) { const j = JSON.parse(good); if (x) delete j.activity.summary[x]; writeFileSync(keptFile, JSON.stringify(j)); const { r } = await reader(t, o); assert.equal(r.activity() === null, Boolean(x), `without ${x}`); await r.stop(); }
});
test('FRZ-T9 §6 the inline fallback says so once', async (t) => {
  const { openStore } = await import('../src/store.mjs'); const { createDeskServer } = await import('../src/server.mjs'); const store = openStore(':memory:', CONFIG); const lines = []; t.mock.method(console, 'error', (l) => lines.push(l));
  createDeskServer(store, { activityDir: '/zz', activityReader: { activity() {}, status() {} } }); createDeskServer(store, {}); assert.equal(lines.length, 0);
  createDeskServer(store, { activityDir: '/zz' }); createDeskServer(store, { activityDir: '/zz' }); assert.equal(lines.length, 1); assert.match(lines[0], /no activityReader/);
});
