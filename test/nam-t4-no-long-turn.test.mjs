// NAM-T4 [sev:high] Dev Desk T-0389 (D13): giving names never holds the desk's loop. A first round over a big old database, a quiet round and a
// kept-list refresh: no slice over 100 ms of CPU, no part over 200 names, a turn between the parts, no turn inside one part's transaction.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Earlier ask it holds (PSE-T3, T-0237 session finding): the desk paused 0.3 to 0.9 s every 30 s; a round never holds it over 100 ms.
// Data: 12,000 stored rows with 8 KB prompts, 9,000 with a role (made-up words, 60 made-up tickets), written the way PSE-T6 writes rows
// (test/fixtures/pse/flow-rows.mjs, the frozen collector makes the tables). The CPU figure is the best of three, as PSE-T3 s1.
// NAM-T4 s1 first round: the 9,000 names are given in parts · s2 a quiet round writes none · s3 cache.refresh() reads the names in one short slice
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { perTurn, newCollector, ticket, NOW } from './helpers/pse-fixture.mjs';
import { openDb, putAgent, FLOW_CONFIG } from './fixtures/pse/flow-rows.mjs';
import { openFlowCache } from '../src/flowapi.mjs';

const ROWS = 12_000, ROLED = 9_000, TICKETS = 60, MAX_CPU = 100, MAX_PART = 200, MAX_STATEMENTS = 450;
const ROLES = ['build', 'test', 'review', 'build', 'test', 'rework r1', 'check r1', 'plan r2', 'context r1'];
const desc = (i) => { const r = ROLES[i % ROLES.length], k = `T-${2000 + (i % TICKETS)}`; const [role, round] = r.split(' '); return round ? `${role} ${k} ${round}: made-up part ${i}` : `${role} ${k}: W${(i % 9) + 1} made-up part ${i}`; };
const prompt = (i) => `Made-up job ${i}\n${'some made-up words of a prompt that names no one. '.repeat(160)}`.slice(0, 8192);

// The ids are scrambled: 7919 and 12,000 share no factor, so every id is used once and the id order is NOT the start order.
function bigDb() {
  const db = openDb(); db.exec('BEGIN');
  for (let i = 0; i < ROWS; i++) putAgent(db, { id: `zz-${String((i * 7919) % ROWS).padStart(6, '0')}`, kind: 'helper', session: 'zz-s', parent: 'zz-s', state: 'ended', description: i < ROLED ? desc(i) : `ops: made-up chore ${i}`, name: `agent ${i}`, prompt: prompt(i),
    started: NOW - 3_600_000 - (ROWS - i) * 1000 + (i % 7), last: NOW - 3_000_000, seen_at: NOW - 100_000, cwd: '/work/zz-alpha', repo: 'zz-alpha' });
  db.exec('COMMIT'); return db;
}
// A handle that notes: statements between two turns of the loop, and each transaction (its flow_name inserts and the turns that came while it was open).
function watch(real) {
  const st = { n: 0, longest: 0, txn: null, parts: [], turns: 0 };
  const note = (sql) => {
    st.n++;
    if (/^\s*BEGIN\b/i.test(sql)) st.txn = { names: 0, turns: 0 };
    else if (st.txn && /INSERT INTO flow_name\b/i.test(sql)) st.txn.names++;
    else if (/^\s*COMMIT\b/i.test(sql) && st.txn) { st.parts.push(st.txn); st.txn = null; }
  };
  const stmt = (sql, s) => new Proxy(s, { get(t, k) { const v = t[k]; return typeof v === 'function' ? (...a) => { if (k === 'run' || k === 'all' || k === 'get') note(sql); return v.apply(t, a); } : v; } });
  const db = new Proxy(real, { get(d, k) { if (k === 'exec') return (sql) => { note(sql); return d.exec(sql); }; if (k === 'prepare') return (sql) => stmt(sql, d.prepare(sql)); const v = d[k]; return typeof v === 'function' ? v.bind(d) : v; } });
  st.turn = () => { st.turns++; st.longest = Math.max(st.longest, st.n); st.n = 0; if (st.txn) st.txn.turns++; };
  return { db, st };
}
const empty = (t) => { const d = mkdtempSync(join(tmpdir(), 'desk-nam4-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const optsOf = (t, db, dir) => ({ db, claudeProjectsDir: dir, procRoot: dir, inboxDir: dir, now: NOW, config: FLOW_CONFIG(), runGit: async () => null,
  boardTickets: Array.from({ length: TICKETS }, (_, i) => ticket(`T-${2000 + i}`, { name: `made-up ticket ${i}` })) });
const count = (db) => db.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND name='flow_name'").get().c ? db.prepare('SELECT count(*) AS c FROM flow_name').get().c : -1;

test('NAM-T4 s1 the first round over 12,000 old rows names 9,000 in parts: short slices, a turn between parts, none inside one', async (t) => {
  const dir = empty(t); let best = Infinity, last = null;
  for (let k = 1; k <= 3; k++) {
    const real = bigDb(), nu = await newCollector(), { db, st } = watch(real);
    const m = await perTurn(() => nu.collect(optsOf(t, db, dir)), st.turn);
    assert.equal(count(real), ROLED, 'every agent with a role has its name (the others have none)'); last = { st, m, real };
    assert.ok(st.parts.length, 'the names were written in transactions');
    best = Math.min(best, m.cpuMs); if (best <= MAX_CPU) break;
  }
  const { st } = last, withNames = st.parts.filter((p) => p.names > 0);
  assert.ok(withNames.length >= ROLED / MAX_PART, `${withNames.length} parts for ${ROLED} names`);
  assert.ok(Math.max(...withNames.map((p) => p.names)) <= MAX_PART, `a part of ${Math.max(...withNames.map((p) => p.names))} names`);
  assert.equal(withNames.reduce((a, p) => a + p.names, 0), ROLED, 'every name is in a part');
  assert.deepEqual(withNames.filter((p) => p.turns > 0).length, 0, 'no turn of the loop inside a transaction that writes names');
  assert.ok(st.longest <= MAX_STATEMENTS, `${st.longest} statements between two turns (at most ${MAX_STATEMENTS})`);
  assert.ok(best <= MAX_CPU, `a slice of ${Math.round(best)} ms of CPU at best (limit ${MAX_CPU})`);
  // The first start gives the numbers in the order the agents began, also for stored agents whose chat file is gone (these rows have none): the start comes from the stored row.
  // Review of T-0389, 12-29: the ids are scrambled above, so a number given in the order of the ids, or of nothing, is caught here.
  const started = new Map(last.real.prepare('SELECT id, started FROM flow_agent').all().map((r) => [r.id, r.started])); const groups = new Map();
  for (const n of last.real.prepare('SELECT id, ticket, letter, n FROM flow_name').all()) { const k = `${n.ticket} ${n.letter}`; (groups.get(k) ?? groups.set(k, []).get(k)).push([n.n, started.get(n.id)]); }
  let checked = 0; for (const [k, list] of groups) { list.sort((a, b) => a[0] - b[0]); assert.deepEqual(list.map((x) => x[0]), list.map((_, i) => i + 1), `${k}: numbers 1..n with no gap`);
    for (let i = 1; i < list.length; i++) { assert.ok(list[i - 1][1] <= list[i][1], `${k}: number ${list[i][0]} began before number ${list[i - 1][0]}`); checked++; } }
  assert.ok(checked > 8000, `${checked} neighbours checked`);
});

test('NAM-T4 s2 a second round over the same rows writes no name and holds the loop no longer', async (t) => {
  const dir = empty(t), real = bigDb(), nu = await newCollector(); await nu.collect(optsOf(t, real, dir)); assert.equal(count(real), ROLED);
  let best = Infinity, inserts = null;
  for (let k = 1; k <= 3; k++) {
    const { db, st } = watch(real); const m = await perTurn(() => nu.collect({ ...optsOf(t, db, dir), now: NOW + 30_000 * k }), st.turn);
    inserts = st.parts.reduce((a, p) => a + p.names, 0); best = Math.min(best, m.cpuMs); assert.equal(inserts, 0, 'a quiet round: 0 names written'); if (best <= MAX_CPU) break;
  }
  assert.ok(best <= MAX_CPU, `a slice of ${Math.round(best)} ms of CPU at best (limit ${MAX_CPU})`);
  assert.equal(count(real), ROLED);
});

test('NAM-T4 s3 the kept list reads the names in the same short turns', async (t) => {
  const dir = empty(t), real = bigDb(), nu = await newCollector(); await nu.collect(optsOf(t, real, dir)); assert.equal(count(real), ROLED);
  let best = Infinity;
  for (let k = 1; k <= 3; k++) {
    const { db, st } = watch(real), cache = openFlowCache({ db, config: FLOW_CONFIG() });
    const m = await perTurn(() => cache.refresh(), st.turn); best = Math.min(best, m.cpuMs);
    assert.ok(cache.rows()?.length >= ROWS, 'the list is kept'); assert.equal(typeof cache.names, 'function', 'the cache keeps the names with the list');
    assert.equal(cache.names()?.size, ROLED, 'all names of the round are kept with the list'); if (best <= MAX_CPU) break;
  }
  assert.ok(best <= MAX_CPU, `a slice of ${Math.round(best)} ms of CPU at best (limit ${MAX_CPU})`);
});
