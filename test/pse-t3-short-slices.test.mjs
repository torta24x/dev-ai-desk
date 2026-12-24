// PSE-T3 [sev:high] Dev Desk T-0237: a collector round never holds the desk over 100 ms.
// Owner words: none (a session finding: the desk paused 0.3 to 0.9 s every 30 s).
// The sizes of the real desk, invented: 4,000 chat files (3,750 helpers with metas), 6 more of 8 MB, 2,000 processes, 240 tickets.
// §1 always runs, whatever the load: CPU time of the longest slice between two turns of the loop, measured here and given
//    by lastWork(), and rows per transaction, in a first, a quiet and a grown round. Limits 100 ms and 200 rows never move.
// §2 a machine file of 450 agents is written in 3 parts · §3 the wall clock, by the FRZ-T1 method: pairs of a quiet window
//    and a round; a pair counts when its quiet window stayed at 50 ms or under; no pair counts = skip, NOT RUN, not a pass.
//    Each pair tells the longest COMMIT and the checkpoint too: a wait for the disk is no CPU time, so §1 cannot see it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { openSync, writeSync, closeSync } from 'node:fs';
import { world, watchDb, perTurn, newCollector, user, said, title, ticket, macAgent, macFile, rowsOf, NOW, S, MIN, HOUR } from './helpers/pse-fixture.mjs';

const MAX = 100, ROWS = 200, CALM = 50, T = NOW - HOUR; const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const LEADS = 250, KIDS = 15; const id = (i) => `00000000-zzzz-4bbb-8ccc-${String(i).padStart(12, '0')}`; const lead = (i) => `-work-p${i % 9}/${id(i)}.jsonl`;
const undo = []; after(() => undo.forEach((f) => f()));
let kept = null; // built once: about 8,000 small files and 48 MB
async function desk(t) {
  if (kept) return kept; const w = await world({ after: (f) => undo.push(f) }, { empty: true, onDisk: true }); const words = 'some words of a made up prompt that names no one. '.repeat(60);
  for (let i = 0; i < LEADS; i++) { const cwd = `/work/p${i % 9}`, o = { cwd, branch: i % 5 ? 'main' : `feature/zz-${i % 240}` };
    w.write(lead(i), [title(`lead ${i}`), user(`job ${i} ${words}`, T, o), said(`m${i}`, T + S, { ...o, text: `result ${words}` })], NOW - (i % 50 ? 2 * HOUR : 10 * S));
    for (let k = 0; k < KIDS; k++) { const p = lead(i).replace('.jsonl', `/subagents/agent-k${i}x${k}.jsonl`); w.write(p, [user(`part ${k} ${words}`, T, o), said(`k${i}-${k}`, T + S, { ...o, text: `result ${words}` })], NOW - HOUR); w.meta(p, { name: `kid ${i} ${k}`, description: `kid ${k}`, finished: k % 2 === 0 }); } }
  const pad = 'x'.repeat(700); w.big = [];
  for (let f = 0; f < 6; f++) { const p = `-work-big/${id(9000 + f)}.jsonl`; w.write(p, ''); const fd = openSync(w.path(p), 'w'); let size = 0, n = 0; while (size < 8 * 1024 * 1024) { let s = ''; for (let k = 0; k < 500; k++) s += said(`b${f}-${n++}`, T, { text: pad }) + '\n'; size += writeSync(fd, s); } closeSync(fd); w.touch(p, NOW - MIN); w.big.push(p); }
  for (let i = 0; i < 2000; i++) w.pid(1000 + i, { ppid: i % 40 ? 1000 + i - 1 : 1, kb: 100, ...(i % 40 ? {} : { comm: 'claude', argv: ['claude', id(i / 40 * 50 % LEADS)] }) });
  w.tickets = Array.from({ length: 240 }, (_, i) => ticket(`T-${1000 + i}`, i % 3 ? { agent: `kid ${i} 1` } : { branch: `feature/zz-${i}` })); w.now = NOW; w.dbs[1].exec('PRAGMA synchronous = NORMAL'); return (kept = w); // as the desk's own handle
}
const grow = (w, step) => { for (let i = 0; i < 30; i++) { const p = i < 24 ? lead(i * 7) : w.big[i - 24]; if (i < 24) w.add(p, [said(`g${step}-${i}`, T + step, { text: `grown ${step}` })], w.now - S); else w.touch(p, w.now - S - step); } };
// first, quiet, grown; `run` measures one round.
async function three(w, step, run) {
  w.nu = await newCollector(); const out = {}; w.now += 30 * S; out.first = await run('first'); w.now += 30 * S; out.quiet = await run('quiet'); w.now += 30 * S; grow(w, step); out.grown = await run('grown'); return out;
}

test('PSE-T3 §1 at any load: no slice over 100 ms of CPU time, no transaction over 200 rows', async (t) => {
  const w = await desk(t); const best = {}, told = {};
  for (let k = 1; k <= 3; k++) { // CPU time still moves a little (a neighbour on the core, the collector of garbage): the best of three counts, a real block is there every time
    const r = await three(w, k, async (kind) => { const { db, parts } = watchDb(w.dbs[1]); const m = await perTurn(() => w.collectNew({ db })); assert.equal(m.value.agents, LEADS * (KIDS + 1) + 6);
      const rows = parts.map((p) => p.upserts); assert.equal(rows.reduce((a, b) => a + b, 0), m.value.agents, 'every row is compared with the table in every round, inside a transaction'); assert.ok(Math.max(...rows) <= ROWS, `${kind}: ${Math.max(...rows)} rows in one transaction`);
      const l = w.nu.lastWork?.(); assert.ok(l, 'collector.mjs exports lastWork'); assert.equal(l.maxRowsPerTxn, Math.max(...rows)); assert.equal(l.txns, parts.length); return { cpu: Math.round(m.cpuMs), told: Math.round(l.longestCpuMs), turns: m.turns, commit: Math.round(Math.max(...parts.map((p) => p.commitMs))), phases: l.phases }; });
    t.diagnostic(JSON.stringify(r)); for (const [kind, x] of Object.entries(r)) { best[kind] = Math.min(best[kind] ?? Infinity, x.cpu); told[kind] = Math.min(told[kind] ?? Infinity, x.told); }
    if ([...Object.values(best), ...Object.values(told)].every((x) => x <= MAX)) break;
  }
  for (const kind of ['first', 'quiet', 'grown']) { assert.ok(best[kind] <= MAX, `${kind}: a slice of ${best[kind]} ms of CPU time (${JSON.stringify(best)})`); assert.ok(told[kind] <= MAX, `${kind}: lastWork() says ${told[kind]} ms`); }
});

test('PSE-T3 §2 450 agents of another machine go in parts of 200, and the prompts are read in slices', async (t) => {
  const w = await world(t, { empty: true }); w.inbox('mac.json', macFile(Array.from({ length: 450 }, (_, i) => macAgent(`q${i}`, { prompt: 'zz words '.repeat(2000) }))), NOW - S);
  const { db, parts } = watchDb(w.dbs[1]); const m = await perTurn(() => w.collectNew({ db })); const rows = parts.map((p) => p.upserts).filter(Boolean);
  assert.equal(rows.reduce((a, b) => a + b, 0), 450); assert.ok(rows.length >= 3 && Math.max(...rows) <= ROWS, `parts: ${rows}`); assert.equal(rowsOf(w.dbs[1], 'flow_agent').length, 450); assert.equal(w.nu.lastWork?.().maxRowsPerTxn, Math.max(...rows)); assert.ok(m.cpuMs <= MAX, `a slice of ${Math.round(m.cpuMs)} ms`); assert.ok(w.nu.lastWork().phases.inbox, 'the inbox has its own figure');
});

test('PSE-T3 §3 on the wall clock: no block over 100 ms in a first, a quiet and a grown round', async (t) => {
  const w = await desk(t); const block = async (fn) => { const h = monitorEventLoopDelay({ resolution: 10 }); h.enable(); await nap(30); h.reset(); await nap(30); await fn(); await nap(40); h.disable(); return Math.round(h.max / 1e6); };
  const tries = { first: [], quiet: [], grown: [] }, ok = (x) => x.calm <= CALM && x.ms <= MAX;
  for (let k = 11; k <= 13; k++) { const r = await three(w, k, async () => ({ calm: await block(() => nap(1000)), ...await (async () => { const { db, waits } = watchDb(w.dbs[1]); const ms = await block(() => w.collectNew({ db })); return { ms, ...waits() }; })() })); t.diagnostic(JSON.stringify(r)); for (const kind of Object.keys(tries)) tries[kind].push(r[kind]); if (Object.values(tries).every((l) => l.some(ok))) return; }
  const red = Object.entries(tries).filter(([, l]) => !l.some(ok) && l.some((x) => x.calm <= CALM)); if (red.length) assert.fail(`a block over ${MAX} ms: ${JSON.stringify(red)}`);
  t.skip(`NOT RUN: this machine was too busy: ${JSON.stringify(tries)}`);
});
