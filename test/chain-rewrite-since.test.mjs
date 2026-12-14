// DDN-T27 DDN-T28 DDN-T29 DDN-T30 DDN-T31 DDN-T32 DDN-T33 [sev:high] Dev Desk T-0094 W3 (r14 team 1): the rewrite card drawn from a date.
// Owner words (T-0094, 2026-12-05, verbatim): "Even if it is just passing the prompt and it accepting as it is, we should still need to show to
// Fable branches, show exactly each and every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to show,
// accept it as it is. It should be shown exactly with all the"
// Owner words (T-0097, 2026-12-05, verbatim): "for each activity or each code developed by any module, need to be reviewed and tested using this ...
// there should be a final agent that consolidates all of them".
// Owner words (rewrite step, 2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph".
// DDN-T27 config.flow.rewriteSince set, plan started after it, no rewrite agent: stage:<T>:rewrite (skipped, a later step ran) + edge rewrite -> plan; plan before it: no rewrite node.
// DDN-T28 opts.createdAt on or after rewriteSince, no agent: rewrite placeholder pending, expect opus; createdAt before: none.
// DDN-T29 no createdAt: the earliest agent start decides; no agent and no createdAt: no rewrite slot.
// DDN-T30 no rewriteSince: nodes and edges equal today's literals for 3 fixtures (createdAt makes no difference).
// DDN-T31 a real rewrite agent with rewriteSince set: no placeholder, edges are the agent's own.
// DDN-T32 T-0097 through buildFlow with the full flow config: per-module test and run cards, 3 final reviews, final r2 after a rework, Done lit by a clear.
// DDN-T33 src/flow-chain.mjs holds no date literal outside comments.
// Seams: chainStages(agents, edges, opts) and buildFlow(db, opts) public outputs; flow-chain.mjs source text for T33.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIN = 60_000;
const SINCE = '2026-12-13';
const AFTER = Date.parse('2026-12-14T08:00:00Z'), BEFORE = Date.parse('2026-12-10T08:00:00Z');
const T = 'T-0300';
const a = (id, role, round, i, base = AFTER, module) => ({ id, role, round, started: base + i * MIN, ...(module ? { module } : {}) });
const cfg = { flow: { rewriteSince: SINCE } };
const stage = (agents, opts = {}) => C.chainStages(agents, [], { ticket: T, flow: 'medium', config: cfg, ...opts });
const ids = (s) => s.nodes.map((n) => n.id);
const pairs = (s) => s.edges.map((e) => `${e.from}>${e.to}`);
const RW = `stage:${T}:rewrite`;
const PLAN_CHECK = (base) => [a('p1', 'plan', 1, 1, base), a('c1', 'check', 1, 2, base)];

test('DDN-T27 plan started on or after rewriteSince with no rewrite agent: rewrite card skipped + edge to plan; before it: none', () => {
  const s = stage(PLAN_CHECK(AFTER));
  const n = s.nodes.find((x) => x.id === RW);
  assert.ok(n, 'rewrite placeholder drawn');
  assert.equal(n.stage.state, 'skipped', 'a later step ran');
  assert.deepEqual(n.loop, { role: 'rewrite', round: null });
  assert.ok(pairs(s).includes(`${RW}>p1`), 'rewrite -> plan');
  const old = stage(PLAN_CHECK(BEFORE));
  assert.equal(ids(old).includes(RW), false, 'chain started before rewriteSince: no rewrite node');
  assert.equal(pairs(old).some((p) => p.includes(RW)), false);
});

test('DDN-T28 createdAt on or after rewriteSince and no agent: rewrite placeholder pending, expects opus', () => {
  for (const createdAt of [AFTER, new Date(AFTER).toISOString()]) {
    const s = stage([], { createdAt });
    const n = s.nodes.find((x) => x.id === RW);
    assert.ok(n, `placeholder for ${typeof createdAt}`);
    assert.equal(n.stage.state, 'pending');
    assert.equal(n.expect, 'opus');
    assert.ok(pairs(s).includes(`${RW}>stage:${T}:plan`), 'rewrite -> plan placeholder');
  }
  assert.equal(ids(stage([], { createdAt: BEFORE })).includes(RW), false, 'createdAt before rewriteSince: none');
});

test('DDN-T29 no createdAt: the earliest agent start decides; no agent and no createdAt: no rewrite slot', () => {
  const late = [a('p1', 'plan', 1, 1, AFTER), a('c1', 'check', 1, 2, BEFORE - 5 * MIN)]; // earliest = the old check
  assert.equal(ids(stage(late)).includes(RW), false, 'earliest start is before rewriteSince');
  const early = [a('p1', 'plan', 1, 1, BEFORE), a('b', 'build', null, 2, AFTER)];
  assert.equal(ids(stage(early)).includes(RW), false, 'a later agent does not pull the start forward');
  assert.equal(ids(stage([a('p1', 'plan', 1, 1, AFTER)])).includes(RW), true, 'earliest start after rewriteSince');
  assert.equal(ids(stage([])).includes(RW), false, 'no agent and no createdAt');
  assert.equal(ids(stage([], { createdAt: 'not a date' })).includes(RW), false, 'bad createdAt is no start');
});

test('DDN-T30 no rewriteSince: the output is today\'s for 3 fixtures, createdAt or not', () => {
  const nc = { ticket: T, flow: 'medium', config: {} };
  const A = PLAN_CHECK(AFTER);
  const B = [...A, a('b', 'build', null, 3, AFTER, 'W1'), a('t', 'test', null, 4, AFTER, 'W1'), a('r', 'run', 1, 5, AFTER, 'W1')];
  const lit = {
    A: ['stage:T-0300:build,stage:T-0300:test,stage:T-0300:run,stage:T-0300:review,stage:T-0300:final,done:T-0300',
      'c1>stage:T-0300:build,c1>stage:T-0300:test,stage:T-0300:build>stage:T-0300:run,stage:T-0300:test>stage:T-0300:run,stage:T-0300:run>stage:T-0300:review,stage:T-0300:review>stage:T-0300:final,stage:T-0300:final>done:T-0300'],
    B: ['stage:T-0300:review,stage:T-0300:final,done:T-0300', 'r>stage:T-0300:review,stage:T-0300:review>stage:T-0300:final,stage:T-0300:final>done:T-0300'],
    C: ['stage:T-0300:plan,stage:T-0300:check,stage:T-0300:build,stage:T-0300:test,stage:T-0300:run,stage:T-0300:review,stage:T-0300:final,done:T-0300',
      'stage:T-0300:plan>stage:T-0300:check,stage:T-0300:check>stage:T-0300:build,stage:T-0300:check>stage:T-0300:test,stage:T-0300:build>stage:T-0300:run,stage:T-0300:test>stage:T-0300:run,stage:T-0300:run>stage:T-0300:review,stage:T-0300:review>stage:T-0300:final,stage:T-0300:final>done:T-0300'],
  };
  for (const [k, ag] of Object.entries({ A, B, C: [] })) {
    for (const extra of [{}, { createdAt: AFTER }]) {
      const s = C.chainStages(ag, [], { ...nc, perModule: true, ...extra });
      assert.equal(ids(s).join(','), lit[k][0], `${k} nodes ${JSON.stringify(extra)}`);
      assert.equal(pairs(s).join(','), lit[k][1], `${k} edges ${JSON.stringify(extra)}`);
    }
  }
});

test('DDN-T31 a real rewrite agent with rewriteSince set: one rewrite card (the agent), no placeholder', () => {
  const ag = [a('rw', 'rewrite', null, 0), ...PLAN_CHECK(AFTER)];
  const s = stage(ag, { edges: undefined });
  assert.equal(ids(s).includes(RW), false, 'no placeholder next to the agent');
  assert.equal(s.nodes.filter((n) => n.loop?.role === 'rewrite').length, 0, 'the agent is not a placeholder');
  const edges = C.chainEdges(ag);
  assert.ok(edges.some((e) => e.from === 'rw' && e.to === 'p1'), 'the agent\'s own rewrite -> plan edge');
});

test('DDN-T32 T-0097 combined through buildFlow with the full flow config', () => {
  const NOW = Date.parse('2026-12-14T12:00:00Z');
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const row = (id, d, model, i) => ins.run(id, 'S0', 'S0', 'helper', d, d, T, model, 'ended', null, NOW - 40 * MIN + i * MIN, NOW - 40 * MIN + i * MIN + 30_000, NOW, null);
  row('rw', `rewrite ${T}: x`, 'claude-opus-5-5', 1); row('pl', `plan ${T} r1: x`, 'claude-fable-5-2', 2); row('ck', `check ${T} r1: x`, 'claude-opus-5-5', 3);
  row('b1', `build ${T}: W1 x`, 'claude-sonnet-5-5', 4); row('b2', `build ${T}: W2 x`, 'claude-sonnet-5-5', 5);
  const config = { flow: { chainSince: '2026-12-01', moduleSince: '2026-12-05T09:00:00Z', rewriteSince: SINCE,
    finalReviews: ['code-review', 'mattpocock code-review', 'thermo-nuclear code quality'] } };
  const tk = (extra = {}) => [{ key: T, name: 'x', status: 'in_progress', createdAt: '2026-12-14T07:00:00Z', ...extra }];
  const g = K.buildFlow(db, { now: NOW, config, tickets: tk() });
  const node = (id) => g.nodes.find((n) => n.id === id);
  for (const id of [`stage:${T}:test:W1`, `stage:${T}:test:W2`, `stage:${T}:run:W1`, `stage:${T}:run:W2`]) assert.ok(node(id), id);
  assert.deepEqual(node(`stage:${T}:final`)?.reviews, ['code-review', 'mattpocock code-review', 'thermo-nuclear code quality']);
  row('rk', `rework ${T} r1: x`, 'claude-sonnet-5-5', 6);
  const g2 = K.buildFlow(db, { now: NOW, config, tickets: tk() });
  assert.ok(g2.nodes.find((n) => n.id === `stage:${T}:final:r2`), 'final r2 after a rework');
  const g3 = K.buildFlow(db, { now: NOW, config, tickets: tk({ promptLoop: [{ round: 1, from: 'final', to: 'done', verdict: 'clear' }] }) });
  const done = g3.nodes.find((n) => n.id === `done:${T}`);
  assert.ok(done, 'done node'); assert.ok(['pending', 'done'].includes(done.stage.state));
  const g4 = K.buildFlow(db, { now: NOW, config, tickets: tk({ status: 'done' }) });
  assert.equal(g4.nodes.find((n) => n.id === `done:${T}`).stage.state, 'done', 'a closed ticket lights done');
});

test('DDN-T33 src/flow-chain.mjs holds no date literal outside comments', () => {
  const src = readFileSync(join(HERE, '..', 'src', 'flow-chain.mjs'), 'utf8');
  const code = src.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/20\d\d-\d\d/.test(code), false, 'a date literal in code');
});
