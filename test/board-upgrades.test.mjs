// T-0043 board upgrades on the Activity card (public/activity.js in the fake page): one repo filter, legend picks, right click
// resets, an agent click opens its panel everywhere, the counters in the summary row say and list what they count, and the
// options bar the header Filters button hides.
// Δ 2026-12-16 (T-0043 on r14): r14's bar stays (T-0122 one-line bar: Show chips Active now / All, the Colours key with More,
// the window select, machine chips on the Agents head); T-0099 W1's Legend panel and Recent option are not on this base. The
// tests below drive r14's controls (showAll, the Colours key) and pin the same T-0043 behaviour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { createActivity } from '../public/activity.js';

const NOW = new Date(2026, 11, 7, 9, 0).getTime();
const agent = (id, repo, extra = {}) => ({ id, session: id, kind: 'lead', name: `${id} agent`, model: 'claude-opus-5-5', colour: 'green', state: 'active',
  cwd: `/code/worktrees/wt-${id}`, repo, last: NOW - 1000, started: NOW - 60e3, tokens: {}, ...extra });
// three chains: T-0001 in shop (a lead, a done helper), T-0002 in erp (a blocked fable lead), a session chain in notes (a dead sonnet lead)
const AGENTS = [agent('L1', 'shop'), agent('H1', 'shop', { kind: 'helper', session: 'L1', parent: 'L1', state: 'ended', look: 'done' }),
  agent('L2', 'erp', { model: 'claude-fable-5-2', colour: 'orange', blocked: 'needs a word' }),
  agent('L3', 'notes', { model: 'claude-sonnet-5-5', colour: 'blue', state: 'ended', look: 'dead' })];
const box = (a, ticket) => ({ id: a.id, agentId: a.id, kind: a.kind, label: a.name, model: a.model, colour: a.colour, state: a.state, look: a.look, blocked: Boolean(a.blocked), repo: a.repo, ticket });
const chain = (g, repo, members, ticket = null) => {
  const nodes = [{ id: `ask:${g}`, kind: 'ask', ticket, label: `asked ${g}`, repo }, ...(ticket ? [{ id: `ticket:${g}`, kind: 'ticket', ticket, label: g, repo }] : []),
    ...members.map((a) => box(a, ticket)), { id: `next:${g}`, kind: 'next', ticket, label: 'running', repo }];
  const head = ticket ? `ticket:${g}` : `ask:${g}`; const edges = ticket ? [{ from: `ask:${g}`, to: head }] : [];
  for (const a of members) { edges.push({ from: a.parent ?? head, to: a.id }); if (!members.some((m) => m.parent === a.id)) edges.push({ from: a.id, to: `next:${g}` }); }
  return { nodes, edges };
};
const parts = [chain('T-0001', 'shop', AGENTS.slice(0, 2), 'T-0001'), chain('T-0002', 'erp', [AGENTS[2]], 'T-0002'), chain('session:L3', 'notes', [AGENTS[3]])];
const WINDOWS = [['30m', 'Last 30 min'], ['2h', 'Last 2 h']].map(([key, label]) => ({ key, label }));
const FLOW = { nodes: parts.flatMap((p) => p.nodes), edges: parts.flatMap((p) => p.edges), window: '2h', windows: WINDOWS,
  summary: { active: 2, chains: 3, blocked: 1, tokens: 0, needYou: 2, counts: { active: 2, ended: 2, all: 4 },
    models: [{ model: 'claude-opus-5-5', colour: 'green', count: 1 }, { model: 'claude-fable-5-2', colour: 'orange', count: 1 }],
    ids: { active: ['L1', 'L2'], blocked: ['L2'], models: { 'claude-opus-5-5': ['L1'], 'claude-fable-5-2': ['L2'] }, chains: ['ask:T-0001', 'ask:T-0002', 'ask:session:L3'], needYou: ['T-0002', 'T-0009'] } },
  legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }],
  repos: [{ name: 'erp', tickets: 1, agents: 1 }, { name: 'notes', tickets: 0, agents: 1 }, { name: 'shop', tickets: 1, agents: 2 }] };
const TICKETS = [{ key: 'T-0002', name: 'ERP', status: 'building', fields: { blocker: { what: 'needs a word' } } }, { key: 'T-0009', name: 'Sign off', status: 'waiting_owner', fields: {} }];
const TASKS = [{ id: 'H1', ticket: 'T-0001', title: 'H1 agent', agent: 'H1 agent', model: 'claude-opus-5-5', colour: 'green', finished: NOW - 5000, repo: 'shop' },
  { id: 'X9', ticket: 'T-0002', title: 'erp task', agent: 'L2 agent', model: 'claude-fable-5-2', colour: 'orange', finished: NOW - 9000, repo: 'erp' }];

function page({ flow = FLOW, agents = AGENTS, gate = null, tickets = TICKETS, usage = null } = {}) {
  const doc = makeDocument(); const asked = []; const opened = []; const ticketsOpened = [];
  const qs = (path) => new URLSearchParams(path.split('?')[1] ?? '');
  const api = async (path) => { asked.push(path);
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return flow;
    if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.slice(17)); return agents.find((a) => a.id === id) ?? Promise.reject(new Error('no such agent')); }
    if (path.startsWith('/api/flow/agents')) { const r = qs(path).get('repo'); if (gate?.[r ?? 'ALL']) await gate[r ?? 'ALL']; return r ? agents.filter((x) => x.repo === r) : agents; }
    if (path.startsWith('/api/flow/tasks')) { const r = qs(path).get('repo'); return r ? TASKS.filter((t) => t.repo === r) : TASKS; }
    if (path === '/api/flow/usage') return usage; throw new Error('no ' + path); };
  const a = createActivity({ document: doc, api, openTicket: (key) => ticketsOpened.push(key), tickets: () => tickets,
    openPanel: (el) => { opened.push(el.getAttribute('aria-label')); return true; }, now: () => NOW, schedule: () => () => {}, overlay: null, debounceMs: 0 });
  const el = doc.createElement('div'); doc.body.append(el);
  const find = (sel) => el.querySelectorAll(sel);
  const drawn = () => find('[data-node]').map((n) => n.dataset.node).sort();
  const listed = () => find('[data-agent-row]').map((n) => n.dataset.agentRow).sort();
  return { doc, a, el, find, drawn, listed, asked, opened, ticketsOpened, ready: a.render(el), settle: () => new Promise((r) => setTimeout(r, 10)) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const choose = async (p, v) => { const sel = p.find('[data-window]')[0]; sel.value = v; await p.doc.fire(sel, 'change'); await p.settle(); };
const showChip = (p, v) => p.find('[data-show]').find((c) => c.dataset.show === v);
const showAll = async (p) => { await p.doc.fire(showChip(p, 'all'), 'click'); await p.settle(); };
const legendMore = (p) => p.find('[data-legend-more]')[0];

// ---- BU-T6a: the options bar the header Filters button hides, and the label plus hint of each filter group ----
test('BU-T6a the options bar is the #factbar hook; hidden stays hidden over a refresh; the css hides it; every filter group has its label and a hint, no hint sentence on the page', async () => {
  const p = page(); await p.ready;
  const bar = p.find('[data-options-bar]')[0];
  assert.ok(bar, 'the bar carries data-options-bar'); assert.equal(bar.getAttribute('id'), 'factbar'); assert.match(bar.className, /\bftoolbar\b/);
  bar.hidden = true; await p.a.refresh(); await p.settle();
  assert.equal(p.find('[data-options-bar]')[0].hidden, true, 'a refresh does not un-hide the bar');
  const css = readFileSync(new URL('../public/flow.css', import.meta.url), 'utf8').replace(/\s+/g, '');
  assert.ok(css.includes('.ftoolbar[hidden]{display:none}'), 'flow.css hides the bar when hidden is set (.ftoolbar sets display:flex)');
  const groups = p.find('[data-filter-group]');
  assert.deepEqual(groups.map((g) => g.dataset.filterGroup), ['show', 'find', 'repo', 'ticket', 'model']);
  const words = { show: 'Show', repo: 'Repo', find: 'Find', ticket: 'Ticket', model: 'Model' };
  for (const g of groups) {
    const k = g.dataset.filterGroup;
    assert.equal(g.querySelectorAll('.ftlabel, .flabel')[0]?.textContent, words[k], `${k} label`);
    assert.ok((g.getAttribute('title') ?? '').length > 10, `${k} has a title hint`);
    assert.ok(g.getAttribute('aria-label')?.startsWith(words[k]), `${k} aria-label names the group`);
    assert.ok(!p.el.textContent.includes(g.getAttribute('title')), `${k} hint is not page text`);
    assert.equal(bar.contains(g), ['show', 'repo', 'find'].includes(k), `${k} sits ${bar.contains(g) ? 'in' : 'out of'} the bar`);
  }
  p.a.destroy();
});

// ---- BU-T4 (page half): the legend entries pick what the graph and the agents list show ----
const agentsDrawn = (p) => p.find('[data-node]').filter((n) => /\bk-(lead|helper)\b/.test(n.getAttribute('class'))).map((n) => n.dataset.node).sort();
test('BU-T4 legend: entries are buttons in the Colours key; a pick narrows graph and list, again clears, another switches; counts stay unfiltered and out of the text', async () => {
  const p = page(); await p.ready; await showAll(p);
  const toggle = legendMore(p); const panel = p.find('.flegend')[0];
  assert.ok(panel.closest('[data-section="colours"]'), 'the key sits in the Colours section of the bar (r14, T-0122)');
  const entries = panel.querySelectorAll('[data-legend]');
  assert.deepEqual(entries.map((b) => b.dataset.legend), ['model:orange', 'model:green', 'model:blue', 'look:blocked']);
  for (const b of entries) {
    assert.equal(b.tagName, 'BUTTON'); assert.equal(b.getAttribute('type'), 'button'); assert.equal(b.getAttribute('aria-pressed'), 'false');
    assert.doesNotMatch(b.textContent, /\d/, `${b.dataset.legend} text is the bare label`);
    assert.equal(b.getAttribute('aria-label'), `${b.textContent}, ${b.dataset.count} agents`);
  }
  const counts = () => entries.map((b) => b.dataset.count);
  assert.deepEqual(counts(), ['1', '2', '1', '1'], 'Fable 1, Opus 2, Other 1, Blocked 1');
  const keys = p.find('.flegend')[0].children; assert.equal([...keys].filter((k) => k.tagName === 'SPAN').length, 6, 'the six drawing keys (r14 adds Wrong model for flow) stay spans');
  const entry = (v) => p.find('[data-legend]').find((b) => b.dataset.legend === v);
  const head = () => p.find('.fagents')[0].querySelectorAll('.fcount')[0].textContent;

  await p.doc.fire(entry('look:blocked'), 'click'); await p.settle();
  assert.equal(entry('look:blocked').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(agentsDrawn(p), ['L2'], 'only blocked agents drawn');
  assert.deepEqual(p.drawn(), ['L2', 'ask:T-0002', 'next:T-0002', 'ticket:T-0002'], 'with the boxes of its chain');
  assert.deepEqual(p.listed(), ['L2'], 'and listed'); assert.equal(head(), '1', 'the Agents head counts the pick');
  assert.equal(toggle.dataset.legendPicked, 'look:blocked', 'the More button carries the pick');
  assert.deepEqual(counts(), ['1', '2', '1', '1'], 'counts stay the unfiltered totals');

  await p.doc.fire(entry('model:green'), 'click'); await p.settle();
  assert.deepEqual(agentsDrawn(p), ['H1', 'L1'], 'another entry switches'); assert.deepEqual(p.listed(), ['H1', 'L1']);
  assert.equal(entry('look:blocked').getAttribute('aria-pressed'), 'false');
  assert.equal(toggle.dataset.legendPicked, 'model:green');

  await p.doc.fire(entry('model:green'), 'click'); await p.settle();
  assert.deepEqual(agentsDrawn(p), ['H1', 'L1', 'L2', 'L3'], 'a second click shows all'); assert.deepEqual(p.listed(), ['H1', 'L1', 'L2', 'L3']);
  assert.equal('legendPicked' in toggle.dataset, false);

  await p.doc.fire(p.find('.flegend')[0].children[3], 'click'); await p.settle();
  assert.deepEqual(agentsDrawn(p), ['H1', 'L1', 'L2', 'L3'], 'a key entry does nothing');
  assert.match(p.find('.flegend')[0].textContent, /^Fable.*Opus.*Other models.*Blocked$/, 'cards.test.mjs:286 still reads the legend');
  const css = readFileSync(new URL('../public/flow.css', import.meta.url), 'utf8').replace(/\s+/g, '');
  assert.ok(css.includes('.flegend[data-count]::after{content:attr(data-count)'), 'the count is drawn by CSS from data-count');
  p.a.destroy();
});

test('BU-T4 legend: under a pick the machine chips count what the list can show', async () => {
  const two = AGENTS.map((a) => ({ ...a, machine: a.id === 'L3' ? 'mac' : 'qserver' }));
  const p = page({ agents: two }); await p.ready; await showAll(p);
  const n = (v) => p.find('[data-agent-machine]').find((c) => c.dataset.agentMachine === v).querySelectorAll('.n')[0].textContent;
  assert.deepEqual([n('all'), n('qserver'), n('mac')], ['4', '3', '1']);
  await p.doc.fire(p.find('[data-legend]').find((b) => b.dataset.legend === 'look:blocked'), 'click'); await p.settle();
  assert.deepEqual([n('all'), n('qserver'), n('mac')], ['1', '1', '0']);
  p.a.destroy();
});

// ---- BU-T3: one Repo filter for the whole card ----
const repoChip = (p, v) => p.find('[data-repo-chip]').find((c) => c.dataset.repoChip === v);
test('BU-T3 repo chips list every repo; a pick narrows graph, agents and done tasks and asks the server for that repo; task chips reset; All brings all back', async () => {
  const p = page(); await p.ready; await showAll(p);
  assert.deepEqual(p.find('[data-repo-chip]').map((c) => c.dataset.repoChip), ['all', 'erp', 'notes', 'shop']);
  assert.ok(p.find('[data-filter-group="repo"]')[0].contains(repoChip(p, 'erp')), 'the chips sit in the Repo group of the bar');
  assert.equal(repoChip(p, 'all').getAttribute('aria-pressed'), 'true');
  const n = (c) => c.querySelectorAll('.n')[0].textContent; const head = () => p.find('.fagents')[0].querySelectorAll('.fcount')[0].textContent;
  assert.equal(n(repoChip(p, 'all')), head(), 'All counts every agent, as the Agents head does'); assert.equal(n(repoChip(p, 'shop')), '2');
  await p.doc.fire(p.find('[data-task-ticket]').find((c) => c.dataset.taskTicket === 'T-0001'), 'click');
  await p.doc.fire(repoChip(p, 'erp'), 'click'); await p.settle();
  assert.equal(repoChip(p, 'erp').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(p.drawn(), ['L2', 'ask:T-0002', 'next:T-0002', 'ticket:T-0002'], 'only the erp chain is drawn');
  assert.deepEqual(p.listed(), ['L2'], 'only erp agents are listed');
  assert.ok(p.asked.includes('/api/flow/agents?state=all&window=2h&repo=erp'), 'the list asks the server for that repo, past the newest 300');
  assert.ok(p.asked.includes('/api/flow/tasks?window=2h&repo=erp'), 'so do the done tasks');
  assert.deepEqual(p.find('[data-task-row]').map((r) => r.dataset.taskRow), ['X9']);
  assert.equal(p.find('[data-task-ticket]').find((c) => c.dataset.taskTicket === 'all').getAttribute('aria-pressed'), 'true', 'the task Ticket filter is back to All');
  await p.doc.fire(repoChip(p, 'all'), 'click'); await p.settle();
  assert.equal(p.drawn().length, FLOW.nodes.length); assert.deepEqual(p.listed(), ['H1', 'L1', 'L2', 'L3']);
  assert.deepEqual(p.find('[data-task-row]').map((r) => r.dataset.taskRow), ['H1', 'X9']);
  p.a.destroy();
});

test('BU-T3 review refresh-inflight-stale-repo: an answer for an earlier pick never lands on the new pick', async () => {
  let release, releaseAll; const gate = {};
  const p = page({ gate }); await p.ready; await showAll(p);
  gate.erp = new Promise((r) => { release = r; }); gate.ALL = new Promise((r) => { releaseAll = r; });
  p.doc.fire(repoChip(p, 'erp'), 'click'); await p.settle(); // asks for erp, held
  p.doc.fire(repoChip(p, 'all'), 'click'); await p.settle(); // All, while erp is still coming
  release(); await wait(40);
  assert.deepEqual(p.listed(), ['H1', 'L1', 'L2', 'L3'], 'the late erp answer never lands on the All pick, not even for a moment');
  releaseAll(); await wait(40);
  assert.deepEqual(p.listed(), ['H1', 'L1', 'L2', 'L3'], 'All lists every agent');
  p.a.destroy();
});

test('BU-T3 review repo-all-count-skips-no-repo-agents and usage-colour-from-filtered-agents: All counts agents in no repo; Usage keeps model colours under a pick; the narrow card counts every running agent', async () => {
  const usage = { byModel: { 'claude-fable-5-2': { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2 } }, bySource: {}, total: 2, cacheRead: 0, agents: 1, sessions: 1 };
  const p = page({ usage, flow: { ...FLOW, repos: FLOW.repos.slice(1) } }); await p.ready;
  assert.equal(repoChip(p, 'all').querySelectorAll('.n')[0].textContent, '4', 'summary.counts.all, not the sum of the repos named');
  await p.doc.fire(repoChip(p, 'shop'), 'click'); await p.settle();
  assert.ok(p.find('.fusage')[0].querySelectorAll('.mdot').some((d) => /\bm-fable\b/.test(d.getAttribute('class'))), 'Fable stays orange');
  const el = p.doc.createElement('div'); p.doc.body.append(el); await p.a.mini(el);
  assert.equal(el.querySelectorAll('.dmdot').length, 2, 'both running agents, not only the picked repo\'s');
  p.a.destroy();
});

// ---- BU-T10: the counters in the summary row are buttons that list exactly what they count ----
const counter = (p, kind) => p.find('[data-counter]').find((b) => b.dataset.counter === kind);
test('BU-T10 every counter is a button with its hint; need you lists exactly its tickets and a row opens the ticket panel; a second click closes the list', async () => {
  const p = page(); await p.ready;
  assert.deepEqual(p.find('[data-counter]').map((b) => b.dataset.counter), ['active', 'model:claude-opus-5-5', 'model:claude-fable-5-2', 'chains', 'blocked', 'needYou']);
  for (const b of p.find('[data-counter]')) {
    assert.equal(b.tagName, 'BUTTON'); assert.equal(b.getAttribute('aria-expanded'), 'false');
    assert.match(b.getAttribute('title'), /Click to list them/); assert.match(b.getAttribute('aria-label'), /: .*Click to list them/);
    assert.ok(!p.el.textContent.includes(b.getAttribute('title')), 'the hint is not page text');
  }
  assert.match(counter(p, 'needYou').getAttribute('aria-label'), /^2 tickets need you: Tickets waiting on your word/);
  assert.match(p.find('.fwin')[0].textContent, /agents running2/, 'the summary row still reads as before');
  await p.doc.fire(counter(p, 'needYou'), 'click'); await p.settle();
  assert.equal(counter(p, 'needYou').getAttribute('aria-expanded'), 'true');
  const rows = p.find('[data-counted-ticket]');
  assert.deepEqual(rows.map((r) => r.dataset.countedTicket), ['T-0002', 'T-0009'], 'exactly the keys the server counted');
  assert.match(rows[0].textContent, /T-0002.*ERP.*needs a word/); assert.match(rows[1].textContent, /T-0009.*Sign off.*waiting on you/);
  await p.doc.fire(rows[1], 'click'); assert.deepEqual(p.ticketsOpened, ['T-0009'], 'a row opens its ticket panel');
  await p.doc.fire(counter(p, 'needYou'), 'click'); await p.settle();
  assert.equal(p.find('[data-counted-ticket]').length, 0, 'a second click puts the list away'); assert.equal(p.find('.fcounted')[0].hidden, true);
  p.a.destroy();
});

test('BU-T10 agents active, blocked and each model list their ids with name and model, even under a repo pick; a row opens its agent; a chain row zooms to it', async () => {
  const p = page(); await p.ready; await showAll(p);
  const listOf = async (kind) => { await p.doc.fire(counter(p, kind), 'click'); await p.settle(); return p.find('[data-counted-agent]').map((r) => r.dataset.countedAgent); };
  assert.deepEqual(await listOf('active'), ['L1', 'L2']);
  assert.deepEqual(await listOf('blocked'), ['L2'], 'another counter switches the list');
  assert.deepEqual(await listOf('model:claude-fable-5-2'), ['L2']);
  await p.doc.fire(p.find('[data-counted-agent]')[0], 'click'); await wait(10);
  assert.equal(p.opened.at(-1), 'Agent L2 agent');
  await p.doc.fire(counter(p, 'model:claude-fable-5-2'), 'click'); await p.settle();
  await p.doc.fire(repoChip(p, 'shop'), 'click'); await p.settle();
  const row = (await listOf('blocked'), p.find('[data-counted-agent]')[0]);
  assert.equal(row.dataset.countedAgent, 'L2', 'review counted-rows-bare-ids-under-repo: an agent of another repo');
  assert.match(row.textContent, /L2 agent/); assert.match(row.textContent, /Fable 5\.2/);
  await p.doc.fire(counter(p, 'chains'), 'click'); await p.settle();
  const chains = p.find('[data-counted-chain]'); assert.deepEqual(chains.map((r) => r.dataset.countedChain), ['ask:T-0001', 'ask:T-0002', 'ask:session:L3']);
  await p.doc.fire(chains[1], 'click'); await p.settle();
  assert.match(p.find('.fcrumbs')[0].textContent, /asked T-0002/, 'review chains-counter-dead-click-when-filtered: a chain the repo pick hid still zooms');
  assert.equal(repoChip(p, 'all').getAttribute('aria-pressed'), 'true', 'the pick that hid it is cleared');
  assert.equal(p.find('.fcounted')[0].hidden, true, 'and the list is put away');
  p.a.destroy();
});

test('BU-T10 a counter keeps the keyboard focus when the row is drawn again', async () => {
  const p = page(); await p.ready;
  counter(p, 'needYou').focus(); await p.doc.fire(counter(p, 'needYou'), 'click'); await p.settle();
  await p.a.refresh(); await p.settle();
  assert.equal(p.doc.activeElement?.dataset?.counter, 'needYou');
  p.a.destroy();
});

// ---- BU-T5: right click on the empty graph resets every view; on a box it steps back one level; a touch long press resets nothing ----
const seen = (p) => ({ pressed: p.find('[aria-pressed]').map((b) => `${b.dataset.legend ?? b.dataset.repoChip ?? b.dataset.agentMachine ?? b.dataset.taskTicket ?? b.dataset.taskModel ?? b.textContent}=${b.getAttribute('aria-pressed')}`).sort(),
  crumbs: p.find('.fcrumbs')[0].textContent, camera: p.find('.fcam')[0].getAttribute('transform'), focus: p.find('[data-node]').filter((n) => /\bfocus\b/.test(n.getAttribute('class'))).length,
  drawn: p.drawn(), listed: p.listed(), window: p.find('[data-window]')[0].value, find: p.find('[data-search]')[0].value, counted: p.find('.fcounted')[0].hidden, legendPicked: legendMore(p).dataset.legendPicked ?? null });
const TWO = AGENTS.map((a) => ({ ...a, machine: a.id === 'L3' ? 'mac' : 'qserver' }));
test('BU-T5 a right click on the empty graph gives the state of a fresh mount; the colour key stays as it was; on a box at depth 2 it steps back to depth 1', async () => {
  const fresh = page({ agents: TWO }); await fresh.ready; await fresh.settle(); const want = seen(fresh); fresh.a.destroy();
  const p = page({ agents: TWO }); await p.ready; await p.settle(); const svg = p.find('svg')[0];
  const node = (id) => p.find('[data-node]').find((n) => n.dataset.node === id);
  await choose(p, '30m'); await showAll(p);
  await p.doc.fire(legendMore(p), 'click');
  await p.doc.fire(repoChip(p, 'shop'), 'click'); await p.settle();
  await p.doc.fire(p.find('[data-legend]').find((b) => b.dataset.legend === 'model:green'), 'click'); await p.settle();
  await p.doc.fire(p.find('[data-agent-machine]').find((c) => c.dataset.agentMachine === 'qserver'), 'click');
  await p.doc.fire(p.find('[data-task-ticket]').find((c) => c.dataset.taskTicket === 'T-0001'), 'click');
  await p.doc.fire(p.find('[data-task-model]').find((c) => c.dataset.taskModel !== 'all'), 'click');
  const box = p.find('[data-search]')[0]; box.value = 'build'; await p.doc.fire(box, 'input'); await wait(20);
  await p.doc.fire(counter(p, 'active'), 'click');
  await p.doc.fire(p.find('[aria-label="Zoom in"]')[0], 'click');
  await p.doc.fire(svg, 'pointerdown', { button: 0, pointerType: 'mouse', clientX: 10, clientY: 10, pointerId: 1 }); await p.doc.fire(svg, 'pointermove', { clientX: 90, clientY: 60 }); await p.doc.fire(svg, 'pointerup', {});
  await p.doc.fire(node('L1'), 'dblclick'); await p.settle();
  assert.notDeepEqual(seen(p), want, 'the view was changed');
  await p.doc.fire(svg, 'pointerdown', { button: 2, pointerType: 'mouse', clientX: 5, clientY: 5, pointerId: 2 });
  const menu = await p.doc.fire(svg, 'contextmenu'); await p.settle(); await p.settle();
  assert.equal(menu.defaultPrevented, true, 'no browser menu');
  assert.deepEqual(seen(p), want, 'a right click on the empty graph is a fresh mount');
  assert.equal(showChip(p, 'active').getAttribute('aria-pressed'), 'true', 'Show is back on Active now');
  assert.equal(legendMore(p).getAttribute('aria-expanded'), 'true', 'the open colour key is not a view');
  assert.ok(p.asked.at(-3)?.startsWith('/api/flow') && !p.asked.slice(-4).some((q) => /repo=|window=30m|q=build/.test(q)), 'refetched for the fresh view');
  await showAll(p);
  await p.doc.fire(node('L1'), 'dblclick'); await p.doc.fire(node('H1'), 'dblclick');
  assert.equal(p.find('.crumb').length, 3, 'depth 2');
  await p.doc.fire(node('H1'), 'contextmenu'); await p.settle();
  assert.equal(p.find('.crumb').length, 2, 'a right click on a box steps back one level');
  p.a.destroy();
});

test('BU-T5 review rightclick-reset-on-touch-longpress: a touch long press on the empty graph resets nothing', async () => {
  const p = page(); await p.ready; const svg = p.find('svg')[0];
  await p.doc.fire(repoChip(p, 'shop'), 'click'); await p.settle();
  await p.doc.fire(p.find('[data-legend]').find((b) => b.dataset.legend === 'look:blocked'), 'click'); await p.settle();
  await p.doc.fire(svg, 'pointerdown', { button: 0, pointerType: 'touch', clientX: 5, clientY: 5, pointerId: 3 }); await p.doc.fire(svg, 'pointerup', {});
  await p.doc.fire(svg, 'contextmenu'); await p.settle();
  assert.equal(p.find('[data-legend]').find((b) => b.dataset.legend === 'look:blocked').getAttribute('aria-pressed'), 'true', 'a touch keeps the legend pick');
  assert.equal(repoChip(p, 'shop').getAttribute('aria-pressed'), 'true', 'and the repo pick');
  p.a.destroy();
});

// ---- BU-T8: every place that shows an agent opens its details panel; a double click zooms and never opens one ----
const PLACES = [
  ['a lead box in the graph', 'L1 agent', async (p) => p.doc.fire(p.find('[data-node]').find((n) => n.dataset.node === 'L1'), 'click', { detail: 1 })],
  ['a helper box in the graph (Show All)', 'H1 agent', async (p) => { await showAll(p); return p.doc.fire(p.find('[data-node]').find((n) => n.dataset.node === 'H1'), 'click', { detail: 1 }); }],
  ['an Agents list row', 'L2 agent', async (p) => p.doc.fire(p.find('[data-agent-row="L2"]')[0], 'click')],
  ['a done task row', 'H1 agent', async (p) => p.doc.fire(p.find('[data-task-row="H1"]')[0], 'click')],
  ['a counted row', 'L2 agent', async (p) => { await p.doc.fire(counter(p, 'blocked'), 'click'); return p.doc.fire(p.find('[data-counted-agent]')[0], 'click'); }],
  ['a row listed after a legend pick', 'L2 agent', async (p) => { await p.doc.fire(p.find('[data-legend]').find((b) => b.dataset.legend === 'look:blocked'), 'click'); return p.doc.fire(p.find('[data-agent-row="L2"]')[0], 'click'); }],
  ['a row listed after a repo pick', 'L1 agent', async (p) => { await p.doc.fire(repoChip(p, 'shop'), 'click'); await p.settle(); return p.doc.fire(p.find('[data-agent-row="L1"]')[0], 'click'); }],
  ['Enter on a lead box', 'L2 agent', async (p) => p.doc.fire(p.find('[data-node]').find((n) => n.dataset.node === 'L2'), 'keydown', { key: 'Enter' })],
  ['Enter on the next box of a chain with no ticket (its agent)', 'L3 agent', async (p) => { await showAll(p); return p.doc.fire(p.find('[data-node]').find((n) => n.dataset.node === 'next:session:L3'), 'keydown', { key: 'Enter' }); }],
];
test('BU-T8 a click on an agent anywhere opens its details panel', async () => {
  const got = {};
  for (const [where, , act] of PLACES) { const p = page(); await p.ready; await act(p); await wait(300); got[where] = p.opened.at(-1) ?? 'nothing'; p.a.destroy(); }
  assert.deepEqual(got, Object.fromEntries(PLACES.map(([where, name]) => [where, `Agent ${name}`])));
});
test('BU-T8 the next box opens on click, Enter and Space: its ticket panel when it has one', async () => {
  for (const [type, init] of [['click', { detail: 1 }], ['keydown', { key: 'Enter' }], ['keydown', { key: ' ' }]]) {
    const p = page(); await p.ready;
    const ev = await p.doc.fire(p.find('[data-node]').find((n) => n.dataset.node === 'next:T-0002'), type, init); await wait(300);
    assert.deepEqual(p.ticketsOpened, ['T-0002'], `${type} ${init.key ?? ''}`); assert.deepEqual(p.opened, []);
    if (init.key === ' ') assert.equal(ev.defaultPrevented, true, 'Space does not scroll the page');
    p.a.destroy();
  }
});
test('BU-T8 / BU-T12 a double click on a box zooms in and never opens a panel', async () => {
  const p = page(); await p.ready; const b = p.find('[data-node]').find((n) => n.dataset.node === 'L1');
  await p.doc.fire(b, 'click', { detail: 1 }); await p.doc.fire(b, 'click', { detail: 2 }); await p.doc.fire(b, 'dblclick'); await wait(300);
  assert.deepEqual(p.opened, []); assert.equal(p.find('.crumb').length, 2);
  p.a.destroy();
});

// ---- BU-T12: earlier rulings still hold on this page ----
test('BU-T12 guard: a plain wheel never zooms, Ctrl + wheel does; Active now on mount; the colour key folded on open', async () => {
  const p = page(); await p.ready; const svg = p.find('svg')[0];
  const k = () => Number(/scale\(([-\d.]+)\)/.exec(p.find('.fcam')[0].getAttribute('transform'))[1]);
  assert.equal(showChip(p, 'active').getAttribute('aria-pressed'), 'true', 'Active now on mount');
  assert.ok(!p.find('.flegend')[0].classList.contains('open'), 'colour key folded on open');
  assert.equal(legendMore(p).getAttribute('aria-expanded'), 'false');
  const k0 = k(); await p.doc.fire(svg, 'wheel', { deltaY: 40 }); assert.equal(k(), k0, 'plain wheel scrolls, never zooms');
  await p.doc.fire(svg, 'wheel', { deltaY: -100, ctrlKey: true }); assert.notEqual(k(), k0, 'Ctrl + wheel zooms');
  p.a.destroy();
});

// W5 sweep red (r2 88833d3): on a phone the sticky bar (Repo row, counters) grew to 1038 px in an 844 px window and covered
// the graph and the rows under it. On a phone the bar scrolls with the page; the hidden rule still hides it.
test('BU-T6a phone: at phone width the options bar is not sticky, so it never covers the graph; hidden still hides it', () => {
  const css = readFileSync(new URL('../public/flow.css', import.meta.url), 'utf8').replace(/\s+/g, '');
  const phone = [...css.matchAll(/@media\(max-width:(\d+)px\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].filter(([, w]) => Number(w) >= 600);
  assert.ok(phone.some(([, , body]) => /(^|\})\.ftoolbar\{[^}]*position:static/.test(body)), 'a phone media rule sets .ftoolbar{position:static}');
  assert.ok(css.includes('.ftoolbar[hidden]{display:none}'));
});

// ---- BU-T13 (T-0043 on r14): the Repo group and the counters must not push the graph's zoom buttons below the window ----
// Δ 2026-12-16 (T-0043 on r14): R14-T1 at 1920 went red: the bar grew 75 -> 140 px (legend picks wider, Repo group and two
// more counters on line 2) while the stage kept 100vh - 170px, so the zoom buttons sat under the fold.
test('BU-T13 the stage height follows the measured options bar (--fbar-h); the folded colour key hides the pick counts', async () => {
  const css = readFileSync(new URL('../public/flow.css', import.meta.url), 'utf8').replace(/\s+/g, '');
  const stageRule = /\.fstage\{[^}]*\}/.exec(css)?.[0] ?? '';
  assert.match(stageRule, /height:[^;]*100vh[^;]*var\(--fbar-h/, 'the stage height takes the bar height off 100vh');
  assert.doesNotMatch(stageRule, /--stage-h/);
  // main's ui-views.css (T-0120, loaded last) owns the stage height: a dragged --pane-stage wins, else 100vh less the bar
  const views = readFileSync(new URL('../public/ui-views.css', import.meta.url), 'utf8').replace(/\s+/g, '');
  assert.match(/\.fstage\{[^}]*\}/.exec(views)?.[0] ?? '', /height:var\(--pane-stage,[^;]*100vh[^;]*var\(--fbar-h/, 'ui-views.css: the fallback takes the bar height off 100vh');
  assert.ok(css.includes('.flegend:not(.open)[data-count]::after{display:none}'), 'folded, the key shows no counts, so line 1 keeps one row');
  const p = page(); await p.ready; await p.settle();
  const stage = p.find('.fstage')[0];
  assert.equal(stage.style.getPropertyValue('--fbar-h'), '600px', 'the stage reads the bar height (fake rect: 600)');
  p.a.destroy();
});
