// FAP-T1 FAP-T2 FAP-T3 FAP-T4 FAP-T5 FAP-T6 FAP-T7 [sev:high] Dev Desk T-0137 (T-0139 W3): /api/flow carries the look switch and a detail map for the hover card.
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more details in simple language."
// FAP-T1 look: config.flow.look "r14" gives payload.look "r14"; absent, null, "", "x", true give no look key.
// FAP-T2 detail: started and last per agentId equal the db row; only lead and helper nodes with an agentId have an entry; stage nodes none.
// FAP-T3 blockedText: one line, at most 80 chars, absent for null, empty or blank text.
// FAP-T4 runCountsOf: node:test summary, "N passed, M failed", "Tests: P pass, F fail", last match wins, a lone half or no numbers is null.
// FAP-T5 the payload nodes deep-equal buildFlow's nodes (detail never rides on a node); no db means no detail key and no throw.
// FAP-T6 /api/flow/agents and /api/flow/tasks answer the same JSON with and without the look.
// FAP-T7 one /api/flow call reads flow_agent as often as before (no query per node); a quiet window (newest chain) still has detail.
// Seams: flowRoute and runCountsOf in src/flowapi.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as API from '../src/flowapi.mjs';
const { flowRoute } = API;
const runCountsOf = (t) => API.runCountsOf(t);

const MIN = 60_000;
const T1 = 'T-9301';
const OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', FABLE = 'claude-fable-5-2';
const NODE_SUMMARY = 'ran the suite\n# tests 43\n# suites 0\n# pass 41\n# fail 2\n# cancelled 0\n';

// copied from test/r14-graph-shots.test.mjs flowDb, plus the blocked and result columns
function flowDb(now, rows, ageMs = 40 * MIN) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, blocked, result, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,'[]','{}','{}',0,?,?,?,NULL)`);
  rows.forEach(([id, parent, kind, name, model, state, blocked, result], i) => {
    ins.run(id, 'S9301', parent, kind, name, name, T1, model, state, blocked, result, now - ageMs + i * MIN, state === 'active' ? now : now - ageMs + i * MIN + 30_000, now);
  });
  return db;
}
const ROWS = [
  ['lead', 'S9301', 'lead', `lead ${T1}`, OPUS, 'active', null, null],
  ['p1', 'lead', 'helper', `plan ${T1} r1: ZZ probe plan`, FABLE, 'ended', null, null],
  ['b1', 'lead', 'helper', `build ${T1}: W1 ZZ probe build`, SONNET, 'ended', null, null],
  ['rn1', 'lead', 'helper', `run ${T1}: W1 ZZ probe run`, SONNET, 'ended', null, NODE_SUMMARY],
  ['b2', 'lead', 'helper', `build ${T1}: W2 ZZ probe build`, SONNET, 'ended', 'line one\n   line two\t\tthree', null],
];
const seed = (now = Date.now()) => ({ now, db: flowDb(now, ROWS) });
const route = (db, now, path = '/api/flow', config = {}, qs = '') => flowRoute({ db, config, now: () => now, tickets: () => [] }, path, new URLSearchParams(qs));
const rowOf = (db, id) => db.prepare('SELECT * FROM flow_agent WHERE id = ?').get(id);
const agentNodes = (p) => p.nodes.filter((n) => (n.kind === 'lead' || n.kind === 'helper') && n.agentId);

test('FAP-T1 look is sent only for "r14"', () => {
  const { now, db } = seed();
  assert.equal(route(db, now, '/api/flow', { flow: { look: 'r14' } }).look, 'r14');
  for (const v of [undefined, null, '', 'x', true, 'R14']) {
    const p = route(db, now, '/api/flow', { flow: { look: v } });
    assert.equal('look' in p, false, `look ${JSON.stringify(v)} sends no look key`);
  }
  assert.equal('look' in route(db, now, '/api/flow', {}), false);
  assert.equal('look' in route(db, now), false);
});

test('FAP-T2 detail holds started and last per agent id', () => {
  const { now, db } = seed();
  const p = route(db, now);
  assert.ok(p.detail && typeof p.detail === 'object', 'detail map is there when a db is');
  const ids = agentNodes(p).map((n) => n.agentId);
  assert.ok(ids.length >= 4, 'the seed draws its agents');
  for (const id of ['lead', 'p1', 'b1', 'rn1', 'b2']) {
    const r = rowOf(db, id);
    assert.equal(p.detail[id]?.started, r.started, `${id} started`);
    assert.equal(p.detail[id]?.last, r.last, `${id} last`);
  }
  for (const k of Object.keys(p.detail)) assert.ok(ids.includes(k), `${k} is the agentId of a lead or helper node`);
  for (const n of p.nodes.filter((x) => x.kind === 'stage' || x.kind === 'ask' || x.kind === 'ticket' || x.kind === 'next')) assert.equal(p.detail[n.id], undefined, `${n.id} has no entry`);
});

test('FAP-T3 blockedText is one line of at most 80 chars, absent when empty', () => {
  const { now, db } = seed();
  assert.equal(route(db, now).detail.b2.blockedText, 'line one line two three');
  assert.equal('blockedText' in route(db, now).detail.b1, false, 'null blocked has no text');
  const long = 'x'.repeat(200);
  const db2 = flowDb(now, [ROWS[0], ['bl', 'lead', 'helper', `build ${T1}: W1 ZZ probe`, SONNET, 'ended', long, null], ['bn', 'lead', 'helper', `build ${T1}: W2 ZZ probe`, SONNET, 'ended', '', null], ['bw', 'lead', 'helper', `build ${T1}: W3 ZZ probe`, SONNET, 'ended', ' \n\t ', null]]);
  const d = route(db2, now).detail;
  assert.ok(d.bl.blockedText.length > 0 && d.bl.blockedText.length <= 80, `cut to 80, got ${d.bl.blockedText.length}`);
  assert.equal(d.bl.blockedText.includes('\n'), false);
  assert.equal('blockedText' in (d.bn ?? {}), false, 'empty string has no text');
  assert.equal('blockedText' in (d.bw ?? {}), false, 'blank string has no text');
});

test('FAP-T4 runCountsOf reads the last pass and fail pair, never a half', () => {
  const cases = [
    [NODE_SUMMARY, { pass: 41, fail: 2 }],
    ['41 passed, 2 failed', { pass: 41, fail: 2 }],
    ['Tests: 12 pass, 0 fail', { pass: 12, fail: 0 }],
    ['3 passing\n', null],
    ['3 passing, 1 failing', { pass: 3, fail: 1 }],
    ['4 pass, 1 failures', { pass: 4, fail: 1 }],
    ['5 pass, 1 fail\nlater\n9 pass, 0 fail', { pass: 9, fail: 0 }],
    ['# pass 5\n# fail 1\nrerun\n# pass 9\n# fail 0\n', { pass: 9, fail: 0 }],
    ['0 pass, 0 fail', { pass: 0, fail: 0 }],
    ['12 pass', null],
    ['# pass 3\n', null],
    ['2 fail', null],
    ['2 pass\n1 fail', null],
    ['2 passed' + ' '.repeat(60) + '1 failed', null],
    ['100001 pass, 0 fail', null],
    ['all good, nothing to count', null],
    ['', null], [null, null], [undefined, null],
  ];
  for (const [text, want] of cases) assert.deepEqual(runCountsOf(text), want, JSON.stringify(text));
});

test('FAP-T4 the db result feeds runCounts, and only when it matches', () => {
  const { now, db } = seed();
  const d = route(db, now).detail;
  assert.deepEqual(d.rn1.runCounts, { pass: 41, fail: 2 });
  assert.equal('runCounts' in d.b1, false, 'a null result has no counts');
});

test('FAP-T5 payload nodes are buildFlow nodes, untouched; no db means no detail', () => {
  const { now, db } = seed();
  const p = route(db, now, '/api/flow', { flow: { look: 'r14' } });
  const built = K.buildFlow(db, { config: { flow: { look: 'r14' } }, now, from: now - K.windowMs(K.DEFAULT_WINDOW), q: '', tickets: [], chainFlow: null });
  // Δ 2026-12-16 (T-0043 on r14): the route also tags each box with its repo (repoOf, T-0043 W1); the rest is buildFlow's, untouched
  assert.deepEqual(p.nodes.map(({ repo, ...n }) => n), built.nodes);
  for (const n of p.nodes) for (const k of ['started', 'last', 'blockedText', 'runCounts', 'detail']) assert.equal(k in n, false, `${n.id} has no ${k}`);
  let q;
  assert.doesNotThrow(() => { q = flowRoute({ db: null, config: { flow: { look: 'r14' } }, now: () => now, tickets: () => [] }, '/api/flow', new URLSearchParams()); });
  assert.equal('detail' in q, false);
});

test('FAP-T6 agents and tasks answers do not change with the look', () => {
  const { now, db } = seed();
  for (const path of ['/api/flow/agents', '/api/flow/tasks']) {
    const off = JSON.stringify(route(db, now, path, {}, 'state=all'));
    const on = JSON.stringify(route(db, now, path, { flow: { look: 'r14' } }, 'state=all'));
    assert.equal(on, off, path);
  }
});

test('FAP-T7 detail adds no per-node reads of flow_agent', () => {
  const { now, db } = seed();
  const sql = []; const orig = db.prepare.bind(db); db.prepare = (s) => { sql.push(s); return orig(s); };
  route(db, now, '/api/flow', { flow: { look: 'r14' } });
  // B = 3, measured on 2c29a60 (before any W3 flowapi.mjs change): counts, summary live list, buildFlow's agent read
  // Δ 2026-12-16 (T-0043 on r14): + 1 = the repos list (repoList over listAgents), one read per answer, never per node
  const B = 4;
  assert.equal(sql.filter((s) => /FROM flow_agent/.test(s)).length, B);
});

test('FAP-T7 a quiet window (newest chain) still gets detail for the newest agents', () => {
  const now = Date.now();
  const db = flowDb(now, ROWS.map((r) => [...r.slice(0, 5), 'ended', ...r.slice(6)]), 3 * 24 * 60 * MIN);
  const p = route(db, now);
  assert.ok(p.newest, 'the window is quiet, the newest chain is shown');
  const ids = agentNodes(p).map((n) => n.agentId);
  assert.ok(ids.length >= 4, 'newest agents are drawn');
  for (const id of ['lead', 'p1', 'b1', 'rn1']) {
    assert.equal(p.detail?.[id]?.started, rowOf(db, id).started, `${id} started`);
  }
  assert.deepEqual(p.detail?.rn1?.runCounts, { pass: 41, fail: 2 });
});
