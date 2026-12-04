// The Flow card's helpers: pure functions (layout, colours, chips and filters, camera, summary) and the SVG drawing.
// The graph comes from GET /api/flow; colours arrive as words (orange, green, blue) and become page classes here only.
export const SVG = 'http://www.w3.org/2000/svg';

// ---- colours and labels ----
const CLASS = { orange: 'm-fable', green: 'm-opus' };
export const colourClass = (c) => CLASS[c] ?? 'm-other';
export function modelLabel(model) {
  if (!model) return 'unknown';
  const m = /(fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(model);
  if (!m) return String(model).replace(/^claude-/, '');
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
}
export const fmtTokens = (n) => { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n); };
export const fmtMem = (kb) => (kb ? (kb >= 1024 * 1024 ? (kb / 1024 / 1024).toFixed(1) + ' GB' : Math.round(kb / 1024) + ' MB') : 'not read');
export function ago(ms, now = Date.now()) {
  if (ms == null) return '';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
}
export function took(ms) {
  if (ms == null) return '';
  const m = Math.round(ms / 60000);
  return m < 1 ? `${Math.max(1, Math.round(ms / 1000))} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const repoOf = (cwd) => (cwd ? String(cwd).split('/').filter(Boolean).pop() : '');

// ---- lists: agents (Active, Ended, All) and done tasks (by ticket and by model) ----
// machine: null for every machine; a row with no machine is from this one (QServer).
const machineOf = (a) => a.machine ?? 'qserver';
export const machineLabel = (m) => (!m || m === 'qserver' ? 'QServer' : m === 'mac' ? 'Mac' : String(m).charAt(0).toUpperCase() + String(m).slice(1));
export const filterAgents = (agents, state, machine = null) => agents.filter((a) => (state === 'all' || a.state === state) && (machine == null || machineOf(a) === machine));
export function machineChips(agents) {
  const n = new Map(); for (const a of agents) n.set(machineOf(a), (n.get(machineOf(a)) ?? 0) + 1);
  const order = (m) => (m === 'qserver' ? 0 : m === 'mac' ? 1 : 2);
  return [{ value: null, label: 'All', count: agents.length },
    ...[...n].sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b)).map(([value, count]) => ({ value, label: machineLabel(value), count }))];
}
export function agentChips(agents) {
  const n = (s) => filterAgents(agents, s).length;
  return [['active', 'Active'], ['ended', 'Ended'], ['all', 'All']].map(([value, label]) => ({ value, label, count: n(value) }));
}
export function taskChips(tasks) {
  const tickets = new Map(); let none = 0; const models = new Map();
  for (const t of tasks) {
    if (t.ticket) tickets.set(t.ticket, (tickets.get(t.ticket) ?? 0) + 1); else none++;
    const m = modelLabel(t.model); const had = models.get(m); models.set(m, { count: (had?.count ?? 0) + 1, colour: had?.colour ?? t.colour ?? null });
  }
  return {
    tickets: [{ value: null, label: 'All', count: tasks.length },
      ...[...tickets].sort(([a], [b]) => a.localeCompare(b)).map(([value, count]) => ({ value, label: value, count })),
      ...(none ? [{ value: '', label: 'No ticket', count: none }] : [])],
    models: [{ value: null, label: 'All', count: tasks.length, colour: null },
      ...[...models].sort(([a], [b]) => a.localeCompare(b)).map(([value, m]) => ({ value, label: value, count: m.count, colour: m.colour }))],
  };
}
// ticket: null for all, '' for tasks with no ticket; model: a model label as modelLabel gives it.
export function filterTasks(tasks, { ticket = null, model = null } = {}) {
  return tasks.filter((t) => (ticket == null || (ticket === '' ? !t.ticket : t.ticket === ticket)) && (model == null || modelLabel(t.model) === model))
    .sort((a, b) => (b.finished ?? 0) - (a.finished ?? 0));
}

// ---- the one summary row (owner 12-04): chains by outcome, agents running, per model, tasks done, tokens, need you ----
export function windowPoints(ws, s = {}) {
  if (!ws) return [];
  const c = ws.chains;
  return [{ k: 'chains started', v: String(c.started) }, { k: 'done', v: String(c.done) }, { k: 'failed', v: String(c.failed), warn: c.failed > 0 }, { k: 'running', v: String(c.running) },
    { k: 'agents running', v: String(s?.active ?? 0) }, ...ws.models.map((m) => ({ k: modelLabel(m.model), v: String(m.count), colour: m.colour })),
    { k: 'tasks done', v: String(ws.tasksDone) }, { k: 'tokens used', v: fmtTokens(s?.tokens) }, { k: 'need you', v: String(s?.needYou ?? 0), warn: (s?.needYou ?? 0) > 0 }];
}
const KIND_LABEL = { ask: 'owner asked', ticket: 'ticket', lead: 'lead agent', helper: 'helper agent', next: 'next' };

// ---- layout: one band per chain, one column per step ----
export const COLUMNS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];
const DIM = { nodeW: 220, nodeH: 58, colGap: 58, pitch: 72, top: 34, bandPad: 14, bandGap: 12, left: 16 };
const r1 = (n) => Math.round(n * 10) / 10;
export function layoutFlow(graph, dim = {}) {
  const D = { ...DIM, ...dim };
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = new Map(); const parents = new Map();
  for (const e of graph.edges) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); if (!parents.has(e.to)) parents.set(e.to, []); parents.get(e.to).push(e.from); }
  const placed = new Map(); const bands = []; let y = D.top; let maxCol = 5;
  // chains start at an owner ask; anything not reached from one (or caught in a loop) starts its own band
  const starts = () => [...graph.nodes.filter((n) => n.kind === 'ask'), ...graph.nodes.filter((n) => !parents.has(n.id)), ...graph.nodes.filter((n) => n.kind !== 'next')];
  const seen = new Set();
  for (const root of starts()) {
    if (seen.has(root.id)) continue;
    const members = []; let leaf = 0; const nexts = [];
    // depth-first from the ask: a leaf takes the next row; a parent sits in the middle of its children
    const walk = (id, depth) => {
      const n = byId.get(id); if (!n || seen.has(id)) return null;
      if (n.kind === 'next') { if (!nexts.includes(n)) nexts.push(n); return null; }
      seen.add(id);
      const col = n.kind === 'ask' ? 0 : n.kind === 'ticket' ? 1 : n.kind === 'lead' ? 2 : 2 + depth;
      const rows = (out.get(id) ?? []).map((k) => walk(k, n.kind === 'helper' ? depth + 1 : 1)).filter((r) => r != null);
      const row = rows.length ? (rows[0] + rows.at(-1)) / 2 : leaf++;
      members.push({ n, col, row }); if (col > 4) maxCol = Math.max(maxCol, col + 1);
      return row;
    };
    walk(root.id, 1);
    for (const n of nexts) { seen.add(n.id); const ps = (parents.get(n.id) ?? []).map((p) => members.find((m) => m.n.id === p)?.row).filter((r) => r != null);
      members.push({ n, col: 'next', row: ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 0 }); }
    const rows = Math.max(1, leaf);
    const h = rows * D.pitch - (D.pitch - D.nodeH) + D.bandPad * 2;
    bands.push({ id: root.id, label: root.ticket ?? root.label ?? root.id, y, h, members });
    y += h + D.bandGap;
  }
  // a step no chain uses (often HANDS OFF TO) takes no room
  const used = [...new Set(bands.flatMap((b) => b.members.map((m) => (m.col === 'next' ? maxCol : m.col))))].sort((a, b) => a - b);
  const slot = new Map(used.map((c, i) => [c, i]));
  const colX = (c) => D.left + (slot.get(c) ?? c) * (D.nodeW + D.colGap);
  const nodes = [];
  for (const b of bands) for (const { n, col, row } of b.members) {
    const c = col === 'next' ? maxCol : col;
    const p = { ...n, col: c, x: colX(c), y: r1(b.y + D.bandPad + row * D.pitch), w: D.nodeW, h: D.nodeH };
    placed.set(n.id, p); nodes.push(p);
  }
  const edges = graph.edges.filter((e) => placed.has(e.from) && placed.has(e.to)).map((e) => {
    const a = placed.get(e.from), b = placed.get(e.to);
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x - 6, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
    return { from: e.from, to: e.to, d: `M${r1(x1)} ${r1(y1)} C${r1(mx)} ${r1(y1)} ${r1(mx)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`, live: b.state === 'active' || a.state === 'active',
      label: edgeLabel(a, b), lx: r1(mx), ly: r1((y1 + y2) / 2 - 6) };
  });
  const width = (used.length ? colX(used.at(-1)) : D.left) + D.nodeW + D.left; const height = Math.max(y, D.top + D.nodeH);
  return { nodes, edges, bands: bands.map(({ members, ...b }) => b), columns: used.map((c) => ({ x: colX(c), label: c === maxCol ? COLUMNS[5] : COLUMNS[Math.min(c, 4)] })), width, height };
}
function edgeLabel(a, b) {
  if (a.kind === 'ticket' && b.kind === 'lead') return 'assigned';
  if (a.kind === 'lead' && b.kind === 'helper') return 'started';
  if (a.kind === 'helper' && b.kind === 'helper') return 'hands off';
  return '';
}

// ---- camera: screen = world * k + (x, y) ----
export const ZOOM = { min: 0.3, max: 3 };
const clamp = (k) => Math.min(ZOOM.max, Math.max(ZOOM.min, k));
export function zoomAt(v, factor, px, py) {
  const k = clamp(v.k * factor); const r = k / v.k;
  return { x: px - (px - v.x) * r, y: py - (py - v.y) * r, k };
}
export function focusOn(node, size, k) {
  const cx = node.x + node.w / 2, cy = node.y + node.h / 2;
  return { x: size.w / 2 - cx * k, y: size.h / 2 - cy * k, k };
}
// Δ 2026-12-04 (Dev Desk round 4): the owner's "scroll is becoming infinite" was the wheel panning the camera with no
// bound (16 000 px of empty grid after 40 notches). A pan keeps the graph within PAN_MARGIN of the stage edges.
export const PAN_MARGIN = 48;
export function clampView(v, layout, size, m = PAN_MARGIN) {
  if (!layout?.width || !layout?.height) return v;
  const axis = (p, content, stage) => Math.min(Math.max(0, stage - content) + m, Math.max(Math.min(0, stage - content) - m, p));
  return { x: axis(v.x, layout.width * v.k, size.w), y: axis(v.y, layout.height * v.k, size.h), k: v.k };
}
// "Active now" (owner 12-04): only running agents, with the ask, ticket and next steps of their chains. A window with
// nothing running keeps the newest chain (round 3: a quiet window shows the latest activity).
const AGENT = new Set(['lead', 'helper']);
export function activeOnly(graph) {
  let seeds = graph.nodes.filter((n) => AGENT.has(n.kind) && n.state === 'active');
  if (!seeds.length) seeds = graph.nodes.filter((n) => AGENT.has(n.kind) && n.newest);
  const byId = new Map(graph.nodes.map((n) => [n.id, n])); const keep = new Set(seeds.map((n) => n.id));
  const todo = [...keep];
  while (todo.length) { // the chain's non-agent steps (ask, ticket, next) joined to a kept agent
    const id = todo.pop();
    for (const e of graph.edges) {
      const other = e.from === id ? e.to : e.to === id ? e.from : null; const n = other && byId.get(other);
      if (n && !AGENT.has(n.kind) && !keep.has(n.id)) { keep.add(n.id); todo.push(n.id); }
    }
  }
  return { ...graph, nodes: graph.nodes.filter((n) => keep.has(n.id)), edges: graph.edges.filter((e) => keep.has(e.from) && keep.has(e.to)) };
}
// Fit to the width only, never above full size, so text stays readable; a taller graph scrolls inside the stage (wheel).
export function fitView(layout, size) {
  if (!layout.width || !layout.height) return { x: 0, y: 0, k: 1 };
  const k = clamp(Math.min(1, size.w / layout.width));
  return { x: Math.max(0, (size.w - layout.width * k) / 2), y: 0, k };
}

// ---- drawing: SVG built here, kept by node id so a redraw moves and recolours instead of flashing ----
const fit = (s, w, px = 7) => { const n = Math.max(4, Math.floor((w - 20) / px)); s = String(s ?? ''); return s.length > n ? s.slice(0, n - 3).trimEnd() + '...' : s; };
function mk(doc, tag, attrs = {}, text) {
  const n = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  if (text != null) n.textContent = text;
  return n;
}
function layer(svg, doc, cls) {
  let g = svg.querySelector?.(`.${cls}`);
  if (!g) { g = mk(doc, 'g', { class: cls }); (svg.querySelector?.('.fcam') ?? svg).append(g); }
  return g;
}
function nodeClass(n) {
  const agent = n.kind === 'lead' || n.kind === 'helper';
  return ['fnode', `k-${n.kind}`, agent ? colourClass(n.colour) : '', n.state === 'active' ? 'active' : agent ? 'ended' : '', n.blocked ? 'blocked' : '', n.newest ? 'newest' : ''].filter(Boolean).join(' ');
}
function nodeBody(doc, n) {
  const agent = n.kind === 'lead' || n.kind === 'helper';
  const kids = [mk(doc, 'rect', { class: 'fbox', width: n.w, height: n.h, rx: 9 })];
  // the bottom row: the step in words, or BLOCKED with a drawn warning sign (the non-colour cue besides the red dashed border)
  const bottom = (word, x) => (n.blocked
    ? [mk(doc, 'path', { class: 'fwarn', d: `M${x} ${n.h - 6} l7 -12 l7 12 z` }), mk(doc, 'path', { class: 'fwarnmark', d: `M${x + 7} ${n.h - 14} v4 M${x + 7} ${n.h - 8.5} v0.5` }),
      mk(doc, 'text', { class: 'fblocked', x: x + 19, y: n.h - 7 }, 'BLOCKED')]
    : word ? [mk(doc, 'text', { class: 'ft3', x, y: n.h - 8 }, word)] : []);
  if (agent) {
    kids.push(mk(doc, 'rect', { class: 'fstrip', width: 5, height: n.h, rx: 2 }));
    const label = modelLabel(n.model); const bw = Math.max(44, label.length * 7 + 14);
    kids.push(mk(doc, 'text', { class: 'ft1', x: 14, y: 19 }, fit(n.label, n.w - 4, 7.6)));
    kids.push(mk(doc, 'text', { class: 'ft2', x: 14, y: 34 }, fit(n.doing || (n.state === 'active' ? 'working' : 'ended'), n.w - 4, 7.3)));
    kids.push(mk(doc, 'rect', { class: 'badge', x: n.w - bw - 8, y: n.h - 21, width: bw, height: 16, rx: 8 }));
    kids.push(mk(doc, 'text', { class: 'badgetext', x: n.w - 8 - bw / 2, y: n.h - 9, 'text-anchor': 'middle' }, label));
    if (n.state === 'active') kids.push(mk(doc, 'circle', { class: 'flive', cx: n.w - bw - 18, cy: n.h - 13, r: 4 }));
    kids.push(...bottom(n.kind === 'lead' ? 'LEAD' : 'HELPER', 14));
  } else {
    kids.push(mk(doc, 'text', { class: 'ft3', x: 12, y: 17 }, KIND_LABEL[n.kind]?.toUpperCase() ?? ''));
    kids.push(mk(doc, 'text', { class: 'ft1', x: 12, y: 34 }, fit(n.label, n.w, 7.6)));
    kids.push(...bottom('', 12));
  }
  return kids;
}
// matches: node ids a search found (null when no search): they get .match, the rest .dim.
export function drawFlow(svg, layout, { document: doc = svg.ownerDocument, focus = null, matches = null } = {}) {
  if (!svg.querySelector?.('defs')) {
    const defs = mk(doc, 'defs');
    const m = mk(doc, 'marker', { id: 'flow-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    m.append(mk(doc, 'path', { class: 'farrow', d: 'M0 0 L10 5 L0 10 z' }));
    defs.append(m); svg.append(defs, mk(doc, 'g', { class: 'fcam' }));
  }
  const bands = layer(svg, doc, 'fbands'), heads = layer(svg, doc, 'fheads'), edges = layer(svg, doc, 'fedges'), nodes = layer(svg, doc, 'fnodes');
  bands.replaceChildren(...layout.bands.flatMap((b) => [mk(doc, 'rect', { class: 'fband', x: 4, y: b.y, width: layout.width - 8, height: b.h, rx: 12 }),
    mk(doc, 'text', { class: 'fbandlabel', x: 12, y: b.y + b.h - 6 }, '')]));
  heads.replaceChildren(...layout.columns.map((c) => mk(doc, 'text', { class: 'fcolhead', x: c.x + 2, y: 20 }, c.label)));
  edges.replaceChildren(...layout.edges.flatMap((e) => {
    const p = mk(doc, 'path', { class: 'fedge' + (e.live ? ' live' : ''), d: e.d, 'marker-end': 'url(#flow-arrow)' }); p.dataset.edge = `${e.from}>${e.to}`;
    return e.label ? [p, mk(doc, 'text', { class: 'felabel', x: e.lx, y: e.ly, 'text-anchor': 'middle' }, e.label)] : [p];
  }));
  const keep = new Map(Array.from(nodes.children, (g) => [g.dataset.node, g]));
  const next = layout.nodes.map((n) => {
    let g = keep.get(n.id); keep.delete(n.id);
    if (!g) { g = mk(doc, 'g'); g.dataset.node = n.id; g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); }
    g.setAttribute('class', nodeClass(n) + (focus === n.id ? ' focus' : '') + (matches ? (matches.has(n.id) ? ' match' : ' dim') : ''));
    g.setAttribute('aria-label', `${KIND_LABEL[n.kind] ?? n.kind}: ${n.label ?? ''}${n.blocked ? ', blocked' : ''}`);
    g.setAttribute('transform', `translate(${n.x} ${n.y})`);
    g.style.transform = `translate(${n.x}px, ${n.y}px)`;
    // rebuilt only when what it shows changed, so a click or focus never swaps the element under the pointer
    const sig = JSON.stringify([n.kind, n.label, n.doing, n.model, n.state, Boolean(n.blocked), n.w, n.h]);
    if (g.dataset.sig !== sig) { g.dataset.sig = sig; g.replaceChildren(...nodeBody(doc, n)); }
    return g;
  });
  for (const g of keep.values()) g.remove();
  for (const g of next) if (g.parentNode !== nodes) nodes.append(g);
  svg.setAttribute('aria-label', `Flow graph, ${layout.nodes.length} steps in ${layout.bands.length} chains`);
  return layout;
}
export function setCamera(svg, v) {
  const cam = svg.querySelector?.('.fcam'); if (cam) cam.setAttribute('transform', `translate(${r1(v.x)} ${r1(v.y)}) scale(${Math.round(v.k * 1000) / 1000})`);
}
