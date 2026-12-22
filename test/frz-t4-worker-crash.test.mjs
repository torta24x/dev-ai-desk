// FRZ-T4 [sev:high] Dev Desk T-0215: a worker that breaks never takes the desk or its numbers with it.
// Owner words: none (a session finding).
// §1 a crash after a good scan: the numbers stay, the desk answers 200, ONE log line, a new thread, new numbers.
// §2 the wait before a restart is 1, 2, 4 ... 60 s, stays 60, and starts again at 1 after a good scan (faked clock).
// §3 no result at all: "failed" after the third failure, not before; gone after the first good scan.
// §4 a scan with no answer is ended after scanTimeoutMs and tried again.
// §5 a folder that cannot be read: the numbers stay, the thread stays, the error is a code and a path, the log gets one line with the code.
// §6 numbers that stopped moving are marked old: after three failed scans in a row, or 2 minutes plus the scan's own time.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { tmpRoot, cleanUp, smallTree, SMALL, GATE, SECRET_TEXT, gate, ungate, read, put, reply, readerModule, deskWith, until, nap } from './helpers/frz-fixture.mjs';

after(cleanUp);
async function start(t, options = {}, mode = 'ok') {
  const root = tmpRoot(); smallTree(root, Date.now()); gate(root, 'mode', mode); const lines = [];
  const mod = await readerModule(); assert.ok(mod, 'src/activity-reader.mjs is there');
  const reader = mod.createActivityReader({ dir: join(root, 'logs'), workerFile: GATE, log: (...a) => lines.push(a.join(' ')), ...options }); t.after(() => reader.stop());
  return { root, reader, lines, starts: () => read(root, 'starts').length };
}

for (const mode of ['throw', 'exit']) test(`FRZ-T4 §1 the thread ends by ${mode}: numbers stay, one log line, then a new thread`, async (t) => {
  const { root, reader, lines, starts } = await start(t, { backoffMs: 200 }); await reader.ready();
  const desk = await deskWith({ activityReader: reader }); t.after(desk.close);
  gate(root, 'mode', mode); const next = reader.refresh({ now: Date.now() }); await until('the crash is seen', () => reader.status().failures === 1);
  assert.equal(reader.activity().summary.total, SMALL.total); assert.equal(reader.top().d7.length, 2);
  const b = await desk.get('/api/board'); assert.deepEqual([b.status, b.body.activity.total, b.body.activity.reading ?? false], [200, SMALL.total, false]);
  assert.ok(reader.status().lastError, 'the status names the error'); await nap(100);
  assert.equal(lines.length, 1, `one line, got: ${lines.join(' / ')}`); assert.match(lines[0], /^activity worker stopped: .+, restart in [\d.]+ s$/); assert.doesNotMatch(lines[0], /zz worker broke/);
  put(root, '-work-alpha/s1/subagents/agent-a2.jsonl', [reply('m30', Date.now(), { input: 1000, output: 0, write: 0 })]); gate(root, 'mode', 'ok'); await next;
  assert.equal(starts(), 2); assert.equal(reader.activity().summary.total, SMALL.total + 1000); assert.equal(lines.length, 1);
  assert.deepEqual([reader.status().restarts, reader.status().failures, reader.status().lastError], [1, 0, null]);
});

test('FRZ-T4 §2 the wait doubles from 1 s to 60 s, and is 1 s again after a good scan', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { root, reader, lines, starts } = await start(t, {}, 'exit'); const waits = [1, 2, 4, 8, 16, 32, 60, 60];
  for (const [i, s] of waits.entries()) {
    await until(`crash ${i + 1}`, () => lines.length === i + 1); assert.match(lines[i], new RegExp(`restart in ${s} s$`));
    if (i === waits.length - 1) gate(root, 'mode', 'ok');
    t.mock.timers.tick(s * 1000 - 1); await nap(60); assert.equal(starts(), i + 1, `no new thread before ${s} s`);
    t.mock.timers.tick(1); await until(`thread ${i + 2}`, () => starts() === i + 2);
  }
  await until('a good scan', () => reader.status().scans === 1); assert.equal(reader.activity().summary.total, SMALL.total);
  gate(root, 'mode', 'exit'); reader.refresh(); await until('one more crash', () => lines.length === waits.length + 1); assert.match(lines.at(-1), /restart in 1 s$/);
});

test('FRZ-T4 §3 no result ever: failed from the third failure on, and cleared by a good scan', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { root, reader, lines } = await start(t, {}, 'throw'); const said = [];
  for (const s of [1, 2, 4]) { await until('a crash', () => reader.status().failures === said.length + 1 && lines.length === said.length + 1); const st = reader.status(); said.push([st.reading, st.failed]); if (said.length === 3) gate(root, 'mode', 'ok'); t.mock.timers.tick(s * 1000); }
  assert.deepEqual(said, [[true, false], [true, false], [true, true]]);
  await until('a good scan', () => reader.status().scans === 1); assert.deepEqual([reader.status().reading, reader.status().failed], [false, false]);
});

test('FRZ-T4 §4 a scan with no answer is ended and tried again', async (t) => {
  const { root, reader, lines, starts } = await start(t, { scanTimeoutMs: 700, backoffMs: 20 }, 'silent');
  await until('the time limit', () => lines.length === 1); assert.match(lines[0], /timeout/); gate(root, 'mode', 'ok');
  await reader.ready(); assert.ok(starts() >= 2); assert.equal(reader.activity().summary.total, SMALL.total);
});

test('FRZ-T4 §5 a folder that cannot be read: numbers and thread stay, the error is a code and a path', { skip: process.getuid?.() === 0 && 'root reads every folder' }, async (t) => {
  const { root, reader, lines, starts } = await start(t, { backoffMs: 20 }); await reader.ready(); const shut = join(root, 'logs', '-work-alpha', 's1.jsonl');
  put(root, '-work-alpha/s1.jsonl', [reply('m1', Date.now())]); chmodSync(shut, 0o000); const next = reader.refresh({ now: Date.now() });
  await until('the error is seen', () => reader.status().lastError); assert.match(reader.status().lastError, /EACCES/); assert.ok(!reader.status().lastError.includes(SECRET_TEXT));
  assert.equal(reader.activity().summary.total, SMALL.total); await until('three tries', () => reader.status().failures >= 3); chmodSync(shut, 0o600); await next;
  assert.equal(starts(), 1); assert.deepEqual(lines, ['activity scan failed: EACCES'], 'one line, however often it is tried, and no path in the log'); assert.equal(reader.status().lastError, null); assert.equal(reader.activity().summary.total, SMALL.total - 160);
});

test('FRZ-T4 §6 three failed scans in a row mark the last numbers old, a good one ends it', async (t) => {
  const { root, reader } = await start(t, { backoffMs: 5 }); await reader.ready(); assert.equal(reader.status().stale, false); gate(root, 'mode', 'error');
  const next = reader.refresh({ now: Date.now() }); await until('three failures', () => reader.status().failures >= 3);
  assert.deepEqual([reader.status().stale, reader.top().stale, reader.status().failed, reader.activity().summary.total], [true, true, false, SMALL.total]);
  gate(root, 'mode', 'ok'); await next; assert.equal(reader.status().stale, false);
});
test('FRZ-T4 §6 numbers older than 2 minutes plus the time of their scan are marked old', async (t) => {
  const clock = { t: 5000 }; const { root, reader } = await start(t, { now: () => clock.t }); await reader.ready(); // this scan took 0 ms of the faked clock
  gate(root, 'hold'); gate(root, 'mode', 'silent'); clock.t += 120_000; assert.equal(reader.status().stale, false); clock.t += 1; assert.equal(reader.status().stale, true); assert.equal(reader.top().stale, true);
  const slow = tmpRoot(); smallTree(slow, Date.now()); gate(slow, 'hold'); const mod = await readerModule(); const r = mod.createActivityReader({ dir: join(slow, 'logs'), workerFile: GATE, now: () => clock.t }); t.after(r.stop);
  clock.t += 90_000; ungate(slow, 'hold'); await r.ready(); assert.equal(r.status().stale, false, 'a scan of 90 s, just ended'); clock.t += 120_000; assert.equal(r.status().stale, false); clock.t += 1; assert.equal(r.status().stale, true);
});
