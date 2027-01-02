// The Activity card: the live Flow view of agents on this machine, from GET /api/flow/* every 30 s while it is
// the focused card. Graph (flow.js), summary points, agents list (Active, Ended, All), done tasks (by ticket and by
// model), CLI-style panels (tasks per session, agents, usage) and a side panel per agent. All text goes in as textContent.
import * as F from './flow.js';
import { miniActivity, drawMiniActivity } from './dual.js';
import * as X from './flowexport.js';
import * as CF from './chainflow.js'; // Δ 2026-12-12 (T-0119): four-model legend
import { legendItems } from './flowshapes.js'; // Δ 2026-12-13 (T-0121): step shapes key

const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
// Delta 2026-12-25 (T-0256): a guest's answers leave out the machine, the folder, the files and the sums; the page then says nothing of them. An owner's page stays as it was.
const guestHere = (browser) => browser.DeskBoard?.card?.isGuest?.() === true;
const CLICK_MS = 240; // a second click within this is a double click: zoom, not a panel

// Δ 2026-12-14 (T-0065): owner "keep the active task chain on top and dont shuffel untill reload, other wise it wiuld become jittery".
// A chain = an ask node and the nodes up to the next ask. Rules: (1) no nodes: unchanged; (2) kept = ids of `order` still present, in
// that sequence; (3) no order or none kept: running chains first, then the rest, each in server order; (4) else kept, then new ones.
export function keepChainOrder(graph, order) {
  const nodes = graph.nodes ?? [];
  if (!nodes.length) return { graph, order, memory: order };
  const runs = []; const byId = new Map();
  for (const n of nodes) {
    if (n.kind === 'ask' || !runs.length) { const r = { id: n.kind === 'ask' ? n.id : `lone:${n.id}`, nodes: [], running: false }; runs.push(r); byId.set(r.id, r); }
    const r = runs[runs.length - 1]; r.nodes.push(n);
    if ((n.kind === 'lead' || n.kind === 'helper') && n.state === 'active') r.running = true;
  }
  const kept = (order ?? []).filter((id) => byId.has(id));
  let ids, memory;
  if (!order || !kept.length) { ids = [...runs.filter((r) => r.running), ...runs.filter((r) => !r.running)].map((r) => r.id); memory = ids; }
  else { const have = new Set(kept); const fresh = runs.filter((r) => !have.has(r.id)).map((r) => r.id); ids = [...kept, ...fresh]; memory = [...order, ...fresh]; }
  // Δ 2026-12-15 (T-0065 rework r1): `order` is what shows; `memory` also keeps ids of chains out of view, so a returning chain takes its old slot
  return { graph: { ...graph, nodes: ids.flatMap((id) => byId.get(id).nodes) }, order: ids, memory };
}

export function createActivity({ document: doc, api, openPanel, openTicket = () => {}, tickets = () => [], isFocused = () => true, now = () => Date.now(), schedule = every, refreshMs = 30000, overlay = globalThis.DeskOverlay, debounceMs = 250, browser = globalThis,
  // Delta 2026-12-29 (T-0328): the page clock (clock.js). land(draw, round): the clock says when the numbers go on the screen; beatAt(), roundAt():
  // the time and the round of what the page shows; flight(): gives a slow read up; why(words): why a read failed. Without a clock all is as before.
  land = (draw) => draw(), beatAt = null, roundAt = () => null, flight = () => (p) => p, why = () => {}, later = (f, ms) => setTimeout(f, ms), waitMs = 500,
  // Delta 2026-12-29 (T-0326): the address of the tab (public/address.js, nav.for('activity')); null before it lands and in unit tests.
  address = null }) {
  const h = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    const { className, text, data, attrs, on, ...rest } = props;
    if (className) n.className = className;
    if (text != null) n.textContent = String(text);
    for (const [k, v] of Object.entries(data ?? {})) n.dataset[k] = String(v);
    for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, String(v));
    for (const [k, fn] of Object.entries(on ?? {})) n.addEventListener(k, fn);
    Object.assign(n, rest);
    for (const k of kids) if (k != null && k !== '') n.append(k);
    return n;
  };
  const badge = (model, colour) => h('span', { className: `mbadge ${F.colourClass(colour)}`, text: F.modelLabel(model) });
  const dot = (colour, extra = '') => h('span', { className: `mdot ${F.colourClass(colour)} ${extra}`.trim(), attrs: { 'aria-hidden': 'true' } });

  let repoOrder = null; // Delta 2027-01-02 (T-0447): the repos of the grid keep their places, as the chains do
  let chainOrder = null; // per card, never stored: a new card (reload) orders again
  const S = { flow: { nodes: [], edges: [], summary: {} }, agents: [], tasks: [], usage: null, at: null, error: '', round: null, listKey: null, beat: null,
    window: null, repo: null, pick: null, q: '', matchQ: '', matchIdx: 0, show: 'active', agentMachine: null, taskTicket: null, taskModel: null, focus: null, crumbs: [], view: null, touched: false, layout: null, panel: null,
    chain: null, chainIds: null, chainLabel: '', gridView: null }; // T-0447: the one chain that is open, its word in the crumbs, where the grid stood

  // ---- the card's parts, built once and refilled on each update ----
  const upd = h('span', { className: 'fupd' });
  const figure = h('span', { className: 'figure', data: { figure: '' } }); // Δ 2026-12-22 (T-0214): the server's figure, the same words as on the Board
  const crumbs = h('nav', { className: 'fcrumbs', attrs: { 'aria-label': 'Where you are in the graph' } });
  const legend = h('div', { className: 'flegend', attrs: { 'aria-label': 'Model colours' } });
  // Δ 2026-12-13 (T-0121): the step shapes key, filled once from the catalog (it is static)
  // Δ 2026-12-13 (T-0121 rework M1): a closed details, so the key adds no height to the toolbar
  const shapekey = h('details', { className: 'fshapekey', attrs: { 'aria-label': 'Step shapes', title: 'Step shapes' } }, h('summary', { text: 'Shapes' }), ...legendItems().map((it) => {
    const icon = h('span', { className: 'fshapeicon', attrs: { 'aria-hidden': 'true' }, data: { kind: it.kind } });
    icon.style.setProperty('--shape', `path("${it.d}")`);
    return h('span', {}, icon, it.label);
  }));
  // Δ 2026-12-29 (T-0389): the names key, closed, after Shapes: one span for each letter, from the one table of chainflow.js
  const namekey = h('details', { className: 'fshapekey fnamekey', attrs: { 'aria-label': 'Agent names', title: 'Agent names' } }, h('summary', { text: 'Names' }),
    ...CF.AGENT_LETTERS.map((it) => h('span', {}, h('b', { text: it.letter }), ` ${it.word} agent${it.letter === 'T' ? ', writer or runner' : ''}`)));
  namekey.addEventListener('toggle', () => { if (namekey.open) overlay?.open(namekey, { close: () => { namekey.open = false; } }); else overlay?.forget(namekey); });
  // Δ 2026-12-13 (T-0121 rework r2): the open key is an overlay like every other: Esc and a mousedown outside close it
  shapekey.addEventListener('toggle', () => { if (shapekey.open) overlay?.open(shapekey, { close: () => { shapekey.open = false; } }); else overlay?.forget(shapekey); });
  // Δ 2026-12-13 (T-0122): the colour key folds to four items; More opens all of it as an overlay (Esc and an outside mousedown close it)
  const legendMore = h('button', { className: 'fkeymore', text: 'More', data: { legendMore: '' }, attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': 'Show the whole colour key' } });
  const closeLegend = () => { legend.classList.remove('open'); legendMore.setAttribute('aria-expanded', 'false'); legendMore.textContent = 'More'; overlay?.forget(legend); };
  legendMore.addEventListener('click', () => {
    if (legend.classList.contains('open')) { closeLegend(); return; }
    legend.classList.add('open'); legendMore.setAttribute('aria-expanded', 'true'); legendMore.textContent = 'Less';
    overlay?.open(legend, { close: closeLegend });
  });
  // The legend says what the server's colour map says (config.flow.colours); blue is every other model.
  // Δ 2026-12-07 (T-0043, owner: "When I am clicking on a legend ... it should only show those legend options"): the model and
  // Blocked entries are buttons that pick what the graph and the agents list show; a second click clears, another switches.
  // The count rides in data-count and aria-label (drawn by CSS), so each entry's text stays its bare label. The drawing keys
  // (Pending step to Wrong model for flow) are spans and pick nothing. Δ 2026-12-16 (T-0043 on r14): the entries fill r14's
  // Colours key (four models, More fold); the More button carries the pick in data-legend-picked, as the old Legend button did.
  const KEY_MARK = { pending: 'mdot stagekey pend', skipped: 'mdot stagekey skip', rework: 'edgekey rework', clear: 'edgekey clear', done: 'mdot stagekey done', mismatch: 'mdot miskey' };
  const mark = (cls) => h('span', { className: cls, attrs: { 'aria-hidden': 'true' } });
  const isPicked = (e) => S.pick?.kind === e.kind && S.pick.value === e.value;
  const pickEntry = (e) => h('button', { className: 'lentry' + (isPicked(e) ? ' on' : ''), attrs: { type: 'button', 'aria-pressed': String(isPicked(e)), 'aria-label': `${e.label}, ${e.count} agents` },
    data: { legend: `${e.kind}:${e.value}`, count: e.count }, on: { click: () => pickLegend(e) } }, e.kind === 'model' ? dot(e.colour) : mark('mdot blockedkey'), e.label);
  const drawLegend = () => {
    legend.replaceChildren(...F.legendEntries(S.flow).map((e) => (e.kind === 'key' ? h('span', {}, mark(KEY_MARK[e.value]), e.label) : pickEntry(e))));
    if (S.pick) legendMore.dataset.legendPicked = `${S.pick.kind}:${S.pick.value}`; else delete legendMore.dataset.legendPicked;
  };
  function pickLegend(e) {
    S.pick = isPicked(e) ? null : { kind: e.kind, value: e.value, label: e.label };
    redraw(); dropHiddenZoom(); drawLegend(); drawAgents();
  }
  // what the repo and legend picks keep, as narrowGraph's pick; the agents list goes through the same rule as the graph
  const narrowArgs = () => ({ ...(S.repo != null ? { repo: S.repo } : {}), ...(S.pick ? { [S.pick.kind]: S.pick.value } : {}) });
  const narrowed = () => S.repo != null || S.pick != null;
  const narrowAgents = (list) => {
    if (!narrowed()) return list;
    const keep = new Set(F.narrowGraph({ nodes: list.map((a) => ({ ...a, agentId: a.id })), edges: [] }, narrowArgs()).nodes.map((n) => n.id));
    return list.filter((a) => keep.has(a.id));
  };
  const svg = doc.createElementNS(F.SVG, 'svg'); svg.setAttribute('class', 'fgraph'); svg.setAttribute('role', 'group'); svg.setAttribute('tabindex', '0');
  const zoomBy = (f) => { if (inGrid()) return; const r = size(); setView(F.zoomAt(view(), f, r.w / 2, r.h / 2)); };
  const zoom = h('div', { className: 'fzoom' },
    h('button', { className: 'zbtn', attrs: { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in' }, on: { click: () => zoomBy(1.25) } }, h('span', { className: 'iplus', attrs: { 'aria-hidden': 'true' } })),
    h('button', { className: 'zbtn', attrs: { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out' }, on: { click: () => zoomBy(0.8) } }, h('span', { className: 'iminus', attrs: { 'aria-hidden': 'true' } })),
    h('button', { className: 'zbtn zfit', text: 'Fit', attrs: { type: 'button', 'aria-label': 'Fit the whole graph' }, on: { click: () => { S.crumbs = []; S.touched = false; fit(); drawCrumbs(); } } }));
  const empty = h('div', { className: 'fempty', text: 'No agent ran in the last hour.', attrs: { id: 'fempty-why' } }); empty.hidden = true;
  // Export image (T-0040): the whole graph as a PNG, bottom left of the stage; it sits above .fempty (flow.css)
  const exportBtn = h('button', { className: 'fexpbtn', text: 'Export image', attrs: { type: 'button' }, on: { click: () => exportImage() } });
  const stage = h('div', { className: 'fstage g-page' }, svg, zoom, exportBtn, empty);

  const machineChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Agents on which machine' } });
  const repoChipsEl = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Agents of which repo' } });
  const agentRows = h('div', { className: 'frows' });
  const agentCount = h('span', { className: 'fcount' });
  const agentsBox = h('section', { className: 'fpanel fagents' },
    h('div', { className: 'fphead' }, h('h2', {}, 'Agents ', agentCount), machineChips),
    h('div', { className: 'frow fhdr', attrs: { 'aria-hidden': 'true' } }, h('span'), h('span', { text: 'Agent and what it is doing' }), h('span', { text: 'Model' }), h('span', { text: 'State' }), h('span', { text: 'Memory' })),
    agentRows);
  const ticketChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Done tasks by ticket' } });
  const modelChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Done tasks by model' } });
  const taskRows = h('div', { className: 'frows' });
  const taskCount = h('span', { className: 'fcount' });
  const tasksBox = h('section', { className: 'fpanel ftasks' },
    h('div', { className: 'fphead' }, h('h2', {}, 'Done tasks ', taskCount)),
    h('div', { className: 'ffilter', data: { filterGroup: 'ticket' }, attrs: { title: 'Ticket: only the done tasks of one ticket', 'aria-label': 'Ticket: only the done tasks of one ticket' } }, h('span', { className: 'flabel', text: 'Ticket' }), ticketChips),
    h('div', { className: 'ffilter', data: { filterGroup: 'model' }, attrs: { title: 'Model: only the done tasks of one model', 'aria-label': 'Model: only the done tasks of one model' } }, h('span', { className: 'flabel', text: 'Model' }), modelChips),
    h('div', { className: 'frow fhdr', attrs: { 'aria-hidden': 'true' } }, h('span'), h('span', { text: 'Task and result' }), h('span', { text: 'Model' }), h('span', { text: 'Finished' }), h('span', { text: 'Took' })),
    taskRows);
  const usageBody = h('div', { className: 'fcli fusage' });
  // owner 12-04: chains and agents once each (graph, summary row, agents list); the per-session and /list-agents panels went
  const cli = h('section', { className: 'fpanel' }, h('h2', {}, 'Usage ', h('code', { text: '/usage' })), usageBody);
  const err = h('div', { className: 'err', attrs: { role: 'status' } });
  // the export's own line: refresh() never writes it; each accepted tap empties it first
  const expMsg = h('div', { className: 'fexpmsg', attrs: { id: 'fexp-status', role: 'status' } });
  // ---- time window, window summary and graph search (owner 12-04) ----
  // The window list comes from the server (/api/flow windows); a native select closes on Esc and outside click.
  const windowSel = h('select', { className: 'fwinsel', attrs: { 'aria-label': 'Time window' }, data: { window: '' }, on: { change: () => { S.window = windowSel.value; refresh(); } } });
  const searchN = h('span', { className: 'fsearchn', attrs: { 'aria-live': 'polite' } });
  let typing = null;
  const searchBox = h('input', { className: 'fsearch', attrs: { type: 'search', placeholder: 'Search', 'aria-label': 'Search the graph: name, task, ask, branch, ticket, model, machine' }, data: { search: '' },
    on: { input: () => { clearTimeout(typing); typing = setTimeout(() => { S.q = searchBox.value.trim(); refresh(); }, debounceMs); },
      keydown: (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault?.(); stepMatch(1); }
        else if (ev.key === 'Escape') { ev.stopPropagation?.(); clearTimeout(typing); searchBox.value = ''; if (S.q) { S.q = ''; refresh(); } }
      } } });
  searchBox.value = '';
  // "Show past as active" (owner 12-04): off, anything not running now is grey; on, the old colours come back
  const pastToggle = h('input', { attrs: { type: 'checkbox' }, data: { pastActive: '' }, on: { change: () => rootEl.classList.toggle('pastlive', Boolean(pastToggle.checked)) } });
  pastToggle.checked = false;
  // "Active now" or "All" (owner 12-04: the default is the running agents; the rest shows only when asked)
  const showChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Which agents to show' } });
  // Δ 2026-12-04 (Dev Desk round 4): one options bar, sticky, in labelled sections. Line 1: Show, Find, Colours, then the
  // Window section (time window and update clock) pushed to the right end; round 3 (d57a3b0) moved the summary out of the
  // first row, which left the window picker as the first item of a space-between row, on the left. Line 2: Repo.
  const sec = (key, label, ...kids) => h('div', { className: `ftsec fts-${key}`, data: { section: key } }, h('span', { className: 'ftlabel', text: label }), ...kids);
  // T-0043 (Q2, no help sentences): each filter group says what it filters in its title and aria-label only, never as page text
  const asGroup = (el, key, hint) => { el.dataset.filterGroup = key; el.setAttribute('title', hint); el.setAttribute('aria-label', hint); return el; };
  const repoSec = asGroup(sec('repo', 'Repo', repoChipsEl), 'repo', 'Repo: only the chains, agents and done tasks of one repo');
  // Δ 2026-12-16 (T-0043 on r14): r14's one-line bar (T-0122) stays; T-0043 adds the hints, the Repo group and the counters on line 2
  const toolbar = h('div', { className: 'ftoolbar', attrs: { id: 'factbar' }, data: { optionsBar: '' } }, figure,
    h('div', { className: 'ftline' },
      asGroup(sec('show', 'Show', showChips, h('label', { className: 'fpast' }, pastToggle, h('span', { text: 'Show past as active' }))), 'show', 'Show: the agents running now, or every agent in the time window'),
      asGroup(sec('find', 'Find', searchBox, searchN), 'find', 'Find: search the graph by name, task, ask, branch, ticket, model or machine'),
      sec('colours', 'Colours', legend, legendMore, shapekey, namekey),
      sec('graph', 'Graph', crumbs), sec('time', 'Window', windowSel, upd)),
    h('div', { className: 'ftline ftline2' }, repoSec)); // Δ 2026-12-22 (T-0211, owner "remove summary from dev desk activity seciot"): the Summary part is gone
  const rootEl = h('div', { className: 'act g-page' }, toolbar, err, expMsg, stage, h('div', { className: 'fgrid2' }, agentsBox, tasksBox), cli);

  // ---- camera ----
  const size = () => { const r = svg.getBoundingClientRect?.(); return { w: r?.width || 1000, h: r?.height || 460, left: r?.left ?? 0, top: r?.top ?? 0 }; };
  const view = () => S.view ?? { x: 0, y: 0, k: 1 };
  const inGrid = () => Boolean(S.layout?.grid);
  const setView = (v, touched = true) => { if (touched) v = F.clampView(v, S.layout, size());
    if (inGrid()) { v = { x: 0, y: Math.min(0, v.y), k: 1 }; svg.querySelector?.('.gheads')?.setAttribute('transform', `translate(0 ${-v.y})`); } // T-0447: the grid only moves up and down, its heads stay
    S.view = v; if (touched) S.touched = true; F.setCamera(svg, v); const cam = svg.querySelector?.('.fcam'); if (cam) cam.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; };
  const fit = () => {
    if (!S.layout) return;
    setView(inGrid() ? { x: 0, y: 0, k: 1 } : F.fitView(S.layout, size()), false);
  };
  const nodeById = (id) => S.layout?.nodes.find((n) => n.id === id) ?? null;
  function drawCrumbs() {
    const parts = [{ label: 'All chains' }, ...(S.chain ? [{ label: S.chainLabel }] : []), ...S.crumbs].map((c, depth) => ({ label: c.label, depth }));
    crumbs.replaceChildren(...parts.flatMap((p, i) => [
      i ? h('span', { className: 'fsep', attrs: { 'aria-hidden': 'true' } }) : '',
      h('button', { className: 'crumb' + (i === parts.length - 1 ? ' here' : ''), text: p.label, title: p.label, attrs: { type: 'button', 'aria-current': i === parts.length - 1 ? 'location' : null },
        on: { click: () => backTo(p.depth) } })]));
  }
  // Delta 2027-01-02 (T-0447): 0 = the grid, where it was; 1 = the open chain, whole; then the boxes zoomed into, one by one
  function leaveChain() { Object.assign(S, { chain: null, crumbs: [], focus: null, matchIdx: 0, view: S.gridView, touched: Boolean(S.gridView) }); }
  function openChain(id) {
    const r = S.layout.rows.find((x) => x.id === id); if (!r) return;
    const name = r.prompt.ticket ?? r.prompt.title;
    Object.assign(S, { gridView: view(), chain: id, chainLabel: name.length > 24 ? `${name.slice(0, 21)}...` : name, crumbs: [], focus: null, matchIdx: 0, touched: false });
    redraw(); drawCrumbs(); drawSearch();
  }
  function backTo(depth) {
    if (depth === 0) { if (S.chain) { leaveChain(); redraw(); drawCrumbs(); } return; }
    depth -= 1;
    if (depth >= S.crumbs.length) return;
    const back = S.crumbs[depth]; S.crumbs = S.crumbs.slice(0, depth);
    if (depth === 0) { S.touched = false; S.focus = null; fit(); } else setView(back.before);
    redraw(); drawCrumbs();
  }
  function zoomInto(id) {
    const n = nodeById(id); if (!n) return;
    S.crumbs.push({ id, label: n.label ?? id, before: view() });
    S.focus = id; setView(F.focusOn(n, size(), Math.min(F.ZOOM.max, Math.max(1.4, view().k * 1.6))));
    redraw(); drawCrumbs();
  }
  // a pick that hides the chain the view is zoomed into drops that zoom
  function dropHiddenZoom() {
    if (inGrid()) return;
    if (!S.crumbs.some((c) => !nodeById(c.id)) && (!S.focus || nodeById(S.focus))) return;
    S.crumbs = []; S.focus = null; S.touched = false; fit(); redraw(); drawCrumbs();
  }
  function backOut() { if (inGrid()) return; if (S.chain) backTo(S.crumbs.length); else { S.focus = null; S.touched = false; fit(); redraw(); } }

  // T-0043 item 4 (owner: "Even clicking on agents should show the details"): an agent box opens its panel; the next box
  // (end of a chain) opens its ticket's panel, or on a chain with no ticket the panel of the agent that hands off to it
  const isAgentBox = (n) => n?.kind === 'lead' || n?.kind === 'helper';
  const opens = (n) => isAgentBox(n) || n?.kind === 'next';
  function openNode(n) {
    if (isAgentBox(n)) return openAgent(n.agentId ?? n.id);
    if (n.ticket) return openTicket(n.ticket);
    const from = S.flow.edges.filter((e) => e.to === n.id).map((e) => S.flow.nodes.find((x) => x.id === e.from)).find(isAgentBox);
    if (from) openAgent(from.agentId ?? from.id);
  }

  // ---- graph events: click focuses (and opens an agent), double click zooms in, right click backs out, Ctrl/Cmd + wheel or pinch zooms, drag moves ----
  // owner 12-04: "scroll was supposed to scroll the page": a plain wheel is left to the page. A trackpad pinch arrives as a wheel with ctrlKey.
  let clickTimer = null; let drag = null; let dragged = false;
  const nodeOf = (t) => t?.closest?.('[data-node]')?.dataset.node ?? null;
  // Delta 2027-01-02 (T-0447): what a press on the grid means. Four reads, the innermost thing first.
  const gridItem = (t) => {
    const agent = t?.closest?.('[data-agent]'); if (agent) return { el: agent, go: () => openAgent(agent.dataset.agent) };
    const cell = t?.closest?.('[data-cell]'); if (cell) return { el: cell, go: () => openCell(cell.dataset.cell) };
    const more = t?.closest?.('[data-later]'); if (more) return { el: more, go: () => openLater(more.dataset.later) };
    const open = t?.closest?.('[data-open]'); return open ? { el: open, go: () => openChain(open.dataset.open) } : null;
  };
  const openCell = (key) => {
    const c = nodeById(key); if (!c) return undefined;
    return c.agents.length === 1 ? openAgent(c.agents[0].agentId ?? c.agents[0].id) : openCellList(c);
  };
  // the whole row of an item comes into the stage, under the heads
  function reveal(n) {
    const row = S.layout.mode === 'wide' ? S.layout.rows.find((r) => r.id === n.row) : n; const top = S.layout.mode === 'wide' ? 44 : 0;
    const { h: height } = size(); const { y } = view();
    if (row.y + y < top) setView({ x: 0, y: top - row.y, k: 1 }); else if (row.y + row.h + y > height) setView({ x: 0, y: height - F.PAN_MARGIN - row.y - row.h, k: 1 });
  }
  let painting = false; let pressedAt = -Infinity; let opened = false; // opened: the click that opened a chain; the rest of its double click does nothing
  svg.addEventListener('pointerdown', () => { pressedAt = Date.now(); }, true);
  svg.addEventListener('focusin', (ev) => {
    // the keyboard only: a row that moves under a pressed pointer would lose the click
    if (!inGrid() || painting || Date.now() - pressedAt < 600) return;
    const d = gridItem(ev.target)?.el; if (!d) return;
    const n = S.layout.nodes.find((x) => (d.dataset.cell !== undefined ? x.id === d.dataset.cell : d.dataset.later !== undefined ? x.kind === 'later' && x.row === d.dataset.later : d.dataset.open !== undefined ? x.kind === 'prompt' && x.row === d.dataset.open : x.kind === 'lead' && x.agentId === d.dataset.agent));
    if (n) reveal(n);
  });
  svg.addEventListener('click', (ev) => {
    if (dragged) { dragged = false; return; }
    if ((ev.detail ?? 1) <= 1) opened = false; else if (opened) return;
    if (inGrid()) { const it = gridItem(ev.target); if (it && (ev.detail ?? 1) <= 1) { opened = it.el.dataset.open !== undefined; it.go(); } return; }
    const id = nodeOf(ev.target);
    if (!id) { S.focus = null; redraw(); return; }
    S.focus = id; redraw();
    const n = nodeById(id); clearTimeout(clickTimer);
    if ((ev.detail ?? 1) > 1) return; // the second click of a double click zooms; it never opens a panel
    if (!opens(n)) return;
    // Δ 2026-12-06 (T-0105): a click on the PROMPT pill opens the panel at once, at its prompt; elsewhere on the card as before
    if (isAgentBox(n) && ev.target?.closest?.('[data-prompt]')) { openAgent(n.agentId ?? n.id, null, { toPrompt: true }); return; }
    clickTimer = setTimeout(() => openNode(n), CLICK_MS);
  });
  svg.addEventListener('dblclick', (ev) => { clearTimeout(clickTimer); if (inGrid() || opened) { opened = false; return; } const id = nodeOf(ev.target); if (id) zoomInto(id); else zoomBy(1.5); });
  // Δ 2026-12-07 (T-0043 Q4, owner: "right click on the graph area, it should reset every view"): a mouse right click on the
  // empty graph resets every view; on a box it steps back one level. A touch long press also sends contextmenu: it only
  // steps back, it never resets (review rightclick-reset-on-touch-longpress).
  let pointerKind = 'mouse';
  svg.addEventListener('pointerdown', (ev) => { pointerKind = ev.pointerType || 'mouse'; }, true);
  svg.addEventListener('contextmenu', (ev) => { ev.preventDefault(); clearTimeout(clickTimer); if (nodeOf(ev.target) || pointerKind === 'touch') backOut(); else resetAll(); });
  // owner 12-04: the wheel inside the graph scrolls the graph (Shift: sideways); Ctrl/Cmd + wheel and a pinch (ctrlKey) zoom; outside, the page scrolls
  let wheelEnd = null;
  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault(); const r = size();
    if (ev.ctrlKey || ev.metaKey) { if (inGrid()) return; setView(F.zoomAt(view(), ev.deltaY < 0 ? 1.12 : 1 / 1.12, (ev.clientX ?? 0) - r.left, (ev.clientY ?? 0) - r.top)); return; }
    const dx = ev.shiftKey ? (ev.deltaY ?? 0) : (ev.deltaX ?? 0), dy = ev.shiftKey ? 0 : (ev.deltaY ?? 0);
    svg.classList.add('panning'); clearTimeout(wheelEnd); wheelEnd = setTimeout(() => svg.classList.remove('panning'), 160); // no easing lag while scrolling
    const v = view(); setView({ ...v, x: v.x - dx, y: v.y - dy });
  }, { passive: false });
  svg.addEventListener('keydown', (ev) => {
    const it = inGrid() && (ev.key === 'Enter' || ev.key === ' ') ? gridItem(ev.target) : null;
    if (it) { ev.preventDefault?.(); it.go(); if (!inGrid()) svg.focus?.({ preventScroll: true }); return; } // the pressed prompt is gone: the focus stays in the graph
    const id = nodeOf(ev.target);
    if ((ev.key === 'Enter' || ev.key === ' ') && id) { ev.preventDefault?.(); const n = nodeById(id); S.focus = id; redraw(); if (opens(n)) openNode(n); }
    else if (ev.key === '+' || ev.key === '=') zoomBy(1.25); else if (ev.key === '-') zoomBy(0.8); else if (ev.key === 'Backspace') { ev.preventDefault(); backOut(); }
  });
  svg.addEventListener('pointerdown', (ev) => { if (ev.button !== 0 || nodeOf(ev.target)) return; drag = { x: ev.clientX, y: ev.clientY, v: view() }; dragged = false; if (!inGrid()) svg.setPointerCapture?.(ev.pointerId); }); // T-0447: in the grid a capture at once would take the click from the cell
  svg.addEventListener('pointermove', (ev) => {
    if (!drag) return; const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { if (!dragged && inGrid()) svg.setPointerCapture?.(ev.pointerId); dragged = true; svg.classList.add('panning'); setView({ ...drag.v, x: drag.v.x + dx, y: drag.v.y + dy }); }
  });
  const endDrag = () => { drag = null; svg.classList.remove('panning'); };
  svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);

  const matches = () => (S.q && S.flow.matches ? S.flow.matches : null);
  // T-0447: in the grid a place is a lit cell or prompt, not each agent in it
  // in one open chain: the matches that are a box of it, also one in a folded run
  const found = () => (matches() && inGrid() ? S.layout.places : S.chainIds ? matches()?.filter((id) => S.chainIds.has(id)) ?? null : matches());
  function stepMatch(by) {
    const m = found(); if (!m?.length) return;
    S.matchIdx = (S.matchIdx + by + m.length) % m.length; S.focus = m[S.matchIdx];
    const n = nodeById(S.focus); if (n && inGrid()) reveal(n); else if (n) setView(F.focusOn(n, size(), Math.max(1, view().k)));
    redraw(); drawSearch();
  }
  function drawSearch() {
    const m = found();
    searchN.textContent = !m ? '' : m.length ? `${S.matchIdx + 1} of ${m.length}` : 'No match';
  }
  function drawWindow() {
    const ws = S.flow.windows ?? [];
    windowSel.replaceChildren(...ws.map((w) => h('option', { value: w.key, text: w.label })));
    windowSel.value = S.window ?? S.flow.window ?? '';
  }

  // ---- drawing ----
  // the boxes of one chain (its ask to the next ask) and the lines between them; every other key of the answer rides along. null = not in view
  function chainGraph(g, id) {
    const from = g.nodes.findIndex((n) => n.id === id || `lone:${n.id}` === id); if (from < 0) return null;
    const next = g.nodes.findIndex((n, i) => i > from && n.kind === 'ask'); const nodes = g.nodes.slice(from, next < 0 ? undefined : next); const ids = new Set(nodes.map((n) => n.id));
    return { ...g, nodes, edges: g.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
  }
  function redraw() {
    const kept = keepChainOrder(S.flow, chainOrder); chainOrder = kept.memory;
    // T-0043: repo and legend picks. T-0447: a chain that keeps a box keeps its ask, for the grid and for the one open chain
    const g = F.putAsksBack(kept.graph, F.narrowGraph(S.show === 'active' ? F.activeOnly(kept.graph) : kept.graph, narrowArgs()), S.flow);
    // Delta 2027-01-02 (T-0447): All chains is a grid; one chain is today's graph of that chain only
    const sub = S.chain ? chainGraph(g, S.chain) : null; const lost = S.chain && !sub; if (lost) leaveChain();
    const lit = matches(); S.chainIds = sub ? new Set(sub.nodes.map((n) => n.id)) : null;
    if (sub) S.layout = F.layoutFlow(sub);
    else {
      const laterCounts = S.flow.later?.counts ?? null; const r = F.chainRows(g, S.flow.detail ?? {}, { repoOrder, later: laterCounts }); repoOrder = r.repoOrder; S.layout = F.layoutGrid(r, { w: size().w, matches: lit && new Set(lit), bump: parseFloat(browser.getComputedStyle?.(rootEl)?.getPropertyValue?.('--fs-bump')) || 0 });
    }
    const m = found(); if (m && S.matchIdx >= m.length) S.matchIdx = 0;
    if (sub ? lit && S.focus && !S.chainIds.has(S.focus) : !S.layout.nodes.some((n) => n.id === S.focus)) S.focus = (sub ? m : S.layout.places)[S.matchIdx] ?? null;
    stage.classList.toggle('as-grid', !sub); // not the word grid: board.css gives that class two columns
    const held = doc.activeElement; const inside = held && held !== svg && svg.contains(held);
    painting = true; try { F.drawFlow(svg, S.layout, { document: doc, focus: S.focus, matches: lit ? new Set(lit) : null });
      if (inside && !svg.contains(doc.activeElement)) svg.focus({ preventScroll: true }); } finally { painting = false; } // the focused item is gone: the focus stays in the graph
    empty.hidden = S.layout.nodes.length > 0;
    empty.textContent = S.show === 'active' ? 'No agent is running now.' : 'No agent ran in this window.';
    exportBtn.disabled = !S.layout.nodes.length;
    exportBtn.title = exportBtn.disabled ? 'Nothing to export: the graph has no boxes' : 'Save the whole graph as a PNG image';
    if (exportBtn.disabled) exportBtn.setAttribute('aria-describedby', 'fempty-why'); else exportBtn.removeAttribute('aria-describedby');
    if (!S.touched) fit(); else setView(view());
    drawSearch();
    if (lost) drawCrumbs();
  }
  const chip = (label, count, on, dataKey, value, click, colour = null) => h('button', { className: 'chip' + (on ? ' on' : ''), attrs: { type: 'button', 'aria-pressed': String(on) },
    data: { [dataKey]: value }, on: { click } }, colour ? dot(colour) : '', h('span', { text: label }), h('span', { className: 'n', text: String(count) }));
  function drawAgents() {
    const total = S.flow.summary?.counts; // every agent on record; the list itself is the newest few hundred
    const label = { active: 'Active now', all: 'All' };
    showChips.replaceChildren(...F.agentChips(S.agents).filter((c) => label[c.value]).map((c) => chip(label[c.value], total?.[c.value] ?? c.count, S.show === c.value, 'show', c.value, () => { S.show = c.value; redraw(); drawAgents(); })));
    // T-0043: under a repo or legend pick each machine chip counts what the list can show; a machine with none left keeps its chip at 0
    const pool = narrowAgents(S.agents); const base = F.machineChips(S.agents, S.flow?.machines); const inPool = F.machineChips(pool, S.flow?.machines); // Δ 2026-12-19 (T-0143): last seen
    const mchips = narrowed() ? base.map((c) => ({ ...c, count: inPool.find((x) => x.value === c.value)?.count ?? 0 })) : base;
    machineChips.replaceChildren(...(base.length > 2 ? mchips.map((c) => chip(c.label, c.count, S.agentMachine === c.value, 'agentMachine', c.value ?? 'all', () => { S.agentMachine = c.value; drawAgents(); })) : []));
    const list = F.filterAgents(pool, S.show === 'active' ? 'active' : 'all', S.agentMachine).slice(0, 300);
    agentCount.textContent = String(list.length);
    // sections by state (owner 12-04): Active first, then Done; Done only under "All"
    const groups = [['active', 'Active', list.filter((a) => a.state === 'active')], ['done', 'Done', list.filter((a) => a.state !== 'active')]].filter(([, , rows]) => rows.length);
    const row = (a) => h('button', { className: 'frow' + (a.state === 'active' ? '' : ' ended') + (a.blocked ? ' blocked' : ''), attrs: { type: 'button', title: a.description ?? a.name ?? '' }, data: { agentRow: a.id },
      on: { click: () => openAgent(a.id) } },
      dot(a.colour, a.state === 'active' ? 'live' : ''),
      h('span', { className: 'fname' }, h('b', { text: a.who?.row ?? a.name ?? a.id }, a.machine === undefined && guestHere(browser) ? '' : h('span', { className: 'fmach' + (F.isHere(a.machine) ? '' : ' other'), text: F.machineLabel(a.machine) })), h('span', { className: 'fsub', text: a.blocked ? `Blocked: ${a.blocked}` : a.doing || (a.ticket ? a.ticket : '') })),
      badge(a.model, a.colour),
      h('span', { className: 'fstate' + (a.blocked ? ' warn' : ''), text: a.blocked ? 'Blocked' : a.state === 'active' ? 'Active' : 'Ended' }),
      h('span', { className: 'fmono', text: a.kind === 'helper' ? 'in session' : F.fmtMem(a.memKb) }));
    agentRows.replaceChildren(...(groups.length ? groups.map(([key, title, rows]) => h('div', { className: 'fsecrows', data: { agentSection: key } },
      h('div', { className: 'fsechead', text: `${title} ${rows.length}` }), ...rows.map(row)))
      : [h('div', { className: 'fnone', text: S.show === 'active' ? 'No agent is running now.' : 'No agents here.' })]));
  }
  // T-0043 item 1 (owner: "I am not able to see other repos"): one Repo filter for the whole card. A pick narrows the graph
  // here and asks the server for that repo's agents and done tasks (filtered before its row caps); the done-task filters go
  // back to All, another repo has other tickets.
  const repoKey = (v) => (v == null ? 'all' : v === '' ? 'none' : v);
  function drawRepos() {
    const chips = F.repoChips(S.flow.repos ?? [], S.repo, S.flow.summary?.counts?.all ?? 0);
    repoChipsEl.replaceChildren(...chips.map((c) => chip(c.label, c.count, c.on, 'repoChip', repoKey(c.value), () => pickRepo(c.value))));
  }
  function pickRepo(value) {
    if (value === S.repo) return;
    S.repo = value; S.taskTicket = null; S.taskModel = null;
    redraw(); dropHiddenZoom(); drawRepos(); drawLegend(); drawAgents(); drawTasks();
    refresh();
  }
  function drawTasks() {
    const c = F.taskChips(S.tasks);
    ticketChips.replaceChildren(...c.tickets.map((x) => chip(x.label, x.count, S.taskTicket === x.value, 'taskTicket', x.value ?? 'all', () => { S.taskTicket = x.value; drawTasks(); })));
    modelChips.replaceChildren(...c.models.map((x) => chip(x.label, x.count, S.taskModel === x.value, 'taskModel', x.value ?? 'all', () => { S.taskModel = x.value; drawTasks(); }, x.colour)));
    const list = F.filterTasks(S.tasks, { ticket: S.taskTicket, model: S.taskModel });
    taskCount.textContent = String(list.length);
    taskRows.replaceChildren(...(list.length ? list.slice(0, 300).map((t) => h('button', { className: 'frow', attrs: { type: 'button', title: t.title ?? '' }, data: { taskRow: t.id }, on: { click: () => openAgent(t.id, t) } },
      dot(t.colour),
      h('span', { className: 'fname' }, h('b', { text: t.who?.row ?? t.title ?? t.agent ?? t.id }), h('span', { className: 'fsub', text: [t.ticket, String(t.result ?? '').split('\n')[0]].filter(Boolean).join(': ') })),
      badge(t.model, t.colour), h('span', { className: 'fmono', text: F.ago(t.finished, now()) }), h('span', { className: 'fmono', text: F.took(t.took_ms) })))
      : [h('div', { className: 'fnone', text: 'No done tasks match these filters.' })]));
  }
  // Delta 2026-12-24 (T-0240): a third argument marks the value as a branch name, for the branch card
  const kv = (k, v, branch, repo) => h('div', { className: 'fkv' }, h('span', { text: k }), h('b', { text: v, ...(branch ? { data: { branch, ...(repo ? { branchRepo: repo } : {}) }, attrs: { tabindex: '0' } } : {}) }));
  function drawCli() {
    const u = S.usage;
    if (!u) { usageBody.replaceChildren(h('div', { className: 'fnone', text: 'Loading usage.' })); return; }
    const models = Object.entries(u.byModel).sort((a, b) => b[1].total - a[1].total); const max = Math.max(1, ...models.map(([, t]) => t.total));
    const sources = Object.entries(u.bySource).sort((a, b) => b[1] - a[1]).slice(0, 6); const smax = Math.max(1, ...sources.map(([, n]) => n));
    const barRow = (label, n, of, colour, sub) => h('div', { className: 'ubar' }, h('span', { className: 'ulabel' }, colour ? dot(colour) : '', h('span', { text: label })),
      h('span', { className: 'utrack' }, h('i', { className: colour ? F.colourClass(colour) : '', style: `width:${Math.max(2, (n / of) * 100)}%` })), h('span', { className: 'unum', text: F.fmtTokens(n) }), sub ? h('span', { className: 'usub', text: sub }) : '');
    // review usage-colour-from-filtered-agents: a model's colour from every agent the graph knows, not the repo-picked list
    const colourOf = (m) => [...S.flow.nodes, ...S.agents].find((a) => a.model === m)?.colour ?? 'blue';
    usageBody.replaceChildren(
      kv('Plan', u.plan?.type ? `${u.plan.type}${u.plan.tier ? ` (${u.plan.tier})` : ''}` : 'not readable on this machine'),
      kv('Plan limits and reset', u.limits ? '' : u.limitsNote ?? 'not readable on this machine'),
      kv('Started since', u.since ? new Date(u.since).toLocaleString() : ''),
      kv('Last activity', u.lastActivity ? F.ago(u.lastActivity, now()) : ''),
      kv('Tokens', !u.agents && guestHere(browser) ? '-' : `${F.fmtTokens(u.total)} fresh, ${F.fmtTokens(u.cacheRead)} cache reads, ${u.agents} agents in ${u.sessions} sessions`),
      h('div', { className: 'usec', text: 'Per model' }),
      ...models.map(([m, t]) => barRow(F.modelLabel(m), t.total, max, colourOf(m), `in ${F.fmtTokens(t.input)}, out ${F.fmtTokens(t.output)}, cache ${F.fmtTokens(t.cacheRead + t.cacheWrite)}`)),
      h('div', { className: 'usec', text: 'Per source' }),
      ...sources.map(([s, n]) => barRow(s, n, smax, null)));
  }
  // Delta 2026-12-29 (T-0328): with a clock the word is the clock's own time, and it says so when these numbers are older than the header's.
  const { hms } = globalThis.DeskClock ?? {}; // there is a clock only when clock.js is there
  const stale = () => Boolean(beatAt) && (S.at === null || (S.round !== null && roundAt() !== null ? S.round !== roundAt() : (S.beat ?? 0) < (beatAt() ?? 0)));
  function drawStamp() {
    const text = !beatAt ? `Updated ${S.at ? new Date(S.at).toLocaleTimeString() : 'not yet'}, every ${Math.round(refreshMs / 1000)} s`
      : S.at === null ? 'Reading' : stale() ? `Not updated since ${hms(S.beat)}` : `Updated ${hms(beatAt() ?? S.beat)}`;
    upd.replaceChildren(h('span', { className: 'livedot', attrs: { 'aria-hidden': 'true' } }), S.flow.later?.blocks === 0 ? `${text}, no messages from your other machine yet` : text); // T-0447: the one person only; gone with the first message
  }
  // Numbers of an older round than the header's are never shown beside it: the card stands empty from the moment it comes to the front
  // until its own read lands. A read that fails takes the veil away: the old numbers, and the word that they are old.
  let veiled = false;
  function veil() { veiled = true; rootEl.style.visibility = 'hidden'; figure.textContent = ''; agentCount.textContent = ''; showChips.replaceChildren(); agentRows.replaceChildren(); }
  function unveil() { if (!veiled) return; veiled = false; rootEl.style.visibility = ''; if (S.at === null) drawStamp(); else drawAll(); }
  function drawAll() {
    if (veiled) { veiled = false; rootEl.style.visibility = ''; }
    figure.textContent = S.flow.summary?.figure?.text ?? '';
    redraw(); drawRepos(); drawLegend(); drawWindow(); drawSearch(); drawAgents(); drawTasks(); drawCli();
    drawStamp();
  }

  // Q7: every view back to a fresh mount: legend pick, repo, machine, Show (Active now, the server's default window), Find, the
  // done-task filters, zoom and pan, crumbs, selection and the counter list. The colour key and "Show past as active" stay.
  function resetAll() {
    const refetch = S.repo != null || S.window != null || Boolean(S.q);
    clearTimeout(typing); searchBox.value = '';
    Object.assign(S, { pick: null, repo: null, agentMachine: null, show: 'active', window: null, q: '', matchQ: '', matchIdx: 0, taskTicket: null, taskModel: null,
      focus: null, crumbs: [], touched: false, chain: null, gridView: null });
    drawAll(); drawCrumbs();
    if (refetch) refresh();
  }

  // ---- Export image: the graph as drawn, whole, at 2x, with title, time and legend (T-0040) ----
  let exporting = false; let revokeKept = () => {};
  const SCALED = 'Scaled down to fit this browser\'s image size limit';
  // each legend entry as plain values, read at the tap: its key's shape by class and its computed paint
  // Δ 2026-12-16 (ship): named apart from the T-0121 flowshapes legendItems import
  const exportLegendItems = () => Array.from(legend.children, (span) => {
    const key = span.firstElementChild ?? span.children[0] ?? null;
    const shape = key?.classList.contains('edgekey') ? 'line' : key?.classList.contains('stagekey') ? 'box' : 'dot';
    return { label: span.textContent, width: span.getBoundingClientRect?.()?.width ?? 0, ...X.legendPaint(browser.getComputedStyle(key), shape) };
  });
  async function exportImage() {
    if (exporting || !S.layout?.nodes.length) return;
    exporting = true; exportBtn.setAttribute('aria-busy', 'true');
    revokeKept(); revokeKept = () => {}; expMsg.replaceChildren();
    try {
      // everything the image shows is read here, once: a refresh or a toggle during the awaits below never changes it
      const at = new Date(now()); const { layout, focus } = S; const m = matches();
      const base = X.liveName(layout);
      const title = base !== 'flow-live' ? `Flow: ${base}` : S.show === 'active' ? 'Flow, live' : 'Flow, all';
      let out = X.exportSvg({ doc, layout, focus, matches: m ? new Set(m) : null, host: rootEl, getStyle: (el) => browser.getComputedStyle(el),
        title, time: X.stamp(at), legend: exportLegendItems(), look: { stage, title: agentsBox.querySelector('h2'), small: legend } });
      const env = { createImage: () => new browser.Image(), createCanvas: () => doc.createElement('canvas') };
      let noted = X.exportScale(out.width, out.height) < 2;
      if (noted) out = out.noted(SCALED);
      let png = await X.renderPng(out.xml, out.width, out.height, env);
      // the browser itself refused the promised size: the note goes in and it is drawn once more
      if (!noted && png.scale < X.exportScale(out.width, out.height)) { noted = true; out = out.noted(SCALED); png = await X.renderPng(out.xml, out.width, out.height, env); }
      const saved = X.saveBlob({ doc, blob: png.blob, name: X.fileName(base, at), URL: browser.URL });
      revokeKept = saved.revoke ?? (() => {});
      const said = png.scale < 2 ? `Large graph: the image was saved at ${Math.round(png.scale * 100) / 100}x instead of 2x. ` : '';
      if (saved.link) expMsg.replaceChildren(said, saved.link); else if (said) expMsg.textContent = said;
    } catch (e) { expMsg.textContent = `Image not saved: ${e.message}.`; }
    finally { exporting = false; exportBtn.removeAttribute('aria-busy'); }
  }

  // ---- the side panel for one agent or done task ----
  let openSeq = 0; // the newest open wins: a slower answer to an earlier click is dropped
  // Delta 2026-12-29 (T-0326): the address. A person's press writes it (push). NAV's own opening, a swap to another agent and a shut that NAV asks for
  // write nothing here: quiet. panelId = the agent whose panel is on screen. Answers true when the panel is on screen, false when the agent is not there.
  let panelId = null; let quiet = 0;
  const hushed = async (fn) => { quiet += 1; try { return await fn(); } finally { quiet -= 1; } };
  async function openAgent(id, task = null, { toPrompt = false } = {}) {
    const mine = ++openSeq; const already = panelId === id && Boolean(S.panel) && Boolean(overlay?.isOpen(S.panel)); // the same agent again is no new place
    let a = null; try { a = await api(`/api/flow/agents/${encodeURIComponent(id)}`); } catch { a = null; }
    if (mine !== openSeq) return true; // a later press took over: its panel is the one that comes
    if (!a && task) a = { id, name: task.agent, model: task.model, colour: task.colour, ticket: task.ticket, result: task.result, prompt: null, state: 'ended', tokens: task.tokens };
    if (!a) { err.textContent = 'That agent is no longer in the collector.'; return false; }
    if (S.panel && overlay?.isOpen(S.panel)) { if (!(await hushed(() => overlay.close(S.panel)))) return false; }
    if (mine !== openSeq) return true;
    const panel = h('aside', { className: 'panel apanel', attrs: { role: 'dialog', 'aria-label': `Agent ${a.who?.name ?? a.name ?? a.id}` } });
    const copy = h('button', { className: 'link', text: 'Copy', attrs: { type: 'button' }, on: { click: async () => {
      try { await globalThis.navigator?.clipboard?.writeText(a.prompt ?? ''); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; } } } });
    const t = a.tokens ?? {}; const ctx = a.context ?? { tokens: 0, window: 0 };
    const pct = ctx.window ? Math.min(100, Math.round((ctx.tokens / ctx.window) * 100)) : 0;
    const memNote = a.memScope === 'session' ? 'Helpers run inside their session\'s Claude process: this is the whole session.' : a.memScope === 'process' ? 'This session\'s Claude process tree.' : '';
    const sec = (label, ...kids) => h('div', { className: 'asec' }, h('div', { className: 'plabel', text: label }), ...kids);
    // Δ 2026-12-06 (T-0105): the prompt is the panel's first section, with its size; "Not kept" hid a parse miss, so the
    // empty case now says what it is. promptCut comes from the server at the cap (absent on an older server: no line).
    // Δ 2026-12-14 (T-0105): promptPartial (server, remote rows only) = the stored prompt is the old 100-character ask line.
    const part = a.prompt && a.promptPartial === true;
    const promptSec = sec(a.prompt ? `Prompt it was given (${part ? 'first part, ' : ''}${a.prompt.length.toLocaleString('en-US')} characters)` : 'Prompt it was given',
      a.prompt ? h('pre', { className: 'fprompt fprompt-full', text: a.prompt }) : h('div', { className: 'fnone', text: 'No prompt found in this agent\'s transcript.' }),
      a.promptCut ? h('div', { className: 'fsub', text: 'Cut at 20,000 characters.' }) : '',
      part ? h('div', { className: 'fsub', data: { promptPartial: '1' }, text: 'Only the first part reached the desk; the full prompt may be longer.' }) : '', a.prompt ? copy : '');
    panel.append(
      h('header', { className: 'phead' },
        h('div', { className: 'prow' }, dot(a.colour, a.state === 'active' ? 'live' : ''), h('span', { className: 'key', text: a.who?.long ?? (a.kind === 'lead' ? 'Lead agent' : 'Helper agent') }),
          badge(a.model, a.colour), h('span', { className: 'fstate' + (a.blocked ? ' warn' : ''), text: a.blocked ? 'Blocked' : a.state === 'active' ? 'Active' : 'Ended' }),
          h('button', { className: 'x', text: 'Close', attrs: { type: 'button' }, on: { click: () => overlay?.close(panel) } })),
        h('h3', { className: 'ptitle', text: a.name ?? a.id })),
      h('div', { className: 'pbody' },
        a.blocked ? sec('Blocked', h('div', { className: 'warn', text: a.blocked })) : '',
        promptSec,
        a.strip ? sec('Steps of its ticket', F.stripHtml(doc, a.strip)) : '',
        sec('Doing now', h('div', { text: a.doing || (a.state === 'active' ? 'working' : 'ended') })),
        sec('Memory', h('div', { text: `${F.fmtMem(a.memKb)} now, peak ${F.fmtMem(a.peakMemKb)}` }), memNote ? h('div', { className: 'fsub', text: memNote }) : ''),
        sec('Context', h('div', { text: ctx.tokens > ctx.window ? `${F.fmtTokens(ctx.tokens)}, more than the ${F.fmtTokens(ctx.window)} window set in config.flow` : `${F.fmtTokens(ctx.tokens)} of ${F.fmtTokens(ctx.window)} (${pct}%)` }), h('div', { className: 'utrack' }, h('i', { className: F.colourClass(a.colour), style: `width:${Math.max(2, pct)}%` }))),
        sec('Tokens', h('div', { className: 'fmono', text: `in ${F.fmtTokens(t.input)}, out ${F.fmtTokens(t.output)}, cache read ${F.fmtTokens(t.cacheRead)}, cache write ${F.fmtTokens(t.cacheWrite)}` })),
        h('div', { className: 'agrid' }, kv('Model', a.model ?? 'unknown'), kv('Branch', a.branch ?? '', a.branch, a.repo), kv('Ticket', a.ticket ?? ''), a.cwd === undefined && guestHere(browser) ? '' : kv('Folder', a.cwd ?? ''),
          kv('Started', a.started ? new Date(a.started).toLocaleString() : ''), kv('Last record', a.last ? F.ago(a.last, now()) : '')),
        a.files === undefined && guestHere(browser) ? '' : sec(`Files (${(a.files ?? []).length})`, (a.files ?? []).length ? h('ul', { className: 'afiles' }, ...a.files.slice(0, 200).map((f) => h('li', { text: f }))) : h('div', { className: 'fnone', text: 'No files touched.' })),
        a.result ? sec('Result', h('pre', { className: 'fprompt', text: a.result })) : ''));
    S.panel = panel;
    const opened = await openPanel(panel, { close: () => { panel.remove(); if (S.panel === panel) { S.panel = null; panelId = null; if (!quiet) address?.set([]); } } }); // shut by hand (Close, Esc, a press outside): the list, one push
    if (!opened) { if (S.panel === panel) S.panel = null; return false; }
    panelId = id; if (!quiet && !already) address?.set([id]);
    const show = () => { panel.classList.add('open'); if (toPrompt) promptSec.scrollIntoView?.({ block: 'nearest' }); };
    if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(show); else show();
    return true;
  }
  // Delta 2027-01-02 (T-0447): the agents of one cell of the grid, newest first, in the panel of the agents; nothing is asked from the server
  const LOOK_WORD = { blocked: 'Blocked', active: 'Active' };
  async function openCellList(c) {
    const mine = ++openSeq; const from = panelId;
    if (S.panel && overlay?.isOpen(S.panel)) { if (!(await hushed(() => overlay.close(S.panel)))) return false; }
    if (mine !== openSeq) return true;
    if (from && !panelId) address?.set([]);
    const name = `${c.stage ? c.stage.toUpperCase() : 'HELPERS'}, ${c.ticket ?? 'no ticket'}: ${c.agents.length} agents`;
    const panel = h('aside', { className: 'panel apanel', attrs: { role: 'dialog', 'aria-label': name } },
      h('header', { className: 'phead' }, h('div', { className: 'prow' }, h('h3', { className: 'ptitle', text: name }),
        h('button', { className: 'x', text: 'Close', attrs: { type: 'button' }, on: { click: () => overlay?.close(panel) } }))),
      h('div', { className: 'pbody' }, h('div', { className: 'gagents', data: { testid: 'grid-agents' } }, ...c.agents.map((a) => {
        const look = F.lookOf(a);
        return h('button', { className: 'frow gagent', attrs: { type: 'button', title: a.label ?? '' }, data: { agent: a.agentId ?? a.id }, on: { click: () => openAgent(a.agentId ?? a.id) } },
          dot(a.colour, look === 'active' ? 'live' : ''), h('b', { text: a.label ?? a.id }), badge(a.model, a.colour), h('span', { className: 'fstate' + (look === 'blocked' ? ' warn' : ''), text: LOOK_WORD[look] ?? 'Ended' }));
      }))));
    S.panel = panel;
    if (!(await openPanel(panel, { close: () => { panel.remove(); if (S.panel === panel) S.panel = null; } }))) { if (S.panel === panel) S.panel = null; return false; }
    const show = () => panel.classList.add('open');
    if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(show); else show();
    return true;
  }
  // Delta 2027-01-02 (T-0447): the later messages of the ticket of one row, old to new, under its first prompt. Their texts are asked for here and nowhere
  // else, and go in as textContent only: none is in the address, a title or the console.
  const timeWord = (at) => { const d = new Date(at ?? NaN); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(); };
  async function openLater(rowId) {
    const row = S.layout.rows?.find((r) => r.id === rowId); if (!row?.prompt.ticket) return false;
    const mine = ++openSeq; const from = panelId;
    let a = null; try { a = await api(`/api/flow/later?ticket=${encodeURIComponent(row.prompt.ticket)}`); } catch { a = null; }
    if (mine !== openSeq) return true;
    if (S.panel && overlay?.isOpen(S.panel)) { if (!(await hushed(() => overlay.close(S.panel)))) return false; }
    if (mine !== openSeq) return true;
    if (from && !panelId) address?.set([]);
    const name = a ? `Your messages (${a.total + 1})` : 'Your messages';
    const msg = (m) => h('div', { className: 'lmsg', data: { testid: 'later-msg' } },
      h('div', { className: 'lhead' }, h('span', { text: timeWord(m.at), data: { testid: 'later-at' } }), m.images ? h('span', { text: `[image] ${m.images}` }) : '', m.cut ? h('span', { text: 'cut' }) : ''),
      h('div', { className: 'ltext', text: m.text, data: { testid: 'later-text' } }));
    const notes = [a ? '' : 'No messages found', a?.older ? `${a.older} older not shown` : '', a?.gone ? `${a.gone} no longer on this disk` : '', a?.bad ? `${a.bad} blocks could not be read` : '', 'Messages typed on this machine are not shown'].filter(Boolean);
    const panel = h('aside', { className: 'panel apanel', attrs: { role: 'dialog', 'aria-label': name } },
      h('header', { className: 'phead' }, h('div', { className: 'prow' }, h('h3', { className: 'ptitle', text: name }),
        h('button', { className: 'x', text: 'Close', attrs: { type: 'button' }, on: { click: () => overlay?.close(panel) } }))),
      h('div', { className: 'pbody' }, a ? h('div', { className: 'lmsgs', data: { testid: 'later-list' } }, ...[{ at: a.madeAt, text: row.prompt.title }, ...a.messages].map(msg)) : '',
        h('div', { className: 'lnotes' }, ...notes.map((text) => h('div', { text, data: { testid: 'later-note' } })))));
    S.panel = panel;
    // The focus goes back to the item of the row, found now: a refresh may have painted a new one. A press on something else keeps its own focus.
    const shut = () => {
      const held = doc.activeElement; const ours = !held || held === doc.body || panel.contains(held) || svg.contains(held);
      panel.remove(); if (S.panel === panel) S.panel = null;
      if (ours) Array.from(svg.querySelectorAll('[data-later]')).find((x) => x.dataset.later === rowId)?.focus?.({ preventScroll: true });
    };
    if (!(await openPanel(panel, { close: shut }))) { if (S.panel === panel) S.panel = null; return false; }
    const show = () => panel.classList.add('open');
    if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(show); else show();
    return true;
  }
  // NAV asks for a place: [] = the first screen, the panel shut; [id] = that agent, the done task of that id as the fallback. False = not there for this person.
  async function openPlace(parts) {
    const shutNow = async () => { if (S.panel && overlay?.isOpen(S.panel)) await hushed(() => overlay.close(S.panel)); };
    if (!parts.length) { await shutNow(); return true; }
    const id = parts[0]; if (panelId === id && S.panel && overlay?.isOpen(S.panel)) return true;
    if (S.at === null && inflight) await inflight.catch(() => {}); // a link at load: the done tasks come with the first read
    const ok = await hushed(() => openAgent(id, S.tasks.find((t) => t.id === id) ?? null));
    if (!ok) await shutNow(); // the place is the first screen: no panel of another agent stays
    return ok;
  }

  // ---- data ----
  let inflight = null, again = false;
  const picks = () => JSON.stringify([S.window, S.q, S.repo]);
  const listOf = (v) => (Array.isArray(v) || !v ? { rows: v ?? [], round: null, settled: true } : v); // a guest and an older server send the plain list
  // The graph first (it says which window it used), then the lists for that same window: one set, all of one round of the desk's agent list.
  // Delta 2026-12-29 (T-0328): the lists and the usage are asked only when the round, the window or the repo changed. A round that is being
  // written is waited for; an answer of another round is read again. null = still of two rounds, so nothing is drawn.
  async function readSet() {
    const cut = flight(); const ask = (path) => cut(cut.signal ? api(path, { signal: cut.signal }) : api(path)); let waits = 0, turns = 0;
    for (;;) {
      const asked = picks(), want = S.repo;
      const qs = new URLSearchParams(); if (S.window) qs.set('window', S.window); if (S.q) qs.set('q', S.q);
      const flow = await ask(`/api/flow${qs.size ? '?' + qs : ''}`); const round = flow.round ?? null, listKey = JSON.stringify([flow.window ?? null, want]);
      if (round !== null && round === S.round && listKey === S.listKey) return { asked, flow, round, fresh: false };
      // T-0043: a repo pick asks the server for that repo's agents and done tasks (filtered before its row caps)
      const lq = new URLSearchParams(); if (flow.window) lq.set('window', flow.window); if (want != null) lq.set('repo', want); if (beatAt) lq.set('stamp', '1');
      const tq = lq.size ? '?' + lq : '';
      const [a, t, usage] = await Promise.all([ask(`/api/flow/agents?state=all${lq.size ? '&' + lq : ''}`), ask(`/api/flow/tasks${tq}`), ask('/api/flow/usage')]);
      const agents = listOf(a), tasks = listOf(t), other = [agents, tasks].some((l) => round !== null && l.round !== null && l.round !== round);
      if (agents.settled === false || tasks.settled === false) { if (waits++ < 4) { await cut(new Promise((r) => later(r, waitMs))); continue; } }
      if (other) { if (turns++ < 2) { await cut(new Promise((r) => later(r, waitMs * 0.8))); continue; } return null; }
      return { asked, flow, round, fresh: true, lists: { agents: agents.rows, tasks: tasks.rows, usage, round, listKey } };
    }
  }
  function take({ flow, fresh, lists }) {
    // Nothing on the card changed: the kept answer of a 304, or the same graph asked by another address (the first read names no window).
    const bare = (f) => JSON.stringify({ ...f, at: null, collector: null });
    const same = !fresh && !veiled && S.q === S.matchQ && flow.at != null && (flow.at === S.flow.at || bare(flow) === bare(S.flow));
    Object.assign(S, { flow }, lists, { at: now(), beat: beatAt?.() ?? now(), error: '' }); S.window ??= flow.window ?? null; err.textContent = '';
    if (S.q !== S.matchQ) { S.matchQ = S.q; S.matchIdx = 0; S.focus = S.q && flow.matches?.length ? flow.matches[0] : null; }
    if (mounted) { if (same) drawStamp(); else drawAll(); }
  }
  // A change made while a refresh runs (a new window or search) runs one more refresh after it, so the last choice always wins.
  // Resolves false when nothing new could be read (the clock then draws no other part of this beat either).
  function refresh() {
    if (inflight) { again = true; return inflight; }
    inflight = (async () => {
      let ok = true;
      try {
        const got = await readSet();
        if (!got) { ok = false; why('Read of two rounds'); if (veiled) unveil(); else if (beatAt) drawStamp(); }
        else if (got.asked !== picks()) again = true; // review refresh-inflight-stale-repo: an answer for another pick never lands; the pick now is asked again
        else land(() => take(got), got.round, 'activity');
      } catch (e) { // the last view stays on screen
        ok = false; why(e.message); err.textContent = `Activity not updated: ${e.message}`;
        if (veiled) unveil(); else if (mounted) { if (beatAt) drawStamp(); else drawAll(); }
      } finally { inflight = null; }
      if (again) { again = false; return refresh(); }
      return ok;
    })();
    return inflight;
  }
  let mounted = null;
  // The card widens over the swap animation and with the window: an untouched view refits to the new width.
  let lastW = 0;
  const resized = globalThis.ResizeObserver ? new globalThis.ResizeObserver(() => { if (veiled && mounted && isFocused()) refresh(); /* back in front, from a page under the tabs */ const w = size().w; if (Math.abs(w - lastW) > 4) { lastW = w; if (inGrid()) { if (mounted) redraw(); } else if (!S.touched) fit(); } }) : null;
  resized?.observe(stage);
  // Δ 2026-12-16 (T-0043 on r14): the stage height takes the options bar's own height (flow.css .fstage reads --fbar-h), so a bar
  // that wraps or is hidden by the header Filters button never pushes the zoom buttons below the window or leaves a gap
  const barH = () => stage.style.setProperty('--fbar-h', `${Math.round(toolbar.getBoundingClientRect().height)}px`);
  const barSized = globalThis.ResizeObserver ? new globalThis.ResizeObserver(barH) : null;
  barSized?.observe(toolbar);
  const cancel = schedule(() => { if (mounted && isFocused() && doc.visibilityState !== 'hidden') return refresh(); }, refreshMs);
  drawCrumbs();

  return {
    render(el) {
      if (rootEl.parentNode !== el) el.replaceChildren(rootEl);
      mounted = el; if (stale()) veil(); else drawAll(); barH(); return refresh();
    },
    async mini(el) {
      try { if (S.repo != null || !S.at || now() - S.at > 5000) S.live = await api('/api/flow/agents?state=active'); else S.live = S.agents.filter((a) => a.state === 'active'); } catch { /* keep the last dots */ }
      drawMiniActivity(el, miniActivity((S.live ?? []).map((a) => ({ name: a.who?.row ?? a.name, model: a.colour, state: a.state, blocked: a.blocked })), { classes: { orange: 'm-fable', green: 'm-opus', purple: 'm-haiku' }, fallback: 'm-other' }));
    },
    refresh,
    // Delta 2026-12-29 (T-0328): the clock says something about the page (cards.js): the time word follows. Behind another page this card is not
    // read, so its numbers go old: it is veiled there, and comes back with new ones.
    onClock(s) {
      if (!mounted || !beatAt) return;
      if (veiled) { if (s.failed && isFocused() && !inflight) unveil(); } else if (!isFocused() && stale()) veil(); else drawStamp();
    },
    open: openPlace, // Delta 2026-12-29 (T-0326): the address asks for a place
    place: () => (panelId && S.panel ? [panelId] : []), // the agent whose panel is open, for the address
    openAgent, // Δ 2026-12-21 (T-0158): owner 12-21 "details what has consume max token": the Machines Top token use list opens a session here
    destroy() { cancel(); revokeKept(); revokeKept = () => {}; clearTimeout(clickTimer); clearTimeout(wheelEnd); clearTimeout(typing); resized?.disconnect(); barSized?.disconnect(); },
  };
}
