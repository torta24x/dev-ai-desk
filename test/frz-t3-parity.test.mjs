// FRZ-T3 [sev:high] Dev Desk T-0215: the worker gives the same numbers as the code before it, to the last token.
// Owner words: none (a session finding). "Before" = fixtures/frz/activity-ba8d5d0.mjs, frozen; the gate for slice 2 too.
// §1 a tree with every odd case (repeated reply id, bad line, half last line, deleted log, helpers, a workflows folder,
//    a session with a helper only recent) equals the frozen functions at the same now; the main figures are checked by hand.
// §2 with a repos filter.
// §3 a log that grew, and a log that went away: the next scan equals the frozen functions again.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, symlinkSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import * as frozen from './fixtures/frz/activity-ba8d5d0.mjs';
import { tmpRoot, cleanUp, put, reply, readerModule, H } from './helpers/frz-fixture.mjs';

after(cleanUp);
const plain = (v) => JSON.parse(JSON.stringify(v));
const before = (dir, now, repos) => plain({ activity: frozen.scanActivity(dir, { now, repos }),
  h5: frozen.topTokens(dir, { now, windowMs: 5 * H, repos }), d7: frozen.topTokens(dir, { now, windowMs: 7 * 24 * H, repos }) });
const shown = (r) => { const t = r.top(); return plain({ activity: r.activity(), h5: t.h5, d7: t.d7 }); };

function oddTree(now) {
  const root = tmpRoot(); const dir = join(root, 'logs'); const A = '-work-alpha', B = '-work-beta';
  // m1 stands three times (a reply is logged again as it grows): the last copy counts, once
  put(root, `${A}/s1.jsonl`, [JSON.stringify({ type: 'user', timestamp: new Date(now - 9 * H).toISOString(), cwd: '/work/alpha', gitBranch: 'feature/zz-1', message: { role: 'user', content: 'zz' } }),
    reply('m1', now - 8 * H, { output: 1 }), reply('m1', now - 8 * H, { output: 40 }), 'not json', reply('m1', now - 8 * H, { output: 50 }), '{"message":null}',
    reply('m2', now - 60_000, { input: 200, output: 70, branch: 'feature/zz-2' }), reply('m3', now - 30_000).slice(0, 90)].join('\n')); // no line end: the writer is half way
  put(root, `${A}/s1/subagents/agent-a1.jsonl`, [reply('m4', now - 2 * H, { model: 'claude-sonnet-zz', input: 30, output: 20 })]);
  put(root, `${A}/s1/subagents/agent-a2.jsonl`, [reply('m5', now - 10_000, { model: 'claude-haiku-zz', input: 3, output: 2 }), reply('m1', now - 10_000)]); // the same id in another file is another reply
  put(root, `${A}/s1/subagents/workflows/w1/agent-w.jsonl`, [reply('m6', now - 10_000, { input: 9999 })]); // deeper folder: not counted before, not now
  put(root, `${A}/s1/subagents/agent-a1.meta.json`, '{}');
  put(root, `${B}/s2.jsonl`, [reply('m7', now - 30 * H, { input: 5, output: 5, cwd: '/work/beta', branch: 'main' })], now - 30 * H);
  put(root, `${B}/s3.jsonl`, [reply('m8', now - 20 * 24 * H, { cwd: '/work/beta', branch: 'main' })], now - 20 * 24 * H); // outside 7 d
  put(root, `${B}/s4.jsonl`, [reply('m10', now - 6 * H, { cwd: '/work/beta', branch: 'main' })], now - 6 * H);            // old main log, busy helper
  put(root, `${B}/s4/subagents/agent-b.jsonl`, [reply('m11', now - 3 * 60_000, { cwd: '/work/beta', branch: 'main' })]);
  put(root, `${B}/s5.jsonl`, ''); put(root, 'a-plain-file', 'zz'); put(root, `${B}/s2`, 'a file where a folder would be');
  symlinkSync(join(dir, 'no-such-log'), join(dir, B, 'gone.jsonl')); // listed, then not there
  return { root, dir };
}
async function reader(dir, repos = null) {
  const mod = await readerModule(); assert.ok(mod, 'src/activity-reader.mjs is there'); return mod.createActivityReader({ dir, repos });
}

test('FRZ-T3 §1 every odd case: equal to the code before, and to the figures worked out by hand', async () => {
  const now = Date.now(); const { dir } = oddTree(now); const r = await reader(dir);
  try {
    await r.ready(); await r.refresh({ now }); const got = shown(r);
    assert.deepEqual(got, before(dir, now, null));
    const s1 = got.activity.sessions.find((s) => s.id === 's1');
    // main 160 (m1 once, its last copy) + 280; helpers 60, 15 and 160
    assert.equal(s1.total, 160 + 280 + 60 + 15 + 160); assert.equal(s1.subagents, 2);
    assert.equal(got.h5.find((s) => s.id === 's1').tokens, 280 + 60 + 15 + 160, 'm1 of the main log is 8 h old');
    assert.equal(got.d7.find((s) => s.id === 's1').tokens, s1.total);
    assert.deepEqual(got.d7.map((s) => s.id).sort(), ['s1', 's2', 's4'], 's3 is 20 days old');
    // one time for all three sums: asked for 90 minutes ago, both windows end there
    const then = now - 90 * 60_000; await r.refresh({ now: then }); const past = shown(r); assert.deepEqual(past, before(dir, then, null)); assert.equal(r.top().at, then);
    assert.deepEqual(past.h5.map((s) => [s.id, s.tokens]), [['s4', 160], ['s1', 60]]);
  } finally { await r.stop(); }
});

test('FRZ-T3 §2 the repos filter goes to the worker', async () => {
  const now = Date.now(); const { dir } = oddTree(now); const repos = ['/work/beta']; const r = await reader(dir, repos);
  try {
    await r.ready(); await r.refresh({ now }); const got = shown(r);
    assert.deepEqual(got, before(dir, now, repos));
    assert.ok(got.activity.sessions.length >= 3); assert.ok(got.activity.sessions.every((s) => s.cwd === '/work/beta')); assert.ok(got.d7.every((s) => s.cwd === '/work/beta'));
  } finally { await r.stop(); }
});

test('FRZ-T3 §3 a log that grew and a log that went away: the next scan is right again', async () => {
  const now = Date.now(); const { dir } = oddTree(now); const r = await reader(dir);
  try {
    await r.ready(); await r.refresh({ now }); const total = shown(r).activity.summary.total;
    appendFileSync(join(dir, '-work-alpha/s1/subagents/agent-a1.jsonl'), reply('m20', now - 5000, { input: 1000, output: 0, write: 0 }) + '\n');
    rmSync(join(dir, '-work-beta/s2.jsonl'));
    await r.refresh({ now }); const got = shown(r);
    assert.deepEqual(got, before(dir, now, null)); assert.equal(got.activity.summary.total, total + 1000 - 20);
  } finally { await r.stop(); }
});
