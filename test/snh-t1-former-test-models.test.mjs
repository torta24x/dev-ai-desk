// SNH-T1 [sev:high] Dev Desk T-0390 (D14): at Advanced L1 and L2 Sonnet writes the tests and Haiku runs them; the past does not turn wrong.
// Owner words (2026-12-29, verbatim): "Second is we are using less of Sonnet and Haiku. I think we want to use more of Sonnet
// and Haiku, especially for testing. Once the development has been done, the testing should be done with these things"
// Lead's reading, not owner words: Sonnet = writer, Haiku = runner; the models of before (Opus test, Sonnet run) stay accepted there.
// §1 the wrong-model flag at L1 and L2: both models of a test and of a run are right, every other one is told the new model.
// §2 medium, level 3 and the old fable stretches: no second model.
// §3 a past ticket on the graph: the Opus test and the Sonnet run carry no mark, a Fable test says WANTS SONNET.
// §4 a step no agent ran names the new models: TEST (SONNET), RUN (HAIKU).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { makeDocument } from './fake-dom.mjs';
import * as K from '../src/collector.mjs';
import * as CF from '../src/chain-flow.mjs';
import * as F from '../public/flow.js';

const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', HAIKU = 'claude-haiku-4-5';
const T = 'T-0001', NOW = 1798500000000, MIN = 60_000;
const flag = (flow, role, model, ticket = T) => CF.modelMismatch({ flow, role, round: 1, model, ticket });

function graphOf(t, rows, flow) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db); t.after(() => db.close());
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  rows.forEach(([id, name, model], i) => ins.run(id, 'S0', 'S0', 'helper', name, name, T, model, 'ended', null, NOW - (60 - i) * MIN, NOW - (59 - i) * MIN, NOW, null));
  return K.buildFlow(db, { now: NOW, from: NOW - 120 * MIN, tickets: [{ key: T, name: 'one', status: 'in_progress' }], chainFlow: { flowAt: () => flow } });
}
function draw(g) {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg'); F.drawFlow(svg, F.layoutFlow(g), { document: doc });
  return (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id).querySelectorAll('text').map((x) => x.textContent);
}

test('SNH-T1 §1 level 1 and 2: the new and the former model of a test and a run are right, the rest is not', () => {
  for (const flow of ['advanced', 'advanced2']) {
    for (const [role, model] of [['test', SONNET], ['test', OPUS], ['run', HAIKU], ['run', SONNET]]) assert.equal(flag(flow, role, model), null, `${flow} ${role} ${model}`);
    assert.deepEqual(flag(flow, 'test', FABLE), { expected: 'sonnet', got: 'fable' }, flow); assert.deepEqual(flag(flow, 'test', HAIKU), { expected: 'sonnet', got: 'haiku' }, flow);
    assert.deepEqual(flag(flow, 'run', OPUS), { expected: 'haiku', got: 'opus' }, flow); assert.deepEqual(flag(flow, 'run', FABLE), { expected: 'haiku', got: 'fable' }, flow);
    for (const role of ['build', 'rework']) assert.deepEqual(flag(flow, role, SONNET), { expected: 'opus', got: 'sonnet' }, `${flow} ${role}: tests only`);
  }
});

test('SNH-T1 §2 medium, level 3 and fable take no second model', () => {
  assert.equal(flag('medium', 'test', SONNET), null); assert.deepEqual(flag('medium', 'test', OPUS), { expected: 'sonnet', got: 'opus' });
  assert.equal(flag('medium', 'run', HAIKU), null); assert.deepEqual(flag('medium', 'run', SONNET), { expected: 'haiku', got: 'sonnet' });
  for (const flow of ['advanced3', 'fable']) {
    for (const role of ['test', 'run']) assert.equal(flag(flow, role, FABLE), null, `${flow} ${role}`);
    assert.deepEqual(flag(flow, 'test', OPUS), { expected: 'fable', got: 'opus' }, flow); assert.deepEqual(flag(flow, 'run', SONNET), { expected: 'fable', got: 'sonnet' }, flow);
  }
});

test('SNH-T1 §3 a past ticket: only the Fable test carries a mark, and it says WANTS SONNET', (t) => {
  for (const flow of ['advanced', 'advanced2']) {
    const g = graphOf(t, [['rw', `rewrite ${T}: a`, OPUS], ['p1', `plan ${T} r1: a`, FABLE], ['c1', `check ${T} r1: a`, FABLE], ['b1', `build ${T}: W1 a`, OPUS],
      ['t1', `test ${T}: W1 a`, OPUS], ['t2', `test ${T}: W2 a`, FABLE], ['t3', `test ${T}: W3 a`, SONNET], ['r1', `run ${T} r1: W1 a`, SONNET], ['r2', `run ${T} r1: W3 a`, HAIKU]], flow);
    const marked = g.nodes.filter((n) => 'mismatch' in n).map((n) => [n.id, n.mismatch]);
    assert.deepEqual(marked, [['t2', { expected: 'sonnet', got: 'fable' }]], flow);
    const texts = draw(g); assert.ok(texts('t2').some((x) => /WANTS SONNET/.test(x)), `${flow}: ${texts('t2')}`);
    for (const id of ['t1', 't3', 'r1', 'r2']) assert.ok(!texts(id).some((x) => /WANTS/.test(x)), `${flow} ${id}: ${texts(id)}`);
  }
});

test('SNH-T1 §4 a step no agent ran names Sonnet for the test and Haiku for the run', (t) => {
  for (const flow of ['advanced', 'advanced2']) {
    const g = graphOf(t, [['rw', `rewrite ${T}: a`, OPUS], ['p1', `plan ${T} r1: a`, FABLE], ['c1', `check ${T} r1: a`, FABLE], ['b1', `build ${T}: a`, OPUS]], flow);
    const step = (role) => g.nodes.find((n) => n.kind === 'stage' && n.loop?.role === role); const texts = draw(g);
    assert.equal(texts(step('test').id)[0], 'TEST (SONNET)', flow); assert.equal(texts(step('run').id)[0], 'RUN (HAIKU)', flow);
  }
  // an answer with no `expect` (an older server): the words of flow.js itself
  const lead = { id: 'L', kind: 'lead', ticket: T, label: 'lead', colour: 'green', model: OPUS, state: 'ended', blocked: false, doing: 'ended' };
  const stage = (id, role) => ({ id, kind: 'stage', ticket: T, loop: { role, round: null }, stage: { state: 'pending' }, label: 'pending', colour: null, model: null, blocked: false });
  const old = draw({ nodes: [{ id: 'ask', kind: 'ask', ticket: T, label: 'an ask' }, { id: 'ticket', kind: 'ticket', ticket: T, label: `${T} a ticket` }, lead, stage('s1', 'test'), stage('s2', 'run')],
    edges: [{ from: 'ask', to: 'ticket' }, { from: 'ticket', to: 'L' }, { from: 'L', to: 's1', loop: 'forward', stage: 'pending' }, { from: 'L', to: 's2', loop: 'forward', stage: 'pending' }] });
  assert.equal(old('s1')[0], 'TEST (SONNET)'); assert.equal(old('s2')[0], 'RUN (HAIKU)');
});
