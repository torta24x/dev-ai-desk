// FRZ-T5 [sev:high] Dev Desk T-0215: one thread, one scan at a time, only when somebody looks, and it ends with the desk.
// Owner words: none (a session finding).
// §1 activity() and top() are of one scan; calls during a scan start no other; the next one 10 s after the last ENDED, and only when asked.
// §2 stop() ends the thread, also twice, also during a scan; a process that forgets stop() still ends.
// §3 the message is small and holds sums only: under 2 MB for 330 sessions with helpers, no text, no reply ids.
// §4 server.mjs hands the one reader to BOTH listeners and to the usage view, and scans nothing itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpRoot, cleanUp, smallTree, SMALL, GATE, SRC, SECRET_TEXT, gate, ungate, read, put, reply, readerModule, until, nap } from './helpers/frz-fixture.mjs';

after(cleanUp);
const module_ = async () => { const m = await readerModule(); assert.ok(m, 'src/activity-reader.mjs is there'); return m; };
const answers = (root) => read(root, 'answers').split('\n').filter(Boolean).length;

test('FRZ-T5 §1 one scan for everybody, the next 10 s after the last one ended, none when nobody asks', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); gate(root, 'hold'); const clock = { t: Date.now() };
  const r = (await module_()).createActivityReader({ dir: join(root, 'logs'), workerFile: GATE, now: () => clock.t }); t.after(r.stop);
  for (let i = 0; i < 20; i++) { assert.equal(r.activity(), null); assert.equal(r.top(), null); }
  clock.t += 60_000; r.activity(); r.top(); // the first scan takes a minute, and is asked about all the time
  ungate(root, 'hold'); const first = await r.ready(); await nap(150);
  assert.equal(answers(root), 1, 'forty-two calls, one scan'); assert.equal(read(root, 'starts'), 's');
  assert.equal(r.activity().summary.total, SMALL.total); assert.equal(r.top().at, first.now); assert.equal(r.status().at, first.now); assert.equal(r.top().h5[0].tokens, SMALL.h5);
  clock.t += 9_999; r.activity(); r.top(); await nap(200); assert.equal(answers(root), 1, 'under 10 s after the END of the last scan: none');
  clock.t += 3_600_000; await nap(200); assert.equal(answers(root), 1, 'an hour, nobody asks: none');
  for (let i = 0; i < 10; i++) { r.activity(); r.top(); } await until('the second scan', () => r.status().scans === 2); await nap(150);
  assert.equal(answers(root), 2, 'twenty calls, one more scan'); assert.equal(read(root, 'starts'), 's', 'the same thread');
});

test('FRZ-T5 §2 stop() ends the thread, twice is fine, and a waiting caller is let go', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); gate(root, 'pulse'); const r = (await module_()).createActivityReader({ dir: join(root, 'logs'), workerFile: GATE }); await r.ready();
  await until('the thread beats', () => read(root, 'beats').length > 2); await Promise.all([r.stop(), r.stop()]); await r.stop();
  const n = read(root, 'beats').length; await nap(200); assert.equal(read(root, 'beats').length, n, 'the thread is gone'); assert.equal(await r.ready().then((x) => x?.activity.summary.total), SMALL.total);
  const held = tmpRoot(); smallTree(held, Date.now()); gate(held, 'hold'); const q = (await module_()).createActivityReader({ dir: join(held, 'logs'), workerFile: GATE, log: () => assert.fail('a stop is no crash') });
  const waiting = q.ready(); await until('the thread is up', () => read(held, 'starts')); await q.stop(); assert.equal(await waiting, null); await nap(50); assert.equal(read(held, 'starts'), 's');
});

for (const [name, mode, body] of [['after a scan', '', 'await r.ready();'], ['during a scan', 'hold', 'await new Promise((d) => setTimeout(d, 300));'], ['while it waits to restart', 'mode', 'await new Promise((d) => setTimeout(d, 600));']])
  test(`FRZ-T5 §2 a process without stop() ends by itself: ${name}`, async (t) => {
    await module_(); const root = tmpRoot(); smallTree(root, Date.now()); if (mode) gate(root, mode, 'exit');
    const code = `const { createActivityReader } = await import(${JSON.stringify('file://' + join(SRC, 'activity-reader.mjs'))}); const r = createActivityReader({ dir: ${JSON.stringify(join(root, 'logs'))}, workerFile: new URL(${JSON.stringify(GATE.href)}), backoffMs: 60000 }); ${body} console.log('end', r.status().failures);`;
    const file = join(root, 'child.mjs'); writeFileSync(file, code); const child = spawn(process.execPath, ['--no-warnings', file]); let out = ''; child.stdout.on('data', (c) => (out += c)); t.after(() => child.kill('SIGKILL'));
    const ended = await Promise.race([new Promise((r) => child.on('exit', (c) => r(c))), nap(15_000).then(() => 'still alive')]);
    assert.equal(ended, 0); assert.match(out, mode === 'mode' ? /end 1/ : /end 0/);
  });

test('FRZ-T5 §3 330 sessions with helpers: the message is under 2 MB and holds sums only', async (t) => {
  const root = tmpRoot(); const now = Date.now();
  for (let i = 0; i < 330; i++) { const o = { cwd: `/work/repo-${i % 9}`, branch: `feature/zz-${i}` };
    put(root, `-work-${i % 9}/00000000-0000-4000-8000-${String(i).padStart(12, '0')}.jsonl`, Array.from({ length: 20 }, (_, k) => reply(`msg-zz-${i}-${k}`, now - 60_000 * k, { ...o, model: `claude-zz-${k % 4}` })));
    for (const a of ['a', 'b']) put(root, `-work-${i % 9}/00000000-0000-4000-8000-${String(i).padStart(12, '0')}/subagents/agent-${a}.jsonl`, [reply(`msg-zz-${i}-${a}`, now - 1000, o)]); }
  const r = (await module_()).createActivityReader({ dir: join(root, 'logs') }); t.after(r.stop); const got = await r.ready(); const text = JSON.stringify(got);
  assert.equal(got.activity.sessions.length, 330); assert.equal(got.activity.summary.total, 330 * 22 * 160);
  assert.ok(text.length < 2 * 1024 * 1024, `${text.length} bytes`); assert.ok(Math.abs(r.status().bytes - text.length) < 1000, 'status().bytes is the real size');
  for (const private_ of [SECRET_TEXT, 'msg-zz-', 'agent-a', '"content"', '"replies"']) assert.ok(!text.includes(private_), `no ${private_} in the message`);
});

test('FRZ-T5 §4 start() gives the one reader to both listeners and to the usage view', () => {
  const src = readFileSync(join(SRC, 'server.mjs'), 'utf8'), start = startText(); const run = start.slice(start.indexOf('if (process.argv[1] === fileURLToPath'));
  assert.equal((run.match(/createActivityReader\(/g) ?? []).length, 1, 'one reader');
  const servers = run.match(/createDeskServer\(store, \{[^\n]*/g) ?? []; assert.equal(servers.length, 2, 'the public and the local listener');
  for (const s of servers) assert.match(s, /\{ \.\.\.both,/, s.slice(0, 80)); assert.match(run, /const both = \{ modules,/); assert.match(run, /part: \{ flow: \{[^\n]*\}, activityReader,/, 'the sessions module holds it, and both listeners ask the same modules');
  assert.equal(servers.filter((s) => /publicMode: true/.test(s)).length, 1);
  assert.match(run, /const reader = sessions\?\.activityReader \?\? null/); assert.match(run, /usageFromConfig\([^;]*topSource: reader\?\.top\b/); assert.match(run, /startLoopLag\(/); assert.match(run, /keptFile:/);
  assert.doesNotMatch(start.replace(/\/\/.*$/gm, ''), /scanActivity|topTokens/, 'the server never scans');
  const read_ = readFileSync(join(SRC, 'activity-reader.mjs'), 'utf8'); assert.doesNotMatch(read_.slice(read_.indexOf('export function createActivityReader')), /scanActivity|topTokens\(/, 'nor does the worker path of the reader');
});
test('FRZ-T5 §4 usageFromConfig hands topSource and topStatus on', async () => {
  const { usageFromConfig } = await import('../src/server.mjs'); const topSource = () => null, topStatus = () => ({}); let got = null;
  await usageFromConfig({ system: { claudeUsage: true } }, { topSource, topStatus, load: async () => ({ createClaudeUsage: (o) => { got = o; return {}; } }) });
  assert.equal(got.topSource, topSource); assert.equal(got.topStatus, topStatus);
});
