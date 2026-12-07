// The Activity card: the live Flow view of agents on this machine, from GET /api/flow/* every 30 s while it is
// the focused card. Graph (flow.js), summary points, agents list (Active, Ended, All), done tasks (by ticket and by
// model), CLI-style panels (tasks per session, agents, usage) and a side panel per agent. All text goes in as textContent.
import * as F from './flow.js';
import { miniActivity, drawMiniActivity } from './dual.js';

const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
const CLICK_MS = 240; // a second click within this is a double click: zoom, not a panel

export function createActivity({ document: doc, api, openPanel, openTicket = () => {}, tickets = () => [], isFocused = () => true, now = () => Date.now(), schedule = every, refreshMs = 30000, overlay = globalThis.DeskOverlay, debounceMs = 250 }) {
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

  const S = { flow: { nodes: [], edges: [], summary: {} }, agents: [], tasks: [], usage: null, at: null, error: '',
    window: null, recent: true, repo: null, pick: null, counted: null, q: '', matchQ: '', matchIdx: 0, agentMachine: null, taskTicket: null, taskModel: null, focus: null, crumbs: [], view: null, touched: false, layout: null, panel: null };

  // ---- the card's parts, built once and refilled on each update ----
  const upd = h('span', { className: 'fupd' });
  const crumbs = h('nav', { className: 'fcrumbs', attrs: { 'aria-label': 'Where you are in the graph' } });
  const legend = h('div', { className: 'flegend', attrs: { 'aria-label': 'Model colours' } });
  // The legend says what the server's colour map says (config.flow.colours); blue is every other model.
  // Δ 2026-12-07 (T-0043, owner: "When I am clicking on a legend ... it should only show those legend options"): the model and
  // Blocked entries are buttons that pick what the graph and the agents list show; a second click clears, another switches.
  // The count rides in data-count and aria-label (drawn by CSS), so each entry's text stays its bare label. The drawing keys
  // (Pending step to Done) are spans and pick nothing.
  const KEY_MARK = { pending: 'mdot stagekey pend', skipped: 'mdot stagekey skip', rework: 'edgekey rework', clear: 'edgekey clear', done: 'mdot stagekey done' };
  const mark = (cls) => h('span', { className: cls, attrs: { 'aria-hidden': 'true' } });
  const isPicked = (e) => S.pick?.kind === e.kind && S.pick.value === e.value;
  const pickEntry = (e) => h('button', { className: 'lentry' + (isPicked(e) ? ' on' : ''), attrs: { type: 'button', 'aria-pressed': String(isPicked(e)), 'aria-label': `${e.label}, ${e.count} agents` },
    data: { legend: `${e.kind}:${e.value}`, count: e.count }, on: { click: () => pickLegend(e) } }, e.kind === 'model' ? dot(e.colour) : mark('mdot blockedkey'), e.label);
  const drawLegend = () => {
    legend.replaceChildren(...F.legendEntries(S.flow).map((e) => (e.kind === 'key' ? h('span', {}, mark(KEY_MARK[e.value]), e.label) : pickEntry(e))));
    legendBtn.textContent = S.pick ? `Legend: ${S.pick.label}` : 'Legend';
    if (S.pick) legendBtn.dataset.legendPicked = `${S.pick.kind}:${S.pick.value}`; else delete legendBtn.dataset.legendPicked;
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
  const empty = h('div', { className: 'fempty', text: 'No agent ran in the last hour.' }); empty.hidden = true;
  // Δ 2026-12-06 (T-0099, owner: "If we want to show it, it should be in the graph section, graph area, not outside of it"): the
  // legend and "Show past as active" (a colour option, F9) fold into a panel opened from a button at the stage's bottom left.
  // Closed on open; Esc and a click outside close it through the board's one overlay rule (Esc closes it before what is under it).
  // "Show past as active" (owner 12-04): off, anything not running now is grey; on, the old colours come back
  const pastToggle = h('input', { attrs: { type: 'checkbox' }, data: { pastActive: '' }, on: { change: () => rootEl.classList.toggle('pastlive', Boolean(pastToggle.checked)) } });
  pastToggle.checked = false;
  const legendPanel = h('div', { className: 'flegpanel', data: { legendPanel: '' }, attrs: { id: 'flegpanel', role: 'group', 'aria-label': 'Legend' } },
    legend, h('label', { className: 'fpast' }, pastToggle, h('span', { text: 'Show past as active' })));
  const setLegend = (open) => { legendPanel.hidden = !open; legendBtn.setAttribute('aria-expanded', String(open)); };
  const legendBtn = h('button', { className: 'flegbtn', text: 'Legend', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'flegpanel' }, data: { legendToggle: '' },
    on: { click: () => {
      if (!legendPanel.hidden) { if (overlay?.isOpen(legendPanel)) overlay.close(legendPanel); else setLegend(false); return; }
      setLegend(true); overlay?.open(legendPanel, { close: () => setLegend(false), anchor: legendBtn });
    } } });
  legendPanel.hidden = true;
  const stage = h('div', { className: 'fstage' }, svg, zoom, empty, legendBtn, legendPanel);

  const machineChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Agents on which machine' } });
  const repoChipsEl = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Agents of which repo' } });
  const agentRows = h('div', { className: 'frows' });
  const agentCount = h('span', { className: 'fcount' });
  const agentsBox = h('section', { className: 'fpanel fagents' },
    h('div', { className: 'fphead' }, h('h2', {}, 'Agents ', agentCount)),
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
  // ---- time window, window summary and graph search (owner 12-04) ----
  // The window list comes from the server (/api/flow windows); a native select closes on Esc and outside click.
  // Δ 2026-12-06 (T-0099, owner: "With an option of just keeping recent, where it only shows recent data which is active right
  // now"): Recent is the first option and the default; it is the old "Active now" (the server's default window, running agents
  // and their chains), a time window is the old "All" in that window (F7: one control, the Show chips went).
  const RECENT = 'recent';
  const windowSel = h('select', { className: 'fwinsel', attrs: { 'aria-label': 'What to show: recent, or a time window' }, data: { window: '' },
    on: { change: () => { S.recent = windowSel.value === RECENT; if (!S.recent) S.window = windowSel.value; refresh(); } } });
  const searchN = h('span', { className: 'fsearchn', attrs: { 'aria-live': 'polite' } });
  let typing = null;
  const searchBox = h('input', { className: 'fsearch', attrs: { type: 'search', placeholder: 'Search the graph', 'aria-label': 'Search the graph: name, task, ask, branch, ticket, model, machine' }, data: { search: '' },
    on: { input: () => { clearTimeout(typing); typing = setTimeout(() => { S.q = searchBox.value.trim(); refresh(); }, debounceMs); },
      keydown: (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault?.(); stepMatch(1); }
        else if (ev.key === 'Escape') { ev.stopPropagation?.(); clearTimeout(typing); searchBox.value = ''; if (S.q) { S.q = ''; refresh(); } }
      } } });
  searchBox.value = '';
  const winStrip = h('div', { className: 'fwin', attrs: { 'aria-label': 'What happened in this window' } });
  // T-0043 item 5 (owner: "There is this section saying 18 16 need you. What exactly is that? And it is not clickable"): what a
  // counter counted, listed in place under the summary row: agents open their panel, tickets theirs, a chain zooms in
  const countedEl = h('div', { className: 'fcounted', attrs: { id: 'fcounted', role: 'group', 'aria-label': 'What the counter counted' } }); countedEl.hidden = true;
  // Δ 2026-12-04 (Dev Desk round 4): one options bar, sticky, in labelled sections. Line 2: Summary, Graph (where you are).
  // Δ 2026-12-06 (T-0099, owner: "the whole window of 2 hours should be to the left side next to the show and find button"):
  // line 1 is Show (the one select), Machine (the QServer and Mac numbers, back in sight), Find, then the clock at the right end;
  // the Colours section left the bar for the graph's Legend panel.
  const sec = (key, label, ...kids) => h('div', { className: `ftsec fts-${key}`, data: { section: key } }, h('span', { className: 'ftlabel', text: label }), ...kids);
  // T-0043 (Q2, no help sentences): each filter group says what it filters in its title and aria-label only, never as page text
  const asGroup = (el, key, hint) => { el.dataset.filterGroup = key; el.setAttribute('title', hint); el.setAttribute('aria-label', hint); return el; };
  const machineSec = asGroup(sec('machines', 'Machine', machineChips), 'machine', 'Machine: only the agents on one machine');
  const repoSec = asGroup(sec('repo', 'Repo', repoChipsEl), 'repo', 'Repo: only the chains, agents and done tasks of one repo');
  const toolbar = h('div', { className: 'ftoolbar', attrs: { id: 'factbar' }, data: { optionsBar: '' } },
    h('div', { className: 'ftline' },
      asGroup(sec('show', 'Show', windowSel), 'show', 'Show: the agents running now, or every agent in a time window'),
      machineSec,
      asGroup(sec('find', 'Find', searchBox, searchN), 'find', 'Find: search the graph by name, task, ask, branch, ticket, model or machine'),
      sec('time', 'Refresh', upd)),
    h('div', { className: 'ftline ftline2' }, repoSec, sec('summary', 'Summary', winStrip, countedEl), sec('graph', 'Graph', crumbs)));
  const rootEl = h('div', { className: 'act' }, toolbar, err, stage, h('div', { className: 'fgrid2' }, agentsBox, tasksBox), cli);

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
      h('button', { className: 'crumb' + (i === parts.length - 1 ? ' here' : ''), text: p.label, attrs: { type: 'button', 'aria-current': i === parts.length - 1 ? 'location' : null },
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
    if (opens(n)) clickTimer = setTimeout(() => openNode(n), CLICK_MS);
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
    windowSel.replaceChildren(h('option', { value: RECENT, text: 'Recent (running now)' }), ...ws.map((w) => h('option', { value: w.key, text: w.label })));
    windowSel.value = S.recent ? RECENT : S.window ?? S.flow.window ?? '';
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
    S.layout = F.layoutFlow(F.narrowGraph(F.machineOnly(S.recent ? F.activeOnly(S.flow) : S.flow, S.agents, S.agentMachine), narrowArgs()));
    F.drawFlow(svg, S.layout, { document: doc, focus: S.focus, matches: matches() ? new Set(matches()) : null });
    empty.hidden = S.layout.nodes.length > 0;
    empty.textContent = S.recent ? 'No agent is running now.' : 'No agent ran in this window.';
    if (!S.touched) fit(); else setView(view());
  }
  const chip = (label, count, on, dataKey, value, click, colour = null) => h('button', { className: 'chip' + (on ? ' on' : ''), attrs: { type: 'button', 'aria-pressed': String(on) },
    data: { [dataKey]: value }, on: { click } }, colour ? dot(colour) : '', h('span', { text: label }), h('span', { className: 'n', text: String(count) }));
  function drawAgents() {
    const total = S.flow.summary?.counts; // every agent on record; the list itself is the newest few hundred
    // Δ 2026-12-06 (T-0099): the machine chips sit in the bar and filter the graph and the list together (F12)
    // T-0043: under a repo or legend pick each chip counts what the list can show; a machine with none left keeps its chip at 0
    const pool = narrowAgents(S.agents); const counted = F.machineBar(pool, { recent: S.recent });
    const perMachine = F.machineBar(S.agents, { recent: S.recent }).map((c) => (c.value == null ? c : { ...c, count: narrowed() ? counted.find((x) => x.value === c.value)?.count ?? 0 : c.count }));
    const mchips = perMachine.map((c) => (c.value == null ? { ...c, count: perMachine.reduce((n, x) => n + (x.value == null ? 0 : x.count), 0) } : c));
    machineChips.replaceChildren(...mchips.map((c) => chip(c.label, c.count, S.agentMachine === c.value, 'agentMachine', c.value ?? 'all', () => { S.agentMachine = c.value; redraw(); drawAgents(); })));
    machineSec.hidden = !mchips.length;
    const list = F.filterAgents(pool, S.recent ? 'active' : 'all', S.agentMachine).slice(0, 300);
    // the head counts every agent on record (the Show chips did that before T-0099); a machine filter counts its rows
    agentCount.textContent = String(S.agentMachine == null && !narrowed() ? total?.[S.recent ? 'active' : 'all'] ?? list.length : list.length);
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
      : [h('div', { className: 'fnone', text: S.recent ? 'No agent is running now.' : 'No agents here.' })]));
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

  // Q7: every view back to a fresh mount: legend pick, repo, machine, Show (Recent, the server's default window), Find, the
  // done-task filters, zoom and pan, crumbs, selection and the counter list. The Legend panel and "Show past as active" stay.
  function resetAll() {
    const refetch = S.repo != null || !S.recent || Boolean(S.q);
    clearTimeout(typing); searchBox.value = '';
    Object.assign(S, { pick: null, repo: null, agentMachine: null, recent: true, window: null, q: '', matchQ: '', matchIdx: 0, taskTicket: null, taskModel: null,
      focus: null, crumbs: [], touched: false, counted: null });
    drawAll(); drawCrumbs();
    if (refetch) refresh();
  }

  // ---- the side panel for one agent or done task ----
  let openSeq = 0; // the newest open wins: a slower answer to an earlier click is dropped
  async function openAgent(id, task = null) {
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
    panel.append(
      h('header', { className: 'phead' },
        h('div', { className: 'prow' }, dot(a.colour, a.state === 'active' ? 'live' : ''), h('span', { className: 'key', text: a.kind === 'lead' ? 'Lead agent' : 'Helper agent' }),
          badge(a.model, a.colour), h('span', { className: 'fstate' + (a.blocked ? ' warn' : ''), text: a.blocked ? 'Blocked' : a.state === 'active' ? 'Active' : 'Ended' }),
          h('button', { className: 'x', text: 'Close', attrs: { type: 'button' }, on: { click: () => overlay?.close(panel) } })),
        h('h3', { className: 'ptitle', text: a.name ?? a.id })),
      h('div', { className: 'pbody' },
        a.blocked ? sec('Blocked', h('div', { className: 'warn', text: a.blocked })) : '',
        sec('Doing now', h('div', { text: a.doing || (a.state === 'active' ? 'working' : 'ended') })),
        sec('Prompt it was given', a.prompt ? h('pre', { className: 'fprompt', text: a.prompt }) : h('div', { className: 'fnone', text: 'Not kept for this task.' }), a.prompt ? copy : ''),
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
    const show = () => panel.classList.add('open');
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
        const qs = new URLSearchParams(); if (!S.recent && S.window) qs.set('window', S.window); if (S.q) qs.set('q', S.q);
        const usageP = api('/api/flow/usage');
        const flow = await api(`/api/flow${qs.size ? '?' + qs : ''}`);
        const lq = new URLSearchParams(); if (flow.window) lq.set('window', flow.window); if (want != null) lq.set('repo', want);
        const tq = lq.size ? '?' + lq : '';
        const [agents, tasks, usage] = await Promise.all([api(`/api/flow/agents?state=all${lq.size ? '&' + lq : ''}`), api(`/api/flow/tasks${tq}`), usageP]);
        // the answers are kept as given, never changed: a 304 hands back the same kept object (condget.js, T-0099)
        // review refresh-inflight-stale-repo: lists asked for another repo pick never land; the pick now is asked again
        if (want !== S.repo) { again = true; Object.assign(S, { flow, usage }); } else Object.assign(S, { flow, agents, tasks, usage, at: now(), error: '' }); S.window ??= flow.window ?? null; err.textContent = '';
        if (S.agentMachine != null && !F.machineBar(S.agents).some((c) => c.value === S.agentMachine)) S.agentMachine = null; // its machine left the window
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
  const cancel = schedule(() => { if (mounted && isFocused() && doc.visibilityState !== 'hidden') refresh(); }, refreshMs);
  drawCrumbs();

  return {
    render(el) {
      if (rootEl.parentNode !== el) el.replaceChildren(rootEl);
      mounted = el; drawAll(); return refresh();
    },
    async mini(el) {
      try { if (S.repo != null || !S.at || now() - S.at > 5000) S.live = await api('/api/flow/agents?state=active'); else S.live = S.agents.filter((a) => a.state === 'active'); } catch { /* keep the last dots */ }
      drawMiniActivity(el, miniActivity((S.live ?? []).map((a) => ({ name: a.name, model: a.colour, state: a.state, blocked: a.blocked })), { classes: { orange: 'm-fable', green: 'm-opus' }, fallback: 'm-other' }));
    },
    refresh,
    destroy() { cancel(); clearTimeout(clickTimer); clearTimeout(wheelEnd); clearTimeout(typing); resized?.disconnect(); overlay?.forget(legendPanel); },
  };
}
