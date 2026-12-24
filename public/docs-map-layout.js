// Delta 2026-12-24 (T-0241): where each part of the Docs map stands. Pure: the map of /api/docs/map and the view state go in, boxes and lines come out.
//   layoutHomes(map, state, { w, h })            the first view: one UML package per home, a line per pair of homes
//   layoutPackage(map, state, { w, h })          one open home: bands of class boxes, stubs to other homes, the marks and lines of state.file
//   layoutNear(map, state, { w, h, detail })     one file and what it links to; detail = the file payload, for the names of what was not found
//   -> { view, w, h, boxes: [{ id, type, x, y, w, h, ... }], arrows: [{ from, to, kind, n, points, label, labelAt }], ... }. labelAt = the middle of the words.
//   bandsOf(files, cap, { bands, shown })        files: { path, group, name, in, archive } -> headings from top to bottom, open or folded
//   wayTo(map, state, fileId)                    the state in which that file is drawn in its package (for a pick of the search)
// state.bands[key] and state.groups[key]: true = the reader turned it, so it stands the other way round than at first. state.shown[key]: how many
// boxes in all (150 at first; "n more" = 150 more). state.shown.links: how many home lines (12 at first, Infinity = all).

export const CAP = 150; export const LINES = 12;
const HOME = { w: 240, h: 168, tab: 20, gx: 80, gy: 64 }; const NAMES = 4;
const CLASS = { w: 220, h: 76, gx: 24, gy: 20 }; const HEAD = 28;
const ROW = { w: 220, h: 28, pitch: 34 }; const STUB = { w: 180, h: 28, gap: 12, line: 34 };
const AIR = 12; // px free above the first row
const INK = 5.8; // px of one letter at 11 px

/* ---- the payload as objects, read once per map ---- */
const read = new WeakMap();
export function readMap(map) {
  let v = read.get(map); if (v) return v;
  const objects = (cols, rows) => rows.map((r, i) => { const o = { i }; cols.forEach((c, k) => { o[c] = r[k]; }); return o; });
  const homes = map.homes.map((h, i) => ({ ...h, i, pkgs: [], list: [], names: new Map() }));
  const pkgs = map.packages.map((p, i) => ({ ...p, i })); for (const p of pkgs) homes[p.home].pkgs.push(p);
  const files = objects(map.fileCols, map.files);
  for (const f of files) { const p = pkgs[f.pkg]; const h = homes[p.home]; f.home = h.i; f.kind = h.kind; f.group = p.path; f.groupKey = p.id; f.archive = p.archive; f.to = []; f.by = []; h.list.push(f); h.names.set(f.name, (h.names.get(f.name) ?? 0) + 1); }
  // a home full of SKILL.md: the folder tells them apart
  for (const f of files) f.title = homes[f.home].names.get(f.name) > 1 && f.path.includes('/') ? f.path.split('/').slice(-2).join('/') : f.name;
  const links = objects(map.linkCols, map.links); for (const l of links) { l.word = map.kinds[l.kind]; files[l.from].to.push(l); files[l.to].by.push(l); }
  for (const h of homes) h.root = (h.pkgs.find((p) => p.path === '') ?? h.pkgs[0])?.id ?? h.id;
  v = { homes, pkgs, files, links, file: new Map(files.map((f) => [f.id, f])), home: new Map(pkgs.map((p) => [p.id, homes[p.home]])) };
  read.set(map, v); return v;
}
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const mostLinked = (a, b) => b.in - a.in || byName(a.title ?? a.name, b.title ?? b.name) || byName(a.path, b.path);
const spread = (n, step) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);

/* ---- right-angled lines through the gaps of a grid ---- */
// g: { x: [column left], rows: [y], w, h, gx, gy, pad: [px free beside the lanes, across and down], up, down, sideways, foot: [lo, hi], head: [lo, hi], side: [lo, hi], most }
// a, b of a line: { col, row }. A line goes straight between two facing edges, else out of a into the gap under its row (above it when both ends stand in the
// last row), along to the gap beside b, and into the side of b. Each line has a port and a lane of its own.
function route(lines, g) {
  const last = g.rows.length - 1; const uses = new Map(); const put = (k, l) => { const list = uses.get(k) ?? []; list.push(l); uses.set(k, list); return list; };
  const straight = new Map(); const nth = (k) => { const n = straight.get(k) ?? 0; straight.set(k, n + 1); return Math.ceil(n / 2) * (n % 2 ? 14 : -14); };
  for (const l of lines) {
    const { a, b } = l; const dr = b.row - a.row; const dc = b.col - a.col;
    if (!dr && Math.abs(dc) === 1) { const y = g.rows[a.row] + g.sideways + nth(`h ${a.row} ${Math.min(a.col, b.col)}`); l.points = dc > 0 ? [[g.x[a.col] + g.w, y], [g.x[b.col], y]] : [[g.x[a.col], y], [g.x[b.col] + g.w, y]]; continue; }
    if (!dc && Math.abs(dr) === 1 && Math.abs(g.rows[b.row] - g.rows[a.row]) === g.h + g.gy) { const x = g.x[a.col] + g.upright + nth(`v ${Math.min(a.row, b.row)} ${a.col}`); l.points = dr > 0 ? [[x, g.rows[a.row] + g.h], [x, g.rows[b.row]]] : [[x, g.rows[a.row]], [x, g.rows[b.row] + g.h]]; continue; }
    l.top = g.lift && last > 0 && a.row === last && b.row === last; l.gap = l.top ? a.row - 1 : a.row;
    l.left = dc > 0 || (dc === 0 && a.col === g.x.length - 1 && a.col > 0); l.lane = l.left ? b.col - 1 : b.col; // the gap beside b, on the side of a
    put(`port ${a.row} ${a.col} ${l.top ? 'top' : 'foot'}`, l); put(`side ${b.row} ${b.col} ${l.left ? 'l' : 'r'}`, l); put(`across ${l.gap}`, l); put(`down ${l.lane}`, l);
  }
  const bent = lines.filter((l) => !l.points); const lists = [...uses.entries()];
  for (const [k, list] of lists) { const across = (l) => l.b.col * 2 - (l.left ? 1 : 0); list.sort((p, q) => (k.startsWith('side') ? p.a.row - q.a.row : across(p) - across(q)) || p.i - q.i); }
  // n places on an edge, the closest to its middle first, never on a taken one
  const ports = (n, [lo, hi], mid, taken, most) => {
    for (let step = most; ; step = step > 14 ? Math.max(14, step - 2) : step * 0.9) {
      const at = []; for (let k = 0; at.length < n; k++) { const two = k ? [mid + k * step, mid - k * step] : [mid]; if (two.every((p) => p < lo || p > hi)) break; for (const p of two) if (p >= lo && p <= hi && at.length < n && taken.every((t) => Math.abs(t - p) >= Math.min(9, step))) at.push(p); }
      if (at.length === n || step < 0.5) return at.sort((p, q) => p - q);
    }
  };
  const trace = () => {
    for (const [k, list] of lists) {
      const [what, p, q, edge] = k.split(' '); const n = list.length;
      if (what === 'across') { const s = spread(n, Math.min(6, (g.gy - g.pad[1]) / n)); list.forEach((l, i) => { l.y = g.rows[p] + g.h + g.gy / 2 + s[i]; }); }
      else if (what === 'down') { const s = spread(n, Math.min(6, (g.gx - g.pad[0]) / n)); list.forEach((l, i) => { l.x = g.x[p] + g.w + g.gx / 2 + s[i]; }); }
      else if (what === 'port') { const range = edge === 'top' ? g.head : g.foot; const s = ports(n, range, edge === 'top' ? g.upright : (range[0] + range[1]) / 2, edge === 'top' ? [g.upright] : [], g.most); list.forEach((l, i) => { l.px = g.x[q] + s[i]; }); }
      else { const s = ports(n, g.side, g.sideways + (edge === 'r' ? 7 : 0), [g.sideways], 14); list.forEach((l, i) => { l.ty = g.rows[p] + s[i]; }); }
    }
    for (const l of bent) { const end = l.left ? g.x[l.b.col] : g.x[l.b.col] + g.w; l.points = [[l.px, l.top ? g.rows[l.a.row] : g.rows[l.a.row] + g.h], [l.px, l.y], [l.x, l.y], [l.x, l.ty], [end, l.ty]]; }
  };
  trace();
  // Neighbours in a lane or on an edge change places as long as fewer lines cross.
  if (bent.length > 1 && bent.length <= 24) {
    const crossings = () => { let n = 0; for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) n += crossed(lines[i].points, lines[j].points); return n; };
    let best = crossings(); for (let pass = 0; pass < 5 && best; pass++) { const was = best; for (const [, list] of lists) for (let i = 1; i < list.length; i++) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; trace(); const now = crossings(); if (now < best) best = now; else [list[i - 1], list[i]] = [list[i], list[i - 1]]; } trace(); if (best === was) break; }
  }
}
function crossed(p, q) {
  let n = 0;
  for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) {
    const [a, b, c, d] = [p[i - 1], p[i], q[j - 1], q[j]]; if ((a[0] === b[0]) === (c[0] === d[0])) continue; const [u, v, s, t] = a[0] === b[0] ? [a, b, c, d] : [c, d, a, b]; // u-v goes down, s-t across
    if (u[0] > Math.min(s[0], t[0]) && u[0] < Math.max(s[0], t[0]) && s[1] > Math.min(u[1], v[1]) && s[1] < Math.max(u[1], v[1])) n++;
  }
  return n;
}
// The words of a line stand beside it, close to where it starts, on no box and on no other words, and on another line only when there is no other place.
function labels(arrows, boxes, size) {
  const taken = []; const meets = (r, b) => r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h; const segs = arrows.flatMap((a) => a.points.slice(1).map((p, i) => { const o = a.points[i]; const f = (a.width ?? 1.5) / 2 + 1; return { x: Math.min(p[0], o[0]) - f, y: Math.min(p[1], o[1]) - f, w: Math.abs(p[0] - o[0]) + 2 * f, h: Math.abs(p[1] - o[1]) + 2 * f }; }));
  for (const a of arrows) {
    const w = a.label.length * INK + 6; const h = 14; let best = null; let far = 0;
    for (let i = 1; i < a.points.length; i++) {
      const [p, q] = [a.points[i - 1], a.points[i]]; const len = Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]); const up = p[0] === q[0]; const dir = [Math.sign(q[0] - p[0]), Math.sign(q[1] - p[1])]; const off = (up ? w / 2 : h / 2) + (a.width ?? 1.5) / 2 + 2;
      for (let d = up ? h / 2 + 2 : w / 2 + 2; d <= Math.max(len, up ? h / 2 + 2 : w / 2 + 2); d += 4) for (const side of up ? [1, -1] : [-1, 1]) {
        const c = up ? [p[0] + side * off, p[1] + dir[1] * d] : [p[0] + dir[0] * d, p[1] + side * off]; const r = { x: c[0] - w / 2, y: c[1] - h / 2, w, h };
        if (r.x < 0 || r.y < 0 || r.x + w > size.w || r.y + h > size.h || boxes.some((b) => meets(r, b)) || taken.some((b) => meets(r, b))) continue;
        const cost = far + d + 90 * segs.filter((s) => meets(r, s)).length; if (!best || cost < best.cost) best = { cost, c, r };
      }
      far += len;
    }
    a.labelAt = best ? best.c : null; if (best) taken.push(best.r);
  }
}
const count = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/* ---- the first view ---- */
export function layoutHomes(map, state, { w }) {
  const v = readMap(map); const off = new Set(state.off ?? []); const seen = v.homes.filter((h) => !off.has(h.id));
  const cols = Math.min(Math.max(2, Math.min(5, Math.floor((w + HOME.gx) / (HOME.w + HOME.gx)))), Math.max(1, seen.length)); const left = Math.max(0, Math.round((w - cols * (HOME.w + HOME.gx) + HOME.gx) / 2));
  const at = new Map(); const boxes = seen.map((h, i) => {
    const cell = { col: i % cols, row: Math.floor(i / cols) }; at.set(h.i, cell); const top = [...h.list].sort(mostLinked).slice(0, NAMES);
    return { id: h.root, type: 'home', x: left + cell.col * (HOME.w + HOME.gx), y: AIR + cell.row * (HOME.h + HOME.gy), w: HOME.w, h: HOME.h, home: h.id, kind: h.kind, label: h.label, files: h.files, found: h.found, missing: h.pkgs.reduce((n, p) => n + p.missing, 0), top: top.map((f) => ({ id: f.id, name: f.title })), more: Math.max(0, h.files - top.length) };
  });
  const rows = Math.ceil(seen.length / cols); const size = { w, h: rows ? AIR + rows * (HOME.h + HOME.gy) - HOME.gy : 0 };
  const pairs = new Map();
  for (const l of v.links) { const [a, b] = [v.files[l.from].home, v.files[l.to].home]; if (a === b || !at.has(a) || !at.has(b)) continue; const [p, q] = a < b ? [a, b] : [b, a]; const k = `${p} ${q}`; const pair = pairs.get(k) ?? { p, q, there: 0, back: 0 }; pair[a === p ? 'there' : 'back'] += l.n; pairs.set(k, pair); }
  const all = [...pairs.values()].sort((a, b) => b.there + b.back - a.there - a.back || a.p - b.p || a.q - b.q); const drawn = all.slice(0, state.shown?.links ?? LINES);
  const lines = drawn.map((pair, i) => ({ i, pair, a: at.get(pair.p), b: at.get(pair.q) })); // the config order is the grid order: a never stands below b
  if (rows === 1 && lines.some((l) => Math.abs(l.a.col - l.b.col) > 1)) size.h += HOME.gy;
  route(lines, { x: Array.from({ length: cols }, (_, c) => left + c * (HOME.w + HOME.gx)), rows: Array.from({ length: rows }, (_, r) => AIR + r * (HOME.h + HOME.gy)), w: HOME.w, h: HOME.h, gx: HOME.gx, gy: HOME.gy, pad: [24, 16], lift: true, upright: 48, sideways: 94, foot: [104, 230], head: [6, 90], side: [30, 160], most: 44 });
  const arrows = lines.map(({ pair, points }) => {
    const [n, back] = pair.there ? [pair.there, pair.back] : [pair.back, 0]; const [from, to] = pair.there ? [pair.p, pair.q] : [pair.q, pair.p]; const total = n + back;
    return { from: v.homes[from].root, to: v.homes[to].root, kind: 'home', n, back, width: total >= 100 ? 4 : total >= 10 ? 2.5 : 1.5, points: pair.there ? points : [...points].reverse(), label: back ? `${count(n)} / ${count(back)}` : count(n), labelAt: null };
  });
  labels(arrows, boxes, size);
  return { view: 'homes', ...size, boxes, arrows, moreLinks: all.length - drawn.length };
}

/* ---- bands ---- */
// A band over the cap, or an archive, opens to its next folders; with none left it shows the most linked files first and a tile for the rest.
export function bandsOf(files, cap = CAP, { bands = {}, shown = {} } = {}) {
  const groups = new Map(); for (const f of files) { const path = f.group ?? (f.path.includes('/') ? f.path.split('/')[0] : ''); const g = groups.get(path) ?? { key: f.groupKey ?? path, path, label: path, archive: Boolean(f.archive), all: [] }; g.all.push(f); groups.set(path, g); }
  // a home with one file in each folder (skills): one band, not a heading for each box
  const single = [...groups.values()].filter((g) => g.path && g.all.length === 1 && !g.archive);
  if (single.length > 2) { const root = groups.get('') ?? { key: '.', path: '', label: '', archive: false, all: [] }; groups.set('', { ...root, all: [...root.all, ...single.flatMap((g) => g.all)] }); for (const g of single) groups.delete(g.path); }
  const split = (node) => {
    if (!node.path) return null; const under = `${node.path}/`; const kids = new Map(); const here = [];
    for (const f of node.all) { const rest = f.path.startsWith(under) ? f.path.slice(under.length) : f.path; const cut = rest.indexOf('/'); if (cut < 0 || !f.path.startsWith(under)) here.push(f); else { const path = under + rest.slice(0, cut); const k = kids.get(path) ?? { key: `${node.key}/${rest.slice(0, cut)}`, path, label: path, archive: node.archive, all: [] }; k.all.push(f); kids.set(path, k); } }
    if (!kids.size) return null; return [...(here.length ? [{ key: `${node.key}/.`, path: null, label: `${node.path}/*.md`, archive: node.archive, all: here }] : []), ...[...kids.values()].sort((a, b) => byName(a.path, b.path))];
  };
  const out = [];
  const walk = (nodes, depth) => {
    let total = 0;
    for (const node of nodes) {
      const kids = node.archive || node.all.length > cap ? split(node) : null; const size = Math.min(node.all.length, cap);
      const first = node.archive ? false : kids ? nodes.length === 1 : total + size <= cap; if (first && !kids) total += size;
      const open = Boolean(bands[node.key]) !== first; const most = shown[node.key] ?? cap;
      const list = !open || kids ? [] : [...node.all].sort(node.all.length > cap ? mostLinked : (a, b) => byName(a.path, b.path)).slice(0, most);
      out.push({ key: node.key, path: node.path, label: node.label, depth, count: node.all.length, open, archive: node.archive, splits: Boolean(kids), files: list, more: open && !kids ? node.all.length - list.length : 0, all: node.all });
      if (open && kids) walk(kids, depth + 1);
    }
  };
  walk([...groups.values()].sort((a, b) => byName(a.path, b.path)), 0); return out;
}
export function wayTo(map, state, id) {
  const v = readMap(map); const f = v.file.get(id); if (!f) return null; const h = v.homes[f.home];
  const next = { ...state, view: 'package', pkg: h.root, file: id, bands: { ...state.bands }, shown: { ...state.shown }, off: (state.off ?? []).filter((x) => x !== h.id) };
  for (let i = 0; i < 20; i++) {
    const mine = bandsOf(h.list, CAP, next).filter((b) => b.all.includes(f)); if (mine.some((b) => b.files.includes(f))) break; const deep = mine.at(-1);
    if (!deep.open) { if (next.bands[deep.key]) delete next.bands[deep.key]; else next.bands[deep.key] = true; } else next.shown[deep.key] = deep.files.length + CAP;
  }
  return next;
}

/* ---- an open package ---- */
const middleCut = (s, n) => (s.length <= n ? s : `${s.slice(0, Math.ceil((n - 3) * 0.4))}...${s.slice(-Math.floor((n - 3) * 0.6))}`);
const classBox = (f, x, y, name = f.title) => ({ id: f.id, file: f.id, type: 'class', x, y, w: CLASS.w, h: CLASS.h, kind: f.kind, name, path: f.path, pathShort: middleCut(f.path, 24), lines: f.lines, bytes: f.bytes, big: Boolean(f.big), purpose: f.purpose, in: f.in, out: f.out, mark: null });
export function layoutPackage(map, state, { w }) {
  const v = readMap(map); const h = v.home.get(state.pkg); if (!h) return { view: 'package', w, h: 0, boxes: [], arrows: [], moreStubs: 0, gone: true };
  const cols = Math.max(1, Math.floor((w + CLASS.gx) / (CLASS.w + CLASS.gx))); const wide = cols * (CLASS.w + CLASS.gx) - CLASS.gx; const left = Math.max(0, Math.round((w - wide) / 2)); const x = Array.from({ length: cols }, (_, c) => left + c * (CLASS.w + CLASS.gx));
  const boxes = []; const rows = []; const at = new Map(); let y = 0; const picked = v.file.get(state.file); const off = new Set(state.off ?? []);
  // the ways out, in one or two lines at the top: they stay in place when a band opens
  const ways = new Map(); for (const f of h.list) for (const l of f.to) { const to = v.homes[v.files[l.to].home]; if (to !== h && !off.has(to.id)) ways.set(to, (ways.get(to) ?? 0) + l.n); }
  const outs = [...ways].sort((a, b) => b[1] - a[1] || a[0].i - b[0].i); const stubs = outs.slice(0, 12); const fit = Math.max(1, Math.floor((wide + STUB.gap) / (STUB.w + STUB.gap)));
  stubs.forEach(([to, n], i) => boxes.push({ id: `stub:${to.root}`, type: 'stub', x: left + (i % fit) * (STUB.w + STUB.gap), y: AIR + Math.floor(i / fit) * STUB.line, w: STUB.w, h: STUB.h, pkg: to.root, kind: to.kind, label: to.label, n, mark: Boolean(picked?.to.some((l) => v.files[l.to].home === to.i)) }));
  y = AIR + Math.ceil(stubs.length / fit) * STUB.line;
  for (const b of bandsOf(h.list, CAP, state)) {
    const inset = Math.min(b.depth, 4) * 12; boxes.push({ id: `band:${b.key}`, type: 'band', x: left + inset, y, w: CLASS.w - inset, h: HEAD, key: b.key, label: b.label || h.label, count: b.count, open: b.open, depth: b.depth, archive: b.archive }); y += HEAD + 8;
    if (!b.files.length) continue; const cells = b.files.length + (b.more ? 1 : 0); const first = rows.length;
    for (let r = 0; r < Math.ceil(cells / cols); r++) rows.push(y + r * (CLASS.h + CLASS.gy));
    const names = new Map(); for (const f of b.all) names.set(f.name, (names.get(f.name) ?? 0) + 1); // the heading says the folder: only what is there twice needs it again
    b.files.forEach((f, i) => { const cell = { col: i % cols, row: first + Math.floor(i / cols) }; at.set(f.id, cell); boxes.push(classBox(f, x[cell.col], rows[cell.row], names.get(f.name) > 1 ? f.title : f.name)); });
    if (b.more) boxes.push({ id: `more:${b.key}`, type: 'more', x: x[(cells - 1) % cols], y: rows.at(-1), w: CLASS.w, h: CLASS.h, key: b.key, count: b.more, shown: b.files.length });
    y = rows.at(-1) + CLASS.h + CLASS.gy;
  }
  const arrows = [];
  if (picked && at.has(picked.id)) {
    const ends = []; for (const [side, list, end] of [['out', picked.to, 'to'], ['in', picked.by, 'from']]) { const seen = new Set(); for (const l of list) { const o = v.files[l[end]]; if (!at.has(o.id) || seen.has(o.id)) continue; seen.add(o.id); ends.push({ side, o, word: l.word, n: l.n }); } }
    const mark = new Map(); for (const e of ends) { const m = mark.get(e.o.id); if (m) m.both = true; else mark.set(e.o.id, { side: e.side, kind: e.word, both: false }); }
    for (const b of boxes) if (b.type === 'class') b.mark = mark.get(b.id) ?? null;
    if (mark.size <= LINES) {
      const lines = ends.map((e, i) => ({ i, e, a: at.get(picked.id), b: at.get(e.o.id) }));
      route(lines, { x, rows, w: CLASS.w, h: CLASS.h, gx: CLASS.gx, gy: CLASS.gy, pad: [8, 4], lift: false, upright: 24, sideways: 38, foot: [44, 210], head: [6, 90], side: [8, 68], most: 14 });
      for (const { e, points } of lines) arrows.push({ from: e.side === 'out' ? picked.id : e.o.id, to: e.side === 'out' ? e.o.id : picked.id, kind: e.word, n: e.n, width: 1.5, points: e.side === 'out' ? points : [...points].reverse(), label: e.word, labelAt: null }); // the word stands on the marked box
    }
  }
  return { view: 'package', w, h: y, boxes, arrows, home: h.id, label: h.label, moreStubs: outs.length - stubs.length };
}

/* ---- one file and its neighbours ---- */
export function layoutNear(map, state, { w, h, detail = null }) {
  const v = readMap(map); const f = v.file.get(state.file); if (!f) return { view: 'near', w, h: 0, boxes: [], arrows: [], heads: [], gone: true };
  const off = new Set(state.off ?? []); const fit = Math.max(4, Math.floor((h - 76) / ROW.pitch)); const kinds = map.kinds; const far = (o) => (o.home === f.home ? '' : v.homes[o.home].label);
  const used = new Set([f.id]); const own = (id, side, kind) => { let k = id; if (used.has(k)) k = `${id}:${side}:${kind}`; used.add(k); return k; };
  const side = (dir, links, end) => {
    const rows = links.map((l) => ({ l, o: v.files[l[end]] })).filter(({ o }) => !off.has(v.homes[o.home].id)).sort((a, b) => a.l.kind - b.l.kind || byName(a.o.title, b.o.title) || byName(a.o.path, b.o.path));
    const row = ({ l, o }, inside = false) => ({ id: own(o.id, dir, l.word), file: o.id, type: 'row', side: dir, kind: l.word, homeKind: o.kind, name: o.title, path: o.path, where: far(o), n: l.n, inside });
    const ghosts = dir === 'in' ? [] : lost(f, detail); const list = []; const head = { side: dir, count: new Set(rows.map((r) => r.o.id)).size, lost: ghosts.reduce((n, g) => n + g.count, 0), hidden: links.length - rows.length };
    if (rows.length + ghosts.length <= fit) list.push(...rows.map((r) => row(r)), ...ghosts);
    else {
      const groups = new Map(); for (const r of rows) { const g = groups.get(r.o.pkg) ?? []; g.push(r); groups.set(r.o.pkg, g); }
      const big = [...groups].filter(([, g]) => g.length > 1).sort((a, b) => b[1].length - a[1].length || a[0] - b[0]); const one = [...groups].filter(([, g]) => g.length === 1).flatMap(([, g]) => g); // one file needs no group
      const push = (key, label, all, n, first, more) => { const open = Boolean(state.groups?.[key]) !== first; const words = new Set(all.map((r) => r.kind ?? r.l.word)); list.push({ id: `group:${key}`, type: 'group', side: dir, key, label, count: n, open, kind: words.size === 1 ? [...words][0] : 'mixed', ...more }); if (!open) return;
        const most = state.shown?.[key] ?? CAP; list.push(...all.slice(0, most).map((r) => (r.type ? { ...r, inside: true } : row(r, true)))); if (all.length > most) list.push({ id: `more:${key}`, type: 'more', side: dir, key, count: all.length - most, shown: most, inside: true }); };
      list.push(...one.map((r) => row(r))); if (ghosts.length <= 3) list.push(...ghosts); else push(`${dir}:lost`, 'Not found', ghosts, head.lost, ghosts.length <= 8, { why: 'missing' });
      for (const [p, g] of big) { const pkg = v.pkgs[p]; const home = v.homes[pkg.home]; push(`${dir}:${pkg.id}`, pkg.path ? [far(g[0].o), pkg.path].filter(Boolean).join(' ') : home.label, g, g.length, big.length === 1); }
    }
    return { list, head };
  };
  const [into, out] = [side('in', f.by, 'from'), side('out', f.to, 'to')];
  const reach = Math.max(80, Math.min(280, Math.floor((w - 2 * ROW.w - CLASS.w) / 2))); const left = Math.max(0, Math.round((w - 2 * ROW.w - CLASS.w - 2 * reach) / 2)); const mid = left + ROW.w + reach; const right = mid + CLASS.w + reach;
  const tall = (s) => Math.max(0, s.list.length * ROW.pitch - (ROW.pitch - ROW.h)); const TOP = 28; const sight = Math.min(Math.max(tall(into), tall(out), CLASS.h), h - TOP - 20); const axis = TOP + sight / 2;
  const boxes = [{ ...classBox(f, mid, Math.round(axis - CLASS.h / 2)), hub: true }]; const arrows = []; const heads = []; const hub = boxes[0];
  for (const [s, x] of [[into, left], [out, right]]) {
    const y0 = tall(s) > sight ? TOP : Math.round(axis - tall(s) / 2); if (s.list.length) heads.push({ ...s.head, x, y: y0 - TOP, w: ROW.w, h: 20 });
    s.list.forEach((b, i) => { b.x = x; b.y = y0 + i * ROW.pitch; b.w = ROW.w; b.h = ROW.h; boxes.push(b); });
    // each line has its own place on the edge of the file, in the order of the rows: no two lines cross
    const ends = s.list.filter((b) => b.type !== 'more' && !(b.type === 'group' && b.open)); const step = Math.min(12, (CLASS.h - 12) / Math.max(1, ends.length - 1)); const ports = spread(ends.length, step);
    ends.forEach((b, i) => { const isOut = b.side === 'out'; const near = [isOut ? hub.x + hub.w : hub.x, axis + ports[i]]; const at = [isOut ? b.x : b.x + b.w, b.y + b.h / 2]; arrows.push({ from: isOut ? f.id : b.id, to: isOut ? b.id : f.id, kind: b.kind, n: b.type === 'group' ? b.count : b.n ?? 1, width: 1.5, points: isOut ? [near, at] : [at, near], label: b.kind !== 'mixed' ? b.kind : b.type === 'group' ? String(b.count) : '', labelAt: null, end: at, near }); });
    if (s.list.length > fit) trunks(arrows.slice(-ends.length), axis, reach);
  }
  const words = arrows.length <= 30 && !arrows.some((a) => a.turned);
  if (words) for (const a of arrows) { const [dx, dy] = [a.near[0] - a.end[0], a.near[1] - a.end[1]]; const d = a.label.length * INK / 2 + 20; if (a.label) a.labelAt = [a.end[0] + Math.sign(dx) * d, a.end[1] + dy / Math.abs(dx) * d]; }
  for (const a of arrows) { delete a.end; delete a.near; }
  return { view: 'near', w, h: Math.max(...boxes.map((b) => b.y + b.h)), boxes, arrows, heads, words };
}
// A long side: a hundred slanting lines are a black wedge. Rows of one kind that follow each other share a line down, and each has its own branch and head.
function trunks(arrows, axis, reach) {
  const runs = []; for (const a of arrows) { const r = runs.at(-1); if (r?.kind === a.kind) r.list.push(a); else runs.push({ kind: a.kind, list: [a] }); }
  const ports = spread(runs.length, Math.min(12, (CLASS.h - 12) / Math.max(1, runs.length - 1))); runs.forEach((r, i) => { r.port = axis + ports[i]; r.far = Math.max(0, r.list[0].end[1] - axis, axis - r.list.at(-1).end[1]); }); // 0 = rows on both sides of the file
  // the run whose rows start farthest away turns first, so no branch crosses the line of another run
  const step = Math.min(10, (reach - 50) / runs.length); [...runs].sort((a, b) => b.far - a.far).forEach((r, i) => { for (const a of r.list) {
    const out = Math.sign(a.end[0] - a.near[0]); const x = a.near[0] + out * (24 + i * step); const way = [[a.near[0], r.port], [x, r.port], [x, a.end[1]], a.end]; a.points = out > 0 ? way : way.reverse(); a.turned = true;
  } });
}
// What a file names and nobody has: by name when the file was read, else one row for each word with its count.
function lost(f, detail) {
  const rows = []; const named = (detail?.unresolved ?? []).filter((u) => u.why === 'missing' || u.why === 'ambiguous');
  for (const why of ['missing', 'ambiguous']) {
    const mine = named.filter((u) => u.why === why); mine.forEach((u, i) => rows.push({ id: `${why}:${i}`, type: 'ghost', side: 'out', why, kind: u.kind, name: u.want, line: u.line, n: u.n ?? 1, count: 1, candidates: u.candidates ?? [] }));
    if (!mine.length && f[why] > 0) rows.push({ id: `${why}:all`, type: 'ghost', side: 'out', why, kind: 'mixed', name: `${f[why]} ${why}`, n: f[why], count: f[why], candidates: [] });
  }
  return rows;
}
