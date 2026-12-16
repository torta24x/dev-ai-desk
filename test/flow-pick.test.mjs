// BU-T4 (data half) and the other pure page helpers of T-0043 contract C0, in public/flow.js. W3 draws; these only shape data.
// Owner words (ticket T-0043, verbatim): "When I am clicking on a legend on the right side, it should only show those legend
// options" ... "There is this section saying 18 16 need you. What exactly is that? And it is not clickable".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import * as P from '../public/flowpick.js';
import { makeDocument } from './fake-dom.mjs';

const agent = (id, extra = {}) => ({ id, kind: 'helper', label: id, state: 'ended', colour: 'blue', ...extra });

test('BU-T4a lookOf: blocked first, then a stored done or dead look, then running or done', () => {
  assert.equal(F.lookOf({ state: 'active', blocked: true }), 'blocked');
  assert.equal(F.lookOf({ state: 'ended', blocked: 'waiting on a question' }), 'blocked');
  assert.equal(F.lookOf({ state: 'active' }), 'active');
  assert.equal(F.lookOf({ state: 'ended' }), 'done');
  assert.equal(F.lookOf({ state: 'ended', look: 'dead' }), 'dead');
  assert.equal(F.lookOf({ state: 'ended', blocked: false }), 'done');
});

test('BU-T4b legendEntries: base order and words, kinds, unfiltered counts; Blocked last', () => {
  const flow = { legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus', 'sonnet'] }, { colour: 'blue', models: [] }],
    nodes: [{ id: 'ask:1', kind: 'ask' }, agent('a', { colour: 'orange' }), agent('b', { colour: 'green', blocked: true }), agent('c', { kind: 'lead', colour: 'green' }),
      agent('d', { colour: 'blue' }), agent('e', { colour: null, blocked: 'error' }), { id: 'next:1', kind: 'next' }], edges: [] };
  const got = F.legendEntries(flow);
  // Δ 2026-12-16 (T-0043 on r14): r14's key (T-0119) adds 'Wrong model for flow' before Blocked
  assert.deepEqual(got.map((e) => e.label), ['Fable', 'Opus, Sonnet', 'Other models', 'Pending step', 'Skipped step', 'Rework: back to Opus', 'Final clear', 'Done', 'Wrong model for flow', 'Blocked']);
  assert.deepEqual(got.map((e) => e.kind), ['model', 'model', 'model', 'key', 'key', 'key', 'key', 'key', 'key', 'look']);
  assert.deepEqual(got.map((e) => e.value), ['orange', 'green', 'blue', 'pending', 'skipped', 'rework', 'clear', 'done', 'mismatch', 'blocked']);
  assert.deepEqual(got.map((e) => e.count), [1, 2, 2, null, null, null, null, null, null, 2]); // blue: blue plus no colour
  assert.deepEqual(got.slice(0, 3).map((e) => e.colour), ['orange', 'green', 'blue']);
  // the text the base pins (cards.test.mjs:286): Sonnet ... Opus ... Other models ... Blocked at the end
  assert.match(got.map((e) => e.label).join(''), /Blocked$/);
});

// Δ 2026-12-16 (T-0043 on r14): the default is r14's four-model legend (chainflow.js DEFAULT_LEGEND, T-0119)
test('BU-T4c legendEntries: no legend in the payload gives the default four model entries', () => {
  const got = F.legendEntries({ nodes: [agent('a', { colour: 'green' }), agent('b', { colour: 'purple' })], edges: [] });
  assert.deepEqual(got.slice(0, 4).map((e) => [e.label, e.value, e.count]), [['Fable', 'orange', 0], ['Opus', 'green', 1], ['Sonnet', 'blue', 0], ['Haiku', 'purple', 1]]);
  assert.equal(got.at(-1).label, 'Blocked');
  assert.deepEqual(F.legendEntries({}).map((e) => e.count).filter((c) => c != null), [0, 0, 0, 0, 0]);
});

// two chains: chain 1 ask -> ticket -> lead L1 (green) -> helper H1 (orange, blocked) -> helper H2 (green) -> next; a check
// stage hangs off the lead. Chain 2 ask -> lead L2 (blue, repo other) -> next.
const chains = () => ({
  legend: null, summary: { active: 1 },
  nodes: [{ id: 'ask:1', kind: 'ask' }, { id: 'ticket:1', kind: 'ticket' }, agent('L1', { kind: 'lead', colour: 'green', repo: 'dev-desk', state: 'active' }),
    agent('H1', { colour: 'orange', blocked: true, repo: 'dev-desk' }), agent('H2', { colour: 'green', repo: 'dev-desk' }), { id: 'stage:1', kind: 'stage' }, { id: 'next:1', kind: 'next' },
    { id: 'ask:2', kind: 'ask' }, agent('L2', { kind: 'lead', colour: null, repo: 'AC_ERP' }), { id: 'next:2', kind: 'next' }],
  edges: [{ from: 'ask:1', to: 'ticket:1' }, { from: 'ticket:1', to: 'L1' }, { from: 'L1', to: 'H1' }, { from: 'H1', to: 'H2' }, { from: 'H2', to: 'next:1' },
    { from: 'L1', to: 'stage:1' }, { from: 'ask:2', to: 'L2' }, { from: 'L2', to: 'next:2' }],
});
const ids = (g) => g.nodes.map((n) => n.id).sort();
const links = (g) => g.edges.map((e) => `${e.from}>${e.to}`).sort();

test('BU-T4d narrowGraph by look: only blocked agents, their chain boxes, a dropped parent bridged to the nearest kept one', () => {
  const flow = chains(); const before = JSON.stringify(flow);
  const got = F.narrowGraph(flow, { look: 'blocked' });
  assert.deepEqual(ids(got), ['H1', 'ask:1', 'next:1', 'stage:1', 'ticket:1']);
  assert.deepEqual(links(got), ['H1>next:1', 'ask:1>ticket:1', 'ticket:1>H1', 'ticket:1>stage:1']);
  assert.equal(got.summary, flow.summary); // the rest of the payload rides along
  assert.equal(JSON.stringify(flow), before); // never changes what it is given
});

test('BU-T4e narrowGraph by model colour (blue holds no colour) and by repo; filters combine', () => {
  assert.deepEqual(ids(F.narrowGraph(chains(), { model: 'green' })), ['H2', 'L1', 'ask:1', 'next:1', 'stage:1', 'ticket:1']);
  assert.deepEqual(links(F.narrowGraph(chains(), { model: 'green' })), ['H2>next:1', 'L1>H2', 'L1>stage:1', 'ask:1>ticket:1', 'ticket:1>L1']);
  assert.deepEqual(ids(F.narrowGraph(chains(), { model: 'blue' })), ['L2', 'ask:2', 'next:2']);
  assert.deepEqual(ids(F.narrowGraph(chains(), { repo: 'AC_ERP' })), ['L2', 'ask:2', 'next:2']);
  assert.deepEqual(ids(F.narrowGraph(chains(), { repo: 'dev-desk', model: 'orange' })), ['H1', 'ask:1', 'next:1', 'stage:1', 'ticket:1']);
  assert.deepEqual(ids(F.narrowGraph(chains(), { repo: 'AC_ERP', look: 'blocked' })), []);
  const noRepo = chains(); noRepo.nodes.find((n) => n.id === 'L2').repo = null;
  assert.deepEqual(ids(F.narrowGraph(noRepo, { repo: '' })), ['L2', 'ask:2', 'next:2']); // '' = agents with no repo
});

test('BU-T4f narrowGraph: no filter gives the flow back; an agents list with no edges narrows by the same rule', () => {
  const flow = chains();
  assert.equal(F.narrowGraph(flow, {}), flow);
  assert.equal(F.narrowGraph(flow, { repo: null, look: undefined, model: null }), flow);
  assert.equal(F.narrowGraph(flow), flow);
  const list = { nodes: flow.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper').map((a) => ({ ...a, agentId: a.id })), edges: [] };
  assert.deepEqual(ids(F.narrowGraph(list, { look: 'done' })), ['H2', 'L2']);
  assert.deepEqual(ids(F.narrowGraph(list, { look: 'active' })), ['L1']);
});

test('BU-T3a repoChips: All first with the true total (no-repo agents in it), named repos by name, No repo last, picked marked', () => {
  const repos = [{ name: 'dev-desk', agents: 4, tickets: 9 }, { name: 'AC_ERP', agents: 2, tickets: 3 }, { name: null, agents: 1, tickets: 0 }, { name: 'my_llm', agents: 0, tickets: 1 }];
  assert.deepEqual(F.repoChips(repos, null), [
    { label: 'All', value: null, count: 7, on: true }, { label: 'AC_ERP', value: 'AC_ERP', count: 2, on: false },
    { label: 'dev-desk', value: 'dev-desk', count: 4, on: false }, { label: 'my_llm', value: 'my_llm', count: 0, on: false },
    { label: 'No repo', value: '', count: 1, on: false }]);
  assert.deepEqual(F.repoChips(repos, 'AC_ERP').filter((c) => c.on).map((c) => c.value), ['AC_ERP']);
  assert.deepEqual(F.repoChips(repos, '').filter((c) => c.on).map((c) => c.value), ['']);
});

test('BU-T3b repoChips: a total from the summary wins when the list misses agents; a picked repo gone from the list stays clearable', () => {
  assert.equal(F.repoChips([{ name: 'dev-desk', agents: 4 }], null, 6)[0].count, 6);
  assert.equal(F.repoChips([{ name: 'dev-desk', agents: 4 }], null, 2)[0].count, 4);
  assert.deepEqual(F.repoChips([{ name: 'dev-desk', agents: 4 }], 'gone').map((c) => [c.value, c.count, c.on]), [[null, 4, false], ['dev-desk', 4, false], ['gone', 0, true]]);
  assert.deepEqual(F.repoChips(undefined, null), [{ label: 'All', value: null, count: 0, on: true }]);
});

const summary = () => ({ active: 2, chains: 1, blocked: 1, needYou: 2, tokens: 5000,
  models: [{ model: 'claude-opus-5-5', colour: 'green', count: 1 }, { model: 'claude-fable-1', colour: 'orange', count: 1 }],
  ids: { active: ['L1', 'X9'], blocked: ['H1'], chains: ['ask:1'], needYou: ['T-0002', 'T-0001'], models: { 'claude-opus-5-5': ['L1'], 'claude-fable-1': ['X9'] } } });
const someAgents = [{ id: 'L1', name: 'lead one', model: 'claude-opus-5-5', colour: 'green', state: 'active' }, { id: 'H1', label: 'helper one', model: 'claude-sonnet-4-6', colour: 'blue', state: 'ended', blocked: true },
  { id: 'ask:1', kind: 'ask', label: 'fix the board' }];
const someTickets = [{ key: 'T-0001', name: 'repos', status: 'waiting_owner' }, { key: 'T-0002', name: 'legend', status: 'building', fields: { blocker: { what: 'needs a passcode' } } }];

test('BU-T10a countedRows: exactly the ids behind the count, in order, named from what the page holds', () => {
  assert.deepEqual(F.countedRows('active', summary(), someAgents, someTickets), [
    { id: 'L1', name: 'lead one', model: 'claude-opus-5-5', colour: 'green', state: 'active' },
    { id: 'X9', name: 'X9', model: null, colour: null, state: null }]); // an id the page does not hold still gets its row (under a repo pick)
  assert.deepEqual(F.countedRows('blocked', summary(), someAgents, someTickets).map((r) => [r.id, r.name]), [['H1', 'helper one']]);
  assert.deepEqual(F.countedRows('model:claude-fable-1', summary(), someAgents, someTickets).map((r) => r.id), ['X9']);
  assert.deepEqual(F.countedRows('chains', summary(), someAgents, someTickets), [{ id: 'ask:1', label: 'fix the board' }]);
  assert.deepEqual(F.countedRows('needYou', summary(), someAgents, someTickets), [
    { key: 'T-0002', name: 'legend', why: 'needs a passcode' }, { key: 'T-0001', name: 'repos', why: 'waiting on you' }]);
  assert.deepEqual(F.countedRows('needYou', summary(), [], [{ key: 'T-0002', name: 'legend', status: 'building', blocker: true }]).map((r) => r.why), ['blocked', 'blocked']);
  assert.deepEqual(F.countedRows('tokens', summary(), someAgents, someTickets), []);
  assert.deepEqual(F.countedRows('active', { active: 3 }, someAgents, someTickets), []); // no ids, no guessed rows
});

test('BU-T10b summaryPoints: each counter in plain words with a hint, its count the length of its id list', () => {
  const got = F.summaryPoints(summary());
  assert.deepEqual(got.map((p) => p.kind), ['active', 'model:claude-opus-5-5', 'model:claude-fable-1', 'chains', 'blocked', 'needYou']);
  assert.deepEqual(got.map((p) => p.text), ['2 agents running', 'Opus 5.5: 1 running', 'Fable 1: 1 running', '1 chain', '1 blocked', '2 tickets need you']);
  assert.deepEqual(got.map((p) => p.count), [2, 1, 1, 1, 1, 2]);
  for (const p of got) assert.ok(p.hint.length > 10 && !p.hint.includes(p.text), `hint for ${p.kind}`);
  const one = F.summaryPoints({ active: 9, needYou: 1, ids: { active: ['a'], needYou: ['T-1'], chains: [], blocked: [], models: {} } });
  assert.deepEqual(one.map((p) => p.text), ['1 agent running', '0 chains', '0 blocked', '1 ticket needs you']); // the list wins over a stale number
  assert.deepEqual(F.summaryPoints({ active: 3, chains: 2, blocked: 0, needYou: 16 }).map((p) => p.count), [3, 2, 0, 16]); // older server: its numbers
  assert.deepEqual(F.summaryPoints(undefined).map((p) => p.count), [0, 0, 0, 0]);
});

// review finding end-output-no-keyboard: the chain's last box (NEXT, the hand-off) is a keyboard stop that reads out what it is,
// its name and its hand-off state in words, not only its kind and label.
test('BU-T12a the next box is a keyboard stop with a full label: kind, name, hand-off state, blocked', () => {
  const g = { nodes: [{ id: 'ask:1', kind: 'ask', label: 'fix it' }, { id: 'L1', kind: 'lead', label: 'lead', state: 'active', colour: 'green' },
    { id: 'next:1', kind: 'next', label: 'PR #42', stage: { role: 'handoff', state: 'pending' } },
    { id: 'ask:2', kind: 'ask', label: 'ship it' }, { id: 'L2', kind: 'lead', label: 'lead 2', state: 'ended', colour: 'green' },
    { id: 'next:2', kind: 'next', label: 'owner review', stage: { role: 'handoff', state: 'done' } },
    { id: 'ask:3', kind: 'ask', label: 'stuck' }, { id: 'L3', kind: 'lead', label: 'lead 3', state: 'ended', colour: 'green', blocked: true },
    { id: 'next:3', kind: 'next', label: 'blocked: needs a look', blocked: true }],
  edges: [{ from: 'ask:1', to: 'L1' }, { from: 'L1', to: 'next:1' }, { from: 'ask:2', to: 'L2' }, { from: 'L2', to: 'next:2' }, { from: 'ask:3', to: 'L3' }, { from: 'L3', to: 'next:3' }] };
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(g), { document: doc });
  const card = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  for (const id of ['next:1', 'next:2', 'next:3']) { assert.equal(card(id).getAttribute('tabindex'), '0'); assert.equal(card(id).getAttribute('role'), 'button'); }
  assert.equal(card('next:1').getAttribute('aria-label'), 'next: PR #42, handoff pending');
  assert.equal(card('next:2').getAttribute('aria-label'), 'next: owner review, handed off');
  assert.equal(card('next:3').getAttribute('aria-label'), 'next: blocked: needs a look, blocked');
  assert.equal(card('L1').getAttribute('aria-label'), 'lead agent: lead'); // other boxes read as before
});

test('the pick helpers live in flowpick.js and flow.js hands out the same functions', () => {
  for (const k of ['repoChips', 'narrowGraph', 'lookOf', 'legendEntries', 'countedRows', 'summaryPoints']) {
    assert.equal(typeof P[k], 'function', k); assert.equal(F[k], P[k], k);
  }
});
