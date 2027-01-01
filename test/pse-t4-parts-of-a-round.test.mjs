// PSE-T4 [sev:critical] Dev Desk T-0237: a round is stored in short parts; whoever reads in between sees whole rows.
// Owner words: none (a session finding: the desk paused 0.3 to 0.9 s every 30 s).
// §1 no turn of the loop finds the handle inside a transaction; between two parts every row is whole and nobody "ended" by mistake
// §2 a fault in the second part: the batch file stays, the first part stays whole, the next round equals the old collector
// §3 after a fault the list of /api/flow is still the table, and nothing waits after the swap
// §4 the disk: FULL before a batch file is removed, the former value back after it; no checkpoint inside a part
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { world, watchDb, perTurn, oldCollector, same, rowsOf, TABLES, user, said, macAgent, macFile, NOW, S, HOUR } from './helpers/pse-fixture.mjs';

const N = 450, T = NOW - HOUR; const id = (i) => `00000000-zzzz-4bbb-8ccc-${String(i).padStart(12, '0')}`;
// Everything a round writes on an agent carries the round's number: a row that mixes two rounds shows at once.
function fill(w, v) { for (let i = 0; i < N; i++) w.write(`-work-p/${id(i)}.jsonl`, [user(`v${v} job`, T + v), said(`m${i}`, T + v, { text: `v${v} words`, model: `claude-opus-v${v}`, input: v })], w.now - S); }
const version = (a) => { const all = new Set([/^v(\d+)/.exec(a.prompt)?.[1], /^v(\d+)/.exec(a.doing)?.[1], /^v(\d+)/.exec(a.result)?.[1], /v(\d+)$/.exec(a.model)?.[1], String(a.tokens.input), String(a.last - T)]); assert.equal(all.size, 1, `half a row: ${a.id} ${[...all]}`); return [...all][0]; };
const desk = async (t, o = {}) => { const w = await world(t, { empty: true, ...o }); fill(w, 1); await w.check('first'); w.now += 30 * S; fill(w, 2); return w; };
const batch = (w) => { w.inbox('mac.bf-5-1.json', macFile([macAgent('b1', { prompt: 'backfilled' })])); return join(w.boxes[1], 'mac.bf-5-1.json'); };

test('PSE-T4 §1 between two parts: no open transaction, whole rows, nobody ended by mistake', async (t) => {
  const w = await desk(t); const { flowRoute } = await import('../src/flowapi.mjs'); const flow = { db: w.dbs[1], config: w.config, now: () => w.now, tickets: () => [] }; const seen = new Set(); let mixed = 0;
  const { db, parts } = watchDb(w.dbs[1]);
  const r = await perTurn(() => w.collectNew({ db }), () => {
    assert.equal(w.dbs[1].isTransaction, false, 'a turn of the loop inside BEGIN'); const done = parts.length; if (seen.has(done)) return; seen.add(done);
    const list = w.nu.listAgents(w.dbs[1]); assert.equal(list.length, N); const v = new Set(list.map(version)); if (v.size > 1) mixed++;
    assert.ok(list.every((a) => a.state === 'active'), `after part ${done} a running agent shows as ended`);
    const got = flowRoute(flow, '/api/flow/agents', new URLSearchParams('state=active&limit=1000')); assert.equal(got.length, N); for (const a of got) assert.equal(new Set([/^v(\d+)/.exec(a.result)[1], String(a.tokens.input)]).size, 1);
  });
  assert.ok(parts.length >= 3, `${parts.length} parts`); assert.ok(mixed >= 1, 'a reader really came between two parts'); assert.ok(r.turns > 3); assert.deepEqual([...new Set(w.nu.listAgents(w.dbs[1]).map(version))], ['2']);
  assert.ok(parts.at(-1).sql.some((s) => /state = 'ended' WHERE state = 'active'/.test(s)), 'the "ended" sweep is in the last part'); assert.ok(parts.slice(0, -1).every((p) => !p.sql.some((s) => /state = 'ended' WHERE/.test(s))));
});

test('PSE-T4 §2 a fault in the second part, then a good round', async (t) => {
  const w = await desk(t); const file = batch(w); let n = 0; const { db, parts } = watchDb(w.dbs[1], { upsert: () => { if (++n === 250) throw new Error('zz disk'); } });
  await assert.rejects(w.collectNew({ db }), /zz disk/); assert.equal(w.dbs[1].isTransaction, false); assert.ok(existsSync(file), 'the batch file stays'); assert.equal(parts.at(-1).end, 'ROLLBACK');
  const list = w.nu.listAgents(w.dbs[1]); const good = parts.filter((p) => p.end === 'COMMIT').flatMap((p) => p.ids); assert.ok(good.length >= 1 && good.length < 250, `${good.length} rows of the earlier parts`); assert.equal(list.length, N);
  for (const a of list) assert.equal(version(a), good.includes(a.id) ? '2' : '1', a.id); assert.ok(list.every((a) => a.state === 'active'));
  w.now += 30 * S; const old = await oldCollector(); await old.collect(w.opts(0)); await w.collectNew(); assert.ok(!existsSync(file), 'read, stored, removed'); assert.equal(w.row('mac-b1').prompt, 'backfilled');
  const rows = (d) => rowsOf(d, 'flow_agent').map(({ r, ...x }) => x).sort((a, b) => (a.id < b.id ? -1 : 1)); same('flow_agent after the next round', rows(w.dbs[0]), rows(w.dbs[1]));
});

test('PSE-T4 §2b batch files go only after the last COMMIT', async (t) => {
  const w = await desk(t); const file = batch(w); let commits = 0; const { db, parts } = watchDb(w.dbs[1], { commit: () => { commits++; assert.ok(existsSync(file), 'removed before a COMMIT'); } });
  await w.collectNew({ db }); assert.equal(commits, parts.length); assert.ok(commits >= 3); assert.ok(!existsSync(file));
});

test('PSE-T4 §3 after a fault the kept list is the table; nothing waits after the swap', async (t) => {
  const w = await desk(t); const api = await import('../src/flowapi.mjs'); assert.equal(typeof api.openFlowCache, 'function', 'flowapi.mjs exports openFlowCache');
  const cache = api.openFlowCache({ db: w.dbs[1], config: w.config, now: () => w.now }); await cache.refresh(); assert.equal(cache.rows().length, N); let n = 0; const { db } = watchDb(w.dbs[1], { upsert: () => { if (++n === 250) throw new Error('zz disk'); } });
  const loop = api.flowRefresher({ everyMs: 1e9, log: () => {}, run: async () => { try { await w.collectNew({ db }); } finally { await cache.refresh(); } } }); const first = loop.tick(); loop.stop(); await first; assert.match(loop.status().lastError, /zz disk/);
  same('the kept list after the fault', w.nu.listAgents(w.dbs[1], { config: w.config }), cache.rows()); assert.ok(new Set(cache.rows().map(version)).size === 2, 'the first part is in it');
  w.now += 30 * S; await w.collectNew(); const was = cache.rows(); let early = false, over = false; await perTurn(() => cache.refresh().then(() => { over = true; }), () => { if (!over && cache.rows() !== was) early = true; }); assert.equal(early, false, 'the new list was in while refresh() still waited'); assert.notEqual(cache.rows(), was);
  // The desk's own run (main() starts a whole desk, so its text is read here): refresh sits in the finally of the collect.
  const text = startText(); assert.match(text, /try\s*\{[^{}]*await collect\([\s\S]{0,600}?\}\s*finally\s*\{[^}]*await [\w.?]+\.refresh\(\)/);
});

test('PSE-T4 §4 the disk: FULL only for a round with batch files; one checkpoint after the last part', async (t) => {
  const w = await desk(t, { onDisk: true }); const real = w.dbs[1]; const get = (name) => Object.values(real.prepare(`PRAGMA ${name}`).get())[0]; real.exec('PRAGMA synchronous = NORMAL'); const NORMAL = 1, FULL = 2; assert.equal(get('synchronous'), NORMAL);
  const round = async (hooks = {}) => { const seen = [], auto = [], checks = []; const { db, parts } = watchDb(real, { ...hooks, commit: () => { seen.push(get('synchronous')); auto.push(get('wal_autocheckpoint')); }, pragma: (sql, cur) => { if (/wal_checkpoint/i.test(sql)) checks.push([parts.length, cur]); } }); let error = null; try { await w.collectNew({ db }); } catch (e) { error = e; } w.now += 30 * S; return { seen, auto, checks, parts, error }; };
  let r = await round(); assert.equal(r.error, null); assert.deepEqual([...new Set(r.seen)], [NORMAL], 'no batch file: never FULL'); assert.deepEqual([...new Set(r.auto)], [0], 'no automatic checkpoint inside a part'); assert.deepEqual(r.checks, [[r.parts.length, null]], 'one checkpoint, after the last COMMIT');
  batch(w); r = await round(); assert.equal(r.seen.at(-1), FULL, 'the last COMMIT before the file is removed is FULL'); assert.equal(get('synchronous'), NORMAL, 'the former value is back');
  batch(w); let n = 0; r = await round({ begin: (k) => { n = k; }, upsert: () => { if (n >= 2) throw new Error('zz disk'); } }); assert.match(String(r.error), /zz disk/); assert.equal(get('synchronous'), NORMAL, 'also after a fault');
  real.exec('PRAGMA synchronous = FULL'); batch(w); r = await round(); assert.equal(r.error, null); assert.equal(get('synchronous'), FULL, 'a handle that was FULL stays FULL'); assert.ok(TABLES.flow_agent);
});
