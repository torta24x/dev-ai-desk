// ACG-T1 [sev:high] Dev Desk T-0447: chainRows, the data of each row of the Activity grid (public/flowpick.js, pure).
// Owner words (2026-01-02, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// Owner words (line 2, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// §1 the worked example of plan section 2: rows A1 A4 A2 A3, counts, colours, running, last, extra. Mutants: count kind stage; colour of the first agent; running only when the newest runs.
// §2 R2: a no-ticket chain with a plan agent has a cell; a ticket chain with a lead and no stage is leadOnly. Mutant: leadOnly = no ticket.
// §3 no detail at all (a view user): newest = later node, repos by first appearance, no repo last. Mutant: newest = first node.
// §4 kind stage never counted; a frozen input never throws. Mutants: count kind stage (with and without agentId); write on a node.
// §5 running when an older agent runs and the newest ended; a tie takes the later node. Mutant: running = newest only; tie = first.
// §6 putAsksBack: the ask a filter took comes back alone, with an edge to each box that has none into it; the lone boxes of the answer go first. Mutant: the narrowed graph as it is.
// §7 more leads: the running one, else the newest by started, and all are counted. Mutant: the first in the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainRows, GRID_STAGES, GRID_HEADS } from '../public/flowpick.js';
import * as F from '../public/flow.js';
import { worked, deepFreeze, chains, agent } from './helpers/grid.mjs';

const WORDS = ['REWRITE', 'PLAN', 'CHECK', 'CONTEXT', 'BUILD', 'TEST', 'RUN', 'REVIEW', 'FINAL', 'REWORK'];
const cellOf = (c) => c && { stage: c.stage, n: c.n, colour: c.colour, running: Boolean(c.running), ids: c.agents.map((a) => a.id) };
const idsOf = (l) => l.map((a) => a.id);

test('ACG-T1 §1 the worked example: rows, counts, colours, running, last, extra', () => {
  assert.deepEqual(GRID_STAGES, ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework']);
  assert.deepEqual(GRID_HEADS, ['REPO', 'FIRST PROMPT', ...WORDS]);
  assert.equal(F.chainRows, chainRows, 'flow.js re-exports it');
  const g = deepFreeze(worked());
  const r = chainRows(g, g.detail);
  assert.deepEqual(r.rows.map((x) => x.id), ['A1', 'A4', 'A2', 'A3']);
  assert.deepEqual(r.repos.map((x) => [x.label, x.rows, x.newest]), [['AG_ERP', 2, 900], ['dev-desk', 1, 700], ['no repo', 1, 950]]);
  assert.equal(r.repos[2].name, null);
  const [a1, a4, a2, a3] = r.rows;
  assert.equal(a1.cells.length, 10);
  assert.deepEqual(a1.cells.map(cellOf), [null,
    { stage: 'plan', n: 2, colour: 'green', running: false, ids: ['p2', 'p1'] },
    { stage: 'check', n: 1, colour: 'orange', running: true, ids: ['c1'] }, null,
    { stage: 'build', n: 1, colour: 'green', running: false, ids: ['b1'] }, null, null, null, null, null]);
  assert.equal(a1.last, 4); assert.deepEqual(idsOf(a1.extra), ['h9']); assert.equal(a1.ticket, 'T-0419'); assert.equal(a1.prompt, 'Make the site demo');
  assert.equal(a1.repo, 'AG_ERP'); assert.equal(a1.leadOnly, false);
  assert.deepEqual([a1.lead.id, a1.lead.name], ['L1', 'demo lead']);
  assert.deepEqual(a4.cells.map(cellOf).filter(Boolean), [{ stage: 'test', n: 1, colour: 'purple', running: false, ids: ['t1'] }]);
  assert.equal(a4.last, 5);
  assert.equal(a2.prompt, 'no prompt found'); assert.equal(a2.ticket, 'T-0437');
  assert.deepEqual(a2.cells.map(cellOf).filter(Boolean), [{ stage: 'rewrite', n: 1, colour: 'green', running: false, ids: ['r1'] }]);
  assert.equal(a2.last, 0); assert.equal(a2.leadOnly, false);
  assert.equal(a3.leadOnly, true); assert.equal(a3.last, -1); assert.equal(a3.lead.name, 'kit lead'); assert.deepEqual(idsOf(a3.extra), ['h3']);
  assert.equal(a3.ticket, null); assert.equal(a3.repo, null); assert.ok(a3.cells.every((c) => c === null));
  assert.equal(a3.prompt, 'Move the kit');
  assert.ok(r.repoOrder, 'the memory for the next call comes back');
});

test('ACG-T1 §2 R2: a chain with no ticket and a plan agent has a cell; a ticket chain with a lead and no stage is leadOnly', () => {
  const g = chains([{ id: 'N1', ask: { repo: 'kit', label: 'no ticket here' }, agents: [['nl', null, { kind: 'lead', label: 'lone lead' }], ['np', 'plan']] },
    { id: 'T1', ask: { repo: 'kit', ticket: 'T-0001', label: 'ticket chain' }, agents: [['tl', null, { kind: 'lead', label: 'ticket lead' }]] }]);
  const [n1, t1] = chainRows(deepFreeze(g), g.detail).rows;
  assert.equal(n1.ticket, null); assert.equal(n1.leadOnly, false); assert.equal(n1.last, 1);
  assert.deepEqual(n1.cells.map(cellOf).filter(Boolean), [{ stage: 'plan', n: 1, colour: 'green', running: false, ids: ['np'] }]);
  assert.equal(n1.lead.name, 'lone lead', 'the lead name stays known');
  assert.equal(t1.leadOnly, true); assert.equal(t1.last, -1); assert.equal(t1.lead.name, 'ticket lead');
});

test('ACG-T1 §3 no detail at all: newest is the later node, repos by first appearance, no repo last although first seen', () => {
  const { detail: _no, ...rest } = worked(); const g = deepFreeze(rest);
  const a = chainRows(g); const b = chainRows(g, undefined);
  for (const r of [a, b]) {
    assert.deepEqual(r.rows.map((x) => x.id), ['A1', 'A4', 'A2', 'A3']);
    assert.deepEqual(r.rows[0].cells[1].agents.map((x) => x.id), ['p2', 'p1']);
    assert.equal(r.rows[0].cells[1].colour, 'green');
    assert.deepEqual(r.repos.map((x) => [x.label, x.newest]), [['AG_ERP', 0], ['dev-desk', 0], ['no repo', 0]]);
  }
  const lone = chains([{ id: 'Z1', ask: { repo: null }, agents: [['z', 'plan']] }, { id: 'Z2', ask: { repo: 'later' }, agents: [['y', 'plan']] }]);
  assert.deepEqual(chainRows(deepFreeze(lone)).repos.map((x) => x.label), ['later', 'no repo']);
});

test('ACG-T1 §4 a node of kind stage is never counted; a frozen input never throws and is not written on', () => {
  const g = worked();
  const at = g.nodes.findIndex((n) => n.id === 't1');
  g.nodes.splice(at + 1, 0,
    { id: 'st1', kind: 'stage', ticket: 'T-0302', loop: { role: 'test' }, stage: { state: 'pending' }, label: 'test: pending' },
    { id: 'st2', kind: 'stage', agentId: 'st2', ticket: 'T-0302', loop: { role: 'test' }, stage: { state: 'pending' }, label: 'test: pending too' });
  const before = JSON.stringify(g); deepFreeze(g);
  const r = chainRows(g, g.detail);
  const a4 = r.rows.find((x) => x.id === 'A4');
  assert.equal(a4.cells[5].n, 1, 'only the real agent counts');
  assert.deepEqual(a4.cells[5].agents.map((x) => x.id), ['t1']);
  assert.ok(!a4.extra.some((x) => /^st/.test(x.id)), 'a stage is no helper');
  assert.equal(JSON.stringify(g), before);
});

test('ACG-T1 §5 running also when an older agent runs and the newest ended; a tie in started takes the later node', () => {
  const g = chains([{ id: 'R1', ask: { repo: 'r', ticket: 'T-5' }, agents: [['old', 'plan', { state: 'active', started: 10, colour: 'orange' }], ['new', 'plan', { state: 'ended', started: 20, colour: 'blue' }],
    ['t1', 'test', { started: 5, colour: 'orange' }], ['t2', 'test', { started: 5, colour: 'purple' }]] }]);
  const c = chainRows(deepFreeze(g), g.detail).rows[0].cells;
  assert.deepEqual([c[1].running, c[1].colour, idsOf(c[1].agents)], [true, 'blue', ['new', 'old']]);
  assert.deepEqual([c[5].colour, idsOf(c[5].agents)], ['purple', ['t2', 't1']]);
});

// one chain as the server sends it: ask, ticket, agents, next
const served = (k, ags, edges) => ({ nodes: [{ id: `ask:${k}`, kind: 'ask', ticket: k, label: `prompt ${k}`, repo: 'r' }, { id: `ticket:${k}`, kind: 'ticket', ticket: k }, ...ags, { id: `next:${k}`, kind: 'next', ticket: k }], edges });
const e = (from, to) => ({ from, to });
const only = (g, ids) => ({ ...g, nodes: g.nodes.filter((n) => ids.includes(n.id)), edges: g.edges.filter((x) => ids.includes(x.from) && ids.includes(x.to)) });

test('ACG-T1 §6 the ask of a chain with a kept box comes back, and only the ask', () => {
  const a = served('T-1', [agent('L1', null, { kind: 'lead' })], [e('ask:T-1', 'ticket:T-1'), e('ticket:T-1', 'L1'), e('L1', 'next:T-1')]);
  const b = served('T-2', [agent('L2', null, { kind: 'lead' }), agent('H2')], [e('ask:T-2', 'ticket:T-2'), e('ticket:T-2', 'L2'), e('L2', 'H2'), e('H2', 'next:T-2')]);
  const full = deepFreeze({ nodes: [...a.nodes, ...b.nodes], edges: [...a.edges, ...b.edges], legend: 'kept' });
  const cut = deepFreeze(only(full, [...a.nodes.map((n) => n.id), 'H2', 'next:T-2']));
  const back = F.putAsksBack(full, cut, full);
  assert.deepEqual(back.nodes.map((n) => n.id), ['ask:T-1', 'ticket:T-1', 'L1', 'next:T-1', 'ask:T-2', 'H2', 'next:T-2']);
  assert.deepEqual(back.edges, [...cut.edges, e('ask:T-2', 'H2')], 'next:T-2 has its edge from H2');
  assert.equal(back.legend, 'kept');
  assert.equal(F.putAsksBack(full, full, full), full, 'nothing to change: the same object');
  const gone = deepFreeze(only(full, a.nodes.map((n) => n.id))); assert.equal(F.putAsksBack(full, gone, full), gone, 'a chain with no kept box stays away');
  const ring = served('T-3', [agent('p'), agent('q')], [e('ask:T-3', 'ticket:T-3'), e('ticket:T-3', 'p'), e('p', 'q'), e('q', 'p')]);
  assert.deepEqual(F.putAsksBack(ring, only(ring, ['p', 'q']), ring).edges, [e('p', 'q'), e('q', 'p'), e('ask:T-3', 'p')], 'two boxes in a ring: the ask does not stand loose');
});

test('ACG-T1 §6 the boxes before the first ask of the answer go first, wherever the order put them', () => {
  const lone = [agent('L0', null, { kind: 'lead', repo: 'r' }), { id: 'next:0', kind: 'next' }]; const c = served('T-9', [agent('L9', null, { kind: 'lead', state: 'active' })], []);
  const flow = deepFreeze({ nodes: [...lone, ...c.nodes], edges: [e('L0', 'next:0')] }); const moved = deepFreeze({ ...flow, nodes: [...c.nodes, ...lone] });
  const back = F.putAsksBack(moved, moved, flow);
  assert.deepEqual(back.nodes, flow.nodes); assert.deepEqual(back.edges, flow.edges, 'no edge is made for them');
  assert.deepEqual(chainRows(back).rows.map((r) => [r.id, r.lead.id]), [['lone:L0', 'L0'], ['ask:T-9', 'L9']]);
  assert.equal(F.putAsksBack(flow, flow, flow), flow);
});

test('ACG-T1 §7 more leads: the running one, else the newest by started, then the later node', () => {
  const lead = (id, started, state = 'ended', o = {}) => [id, null, { kind: 'lead', started, state, ...o }];
  const of = (...agents) => { const g = chains([{ id: 'C', ask: { repo: 'r', ticket: 'T-1' }, agents }]); return chainRows(deepFreeze(g), g.detail).rows[0].lead; };
  const say = (l) => [l.id, l.more, l.running, l.blocked];
  assert.deepEqual(say(of(lead('x', 10), lead('y', 20, 'active', { blocked: 'limit' }), lead('z', 30))), ['y', 2, true, true]);
  assert.deepEqual(say(of(lead('x', 50), lead('y', 20))), ['x', 1, false, false], 'newest by started, not by place');
  assert.deepEqual(say(of(lead('x', 20), lead('y', 20))), ['y', 1, false, false], 'a tie takes the later node');
  assert.deepEqual(say(of(lead('x', 20))), ['x', 0, false, false]);
});
