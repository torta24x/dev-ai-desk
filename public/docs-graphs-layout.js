// Δ 2026-12-25 (T-0252): where the boxes and lines of a diagram stand (Docs tab, Diagrams). Pure: no DOM, the same graph and width give the same picture.
//   layoutGraph(graph, { w, BOX, heightOf, rowY }) -> { w, h, maxRows, boxes: [Box + { x, y, w, h }], edges: [Edge + { route, points, labelAt }], heads: [{ x, y, w, text }] }
// graph.place = bands > columns > stack of box ids. graph.heads = a text over each column, graph.bands = a text (or null) over each band.
// Why no line can cross a box: upright parts stand only in the gaps between the columns, level parts only in the channels above and below the bands,
// at a port of their own box, or straight down between two neighbours of a stack. Gaps, channels and boxes grow with what they have to hold.
// Why no label can lie on a line: over a box column no upright part passes, and right of the tracks of a gap only the lines that end there.
// Routes: down (next box in the stack) · elbow (one upright part, to the next column) · side (back to its own box) · channel (all others).

const EDGE = 24, GAP = 40, TRACK = 8, FIRST = 14, STACK = 28, LANE = 16, AIR = 14, HEAD = 20; // px of scale 1
const NARROW = 148, WIDE = 288, LETTER = 6.2, PAD = 8, TIP = 12;
const PORT = 10, TITLE = 16, FOOT = 5, NEAR = 4, APART = 12; // ports of one side, the title's middle, free px under the last port, two level and two upright parts
const TRIES = 1.5e5; // how long the order of the lines is improved: tries x lines x lines

export const maxRowsOf = (kind) => (kind === 'harness' ? 8 : 5);
export const labelWidth = (text) => (text ? text.length * LETTER + PAD : 0);
const least = (list) => Math.min(...list), most = (list) => Math.max(...list);
const fill = (n, make) => Array.from({ length: n }, (_, i) => make(i));

/* ---- what goes where: the route of each line, and the first order of ports, tracks and lanes ---- */
function plan(graph) {
  const at = new Map(); graph.place.forEach((band, b) => band.forEach((stack, c) => stack.forEach((id, s) => at.set(id, { b, c, s }))));
  const below = new Set();
  const lines = graph.edges.map((edge, i) => {
    const f = at.get(edge.from), t = at.get(edge.to), rows = edge.fromRow || edge.toRow, line = { i, edge, f, t, label: labelWidth(edge.label) };
    const down = f.b === t.b && f.c === t.c && t.s === f.s + 1 && !rows && !below.has(edge.from); if (down) below.add(edge.from);
    return Object.assign(line, { route: edge.from === edge.to ? 'side' : down ? 'down' : t.c === f.c + 1 ? 'elbow' : 'channel', channels: channelsOf(f, t), ch: 0 });
  });
  const ports = new Map(), order = { ports: [], tracks: fill(most(graph.place.map((b) => b.length)) + 1, () => []), lanes: lines.map((l) => l.i) };
  for (const l of lines) {
    if (l.route === 'down') continue;
    const add = (id, side, end, row, own, other) => { const k = `${id} ${side}`; if (!ports.has(k)) ports.set(k, []); ports.get(k).push({ line: l, end, row, box: id, rank: l.route === 'side' ? 9 : l.route === 'elbow' ? (other.b - own.b) / 9 + other.s / 99 : l.channels[0] <= own.b ? -9 : 9 }); };
    add(l.edge.from, 'right', 'from', l.edge.fromRow, l.f, l.t); add(l.edge.to, l.route === 'side' ? 'right' : 'left', 'to', l.edge.toRow, l.t, l.f);
    const tracks = l.route === 'channel' ? [['out', l.f.c + 1], ['in', l.t.c]] : [[l.route, l.f.c + 1]];
    for (const [part, gap] of tracks) order.tracks[gap].push({ line: l, part });
  }
  const turn = ['side', 'out', 'elbow', 'in']; for (const list of order.tracks) list.sort((a, b) => turn.indexOf(a.part) - turn.indexOf(b.part));
  order.ports = [...ports.values()].map((list) => list.sort((a, b) => a.rank - b.rank));
  return { lines, order };
}
// The channels a line may use, the usual one first: channel b stands above band b.
function channelsOf(f, t) {
  if (f.b === t.b) return [f.b, f.b + 1];
  return t.b > f.b ? fill(t.b - f.b, (i) => t.b - i) : fill(f.b - t.b, (i) => t.b + 1 + i);
}

/* ---- one picture of one order ---- */
function draw(graph, { w, heightOf, rowY }, { lines, order }, extra) {
  const maxRows = maxRowsOf(graph.kind), bands = graph.place.length, columns = order.tracks.length - 1;
  // channels: lines that do not pass the same gap share a lane
  const lanes = fill(bands + 1, () => []), span = (l) => [Math.min(l.f.c + 1, l.t.c), Math.max(l.f.c + 1, l.t.c)];
  for (const i of order.lanes) {
    const l = lines[i]; if (l.route !== 'channel') continue;
    const [lo, hi] = span(l), all = lanes[l.channels[l.ch]]; let n = all.findIndex((lane) => lane.every((o) => span(o)[1] < lo || span(o)[0] > hi));
    if (n < 0) n = all.push([]) - 1; all[n].push(l); l.lane = n;
  }
  // from top to bottom
  const boxes = new Map(graph.boxes.map((b) => [b.id, { ...b, h: heightOf(b, maxRows) + (extra.get(b.id) ?? 0) }])), laneTop = [], heads = []; let y = 0;
  graph.place.forEach((band, b) => {
    laneTop[b] = y; y += AIR + LANE * lanes[b].length;
    const texts = b === 0 && graph.heads?.length ? graph.heads.slice(0, columns) : graph.bands?.[b] ? [graph.bands[b]] : [];
    if (texts.length) { texts.forEach((text, c) => heads.push({ text, c, y })); y += HEAD; }
    y = most([y, ...band.map((stack) => { let at = y; for (const id of stack) { const q = boxes.get(id); q.y = at; at += q.h + STACK; } return at - STACK; })]);
  });
  laneTop[bands] = y; const h = y + AIR + LANE * lanes[bands].length;

  // ports: a row has one place, the others stand around it in their order; a line between two boxes of one height runs straight
  const pairs = new Map();
  for (const list of order.ports) {
    const free = list.filter((p) => !p.row), k = free.findIndex((p) => straight(p)); if (k >= 0) { const p = free[k]; pairs.set(p.line, [...(pairs.get(p.line) ?? []), p]); }
    for (const p of list) { const q = boxes.get(p.box); if (p.row) p.y = q.y + rowY(q, p.row, maxRows); }
    free.forEach((p) => { p.y = boxes.get(p.box).y + (free.length === 1 || k === 0 ? TITLE : free.length === 2 && k < 0 ? TITLE - PORT / 2 : TITLE - PORT); });
  }
  function straight({ line: l }) { return l.route === 'elbow' && !l.bent && !l.edge.fromRow && !l.edge.toRow && boxes.get(l.edge.from).y === boxes.get(l.edge.to).y; }
  const apart = (a, b) => (a.end === 'to' && b.end === 'to' && a.line.label && b.line.label && !lands(a) && !lands(b) ? LANE : a.row || b.row ? PORT - 0.5 : PORT);
  function lands({ line: l }) { return l.route === 'channel' && l.f.c + 1 !== l.t.c; } // its label stands in the channel
  for (let moved = true, n = 0; moved && n < 50; n++) {
    moved = false; const to = (p, v) => { if (v > p.y) { p.y = v; moved = true; } };
    for (const list of order.ports) {
      const fixed = list.filter((p) => p.row).sort((a, b) => a.y - b.y); let last = null;
      for (const p of list) { if (p.row) continue; if (last) to(p, last.y + apart(last, p)); for (const f of fixed) if (Math.abs(f.y - p.y) < apart(f, p)) to(p, f.y + apart(f, p)); last = p; }
    }
    for (const [a, b] of pairs.values()) if (b) { to(a, b.y); to(b, a.y); }
  }
  for (const p of order.ports.flat()) { p.line[p.end] = p.y; const q = boxes.get(p.box), over = p.row ? 0 : p.y + FOOT - q.y - q.h; if (over > 0) return pairs.has(p.line) ? { bent: p.line } : { grow: q.id, by: over }; }

  // tracks of a gap: two upright parts beside one another, or two level parts at one height, keep their order; all others may share a place
  const yOf = (l) => laneTop[l.channels[l.ch]] + AIR / 2 + 1 + LANE * l.lane, wide = [], place = new Map();
  for (const [c, list] of order.tracks.entries()) {
    const parts = list.filter((t) => t.line.route !== 'elbow' || t.line.from !== t.line.to).map((t) => { // a straight line needs no track
      const l = t.line, ends = t.part === 'out' ? [l.from, yOf(l)] : t.part === 'in' ? [yOf(l), l.to] : [l.from, l.to];
      return { ...t, lo: least(ends), hi: most(ends), left: t.part === 'in' ? [] : t.part === 'side' ? ends : [l.from], right: t.part === 'in' || t.part === 'elbow' ? [l.to] : [], n: 0 };
    });
    const flat = list.filter((t) => t.line.route === 'elbow' && t.line.from === t.line.to);
    const first = (a, b) => a.line !== b.line && a.left.some((p) => b.right.some((q) => Math.abs(p - q) < NEAR)); // a leaves at the height where b arrives: a turns off before b comes in
    const rest = [...parts], sorted = [];
    while (rest.length) {
      const k = rest.findIndex((t) => !rest.some((o) => o !== t && first(o, t)));
      if (k < 0) return { turn: (rest.find((t) => t.part === 'elbow') ?? rest[0]).line };
      const [t] = rest.splice(k, 1); t.n = most([0, ...sorted.filter((o) => first(o, t) || (o.lo < t.hi + APART && t.lo < o.hi + APART)).map((o) => o.n + 1)]); sorted.push(t);
    }
    for (const s of flat) for (const t of parts) if (t.line !== s.line && ((t.left.some((v) => Math.abs(v - s.line.from) < NEAR) && !oneRow(t.line, s.line, 'from')) || (t.right.some((v) => Math.abs(v - s.line.from) < NEAR) && !oneRow(t.line, s.line, 'to')))) return { turn: t.part === 'elbow' ? t.line : s.line };
    for (const t of parts) place.set(`${t.line.i} ${t.part}`, FIRST + TRACK * t.n);
    const text = most([0, ...list.filter((t) => t.part === 'elbow' || (t.part === 'in' && t.line.f.c + 1 === t.line.t.c)).map((t) => t.line.label)]);
    wide.push(Math.max(c && c < columns ? GAP : EDGE, 20 + TRACK * most([0, ...parts.map((t) => t.n + 1)]) + text));
  }
  // from left to right: the gaps take what they need, the boxes share the rest
  const width = Math.floor(Math.min(WIDE, Math.max(NARROW, (w - wide.reduce((a, b) => a + b, 0)) / columns))), left = [], gap = []; let x = 0;
  for (let c = 0; c <= columns; c++) { gap[c] = x; x += wide[c]; left[c] = x; if (c < columns) x += width; }
  graph.place.forEach((band) => band.forEach((stack, c) => stack.forEach((id) => Object.assign(boxes.get(id), { x: left[c], w: width }))));

  const edges = lines.map((l) => {
    const a = boxes.get(l.edge.from), b = boxes.get(l.edge.to), out = a.x + a.w, xOf = (part, c) => gap[c] + (place.get(`${l.i} ${part}`) ?? 0); let points, labelAt = null;
    if (l.route === 'down') { const px = a.x + Math.min(width / 2, width - PAD - l.label); points = [[px, a.y + a.h], [px, b.y]]; labelAt = [px + PAD / 2 + l.label / 2, (a.y + a.h + b.y) / 2]; }
    else if (l.route === 'channel') {
      const p = xOf('out', l.f.c + 1), q = xOf('in', l.t.c), cy = yOf(l), [lo, hi] = span(l);
      points = [[out, l.from], [p, l.from], [p, cy], [q, cy], [q, l.to], [b.x, l.to]]; labelAt = lo < hi ? [left[(lo + hi - 1) >> 1] + width / 2, cy] : [b.x - TIP - l.label / 2, l.to];
    } else if (l.route === 'side') { const p = xOf('side', l.f.c + 1); points = [[out, l.from], [p, l.from], [p, l.to], [out, l.to]]; }
    else { const p = xOf('elbow', l.t.c); points = l.from === l.to ? [[out, l.from], [b.x, l.to]] : [[out, l.from], [p, l.from], [p, l.to], [b.x, l.to]]; labelAt = [b.x - TIP - l.label / 2, l.to]; }
    const covered = labelAt && l.route !== 'down' && labelAt[1] === l.to && lines.some((o) => o !== l && oneRow(o, l, 'to')); // on a part that two lines share: the title of the line says it
    return { ...l.edge, route: l.route, points, labelAt: l.edge.label && !covered ? labelAt : null };
  });
  return { w: x, h, maxRows, boxes: graph.boxes.map((b) => boxes.get(b.id)), edges, heads: heads.map((t) => ({ x: left[t.c], y: t.y, w: width, text: t.text })) };
}

/* ---- the order with the fewest crossings ---- */
function cost(p) {
  const level = [], upright = []; let length = 0, bends = 0, cuts = 0;
  p.edges.forEach((e, i) => { bends += e.points.length; e.points.slice(1).forEach(([x2, y2], k) => { const [x1, y1] = e.points[k]; length += Math.abs(x2 - x1) + Math.abs(y2 - y1); (y1 === y2 ? level : upright).push([i, x1, y1, x2, y2]); }); });
  for (const [i, x1, y, x2] of level) for (const [j, x, y1, , y2] of upright) if (i !== j && x > Math.min(x1, x2) - 1 && x < Math.max(x1, x2) + 1 && y > Math.min(y1, y2) - 1 && y < Math.max(y1, y2) + 1) cuts++;
  return cuts * 300 + bends * 20 + length + p.h * 4;
}
const oneRow = (a, b, end) => a.edge[end] === b.edge[end] && a[end] === b[end]; // one port: only lines at one row share it (rows behind "n more" are one row)
const swap = (list, i) => () => { [list[i], list[i + 1]] = [list[i + 1], list[i]]; };
function movesOf({ lines, order }) {
  const swaps = (list, may = () => true) => list.slice(1).flatMap((_, i) => (may(list[i], list[i + 1]) ? [{ go: swap(list, i), back: swap(list, i) }] : []));
  const passing = lines.filter((l) => l.route === 'channel'); order.lanes = passing.map((l) => l.i);
  return [...passing.filter((l) => l.channels.length > 1).flatMap((l) => l.channels.slice(1).map((_, k) => { let was; return { go() { was = l.ch; l.ch = (l.ch + k + 1) % l.channels.length; }, back() { l.ch = was; } }; })),
    ...swaps(order.lanes), ...order.tracks.flatMap((list) => swaps(list)), ...order.ports.flatMap((list) => swaps(list, (a, b) => !a.row && !b.row))];
}

export function layoutGraph(graph, sizes) {
  const known = plan(graph), extra = new Map(); let best;
  while (!(best = draw(graph, sizes, known, extra)).edges) {
    if (best.grow) extra.set(best.grow, (extra.get(best.grow) ?? 0) + best.by); // more lines at a box than its side holds: a taller box
    else if (best.bent) best.bent.bent = true; // straight would pull the other box down with it
    else { // two lines that change rows inside one gap: one of them goes through the channel
      const l = best.turn, list = known.order.tracks[l.t.c]; l.route = 'channel';
      list.splice(list.findIndex((t) => t.line === l), 1, { line: l, part: 'out' }); list.push({ line: l, part: 'in' });
    }
  }
  const moves = movesOf(known); let low = cost(best), tries = Math.min(4000, TRIES / graph.edges.length ** 2);
  for (let better = true; better && tries > 0;) {
    better = false;
    for (const move of moves) {
      if (tries-- <= 0) break;
      move.go(); const p = draw(graph, sizes, known, extra), c = p.edges ? cost(p) : Infinity;
      if (c < low) { low = c; best = p; better = true; } else move.back();
    }
  }
  return best;
}
