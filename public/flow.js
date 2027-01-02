// The Flow card's helpers: pure functions (layout, colours, chips and filters, camera, summary) and the SVG drawing.
// The graph comes from GET /api/flow; colours arrive as words (orange, green, blue) and become page classes here only.
export const SVG = 'http://www.w3.org/2000/svg';
import * as CF from './chainflow.js'; // Δ 2026-12-12 (T-0119): chain-flow words and flags
import { kindOf, outline, SHAPES, textBox, marks, shapeOf, iconOf, ICON_VIEW } from './flowshapes.js'; // Δ 2026-12-13 (T-0121): the one catalog of step shapes

// ---- colours and labels ----
const CLASS = { orange: 'm-fable', green: 'm-opus', purple: 'm-haiku' }; // Δ 2026-12-12 (T-0119): Haiku colour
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
// machine: null for every machine; a row with no machine is from this one.
// T-0425: what the machines are called comes with the board answer (config.site); the page keeps it in DeskSite. Before the first board: the plain words.
const HERE = { id: 'local', label: 'This machine' };
const siteNow = () => { const s = globalThis.DeskSite; return { here: s?.machine?.id ? s.machine : HERE, others: Array.isArray(s?.machines) ? s.machines : [] }; };
export const isHere = (m) => !m || m === siteNow().here.id;
const machineOf = (a) => a.machine ?? siteNow().here.id;
export const machineLabel = (m) => { const { here, others } = siteNow(); return isHere(m) ? here.label : others.find((x) => x.id === m)?.label ?? String(m).charAt(0).toUpperCase() + String(m).slice(1); };
export const filterAgents = (agents, state, machine = null) => agents.filter((a) => (state === 'all' || a.state === state) && (machine == null || machineOf(a) === machine));
// Δ 2026-12-19 (T-0143): machines = GET /api/flow's machines block ({ name, seenAt, stale }): a machine that reports in keeps
// its chip with no agents, and its label adds "last seen" when its file is older than 3 min.
export function machineChips(agents, machines = [], now = Date.now()) {
  const n = new Map(); for (const a of agents) n.set(machineOf(a), (n.get(machineOf(a)) ?? 0) + 1);
  const seen = new Map((Array.isArray(machines) ? machines : []).map((m) => [m.name, m]));
  for (const m of seen.keys()) if (!n.has(m)) n.set(m, 0);
  // this machine first, then the others as the desk lists them, then the rest by name
  const { others } = siteNow(), order = (m) => (isHere(m) ? -1 : others.findIndex((x) => x.id === m) + 1 || Infinity);
  const label = (m) => (seen.get(m)?.stale ? `${machineLabel(m)}, last seen ${ago(seen.get(m).seenAt, now)}` : machineLabel(m));
  return [{ value: null, label: 'All', count: agents.length },
    ...[...n].sort(([a], [b]) => (order(a) === order(b) ? 0 : order(a) - order(b)) || a.localeCompare(b)).map(([value, count]) => ({ value, label: label(value), count }))];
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

const KIND_LABEL = { ask: 'owner asked', ticket: 'ticket', lead: 'lead agent', helper: 'helper agent', next: 'next', fold: 'folded rounds', stage: 'chain step' };

// ---- layout: one band per chain, one column per step ----
export const COLUMNS = CF.COLUMN_WORDS; // Δ 2026-12-15 (T-0126): the column words live in chainflow.js only
// Δ 2026-12-04 (Dev Desk prompt loop): a ticket's fable-chain agents (node.loop = {role, round}) sit in their own stage
// between the lead and the helpers: plan, check and context cards one row per round, then build and test, test runs and
// the review. Columns are numbers so a chain without a loop keeps exactly the columns it had.
// Δ 2026-12-05 (T-0097, owner: "a final agent that consolidates all of them"): test has its own column, then the final
// review and Done after the review; a rework sits back in the build column on a new row.
const LOOP_COL = { rewrite: 2.1, fold: 2.25, plan: 2.25, check: 2.5, context: 2.75, build: 3, rework: 3, test: 3.2, run: 3.4, review: 3.7, final: 3.8, done: 3.9 };
const MODULE_ROW = new Set(['build', 'test', 'run']); // a module's build, test and run share one row
const modNum = (m) => Number(String(m).slice(1));
const CARD = new Set(['plan', 'check', 'context', 'fold']);
const LOOP_STEP = 1.5; // rows between rounds: room for a back arrow and its verdict
export const LOOP_SHOWN = 4; // rounds shown in full; earlier ones fold into one card with a count
const isLoop = (n) => Boolean(n?.loop) || n?.kind === 'fold';
// Δ 2026-12-15 (T-0132, from T-0113): a folded group card is laid out as the kind of its first member (group.as)
const layKind = (n) => (n?.kind === 'group' ? n.group?.as : n?.kind);
export function foldLoops(graph) {
  const byT = new Map(); const folded = new Set(graph.nodes.filter((n) => n.kind === 'fold').map((n) => n.ticket)); // Δ 2026-12-15 (T-0132): idempotent
  for (const n of graph.nodes) if (n.loop && CARD.has(n.loop.role) && !folded.has(n.ticket)) { if (!byT.has(n.ticket)) byT.set(n.ticket, []); byT.get(n.ticket).push(n); }
  const hide = new Map(); const folds = [];
  for (const [t, cards] of byT) {
    const rounds = [...new Set(cards.map((n) => n.loop.round))].sort((a, b) => a - b);
    if (rounds.length <= LOOP_SHOWN) continue;
    const count = rounds.length - LOOP_SHOWN; const cut = rounds[count - 1]; const id = `fold:${t}`;
    folds.push({ id, kind: 'fold', ticket: t, label: `${count} earlier rounds`, loop: { role: 'fold', round: cut } });
    for (const n of cards) if (n.loop.round <= cut) hide.set(n.id, id);
  }
  if (!hide.size) return graph;
  const seen = new Set(); const edges = [];
  for (const e of graph.edges) {
    const from = hide.get(e.from) ?? e.from, to = hide.get(e.to) ?? e.to; const k = `${from}>${to}`;
    if (from === to || seen.has(k)) continue;
    seen.add(k); edges.push({ ...e, from, to });
  }
  return { ...graph, nodes: [...graph.nodes.filter((n) => !hide.has(n.id)), ...folds], edges };
}
// Δ 2026-12-06 (T-0097 rework r1, final review 2 and 6): the cards after the prompt loop (build, test, run, review, final,
// rework, Done), each with its row. Segment 1 is everything up to the first final; segment k+1 opens with rework rk.
// A run joins a rework's segment only through its incoming rework>run edge: red-loop runs and rework runs share the run r
// counter, so a pre-final red-loop run r2 is not a rework run. parents: card id -> ids of the cards with an edge into it.
// Δ 2026-12-06 (T-0097 rework r2, final review 2 fix 1): a rerun links to the run before it, not to the rework, so a run
// takes the highest segment found up its rework and run parents (runSegment).
function segmentOf(post, parents) {
  const byId = new Map(post.map((x) => [x.id, x]));
  const reworks = new Set(post.filter((x) => x.loop.role === 'rework').map((x) => x.loop.round));
  return (x) => {
    const { role, round } = x.loop;
    if (role === 'rework') return round + 1;
    if (role === 'run') return runSegment(x, parents, byId);
    return role === 'final' && round > 1 && reworks.has(round - 1) ? round : 1;
  };
}
// a run's segment: rework rk parent -> k+1; a run parent (rerun link) -> that run's segment, walked up; else 1
function runSegment(x, parents, byId, seen = new Set([x.id])) {
  let seg = 1;
  for (const p of (parents.get(x.id) ?? []).map((id) => byId.get(id))) {
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.loop.role === 'rework') seg = Math.max(seg, p.loop.round + 1);
    else if (p.loop.role === 'run') seg = Math.max(seg, runSegment(p, parents, byId, seen));
  }
  return seg;
}
// segment 1: module rows first (W1, W2, ...), each as tall as its fullest column; untagged cards stack below them
function placeSegmentOne(cards, base) {
  const tagged = (x) => MODULE_ROW.has(x.loop.role) && x.loop.module;
  const mods = [...new Set(cards.filter(tagged).map((x) => x.loop.module))].sort((a, b) => modNum(a) - modNum(b));
  const modStart = new Map(); let slots = 0;
  for (const m of mods) {
    const per = new Map();
    for (const x of cards) if (MODULE_ROW.has(x.loop.role) && x.loop.module === m) per.set(x.loop.role, (per.get(x.loop.role) ?? 0) + 1);
    modStart.set(m, slots); slots += Math.max(...per.values());
  }
  const count = new Map(); const next = (k) => { const i = count.get(k) ?? 0; count.set(k, i + 1); return i; };
  return cards.map((x) => {
    const col = LOOP_COL[x.loop.role];
    const i = MODULE_ROW.has(x.loop.role) && modStart.has(x.loop.module) ? modStart.get(x.loop.module) + next(`${x.loop.module}|${col}`)
      : (MODULE_ROW.has(x.loop.role) ? slots : 0) + next(`|${col}`);
    return { x, row: base + i * LOOP_STEP };
  });
}
// a rework segment: a new row below every earlier card; its cards stack per column from there
function placeReworkRows(cards, top) {
  const count = new Map();
  return cards.map((x) => { const col = LOOP_COL[x.loop.role]; const i = count.get(col) ?? 0; count.set(col, i + 1); return { x, row: top + i * LOOP_STEP }; });
}
function placePostCards(post, base, bottom, parents) {
  const segOf = segmentOf(post, parents);
  const inSeg = (s) => post.filter((x) => x.loop.role !== 'done' && segOf(x) === s);
  const placed = placeSegmentOne(inSeg(1), base);
  const low = () => Math.max(bottom, ...placed.map((p) => p.row));
  for (const s of [...new Set(post.map(segOf))].filter((s) => s > 1).sort((a, b) => a - b)) placed.push(...placeReworkRows(inSeg(s), low() + LOOP_STEP));
  // Done sits on the row of the newest final (highest round), else where the post cards start
  const newest = placed.filter((p) => p.x.loop.role === 'final').reduce((a, p) => (!a || (p.x.loop.round ?? 1) >= (a.x.loop.round ?? 1) ? p : a), null);
  for (const x of post.filter((y) => y.loop.role === 'done')) placed.push({ x, row: newest?.row ?? base });
  return placed;
}
// Δ 2026-12-05 (T-0092 "bigger cards"): cards 256 x 76 (were 220 x 58) so three rows of larger text fit
const DIM = { nodeW: 256, nodeH: 76, colGap: 60, pitch: 94, top: 38, bandPad: 16, bandGap: 14, left: 16, stripH: 34, stripLine: 18 }; // T-0007: stripH: a band's row of steps; stripLine: the reason under it
const r1 = (n) => Math.round(n * 10) / 10;
export function layoutFlow(graph, dim = {}) {
  const D = { ...DIM, ...dim };
  const given = graph; // Δ 2026-12-15 (T-0132): drawFlow folds groups from the graph as it came, so the layout keeps it (hidden)
  graph = foldLoops(graph);
  const loopsOf = new Map(); const loopDone = new Set();
  for (const n of graph.nodes) if (isLoop(n)) { if (!loopsOf.has(n.ticket)) loopsOf.set(n.ticket, []); loopsOf.get(n.ticket).push(n); }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = new Map(); const parents = new Map();
  for (const e of graph.edges) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); if (!parents.has(e.to)) parents.set(e.to, []); parents.get(e.to).push(e.from); }
  const placed = new Map(); const bands = []; let y = D.top; let maxCol = 5;
  // chains start at an owner ask; anything not reached from one (or caught in a loop) starts its own band
  const starts = () => [...graph.nodes.filter((n) => layKind(n) === 'ask'), ...graph.nodes.filter((n) => !parents.has(n.id)), ...graph.nodes.filter((n) => layKind(n) !== 'next')];
  const seen = new Set();
  for (const root of starts()) {
    if (seen.has(root.id)) continue;
    const members = []; let leaf = 0; const nexts = [];
    // depth-first from the ask: a leaf takes the next row; a parent sits in the middle of its children
    // a ticket's whole loop is placed at once, when the walk first reaches one of its agents
    const placeLoop = (n) => {
      loopDone.add(n.ticket); const all = loopsOf.get(n.ticket) ?? [n];
      const rewrites = all.filter((x) => x.loop.role === 'rewrite'); // Δ 2026-12-13 (T-0121): the rewrite disk sits before plan r1
      const cards = all.filter((x) => CARD.has(x.loop.role)); const post = all.filter((x) => !CARD.has(x.loop.role) && x.loop.role !== 'rewrite');
      const rounds = [...new Set(cards.map((x) => x.loop.round))].sort((a, b) => a - b);
      const start = leaf; const rowOf = (r) => start + rounds.indexOf(r) * LOOP_STEP;
      for (const x of cards) { seen.add(x.id); members.push({ n: x, col: LOOP_COL[x.loop.role], row: rowOf(x.loop.round) }); }
      for (const x of rewrites) { seen.add(x.id); members.push({ n: x, col: LOOP_COL.rewrite, row: rounds.length ? rowOf(rounds[0]) : start }); }
      const ready = graph.edges.find((e) => e.loop === 'ready' && cards.some((c) => c.id === e.from));
      const base = ready ? rowOf(byId.get(ready.from).loop.round) : rounds.length ? rowOf(rounds.at(-1)) : start;
      let bottom = rounds.length ? rowOf(rounds.at(-1)) : start;
      const put = (x, row) => { seen.add(x.id); members.push({ n: x, col: LOOP_COL[x.loop.role], row }); bottom = Math.max(bottom, row); };
      for (const { x, row } of placePostCards(post, base, bottom, parents)) put(x, row);
      leaf = bottom + 1;
      for (const x of all) for (const k of out.get(x.id) ?? []) if (!isLoop(byId.get(k))) walk(k, 2); // plain helpers under a loop agent, and next
      return (start + bottom) / 2;
    };
    const walk = (id, depth) => {
      const n = byId.get(id); if (!n || seen.has(id)) return null;
      const kind = layKind(n);
      if (kind === 'next') { if (!nexts.includes(n)) nexts.push(n); return null; }
      if (isLoop(n)) return loopDone.has(n.ticket) ? null : placeLoop(n);
      seen.add(id);
      const col = kind === 'ask' ? 0 : kind === 'ticket' ? 1 : kind === 'lead' ? 2 : 2 + depth;
      const rows = (out.get(id) ?? []).map((k) => walk(k, kind === 'helper' ? depth + 1 : 1)).filter((r) => r != null);
      const row = rows.length ? (rows[0] + rows.at(-1)) / 2 : leaf++;
      members.push({ n, col, row }); if (col > 4) maxCol = Math.max(maxCol, col + 1);
      return row;
    };
    walk(root.id, 1);
    for (const n of nexts) { seen.add(n.id); const ps = (parents.get(n.id) ?? []).map((p) => members.find((m) => m.n.id === p)?.row).filter((r) => r != null);
      members.push({ n, col: 'next', row: ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 0 }); }
    const rows = Math.max(1, leaf);
    const h = rows * D.pitch - (D.pitch - D.nodeH) + D.bandPad * 2;
    // T-0007: the steps of a ticket stand at the foot of its band, under the free gutter that edges may use; a blocked one has its reason on a second line
    const strip = root.strip ? { x: D.left, y: r1(y + h), lines: root.strip.reason ? 2 : 1 } : null, more = strip ? D.stripH + (strip.lines - 1) * D.stripLine : 0;
    bands.push({ id: root.id, label: root.ticket ?? root.label ?? root.id, y, h: h + more, members, ...(strip ? { strip, steps: root.strip } : {}) });
    y += h + more + D.bandGap;
  }
  // a step no chain uses (often HANDS OFF TO) takes no room
  const used = [...new Set(bands.flatMap((b) => b.members.map((m) => (m.col === 'next' ? maxCol : m.col))))].sort((a, b) => a - b);
  const helperCol3 = bands.some((b) => b.members.some((m) => m.col === 3 && !isLoop(m.n))); // a plain helper shares column 3
  const buildCol3 = bands.some((b) => b.members.some((m) => m.col === 3 && isLoop(m.n))); // a loop build or rework card sits in column 3
  const slot = new Map(used.map((c, i) => [c, i]));
  const isDisk = (n) => kindOf(n) === 'rewrite'; // Δ 2026-12-13 (T-0121): a column of disks only is disk-wide
  const colW = new Map();
  for (const b of bands) for (const { n, col } of b.members) { const c = col === 'next' ? maxCol : col; colW.set(c, (colW.get(c) ?? true) && isDisk(n)); }
  const wOf = (c) => (colW.get(c) === true ? SHAPES.rewrite.size : D.nodeW);
  const xs = new Map(); let cx = D.left;
  for (const c of used) { xs.set(c, cx); cx += wOf(c) + D.colGap; }
  const colX = (c) => xs.get(c) ?? D.left + c * (D.nodeW + D.colGap);
  const nodes = [];
  for (const b of bands) for (const { n, col, row } of b.members) {
    const c = col === 'next' ? maxCol : col;
    const disk = isDisk(n); const size = SHAPES.rewrite.size;
    const p = { ...n, col: c, x: colX(c), y: r1(b.y + D.bandPad + row * D.pitch + (disk ? (D.nodeH - size) / 2 : 0)), w: disk ? size : D.nodeW, h: disk ? size : D.nodeH };
    placed.set(n.id, p); nodes.push(p);
  }
  const edges = graph.edges.filter((e) => placed.has(e.from) && placed.has(e.to)).map((e) => {
    const a = placed.get(e.from), b = placed.get(e.to);
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x - 6, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
    return loopEdge({ from: e.from, to: e.to, d: `M${r1(x1)} ${r1(y1)} C${r1(mx)} ${r1(y1)} ${r1(mx)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`, live: b.state === 'active' || a.state === 'active',
      label: edgeLabel(a, b), lx: r1(mx), ly: r1((y1 + y2) / 2 - 6) }, e, a, b);
  });
  routeAroundCards(edges, nodes, bands, D);
  const width = (used.length ? colX(used.at(-1)) + wOf(used.at(-1)) : D.left + D.nodeW) + D.left; const height = Math.max(y, D.top + D.nodeH);
  const heads = CF.columnHeads(graph); // Δ 2026-12-15 (T-0126): the ONE source of column heads (flow words from chainflow.js)
  const label = (c) => (c === maxCol ? heads.next : c === 3 && buildCol3 ? (helperCol3 ? `${heads.build} + HELPERS` : heads.build) : heads[c] ?? heads[Math.min(c, 4)]);
  for (const b of bands) if (b.strip) b.strip.w = Math.max(120, r1(width - 2 * D.left));
  const layout = { nodes, edges, bands: bands.map(({ members, ...b }) => b), columns: used.map((c) => ({ x: colX(c), label: label(c) })), width, height };
  Object.defineProperty(layout, 'source', { value: { graph: given, dim }, enumerable: false, writable: true, configurable: true });
  return layout;
}
// A loop step: its verdict as the label; a back arrow (or any step that goes left) curves under or over the cards.
function loopEdge(e, src, a, b) {
  if (!src.loop) return e;
  const loop = src.loop;
  const out = { ...e, loop, label: src.label ?? (layKind(a) === 'lead' ? e.label : ''), ...(src.note ? { note: src.note } : {}), ...(src.stage ? { stage: src.stage } : {}) }; // stage: T-0094
  const right = b.x >= a.x + a.w;
  if (loop === 'ready') return { ...out, lx: r1(a.x + a.w + 6), ly: r1(a.y + a.h / 2 - 7), anchor: 'start' };
  if (right && loop !== 'back') return out;
  const x1 = a.x + a.w / 2, x2 = b.x + b.w / 2;
  if (b.y > a.y + a.h / 2) { // down to a later round: bottom of one card to the top of the other
    const y1 = a.y + a.h, y2 = b.y - 6, dy = Math.max(18, (y2 - y1) / 2);
    return { ...out, d: `M${r1(x1)} ${r1(y1)} C${r1(x1)} ${r1(y1 + dy)} ${r1(x2)} ${r1(y2 - dy)} ${r1(x2)} ${r1(y2)}`, lx: r1((x1 + x2) / 2), ly: r1((y1 + y2) / 2 + 4) };
  }
  const top = Math.min(a.y, b.y) - 34; // the same row or above: an arc over the top
  return { ...out, d: `M${r1(x1)} ${r1(a.y)} C${r1(x1)} ${r1(top)} ${r1(x2)} ${r1(top)} ${r1(x2)} ${r1(b.y - 6)}`, lx: r1((x1 + x2) / 2), ly: r1(top + 6) };
}
// Δ 2026-12-05 (T-0097 r4, shot B-right): edges are drawn under the cards, so an arrow through a card is hidden there and
// reads as starting from that card. Two routes go round the cards along the free gutter between rows:
// - final to rework (edge.loop rework): down from the final, left along the gutter above the rework row, down the gap
//   between BUILD and TEST, into the rework card's right edge; the label sits on the gutter segment.
// - a forward edge that skips a column (a ready to a test card) or whose curve would pass behind a card: out of the source
//   into the gap after it, along the gutter by the target's row (above it; below on the band's first row), up or down the
//   gap before the target, into its left edge. Edges sharing a gutter run LANE px apart, from the source edge on;
//   the one on the lower lane turns down first, so a fan-out from one card never crosses itself. Every other edge keeps its curve.
const LANE = 8;
function routeAroundCards(edges, nodes, bands, D) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const bandOf = new Map(); bands.forEach((b, i) => { for (const m of b.members) bandOf.set(m.n.id, i); });
  const hits = (pts, skip) => nodes.some((n) => !skip.includes(n) && pts.some(([x, y]) => x > n.x && x < n.x + n.w && y > n.y && y < n.y + n.h));
  const cubic = (d) => { const v = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []; if (v.length !== 8) return [];
    return Array.from({ length: 41 }, (_, i) => { const t = i / 40, u = 1 - t;
      return [0, 1].map((k) => u * u * u * v[k] + 3 * u * u * t * v[2 + k] + 3 * u * t * t * v[4 + k] + t * t * t * v[6 + k]); }); };
  const line = (ps) => ps.flatMap((p, i) => (i ? Array.from({ length: 11 }, (_, j) => [ps[i - 1][0] + (p[0] - ps[i - 1][0]) * j / 10, ps[i - 1][1] + (p[1] - ps[i - 1][1]) * j / 10]) : []));
  const path = (ps) => ps.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join(' ');
  // the free gutter next to card t, among the band's cards that overlap x0..x1: above it, else below it
  const gutter = (t, x0, x1) => {
    const near = nodes.filter((n) => n !== t && bandOf.get(n.id) === bandOf.get(t.id) && n.x < x1 && n.x + n.w > x0);
    const up = near.filter((n) => n.y + n.h <= t.y).map((n) => n.y + n.h);
    if (up.length) return (Math.max(...up) + t.y) / 2;
    const down = near.filter((n) => n.y >= t.y + t.h).map((n) => n.y);
    return down.length ? (t.y + t.h + Math.min(...down)) / 2 : t.y + t.h + (D.pitch - D.nodeH) / 2;
  };
  const gap = D.colGap / 2;
  // final to rework: the rework cards of one final share the gutter above the first of them and the gap right of BUILD
  const reworkTop = new Map();
  // edge.loop rework marks every edge into or out of a rework; only the one that goes left (final to rework) goes back
  const reworkBack = (e) => e.loop === 'rework' && byId.get(e.to).x < byId.get(e.from).x;
  for (const e of edges) if (reworkBack(e)) { const b = byId.get(e.to); const t = reworkTop.get(e.from); if (!t || b.y < t.y) reworkTop.set(e.from, b); }
  const lanes = new Map(); const routed = []; const laneKey = (gy, b) => `${Math.round(gy)}|${b.x}`;
  for (const e of edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (reworkBack(e)) {
      // Δ 2026-12-06 (T-0097 rework r1, final review 4): enter at a quarter of the card height, clear of the outgoing
      // forward edge that leaves the same right edge at mid height (DDN-T17 fix 4)
      const top = reworkTop.get(e.from); const fx = a.x + a.w / 2, gy = gutter(top, top.x, a.x + a.w), gx = b.x + b.w + gap, ey = b.y + b.h * 0.25;
      const ps = [[fx, a.y + a.h], [fx, gy], [gx, gy], [gx, ey], [b.x + b.w + 6, ey]];
      if (hits(line(ps), [a, b])) continue;
      Object.assign(e, { d: path(ps), lx: r1((fx + gx) / 2), ly: r1(gy - 4) }); delete e.anchor;
      continue;
    }
    if (e.loop === 'back' || b.x < a.x + a.w) continue;
    const skip = e.loop === 'ready' && b.x - (a.x + a.w) > D.colGap + 1;
    if (!skip && !hits(cubic(e.d), [a, b])) continue;
    const gy = gutter(b, a.x, b.x + b.w);
    const k = laneKey(gy, b); if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(e); routed.push({ e, a, b, gy, keep: e.loop === 'ready' });
  }
  for (const [, group] of lanes) group.sort((p, q) => byId.get(p.to).y - byId.get(q.to).y || byId.get(p.from).y - byId.get(q.from).y);
  for (const { e, a, b, gy, keep } of routed) {
    const group = lanes.get(laneKey(gy, b)); const i = group.indexOf(e), off = (i - (group.length - 1) / 2) * LANE;
    const sx = a.x + a.w + gap - off, tx = b.x - gap + off, y = gy + off, y1 = a.y + a.h / 2 + off, y2 = b.y + b.h / 2;
    const ps = [[a.x + a.w, y1], [sx, y1], [sx, y], [tx, y], [tx, y2], [b.x - 6, y2]];
    if (hits(line(ps), [a, b])) continue; // no clear gutter: keep the curve
    e.d = path(ps);
    if (!keep && e.label) Object.assign(e, { lx: r1(sx + (tx - sx) * (i + 1) / (group.length + 1)), ly: r1(y - 4) });
  }
}
function edgeLabel(a, b) {
  const ka = layKind(a), kb = layKind(b);
  if (ka === 'ticket' && kb === 'lead') return 'assigned';
  if (ka === 'lead' && kb === 'helper') return 'started';
  if (ka === 'helper' && kb === 'helper') return 'hands off';
  return '';
}

// ---- camera: screen = world * k + (x, y) ----
export const ZOOM = { min: 0.3, max: 3 };
// Δ 2026-12-05 (T-0092 "bigger cards"): the fit never shrinks below this; a wider graph pans inside the stage
export const FIT_MIN = 0.85;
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
  // a kept agent on a ticket with a loop keeps the whole loop and the lead that started it: one chain, one row
  const loopT = new Set(seeds.map((n) => n.ticket).filter((t) => t && graph.nodes.some((n) => n.loop && n.ticket === t)));
  for (const n of graph.nodes) if (loopT.has(n.ticket) && (isLoop(n) || n.kind === 'lead')) keep.add(n.id);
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
// Fit to the width only, never above full size and never below FIT_MIN, so text stays readable; a taller graph scrolls
// inside the stage (wheel). A graph still wider than the stage starts at its left edge (the owner ask), shifted left
// just enough to show the right-most running agent, never past the graph's end.
export function fitView(layout, size) {
  if (!layout.width || !layout.height) return { x: 0, y: 0, k: 1 };
  const k = clamp(Math.max(FIT_MIN, Math.min(1, size.w / layout.width)));
  const over = size.w - layout.width * k;
  if (over >= 0) return { x: over / 2, y: 0, k };
  const active = (layout.nodes ?? []).filter((n) => n.state === 'active');
  const right = active.length ? Math.max(...active.map((n) => n.x + n.w)) : 0;
  return { x: Math.max(over, Math.min(0, size.w - (right + 16) * k)), y: 0, k };
}

// ---- groups: quiet cards (done, planned) and the runs folded into group cards (T-0113 ported into this file, T-0132) ----
// Δ 2026-12-15 (T-0132, lead ruling L1: no new public file): code of T-0113's flowgroup.js, ported as it was. Pure data, no DOM.

export const GROUP_MIN = 2;

const ANCHOR = new Set(['ask', 'ticket', 'next']);
const MEMBER = new Set(['lead', 'helper', 'stage']);

// Delta 2026-12-29 (T-0391): the test loop on the graph. The desk sends only a short `testing` summary on the test and run cards; the words
// and the closed look are drawn here. matched: "TESTING SUCCESSFUL 3 OF 3"; mismatch: "ROUND 1: 2 OF 3 MATCH"; open or none: no word.
export function testingWord(x) {
  if (!x || typeof x !== 'object') return null;
  if (x.state === 'matched') return `TESTING SUCCESSFUL ${x.matched} OF ${x.of}`;
  if (x.state === 'mismatch') return `ROUND ${x.round}: ${x.matched} OF ${x.of} MATCH`;
  return null;
}
// A test or run placeholder of a ticket whose test loop has fully matched reads closed (done), in words. Every node stays drawn.
export const closedByTest = (n) => Boolean(n && n.kind === 'stage' && n.testing?.state === 'matched' && (n.loop?.role === 'test' || n.loop?.role === 'run'));

// 'done' | 'planned' | null. live: the node's chain (cards joined by edges) holds a running agent or a blocked card.
export function quietKind(node, live) {
  if (!node || node.blocked) return null;
  if (AGENT.has(node.kind)) return node.state === 'active' ? null : 'done';
  if (node.kind === 'stage') return node.stage?.state === 'pending' && !closedByTest(node) ? 'planned' : 'done';
  if (node.kind === 'fold') return 'done';
  if (ANCHOR.has(node.kind)) return live ? null : 'done';
  return null;
}

// "7 done" / "4 planned"
export function groupLabel(kind, count) {
  return `${count} ${kind}`;
}

// chain id per card: cards joined by edges, either direction
function chainsOf(graph) {
  const up = new Map(graph.nodes.map((n) => [n.id, n.id]));
  const find = (id) => { while (up.get(id) !== id) { up.set(id, up.get(up.get(id))); id = up.get(id); } return id; };
  for (const e of graph.edges) if (up.has(e.from) && up.has(e.to)) up.set(find(e.from), find(e.to));
  return find;
}

// agents by model family, most first ("4 Opus, 3 Sonnet"); then step roles in order, no repeats ("test, run, review")
function summaryOf(members) {
  const models = new Map(); const steps = [];
  for (const n of members) {
    if (AGENT.has(n.kind)) { const m = modelLabel(n.model).split(' ')[0]; models.set(m, (models.get(m) ?? 0) + 1); }
    else { const r = n.loop?.role ?? n.stage?.role; if (r && !steps.includes(r)) steps.push(r); }
  }
  const agents = [...models].sort((a, b) => b[1] - a[1]).map(([m, c]) => `${c} ${m}`);
  return [...agents, ...steps].join(', ');
}

// runs of member cards, read from a first layout pass: per band, per column, top to bottom; a run holds one kind of one
// ticket, so any other card between two (a running one, another kind, another ticket's) ends it
function runsOf(layout, kindOf) {
  const bands = layout.bands ?? [];
  const bandOf = (n) => bands.findIndex((b) => n.y >= b.y && n.y <= b.y + b.h);
  const cols = new Map();
  for (const n of layout.nodes) {
    const k = `${bandOf(n)}|${n.x}`;
    if (!cols.has(k)) cols.set(k, []);
    cols.get(k).push(n);
  }
  const runs = [];
  for (const col of cols.values()) {
    col.sort((a, b) => a.y - b.y);
    let run = null;
    for (const n of col) {
      const q = MEMBER.has(n.kind) ? kindOf(n.id) : null;
      const r0 = n.loop?.role ?? n.stage?.role ?? null; const role = LOOP_COL[r0] ?? r0; // Δ 2026-12-15 (T-0094 R14-T2): a run is also one step column (build and rework share one), so a run agent never joins the builds above it
      if (q && run?.kind === q && run.ticket === n.ticket && run.role === role) { run.ids.push(n.id); continue; }
      run = q ? { kind: q, ticket: n.ticket, role, ids: [n.id] } : null;
      if (run) runs.push(run);
    }
  }
  return runs;
}

// graph: { nodes, edges, ...rest } as narrowGraph gives it. Never changes it; a node it tags or replaces is a NEW object.
// shown: Set of card ids the person opened. reveal: Set of card ids that must be visible (search matches, the selected card,
// crumb ids). off: true = no kinds, no groups. Returns { graph, groups }.
export function groupRuns(graph, { shown = new Set(), reveal = new Set(), off = false } = {}) {
  if (off) return { graph, groups: [] };
  const g0 = foldLoops(graph);
  const chain = chainsOf(g0);
  const live = new Set();
  for (const n of g0.nodes) if ((AGENT.has(n.kind) && n.state === 'active') || n.blocked) live.add(chain(n.id));
  const q = new Map();
  for (const n of g0.nodes) { const k = quietKind(n, live.has(chain(n.id))); if (k) q.set(n.id, k); }

  const byId = new Map(g0.nodes.map((n) => [n.id, n]));
  const groups = []; const groupOf = new Map(); const openOf = new Map();
  for (const { kind, ids } of runsOf(layoutFlow(g0), (id) => q.get(id) ?? null)) {
    if (ids.length < GROUP_MIN) continue;
    const id = `group:${ids[0]}`;
    const open = ids.some((x) => shown.has(x) || reveal.has(x));
    groups.push({ id, kind, count: ids.length, ids, open });
    for (const x of ids) (open ? openOf : groupOf).set(x, id);
  }

  const carry = (gr) => gr.ids.map((x) => byId.get(x)?.testing).filter((t) => testingWord(t)).at(-1);
  const groupNode = (gr) => {
    const first = byId.get(gr.ids[0]);
    return { id: gr.id, kind: 'group', q: gr.kind, ticket: first.ticket, repo: first.repo, label: groupLabel(gr.kind, gr.count),
      group: { kind: gr.kind, count: gr.count, ids: gr.ids, as: first.kind, summary: summaryOf(gr.ids.map((x) => byId.get(x))) },
      ...(carry(gr) ? { testing: carry(gr) } : {}), // Delta 2026-12-29 (T-0391): the folded card shows the test word of the card it holds
      ...(first.loop ? { loop: { ...first.loop } } : {}) };
  };
  const firstOf = new Map(groups.filter((gr) => !gr.open).map((gr) => [gr.ids[0], gr]));
  const nodes = [];
  for (const n of g0.nodes) {
    if (firstOf.has(n.id)) { nodes.push(groupNode(firstOf.get(n.id))); continue; }
    if (groupOf.has(n.id)) continue;
    if (!q.has(n.id)) { nodes.push(n); continue; }
    nodes.push(openOf.has(n.id) ? { ...n, q: q.get(n.id), groupId: openOf.get(n.id) } : { ...n, q: q.get(n.id) });
  }
  let edges = g0.edges;
  if (groupOf.size) {
    const seen = new Set(); edges = [];
    for (const e of g0.edges) {
      const from = groupOf.get(e.from) ?? e.from, to = groupOf.get(e.to) ?? e.to;
      if (from === e.from && to === e.to) { edges.push(e); continue; }
      const k = `${from}>${to}`; // only an edge moved onto a group can repeat one already moved there
      if (from === to || seen.has(k)) continue;
      seen.add(k); edges.push({ ...e, from, to });
    }
  }
  return { graph: { ...g0, nodes, edges }, groups };
}

// layout: what layoutFlow(groupRuns(...).graph) returned. Adds layout.groups (open groups only, with their frame and tab).
// Never changes the layout it is given; nodes and edges are the same objects.
// frame: members' box + PAD each side. tab: TAB_H high, TAB_IN in from the frame's left, its top TAB_UP above the first
// member; width = label x CHAR (the 11px mono tab text, about 7.5 px a letter) + TAB_PAD (side room and the chevron), never
// under TAB_MIN (section 3).
const PAD = 6; const TAB_H = 22; const TAB_UP = 17; const TAB_IN = 10; const TAB_MIN = 84; const CHAR = 7.5; const TAB_PAD = 40;
export function frameGroups(layout, groups) {
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const out = [];
  for (const gr of groups ?? []) {
    if (!gr.open) continue;
    const ms = gr.ids.map((id) => byId.get(id)).filter(Boolean);
    if (!ms.length) continue;
    const x0 = Math.min(...ms.map((m) => m.x)) - PAD, y0 = Math.min(...ms.map((m) => m.y)) - PAD;
    const x1 = Math.max(...ms.map((m) => m.x + m.w)) + PAD, y1 = Math.max(...ms.map((m) => m.y + m.h)) + PAD;
    const first = byId.get(gr.ids[0]) ?? ms.reduce((a, m) => (m.y < a.y ? m : a));
    const label = groupLabel(gr.kind, gr.count);
    out.push({ id: gr.id, kind: gr.kind, count: gr.count, label, x: x0, y: y0, w: x1 - x0, h: y1 - y0,
      tab: { x: x0 + TAB_IN, y: first.y - TAB_UP, w: Math.max(TAB_MIN, Math.ceil(label.length * CHAR + TAB_PAD)), h: TAB_H } });
  }
  return { ...layout, groups: out };
}

// ---- the stage strip (T-0007): one pill per step (done filled, current pulsing, blocked red with a drawn sign, next hollow),
// then the current step in words with its time and, when blocked, the reason on a line of its own ----
const STEP_GAP = 4, NOW_W = 320, STEP_CH = 6.8, STEP_MIN = 28, STEP_MAX = 118, STEP_H = 22;
const cutTo = (s, w) => { const n = Math.floor(w / STEP_CH); s = String(s ?? ''); return s.length > n ? s.slice(0, Math.max(0, n - 3)) + '...' : s; };
const abbrev = (s, w) => { const n = Math.max(2, Math.floor((w - 12) / STEP_CH)); s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '.' : s; };
const timeIn = (st) => (st.sinceWords ? `, ${st.sinceWords}` : '');
export function stageNow(st) {
  if (!st) return ''; if (!st.current) return 'All steps done';
  return st.reason ? `Blocked at ${st.current}${timeIn(st)}: ${st.reason}` : `Now: ${st.current}${timeIn(st)}`;
}
const stageLabel = (st) => `Steps: ${st.steps.map((s) => `${s.name} ${s.state === 'current' ? 'now' : s.state}`).join(', ')}. ${stageNow(st)}`;
function stripEls(doc, st, w) {
  const n = st.steps.length, pw = Math.min(STEP_MAX, Math.max(STEP_MIN, (w - NOW_W - STEP_GAP * (n - 1)) / n)), end = n * pw + (n - 1) * STEP_GAP;
  const kids = [mk(doc, 'rect', { class: 'fsline', x: 0, y: STEP_H / 2 - 1, width: r1(end), height: 2, rx: 1 })];
  st.steps.forEach((s, i) => {
    const x = r1(i * (pw + STEP_GAP)), g = mk(doc, 'g', { class: `fstep s-${s.state}` }), warn = s.state === 'blocked' && pw >= 44;
    g.append(mk(doc, 'rect', { class: 'fspill', x, y: 2, width: r1(pw), height: STEP_H - 4, rx: (STEP_H - 4) / 2 }));
    if (warn) g.append(mk(doc, 'path', { class: 'fswarn', d: `M${r1(x + 8)} ${STEP_H - 6} l6 -11 l6 11 z` }), mk(doc, 'path', { class: 'fswarnmark', d: `M${r1(x + 14)} ${STEP_H - 13} v3.5 M${r1(x + 14)} ${STEP_H - 8} v0.4` }));
    g.append(mk(doc, 'text', { class: 'fsname', x: r1(x + pw / 2 + (warn ? 8 : 0)), y: STEP_H / 2 + 4, 'text-anchor': 'middle' }, abbrev(s.name, pw - (warn ? 16 : 0)))); kids.push(g);
  });
  const head = st.reason && st.current ? `Blocked at ${st.current}${timeIn(st)}` : stageNow(st);
  kids.push(mk(doc, 'text', { class: 'fsnow' + (st.reason ? ' warn' : ''), x: r1(end + 14), y: STEP_H / 2 + 4 }, cutTo(head, Math.max(NOW_W - 14, w - end - 14))));
  if (st.reason) kids.push(mk(doc, 'text', { class: 'fsreason', x: 0, y: STEP_H + 14 }, cutTo(st.reason, w))); return kids;
}
// Kept by band id and drawn anew only when it says something else, so the pulse of the current step does not start again at each poll. The whole sentence is in the title and the label, also when the line is cut.
function drawStrips(g, doc, layout) {
  const was = new Map(Array.from(g.children, (x) => [x.dataset.steps, x]));
  g.replaceChildren(...layout.bands.filter((b) => b.strip).map((b) => {
    const sig = JSON.stringify([b.steps.steps, b.steps.current, b.steps.sinceWords, b.steps.reason, b.strip.w]); let row = was.get(b.id);
    if (row?.dataset.sig !== sig) { row = mk(doc, 'g', { class: 'fsteps', role: 'img', 'aria-label': stageLabel(b.steps) }); row.dataset.steps = b.id; row.dataset.sig = sig; row.append(mk(doc, 'title', {}, stageNow(b.steps)), ...stripEls(doc, b.steps, b.strip.w)); }
    row.setAttribute('transform', `translate(${b.strip.x} ${b.strip.y})`); return row;
  }));
}
// The same strip as page HTML, for the side panel of an agent.
export function stripHtml(doc, st) {
  if (!st || !Array.isArray(st.steps)) return null; const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.setAttribute('class', cls); if (text != null) n.textContent = text; return n; };
  const box = el('div', 'hstrip'), ol = el('ol', 'hsteps'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', stageLabel(st));
  for (const s of st.steps) { const li = el('li', `s-${s.state}`); if (s.state === 'blocked') { const w = el('span', 'swarn'); w.setAttribute('aria-hidden', 'true'); li.append(w); } li.append(el('span', null, s.name)); ol.append(li); }
  box.append(ol, el('div', 'hsnow' + (st.reason ? ' warn' : ''), stageNow(st))); return box;
}

// ---- drawing: SVG built here, kept by node id so a redraw moves and recolours instead of flashing ----
// a final step's review names (config.flow.finalReviews, carried on the node), or null when the payload has none
const reviewsOf = (n) => (n.loop?.role === 'final' && Array.isArray(n.reviews) && n.reviews.length && n.reviews.every((r) => typeof r === 'string') ? n.reviews : null);
const fit = (s, w, px = 7) => { const n = Math.max(4, Math.floor((w - 20) / px)); s = String(s ?? ''); return s.length > n ? s.slice(0, n - 3).trimEnd() + '...' : s; };
// Δ 2026-12-15 (T-0138): the two-line sentence. Whole words; line 2 ends in "..." when the rest is too long; "..." never on line 1.
export const STORY_PX = 6.6; // px per char of .fstory at 11.2 px (about 6.45 px per char)
export function wrap2(text, w1, w2, px = STORY_PX) {
  const s = String(text ?? '').trim(); const n1 = Math.floor(w1 / px), n2 = Math.floor(w2 / px);
  if (s.length <= n1) return [s, ''];
  let l1 = ''; const words = s.split(/\s+/); let i = 0;
  for (; i < words.length; i++) { const t = l1 ? l1 + ' ' + words[i] : words[i]; if (t.length > n1) break; l1 = t; }
  if (!l1) { l1 = words[0].slice(0, n1); words[0] = words[0].slice(n1); i = 0; }
  const rest = words.slice(i).join(' ');
  return [l1, rest.length <= n2 ? rest : rest.slice(0, Math.max(0, n2 - 3)).trimEnd() + '...'];
}
// Δ 2026-12-15 (T-0139): where the hover card goes: right of the card, else left, else below; always inside the view
export function placeHover(card, tip, view, gap = 8) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const x0 = view.left ?? 0, y0 = view.top ?? 0, x1 = x0 + view.width, y1 = y0 + view.height; // T-0137 r2 (N1): the view has an origin; every side clamps to it
  let left = card.right + gap, top = card.top;
  if (left + tip.width > x1 - gap) {
    left = card.left - gap - tip.width;
    if (left < x0 + gap) { left = clamp(card.right + gap, x0 + gap, x1 - tip.width - gap); top = card.bottom + gap; }
  }
  left = clamp(left, x0 + gap, x1 - tip.width - gap); // T-0137 r1 (M1): a card outside the view still gets its card inside it
  top = clamp(top, y0 + gap, y1 - tip.height - gap);
  return { left: Math.round(left), top: Math.round(top) };
}
export const HOVER = { openMs: 300, closeMs: 150 };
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
  if (n.kind === 'group') return `fnode k-group q-${n.q}`; // Δ 2026-12-15 (T-0132): a folded run
  const agent = n.kind === 'lead' || n.kind === 'helper';
  return ['fnode', `k-${n.kind}`, n.loop || n.kind === 'stage' ? 'k-loop' : '', agent ? colourClass(n.colour) : '', n.state === 'active' ? 'active' : agent ? 'ended' : '', n.blocked ? 'blocked' : '', n.newest ? 'newest' : '',
    n.stage?.state ? `s-${closedByTest(n) ? 'done' : n.stage.state}` : '', n.mismatch ? 'mismatch' : '', n.q ? `q-${n.q}` : ''].filter(Boolean).join(' ');
}
// Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale"): an agent card whose payload says it has a
// prompt (promptChars > 0) carries a PROMPT pill in its top right corner (a click on it opens the prompt at once) and the
// prompt's first line on hover. An older payload (no promptChars) draws the card exactly as before.
const PILL_W = 54, PILL_H = 16;
function promptPill(doc, n, right = n.w - 8) {
  const g = mk(doc, 'g', { class: 'fpmark', transform: `translate(${right - PILL_W} 6)` });
  g.dataset.prompt = '1';
  g.append(mk(doc, 'rect', { class: 'fpbox', width: PILL_W, height: PILL_H, rx: 8 }),
    mk(doc, 'text', { class: 'fptext', x: PILL_W / 2, y: 11.5, 'text-anchor': 'middle' }, 'PROMPT'));
  return g;
}
// Δ 2026-12-13 (T-0121): the box is drawn from the catalog outline; the rewrite step is a small disk with the word REWRITE
const boxOf = (doc, n, look = null) => { const o = shapeOf(kindOf(n), n.w, n.h, look); return mk(doc, o.tag, { class: 'fbox', ...o.attrs }); };
// Δ 2026-12-15 (T-0133): the extra strokes of a shape (final inner border, test-case fold), drawn right after the box
const markEls = (doc, n) => marks(kindOf(n), n.w, n.h).map((m) => mk(doc, m.tag, { class: 'fmark', ...m.attrs }));
// Δ 2026-12-15 (T-0133): text, badge and PROMPT pill stay inside the shape's text box: left edge L, right limit R. Where the box is
// the old one (no kind, input, final) L is 14 and R is n.w - 8, so nothing moves; W is the width fit() reads (= n.w - 4 there).
function room(n, left = 14) {
  const tb = textBox(kindOf(n), n.w, n.h); const L = Math.max(left, tb.x), R = Math.min(n.w - 8, tb.x + tb.w);
  return { L, R, W: R - L + 18 };
}
// Δ 2026-12-15 (T-0137): the role icon, 16 px, drawn from the ICONS catalog (look r14 only)
function iconEl(doc, n, x, y) {
  const ic = iconOf(n); if (!ic) return null;
  const g = mk(doc, 'g', { class: 'ficon', transform: `translate(${r1(x)} ${r1(y)}) scale(${r1(16 / ICON_VIEW * 1000) / 1000})` });
  g.append(...ic.nodes.map((c) => mk(doc, c.tag, c.attrs)));
  return g;
}
// Δ 2026-12-15 (T-0138): the sentence in two lines at x = L + 22, baselines 24 and 40 (K4); line 1 stops short of the PROMPT pill
function storyEls(doc, s, x, R, roomPill) {
  const w2 = R - x; const [a, b] = wrap2(s, w2 - roomPill, w2);
  return [mk(doc, 'text', { class: 'fstory', x, y: 24 }, a), ...(b ? [mk(doc, 'text', { class: 'fstory', x, y: 40 }, b)] : [])];
}
function diskBody(doc, n, hover, ctx = {}) {
  const kids = [boxOf(doc, n, ctx.look), mk(doc, 'text', { class: 'ft3 fdisk', x: n.w / 2, y: n.h / 2 + 3.5, 'text-anchor': 'middle' }, 'REWRITE')];
  if (ctx.look) { const ic = iconEl(doc, n, n.w / 2 - 8, Math.max(2, n.h / 2 - 19)); if (ic) kids.push(ic); }
  if (n.blocked) { const cx = n.w / 2; kids.push(mk(doc, 'path', { class: 'fwarn', d: `M${cx - 8} ${n.h - 8} l8 -14 l8 14 z` }), mk(doc, 'path', { class: 'fwarnmark', d: `M${cx} ${n.h - 17.5} v5 M${cx} ${n.h - 10.5} v0.5` })); }
  else if (n.state === 'active') kids.push(mk(doc, 'circle', { class: 'flive', cx: n.w / 2, cy: n.h - 8, r: 4 }));
  if (hover) kids.push(mk(doc, 'title', {}, hover));
  return kids;
}
// Δ 2026-12-15 (T-0132, from T-0113): a folded run: two card edges behind it, the count, what is inside, a down mark
function groupBody(doc, n) {
  return [mk(doc, 'rect', { class: 'fstack', x: 8, y: 8, width: n.w, height: n.h, rx: 10 }), mk(doc, 'rect', { class: 'fstack', x: 4, y: 4, width: n.w, height: n.h, rx: 10 }),
    mk(doc, 'rect', { class: 'fbox', width: n.w, height: n.h, rx: 10 }),
    mk(doc, 'text', { class: 'ft1 fgcount', x: 14, y: 32 }, n.label), mk(doc, 'text', { class: 'ft2 fgsum', x: 14, y: 54 }, fit(n.group?.summary, n.w - 4, 8.2)),
    mk(doc, 'path', { class: 'fgchev', d: `M${n.w - 30} ${r1(n.h / 2 - 3)} l6 6 l6 -6` }), ...(testingWord(n.testing) ? [mk(doc, 'text', { class: 'ft3 ftest', x: 14, y: r1(n.h * 0.9) }, testingWord(n.testing))] : [])];
}
const groupAria = (n) => `Group: ${n.label}, folded. ${n.group?.summary ? n.group.summary + '. ' : ''}Show them.`;
// an open group: a dashed frame round its cards and a tab with the count (layout.groups, from frameGroups)
function drawGroups(svg, doc, groups = []) {
  const box = layer(svg, doc, 'fgroups');
  const keep = new Map(Array.from(box.children, (g) => [g.dataset.group, g]));
  const next = groups.map((o) => {
    let g = keep.get(o.id); keep.delete(o.id);
    if (!g) { g = mk(doc, 'g', { tabindex: 0, role: 'button', 'aria-expanded': 'true' }); g.dataset.group = o.id; }
    g.setAttribute('class', `fgroup q-${o.kind}`); g.setAttribute('aria-label', `Group: ${o.label}, shown. Fold them.`);
    const t = o.tab; const sig = JSON.stringify([o.kind, o.label, o.x, o.y, o.w, o.h, t.x, t.y, t.w, t.h]);
    if (g.dataset.sig !== sig) {
      g.dataset.sig = sig;
      g.replaceChildren(mk(doc, 'rect', { class: 'fgframe', x: o.x, y: o.y, width: o.w, height: o.h, rx: 14 }), mk(doc, 'rect', { class: 'fgtab', x: t.x, y: t.y, width: t.w, height: t.h, rx: 11 }),
        mk(doc, 'text', { class: 'fgtabtext', x: r1(t.x + 10), y: r1(t.y + 15) }, o.label), mk(doc, 'path', { class: 'fgchev', d: `M${r1(t.x + t.w - 22)} ${r1(t.y + 14)} l5 -5 l5 5` }));
    }
    return g;
  });
  for (const g of keep.values()) g.remove();
  for (const g of next) if (g.parentNode !== box) box.append(g);
}
function nodeBody(doc, n, ctx = {}) {
  const agent = n.kind === 'lead' || n.kind === 'helper';
  if (kindOf(n) === 'rewrite') {
    const doing = n.doing || (n.state === 'active' ? 'working' : 'ended');
    return diskBody(doc, n, `${n.who ? `${n.who.long} | ` : ''}${String(n.label ?? '').replace(/^[^:]*:\s*/, '')} | ${doing} | ${modelLabel(n.model)}${n.promptChars > 0 ? ` | Prompt: ${n.ask ?? ''}` : ''}${CF.mismatchLabel(n)}`, ctx);
  }
  const kids = [boxOf(doc, n, ctx.look), ...markEls(doc, n)];
  const { L, R, W } = room(n);
  // the bottom row: the step in words, or BLOCKED with a drawn warning sign (the non-colour cue besides the red dashed border)
  const tbx = textBox(kindOf(n), n.w, n.h);
  const bottom = (word, x) => (n.blocked
    ? [mk(doc, 'path', { class: 'fwarn', d: `M${x} ${n.h - 8} l8 -14 l8 14 z` }), mk(doc, 'path', { class: 'fwarnmark', d: `M${x + 8} ${n.h - 17.5} v5 M${x + 8} ${n.h - 10.5} v0.5` }),
      mk(doc, 'text', { class: 'fblocked', x: x + 22, y: n.h - 10 }, 'BLOCKED')]
    : word ? [mk(doc, 'text', { class: 'ft3', x, y: n.h - 10 }, word)] : []);
  if (agent) {
    if (!kindOf(n)) kids.push(mk(doc, 'rect', { class: 'fstrip', width: 5, height: n.h, rx: 2 }));
    const label = modelLabel(n.model); const bw = Math.max(52, label.length * 8 + 16);
    const bx = R - bw; // the badge's left edge
    const title = n.loop ? String(n.label ?? '').replace(/^[^:]*:\s*/, '') : n.label; // the role and round are on the bottom row
    const doing = testingWord(n.testing) || n.doing || (n.state === 'active' ? 'working' : 'ended'); // Delta 2026-12-29 (T-0391): the test word, never the name
    const reviews = reviewsOf(n);
    const hasPrompt = n.promptChars > 0;
    const roomPill = hasPrompt ? PILL_W + 8 : 0; // the title and top lines stop short of the pill
    const promptLine = hasPrompt ? ` | Prompt: ${n.ask ?? ''}` : '';
    const story = ctx.look && iconOf(n) ? CF.storyOf(n, ctx.graph) : null; // Δ 2026-12-15 (T-0138): one sentence in two lines replaces the title rows
    // Δ 2026-12-29 (T-0389): a named agent (n.who) has its name in the bottom row; a wrong-model card gives WANTS the second text line
    const named = Boolean(n.who);
    const wants = named && n.mismatch && !n.blocked ? CF.mismatchWord(n) : null;
    const tip = named ? null : `${title} | ${doing}${promptLine}`; // a named card gets its one title below
    const wantsAt = (x, y) => mk(doc, 'text', { class: 'ft3 fwants', x, y }, wants);
    if (story) {
      const sx = r1(L) + 22, k = Math.floor((R - sx - roomPill) / STORY_PX);
      const one = story.length > k ? `${story.slice(0, k - 3).trimEnd()}...` : story;
      kids.push(iconEl(doc, n, L, 9), ...(wants ? [mk(doc, 'text', { class: 'fstory', x: sx, y: 24 }, one), wantsAt(sx, 40)] : storyEls(doc, story, sx, R, roomPill)));
      if (tip && (reviews || hasPrompt)) kids.push(mk(doc, 'title', {}, tip));
    } else if (reviews) { // Δ 2026-12-05 (T-0097 F8): the final card lists the reviews it runs (names from the payload); title and doing on hover
      reviews.slice(0, wants ? 2 : 3).forEach((r, i) => kids.push(mk(doc, 'text', { class: 'ft3 freview', x: L, y: 16 + i * 14 }, fit(r, W - (i === 0 ? roomPill : 0)))));
      if (wants) kids.push(wantsAt(L, 44));
      if (tip) kids.push(mk(doc, 'title', {}, tip));
    } else {
      kids.push(mk(doc, 'text', { class: 'ft1', x: L, y: Math.max(24, r1(tbx.y + 14.4)) }, fit(title, W - roomPill, 9))); // Δ 2026-12-15 (T-0133 R14-T4): a text box that starts lower pushes the title down
      if (wants) kids.push(wantsAt(L, 44));
      else kids.push(mk(doc, 'text', { class: 'ft2', x: L, y: Math.max(44, r1(tbx.y + 14.4) + 16) }, fit(doing, W, 8.2)));
      if (tip && hasPrompt) kids.push(mk(doc, 'title', {}, tip));
    }
    if (hasPrompt) kids.push(promptPill(doc, n, R));
    const tword = testingWord(n.testing); if (tword && (story || reviews)) kids.push(mk(doc, 'text', { class: 'ft3 ftest', x: L, y: 54 }, tword)); // Delta 2026-12-29 (T-0391): the story look draws no doing line, so the word has its own row
    kids.push(mk(doc, 'rect', { class: 'badge', x: bx, y: n.h - 25, width: bw, height: 20, rx: 10 }));
    kids.push(mk(doc, 'text', { class: 'badgetext', x: R - bw / 2, y: n.h - 11, 'text-anchor': 'middle' }, label));
    if (n.state === 'active') kids.push(mk(doc, 'circle', { class: 'flive', cx: bx - 11, cy: n.h - 15, r: 5 }));
    if (named) {
      const liveGap = n.state === 'active' ? 22 : 6; // the live dot sits left of the badge
      const word = CF.bottomName(n, bx - liveGap - L);
      kids.push(...(n.blocked ? bottom(word, L) : [mk(doc, 'text', { class: 'ft3 fwho', x: L, y: n.h - 10 }, word)]));
      kids.push(mk(doc, 'title', {}, `${n.who.long} | ${n.label ?? ''} | ${doing}${promptLine}${CF.mismatchLabel(n)}`));
      return kids;
    }
    const role = n.loop ? `${n.loop.role}${n.loop.round != null ? ' r' + n.loop.round : ''}${n.loop.module ? ' ' + n.loop.module : ''}`.toUpperCase() : null;
    if (n.mismatch && !n.blocked) { // Δ 2026-12-12 (T-0119): wrong model for the flow: word on the bottom row
      const liveGap = n.state === 'active' ? 30 : 6; // the live dot sits left of the badge
      const roomW = Math.floor((bx - liveGap - L) / 7); // chars that fit before the badge (7 px each)
      kids.push(...bottom(CF.bottomWord(role ?? (n.kind === 'lead' ? 'LEAD' : 'HELPER'), n, roomW), L));
      kids.push(mk(doc, 'title', {}, `${n.label ?? ''}${CF.mismatchLabel(n)}`.replace(/^, /, '')));
    } else kids.push(...bottom(role ?? (n.kind === 'lead' ? 'LEAD' : 'HELPER'), L));
  } else {
    const ic = ctx.look ? iconEl(doc, n, L, 9) : null; // Δ 2026-12-15 (T-0137): the ask card carries its icon; the word moves right of it
    if (ic) kids.push(ic);
    kids.push(mk(doc, 'text', { class: 'ft3', x: ic ? r1(L) + 22 : L, y: 21 }, CF.kindWord(n, KIND_LABEL[n.kind] ?? ''))); // Δ 2026-12-12 (T-0119): flow word on the ticket
    kids.push(mk(doc, 'text', { class: 'ft1', x: L, y: 46 }, fit(n.label, W + 4, 9)));
    kids.push(...bottom('', L));
  }
  return kids;
}
// Δ 2026-12-15 (T-0132, owner: "collapsible nodes which are already done or are yet to be done but not active"): drawFlow folds
// runs of quiet cards into group cards by itself (activity.js is unchanged: it still calls layoutFlow, then drawFlow).
// Per svg: the cards the person opened, the last call (to redraw on a click), the groups of the last draw, the click sequence.
const GROUPED = new WeakMap();
const DRAG_PX = 4; // a pointer move over this ends in a click that is not a toggle
const groupIdOf = (t) => t?.closest?.('[data-group]')?.dataset.group ?? null;
// matches: node ids a search found (null when no search): they get .match, the rest .dim.
// opts.groups: true or false wins; default = the svg has class fgraph (the Activity graph), so a bare svg draws every card.
export function drawFlow(svg, layout, opts = {}) {
  const doc = opts.document ?? svg.ownerDocument;
  if (layout.grid) return paintGrid(svg, layout, { ...opts, document: doc }); // Delta 2027-01-02 (T-0447): All chains is a grid
  leaveGrid(svg);
  const on = opts.groups ?? Boolean(svg.classList?.contains('fgraph'));
  if (!on || !layout.source) return paintFlow(svg, layout, opts);
  let st = GROUPED.get(svg);
  if (!st) { st = { shown: new Set(), groups: [], last: null, dragged: false, down: null, clickToggled: false }; GROUPED.set(svg, st); wireGroups(svg, doc, st); }
  const reveal = new Set([...(opts.matches ?? []), ...(opts.focus ? [opts.focus] : [])]);
  const { graph, groups } = groupRuns(layout.source.graph, { shown: st.shown, reveal, off: svg.closest?.('.pastlive') != null });
  Object.assign(layout, frameGroups(layoutFlow(graph, layout.source.dim), groups));
  st.groups = groups; st.last = { layout, opts };
  return paintFlow(svg, layout, opts);
}
function wireGroups(svg, doc, st) {
  const redraw = () => { if (st.last) drawFlow(svg, st.last.layout, st.last.opts); };
  const toggle = (id, focus) => {
    const g = st.groups.find((x) => x.id === id); if (!g) return;
    for (const m of g.ids) { if (g.open) st.shown.delete(m); else st.shown.add(m); }
    redraw();
    if (focus) { const el = Array.from(svg.querySelectorAll('[data-group]')).find((x) => x.dataset.group === id && (x.classList.contains('fgroup') === !g.open)); el?.focus?.(); }
  };
  svg.addEventListener('pointerdown', (ev) => { st.down = { x: ev.clientX, y: ev.clientY }; st.dragged = false; }, true);
  svg.addEventListener('pointermove', (ev) => { if (st.down && Math.hypot((ev.clientX ?? 0) - st.down.x, (ev.clientY ?? 0) - st.down.y) > DRAG_PX) st.dragged = true; }, true);
  // a toggle swaps the element under the pointer, so the later clicks and the dblclick of the same click sequence land on a member
  // or on empty graph: they are swallowed until the next first click (detail 1). The browser's own double-click time decides.
  svg.addEventListener('click', (ev) => {
    if (st.dragged) { st.dragged = false; return; }
    const first = (ev.detail ?? 1) <= 1;
    if (first) st.clickToggled = false; else if (st.clickToggled) { ev.stopPropagation(); return; }
    const gid = groupIdOf(ev.target); if (!gid) return;
    ev.stopPropagation();
    if (first) { toggle(gid, false); st.clickToggled = true; }
  }, true);
  svg.addEventListener('dblclick', (ev) => { if (st.clickToggled || groupIdOf(ev.target)) ev.stopPropagation(); }, true);
  svg.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const gid = groupIdOf(ev.target); if (!gid) return;
    ev.preventDefault(); ev.stopPropagation(); toggle(gid, true);
  }, true);
  // "Show past as active" (activity.js) sets .pastlive in the input's own listener; this runs after it, in the bubble phase
  doc.addEventListener('change', (ev) => { if (svg.isConnected !== false && ev.target?.dataset?.pastActive !== undefined) redraw(); });
}
// ---- the hover card (T-0139, both looks): a few plain rows about the card under the pointer or the keyboard focus ----
// Δ 2026-12-15 (T-0139, owner: "when we hover on the node, it should highlight more details in simple language"): one div per svg,
// made on the first open and appended to the svg's parent (never when the svg has none); rows come from chainflow's hoverRows.
// Position comes from the card's box, set once per open (never from the mouse), so the card does not jitter.
const HOVERS = new WeakMap();
let hoverSeq = 0;
const CLICK_FOCUS_MS = 600; // K1: a focusin this soon after a pointerdown is a click, not the keyboard
const hoverCardOf = (t) => t?.closest?.('[data-node]') ?? null;
// the rect that clips the hover card: the graph stage (.fstage, overflow hidden) cut by its card (.dcard, contain: paint); null when neither exists
function stageBox(parent) {
  const rs = [parent?.closest?.('.fstage'), parent?.closest?.('.dcard')].map((e) => e?.getBoundingClientRect?.() ?? null).filter(Boolean);
  return rs.length ? { left: Math.max(...rs.map((r) => r.left)), top: Math.max(...rs.map((r) => r.top)), right: Math.min(...rs.map((r) => r.right)), bottom: Math.min(...rs.map((r) => r.bottom)) } : null;
}
function wireHover(svg, doc) {
  const st = { doc, el: null, id: null, card: null, pend: null, openT: null, closeT: null, down: -Infinity, layout: null, onKey: null };
  HOVERS.set(svg, st);
  const stopOpen = () => { if (st.openT) clearTimeout(st.openT); st.openT = null; st.pend = null; };
  const stopClose = () => { if (st.closeT) clearTimeout(st.closeT); st.closeT = null; };
  const strip = (card) => { for (const t of card?.querySelectorAll?.('title') ?? []) if (t.dataset.keep === undefined) { t.dataset.keep = t.textContent; t.textContent = ''; } }; // the native tooltip would double the card
  const restore = (card) => { for (const t of card?.querySelectorAll?.('title') ?? []) if (t.dataset.keep !== undefined) { t.textContent = t.dataset.keep; delete t.dataset.keep; } };
  const fill = (node, graph) => {
    const rows = CF.hoverRows(node, graph, { now: Date.now(), modelLabel });
    st.el?.replaceChildren(...rows.map((r) => {
      const row = doc.createElement('div'); row.setAttribute('class', 'fhrow');
      const k = doc.createElement('span'); k.setAttribute('class', 'fhk'); k.textContent = r.k;
      const v = doc.createElement('span'); v.setAttribute('class', 'fhv'); v.textContent = r.v;
      row.append(k, v); return row;
    }));
    return rows.length;
  };
  const place = () => {
    if (!st.el || !st.card) return;
    st.el.style.setProperty('left', '0px'); st.el.style.setProperty('top', '0px'); // measure unconstrained: a fixed box near the right edge wraps to a sliver (T-0137 r1 M1)
    // a fixed box inside a contain:layout paint card is placed from that card's corner and clipped by it (T-0137 r1 M1): shift by its origin, clamp to the card
    const o = st.el.getBoundingClientRect(); const box = stageBox(st.el.parentNode); const view = doc.defaultView ?? {};
    const vl = Math.max(0, box?.left ?? 0), vt = Math.max(0, box?.top ?? 0); // the stage is the card (contain: paint clips it): clamp to its rect on all four sides
    const vr = Math.min(view.innerWidth || 1920, box?.right ?? Infinity), vb = Math.min(view.innerHeight || 1080, box?.bottom ?? Infinity);
    const at = placeHover(st.card.getBoundingClientRect(), o, { left: vl, top: vt, width: vr - vl, height: vb - vt });
    st.el.style.setProperty('left', `${at.left - Math.round(o.left)}px`); st.el.style.setProperty('top', `${at.top - Math.round(o.top)}px`);
  };
  const close = () => {
    stopOpen(); stopClose();
    if (st.el) st.el.hidden = true;
    if (st.card) { restore(st.card); st.card.removeAttribute?.('aria-describedby'); }
    if (st.onKey) { doc.removeEventListener('keydown', st.onKey, true); st.onKey = null; }
    st.id = null; st.card = null;
  };
  const open = (card) => {
    stopOpen(); stopClose();
    const parent = svg.parentNode; const node = st.layout?.nodes.find((n) => n.id === card.dataset.node);
    if (!parent || !node) return;
    if (!st.el) { st.el = doc.createElement('div'); st.el.setAttribute('class', 'fhover'); st.el.setAttribute('role', 'tooltip'); st.el.id = `fhover-${++hoverSeq}`; st.el.hidden = true; parent.append(st.el); wireTip(); }
    if (st.card && st.card !== card) { restore(st.card); st.card.removeAttribute?.('aria-describedby'); }
    if (!fill(node, st.layout.source?.graph ?? null)) { close(); return; }
    st.id = node.id; st.card = card; st.el.hidden = false;
    card.setAttribute('aria-describedby', st.el.id); strip(card); place();
    if (!st.onKey) { st.onKey = (ev) => { if (ev.key === 'Escape' && st.id) { close(); ev.stopPropagation(); } }; doc.addEventListener('keydown', st.onKey, true); }
  };
  const later = (ms, fn) => (ms > 0 ? setTimeout(fn, ms) : (fn(), null));
  const startClose = () => { stopOpen(); if (st.id && !st.closeT) { st.closeT = later(HOVER.closeMs, () => { st.closeT = null; close(); }); } };
  const inside = (rel) => Boolean(rel && ((st.card && st.card.contains(rel)) || (st.el && st.el.contains(rel))));
  function wireTip() {
    st.el.addEventListener('pointerover', stopClose);
    st.el.addEventListener('pointerout', (ev) => { if (!inside(ev.relatedTarget)) startClose(); });
  }
  svg.addEventListener('pointerover', (ev) => {
    const card = hoverCardOf(ev.target); if (!card) return;
    if (st.card === card && st.id) { stopClose(); return; }
    if (st.pend === card) return;
    stopClose(); stopOpen(); st.pend = card;
    st.openT = later(HOVER.openMs, () => { st.openT = null; st.pend = null; open(card); });
  });
  svg.addEventListener('pointerout', (ev) => {
    const card = hoverCardOf(ev.target); const rel = ev.relatedTarget;
    if (rel && ((card && card.contains(rel)) || inside(rel))) return;
    if (st.pend && st.pend === card) { stopOpen(); if (!st.id) return; }
    if (st.card && card !== st.card) return; // leaving some other card says nothing about the open one
    startClose();
  });
  svg.addEventListener('pointerdown', () => { st.down = Date.now(); close(); }, true);
  svg.addEventListener('wheel', () => close());
  svg.addEventListener('focusin', (ev) => { const card = hoverCardOf(ev.target); if (card && Date.now() - st.down >= CLICK_FOCUS_MS) open(card); });
  svg.addEventListener('focusout', (ev) => { if (st.card && !(ev.relatedTarget && st.card.contains(ev.relatedTarget))) close(); });
  // after a repaint (also the 30 s refresh): the same card still drawn stays open and is refilled in place; a card that is gone closes
  st.repaint = (layout) => {
    st.layout = layout; if (!st.id) return;
    const card = Array.from(svg.querySelectorAll('[data-node]')).find((x) => x.dataset.node === st.id);
    if (!card) { close(); return; }
    const moved = card !== st.card; if (moved) { st.card = card; }
    if (!fill(layout.nodes.find((n) => n.id === st.id), layout.source?.graph ?? null)) { close(); return; }
    st.card.setAttribute('aria-describedby', st.el.id); strip(st.card); if (moved) place();
  };
  return st;
}
// the arrow heads and the camera layer, made once per svg
function ensureCam(svg, doc) {
  if (!svg.querySelector?.('defs')) {
    const defs = mk(doc, 'defs');
    const m = mk(doc, 'marker', { id: 'flow-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    m.append(mk(doc, 'path', { class: 'farrow', d: 'M0 0 L10 5 L0 10 z' }));
    const mb = mk(doc, 'marker', { id: 'flow-back', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    mb.append(mk(doc, 'path', { class: 'farrow back', d: 'M0 0 L10 5 L0 10 z' }));
    const mr = mk(doc, 'marker', { id: 'flow-rework', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    mr.append(mk(doc, 'path', { class: 'farrow rework', d: 'M0 0 L10 5 L0 10 z' }));
    defs.append(m, mb, mr); svg.append(defs, mk(doc, 'g', { class: 'fcam' }));
  }
}
function paintFlow(svg, layout, { document: doc = svg.ownerDocument, focus = null, matches = null } = {}) {
  const graph = layout.source?.graph ?? null; const look = CF.lookOf(graph); const ctx = { look, graph }; // Δ 2026-12-15 (T-0137): config flow.look r14
  if (look) svg.classList?.add('look-r14'); else svg.classList?.remove('look-r14');
  ensureCam(svg, doc);
  const bands = layer(svg, doc, 'fbands'), strips = layer(svg, doc, 'fstrips'), heads = layer(svg, doc, 'fheads'), edges = layer(svg, doc, 'fedges'), nodes = layer(svg, doc, 'fnodes');
  bands.replaceChildren(...layout.bands.flatMap((b) => [mk(doc, 'rect', { class: 'fband', x: 4, y: b.y, width: layout.width - 8, height: b.h, rx: 12 }),
    mk(doc, 'text', { class: 'fbandlabel', x: 12, y: b.y + b.h - 6 }, '')]));
  heads.replaceChildren(...layout.columns.map((c) => mk(doc, 'text', { class: 'fcolhead', x: c.x + 2, y: 20 }, c.label)));
  drawStrips(strips, doc, layout); // T-0007
  const quiet = new Set(layout.nodes.filter((n) => n.q).map((n) => n.id)); // Δ 2026-12-15 (T-0132): an edge between two quiet cards fades too
  const closed = new Set(layout.nodes.filter(closedByTest).map((n) => n.id)); // Delta 2026-12-29 (T-0391): an edge at a closed test step is not dashed
  edges.replaceChildren(...layout.edges.flatMap((e) => {
    // Δ 2026-12-06 (T-0097 rework r1, final review 3): a rework edge (into or out of an Opus rework) is known by edge.loop
    // alone, never by its label; it is drawn Opus green (.rework), not as a Fable orange back arrow
    const rework = e.loop === 'rework';
    const kind = (e.loop === 'back' || e.loop === 'ready' || e.loop === 'clear' || rework ? ' ' + e.loop : '') + (closed.has(e.from) || closed.has(e.to) ? '' : e.stage === 'pending' ? ' pend' : e.stage === 'skipped' ? ' skip' : '') + (quiet.has(e.from) && quiet.has(e.to) ? ' qfade' : '');
    const marker = rework ? 'url(#flow-rework)' : e.loop === 'back' ? 'url(#flow-back)' : 'url(#flow-arrow)';
    const p = mk(doc, 'path', { class: 'fedge' + (e.live ? ' live' : '') + kind, d: e.d, 'marker-end': marker }); p.dataset.edge = `${e.from}>${e.to}`;
    if (e.note) p.append(mk(doc, 'title', {}, e.note));
    return e.label ? [p, mk(doc, 'text', { class: 'felabel' + kind, x: e.lx, y: e.ly, 'text-anchor': e.anchor ?? 'middle' }, e.label)] : [p];
  }));
  const keep = new Map(Array.from(nodes.children, (g) => [g.dataset.node, g]));
  const next = layout.nodes.map((n) => {
    let g = keep.get(n.id); keep.delete(n.id);
    if (!g) { g = mk(doc, 'g'); g.dataset.node = n.id; g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); }
    const sk = kindOf(n); if (sk) g.dataset.shape = sk; else delete g.dataset.shape;
    g.setAttribute('class', nodeClass(n) + (sk ? ` sh-${sk}` : '') + (focus === n.id ? ' focus' : '') + (matches ? (matches.has(n.id) ? ' match' : ' dim') : ''));
    // Δ 2026-12-07 (T-0043, end-output-no-keyboard): the next box also reads its hand-off state in words
    const hand = n.kind === 'next' && n.stage?.role === 'handoff' && !n.blocked ? (n.stage.state === 'done' ? ', handed off' : ', handoff pending') : '';
    g.setAttribute('aria-label', n.kind === 'group' ? groupAria(n) : `${n.who ? n.who.long : KIND_LABEL[n.kind] ?? n.kind}: ${n.kind === 'stage' && CF.testWords(n) ? `${n.loop?.role}: ${CF.testWords(n)}` : n.label ?? ''}${hand}${n.blocked ? ', blocked' : ''}${CF.mismatchLabel(n)}${n.kind === 'ticket' && n.flow ? `, ${CF.flowWord(n.flow)} flow` : ''}`); // Δ 2026-12-12 (T-0119): say flow and mismatch. Δ 2026-12-22 (T-0206): the level in words
    if (n.kind === 'group') { g.setAttribute('aria-expanded', 'false'); g.dataset.group = n.id; } else { g.removeAttribute('aria-expanded'); delete g.dataset.group; } // Δ 2026-12-15 (T-0132)
    g.setAttribute('transform', `translate(${n.x} ${n.y})`);
    g.style.transform = `translate(${n.x}px, ${n.y}px)`;
    // rebuilt only when what it shows changed, so a click or focus never swaps the element under the pointer
    const sig = JSON.stringify([n.kind, n.label, n.doing, n.model, n.state, Boolean(n.blocked), n.w, n.h, n.loop?.role, n.loop?.round, n.stage?.state, n.stage?.by,
      kindOf(n), n.loop?.module, n.reviews, n.stage?.note, n.ask, n.promptChars, n.q, n.group?.count, n.group?.summary, ...CF.sigOf(n), look, look ? CF.storyOf(n, graph) : null, n.who?.fit.join(), n.who?.long, n.testing?.state, n.testing?.round, n.testing?.matched, n.testing?.of]); // Δ 2026-12-12 (T-0119): redraw on flow change
    if (g.dataset.sig !== sig) { g.dataset.sig = sig; g.replaceChildren(...(n.kind === 'group' ? groupBody(doc, n) : n.kind === 'stage' ? stageBody(doc, n, ctx) : nodeBody(doc, n, ctx)), ...stageMarks(doc, n)); }
    return g;
  });
  for (const g of keep.values()) g.remove();
  for (const g of next) if (g.parentNode !== nodes) nodes.append(g);
  drawGroups(svg, doc, layout.groups);
  (HOVERS.get(svg) ?? wireHover(svg, doc)).repaint(layout); // Δ 2026-12-15 (T-0139)
  svg.setAttribute('aria-label', `Flow graph, ${layout.nodes.length} steps in ${layout.bands.length} chains`);
  return layout;
}
// ---- the grid of "All chains" (T-0447) ----
// Delta 2027-01-02 (T-0447): paints flowpick's layoutGrid. Nothing here carries data-node: an item says what a press does by data-open (its
// chain), data-cell (its agents), data-later (the later messages of its ticket) or data-agent (one agent). Texts are cut by count; the two clips hold a text of wide letters in its column.
const GRID_KEYS = ['agent', 'cell', 'later', 'open'];
// Delta 2027-01-02 (T-0447 rework 1): what the grid on an svg shows, whole. The same again is not painted: the element under a pressed pointer stays.
const GRID_SHOWN = new WeakMap();
function leaveGrid(svg) {
  GRID_SHOWN.delete(svg);
  if (!svg.classList?.contains('grid-on')) return;
  svg.classList.remove('grid-on');
  for (const sel of ['.ggrid', '[id="grid-prompt-clip"]', '[id="grid-repo-clip"]']) svg.querySelector(sel)?.remove();
}
function gridClips(svg, doc, layout) {
  const defs = svg.querySelector('defs'); const r = layout.repos[0], p = layout.rows[0]?.prompt;
  for (const [id, box] of [['grid-prompt-clip', p], ['grid-repo-clip', r]]) {
    defs.querySelector(`[id="${id}"]`)?.remove(); if (!box) continue;
    const c = mk(doc, 'clipPath', { id, clipPathUnits: 'userSpaceOnUse' });
    c.append(mk(doc, 'rect', { x: box.x, y: 0, width: layout.mode === 'wide' ? box.w : layout.width - box.x, height: layout.height })); defs.append(c);
  }
}
function paintGrid(svg, layout, { document: doc, focus = null, matches = null }) {
  const shown = JSON.stringify([{ ...layout, nodes: null }, focus, Boolean(matches)]); if (GRID_SHOWN.get(svg) === shown) return layout; // nodes: the same items as in rows
  GRID_SHOWN.set(svg, shown);
  const held = doc.activeElement; const key = held?.dataset && svg.contains?.(held) ? GRID_KEYS.find((k) => held.dataset[k] !== undefined) : null; const value = key && held.dataset[key];
  // a one-chain graph that was on this svg is over: its groups never draw again by themselves and its hover card shuts
  const st = GROUPED.get(svg); if (st) { st.last = null; st.groups = []; }
  HOVERS.get(svg)?.repaint({ nodes: [], source: null });
  ensureCam(svg, doc); svg.classList?.add('grid-on');
  for (const l of Array.from(svg.querySelector('.fcam').children)) if (!l.classList.contains('ggrid')) l.replaceChildren();
  const grid = layer(svg, doc, 'ggrid'); grid.dataset.testid = 'act-grid';
  gridClips(svg, doc, layout);
  const wide = layout.mode === 'wide'; const g = (cls, ...kids) => { const n = mk(doc, 'g', { class: cls }); n.append(...kids); return n; };
  const text = (cls, x, y, words, extra = {}) => mk(doc, 'text', { class: cls, x: r1(x), y: r1(y), ...extra }, words);
  const title = (words) => (words ? [mk(doc, 'title', {}, words)] : []);
  const hit = (n) => mk(doc, 'rect', { class: 'ghit', x: n.x, y: n.y, width: n.w, height: n.h, rx: 6 });
  const press = (n, cls, data, ...kids) => {
    const el = g(`${cls}${n.running ? ' active' : ''}${n.blocked ? ' blocked' : ''}${matches ? (n.lit ? ' match' : ' dim') : ''}${focus === n.id ? ' focus' : ''}`, ...title(n.title), hit(n), ...kids);
    Object.assign(el.dataset, data); el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); el.setAttribute('aria-label', n.aria); return el;
  };
  const live = (x, y) => mk(doc, 'circle', { class: 'glive', cx: r1(x), cy: r1(y), r: 4 });
  const lines = g('glines');
  const from = layout.rows[0]?.prompt.x ?? 0; const to = layout.width - (wide ? 12 : from);
  for (const r of layout.rows) {
    const end = r.y + r.h + (wide ? 0 : 4);
    lines.append(mk(doc, 'path', { class: 'ghair', d: `M${from} ${end} H${to}` }));
    if (r.line) lines.append(mk(doc, 'path', { class: 'gline', d: `M${r1(r.line.x1)} ${r.line.y} H${r1(r.line.x2)}` }));
  }
  const repos = g('grepos', ...layout.repos.map((b) => {
    const mid = b.y + b.h / 2;
    const count = text('grcount', wide ? b.x + b.w / 2 : b.x + b.w - 10, wide ? mid + 14 : mid + 4, String(b.count), { 'text-anchor': wide ? 'middle' : 'end' }); count.dataset.testid = 'grid-repo-count';
    const el = g('grepo', ...title(b.title), mk(doc, 'rect', { class: 'grbox', x: b.x, y: b.y, width: b.w, height: b.h, rx: 6 }),
      text('grname', wide ? b.x + b.w / 2 : b.x + 10, wide ? mid - 2 : mid + 4, b.label, wide ? { 'text-anchor': 'middle' } : {}), count);
    Object.assign(el.dataset, { repo: b.name ?? '', testid: 'grid-repo' }); el.setAttribute('role', 'img'); el.setAttribute('aria-label', `Repo ${b.title}, ${b.count} chains`);
    el.setAttribute('clip-path', 'url(#grid-repo-clip)'); return el;
  }));
  const rows = g('grows', ...layout.rows.map((r) => {
    const p = r.prompt; const el = g('grow'); el.dataset.row = r.id;
    const prompt = press(p, 'gprompt', { open: r.id }, text('gp1', p.x + 8, p.y + 19, p.label), text('gp2', p.x + 8, p.y + 35, p.sub)); prompt.setAttribute('clip-path', 'url(#grid-prompt-clip)');
    el.append(prompt);
    if (r.extra) el.append(press(r.extra, 'gextrabox', { cell: r.extra.id }, ...(r.extra.running ? [live(r.extra.x + 8, wide ? p.y + 31 : p.y + 22)] : []), text('gextra', r.extra.x + (r.extra.running ? 16 : 4), wide ? p.y + 35 : p.y + 26, r.extra.label)));
    // Delta 2027-01-02 (T-0447): the short form says the full words in its title
    if (r.later) el.append(press({ ...r.later, title: r.later.short ? r.later.title : '' }, 'glaterbox', { later: r.id, testid: 'grid-later' },
      wide ? text('glater', r.later.x + 4, p.y + 35, r.later.label) : text('glater', r.later.x + r.later.w / 2, p.y + 26, r.later.label, { 'text-anchor': 'middle' })));
    if (r.lead) el.append(press(r.lead, `gleadbox${r.lead.running ? '' : ' ended'}`, { agent: r.lead.agentId }, ...(r.lead.running ? [live(r.lead.x + 12, r.lead.y + 22)] : []), text('glead', r.lead.x + (r.lead.running ? 24 : 8), r.lead.y + 26, r.lead.label)));
    for (const c of r.cells) {
      const w = wide ? 30 : c.w, h = wide ? 24 : 36, x = c.x + (c.w - w) / 2, y = c.y + (c.h - h) / 2;
      const words = wide ? [text('gnum', c.x + c.w / 2, c.y + 26, c.label, { 'text-anchor': 'middle' })]
        : [text('gstage', x + 8, c.y + 26, c.stage.toUpperCase()), text('gnum', x + w - 8, c.y + 26, c.label, { 'text-anchor': 'end' })];
      el.append(press(c, `gcell ${colourClass(c.colour)}${c.mismatch ? ' mismatch' : ''}`, { cell: c.id, n: c.n, ids: c.ids.join(' '), testid: 'grid-cell' },
        mk(doc, 'rect', { class: 'gbox', x: r1(x), y: r1(y), width: w, height: h, rx: 5 }), ...words, ...(c.running ? [live(x + w, y)] : [])));
    }
    return el;
  }));
  const heads = g('gheads');
  if (wide) {
    heads.append(mk(doc, 'rect', { class: 'gheadbg', x: 0, y: 0, width: layout.width, height: 44, style: 'fill:var(--stage)' }), mk(doc, 'path', { class: 'ghair', d: `M${from} 44 H${to}` }),
      ...layout.heads.map((c) => { const t = text('ghead', c.x + 6, 28, c.text); t.dataset.testid = 'grid-head'; return t; }));
  }
  grid.replaceChildren(lines, repos, rows, heads);
  if (key) Array.from(grid.querySelectorAll(`[data-${key}]`)).find((x) => x.dataset[key] === value)?.focus?.({ preventScroll: true });
  svg.setAttribute('aria-label', `Activity grid, ${layout.rows.length} chains in ${layout.repos.length} repos`);
  return layout;
}
export function setCamera(svg, v) {
  const cam = svg.querySelector?.('.fcam'); if (cam) cam.setAttribute('transform', `translate(${r1(v.x)} ${r1(v.y)}) scale(${Math.round(v.k * 1000) / 1000})`);
}

// ---- chain steps with no agent (T-0094) ----
// Δ 2026-12-05 (T-0094, owner: "show exactly each and every node of the process ... Nothing should be skipped"): a step
// no agent ran is drawn as a placeholder card, pending or skipped, in words (colour is never the only cue). Positions are
// shares of the card (n.w, n.h). A payload with no stage fields (an older server) draws exactly as before.
const STAGE_MODEL = { rewrite: 'OPUS', plan: 'FABLE', check: 'FABLE', context: 'OPUS', build: 'OPUS', test: 'SONNET', run: 'HAIKU', review: 'OPUS', final: 'OPUS', rework: 'OPUS' };
// Δ 2026-12-05 (T-0097): the Done card ("finally when it is done, it shows up there"); its state in words
const DONE_WORDS = { done: ['final review clear', 'DONE'], skipped: ['closed without a final review', null], pending: ['waits for the final review', 'PENDING'] };
function stageBody(doc, n, ctx = {}) {
  if (kindOf(n) === 'rewrite') {
    const by = String(n.stage?.by ?? 'lead');
    return diskBody(doc, n, n.stage?.state === 'skipped' ? `rewrite skipped by ${by}` : 'rewrite pending', ctx);
  }
  const role = String(n.loop?.role ?? '');
  const round = n.loop?.round > 1 ? ` R${n.loop.round}` : '';
  const mod = n.loop?.module ? ` PART ${n.loop.module}` : '';
  const state = n.stage?.state; const skipped = state === 'skipped';
  const by = String(n.stage?.by ?? 'lead').toUpperCase();
  const top = role === 'done' ? 'DONE' : `${role.toUpperCase()}${round}${mod}${CF.stageModelWord(n, STAGE_MODEL[role]) ? ` (${CF.stageModelWord(n, STAGE_MODEL[role])})` : ''}`; // Δ 2026-12-12 (T-0119): expected model per flow
  const word = testingWord(n.testing); const shut = closedByTest(n); // Delta 2026-12-29 (T-0391)
  const tw = CF.testWords(n); const [mid, low] = role === 'done' ? DONE_WORDS[state] ?? DONE_WORDS.pending : shut ? [tw, word] : [skipped ? word ?? 'no agent ran' : tw ?? 'not started', word ?? 'PENDING'];
  const sx = r1(Math.max(n.w * 0.055, textBox(kindOf(n), n.w, n.h).x)); // Δ 2026-12-15 (T-0133): inside the shape's text box
  const story = ctx.look && iconOf(n) ? CF.storyOf(n, ctx.graph) : null;
  const lowEl = mk(doc, 'text', { class: 'ft3 fsword', x: sx, y: r1(n.h * 0.86) }, skipped && !shut && !(story && word) ? `SKIPPED BY ${by}` : low);
  const kids = story
    ? [boxOf(doc, n, ctx.look), ...markEls(doc, n), iconEl(doc, n, sx, 9), ...storyEls(doc, story, sx + 22, room(n).R, 0), lowEl]
    : [boxOf(doc, n, ctx.look), ...markEls(doc, n),
      mk(doc, 'text', { class: 'ft3', x: sx, y: r1(n.h * 0.29) }, top),
      mk(doc, 'text', { class: 'ft1', x: sx, y: r1(n.h * 0.59) }, mid), lowEl];
  const reviews = reviewsOf(n);
  const hover = [n.stage?.note, reviews && `will run: ${reviews.join(', ')}`].filter(Boolean).join(' | ');
  if (hover) kids.push(mk(doc, 'title', {}, hover));
  return kids;
}
// The handoff (the existing NEXT card): its state in words at the bottom.
function stageMarks(doc, n) {
  if (n.kind !== 'next' || n.stage?.role !== 'handoff' || n.blocked) return [];
  return [mk(doc, 'text', { class: 'ft3 fsword fhand', x: r1(n.w * 0.055), y: r1(n.h * 0.86) }, n.stage?.state === 'done' ? 'HANDED OFF' : 'HANDOFF PENDING')];
}

// T-0043 (C0): the pick helpers live in flowpick.js; re-exported so F.<name> callers stay as they are.
export * from './flowpick.js';
