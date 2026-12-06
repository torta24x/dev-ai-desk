// DDN-T21 DDN-T22 [sev:high] Dev Desk T-0097 rework r1 (final review fixes 1 and 3, server half).
// Owner words (2026-12-05, verbatim): "if there are any changes, it again goes back to one of the Opus module to rework on it,
// and then finally when it is done, it shows up there."
// DDN-T21 chainEdges: a run's red search stops at the next run of ANY module; the same-module key is for the rerun link only;
//          a recorded promptLoop run > plan step decides which run is red when runs interleave.
// DDN-T22 chainEdges + chainStages + buildFlow: every edge into or out of a rework node carries loop 'rework' (the one field the
//          client reads), whatever the label says; no other edge does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';

const NOW = Date.parse('2026-12-05T08:00:00Z');
const MIN = 60_000, HOUR = 60 * MIN;
const A = (id, role, round, module, i) => ({ id, started: NOW - HOUR + i * MIN, role, round, ...(module ? { module } : {}) });
const find = (edges, k) => edges.find((e) => `${e.from}>${e.to}` === k);
const sig = (e) => (e ? [e.loop, e.label ?? ''] : null);

// ---- DDN-T21 ----
test('DDN-T21 chainEdges: red search stops at the next run of any module; a recorded run > plan step wins when runs interleave', () => {
  // W1 finishes green, then W2 goes red, then plan r2
  const ag = [A('b1', 'build', null, 'W1', 1), A('t1', 'test', null, 'W1', 2), A('b2', 'build', null, 'W2', 3), A('t2', 'test', null, 'W2', 4),
    A('ra', 'run', 1, 'W1', 5), A('rb', 'run', 1, 'W2', 6), A('p2', 'plan', 2, null, 7), A('v1', 'review', null, null, 8), A('f1', 'final', 1, null, 9)];
  const e = C.chainEdges(ag, []);
  assert.equal(find(e, 'ra>p2'), undefined, 'the green W1 run has no red arrow to plan r2');
  assert.deepEqual(sig(find(e, 'ra>v1')), ['forward', 'green'], 'W1 green to the review');
  assert.deepEqual(sig(find(e, 'ra>f1')), ['forward', 'green'], 'W1 green to the final');
  assert.deepEqual(sig(find(e, 'rb>p2')), ['back', 'red'], 'the W2 run is red');
  assert.equal(find(e, 'rb>v1'), undefined, 'the red run has no green arrow');
  // the other interleave: W2 (red) first, W1 (green) last before the plan; the record names the red run
  const swap = [A('rb', 'run', 1, 'W2', 5), A('ra', 'run', 1, 'W1', 6), A('p2', 'plan', 2, null, 7), A('v1', 'review', null, null, 8), A('f1', 'final', 1, null, 9)];
  const RED_W2 = [{ round: 1, from: 'run', to: 'plan', toRound: 2, module: 'W2', verdict: 'red', note: 'W2 page suite 3 red' }];
  const s = C.chainEdges(swap, RED_W2);
  assert.deepEqual([...sig(find(s, 'rb>p2')), find(s, 'rb>p2')?.note], ['back', 'red', 'W2 page suite 3 red'], 'recorded red run');
  assert.equal(find(s, 'ra>p2'), undefined, 'the order alone would make W1 red; the record says W2');
  assert.deepEqual(sig(find(s, 'ra>v1')), ['forward', 'green'], 'W1 goes green');
  assert.deepEqual(sig(find(s, 'ra>f1')), ['forward', 'green']);
  for (const k of ['rb>v1', 'rb>f1']) assert.equal(find(s, k), undefined, `recorded red: no ${k}`);
  // the rerun link stays per module: W1, W2, W1 again with nothing between links W1 to its rerun only
  const rr = [A('ra', 'run', 1, 'W1', 1), A('rb', 'run', 1, 'W2', 2), A('rc', 'run', 2, 'W1', 3), A('f1', 'final', 1, null, 4)];
  const er = C.chainEdges(rr, []);
  assert.deepEqual(sig(find(er, 'ra>rc')), ['forward', ''], 'same-module rerun link');
  assert.equal(find(er, 'ra>rb'), undefined, 'no run-to-run link across modules');
  assert.deepEqual(sig(find(er, 'rb>f1')), ['forward', 'green']);
});

// ---- DDN-T22 ----
const LOOP = [A('p1', 'plan', 1, null, 1), A('c1', 'check', 1, null, 2), A('b1', 'build', null, 'W1', 3), A('t1', 'test', null, 'W1', 4),
  A('ra', 'run', 1, 'W1', 5), A('v1', 'review', null, null, 6), A('f1', 'final', 1, null, 7), A('w1', 'rework', 1, 'W1', 8),
  A('r2', 'run', 2, 'W1', 9), A('f2', 'final', 2, null, 10)];

test('DDN-T22 every edge into or out of a rework node carries loop rework; no other edge does', () => {
  const e = C.chainEdges(LOOP, []);
  assert.deepEqual(sig(find(e, 'f1>w1')), ['rework', 'rework'], 'final > rework');
  assert.deepEqual(sig(find(e, 'w1>r2')), ['rework', ''], 'rework > run');
  // a recorded verdict of any spelling keeps its label; the loop field is what marks the edge
  const rec = C.chainEdges(LOOP, [{ round: 1, from: 'final', to: 'rework', verdict: 'Rework: fix X', note: 'n' },
    { round: 1, from: 'rework', to: 'run', toRound: 2, verdict: 'fixed' }]);
  assert.deepEqual(sig(find(rec, 'f1>w1')), ['rework', 'Rework: fix X']);
  assert.deepEqual(sig(find(rec, 'w1>r2')), ['rework', 'fixed'], 'a recorded rework > run step');
  for (const x of [e, rec]) for (const ed of x)
    assert.equal(ed.loop === 'rework', ed.from === 'w1' || ed.to === 'w1', `${ed.from}>${ed.to}: rework iff it touches the rework`);
  // chainStages: rework with no run yet > final r2 placeholder
  const open = LOOP.slice(0, 8);
  const st = C.chainStages(open, C.chainEdges(open, []), { ticket: 'T-0400' });
  assert.equal(find(st.edges, 'w1>stage:T-0400:final:r2')?.loop, 'rework', 'rework > next final placeholder');
  for (const ed of st.edges) if (ed.from !== 'w1' && ed.to !== 'w1') assert.notEqual(ed.loop, 'rework', `${ed.from}>${ed.to}`);
  // buildFlow: a rework that no chain edge leads out of still marks its fallback edge
  const T = 'T-0440';
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const rows = [['f1', `final ${T} r1: consolidate`, 1], ['w1', `rework ${T} r1: W1 fix`, 2], ['f2', `final ${T} r2: consolidate`, 3]];
  for (const [id, name, i] of rows) ins.run(id, 'S0', 'S0', 'helper', name, name, T, 'claude-opus-5-5', 'ended', null, NOW - 40 * MIN + i * MIN, NOW - 40 * MIN + i * MIN + 30_000, NOW, null);
  const g = K.buildFlow(db, { now: NOW, config: { flow: { chainSince: '2026-12-04' } }, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  const touching = g.edges.filter((x) => x.from === 'w1' || x.to === 'w1');
  assert.ok(touching.length >= 2, `rework has edges in and out: ${JSON.stringify(touching)}`);
  for (const ed of touching) assert.equal(ed.loop, 'rework', `${ed.from}>${ed.to} carries loop rework`);
  for (const ed of g.edges) if (ed.from !== 'w1' && ed.to !== 'w1') assert.notEqual(ed.loop, 'rework', `${ed.from}>${ed.to}`);
});

// rework r2, review 2 fix 3: loop 'rework' marks an edge between a rework and the chain (a chain-role card, a stage
// placeholder, the next card); a plain helper the rework started hangs off it with no loop, like any helper edge.
test('DDN-T22 rework r2 fix 3: a rework > helper edge carries no loop; the rework chain edges keep loop rework', () => {
  const T = 'T-0441';
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const rows = [['f1', 'S0', `final ${T} r1: consolidate`, 1], ['w1', 'S0', `rework ${T} r1: W1 fix`, 2], ['h1', 'w1', 'Explore the W1 page code', 3],
    ['r2', 'S0', `run ${T} r2: W1 suite`, 4], ['f2', 'S0', `final ${T} r2: consolidate`, 5]];
  for (const [id, parent, name, i] of rows) ins.run(id, 'S0', parent, 'helper', name, name, T, 'claude-opus-5-5', 'ended', null, NOW - 40 * MIN + i * MIN, NOW - 40 * MIN + i * MIN + 30_000, NOW, null);
  const g = K.buildFlow(db, { now: NOW, config: { flow: { chainSince: '2026-12-04' } }, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  const h = find(g.edges, 'w1>h1');
  assert.ok(h, `the rework has an edge to its helper: ${JSON.stringify(g.edges.filter((x) => x.from === 'w1'))}`);
  assert.equal(h.loop, undefined, `w1>h1 carries no loop (${h.loop})`);
  assert.equal(find(g.edges, 'f1>w1')?.loop, 'rework', 'final > rework keeps loop rework');
  assert.equal(find(g.edges, 'w1>r2')?.loop, 'rework', 'rework > run keeps loop rework');
});
