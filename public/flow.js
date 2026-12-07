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
// Δ 2026-12-06 (T-0099, owner: "dev desk has an option to have the numbers for queue server and Mac agents? I don't see that
// now"): the bar's machine chips. One per machine with a row in the window, All only with two or more; the number is the
// running rows under Recent, every row under a time window.
export function machineBar(agents, { recent = false } = {}) {
  const counted = machineChips(recent ? agents.filter((a) => a.state === 'active') : agents);
  const per = machineChips(agents).slice(1).map((c) => ({ ...c, count: counted.find((x) => x.value === c.value)?.count ?? 0 }));
  return per.length < 2 ? per : [{ value: null, label: 'All', count: per.reduce((s, c) => s + c.count, 0) }, ...per];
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
const KIND_LABEL = { ask: 'owner asked', ticket: 'ticket', lead: 'lead agent', helper: 'helper agent', next: 'next', fold: 'folded rounds', stage: 'chain step' };

// ---- layout: one band per chain, one column per step ----
export const COLUMNS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];
// Δ 2026-12-04 (Dev Desk prompt loop): a ticket's fable-chain agents (node.loop = {role, round}) sit in their own stage
// between the lead and the helpers: plan, check and context cards one row per round, then build and test, test runs and
// the review. Columns are numbers so a chain without a loop keeps exactly the columns it had.
// Δ 2026-12-05 (T-0097, owner: "a final agent that consolidates all of them"): test has its own column, then the final
// review and Done after the review; a rework sits back in the build column on a new row.
const LOOP_COL = { fold: 2.25, plan: 2.25, check: 2.5, context: 2.75, build: 3, rework: 3, test: 3.2, run: 3.4, review: 3.7, final: 3.8, done: 3.9 };
const LOOP_HEAD = { 2.25: 'PROMPT LOOP: PLAN (FABLE)', 2.5: 'CHECK (FABLE)', 2.75: 'CONTEXT (OPUS)', 3.2: 'TEST (OPUS, TDD)', 3.4: 'TEST RUN (SONNET)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE' };
const MODULE_ROW = new Set(['build', 'test', 'run']); // a module's build, test and run share one row
const modNum = (m) => Number(String(m).slice(1));
const CARD = new Set(['plan', 'check', 'context', 'fold']);
const LOOP_STEP = 1.5; // rows between rounds: room for a back arrow and its verdict
export const LOOP_SHOWN = 4; // rounds shown in full; earlier ones fold into one card with a count
const isLoop = (n) => Boolean(n?.loop) || n?.kind === 'fold';
export function foldLoops(graph) {
  const byT = new Map();
  for (const n of graph.nodes) if (n.loop && CARD.has(n.loop.role)) { if (!byT.has(n.ticket)) byT.set(n.ticket, []); byT.get(n.ticket).push(n); }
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
const DIM = { nodeW: 256, nodeH: 76, colGap: 60, pitch: 94, top: 38, bandPad: 16, bandGap: 14, left: 16 };
const r1 = (n) => Math.round(n * 10) / 10;
export function layoutFlow(graph, dim = {}) {
  const D = { ...DIM, ...dim };
  graph = foldLoops(graph);
  const loopsOf = new Map(); const loopDone = new Set();
  for (const n of graph.nodes) if (isLoop(n)) { if (!loopsOf.has(n.ticket)) loopsOf.set(n.ticket, []); loopsOf.get(n.ticket).push(n); }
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
    // a ticket's whole loop is placed at once, when the walk first reaches one of its agents
    const placeLoop = (n) => {
      loopDone.add(n.ticket); const all = loopsOf.get(n.ticket) ?? [n];
      const cards = all.filter((x) => CARD.has(x.loop.role)); const post = all.filter((x) => !CARD.has(x.loop.role));
      const rounds = [...new Set(cards.map((x) => x.loop.round))].sort((a, b) => a - b);
      const start = leaf; const rowOf = (r) => start + rounds.indexOf(r) * LOOP_STEP;
      for (const x of cards) { seen.add(x.id); members.push({ n: x, col: LOOP_COL[x.loop.role], row: rowOf(x.loop.round) }); }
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
      if (n.kind === 'next') { if (!nexts.includes(n)) nexts.push(n); return null; }
      if (isLoop(n)) return loopDone.has(n.ticket) ? null : placeLoop(n);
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
  const helperCol3 = bands.some((b) => b.members.some((m) => m.col === 3 && !isLoop(m.n))); // else column 3 holds only build and test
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
    return loopEdge({ from: e.from, to: e.to, d: `M${r1(x1)} ${r1(y1)} C${r1(mx)} ${r1(y1)} ${r1(mx)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`, live: b.state === 'active' || a.state === 'active',
      label: edgeLabel(a, b), lx: r1(mx), ly: r1((y1 + y2) / 2 - 6) }, e, a, b);
  });
  routeAroundCards(edges, nodes, bands, D);
  const width = (used.length ? colX(used.at(-1)) : D.left) + D.nodeW + D.left; const height = Math.max(y, D.top + D.nodeH);
  return { nodes, edges, bands: bands.map(({ members, ...b }) => b), columns: used.map((c) => ({ x: colX(c), label: c === maxCol ? COLUMNS[5] : c === 3 && !helperCol3 ? 'BUILD (OPUS)' : LOOP_HEAD[c] ?? COLUMNS[Math.min(c, 4)] })), width, height };
}
// A loop step: its verdict as the label; a back arrow (or any step that goes left) curves under or over the cards.
function loopEdge(e, src, a, b) {
  if (!src.loop) return e;
  const loop = src.loop;
  const out = { ...e, loop, label: src.label ?? (a.kind === 'lead' ? e.label : ''), ...(src.note ? { note: src.note } : {}), ...(src.stage ? { stage: src.stage } : {}) }; // stage: T-0094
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
  if (a.kind === 'ticket' && b.kind === 'lead') return 'assigned';
  if (a.kind === 'lead' && b.kind === 'helper') return 'started';
  if (a.kind === 'helper' && b.kind === 'helper') return 'hands off';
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
// Δ 2026-12-06 (T-0099): one machine's agent cards and the rest of their chains (nodes carry no machine, so the agents rows
// say it; a card with no row is from this machine, QServer). A chain is the cards joined by edges; a chain with no agent of
// that machine goes whole. machine null: the graph as given. Never changes the graph it is given.
export function machineOnly(graph, agents, machine) {
  if (machine == null) return graph;
  const rowOf = new Map(agents.map((a) => [a.id, a]));
  const isAgent = (n) => AGENT.has(n.kind);
  const mine = (n) => machineOf(rowOf.get(n.agentId ?? n.id) ?? {}) === machine;
  const byId = new Map(graph.nodes.map((n) => [n.id, n])); const links = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) { links.get(e.from)?.push(e.to); links.get(e.to)?.push(e.from); }
  const keep = new Set(); const seen = new Set();
  for (const start of graph.nodes) {
    if (seen.has(start.id)) continue;
    const part = []; const todo = [start.id]; seen.add(start.id);
    while (todo.length) { const id = todo.pop(); part.push(id); for (const k of links.get(id) ?? []) if (!seen.has(k)) { seen.add(k); todo.push(k); } }
    const cards = part.map((id) => byId.get(id));
    if (!cards.some((n) => isAgent(n) && mine(n))) continue;
    for (const n of cards) if (!isAgent(n) || mine(n)) keep.add(n.id);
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

// ---- drawing: SVG built here, kept by node id so a redraw moves and recolours instead of flashing ----
// a final step's review names (config.flow.finalReviews, carried on the node), or null when the payload has none
const reviewsOf = (n) => (n.loop?.role === 'final' && Array.isArray(n.reviews) && n.reviews.length && n.reviews.every((r) => typeof r === 'string') ? n.reviews : null);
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
  return ['fnode', `k-${n.kind}`, n.loop || n.kind === 'stage' ? 'k-loop' : '', agent ? colourClass(n.colour) : '', n.state === 'active' ? 'active' : agent ? 'ended' : '', n.blocked ? 'blocked' : '', n.newest ? 'newest' : '',
    n.stage?.state ? `s-${n.stage.state}` : ''].filter(Boolean).join(' ');
}
function nodeBody(doc, n) {
  const agent = n.kind === 'lead' || n.kind === 'helper';
  const kids = [mk(doc, 'rect', { class: 'fbox', width: n.w, height: n.h, rx: 10 })];
  // the bottom row: the step in words, or BLOCKED with a drawn warning sign (the non-colour cue besides the red dashed border)
  const bottom = (word, x) => (n.blocked
    ? [mk(doc, 'path', { class: 'fwarn', d: `M${x} ${n.h - 8} l8 -14 l8 14 z` }), mk(doc, 'path', { class: 'fwarnmark', d: `M${x + 8} ${n.h - 17.5} v5 M${x + 8} ${n.h - 10.5} v0.5` }),
      mk(doc, 'text', { class: 'fblocked', x: x + 22, y: n.h - 10 }, 'BLOCKED')]
    : word ? [mk(doc, 'text', { class: 'ft3', x, y: n.h - 10 }, word)] : []);
  if (agent) {
    kids.push(mk(doc, 'rect', { class: 'fstrip', width: 5, height: n.h, rx: 2 }));
    const label = modelLabel(n.model); const bw = Math.max(52, label.length * 8 + 16);
    const title = n.loop ? String(n.label ?? '').replace(/^[^:]*:\s*/, '') : n.label; // the role and round are on the bottom row
    const doing = n.doing || (n.state === 'active' ? 'working' : 'ended');
    const reviews = reviewsOf(n);
    if (reviews) { // Δ 2026-12-05 (T-0097 F8): the final card lists the reviews it runs (names from the payload); title and doing on hover
      reviews.slice(0, 3).forEach((r, i) => kids.push(mk(doc, 'text', { class: 'ft3 freview', x: 14, y: 16 + i * 14 }, fit(r, n.w - 4))));
      kids.push(mk(doc, 'title', {}, `${title} | ${doing}`));
    } else {
      kids.push(mk(doc, 'text', { class: 'ft1', x: 14, y: 24 }, fit(title, n.w - 4, 9)));
      kids.push(mk(doc, 'text', { class: 'ft2', x: 14, y: 44 }, fit(doing, n.w - 4, 8.2)));
    }
    kids.push(mk(doc, 'rect', { class: 'badge', x: n.w - bw - 8, y: n.h - 25, width: bw, height: 20, rx: 10 }));
    kids.push(mk(doc, 'text', { class: 'badgetext', x: n.w - 8 - bw / 2, y: n.h - 11, 'text-anchor': 'middle' }, label));
    if (n.state === 'active') kids.push(mk(doc, 'circle', { class: 'flive', cx: n.w - bw - 19, cy: n.h - 15, r: 5 }));
    const role = n.loop ? `${n.loop.role}${n.loop.round != null ? ' r' + n.loop.round : ''}${n.loop.module ? ' ' + n.loop.module : ''}`.toUpperCase() : null;
    kids.push(...bottom(role ?? (n.kind === 'lead' ? 'LEAD' : 'HELPER'), 14));
  } else {
    kids.push(mk(doc, 'text', { class: 'ft3', x: 14, y: 21 }, KIND_LABEL[n.kind]?.toUpperCase() ?? ''));
    kids.push(mk(doc, 'text', { class: 'ft1', x: 14, y: 46 }, fit(n.label, n.w, 9)));
    kids.push(...bottom('', 14));
  }
  return kids;
}
// matches: node ids a search found (null when no search): they get .match, the rest .dim.
export function drawFlow(svg, layout, { document: doc = svg.ownerDocument, focus = null, matches = null } = {}) {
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
  const bands = layer(svg, doc, 'fbands'), heads = layer(svg, doc, 'fheads'), edges = layer(svg, doc, 'fedges'), nodes = layer(svg, doc, 'fnodes');
  bands.replaceChildren(...layout.bands.flatMap((b) => [mk(doc, 'rect', { class: 'fband', x: 4, y: b.y, width: layout.width - 8, height: b.h, rx: 12 }),
    mk(doc, 'text', { class: 'fbandlabel', x: 12, y: b.y + b.h - 6 }, '')]));
  heads.replaceChildren(...layout.columns.map((c) => mk(doc, 'text', { class: 'fcolhead', x: c.x + 2, y: 20 }, c.label)));
  edges.replaceChildren(...layout.edges.flatMap((e) => {
    // Δ 2026-12-06 (T-0097 rework r1, final review 3): a rework edge (into or out of an Opus rework) is known by edge.loop
    // alone, never by its label; it is drawn Opus green (.rework), not as a Fable orange back arrow
    const rework = e.loop === 'rework';
    const kind = (e.loop === 'back' || e.loop === 'ready' || e.loop === 'clear' || rework ? ' ' + e.loop : '') + (e.stage === 'pending' ? ' pend' : e.stage === 'skipped' ? ' skip' : '');
    const marker = rework ? 'url(#flow-rework)' : e.loop === 'back' ? 'url(#flow-back)' : 'url(#flow-arrow)';
    const p = mk(doc, 'path', { class: 'fedge' + (e.live ? ' live' : '') + kind, d: e.d, 'marker-end': marker }); p.dataset.edge = `${e.from}>${e.to}`;
    if (e.note) p.append(mk(doc, 'title', {}, e.note));
    return e.label ? [p, mk(doc, 'text', { class: 'felabel' + kind, x: e.lx, y: e.ly, 'text-anchor': e.anchor ?? 'middle' }, e.label)] : [p];
  }));
  const keep = new Map(Array.from(nodes.children, (g) => [g.dataset.node, g]));
  const next = layout.nodes.map((n) => {
    let g = keep.get(n.id); keep.delete(n.id);
    if (!g) { g = mk(doc, 'g'); g.dataset.node = n.id; g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); }
    g.setAttribute('class', nodeClass(n) + (focus === n.id ? ' focus' : '') + (matches ? (matches.has(n.id) ? ' match' : ' dim') : ''));
    // Δ 2026-12-07 (T-0043, end-output-no-keyboard): the next box also reads its hand-off state in words
    const hand = n.kind === 'next' && n.stage?.role === 'handoff' && !n.blocked ? (n.stage.state === 'done' ? ', handed off' : ', handoff pending') : '';
    g.setAttribute('aria-label', `${KIND_LABEL[n.kind] ?? n.kind}: ${n.label ?? ''}${hand}${n.blocked ? ', blocked' : ''}`);
    g.setAttribute('transform', `translate(${n.x} ${n.y})`);
    g.style.transform = `translate(${n.x}px, ${n.y}px)`;
    // rebuilt only when what it shows changed, so a click or focus never swaps the element under the pointer
    const sig = JSON.stringify([n.kind, n.label, n.doing, n.model, n.state, Boolean(n.blocked), n.w, n.h, n.loop?.role, n.loop?.round, n.stage?.state, n.stage?.by,
      n.loop?.module, n.reviews, n.stage?.note]);
    if (g.dataset.sig !== sig) { g.dataset.sig = sig; g.replaceChildren(...(n.kind === 'stage' ? stageBody(doc, n) : nodeBody(doc, n)), ...stageMarks(doc, n)); }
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

// ---- chain steps with no agent (T-0094) ----
// Δ 2026-12-05 (T-0094, owner: "show exactly each and every node of the process ... Nothing should be skipped"): a step
// no agent ran is drawn as a placeholder card, pending or skipped, in words (colour is never the only cue). Positions are
// shares of the card (n.w, n.h). A payload with no stage fields (an older server) draws exactly as before.
const STAGE_MODEL = { plan: 'FABLE', check: 'FABLE', context: 'OPUS', build: 'OPUS', test: 'OPUS', run: 'SONNET', review: 'OPUS', final: 'OPUS', rework: 'OPUS' };
// Δ 2026-12-05 (T-0097): the Done card ("finally when it is done, it shows up there"); its state in words
const DONE_WORDS = { done: ['final review clear', 'DONE'], skipped: ['closed without a final review', null], pending: ['waits for the final review', 'PENDING'] };
function stageBody(doc, n) {
  const role = String(n.loop?.role ?? '');
  const round = n.loop?.round > 1 ? ` R${n.loop.round}` : '';
  const mod = n.loop?.module ? ` ${n.loop.module}` : '';
  const state = n.stage?.state; const skipped = state === 'skipped';
  const by = String(n.stage?.by ?? 'lead').toUpperCase();
  const top = role === 'done' ? 'DONE' : `${role.toUpperCase()}${round}${mod}${STAGE_MODEL[role] ? ` (${STAGE_MODEL[role]})` : ''}`;
  const [mid, low] = role === 'done' ? DONE_WORDS[state] ?? DONE_WORDS.pending : [skipped ? 'no agent ran' : 'not started', 'PENDING'];
  const kids = [mk(doc, 'rect', { class: 'fbox', width: n.w, height: n.h, rx: 10 }),
    mk(doc, 'text', { class: 'ft3', x: r1(n.w * 0.055), y: r1(n.h * 0.29) }, top),
    mk(doc, 'text', { class: 'ft1', x: r1(n.w * 0.055), y: r1(n.h * 0.59) }, mid),
    mk(doc, 'text', { class: 'ft3 fsword', x: r1(n.w * 0.055), y: r1(n.h * 0.86) }, skipped ? `SKIPPED BY ${by}` : low)];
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

// T-0043 contract C0: the six pure page helpers. Bodies come in W2; W3 only calls them.
// The Repo chips from /api/flow repos ([{ name, agents, tickets }]): All first, then each repo by name, then No repo (value '')
// for agents no rule could name. All counts every agent, no repo included; total (summary.counts.all) wins when larger. A
// picked repo gone from the list keeps a chip at 0 so the pick can still be seen and cleared. picked: null for All.
export function repoChips(repos, picked = null, total = 0) {
  const list = repos ?? []; const sum = list.reduce((n, r) => n + (Number(r.agents) || 0), 0);
  const named = list.filter((r) => r.name).map((r) => ({ label: r.name, value: r.name, count: Number(r.agents) || 0 }));
  if (picked && !named.some((c) => c.value === picked)) named.push({ label: picked, value: picked, count: 0 });
  named.sort((a, b) => a.label.localeCompare(b.label));
  const none = list.filter((r) => !r.name).reduce((n, r) => n + (Number(r.agents) || 0), 0);
  const chips = [{ label: 'All', value: null, count: Math.max(sum, Number(total) || 0) }, ...named, ...(none || picked === '' ? [{ label: 'No repo', value: '', count: none }] : [])];
  return chips.map((c) => ({ ...c, on: c.value === (picked ?? null) }));
}
// The graph narrowed to the agents a pick keeps (repo: a name, '' for no repo; look: lookOf's word; model: a legend colour word,
// matched by colour class), plus the ask, ticket, step and next boxes of each chain (a joined part) that still holds one. An
// edge into a kept box from a dropped agent is bridged to the nearest kept boxes above it, so a chain still reads left to
// right. No pick: the flow itself. Never changes the flow it is given; every other key rides along.
export function narrowGraph(flow, { repo = null, look = null, model = null } = {}) {
  if (repo == null && look == null && model == null) return flow;
  const nodes = flow?.nodes ?? []; const edges = flow?.edges ?? [];
  const match = (n) => (repo == null || (repo === '' ? !n.repo : n.repo === repo)) && (look == null || lookOf(n) === look)
    && (model == null || colourClass(n.colour) === colourClass(model));
  const links = new Map(nodes.map((n) => [n.id, []])); const parents = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) { links.get(e.from)?.push(e.to); links.get(e.to)?.push(e.from); parents.get(e.to)?.push(e.from); }
  const byId = new Map(nodes.map((n) => [n.id, n])); const keep = new Set(); const seen = new Set();
  for (const start of nodes) {
    if (seen.has(start.id)) continue;
    const part = []; const todo = [start.id]; seen.add(start.id);
    while (todo.length) { const id = todo.pop(); part.push(byId.get(id)); for (const k of links.get(id) ?? []) if (!seen.has(k)) { seen.add(k); todo.push(k); } }
    if (!part.some((n) => isAgentNode(n) && match(n))) continue;
    for (const n of part) if (!isAgentNode(n) || match(n)) keep.add(n.id);
  }
  const out = []; const had = new Set();
  const add = (e) => { const k = `${e.from}>${e.to}`; if (e.from !== e.to && !had.has(k)) { had.add(k); out.push(e); } };
  for (const e of edges) {
    if (!keep.has(e.to)) continue;
    if (keep.has(e.from)) { add(e); continue; }
    const walked = new Set(); const up = [e.from];
    while (up.length) {
      const id = up.pop(); if (walked.has(id)) continue; walked.add(id);
      if (keep.has(id)) add({ from: id, to: e.to }); else up.push(...(parents.get(id) ?? []));
    }
  }
  return { ...flow, nodes: nodes.filter((n) => keep.has(n.id)), edges: out };
}
// An agent's look: blocked first (a reason string or true), then a stored done or dead look, then running or done.
const LOOKS = new Set(['done', 'dead']);
export function lookOf(agent) {
  if (agent?.blocked) return 'blocked';
  if (LOOKS.has(agent?.look)) return agent.look;
  return agent?.state === 'active' ? 'active' : 'done';
}
// The legend as data, in the order the page draws it (T-0099): model colours, the drawing keys, Blocked LAST. A model entry's
// value is its colour word and counts every agent of that colour class (blue: every colour not orange or green); key
// entries are not pickable and carry no count. Counts are of the flow as given, never of a narrowed one.
const DEFAULT_LEGEND = [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }];
const LEGEND_KEYS = [['pending', 'Pending step'], ['skipped', 'Skipped step'], ['rework', 'Rework: back to Opus'], ['clear', 'Final clear'], ['done', 'Done']];
const isAgentNode = (n) => n?.kind === 'lead' || n?.kind === 'helper';
const capital = (m) => String(m).charAt(0).toUpperCase() + String(m).slice(1);
export function legendEntries(flow) {
  const agents = (flow?.nodes ?? []).filter(isAgentNode);
  const models = (flow?.legend ?? DEFAULT_LEGEND).map((l) => ({ kind: 'model', value: l.colour, label: l.models?.length ? l.models.map(capital).join(', ') : 'Other models',
    colour: l.colour, count: agents.filter((a) => colourClass(a.colour) === colourClass(l.colour)).length }));
  return [...models, ...LEGEND_KEYS.map(([value, label]) => ({ kind: 'key', value, label, colour: null, count: null })),
    { kind: 'look', value: 'blocked', label: 'Blocked', colour: null, count: agents.filter((a) => lookOf(a) === 'blocked').length }];
}
// The rows a clicked counter lists: exactly summary.ids for that kind, in its order, never guessed from a count. Names come
// from what the page holds (agents: list rows and graph nodes together; tickets: board or flow tickets); an id it does not
// hold still gets a row under its id. kind: active, blocked, model:<model>, chains, needYou; any other kind lists nothing.
const blockerWords = (t) => { const b = t?.fields?.blocker ?? t?.blocker; return typeof b === 'string' && b ? b : b?.what ? String(b.what) : 'blocked'; };
export function countedRows(kind, summary, agents = [], tickets = []) {
  const ids = summary?.ids ?? {}; const byId = new Map((agents ?? []).map((a) => [a.id, a]));
  const list = kind === 'active' || kind === 'blocked' || kind === 'chains' || kind === 'needYou' ? ids[kind]
    : String(kind).startsWith('model:') ? ids.models?.[String(kind).slice(6)] : null;
  if (!Array.isArray(list)) return [];
  if (kind === 'needYou') {
    const byKey = new Map((tickets ?? []).map((t) => [t.key, t]));
    return list.map((key) => { const t = byKey.get(key); return { key, name: t?.name ?? key, why: t?.status === 'waiting_owner' ? 'waiting on you' : blockerWords(t) }; });
  }
  if (kind === 'chains') return list.map((id) => ({ id, label: byId.get(id)?.label ?? id }));
  return list.map((id) => { const a = byId.get(id); return { id, name: a?.name ?? a?.label ?? id, model: a?.model ?? null, colour: a?.colour ?? null, state: a?.state ?? null }; });
}
// The counters of the summary row in plain words (owner 12-04 Q2: no sentences on the page; the hint goes in title and
// aria-label). count is the length of the id list behind it, so a number and its list never differ; an older server with no
// ids gives its numbers. kind is what countedRows takes.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function summaryPoints(summary) {
  const s = summary ?? {}; const ids = s.ids ?? {};
  const n = (list, num) => (Array.isArray(list) ? list.length : Number(num) || 0);
  const models = [...(s.models ?? []).map((m) => m.model)];
  for (const m of Object.keys(ids.models ?? {})) if (!models.includes(m)) models.push(m);
  const active = n(ids.active, s.active), chains = n(ids.chains, s.chains), blocked = n(ids.blocked, s.blocked), need = n(ids.needYou, s.needYou);
  return [{ kind: 'active', text: plural(active, 'agent running', 'agents running'), hint: 'Agents working right now. Click to list them.', count: active },
    ...models.map((m) => { const c = n(ids.models?.[m], (s.models ?? []).find((x) => x.model === m)?.count);
      return { kind: `model:${m}`, text: `${modelLabel(m)}: ${c} running`, hint: `Running agents on ${modelLabel(m)}. Click to list them.`, count: c }; }),
    { kind: 'chains', text: plural(chains, 'chain', 'chains'), hint: 'Owner asks drawn in the graph, one band each. Click to list them.', count: chains },
    { kind: 'blocked', text: `${blocked} blocked`, hint: 'Agents stopped on an error or a question. Click to list them.', count: blocked },
    { kind: 'needYou', text: need === 1 ? '1 ticket needs you' : `${need} tickets need you`, hint: 'Tickets waiting on your word, or blocked and not closed. Click to list them.', count: need }];
}
