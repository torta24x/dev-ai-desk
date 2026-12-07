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
// Δ 2026-12-06 (T-0099, F7): the Show chips (Active now, All) merged into the one Show select: 'recent' is the old Active now,
// a time window ('2h') the old All in that window
const choose = async (p, v) => { const sel = p.find('[data-window]')[0]; sel.value = v; await doc.fire(sel, 'change'); await settle(); };
const headCount = (p) => p.find('.fagents')[0].querySelectorAll('.fcount')[0].textContent;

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
  assert.equal(p.find('[data-node]').length, FLOW.nodes.length - 1, 'Active now (round 4): the ended helper H2 is hidden by default');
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

// round 4 (owner 12-04): the Active / Ended / All chips became the toolbar's Show section, Active now or All, with counts
test('agents list: Active now by default, the Show chips switch to All, with counts', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  const rows = () => p.find('[data-agent-row]').map((r) => r.dataset.agentRow);
  assert.deepEqual(rows(), ['L1', 'H1']);
  // Δ 2026-12-06 (T-0099, F7): was the Active now chip pressed with "Active now2" and "All3"; now Recent is selected and the
  // Agents head carries the count (2 running, 3 in the window)
  assert.equal(p.find('[data-window]')[0].value, 'recent'); assert.equal(headCount(p), '2');
  await choose(p, '2h'); assert.deepEqual(rows(), ['L1', 'H1', 'H2']); assert.equal(headCount(p), '3');
  await choose(p, 'recent'); assert.deepEqual(rows(), ['L1', 'H1']);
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
  // Δ 2026-12-06 (T-0099, section 12): the chips sit in the bar and count what the view shows: running rows under Recent
  // (QServer 2, was 3 = every row), every row under a time window (QServer 3, the old number, below)
  assert.equal(p.find('.ftoolbar')[0].querySelectorAll('[data-agent-machine]').length, 3, 'the machine chips are in the bar');
  assert.match(chip('mac').textContent, /Mac1/); assert.match(chip('qserver').textContent, /QServer2/);
  await chip('mac').click(); assert.deepEqual(rows(), ['mac-L9']);
  await chip('qserver').click(); assert.deepEqual(rows(), ['L1', 'H1']);
  await chip('all').click(); assert.deepEqual(rows(), ['L1', 'H1', 'mac-L9']);
  await choose(p, '2h'); assert.match(chip('mac').textContent, /Mac1/); assert.match(chip('qserver').textContent, /QServer3/);
  p.done();
});

test('time window: a dropdown from the server list, default 2 h; a change refetches graph, agents and tasks for that window (owner 12-04)', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const sel = p.find('[data-window]')[0];
  // Δ 2026-12-06 (T-0099, F7; not in plan 17b, forced by DDI-T5): Recent is the first option and the default, then the server's
  // list unchanged; the server's default window (2h) is still what the lists ask for below
  assert.deepEqual(sel.querySelectorAll('option').map((o) => o.value), ['recent', '5m', '30m', '2h', '48h']);
  assert.equal(sel.value, 'recent');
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
  for (const sel of ['[data-window]', '[data-search]']) assert.equal(bar.querySelectorAll(sel).length, 1, sel);
  // Δ 2026-12-06 (T-0099, F9): "Show past as active" moved from the bar into the graph's legend panel
  assert.equal(p.find('[data-legend-panel]')[0].querySelectorAll('[data-past-active]').length, 1, '[data-past-active] in the legend panel');
  assert.equal(p.find('.fstage')[0].style.getPropertyValue('--stage-h'), '', 'the stage height comes from the window size (CSS), not from the graph');
  p.done();
});

test('not running now looks inactive: ended nodes and rows are marked ended, and "Show past as active" (off by default) brings back the old look', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  // Δ 2026-12-06 (T-0099, F9 and F7): the toggle is found in the legend panel (opened first); All is now the 2 h window
  await p.find('[data-legend-toggle]')[0].click();
  const act = p.find('.act')[0]; const toggle = p.find('[data-legend-panel]')[0].querySelectorAll('[data-past-active]')[0];
  assert.equal(toggle.checked, false); assert.ok(!act.classList.contains('pastlive'));
  await choose(p, '2h'); // round 4: ended agents show only under All
  assert.match(p.find('[data-node]').find((g) => g.dataset.node === 'H2').getAttribute('class'), /\bended\b/);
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
  await choose(p, '2h'); // round 4: the ended H2 shows only under All; Δ 2026-12-06 (T-0099, F7): All is now the 2 h window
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
  // round 4: a pan now stops 48 px past the graph edge (DDR4-T1), so these steps stay inside that margin
  const plain = await doc.fire(svg, 'wheel', { deltaY: 30, clientX: 10, clientY: 10 }); assert.equal(plain.defaultPrevented, true, 'the graph takes the wheel to scroll itself');
  assert.equal(parse(cam()).k, parse(before).k, 'a plain wheel never zooms'); assert.equal(parse(cam()).y, parse(before).y - 30, 'down scrolls the graph content up'); assert.equal(parse(cam()).x, parse(before).x);
  const sx = parse(cam());
  await doc.fire(svg, 'wheel', { deltaY: 20, shiftKey: true }); assert.equal(parse(cam()).x, sx.x - 20, 'Shift + wheel scrolls sideways'); assert.equal(parse(cam()).y, sx.y);
  await doc.fire(svg, 'wheel', { deltaX: 10, deltaY: 0 }); assert.equal(parse(cam()).x, sx.x - 30, 'a trackpad swipe sideways scrolls sideways');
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
  // Δ 2026-12-06 (T-0099, owner: legend "in the graph area, not outside of it"): same text, inside the stage, not the bar
  assert.ok(p.find('.flegend')[0].closest('.fstage'), 'the legend sits in the graph stage'); assert.equal(p.find('.ftoolbar')[0].querySelectorAll('.flegend').length, 0);
  delete FLOW.legend; p.done();
});

test('review: the agent chips count every agent on record, not only the rows sent', async () => {
  FLOW.summary.counts = { active: 2, ended: 500, all: 502 };
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  // Δ 2026-12-06 (T-0099, F7): the Show chips went; the same counts (2 running, 502 on record) are on the Agents head
  assert.equal(headCount(p), '2');
  await choose(p, '2h'); assert.equal(headCount(p), '502');
  delete FLOW.summary.counts; p.done();
});

// ---- Dev Desk round 4 (owner 2026-12-04): "So the scroll is becoming infinite ... the timer has been shifted to left ... all the tabs
// can be in one row ... let's make it section wise ... The default should be the recent, the active ones ... the rest should not be shown" ----
const camOf = (p) => { const m = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(p.find('.fcam')[0].getAttribute('transform')); return { x: +m[1], y: +m[2], k: +m[3] }; };

test('DDR4-T1 the wheel in the graph stops at the graph edge: 40 notches down or up never scroll it into endless empty space', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const svg = p.find('svg')[0]; // fake stage: 1000 x 600; the test graph is far shorter than that
  for (let i = 0; i < 40; i++) await doc.fire(svg, 'wheel', { deltaY: 400 });
  assert.ok(camOf(p).y > -600, `40 notches down left the graph at y ${camOf(p).y}`);
  for (let i = 0; i < 80; i++) await doc.fire(svg, 'wheel', { deltaY: -400 });
  assert.ok(camOf(p).y < 600, `80 notches up left the graph at y ${camOf(p).y}`);
  for (let i = 0; i < 40; i++) await doc.fire(svg, 'wheel', { deltaY: 400, shiftKey: true });
  assert.ok(camOf(p).x > -1000, `sideways too: x ${camOf(p).x}`);
  p.done();
});

test('DDR4-T2 the update clock sits in the last section at the right end of the first toolbar line; the window is in the first, Show', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const line = p.find('.ftline')[0]; assert.ok(line, 'the toolbar has lines');
  const last = line.children[line.children.length - 1];
  assert.equal(last.dataset.section, 'time');
  // Δ 2026-12-06 (T-0099, owner: the window "to the left side next to the show and find"): the time section keeps the clock
  // only; the window select moved to the first section, Show
  assert.equal(last.querySelectorAll('[data-window]').length, 0); assert.equal(last.querySelectorAll('.fupd').length, 1);
  assert.equal(line.children[0].dataset.section, 'show'); assert.equal(line.children[0].querySelectorAll('[data-window]').length, 1);
  p.done();
});

test('DDR4-T3 one options bar holds every tab, filter, the timer, the summary and the legend, each in a labelled section; no loose rows under it', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const act = p.find('.act')[0]; const bar = act.children[0];
  assert.match(bar.className, /\bftoolbar\b/);
  // Δ 2026-12-06 (T-0099, sections 13, 14, F7, F9): [data-show] went (one select), the machine chips joined the bar, the legend
  // and "Show past as active" moved into the graph stage's legend panel
  for (const sel of ['[data-window]', '[data-agent-machine]', '[data-search]', '.fwin', '.fcrumbs', '.fupd']) assert.ok(bar.querySelectorAll(sel).length >= 1, sel);
  const legendPanel = p.find('.fstage')[0].querySelectorAll('[data-legend-panel]')[0]; assert.ok(legendPanel, 'legend panel in the stage');
  for (const sel of ['.flegend', '[data-past-active]']) { assert.equal(bar.querySelectorAll(sel).length, 0, `${sel} not in the bar`); assert.equal(legendPanel.querySelectorAll(sel).length, 1, `${sel} in the legend panel`); }
  assert.equal(p.find('[data-show]').length, 0, 'no [data-show] anywhere');
  const secs = bar.querySelectorAll('.ftsec'); assert.ok(secs.length >= 4);
  for (const s of secs) assert.ok(s.querySelectorAll('.ftlabel')[0]?.textContent.trim(), `section ${s.dataset.section} has a label`);
  assert.deepEqual([...act.children].slice(1).map((c) => c.className.split(' ')[0]), ['err', 'fstage', 'fgrid2', 'fpanel']);
  p.done();
});

test('DDR4-T4 default view is Active now: only running agents in the graph and the list; Show all brings Active then Done sections', async () => {
  const p = setup({ flow: windowed }); await p.cards.dual.focus('activity'); await settle();
  const nodes = () => p.find('[data-node]').map((g) => g.dataset.node);
  const sections = () => p.find('[data-agent-section]').map((s) => s.dataset.agentSection);
  const rows = () => p.find('[data-agent-row]').map((r) => r.dataset.agentRow);
  // Δ 2026-12-06 (T-0099, F7): Active now is Recent in the Show select; Show all is the 2 h window
  const sel = () => p.find('[data-window]')[0];
  assert.equal(sel().value, 'recent');
  assert.ok(!nodes().includes('H2'), 'the ended helper is hidden'); assert.ok(nodes().includes('L1') && nodes().includes('H1'));
  assert.deepEqual(sections(), ['active']); assert.deepEqual(rows(), ['L1', 'H1']);
  await choose(p, '2h');
  assert.equal(sel().value, '2h');
  assert.ok(nodes().includes('H2'));
  assert.deepEqual(sections(), ['active', 'done']); assert.deepEqual(rows(), ['L1', 'H1', 'H2']);
  const done = p.find('[data-agent-section]').find((s) => s.dataset.agentSection === 'done');
  assert.deepEqual(done.querySelectorAll('[data-agent-row]').map((r) => r.dataset.agentRow), ['H2']);
  p.done();
});

// T-0043 BU-T10 (through the page wiring): the need you counter's rows name the board's tickets and open the ticket panel
test('BU-T10 need you row opens the ticket panel through wireCards (board.openTicket, board.allTickets)', async () => {
  const flow = () => ({ ...FLOW, summary: { ...FLOW.summary, needYou: 1, ids: { active: ['L1', 'H1'], blocked: ['H1'], models: {}, chains: ['ask:T-0042'], needYou: ['T-0042'] } } });
  const root = doc.createElement('div'); doc.body.append(root); const opened = [];
  const api = async (path) => (path === '/api/flow' || path.startsWith('/api/flow?') ? flow() : path.startsWith('/api/flow/agents') ? AGENTS : path.startsWith('/api/flow/tasks') ? TASKS : path === '/api/flow/usage' ? USAGE : null);
  const board = { config: () => ({}), tickets: () => [], allTickets: () => [{ key: 'T-0042', name: 'Flow', status: 'waiting_owner', fields: {} }], cols: [], viewer: () => 'owner', busy: () => false,
    parts: [], render: () => {}, openTicket: (key) => opened.push(key) };
  const cards = wireCards({ document: doc, root, board, api, now: () => NOW, schedule: () => () => {} });
  await cards.dual.focus('activity'); await settle();
  const need = root.querySelectorAll('[data-counter]').find((b) => b.dataset.counter === 'needYou');
  await doc.fire(need, 'click'); await settle();
  const row = root.querySelectorAll('[data-counted-ticket]')[0];
  assert.match(row.textContent, /T-0042.*Flow.*waiting on you/, 'the name comes from every ticket the board holds');
  await doc.fire(row, 'click'); assert.deepEqual(opened, ['T-0042']);
  cards.destroy(); root.remove();
});
