// PSE-T7 [sev:high] Dev Desk T-0237: a GET of the Flow card holds the desk 100 ms or less, with 4,000 agents.
// Owner words: none (a session finding: GET /api/flow held it 283 to 394 ms, /api/flow/usage 132 to 144 ms).
// §1 no clock at all: a GET reads not one agent row from the database, a second page and a 304 not one row of anything
// §2 CPU time of the desk's own thread, waiting for a core not counted: the longest stretch without a yield is 100 ms or less,
//    in the first GET after a round, the second, the 304, usage, the board, and while the list is read again
// §3 the wall clock, FRZ-T1's way: a pair counts when its quiet window stayed at 50 ms or under; no such pair = NOT RUN, no pass
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Agent, request } from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import * as api from '../src/flowapi.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { CONFIG, FLOW_CONFIG, H, MIN, openDb, putAgent, putTask } from './fixtures/pse/flow-rows.mjs';

const MAX = 100, CALM = 50, AGENTS = 4000, TICKETS = 240, NOW = Date.parse('2026-12-24T09:00:00Z');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
let d; // one board for all: 4,000 agents, 20,000 characters each, over six days (a third of them in the longest window)

before(async () => {
  if (typeof api.openFlowCache !== 'function') return; // each test says so itself
  const real = openDb(); real.exec('BEGIN'); const words = 'pelican invoice line of made-up words '.repeat(600);
  for (let i = 0; i < AGENTS; i++) { const last = NOW - Math.round((i * 6 * 24 * H) / AGENTS); const role = ['build', 'test', 'run', 'plan'][i % 4]; const key = i % 12 ? `T-${1000 + (i % TICKETS)}` : null; const lead = i % 11 === 0;
    putAgent(real, { id: `zz-${i}`, session: `zz-${i - (i % 11)}`, parent: lead ? null : `zz-${i - (i % 11)}`, kind: lead ? 'lead' : 'helper', ticket: key, state: i < 25 ? 'active' : 'ended', last, started: last - 20 * MIN, name: lead ? `zz-lead-${i}` : `${role} ${key ?? 'T-1000'} r1: part ${i}`,
      description: lead ? null : `${role} ${key ?? 'T-1000'}${role === 'run' || role === 'plan' ? ' r1' : ''}: part ${i}`, model: ['claude-opus-zz', 'claude-sonnet-zz', 'claude-fable-zz'][i % 3], prompt: `Job ${i}\n${words}`.slice(0, 20_000), result: `${words.slice(0, 1900)}\n${i} passed, 1 failed`,
      files: Array.from({ length: 12 }, (_, k) => `/work/zz-${i % 9}/f${k}.mjs`), cwd: `/work/zz-${i % 9}`, repo: `zz-${i % 9}` }); if (!lead && i >= 25) putTask(real, { id: `zz-${i}`, finished: last, ticket: key }); }
  real.exec('COMMIT');
  const read = { agents: 0, all: 0 }; // rows that went from the database to a caller
  const db = { exec: (s) => real.exec(s), prepare(sql) { const st = real.prepare(sql); const agents = /\bFROM\s+flow_agent\b/i.test(sql) && !/count\s*\(/i.test(sql); const quiet = /^\s*PRAGMA/i.test(sql); const add = (n) => { if (quiet) return; read.all += n; if (agents) read.agents += n; };
    return new Proxy(st, { get: (x, k) => { const f = x[k]; if (typeof f !== 'function') return f; if (k === 'all') return (...a) => { const v = x.all(...a); add(v.length); return v; }; if (k === 'get') return (...a) => { const v = x.get(...a); if (v) add(1); return v; };
      if (k === 'iterate') return function* (...a) { for (const v of x.iterate(...a)) { add(1); yield v; } }; return f.bind(x); } }); } };
  const config = FLOW_CONFIG(), clock = { t: NOW }; const now = () => clock.t; const store = openStore(':memory:', { ...CONFIG, maxBuilding: 999, similarAt: 1 });
  for (let i = 0; i < TICKETS; i++) store.createTicket({ version: 'zz', category: 'zz', feature: `zz-${i}`, name: `Made-up ticket ${i}`, ownerWords: `words ${i}` }, 'manager');
  const keys = store.list().map((t) => t.key).sort(); real.exec('BEGIN'); const move = real.prepare('UPDATE flow_agent SET ticket = ?, name = replace(name, ?, ?), description = replace(description, ?, ?) WHERE ticket = ?');
  keys.forEach((k, i) => { const old = `T-${1000 + i}`; move.run(k, old, k, old, k, old); }); real.exec('COMMIT'); // the board's own keys
  const plain = { db, config, credentialsFile: null, status: () => ({ runs: 1, lastAt: clock.t }), now }; const cache = api.openFlowCache({ db, config, maxAgeMs: 30_000, now }); await cache.refresh();
  const listen = async (flow) => { const server = createDeskServer(store, { flow }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const agent = new Agent({ keepAlive: true });
    const get = (path, tag) => new Promise((ok, bad) => { const q = request({ host: '127.0.0.1', port: server.address().port, path, agent, headers: { 'x-desk-user': 'manager', 'accept-encoding': 'gzip', ...(tag ? { 'if-none-match': tag } : {}) } }, (a) => { let bytes = 0; a.on('data', (c) => (bytes += c.length)); a.on('end', () => ok({ status: a.statusCode, tag: a.headers.etag, bytes })); }); q.on('error', bad); q.end(); });
    return { get, close: () => { agent.destroy(); server.closeAllConnections(); server.close(); } }; };
  const kept = await listen({ ...plain, cache }), old = await listen(plain); await kept.get('/api/flow/agents?limit=1'); await old.get('/api/flow/agents?limit=1');
  d = { read, cache, clock, kept, old, round: async () => { clock.t += 1000; await cache.refresh(); } };
});
after(() => { d?.kept.close(); d?.old.close(); });
const ready = () => assert.ok(d, 'src/flowapi.mjs gives openFlowCache');
const rowsOf = async (fn) => { const a = { ...d.read }; const v = await fn(); return { agents: d.read.agents - a.agents, all: d.read.all - a.all, v }; };

test('PSE-T7 §1 a GET reads no agent row; a second page and a 304 read nothing', async () => {
  ready(); const old = await rowsOf(() => d.old.get('/api/flow')); assert.ok(old.agents >= AGENTS, `the counter works: without the kept list it is ${old.agents} rows`);
  for (const path of ['/api/flow', '/api/flow?window=48h', '/api/flow/usage']) { await d.round(); const first = await rowsOf(() => d.kept.get(path)); assert.equal(first.v.status, 200); assert.ok(first.v.bytes > 100); assert.equal(first.agents, 0, `${path}: first after a round`);
    const second = await rowsOf(() => d.kept.get(path)); assert.equal(second.v.status, 200); assert.equal(second.all, 0, `${path}: a second page`); const third = await rowsOf(() => d.kept.get(path, first.v.tag)); assert.equal(third.v.status, 304, path); assert.equal(third.all, 0, `${path}: a 304`); }
  await d.round(); assert.equal((await rowsOf(() => d.kept.get('/api/board'))).agents, 0, 'the board');
  const again = await rowsOf(d.round); assert.equal(again.agents, AGENTS, 'a round reads the table once');
});

// The longest stretch between two turns of the loop, in CPU time of this thread. The pages' side of a GET only counts bytes.
async function longestCpu(fn) {
  const cpu = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; };
  let max = 0, over = false, last = cpu(); const beat = () => { const t = cpu(); if (t - last > max) max = t - last; last = t; if (!over) setImmediate(beat); }; setImmediate(beat);
  try { await fn(); await new Promise((r) => setImmediate(r)); } finally { over = true; } const t = cpu(); return Math.max(max, t - last);
}
// The same work at least three times: the least is what the work costs, the rest is the machine (a core shared with others makes CPU time
// longer too, up to double here at load 19). So a figure over the limit is measured again, up to ten times; the limit never moves.
async function cost(prepare, fn) { let least = Infinity; for (let i = 0; i < 3 || (least > MAX && i < 10); i++) { const p = await prepare(); least = Math.min(least, await longestCpu(() => fn(p))); } return least; }

test('PSE-T7 §2 CPU time: no stretch without a yield is over 100 ms', async (t) => {
  ready(); assert.equal(typeof process.threadCpuUsage, 'function', 'this Node counts the CPU time of one thread'); const tagOf = async (p) => (await d.kept.get(p)).tag; const none = async () => {};
  const got = {
    'GET /api/flow, first after a round': await cost(d.round, () => d.kept.get('/api/flow')), 'GET /api/flow, second page': await cost(none, () => d.kept.get('/api/flow')), 'GET /api/flow, 304': await cost(() => tagOf('/api/flow'), (tag) => d.kept.get('/api/flow', tag)),
    'GET /api/flow, longest window, first after a round': await cost(d.round, () => d.kept.get('/api/flow?window=48h')), 'GET /api/flow, longest window, 304': await cost(() => tagOf('/api/flow?window=48h'), (tag) => d.kept.get('/api/flow?window=48h', tag)),
    'GET /api/flow/usage, first after a round': await cost(d.round, () => d.kept.get('/api/flow/usage')), 'GET /api/board, first after a round': await cost(d.round, () => d.kept.get('/api/board')), 'the list read again': await cost(none, d.round) };
  const before_ = { flow: await cost(none, () => d.old.get('/api/flow')), usage: await cost(none, () => d.old.get('/api/flow/usage')) }; assert.ok(before_.flow > MAX, 'the ruler works: the old way is over the limit');
  for (const [k, v] of Object.entries(got)) t.diagnostic(`${k}: ${v.toFixed(1)} ms`); t.diagnostic(`without the kept list: flow ${before_.flow.toFixed(1)} ms, usage ${before_.usage.toFixed(1)} ms`);
  const over = Object.entries(got).filter(([, v]) => v > MAX).map(([k, v]) => `${k}: ${Math.round(v)} ms`); assert.deepEqual(over, []);
});

async function longestBlock(fn) { const h = monitorEventLoopDelay({ resolution: 10 }); h.enable(); await nap(30); h.reset(); await nap(30); await fn(); await nap(40); h.disable(); return h.max / 1e6; }
test('PSE-T7 §3 the wall clock: no block over 100 ms on a calm machine', async (t) => {
  ready(); const tries = [];
  for (let i = 0; i < 3; i++) { const quiet = await longestBlock(() => nap(1000)); await d.round(); const flow = await longestBlock(() => d.kept.get('/api/flow')); const usage = await longestBlock(() => d.kept.get('/api/flow/usage'));
    const one = { quiet: Math.round(quiet), flow: Math.round(flow), usage: Math.round(usage) }; tries.push(one); t.diagnostic(JSON.stringify(one)); if (one.quiet <= CALM && one.flow <= MAX && one.usage <= MAX) return; }
  if (!tries.some((x) => x.quiet <= CALM)) return t.skip(`NOT RUN: this machine was too busy, quiet windows held ${tries.map((x) => x.quiet).join(', ')} ms`);
  assert.fail(`a block over ${MAX} ms: ${JSON.stringify(tries.filter((x) => x.quiet <= CALM))}`);
});
