// GRP-T30 GRP-T31 GRP-T32 GRP-T33 GRP-T34 GRP-T35 GRP-T36 GRP-T37 [sev:high] Dev Desk T-0113: the Activity card's group cards
// (public/activity.js in the fake page): open, fold, the poll, keys, "Show past as active", reveal, Find, right click, guards.
// Owner words (2026-12-08, verbatim): "On dev, we have the thing made earlier that the one that are inactive. get collapsed
// automatically. And also ones which are planned get collapsed automatically. So collapse and inactive or done should be in
// different color. But both of them need to be like 20% opacity only. And then both of them should be collapsed into their
// segments. So if they're like nodes between the multiple of such inactive nodes, then the above one should be collapsed into
// one, the below should be collapsed into one. That will make it easy for us to navigate. and understand which one are active
// right now. ... This implement this into current. setup."
// The fake DOM has no CSS: the 20% look and the two colours are W3's CSS-read tests (flow-group-css) and W5's browser test.
// Here: which cards and group cards are drawn, the frame and tab, focus, crumbs and the camera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { createActivity } from '../public/activity.js';
import * as F from '../public/flow.js';
import { openChain } from './helpers/grid.mjs'; // T-0447: All chains is a grid; a test that reads or presses a card opens its chain first
// T-0447: two chains side by side, each with its own ask, as the server sends them. The page shows one at a time, so what the old graph showed
// at once is read by turn(p, ask): All chains, then that chain.

const NOW = new Date(2026, 11, 8, 9, 0).getTime();
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

// T-1: a lead (running) and plain helpers in one column, in edge order; helpers given as [id, state].
// T-2: a Sonnet lead with two running builds and two pending test steps: one "2 planned" run in the TEST column.
function flowOf(helpers, { t2 = true } = {}) {
  const T = 'T-1';
  const agent = (id, kind, state) => ({ id, agentId: id, kind, ticket: T, label: `${id} agent`, model: 'claude-opus-5-5', colour: 'green', state, doing: state === 'active' ? 'working' : 'ended', blocked: false });
  const nodes = [{ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'ask one' }, { id: `ticket:${T}`, kind: 'ticket', ticket: T, label: T },
    agent('L1', 'lead', 'active'), ...helpers.map(([id, state]) => agent(id, 'helper', state)), { id: `next:${T}`, kind: 'next', ticket: T, label: 'running' }];
  const edges = [[`ask:${T}`, `ticket:${T}`], [`ticket:${T}`, 'L1'], ...helpers.map(([id]) => ['L1', id]), ['L1', `next:${T}`]];
  if (t2) {
    const U = 'T-2';
    const sw = (id, kind, loop) => ({ id, agentId: id, kind, ticket: U, ...(loop ? { loop } : {}), label: `${id} agent`, model: 'claude-sonnet-5-5', colour: 'blue', state: 'active', doing: 'working', blocked: false });
    const ph = (m) => ({ id: `stage:${U}:test:${m}`, kind: 'stage', ticket: U, loop: { role: 'test', round: null, module: m }, stage: { state: 'pending' }, label: 'test: pending', colour: null, model: null, blocked: false });
    nodes.push({ id: `ask:${U}`, kind: 'ask', ticket: U, label: 'ask two' }, { id: `ticket:${U}`, kind: 'ticket', ticket: U, label: U }, sw('L2', 'lead'),
      sw('bW1', 'helper', { role: 'build', round: null, module: 'W1' }), sw('bW2', 'helper', { role: 'build', round: null, module: 'W2' }), ph('W1'), ph('W2'),
      { id: `next:${U}`, kind: 'next', ticket: U, label: 'running' });
    edges.push([`ask:${U}`, `ticket:${U}`], [`ticket:${U}`, 'L2'], ['L2', 'bW1'], ['L2', 'bW2'], ['bW1', `stage:${U}:test:W1`], ['bW2', `stage:${U}:test:W2`], ['L2', `next:${U}`]);
  }
  return { nodes, edges: edges.map(([from, to]) => ({ from, to })), window: '2h', windows: [{ key: '30m', label: 'Last 30 min' }, { key: '2h', label: 'Last 2 h' }],
    summary: { active: 2, chains: 2, blocked: 0, tokens: 0, needYou: 0, counts: { active: 2, ended: 0, all: 2 }, models: [] },
    legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }] };
}
const BASE = [['A1', 'ended'], ['A2', 'ended'], ['A3', 'ended'], ['R', 'active']];
const PLANNED = 'group:stage:T-2:test:W1';

function page(first = flowOf(BASE), { matches = [], chain = true } = {}) {
  const doc = makeDocument(); const asked = []; const opened = []; const given = [];
  let cur = first;
  const api = async (path) => { asked.push(path);
    if (path === '/api/flow' || path.startsWith('/api/flow?')) {
      const q = new URLSearchParams(path.split('?')[1] ?? '').get('q');
      const copy = structuredClone({ ...cur, ...(q ? { matches } : {}) }); const ans = deepFreeze(structuredClone(copy)); given.push([ans, copy]); return ans;
    }
    if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.slice(17)); return { id, name: `${id} agent`, kind: 'helper', model: 'claude-opus-5-5', colour: 'green', state: 'active', tokens: {} }; }
    if (path.startsWith('/api/flow/agents')) return [{ id: 'L1', session: 'L1', kind: 'lead', name: 'L1 agent', model: 'claude-opus-5-5', colour: 'green', state: 'active', ticket: 'T-1' }];
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return null; throw new Error('no ' + path); };
  const a = createActivity({ document: doc, api, openPanel: (el) => { opened.push(el.getAttribute('aria-label')); return true; }, now: () => NOW, schedule: () => () => {}, overlay: null, debounceMs: 0 });
  const el = doc.createElement('div'); doc.body.append(el);
  const find = (sel) => el.querySelectorAll(sel);
  const svg = () => find('.fgraph')[0];
  const cards = () => svg().querySelectorAll('[data-node]');
  const card = (id) => cards().find((g) => g.dataset.node === id) ?? null;
  const drawn = () => cards().map((g) => g.dataset.node).sort();
  const groupCards = () => cards().filter((g) => g.classList.contains('k-group'));
  const groupCard = (label) => groupCards().filter((g) => g.querySelector('.fgcount')?.textContent === label);
  const tabs = () => svg().querySelectorAll('[data-group]').filter((g) => g.classList.contains('fgroup'));
  const tab = (id) => tabs().find((g) => g.dataset.group === id) ?? null;
  const tabWords = () => tabs().map((g) => g.querySelector('.fgtabtext')?.textContent).sort();
  const cam = () => svg().querySelector('.fcam')?.getAttribute('transform');
  const crumbs = () => find('.crumb').length;
  const settle = (ms = 15) => new Promise((r) => setTimeout(r, ms));
  const refresh = async (next) => { if (next) cur = next; await a.refresh(); await settle(); };
  const unchanged = () => { for (const [ans, copy] of given) assert.deepEqual(ans, copy, 'the page never changes an answer it was given'); };
  return { doc, a, el, find, svg, cards, card, drawn, groupCards, groupCard, tabs, tab, tabWords, cam, crumbs, settle, refresh, unchanged, asked, opened, ready: a.render(el).then(() => settle()).then(async () => { const c = find('[data-show]').find((b) => b.dataset.show === 'all'); if (c) { await doc.fire(c, 'click'); await settle(); } if (chain) await openChain({ el, doc }, 'ask:T-1'); }) };
}
const key = (p, target, k) => p.doc.fire(target, 'keydown', { key: k });
const turn = async (p, id) => { await p.doc.fire(p.find('.crumb')[0], 'click'); await p.settle(); await openChain(p, id); };
const focused = (p) => p.cards().filter((g) => g.classList.contains('focus')).length;

// T-0094 W1 notes: ported from the unmerged T-0113 branch (test/group-page.test.mjs). activity.js is NOT changed in this round, so cases
// that needed T-0113's activity.js code are dropped: the legend pick (GRP-T36 x3: no data-legend, no "Ended agent" key in live), right click
// on empty graph folds groups (GRP-T35), the crumb drop on fold (GRP-T37 second case), Recent default (D16 activeOnly not ported, P1).
// The page selects Show = All first (live default Active now keeps only running chains). GRP-T59 is new (below).
// T-0447 (plan-r1 section 9): no group card in All chains; the folded runs belong to the one-chain graph
test('GRP-T30 T-0447 All chains has no .k-group and no group tab; the chain press brings them', async () => {
  const p = page(flowOf(BASE), { chain: false }); await p.ready;
  assert.equal(p.find('.k-group').length, 0); assert.equal(p.find('[data-group]').length, 0);
  await openChain(p, 'ask:T-1'); assert.equal(p.groupCards().length, 1); await turn(p, 'ask:T-2'); assert.equal(p.groupCards().length, 1);
  p.a.destroy();
});

// ---- GRP-T30 ----
test('GRP-T30 a "3 done" run and a "2 planned" run are two group cards; a click shows the 3 cards in a frame with one tab; a click on the tab folds them; no panel, no agents call, no focus', async () => {
  const p = page(); await p.ready;
  await turn(p, 'ask:T-2'); const planned = p.groupCard('2 planned'); assert.equal(p.groupCards().length, 1, 'one group card in the second chain');
  for (const id of ['stage:T-2:test:W1', 'stage:T-2:test:W2']) assert.equal(Boolean(p.card(id)), false, `${id} is folded away`);
  assert.ok(p.card('bW1'), 'a running card is drawn'); assert.equal(p.tabs().length, 0);
  await turn(p, 'ask:T-1'); const done = p.groupCard('3 done'); assert.equal(p.groupCards().length, 1, 'and one in the first: two group cards');
  assert.equal(done.length, 1, 'one "3 done" card'); assert.equal(planned.length, 1, 'one "2 planned" card');
  assert.equal(done[0].dataset.node, 'group:A1'); assert.equal(planned[0].dataset.node, PLANNED);
  for (const id of ['A1', 'A2', 'A3']) assert.equal(Boolean(p.card(id)), false, `${id} is folded away`);
  assert.ok(p.card('R') && p.card('L1'), 'running cards are drawn');
  assert.equal(p.tabs().length, 0, 'no tab while everything is folded');
  const before = p.asked.length;
  await p.doc.fire(done[0], 'click', { detail: 1 }); await p.settle(300);
  for (const id of ['A1', 'A2', 'A3']) assert.ok(p.card(id), `${id} shown`);
  assert.equal(Boolean(p.card('group:A1')), false, 'the group card gives way to its cards');
  assert.equal(p.tabs().length, 1, 'one tab'); assert.deepEqual(p.tabWords(), ['3 done']);
  assert.equal(p.tab('group:A1')?.getAttribute('aria-expanded'), 'true');
  await turn(p, 'ask:T-2'); assert.equal(p.groupCard('2 planned').length, 1, 'the planned group stays folded'); await turn(p, 'ask:T-1');
  assert.deepEqual(p.tabWords(), ['3 done'], 'the opened group is still open when its chain is back');
  assert.equal(p.opened.length, 0, 'no panel opens for a group');
  assert.ok(!p.asked.slice(before).some((x) => x.startsWith('/api/flow/agents/')), 'the agents API is never asked for a group');
  assert.equal(focused(p), 0, 'no card took the focus class');
  await p.doc.fire(p.tab('group:A1').querySelector('.fgtabtext'), 'click', { detail: 1 }); await p.settle(300);
  for (const id of ['A1', 'A2', 'A3']) assert.equal(Boolean(p.card(id)), false, `${id} folded again`);
  assert.equal(p.groupCard('3 done').length, 1, 'the group card is back'); assert.equal(p.tabs().length, 0);
  assert.equal(p.opened.length, 0); assert.equal(focused(p), 0);
  p.unchanged();
});

// ---- GRP-T31 ----
test('GRP-T31 an open group stays open over the poll, grows to "4 done", and when a running card lands in its middle both halves stay open; the payload is never changed', async () => {
  const p = page(); await p.ready;
  await p.doc.fire(p.groupCard('3 done')[0], 'click', { detail: 1 }); await p.settle(300);
  await p.refresh(); await p.refresh();
  assert.deepEqual(p.tabWords(), ['3 done'], 'still open after two polls');
  for (const id of ['A1', 'A2', 'A3']) assert.ok(p.card(id), `${id} still shown`);
  await p.refresh(flowOf([['A1', 'ended'], ['A2', 'ended'], ['A3', 'ended'], ['A4', 'ended'], ['R', 'active']]));
  assert.deepEqual(p.tabWords(), ['4 done'], 'the new ended card joins the open group');
  for (const id of ['A1', 'A2', 'A3', 'A4']) assert.ok(p.card(id), `${id} shown`);
  assert.equal(p.groupCard('4 done').length, 0, 'no folded "4 done" card');
  await p.refresh(flowOf([['A1', 'ended'], ['A2', 'ended'], ['Y', 'active'], ['A3', 'ended'], ['A4', 'ended'], ['R', 'active']]));
  assert.equal(p.tabs().length, 2, 'two frames'); assert.deepEqual(p.tabWords(), ['2 done', '2 done']);
  assert.deepEqual(p.tabs().map((g) => g.dataset.group).sort(), ['group:A1', 'group:A3']);
  for (const id of ['A1', 'A2', 'Y', 'A3', 'A4']) assert.ok(p.card(id), `${id} shown`);
  assert.equal(p.groupCards().filter((g) => g.querySelector('.fgcount')?.textContent.endsWith('done')).length, 0, 'no done group folded');
  p.unchanged();
});

// ---- GRP-T32 ----
test('GRP-T32 Enter and Space on a group card open it and focus its tab; Enter and Space on the tab fold it and focus the group card', async () => {
  const p = page(); await p.ready;
  const ev = await key(p, p.groupCard('3 done')[0], 'Enter'); await p.settle();
  assert.equal(ev.defaultPrevented, true, 'Enter on a group card is taken');
  assert.ok(p.card('A1'), 'Enter opened it');
  assert.equal(p.doc.activeElement?.dataset?.group, 'group:A1', 'focus is on its tab');
  await key(p, p.tab('group:A1'), 'Enter'); await p.settle();
  assert.equal(Boolean(p.card('A1')), false, 'Enter on the tab folded it');
  assert.equal(p.doc.activeElement?.dataset?.node, 'group:A1', 'focus is on the group card');
  assert.ok(p.doc.activeElement.classList.contains('k-group'));
  await key(p, p.groupCard('3 done')[0], ' '); await p.settle();
  assert.ok(p.card('A1'), 'Space opened it'); assert.equal(p.doc.activeElement?.dataset?.group, 'group:A1');
  await key(p, p.tab('group:A1'), ' '); await p.settle();
  assert.equal(Boolean(p.card('A1')), false, 'Space on the tab folded it'); assert.equal(p.doc.activeElement?.dataset?.node, 'group:A1');
  assert.equal(p.opened.length, 0, 'a key on a group opens no panel');
  p.unchanged();
});

test('GRP-T32 a double click on a group card or on a tab adds no crumb and changes no zoom', async () => {
  const p = page(); await p.ready;
  const cam = p.cam(); const crumbs = p.crumbs();
  await p.doc.fire(p.groupCard('3 done')[0], 'dblclick', { detail: 2 }); await p.settle();
  assert.equal(p.crumbs(), crumbs, 'no crumb from a group card'); assert.equal(p.cam(), cam, 'no zoom from a group card');
  await p.doc.fire(p.groupCard('3 done')[0], 'click', { detail: 1 }); await p.settle(300);
  assert.ok(p.tab('group:A1'), 'opened');
  const cam2 = p.cam();
  await p.doc.fire(p.tab('group:A1'), 'dblclick', { detail: 2 }); await p.settle();
  assert.equal(p.crumbs(), crumbs, 'no crumb from a tab'); assert.equal(p.cam(), cam2, 'no zoom from a tab');
  assert.equal(p.opened.length, 0);
});

// ---- GRP-T33 ----
test('GRP-T33 "Show past as active" on draws every card and no group; off again brings the groups back and the opened one is still open', async () => {
  const p = page(); await p.ready;
  await p.doc.fire(p.groupCard('3 done')[0], 'click', { detail: 1 }); await p.settle(300);
  assert.ok(p.tab('group:A1'), 'opened');
  const past = p.find('[data-past-active]')[0];
  past.checked = true; await p.doc.fire(past, 'change'); await p.settle();
  assert.ok(p.find('.act')[0].classList.contains('pastlive'), '.act.pastlive set');
  assert.equal(p.groupCards().length, 0, 'no k-group card'); assert.equal(p.tabs().length, 0, 'no frame or tab');
  for (const id of ['A1', 'A2', 'A3', 'R']) assert.ok(p.card(id), `${id} drawn`);
  await turn(p, 'ask:T-2'); assert.equal(p.groupCards().length, 0); for (const id of ['stage:T-2:test:W1', 'stage:T-2:test:W2']) assert.ok(p.card(id), `${id} drawn`);
  past.checked = false; await p.doc.fire(past, 'change'); await p.settle();
  assert.ok(!p.find('.act')[0].classList.contains('pastlive'));
  assert.equal(p.groupCard('2 planned').length, 1, 'the planned group is back, folded'); assert.equal(Boolean(p.card('stage:T-2:test:W1')), false);
  await turn(p, 'ask:T-1');
  assert.deepEqual(p.tabWords(), ['3 done'], 'the group opened before is still open');
  assert.ok(p.card('A1'));
  p.unchanged();
});

// ---- GRP-T37 ----
test('GRP-T37 a selected card that ends next to a folded run keeps its group open while selected; a click on empty graph folds it', async () => {
  // Q runs on in the same column: an untouched view follows the right-most running card of the chain that is shown (fitView), as in the old graph the second chain held it
  const Q = ['Q', 'active']; const p = page(flowOf([...BASE, Q])); await p.ready;
  await p.doc.fire(p.card('R'), 'click', { detail: 1 }); await p.settle(300);
  assert.ok(p.card('R').classList.contains('focus'));
  const cam = p.cam(); const crumbs = p.crumbs();
  await p.refresh(flowOf([['A1', 'ended'], ['A2', 'ended'], ['A3', 'ended'], ['R', 'ended'], Q]));
  for (const id of ['A1', 'A2', 'A3', 'R']) assert.ok(p.card(id), `${id} drawn: the selected card's group is open`);
  assert.ok(p.card('R').classList.contains('focus'), 'R keeps focus');
  assert.deepEqual(p.tabWords(), ['4 done']);
  assert.equal(p.cam(), cam, 'the view did not move'); assert.equal(p.crumbs(), crumbs, 'crumbs unchanged');
  await p.doc.fire(p.svg(), 'click', { detail: 1 }); await p.settle();
  await p.refresh();
  assert.equal(Boolean(p.card('R')), false, 'selection gone: folded'); assert.equal(p.groupCard('4 done').length, 1);
  p.unchanged();
});


// ---- GRP-T34 ----
test('GRP-T34 a Find match in a folded group opens it with the match marked; Enter steps to it; clearing the query folds it and keeps the opened groups', async () => {
  const p = page(flowOf(BASE), { matches: ['A2'] }); await p.ready; await turn(p, 'ask:T-2');
  await p.doc.fire(p.groupCard('2 planned')[0], 'click', { detail: 1 }); await p.settle(300);
  assert.ok(p.card('stage:T-2:test:W1'), 'planned group opened by the person'); await turn(p, 'ask:T-1');
  const box = p.find('[data-search]')[0];
  box.value = 'A2'; await p.doc.fire(box, 'input'); await p.settle(40);
  assert.ok(p.card('A2'), 'the match is drawn'); assert.ok(p.card('A2').classList.contains('match'));
  assert.ok(p.tab('group:A1'), 'its group is open');
  await key(p, box, 'Enter'); await p.settle();
  assert.ok(p.card('A2')?.classList.contains('focus'), 'Enter stepped to the match');
  await key(p, box, 'Escape'); await p.settle(40);
  assert.equal(Boolean(p.card('A2')), false, 'query cleared: folded again'); assert.equal(p.groupCard('3 done').length, 1);
  await turn(p, 'ask:T-2'); assert.deepEqual(p.tabWords(), ['2 planned'], 'the group the person opened stays open');
  p.unchanged();
});

test('GRP-T34 a match that is not the selected card opens its folded group by the match alone', async () => {
  const p = page(flowOf(BASE), { matches: ['R', 'A2'] }); await p.ready;
  const box = p.find('[data-search]')[0];
  box.value = 'agent'; await p.doc.fire(box, 'input'); await p.settle(40);
  assert.ok(p.card('R')?.classList.contains('focus'), 'the first match (R, running) is the selected card');
  assert.ok(p.card('A2'), 'the second match is drawn though it is not selected'); assert.ok(p.card('A2').classList.contains('match'));
  assert.ok(p.tab('group:A1'), 'its group is open because of the match');
  await key(p, box, 'Escape'); await p.settle(40);
  assert.equal(Boolean(p.card('A2')), false, 'query cleared: folded again');
  p.unchanged();
});






// ---- GRP-T59 (T-0094 W1) ----
test('GRP-T59 an svg inside .pastlive draws no group and no q- class; checking "Show past as active" and firing change redraws unfolded through the real activity.js', async () => {
  const doc = makeDocument(); const wrap = doc.createElement('div'); wrap.className = 'act pastlive'; doc.body.append(wrap);
  const svg = doc.createElementNS(F.SVG, 'svg'); svg.setAttribute('class', 'fgraph'); wrap.append(svg);
  const hp = (id, st) => ({ id, kind: 'helper', ticket: 'T-1', agentId: id, label: id, colour: 'green', model: 'claude-opus-5-5', state: st, blocked: false });
  const g = { nodes: [{ id: 'L', kind: 'lead', ticket: 'T-1', label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'active', blocked: false }, hp('a', 'ended'), hp('b', 'ended'), hp('r', 'active')],
    edges: [{ from: 'L', to: 'a' }, { from: 'L', to: 'b' }, { from: 'L', to: 'r' }], summary: { active: 1 } };
  F.drawFlow(svg, F.layoutFlow(structuredClone(g)), { document: doc });
  assert.equal(svg.querySelectorAll('[data-node]').filter((x) => x.classList.contains('k-group')).length, 0, 'no group under .pastlive');
  assert.equal(svg.querySelectorAll('[data-node]').filter((x) => /\bq-(done|planned)\b/.test(x.getAttribute('class'))).length, 0, 'no q- class under .pastlive');
  const p = page(); await p.ready;
  assert.equal(p.groupCard('3 done').length, 1, 'folded before the toggle');
  const past = p.find('[data-past-active]')[0]; past.checked = true; await p.doc.fire(past, 'change'); await p.settle();
  assert.equal(p.groupCards().length, 0, 'unfolded after the toggle (the redraw listens in the bubble phase)');
  for (const id of ['A1', 'A2', 'A3']) assert.ok(p.card(id), `${id} drawn`);
});
