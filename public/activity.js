// The Activity card: the live Flow view of agents on this machine, from GET /api/flow/* every 30 s while it is
// the focused card. Graph (flow.js), summary points, agents list (Active, Ended, All), done tasks (by ticket and by
// model), CLI-style panels (tasks per session, agents, usage) and a side panel per agent. All text goes in as textContent.
import * as F from './flow.js';
import { miniActivity, drawMiniActivity } from './dual.js';
import * as X from './flowexport.js';
import * as CF from './chainflow.js'; // Δ 2026-12-12 (T-0119): four-model legend
import { legendItems } from './flowshapes.js'; // Δ 2026-12-13 (T-0121): step shapes key

const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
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

export function createActivity({ document: doc, api, openPanel, openTicket = () => {}, tickets = () => [], isFocused = () => true, now = () => Date.now(), schedule = every, refreshMs = 30000, overlay = globalThis.DeskOverlay, debounceMs = 250, browser = globalThis }) {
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

  let chainOrder = null; // per card, never stored: a new card (reload) orders again
  const S = { flow: { nodes: [], edges: [], summary: {} }, agents: [], tasks: [], usage: null, at: null, error: '',
    window: null, repo: null, pick: null, counted: null, q: '', matchQ: '', matchIdx: 0, show: 'active', agentMachine: null, taskTicket: null, taskModel: null, focus: null, crumbs: [], view: null, touched: false, layout: null, panel: null };

  // ---- the card's parts, built once and refilled on each update ----
  const upd = h('span', { className: 'fupd' });
  const crumbs = h('nav', { className: 'fcrumbs', attrs: { 'aria-label': 'Where you are in the graph' } });
  const legend = h('div', { className: 'flegend', attrs: { 'aria-label': 'Model colours' } });
  // Δ 2026-12-13 (T-0121): the step shapes key, filled once from the catalog (it is static)
  // Δ 2026-12-13 (T-0121 rework M1): a closed details, so the key adds no height to the toolbar
  const shapekey = h('details', { className: 'fshapekey', attrs: { 'aria-label': 'Step shapes', title: 'Step shapes' } }, h('summary', { text: 'Shapes' }), ...legendItems().map((it) => {
    const icon = h('span', { className: 'fshapeicon', attrs: { 'aria-hidden': 'true' }, data: { kind: it.kind } });
    icon.style.setProperty('--shape', `path("${it.d}")`);
    return h('span', {}, icon, it.label);
  }));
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
  const zoomBy = (f) => { const r = size(); setView(F.zoomAt(view(), f, r.w / 2, r.h / 2)); };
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
  const winStrip = h('div', { className: 'fwin', attrs: { 'aria-label': 'What happened in this window' } });
  // "Show past as active" (owner 12-04): off, anything not running now is grey; on, the old colours come back
  const pastToggle = h('input', { attrs: { type: 'checkbox' }, data: { pastActive: '' }, on: { change: () => rootEl.classList.toggle('pastlive', Boolean(pastToggle.checked)) } });
  pastToggle.checked = false;
  // "Active now" or "All" (owner 12-04: the default is the running agents; the rest shows only when asked)
  const showChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Which agents to show' } });
  // Δ 2026-12-04 (Dev Desk round 4): one options bar, sticky, in labelled sections. Line 1: Show, Find, Colours, then the
  // Window section (time window and update clock) pushed to the right end; round 3 (d57a3b0) moved the summary out of the
  // first row, which left the window picker as the first item of a space-between row, on the left. Line 2: Summary, Graph (where you are).
  // T-0043 item 5 (owner: "There is this section saying 18 16 need you. What exactly is that? And it is not clickable"): what a
  // counter counted, listed in place under the summary row: agents open their panel, tickets theirs, a chain zooms in
  const countedEl = h('div', { className: 'fcounted', attrs: { id: 'fcounted', role: 'group', 'aria-label': 'What the counter counted' } }); countedEl.hidden = true;
  const sec = (key, label, ...kids) => h('div', { className: `ftsec fts-${key}`, data: { section: key } }, h('span', { className: 'ftlabel', text: label }), ...kids);
  // T-0043 (Q2, no help sentences): each filter group says what it filters in its title and aria-label only, never as page text
  const asGroup = (el, key, hint) => { el.dataset.filterGroup = key; el.setAttribute('title', hint); el.setAttribute('aria-label', hint); return el; };
  const repoSec = asGroup(sec('repo', 'Repo', repoChipsEl), 'repo', 'Repo: only the chains, agents and done tasks of one repo');
  // Δ 2026-12-16 (T-0043 on r14): r14's one-line bar (T-0122) stays; T-0043 adds the hints, the Repo group and the counters on line 2
  const toolbar = h('div', { className: 'ftoolbar', attrs: { id: 'factbar' }, data: { optionsBar: '' } },
    h('div', { className: 'ftline' },
      asGroup(sec('show', 'Show', showChips, h('label', { className: 'fpast' }, pastToggle, h('span', { text: 'Show past as active' }))), 'show', 'Show: the agents running now, or every agent in the time window'),
      asGroup(sec('find', 'Find', searchBox, searchN), 'find', 'Find: search the graph by name, task, ask, branch, ticket, model or machine'),
      sec('colours', 'Colours', legend, legendMore, shapekey),
      sec('graph', 'Graph', crumbs), sec('time', 'Window', windowSel, upd)),
    h('div', { className: 'ftline ftline2' }, repoSec, sec('summary', 'Summary', winStrip, countedEl)));
  const rootEl = h('div', { className: 'act g-page' }, toolbar, err, expMsg, stage, h('div', { className: 'fgrid2' }, agentsBox, tasksBox), cli);

  // ---- camera ----
  const size = () => { const r = svg.getBoundingClientRect?.(); return { w: r?.width || 1000, h: r?.height || 460, left: r?.left ?? 0, top: r?.top ?? 0 }; };
  const view = () => S.view ?? { x: 0, y: 0, k: 1 };
  const setView = (v, touched = true) => { if (touched) v = F.clampView(v, S.layout, size()); S.view = v; if (touched) S.touched = true; F.setCamera(svg, v); const cam = svg.querySelector?.('.fcam'); if (cam) cam.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; };
  const fit = () => {
    if (!S.layout) return;
    setView(F.fitView(S.layout, size()), false);
  };
  const nodeById = (id) => S.layout?.nodes.find((n) => n.id === id) ?? null;
  function drawCrumbs() {
    const parts = [{ label: 'All chains', depth: 0 }, ...S.crumbs.map((c, i) => ({ label: c.label, depth: i + 1 }))];
    crumbs.replaceChildren(...parts.flatMap((p, i) => [
      i ? h('span', { className: 'fsep', attrs: { 'aria-hidden': 'true' } }) : '',
      h('button', { className: 'crumb' + (i === parts.length - 1 ? ' here' : ''), text: p.label, title: p.label, attrs: { type: 'button', 'aria-current': i === parts.length - 1 ? 'location' : null },
        on: { click: () => backTo(p.depth) } })]));
  }
  function backTo(depth) {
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
    if (!S.crumbs.some((c) => !nodeById(c.id)) && (!S.focus || nodeById(S.focus))) return;
    S.crumbs = []; S.focus = null; S.touched = false; fit(); redraw(); drawCrumbs();
  }
  function backOut() { if (S.crumbs.length) backTo(S.crumbs.length - 1); else { S.focus = null; S.touched = false; fit(); redraw(); } }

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
  svg.addEventListener('click', (ev) => {
    if (dragged) { dragged = false; return; }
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
  svg.addEventListener('dblclick', (ev) => { clearTimeout(clickTimer); const id = nodeOf(ev.target); if (id) zoomInto(id); else zoomBy(1.5); });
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
    if (ev.ctrlKey || ev.metaKey) { setView(F.zoomAt(view(), ev.deltaY < 0 ? 1.12 : 1 / 1.12, (ev.clientX ?? 0) - r.left, (ev.clientY ?? 0) - r.top)); return; }
    const dx = ev.shiftKey ? (ev.deltaY ?? 0) : (ev.deltaX ?? 0), dy = ev.shiftKey ? 0 : (ev.deltaY ?? 0);
    svg.classList.add('panning'); clearTimeout(wheelEnd); wheelEnd = setTimeout(() => svg.classList.remove('panning'), 160); // no easing lag while scrolling
    const v = view(); setView({ ...v, x: v.x - dx, y: v.y - dy });
  }, { passive: false });
  svg.addEventListener('keydown', (ev) => {
    const id = nodeOf(ev.target);
    if ((ev.key === 'Enter' || ev.key === ' ') && id) { ev.preventDefault?.(); const n = nodeById(id); S.focus = id; redraw(); if (opens(n)) openNode(n); }
    else if (ev.key === '+' || ev.key === '=') zoomBy(1.25); else if (ev.key === '-') zoomBy(0.8); else if (ev.key === 'Backspace') { ev.preventDefault(); backOut(); }
  });
  svg.addEventListener('pointerdown', (ev) => { if (ev.button !== 0 || nodeOf(ev.target)) return; drag = { x: ev.clientX, y: ev.clientY, v: view() }; dragged = false; svg.setPointerCapture?.(ev.pointerId); });
  svg.addEventListener('pointermove', (ev) => {
    if (!drag) return; const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { dragged = true; svg.classList.add('panning'); setView({ ...drag.v, x: drag.v.x + dx, y: drag.v.y + dy }); }
  });
  const endDrag = () => { drag = null; svg.classList.remove('panning'); };
  svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);

  const matches = () => (S.q && S.flow.matches ? S.flow.matches : null);
  function stepMatch(by) {
    const m = matches(); if (!m?.length) return;
    S.matchIdx = (S.matchIdx + by + m.length) % m.length; S.focus = m[S.matchIdx];
    const n = nodeById(S.focus); if (n) setView(F.focusOn(n, size(), Math.max(1, view().k)));
    redraw(); drawSearch();
  }
  function drawSearch() {
    const m = matches();
    searchN.textContent = !m ? '' : m.length ? `${S.matchIdx + 1} of ${m.length}` : 'No match';
  }
  function drawWindow() {
    const ws = S.flow.windows ?? [];
    windowSel.replaceChildren(...ws.map((w) => h('option', { value: w.key, text: w.label })));
    windowSel.value = S.window ?? S.flow.window ?? '';
    const s = S.flow.windowSummary;
    if (!s) { const had = doc.activeElement?.dataset?.counter; winStrip.replaceChildren(...counters()); refocus(had); drawCounted(); return; }
    // the one summary row: what the window holds, then the newest chain when the window is quiet, then the failures
    const nw = S.flow.newest?.outside ? [{ k: 'newest chain', v: F.ago(S.flow.newest.last, now()) }] : [];
    const had = doc.activeElement?.dataset?.counter;
    winStrip.replaceChildren(
      ...[...F.windowPoints(s, S.flow.summary).filter((p) => !COUNTED_POINT.has(p.k)), ...nw].map((p) => h('span', { className: 'fpt' + (p.warn ? ' warn' : '') },
        p.colour ? dot(p.colour) : '', h('span', { className: 'k', text: p.k }), h('b', { text: p.v }))),
      ...counters(),
      ...(s.failures.length ? [h('span', { className: 'fwk', text: 'Failures' }), ...s.failures.map((f) => h('button', { className: 'ffail', attrs: { type: 'button', title: f.blocked ?? '' },
        data: { failure: f.id }, on: { click: () => openAgent(f.id) } }, h('b', { text: f.name ?? f.id }), h('span', { text: `: ${f.blocked ?? 'blocked'}` }), h('span', { className: 'fsub', text: ' ' + F.ago(f.last, now()) })))] : []));
    refocus(had); drawCounted();
  }
  // the window points the counters replace (same words, now buttons): agents running and need you
  const COUNTED_POINT = new Set(['agents running', 'need you']);
  const COUNTER_WORDS = { active: 'agents running', chains: 'chains', blocked: 'blocked', needYou: 'need you' };
  const counters = () => F.summaryPoints(S.flow.summary).map((c) => h('button', { className: 'fpt fcounter' + (c.kind === 'needYou' && c.count ? ' warn' : '') + (S.counted === c.kind ? ' on' : ''),
    attrs: { type: 'button', title: c.hint, 'aria-label': `${c.text}: ${c.hint}`, 'aria-expanded': String(S.counted === c.kind), 'aria-controls': 'fcounted' },
    data: { counter: c.kind }, on: { click: () => showCounted(c.kind) } },
  h('span', { className: 'k', text: COUNTER_WORDS[c.kind] ?? `${F.modelLabel(c.kind.slice(6))} running` }), h('b', { text: String(c.count) })));
  const refocus = (kind) => { if (kind) [...winStrip.querySelectorAll('[data-counter]')].find((b) => b.dataset.counter === kind)?.focus?.(); };
  function showCounted(kind) { S.counted = S.counted === kind ? null : kind; drawWindow(); }
  function drawCounted() {
    const kind = S.counted;
    if (!kind) { countedEl.hidden = true; countedEl.replaceChildren(); return; }
    // names from every agent the page knows: the whole graph and the (maybe repo-picked) list, so an id outside a pick still reads
    const known = [...S.flow.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper').map((n) => ({ ...n, id: n.agentId ?? n.id, name: n.label })), ...S.agents];
    const all = [...S.flow.nodes, ...known];
    const rows = F.countedRows(kind, S.flow.summary, kind === 'chains' ? all : known, kind === 'needYou' ? tickets() ?? [] : []);
    const row = (key, value, click, ...kids) => h('button', { className: 'frow fcrow', attrs: { type: 'button' }, data: { [key]: value }, on: { click } }, ...kids);
    countedEl.hidden = false;
    countedEl.replaceChildren(...(rows.length ? rows.map((r) => (kind === 'needYou'
      ? row('countedTicket', r.key, () => openTicket(r.key), h('b', { text: r.key }), h('span', { className: 'fname', text: r.name }), h('span', { className: 'fsub', text: r.why }))
      : kind === 'chains' ? row('countedChain', r.id, () => goChain(r.id), h('span', { className: 'fname', text: r.label }))
        : row('countedAgent', r.id, () => openAgent(r.id), dot(r.colour, r.state === 'active' ? 'live' : ''), h('span', { className: 'fname', text: r.name }), badge(r.model, r.colour))))
      : [h('div', { className: 'fnone', text: 'Nothing counted.' })]));
  }
  // a chain the repo or legend pick hides is shown again first, so the zoom always lands
  function goChain(id) {
    S.counted = null; drawWindow();
    if (!nodeById(id)) { const refetch = S.repo != null; S.repo = null; S.pick = null; redraw(); drawRepos(); drawLegend(); drawAgents(); drawTasks(); if (refetch) refresh(); }
    if (S.crumbs.length) { S.crumbs = []; S.focus = null; }
    zoomInto(id);
  }

  // ---- drawing ----
  function redraw() {
    const kept = keepChainOrder(S.flow, chainOrder); chainOrder = kept.memory;
    S.layout = F.layoutFlow(F.narrowGraph(S.show === 'active' ? F.activeOnly(kept.graph) : kept.graph, narrowArgs())); // T-0043: repo and legend picks
    F.drawFlow(svg, S.layout, { document: doc, focus: S.focus, matches: matches() ? new Set(matches()) : null });
    empty.hidden = S.layout.nodes.length > 0;
    empty.textContent = S.show === 'active' ? 'No agent is running now.' : 'No agent ran in this window.';
    exportBtn.disabled = !S.layout.nodes.length;
    exportBtn.title = exportBtn.disabled ? 'Nothing to export: the graph has no boxes' : 'Save the whole graph as a PNG image';
    if (exportBtn.disabled) exportBtn.setAttribute('aria-describedby', 'fempty-why'); else exportBtn.removeAttribute('aria-describedby');
    if (!S.touched) fit(); else setView(view());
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
    const row = (a) => h('button', { className: 'frow' + (a.state === 'active' ? '' : ' ended') + (a.blocked ? ' blocked' : ''), attrs: { type: 'button' }, data: { agentRow: a.id },
      on: { click: () => openAgent(a.id) } },
      dot(a.colour, a.state === 'active' ? 'live' : ''),
      h('span', { className: 'fname' }, h('b', { text: a.name ?? a.id }, h('span', { className: 'fmach' + (a.machine && a.machine !== 'qserver' ? ' other' : ''), text: F.machineLabel(a.machine) })), h('span', { className: 'fsub', text: a.blocked ? `Blocked: ${a.blocked}` : a.doing || (a.ticket ? a.ticket : '') })),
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
    taskRows.replaceChildren(...(list.length ? list.slice(0, 300).map((t) => h('button', { className: 'frow', attrs: { type: 'button' }, data: { taskRow: t.id }, on: { click: () => openAgent(t.id, t) } },
      dot(t.colour),
      h('span', { className: 'fname' }, h('b', { text: t.title ?? t.agent ?? t.id }), h('span', { className: 'fsub', text: [t.ticket, String(t.result ?? '').split('\n')[0]].filter(Boolean).join(': ') })),
      badge(t.model, t.colour), h('span', { className: 'fmono', text: F.ago(t.finished, now()) }), h('span', { className: 'fmono', text: F.took(t.took_ms) })))
      : [h('div', { className: 'fnone', text: 'No done tasks match these filters.' })]));
  }
  const kv = (k, v) => h('div', { className: 'fkv' }, h('span', { text: k }), h('b', { text: v }));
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
      kv('Tokens', `${F.fmtTokens(u.total)} fresh, ${F.fmtTokens(u.cacheRead)} cache reads, ${u.agents} agents in ${u.sessions} sessions`),
      h('div', { className: 'usec', text: 'Per model' }),
      ...models.map(([m, t]) => barRow(F.modelLabel(m), t.total, max, colourOf(m), `in ${F.fmtTokens(t.input)}, out ${F.fmtTokens(t.output)}, cache ${F.fmtTokens(t.cacheRead + t.cacheWrite)}`)),
      h('div', { className: 'usec', text: 'Per source' }),
      ...sources.map(([s, n]) => barRow(s, n, smax, null)));
  }
  function drawAll() {
    redraw(); drawRepos(); drawLegend(); drawWindow(); drawSearch(); drawAgents(); drawTasks(); drawCli();
    upd.replaceChildren(h('span', { className: 'livedot', attrs: { 'aria-hidden': 'true' } }), `Updated ${S.at ? new Date(S.at).toLocaleTimeString() : 'not yet'}, every ${Math.round(refreshMs / 1000)} s`);
  }

  // Q7: every view back to a fresh mount: legend pick, repo, machine, Show (Active now, the server's default window), Find, the
  // done-task filters, zoom and pan, crumbs, selection and the counter list. The colour key and "Show past as active" stay.
  function resetAll() {
    const refetch = S.repo != null || S.window != null || Boolean(S.q);
    clearTimeout(typing); searchBox.value = '';
    Object.assign(S, { pick: null, repo: null, agentMachine: null, show: 'active', window: null, q: '', matchQ: '', matchIdx: 0, taskTicket: null, taskModel: null,
      focus: null, crumbs: [], touched: false, counted: null });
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
  async function openAgent(id, task = null, { toPrompt = false } = {}) {
    const mine = ++openSeq;
    let a = null; try { a = await api(`/api/flow/agents/${encodeURIComponent(id)}`); } catch { a = null; }
    if (mine !== openSeq) return;
    if (!a && task) a = { id, name: task.agent, model: task.model, colour: task.colour, ticket: task.ticket, result: task.result, prompt: null, state: 'ended', tokens: task.tokens };
    if (!a) { err.textContent = 'That agent is no longer in the collector.'; return; }
    if (S.panel && overlay?.isOpen(S.panel)) { if (!(await overlay.close(S.panel))) return; }
    if (mine !== openSeq) return;
    const panel = h('aside', { className: 'panel apanel', attrs: { role: 'dialog', 'aria-label': `Agent ${a.name ?? a.id}` } });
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
        h('div', { className: 'prow' }, dot(a.colour, a.state === 'active' ? 'live' : ''), h('span', { className: 'key', text: a.kind === 'lead' ? 'Lead agent' : 'Helper agent' }),
          badge(a.model, a.colour), h('span', { className: 'fstate' + (a.blocked ? ' warn' : ''), text: a.blocked ? 'Blocked' : a.state === 'active' ? 'Active' : 'Ended' }),
          h('button', { className: 'x', text: 'Close', attrs: { type: 'button' }, on: { click: () => overlay?.close(panel) } })),
        h('h3', { className: 'ptitle', text: a.name ?? a.id })),
      h('div', { className: 'pbody' },
        a.blocked ? sec('Blocked', h('div', { className: 'warn', text: a.blocked })) : '',
        promptSec,
        sec('Doing now', h('div', { text: a.doing || (a.state === 'active' ? 'working' : 'ended') })),
        sec('Memory', h('div', { text: `${F.fmtMem(a.memKb)} now, peak ${F.fmtMem(a.peakMemKb)}` }), memNote ? h('div', { className: 'fsub', text: memNote }) : ''),
        sec('Context', h('div', { text: ctx.tokens > ctx.window ? `${F.fmtTokens(ctx.tokens)}, more than the ${F.fmtTokens(ctx.window)} window set in config.flow` : `${F.fmtTokens(ctx.tokens)} of ${F.fmtTokens(ctx.window)} (${pct}%)` }), h('div', { className: 'utrack' }, h('i', { className: F.colourClass(a.colour), style: `width:${Math.max(2, pct)}%` }))),
        sec('Tokens', h('div', { className: 'fmono', text: `in ${F.fmtTokens(t.input)}, out ${F.fmtTokens(t.output)}, cache read ${F.fmtTokens(t.cacheRead)}, cache write ${F.fmtTokens(t.cacheWrite)}` })),
        h('div', { className: 'agrid' }, kv('Model', a.model ?? 'unknown'), kv('Branch', a.branch ?? ''), kv('Ticket', a.ticket ?? ''), kv('Folder', a.cwd ?? ''),
          kv('Started', a.started ? new Date(a.started).toLocaleString() : ''), kv('Last record', a.last ? F.ago(a.last, now()) : '')),
        sec(`Files (${(a.files ?? []).length})`, (a.files ?? []).length ? h('ul', { className: 'afiles' }, ...a.files.slice(0, 200).map((f) => h('li', { text: f }))) : h('div', { className: 'fnone', text: 'No files touched.' })),
        a.result ? sec('Result', h('pre', { className: 'fprompt', text: a.result })) : ''));
    S.panel = panel;
    const opened = await openPanel(panel, { close: () => { panel.remove(); if (S.panel === panel) S.panel = null; } });
    if (!opened) { if (S.panel === panel) S.panel = null; return; }
    const show = () => { panel.classList.add('open'); if (toPrompt) promptSec.scrollIntoView?.({ block: 'nearest' }); };
    if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(show); else show();
  }

  // ---- data ----
  let inflight = null, again = false;
  // The graph first (it says which window it used), then the lists for that same window. A change made while a
  // refresh runs (a new window or search) runs one more refresh after it, so the last choice always wins.
  async function refresh() {
    if (inflight) { again = true; return inflight; }
    inflight = (async () => {
      const want = S.repo;
      try {
        const qs = new URLSearchParams(); if (S.window) qs.set('window', S.window); if (S.q) qs.set('q', S.q);
        const usageP = api('/api/flow/usage');
        const flow = await api(`/api/flow${qs.size ? '?' + qs : ''}`);
        // T-0043: a repo pick asks the server for that repo's agents and done tasks (filtered before its row caps)
        const lq = new URLSearchParams(); if (flow.window) lq.set('window', flow.window); if (want != null) lq.set('repo', want);
        const tq = lq.size ? '?' + lq : '';
        const [agents, tasks, usage] = await Promise.all([api(`/api/flow/agents?state=all${lq.size ? '&' + lq : ''}`), api(`/api/flow/tasks${tq}`), usageP]);
        // review refresh-inflight-stale-repo: lists asked for another repo pick never land; the pick now is asked again
        if (want !== S.repo) { again = true; Object.assign(S, { flow, usage }); } else Object.assign(S, { flow, agents, tasks, usage, at: now(), error: '' }); S.window ??= flow.window ?? null; err.textContent = '';
        if (S.q !== S.matchQ) { S.matchQ = S.q; S.matchIdx = 0; S.focus = S.q && flow.matches?.length ? flow.matches[0] : null; }
        else if (S.matchIdx >= (flow.matches?.length ?? 0)) S.matchIdx = 0;
      } catch (e) { err.textContent = `Activity not updated: ${e.message}`; } // the last view stays on screen
      finally { inflight = null; }
      if (mounted) drawAll();
      if (again) { again = false; await refresh(); }
    })();
    return inflight;
  }
  let mounted = null;
  // The card widens over the swap animation and with the window: an untouched view refits to the new width.
  let lastW = 0;
  const resized = globalThis.ResizeObserver ? new globalThis.ResizeObserver(() => { const w = size().w; if (Math.abs(w - lastW) > 4) { lastW = w; if (!S.touched) fit(); } }) : null;
  resized?.observe(stage);
  // Δ 2026-12-16 (T-0043 on r14): the stage height takes the options bar's own height (flow.css .fstage reads --fbar-h), so a bar
  // that wraps or is hidden by the header Filters button never pushes the zoom buttons below the window or leaves a gap
  const barH = () => stage.style.setProperty('--fbar-h', `${Math.round(toolbar.getBoundingClientRect().height)}px`);
  const barSized = globalThis.ResizeObserver ? new globalThis.ResizeObserver(barH) : null;
  barSized?.observe(toolbar);
  const cancel = schedule(() => { if (mounted && isFocused() && doc.visibilityState !== 'hidden') refresh(); }, refreshMs);
  drawCrumbs();

  return {
    render(el) {
      if (rootEl.parentNode !== el) el.replaceChildren(rootEl);
      mounted = el; drawAll(); barH(); return refresh();
    },
    async mini(el) {
      try { if (S.repo != null || !S.at || now() - S.at > 5000) S.live = await api('/api/flow/agents?state=active'); else S.live = S.agents.filter((a) => a.state === 'active'); } catch { /* keep the last dots */ }
      drawMiniActivity(el, miniActivity((S.live ?? []).map((a) => ({ name: a.name, model: a.colour, state: a.state, blocked: a.blocked })), { classes: { orange: 'm-fable', green: 'm-opus', purple: 'm-haiku' }, fallback: 'm-other' }));
    },
    refresh,
    openAgent, // Δ 2026-12-21 (T-0158): owner 12-21 "details what has consume max token": the Machines Top token use list opens a session here
    destroy() { cancel(); revokeKept(); revokeKept = () => {}; clearTimeout(clickTimer); clearTimeout(wheelEnd); clearTimeout(typing); resized?.disconnect(); barSized?.disconnect(); },
  };
}
