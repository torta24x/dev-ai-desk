// The Activity card: the live Flow view of agents on this machine, from GET /api/flow/* every 30 s while it is
// the focused card. Graph (flow.js), summary points, agents list (Active, Ended, All), done tasks (by ticket and by
// model), CLI-style panels (tasks per session, agents, usage) and a side panel per agent. All text goes in as textContent.
import * as F from './flow.js';
import { miniActivity, drawMiniActivity } from './dual.js';

const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
const CLICK_MS = 240; // a second click within this is a double click: zoom, not a panel

export function createActivity({ document: doc, api, openPanel, isFocused = () => true, now = () => Date.now(), schedule = every, refreshMs = 30000, overlay = globalThis.DeskOverlay, debounceMs = 250 }) {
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
    window: null, q: '', matchQ: '', matchIdx: 0, agentState: 'active', agentMachine: null, taskTicket: null, taskModel: null, focus: null, crumbs: [], view: null, touched: false, layout: null, panel: null };

  // ---- the card's parts, built once and refilled on each update ----
  const sum = h('div', { className: 'fsum', attrs: { 'aria-label': 'Summary', 'aria-live': 'polite' } });
  const upd = h('span', { className: 'fupd' });
  const crumbs = h('nav', { className: 'fcrumbs', attrs: { 'aria-label': 'Where you are in the graph' } });
  const legend = h('div', { className: 'flegend', attrs: { 'aria-label': 'Model colours' } });
  // The legend says what the server's colour map says (config.flow.colours); blue is every other model.
  const DEFAULT_LEGEND = [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }];
  const drawLegend = () => legend.replaceChildren(...(S.flow.legend ?? DEFAULT_LEGEND).map((l) => h('span', {}, dot(l.colour),
    l.models.length ? l.models.map((m) => String(m).charAt(0).toUpperCase() + String(m).slice(1)).join(', ') : 'Other models')),
    h('span', {}, h('span', { className: 'mdot blockedkey', attrs: { 'aria-hidden': 'true' } }), 'Blocked'));
  const svg = doc.createElementNS(F.SVG, 'svg'); svg.setAttribute('class', 'fgraph'); svg.setAttribute('role', 'group'); svg.setAttribute('tabindex', '0');
  const zoomBy = (f) => { const r = size(); setView(F.zoomAt(view(), f, r.w / 2, r.h / 2)); };
  const zoom = h('div', { className: 'fzoom' },
    h('button', { className: 'zbtn', attrs: { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in' }, on: { click: () => zoomBy(1.25) } }, h('span', { className: 'iplus', attrs: { 'aria-hidden': 'true' } })),
    h('button', { className: 'zbtn', attrs: { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out' }, on: { click: () => zoomBy(0.8) } }, h('span', { className: 'iminus', attrs: { 'aria-hidden': 'true' } })),
    h('button', { className: 'zbtn zfit', text: 'Fit', attrs: { type: 'button', 'aria-label': 'Fit the whole graph' }, on: { click: () => { S.crumbs = []; S.touched = false; fit(); drawCrumbs(); } } }));
  const hint = h('div', { className: 'fhint' }, ...[['Click', 'focus'], ['Double click', 'zoom in'], ['Right click', 'back out'], ['Ctrl + wheel', 'zoom'], ['Drag', 'move']]
    .map(([k, v]) => h('span', {}, h('b', { text: k }), ' ' + v)));
  const empty = h('div', { className: 'fempty', text: 'No agent ran in the last hour.' }); empty.hidden = true;
  const stage = h('div', { className: 'fstage' }, svg, zoom, empty);

  const agentChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Which agents to list' } });
  const machineChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Agents on which machine' } });
  const agentRows = h('div', { className: 'frows' });
  const agentCount = h('span', { className: 'fcount' });
  const agentsBox = h('section', { className: 'fpanel fagents' },
    h('div', { className: 'fphead' }, h('h2', {}, 'Agents ', agentCount), agentChips, machineChips),
    h('div', { className: 'frow fhdr', attrs: { 'aria-hidden': 'true' } }, h('span'), h('span', { text: 'Agent and what it is doing' }), h('span', { text: 'Model' }), h('span', { text: 'State' }), h('span', { text: 'Memory' })),
    agentRows);
  const ticketChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Done tasks by ticket' } });
  const modelChips = h('div', { className: 'fchips', attrs: { role: 'group', 'aria-label': 'Done tasks by model' } });
  const taskRows = h('div', { className: 'frows' });
  const taskCount = h('span', { className: 'fcount' });
  const tasksBox = h('section', { className: 'fpanel ftasks' },
    h('div', { className: 'fphead' }, h('h2', {}, 'Done tasks ', taskCount)),
    h('div', { className: 'ffilter' }, h('span', { className: 'flabel', text: 'Ticket' }), ticketChips),
    h('div', { className: 'ffilter' }, h('span', { className: 'flabel', text: 'Model' }), modelChips),
    h('div', { className: 'frow fhdr', attrs: { 'aria-hidden': 'true' } }, h('span'), h('span', { text: 'Task and result' }), h('span', { text: 'Model' }), h('span', { text: 'Finished' }), h('span', { text: 'Took' })),
    taskRows);
  const sessionsBody = h('div', { className: 'fcli' });
  const listBody = h('div', { className: 'fcli' });
  const usageBody = h('div', { className: 'fcli fusage' });
  const cli = h('div', { className: 'fgrid3' },
    h('section', { className: 'fpanel' }, h('h2', { text: 'Tasks per session' }), sessionsBody),
    h('section', { className: 'fpanel' }, h('h2', {}, 'Agents ', h('code', { text: '/list-agents' })), listBody),
    h('section', { className: 'fpanel' }, h('h2', {}, 'Usage ', h('code', { text: '/usage' })), usageBody));
  const err = h('div', { className: 'err', attrs: { role: 'status' } });
  // ---- time window, window summary and graph search (owner 12-04) ----
  // The window list comes from the server (/api/flow windows); a native select closes on Esc and outside click.
  const windowSel = h('select', { className: 'fwinsel', attrs: { 'aria-label': 'Time window' }, data: { window: '' }, on: { change: () => { S.window = windowSel.value; refresh(); } } });
  const searchN = h('span', { className: 'fsearchn', attrs: { 'aria-live': 'polite' } });
  let typing = null;
  const searchBox = h('input', { className: 'fsearch', attrs: { type: 'search', placeholder: 'Search the graph', 'aria-label': 'Search the graph: name, task, ask, branch, ticket, model, machine' }, data: { search: '' },
    on: { input: () => { clearTimeout(typing); typing = setTimeout(() => { S.q = searchBox.value.trim(); refresh(); }, debounceMs); },
      keydown: (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault?.(); stepMatch(1); }
        else if (ev.key === 'Escape') { ev.stopPropagation?.(); clearTimeout(typing); searchBox.value = ''; if (S.q) { S.q = ''; refresh(); } }
      } } });
  const winStrip = h('div', { className: 'fwin', attrs: { 'aria-label': 'What happened in this window' } });
  const top = h('div', { className: 'ftop' }, sum, h('div', { className: 'ftools' }, windowSel, searchBox, searchN), upd);
  const bar = h('div', { className: 'fbar' }, crumbs, hint, legend);
  const rootEl = h('div', { className: 'act' }, top, winStrip, err, bar, stage, h('div', { className: 'fgrid2' }, agentsBox, tasksBox), cli);

  // ---- camera ----
  const size = () => { const r = svg.getBoundingClientRect?.(); return { w: r?.width || 1000, h: r?.height || 460, left: r?.left ?? 0, top: r?.top ?? 0 }; };
  const view = () => S.view ?? { x: 0, y: 0, k: 1 };
  const setView = (v, touched = true) => { S.view = v; if (touched) S.touched = true; F.setCamera(svg, v); const cam = svg.querySelector?.('.fcam'); if (cam) cam.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; };
  const fit = () => {
    if (!S.layout) return;
    stage.style.setProperty?.('--stage-h', `${F.stageHeight(S.layout, size().w)}px`);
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
  function backOut() { if (S.crumbs.length) backTo(S.crumbs.length - 1); else { S.focus = null; S.touched = false; fit(); redraw(); } }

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
    if (n && (n.kind === 'lead' || n.kind === 'helper')) clickTimer = setTimeout(() => openAgent(n.agentId ?? n.id), CLICK_MS);
  });
  svg.addEventListener('dblclick', (ev) => { clearTimeout(clickTimer); const id = nodeOf(ev.target); if (id) zoomInto(id); else zoomBy(1.5); });
  svg.addEventListener('contextmenu', (ev) => { ev.preventDefault(); clearTimeout(clickTimer); backOut(); });
  svg.addEventListener('wheel', (ev) => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); const r = size(); setView(F.zoomAt(view(), ev.deltaY < 0 ? 1.12 : 1 / 1.12, (ev.clientX ?? 0) - r.left, (ev.clientY ?? 0) - r.top)); }, { passive: false });
  svg.addEventListener('keydown', (ev) => {
    const id = nodeOf(ev.target);
    if (ev.key === 'Enter' && id) { const n = nodeById(id); S.focus = id; redraw(); if (n?.kind === 'lead' || n?.kind === 'helper') openAgent(n.agentId ?? n.id); }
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
    if (!s) { winStrip.replaceChildren(); return; }
    const c = s.chains;
    const pt = (text, cls = '') => h('span', { className: 'fpt' + cls, text });
    winStrip.replaceChildren(
      h('span', { className: 'fwk', text: 'Chains' }), pt(`${c.started} started`), pt(`${c.done} done`), pt(`${c.failed} failed`, c.failed ? ' warn' : ''), pt(`${c.running} running`),
      h('span', { className: 'fwk', text: 'Agents' }), ...s.models.map((m) => h('span', { className: 'fpt' }, dot(m.colour), h('span', { text: F.modelLabel(m.model) + ' ' }), h('b', { text: String(m.count) }))),
      pt(`${s.tasksDone} tasks done`),
      ...(s.failures.length ? [h('span', { className: 'fwk', text: 'Failures' }), ...s.failures.map((f) => h('button', { className: 'ffail', attrs: { type: 'button', title: f.blocked ?? '' },
        data: { failure: f.id }, on: { click: () => openAgent(f.id) } }, h('b', { text: f.name ?? f.id }), h('span', { text: `: ${f.blocked ?? 'blocked'}` }), h('span', { className: 'fsub', text: ' ' + F.ago(f.last, now()) })))] : []));
  }

  // ---- drawing ----
  function redraw() {
    S.layout = F.layoutFlow(S.flow);
    F.drawFlow(svg, S.layout, { document: doc, focus: S.focus, matches: matches() ? new Set(matches()) : null });
    empty.hidden = S.layout.nodes.length > 0;
    if (!S.touched) fit(); else setView(view());
    const focus = S.focus ? S.flow.nodes.find((n) => n.id === S.focus) : null;
    const full = focus && (focus.kind === 'lead' || focus.kind === 'helper') ? { ...focus, blocked: S.agents.find((a) => a.id === focus.id)?.blocked ?? focus.blocked } : focus;
    sum.replaceChildren(...F.summaryPoints(S.flow.summary, full).map((p) => h('span', { className: 'fpt' + (p.warn ? ' warn' : '') },
      p.colour ? dot(p.colour) : '', h('span', { className: 'k', text: p.k }), h('b', { text: p.v }))));
  }
  const chip = (label, count, on, dataKey, value, click, colour = null) => h('button', { className: 'chip' + (on ? ' on' : ''), attrs: { type: 'button', 'aria-pressed': String(on) },
    data: { [dataKey]: value }, on: { click } }, colour ? dot(colour) : '', h('span', { text: label }), h('span', { className: 'n', text: String(count) }));
  function drawAgents() {
    const total = S.flow.summary?.counts; // every agent on record; the list itself is the newest few hundred
    agentChips.replaceChildren(...F.agentChips(S.agents).map((c) => chip(c.label, total?.[c.value] ?? c.count, S.agentState === c.value, 'agentChip', c.value, () => { S.agentState = c.value; drawAgents(); })));
    machineChips.replaceChildren(...(F.machineChips(S.agents).length > 2 ? F.machineChips(S.agents).map((c) => chip(c.label, c.count, S.agentMachine === c.value, 'agentMachine', c.value ?? 'all', () => { S.agentMachine = c.value; drawAgents(); })) : []));
    const list = F.filterAgents(S.agents, S.agentState, S.agentMachine);
    agentCount.textContent = String(list.length);
    agentRows.replaceChildren(...(list.length ? list.slice(0, 300).map((a) => h('button', { className: 'frow' + (a.blocked ? ' blocked' : ''), attrs: { type: 'button' }, data: { agentRow: a.id },
      on: { click: () => openAgent(a.id) } },
      dot(a.colour, a.state === 'active' ? 'live' : ''),
      h('span', { className: 'fname' }, h('b', { text: a.name ?? a.id }, h('span', { className: 'fmach' + (a.machine && a.machine !== 'qserver' ? ' other' : ''), text: F.machineLabel(a.machine) })), h('span', { className: 'fsub', text: a.blocked ? `Blocked: ${a.blocked}` : a.doing || (a.ticket ? a.ticket : '') })),
      badge(a.model, a.colour),
      h('span', { className: 'fstate' + (a.blocked ? ' warn' : ''), text: a.blocked ? 'Blocked' : a.state === 'active' ? 'Active' : 'Ended' }),
      h('span', { className: 'fmono', text: a.kind === 'helper' ? 'in session' : F.fmtMem(a.memKb) })))
      : [h('div', { className: 'fnone', text: S.agentState === 'active' ? 'No agent is running now.' : 'No agents here.' })]));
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
    const rows = F.sessionRows(S.agents, S.tasks).slice(0, 14);
    sessionsBody.replaceChildren(h('div', { className: 'ctable' },
      h('div', { className: 'crow chdr' }, ...['Session', 'Repo', 'Helpers', 'Live', 'Done', 'Started'].map((t) => h('span', { text: t }))),
      ...rows.map((r) => h('button', { className: 'crow', attrs: { type: 'button' }, on: { click: () => openAgent(r.id) } },
        h('span', { className: 'cname' }, dot(r.colour, r.active ? 'live' : ''), h('span', { text: r.name })), h('span', { text: r.repo }), h('span', { text: String(r.helpers) }),
        h('span', { className: r.active ? 'on' : '', text: String(r.active) }), h('span', { text: String(r.done) }), h('span', { text: Number.isFinite(r.started) ? F.ago(r.started, now()) : '' })))),
      rows.length ? '' : h('div', { className: 'fnone', text: 'No sessions seen yet.' }));
    const live = S.agents.filter((a) => a.state === 'active'); const recent = S.agents.filter((a) => a.state !== 'active').slice(0, Math.max(0, 10 - live.length));
    listBody.replaceChildren(h('div', { className: 'cline chdr', text: `${live.length} running, ${S.agents.length - live.length} ended` }),
      ...[...live, ...recent].map((a) => h('button', { className: 'cline', attrs: { type: 'button' }, on: { click: () => openAgent(a.id) } },
        h('span', { className: 'cstate ' + (a.blocked ? 'blocked' : a.state), attrs: { 'aria-hidden': 'true' } }),
        h('span', { className: 'cname', text: a.name ?? a.id }), h('span', { className: 'cmodel', text: F.modelLabel(a.model) }),
        h('span', { className: 'cdoing', text: a.blocked ? `blocked: ${a.blocked}` : a.doing ?? '' }), h('span', { className: 'cwhen', text: F.ago(a.last, now()) }))));
    const u = S.usage;
    if (!u) { usageBody.replaceChildren(h('div', { className: 'fnone', text: 'Loading usage.' })); return; }
    const models = Object.entries(u.byModel).sort((a, b) => b[1].total - a[1].total); const max = Math.max(1, ...models.map(([, t]) => t.total));
    const sources = Object.entries(u.bySource).sort((a, b) => b[1] - a[1]).slice(0, 6); const smax = Math.max(1, ...sources.map(([, n]) => n));
    const barRow = (label, n, of, colour, sub) => h('div', { className: 'ubar' }, h('span', { className: 'ulabel' }, colour ? dot(colour) : '', h('span', { text: label })),
      h('span', { className: 'utrack' }, h('i', { className: colour ? F.colourClass(colour) : '', style: `width:${Math.max(2, (n / of) * 100)}%` })), h('span', { className: 'unum', text: F.fmtTokens(n) }), sub ? h('span', { className: 'usub', text: sub }) : '');
    const colourOf = (m) => S.agents.find((a) => a.model === m)?.colour ?? 'blue';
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
    redraw(); drawLegend(); drawWindow(); drawSearch(); drawAgents(); drawTasks(); drawCli();
    upd.replaceChildren(h('span', { className: 'livedot', attrs: { 'aria-hidden': 'true' } }), `Updated ${S.at ? new Date(S.at).toLocaleTimeString() : 'not yet'}, every ${Math.round(refreshMs / 1000)} s`);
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
      try {
        const qs = new URLSearchParams(); if (S.window) qs.set('window', S.window); if (S.q) qs.set('q', S.q);
        const usageP = api('/api/flow/usage');
        const flow = await api(`/api/flow${qs.size ? '?' + qs : ''}`);
        const w = flow.window ? `window=${encodeURIComponent(flow.window)}` : '';
        const [agents, tasks, usage] = await Promise.all([api(`/api/flow/agents?state=all${w ? '&' + w : ''}`), api(`/api/flow/tasks${w ? '?' + w : ''}`), usageP]);
        Object.assign(S, { flow, agents, tasks, usage, at: now(), error: '' }); S.window ??= flow.window ?? null; err.textContent = '';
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
      try { if (!S.at || now() - S.at > 5000) S.live = await api('/api/flow/agents?state=active'); else S.live = S.agents.filter((a) => a.state === 'active'); } catch { /* keep the last dots */ }
      drawMiniActivity(el, miniActivity((S.live ?? []).map((a) => ({ name: a.name, model: a.colour, state: a.state, blocked: a.blocked })), { classes: { orange: 'm-fable', green: 'm-opus' }, fallback: 'm-other' }));
    },
    refresh,
    destroy() { cancel(); clearTimeout(clickTimer); clearTimeout(typing); resized?.disconnect(); },
  };
}
