// DDI-T4 DDI-T5 DDI-T6 DDI-T11 [sev:medium] Dev Desk T-0099: the Activity card's options bar, the legend inside the graph, the
// window with Recent, the machine numbers back in sight.
// Owner words (2026-12-06, verbatim): "is there an issue with the code base where dev desk has an option to have the numbers for
// queue server and Mac agents? I don't see that now. Have we removed them for certain reason? We don't need the colors and the
// whole section blocked everything. The labels, on the top we can hide them. It's not required. If we want to show it, it should
// be in the graph section, graph area, not outside of it. And the whole window of 2 hours should be to the left side next to the
// show and find button. With an option of just keeping recent, where it only shows recent data which is active right now."
// DDI-T4 the colours legend left the bar: a Legend button inside the graph stage opens a folded panel (every key, and the
//   "Show past as active" toggle); Esc and an outside click close it, Esc before anything under it.
// DDI-T5 line 1 is Show (one select: Recent, then the time windows), Machines, Find, then the clock; no Active now / All chips;
//   Recent is the default and draws exactly what activeOnly gives; a time window draws the whole payload.
// DDI-T6 machine chips from the agents rows, in the bar: one per machine with a row, All only with two or more; the number is the
//   running rows under Recent, all rows under a window; a chip filters the graph (machineOnly) and the list together.
// DDI-T11 the page never changes an answer it was given (a 304 hands back the same kept object, condget.js): frozen answers work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const doc = makeDocument();
globalThis.document = doc;
const { wireCards } = await import('../public/cards.js');

const NOW = Date.parse('2026-12-06T10:00:00Z');
const ag = (id, kind, state, machine, ticket, extra = {}) => ({ id, session: `s-${ticket}`, kind, name: `${id} name`, model: 'claude-opus-5-5', colour: 'green', state, doing: 'x', machine, ticket, ...extra });
const AGENTS = [ag('L1', 'lead', 'active', 'qserver', 'T-1'), ag('H1', 'helper', 'active', 'qserver', 'T-1'), ag('H2', 'helper', 'ended', 'qserver', 'T-1'),
  ag('M1', 'lead', 'ended', 'mac', 'T-2'), ag('M2', 'helper', 'ended', 'mac', 'T-2')];
const chain = (t, ids) => [{ id: `ask:${t}`, kind: 'ask', label: 'ask', ticket: t }, { id: `ticket:${t}`, kind: 'ticket', label: t, ticket: t },
  ...ids.map((id) => { const a = AGENTS.find((x) => x.id === id); return { id, kind: a.kind, label: a.name, model: a.model, colour: a.colour, state: a.state, agentId: id, ticket: t }; }),
  { id: `next:${t}`, kind: 'next', label: 'next', ticket: t }];
const FLOW = { nodes: [...chain('T-1', ['L1', 'H1', 'H2']), ...chain('T-2', ['M1', 'M2'])],
  edges: [['ask:T-1', 'ticket:T-1'], ['ticket:T-1', 'L1'], ['L1', 'H1'], ['L1', 'H2'], ['H1', 'next:T-1'], ['ask:T-2', 'ticket:T-2'], ['ticket:T-2', 'M1'], ['M1', 'M2'], ['M2', 'next:T-2']].map(([from, to]) => ({ from, to })),
  summary: { active: 2, chains: 2, blocked: 0, tokens: 1, models: [], needYou: 0 },
  legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }],
  windows: [['5m', 'Last 5 min'], ['30m', 'Last 30 min'], ['2h', 'Last 2 h'], ['48h', 'Last 48 h']].map(([key, label]) => ({ key, label })) };
const USAGE = { byModel: {}, bySource: {}, total: 0 };
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

function setup({ agents = AGENTS, flow = FLOW, freeze = false } = {}) {
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); const main = doc.createElement('main'); doc.body.append(filters, main);
  const asked = [];
  const answer = (x) => (freeze ? deepFreeze(structuredClone(x)) : x);
  const api = async (path) => { asked.push(path);
    const w = new URLSearchParams(path.split('?')[1] ?? '').get('window') ?? '2h';
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return answer({ ...flow, window: w, matches: path.includes('q=') ? ['L1'] : undefined });
    if (path.startsWith('/api/flow/agents/')) return answer(agents[0]); if (path.startsWith('/api/flow/agents')) return answer(agents);
    if (path.startsWith('/api/flow/tasks')) return answer([]); if (path === '/api/flow/usage') return answer(USAGE); throw new Error('no ' + path); };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, storage: null, now: () => NOW, schedule: () => () => {} });
  const card = (id) => [...root.children].find((c) => c.dataset.card === id);
  const find = (sel) => [...card('activity').querySelectorAll(sel)];
  const one = (sel) => find(sel)[0];
  const nodes = () => find('[data-node]').map((g) => g.dataset.node).sort();
  const rows = () => find('[data-agent-row]').map((r) => r.dataset.agentRow);
  const pick = async (v) => { const s = one('[data-window]'); s.value = v; await doc.fire(s, 'change'); await settle(); };
  const chips = () => find('[data-agent-machine]').map((c) => [c.dataset.agentMachine, c.textContent]);
  const chip = (v) => find('[data-agent-machine]').find((c) => c.dataset.agentMachine === v);
  return { root, card, find, one, nodes, rows, pick, chips, chip, asked, open: async () => { await cards.dual.focus('activity'); await settle(); }, done: () => { cards.destroy(); root.remove(); filters.remove(); main.remove(); } };
}
const settle = () => new Promise((r) => setTimeout(r, 15));
const ids = (g) => g.nodes.map((n) => n.id).sort();

// ---- DDI-T4 ----
test('DDI-T4 the colours are not in the bar; a Legend button inside the graph opens a folded panel with every key', async () => {
  const p = setup(); await p.open();
  const bar = p.one('.ftoolbar');
  assert.equal(bar.querySelectorAll('[data-section]').filter((s) => s.dataset.section === 'colours').length, 0, 'no Colours section');
  assert.equal(bar.querySelectorAll('.flegend').length, 0, 'no legend in the bar');
  const btn = p.one('[data-legend-toggle]'); const panel = p.one('[data-legend-panel]');
  assert.ok(btn && panel, 'a Legend button and its panel');
  assert.ok(btn.closest('.fstage') && panel.closest('.fstage'), 'both inside the graph stage');
  assert.equal(btn.textContent, 'Legend'); assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.hidden, true, 'folded on open');
  await btn.click();
  assert.equal(panel.hidden, false); assert.equal(btn.getAttribute('aria-expanded'), 'true');
  const words = [...panel.querySelectorAll('.flegend')[0].children].map((x) => x.textContent);
  assert.deepEqual(words, ['Fable', 'Opus', 'Other models', 'Pending step', 'Skipped step', 'Rework: back to Opus', 'Final clear', 'Done', 'Blocked']);
  await btn.click(); assert.equal(panel.hidden, true, 'a second click folds it');
  p.done();
});

test('DDI-T4 Esc and a click outside close the legend; Esc closes it before the agent panel under it', async () => {
  const p = setup(); await p.open();
  const btn = p.one('[data-legend-toggle]'); const panel = p.one('[data-legend-panel]');
  await btn.click(); assert.equal(panel.hidden, false);
  await doc.fire(panel, 'mousedown'); assert.equal(panel.hidden, false, 'a mousedown inside keeps it');
  await doc.fire(btn, 'mousedown'); assert.equal(panel.hidden, false, 'a mousedown on its own button keeps it (the click toggles)');
  await doc.fire(doc.body, 'mousedown'); assert.equal(panel.hidden, true, 'outside click closed it');
  await btn.click(); await doc.fire(doc.body, 'keydown', { key: 'Escape' }); assert.equal(panel.hidden, true, 'Esc closed it');
  await p.find('[data-agent-row]')[0].click(); await settle();
  assert.equal(p.find('.apanel').length, 1, 'agent panel open');
  await btn.click(); assert.equal(panel.hidden, false);
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); await settle();
  assert.equal(panel.hidden, true, 'the first Esc closes the legend'); assert.equal(p.find('.apanel').length, 1, 'the agent panel under it stays');
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); await settle(); assert.equal(p.find('.apanel').length, 0);
  p.done();
});

test('DDI-T4 "Show past as active" lives in the legend panel and still switches the old colours back on', async () => {
  const p = setup(); await p.open();
  const panel = p.one('[data-legend-panel]'); const t = p.find('[data-past-active]');
  assert.equal(t.length, 1); assert.ok(panel.contains(t[0]), 'the toggle is in the legend panel');
  assert.equal(p.one('.ftoolbar').querySelectorAll('[data-past-active]').length, 0);
  await p.one('[data-legend-toggle]').click();
  t[0].checked = true; await doc.fire(t[0], 'change'); assert.ok(p.one('.act').classList.contains('pastlive'));
  p.done();
});

// ---- DDI-T5 ----
test('DDI-T5 line 1: Show (the window select), Machines, Find, then the clock; no Active now / All chips', async () => {
  const p = setup(); await p.open();
  const line = p.one('.ftline');
  assert.deepEqual([...line.children].map((s) => s.dataset.section), ['show', 'machines', 'find', 'time']);
  const show = [...line.children][0];
  assert.equal(show.querySelectorAll('[data-window]').length, 1, 'the window select is in Show');
  const time = [...line.children].at(-1);
  assert.equal(time.querySelectorAll('[data-window]').length, 0); assert.equal(time.querySelectorAll('.fupd').length, 1);
  assert.equal(p.find('[data-show]').length, 0, 'no Active now / All chips anywhere');
  p.done();
});

test('DDI-T5 the select starts on Recent (running now), then the server windows; Recent draws exactly activeOnly; Last 2 h draws the whole payload', async () => {
  const p = setup(); await p.open();
  const sel = p.one('[data-window]');
  assert.deepEqual(sel.querySelectorAll('option').map((o) => [o.value, o.textContent]),
    [['recent', 'Recent (running now)'], ['5m', 'Last 5 min'], ['30m', 'Last 30 min'], ['2h', 'Last 2 h'], ['48h', 'Last 48 h']]);
  assert.equal(sel.value, 'recent', 'Recent on open');
  assert.ok(p.asked.includes('/api/flow'), 'Recent asks for the server default window');
  assert.deepEqual(p.nodes(), ids(F.activeOnly({ ...FLOW, window: '2h' })));
  assert.deepEqual(p.rows(), ['L1', 'H1'], 'the list shows the running agents');
  await p.pick('2h');
  assert.ok(p.asked.includes('/api/flow?window=2h'), 'refetched with window=2h');
  assert.equal(sel.value, '2h');
  assert.deepEqual(p.nodes(), ids(FLOW), 'every node of the payload');
  assert.deepEqual(p.rows(), ['L1', 'H1', 'H2', 'M1', 'M2']);
  await p.pick('recent');
  assert.equal(sel.value, 'recent'); assert.deepEqual(p.nodes(), ids(F.activeOnly(FLOW)));
  assert.equal(p.asked.filter((a) => a === '/api/flow' || a.startsWith('/api/flow?')).at(-1), '/api/flow', 'back on Recent: the server default window again');
  p.done();
});

// ---- DDI-T6 ----
test('DDI-T6 machine chips in the bar: All, QServer, Mac; running rows under Recent (Mac 0), all rows under a window', async () => {
  const p = setup(); await p.open();
  const bar = p.one('.ftoolbar');
  assert.equal(bar.querySelectorAll('[data-agent-machine]').length, 3, 'the chips are in the bar');
  assert.equal(p.one('.fagents').querySelectorAll('[data-agent-machine]').length, 0, 'no second set in the Agents panel');
  assert.deepEqual(p.chips(), [['all', 'All2'], ['qserver', 'QServer2'], ['mac', 'Mac0']]);
  await p.pick('2h');
  assert.deepEqual(p.chips(), [['all', 'All5'], ['qserver', 'QServer3'], ['mac', 'Mac2']]);
  p.done();
});

test('DDI-T6 QServer rows only: one chip "QServer n", no All, no Mac', async () => {
  const p = setup({ agents: AGENTS.filter((a) => a.machine === 'qserver') }); await p.open();
  assert.deepEqual(p.chips(), [['qserver', 'QServer2']]);
  p.done();
});

test('DDI-T6 a Mac chip leaves only Mac agent cards and the rest of their chains, and only Mac rows; All restores both', async () => {
  const p = setup(); await p.open(); await p.pick('2h');
  await p.chip('mac').click(); await settle();
  assert.deepEqual(p.nodes(), ['M1', 'M2', 'ask:T-2', 'next:T-2', 'ticket:T-2']);
  assert.deepEqual(p.rows(), ['M1', 'M2']);
  assert.equal(p.chip('mac').getAttribute('aria-pressed'), 'true');
  await p.chip('all').click(); await settle();
  assert.deepEqual(p.nodes(), ids(FLOW)); assert.deepEqual(p.rows(), ['L1', 'H1', 'H2', 'M1', 'M2']);
  p.done();
});

test('DDI-T6 machineOnly (pure): a chain with no agent of that machine goes whole; an agent card with no row counts as QServer; input untouched', () => {
  const G = deepFreeze(structuredClone({ ...FLOW, nodes: [...FLOW.nodes, { id: 'X9', kind: 'helper', state: 'ended', agentId: 'X9', ticket: 'T-1' }], edges: [...FLOW.edges, { from: 'L1', to: 'X9' }] }));
  const mac = F.machineOnly(G, AGENTS, 'mac');
  assert.deepEqual(ids(mac), ['M1', 'M2', 'ask:T-2', 'next:T-2', 'ticket:T-2']);
  assert.ok(mac.edges.every((e) => ids(mac).includes(e.from) && ids(mac).includes(e.to)), 'edges between kept cards only');
  assert.equal(mac.edges.length, 4);
  const q = F.machineOnly(G, AGENTS, 'qserver');
  assert.deepEqual(ids(q), ['H1', 'H2', 'L1', 'X9', 'ask:T-1', 'next:T-1', 'ticket:T-1'], 'X9 has no row: QServer');
  assert.equal(F.machineOnly(G, AGENTS, null), G, 'no machine: the graph as given');
});

test('DDI-T6 machineBar (pure): All only with two or more machines; Recent counts running rows', () => {
  assert.deepEqual(F.machineBar(AGENTS, { recent: true }).map((c) => [c.value, c.count]), [[null, 2], ['qserver', 2], ['mac', 0]]);
  assert.deepEqual(F.machineBar(AGENTS, { recent: false }).map((c) => [c.value, c.count]), [[null, 5], ['qserver', 3], ['mac', 2]]);
  assert.deepEqual(F.machineBar(AGENTS.slice(0, 3), { recent: false }).map((c) => [c.value, c.label, c.count]), [['qserver', 'QServer', 3]]);
  assert.deepEqual(F.machineBar([], { recent: true }), []);
});

// ---- DDI-T11 ----
test('DDI-T11 frozen answers (a 304 hands back the same kept object): open, Recent, a window, a machine chip, a search and the legend never change them', async () => {
  const p = setup({ freeze: true }); await p.open();
  assert.equal(p.one('.err').textContent, '', 'first draw');
  await p.pick('2h'); await p.chip('mac').click(); await settle();
  const box = p.one('[data-search]'); box.value = 'L1'; await doc.fire(box, 'input'); await new Promise((r) => setTimeout(r, 300));
  await p.one('[data-legend-toggle]').click(); await p.pick('recent'); await p.chip('all').click(); await settle();
  assert.equal(p.one('.err').textContent, '', 'no write to a frozen answer');
  assert.deepEqual(p.nodes(), ids(F.activeOnly(FLOW)));
  p.done();
});
