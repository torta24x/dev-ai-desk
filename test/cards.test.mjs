// Seam: public/cards.js wires the board page into two cards (Board and Activity, dual.js), and public/activity.js
// fills the Activity card from /api/flow/*: graph, agents list, done tasks, CLI panels and the agent side panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';

const doc = makeDocument();
globalThis.document = doc; // overlay.js binds to the page it finds, as in the browser
const { wireCards } = await import('../public/cards.js');

const NOW = Date.parse('2026-11-21T10:00:00Z');
const AGENTS = [
  { id: 'L1', session: 's1', kind: 'lead', name: 'manager', model: 'claude-opus-5-5', colour: 'green', state: 'active', doing: 'Bash desk board', memKb: 400000, started: NOW - 3600e3, last: NOW - 5e3, cwd: '/x/dev-desk', ticket: 'T-0042', tokens: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
  { id: 'H1', session: 's1', parent: 'L1', kind: 'helper', name: 'builder', model: 'claude-fable-1', colour: 'orange', state: 'active', blocked: 'API error', doing: 'Edit src/x.mjs', started: NOW - 600e3, last: NOW - 2e3, cwd: '/x/dev-desk', ticket: 'T-0042', tokens: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
  { id: 'H2', session: 's1', parent: 'L1', kind: 'helper', name: 'checker', model: 'claude-sonnet-5-5', colour: 'blue', state: 'ended', doing: 'Read a', started: NOW - 900e3, last: NOW - 800e3, cwd: '/x/dev-desk', ticket: 'T-0042', tokens: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
];
const TASKS = [{ id: 'H2', ticket: 'T-0042', title: 'check the diff', agent: 'checker', model: 'claude-sonnet-5-5', colour: 'blue', finished: NOW - 800e3, took_ms: 100e3, result: 'all good' },
  { id: 'H9', ticket: 'T-0007', title: 'older one', agent: 'x', model: 'claude-opus-5-5', colour: 'green', finished: NOW - 9e6, took_ms: 5e3, result: 'done' }];
const FLOW = { nodes: [{ id: 'ask:T-0042', kind: 'ask', label: 'show me', ticket: 'T-0042' }, { id: 'ticket:T-0042', kind: 'ticket', label: 'T-0042 Flow' },
  ...AGENTS.map((a) => ({ id: a.id, kind: a.kind, label: a.name, model: a.model, colour: a.colour, state: a.state, blocked: Boolean(a.blocked), doing: a.doing, agentId: a.id })),
  { id: 'next:T-0042', kind: 'next', label: 'running' }],
edges: [['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L1'], ['L1', 'H1'], ['L1', 'H2'], ['H1', 'next:T-0042'], ['H2', 'next:T-0042']].map(([from, to]) => ({ from, to })),
summary: { active: 2, chains: 1, blocked: 1, tokens: 20, models: [{ model: 'claude-opus-5-5', colour: 'green', count: 1 }], needYou: 0 } };
const USAGE = { plan: { type: 'max', tier: 'default_claude_max_20x' }, limits: null, limitsNote: 'not readable on this machine', byModel: { 'claude-opus-5-5': { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, total: 7 } },
  bySource: { 'dev-desk': 7 }, total: 7, cacheRead: 3, agents: 3, sessions: 1, since: NOW - 3600e3, lastActivity: NOW - 2e3 };
const FULL = { ...AGENTS[1], prompt: 'You are builder.\nWrite the thing.', files: ['/x/dev-desk/src/x.mjs'], memScope: 'session', memKb: 400000, context: { tokens: 50000, window: 200000 }, branch: 'feature/t-0042' };

const WINDOWS = [['5m', 'Last 5 min'], ['30m', 'Last 30 min'], ['2h', 'Last 2 h'], ['48h', 'Last 48 h']].map(([key, label]) => ({ key, label }));
const SUMMARY = { chains: { total: 3, started: 2, done: 1, failed: 1, running: 1 }, models: [{ model: 'claude-opus-5-5', colour: 'green', count: 2 }], tasksDone: 4,
  failures: [{ id: 'H1', name: 'builder', blocked: 'API error 529', last: NOW - 60e3 }] };
const windowed = (path) => { const q = new URLSearchParams(path.split('?')[1] ?? ''); const w = q.get('window') ?? '2h'; const text = (q.get('q') ?? '').toLowerCase();
  return { ...FLOW, window: w, windows: WINDOWS, windowSummary: SUMMARY, matches: text === 'build' ? ['H1', 'L1'] : text ? [] : [] }; };

function setup({ config = { dual: { focused: 0.8 } }, storage = null, agents = AGENTS, flow = () => FLOW } = {}) {
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); filters.className = 'filters'; const main = doc.createElement('main'); doc.body.append(filters, main);
  const asked = [];
  const api = async (path) => { asked.push(path);
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return flow(path); if (path.startsWith('/api/flow/agents/')) return FULL; if (path.startsWith('/api/flow/agents')) return agents;
    if (path.startsWith('/api/flow/tasks')) return TASKS; if (path === '/api/flow/usage') return USAGE; throw new Error('no ' + path); };
  const board = { config: () => config, tickets: () => [{ status: 'inbox', fields: {} }, { status: 'building', fields: { blocker: { what: 'x' } } }],
    cols: [['inbox', 'Inbox'], ['building', 'Building']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const timers = [];
  const cards = wireCards({ document: doc, root, board, api, storage, now: () => NOW, schedule: (fn, ms) => { timers.push({ fn, ms }); return () => {}; } });
  const card = (id) => [...root.children].find((c) => c.dataset.card === id);
  const body = (id) => [...card(id).children].find((c) => c.className === 'dbody');
  const find = (sel) => body('activity').querySelectorAll(sel);
  return { root, cards, card, body, find, asked, timers, filters, main, done: () => { cards.destroy(); root.remove(); } };
}
const settle = () => new Promise((r) => setTimeout(r, 10));

test('the page becomes two cards, Board then Activity, the split from config.dual, the board parts inside the Board card', async () => {
  const p = setup(); await settle();
  assert.deepEqual([...p.root.children].map((c) => c.dataset.card), ['board', 'activity']);
  assert.equal(p.card('board').style.getPropertyValue('--share'), '0.8');
  assert.equal(p.card('activity').style.getPropertyValue('--share'), '0.2');
  assert.ok(p.body('board').contains(p.filters) && p.body('board').contains(p.main), 'filters and board sit in the Board card');
  p.done();
});

test('the narrow cards show live mini views: board column counts with a blocked mark, activity dots per running agent', async () => {
  const p = setup(); await settle();
  const mini = (id) => [...p.card(id).children].find((c) => c.className === 'dmini');
  assert.match(mini('activity').textContent, /2 running/); assert.match(mini('activity').textContent, /1 blocked/);
  assert.deepEqual(mini('activity').querySelectorAll('.dmdot').map((d) => d.className), ['dmdot m-opus', 'dmdot m-fable']);
  await p.cards.dual.focus('activity'); await settle();
  assert.deepEqual(mini('board').querySelectorAll('.dmrow').map((r) => [r.textContent, r.classList.contains('blocked')]), [['Inbox1', false], ['Building1', true]]);
  assert.ok(p.timers.some((t) => t.ms === 30000), 'narrow card refreshes every 30 s');
  p.done();
});

test('the Activity card holds one options bar, one summary row, the graph, the agents list, done tasks and usage: no second chain or agent section, no help text (owner 12-04)', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  assert.equal(p.find('svg').length, 1);
  assert.equal(p.find('[data-node]').length, FLOW.nodes.length);
  assert.equal(p.find('.fsum').length, 0, 'the old summary points row is merged into the one summary row');
  assert.equal(p.find('.fwin').length, 1);
  assert.match(p.find('.fwin')[0].textContent, /agents running2/);
  assert.equal(p.find('.fhint').length, 0, 'no click help text');
  const heads = p.find('h2').map((h) => h.textContent);
  for (const h of ['Agents', 'Done tasks', 'Usage']) assert.ok(heads.some((x) => x.startsWith(h)), h);
  for (const h of ['Tasks per session', 'Agents /list-agents']) assert.ok(!heads.some((x) => x.startsWith(h)), `no ${h} section`);
  assert.equal(p.find('[data-agent-row]').length > 0, true);
  assert.match(p.find('.fusage')[0].textContent, /not readable on this machine/);
  assert.match(p.find('.fusage')[0].textContent, /max/);
  p.done();
});

test('agents list: Active by default, chips switch to Ended and All with counts', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const rows = () => p.find('[data-agent-row]').map((r) => r.dataset.agentRow);
  const chip = (v) => p.find('[data-agent-chip]').find((c) => c.dataset.agentChip === v);
  assert.deepEqual(rows(), ['L1', 'H1']);
  assert.equal(chip('active').getAttribute('aria-pressed'), 'true'); assert.match(chip('ended').textContent, /Ended1/);
  await chip('ended').click(); assert.deepEqual(rows(), ['H2']);
  await chip('all').click(); assert.deepEqual(rows(), ['L1', 'H1', 'H2']);
  p.done();
});

test('agents list: each row says its machine, Mac or QServer, and machine chips filter the list with counts (owner 12-03)', async () => {
  const MAC = { ...AGENTS[0], id: 'mac-L9', session: 'mac-s9', name: 'mac lead', machine: 'mac', cwd: 'mac/AC_ERP' };
  const p = setup({ agents: [...AGENTS.map((a) => ({ ...a, machine: 'qserver' })), MAC] }); await p.cards.dual.focus('activity'); await settle();
  const rows = () => p.find('[data-agent-row]').map((r) => r.dataset.agentRow);
  const chip = (v) => p.find('[data-agent-machine]').find((c) => c.dataset.agentMachine === v);
  assert.deepEqual(rows(), ['L1', 'H1', 'mac-L9']);
  const tag = (id) => p.find('[data-agent-row]').find((r) => r.dataset.agentRow === id).querySelectorAll('.fmach')[0].textContent;
  assert.equal(tag('mac-L9'), 'Mac'); assert.equal(tag('L1'), 'QServer');
  assert.match(chip('mac').textContent, /Mac1/); assert.match(chip('qserver').textContent, /QServer3/);
  await chip('mac').click(); assert.deepEqual(rows(), ['mac-L9']);
  await chip('qserver').click(); assert.deepEqual(rows(), ['L1', 'H1']);
  await chip('all').click(); assert.deepEqual(rows(), ['L1', 'H1', 'mac-L9']);
  p.done();
});

test('time window: a dropdown from the server list, default 2 h; a change refetches graph, agents and tasks for that window (owner 12-04)', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const sel = p.find('[data-window]')[0];
  assert.deepEqual(sel.querySelectorAll('option').map((o) => o.value), ['5m', '30m', '2h', '48h']);
  assert.equal(sel.value, '2h');
  assert.ok(p.asked.includes('/api/flow/agents?state=all&window=2h') && p.asked.includes('/api/flow/tasks?window=2h'), 'the lists follow the window the graph answered with');
  sel.value = '30m'; await doc.fire(sel, 'change'); await settle();
  assert.ok(p.asked.includes('/api/flow?window=30m') && p.asked.includes('/api/flow/agents?state=all&window=30m') && p.asked.includes('/api/flow/tasks?window=30m'));
  p.done();
});

test('window summary strip: chains started, done, failed, running, models, tasks done, and failures that open the agent', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const strip = p.find('.fwin')[0].textContent;
  for (const s of ['chains started2', 'done1', 'failed1', 'running1', 'agents running2', 'Opus 5.5', 'tasks done4', 'tokens used', 'need you', 'builder', 'API error 529']) assert.ok(strip.includes(s), s);
  const fail = p.find('[data-failure]')[0]; assert.equal(fail.dataset.failure, 'H1');
  await fail.click(); await settle();
  assert.ok(p.asked.includes('/api/flow/agents/H1'));
  p.done();
});

test('the options bar (window, search, past toggle) is the first, sticky row of the Activity card; the graph stage is not resized to the graph', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const act = p.find('.act')[0]; const bar = act.children[0];
  assert.match(bar.className, /\bftoolbar\b/);
  for (const sel of ['[data-window]', '[data-search]', '[data-past-active]']) assert.equal(bar.querySelectorAll(sel).length, 1, sel);
  assert.equal(p.find('.fstage')[0].style.getPropertyValue('--stage-h'), '', 'the stage height comes from the window size (CSS), not from the graph');
  p.done();
});

test('not running now looks inactive: ended nodes and rows are marked ended, and "Show past as active" (off by default) brings back the old look', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const act = p.find('.act')[0]; const toggle = p.find('[data-past-active]')[0];
  assert.equal(toggle.checked, false); assert.ok(!act.classList.contains('pastlive'));
  assert.match(p.find('[data-node]').find((g) => g.dataset.node === 'H2').getAttribute('class'), /\bended\b/);
  await p.find('[data-agent-chip]').find((c) => c.dataset.agentChip === 'all').click();
  assert.match(p.find('[data-agent-row]').find((r) => r.dataset.agentRow === 'H2').className, /\bended\b/);
  assert.doesNotMatch(p.find('[data-agent-row]').find((r) => r.dataset.agentRow === 'L1').className, /\bended\b/);
  toggle.checked = true; await doc.fire(toggle, 'change'); assert.ok(act.classList.contains('pastlive'));
  toggle.checked = false; await doc.fire(toggle, 'change'); assert.ok(!act.classList.contains('pastlive'));
  p.done();
});

test('a window with nothing in it still shows the newest chain, marked as the newest and when it last moved', async () => {
  const quiet = (path) => ({ ...windowed(path), nodes: FLOW.nodes.map((n) => (n.kind === 'lead' || n.kind === 'helper' ? { ...n, newest: true, state: 'ended' } : n)),
    newest: { outside: true, last: NOW - 3 * 3600e3 } });
  const p = setup({ flow: quiet }); await p.cards.dual.focus('activity'); await settle();
  assert.match(p.find('[data-node]').find((g) => g.dataset.node === 'L1').getAttribute('class'), /\bnewest\b/);
  assert.match(p.find('.fwin')[0].textContent, /newest chain3 h ago/);
  p.done();
});

test('graph search: debounced ?q=, matches highlighted and the rest dimmed, n of m, Enter jumps to the next, Esc clears', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const box = p.find('[data-search]')[0];
  box.value = 'bu'; await doc.fire(box, 'input'); box.value = 'build'; await doc.fire(box, 'input');
  await new Promise((r) => setTimeout(r, 350));
  assert.ok(p.asked.includes('/api/flow?window=2h&q=build')); assert.ok(!p.asked.includes('/api/flow?window=2h&q=bu'), 'debounced: one ask for the last text');
  const cls = (id) => p.find('[data-node]').find((g) => g.dataset.node === id).getAttribute('class');
  assert.match(cls('H1'), /\bmatch\b/); assert.match(cls('L1'), /\bmatch\b/); assert.match(cls('H2'), /\bdim\b/);
  const count = () => p.find('.fsearchn')[0].textContent;
  assert.equal(count(), '1 of 2'); assert.match(cls('H1'), /\bfocus\b/);
  await doc.fire(box, 'keydown', { key: 'Enter' }); assert.equal(count(), '2 of 2'); assert.match(cls('L1'), /\bfocus\b/);
  await doc.fire(box, 'keydown', { key: 'Enter' }); assert.equal(count(), '1 of 2');
  await doc.fire(box, 'keydown', { key: 'Escape' }); await settle();
  assert.equal(box.value, ''); assert.equal(count(), '');
  assert.doesNotMatch(cls('H2'), /\bdim\b/);
  p.done();
});

test('done tasks filter by ticket and by model with counts, newest first', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const rows = () => p.find('[data-task-row]').map((r) => r.dataset.taskRow);
  assert.deepEqual(rows(), ['H2', 'H9']);
  const chip = (k, v) => p.find(`[data-task-${k}]`).find((c) => c.dataset[k === 'ticket' ? 'taskTicket' : 'taskModel'] === v);
  await chip('ticket', 'T-0007').click(); assert.deepEqual(rows(), ['H9']);
  await chip('ticket', 'all').click(); await chip('model', 'Sonnet 5.5').click(); assert.deepEqual(rows(), ['H2']);
  assert.match(chip('model', 'Sonnet 5.5').textContent, /1$/);
  p.done();
});

test('a click on an agent row opens the side panel in the Activity card with the full prompt, memory and files; outside click and Esc close it', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const row = p.find('[data-agent-row]').find((r) => r.dataset.agentRow === 'H1');
  await row.click(); await settle();
  const panel = p.card('activity').querySelectorAll('.apanel')[0];
  assert.ok(panel, 'the panel opened inside the Activity card');
  assert.ok(p.asked.includes('/api/flow/agents/H1'));
  assert.equal(panel.querySelectorAll('pre')[0].textContent, FULL.prompt);
  assert.match(panel.textContent, /391 MB/); assert.match(panel.textContent, /whole session/);
  assert.match(panel.textContent, /src\/x\.mjs/); assert.match(panel.textContent, /feature\/t-0042/); assert.match(panel.textContent, /Edit src\/x\.mjs/);
  await doc.fire(doc.body, 'mousedown'); await settle();
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 0, 'outside click closed it');
  await row.click(); await settle(); assert.equal(p.card('activity').querySelectorAll('.apanel').length, 1);
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); await settle();
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 0, 'Esc closed it');
  p.done();
});

test('graph: a click on an agent node focuses it and opens its panel, double click zooms in, right click backs out without the browser menu', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const svg = p.find('svg')[0]; const node = p.find('[data-node]').find((n) => n.dataset.node === 'H1');
  const cam = () => p.find('.fcam')[0].getAttribute('transform');
  await doc.fire(node, 'click'); await new Promise((r) => setTimeout(r, 300));
  assert.match(node.getAttribute('class'), /focus/);
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 1);
  await doc.fire(doc.body, 'mousedown'); await settle();
  const before = cam();
  await doc.fire(node, 'click', { detail: 1 }); await doc.fire(node, 'click', { detail: 2 }); await doc.fire(node, 'dblclick'); await new Promise((r) => setTimeout(r, 300));
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 0, 'a double click zooms and opens no panel');
  assert.notEqual(cam(), before, 'double click zooms in');
  assert.match(p.find('.fcrumbs')[0].textContent, /builder/);
  const menu = await doc.fire(svg, 'contextmenu'); assert.equal(menu.defaultPrevented, true);
  assert.equal(cam(), before, 'right click backs out');
  // owner 12-04 (second word): the wheel inside the graph scrolls the graph (up and down, Shift sideways); outside it the page scrolls; Ctrl/Cmd + wheel or pinch zooms
  const parse = (t) => { const m = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(t); return { x: +m[1], y: +m[2], k: +m[3] }; };
  const plain = await doc.fire(svg, 'wheel', { deltaY: 100, clientX: 10, clientY: 10 }); assert.equal(plain.defaultPrevented, true, 'the graph takes the wheel to scroll itself');
  assert.equal(parse(cam()).k, parse(before).k, 'a plain wheel never zooms'); assert.equal(parse(cam()).y, parse(before).y - 100, 'down scrolls the graph content up'); assert.equal(parse(cam()).x, parse(before).x);
  const sx = parse(cam());
  await doc.fire(svg, 'wheel', { deltaY: 60, shiftKey: true }); assert.equal(parse(cam()).x, sx.x - 60, 'Shift + wheel scrolls sideways'); assert.equal(parse(cam()).y, sx.y);
  await doc.fire(svg, 'wheel', { deltaX: 30, deltaY: 0 }); assert.equal(parse(cam()).x, sx.x - 90, 'a trackpad swipe sideways scrolls sideways');
  const off = await doc.fire(p.find('.fwin')[0], 'wheel', { deltaY: 100 }); assert.equal(off.defaultPrevented, false, 'outside the graph the page scrolls');
  const ctrl = await doc.fire(svg, 'wheel', { deltaY: -100, clientX: 10, clientY: 10, ctrlKey: true }); assert.equal(ctrl.defaultPrevented, true);
  const zoomed = cam(); assert.notEqual(parse(zoomed).k, parse(before).k, 'Ctrl + wheel (and a trackpad pinch, which sends ctrlKey) zooms');
  const meta = await doc.fire(svg, 'wheel', { deltaY: -100, clientX: 10, clientY: 10, metaKey: true }); assert.equal(meta.defaultPrevented, true);
  assert.notEqual(parse(cam()).k, parse(zoomed).k, 'Cmd + wheel zooms');

  p.done();
});

test('the focused card is remembered per viewer', async () => {
  const m = new Map(); const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const p = setup({ storage }); await p.cards.dual.focus('activity'); p.done();
  const q = setup({ storage }); assert.equal(q.cards.dual.focused(), 'activity'); q.done();
});

// Review round: findings fixed test first.
test('review: two quick opens show one agent panel, the later one', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const rows = p.find('[data-agent-row]');
  rows[0].click(); rows[1].click(); await settle(); await settle();
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 1);
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); await settle();
  assert.equal(p.card('activity').querySelectorAll('.apanel').length, 0);
  p.done();
});

test('review: the legend follows the colours the server sends, and the narrow card asks only for running agents', async () => {
  const p = setup(); await settle();
  assert.ok(p.asked.includes('/api/flow/agents?state=active'), 'mini asks for running agents only');
  assert.ok(!p.asked.includes('/api/flow/agents?state=all'), 'nothing heavy while narrow');
  FLOW.legend = [{ colour: 'orange', models: ['sonnet'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }];
  await p.cards.dual.focus('activity'); await settle();
  assert.match(p.find('.flegend')[0].textContent, /^Sonnet.*Opus.*Other models.*Blocked$/);
  delete FLOW.legend; p.done();
});

test('review: the agent chips count every agent on record, not only the rows sent', async () => {
  FLOW.summary.counts = { active: 2, ended: 500, all: 502 };
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const chip = (v) => p.find('[data-agent-chip]').find((c) => c.dataset.agentChip === v);
  assert.match(chip('ended').textContent, /Ended500/); assert.match(chip('all').textContent, /All502/);
  delete FLOW.summary.counts; p.done();
});
