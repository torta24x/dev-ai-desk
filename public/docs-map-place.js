// Delta 2026-12-25 (T-0251): where each box of the Docs map stands, in the look of the AC ERP System Map. Takes the place of docs-map-layout.js.
// Pure: the map of /api/docs/map and the view state go in, boxes, frames and lines for docs-box.js come out. The input is never changed.
//   layoutHomes(map, state, { w, h })          the start: one box for each folder group, a frame round each home
//   layoutPackage(map, state, { w, h })        one open folder: its files with their headings; the folders it links with on top
//   layoutNear(map, state, { w, h, detail })   one file in the middle, In at the left, Out at the right; detail = the file answer
//     -> { view, w, h, scale, first, boxes, frames, edges, rest }. edges = drawn at rest, rest = the other lines (for a picked or pointed box).
//   hopsOf(map, state, id)                     the first and second ring round a file, as boxes of the view
//   ringIn(layout, ids, seen)                  does each of these boxes stand whole in seen = { x, y, w, h }?
//   wayTo(map, state, fileId)                  the state in which that file has a box
// state: { view, pkg, sub, file, off: [home id], kinds: [file kind], only: group id, onlySub: path of a subfolder of it, shown: { [folder id]: files } };
//   off and kinds are hidden; only and onlySub = all that is in sight, also in near and the hops (sub is just the folder that is open).

export const CAP = 150, LINES = 12;
const REST = 80; // lines drawn with nothing picked; more is a grey field
const ROWS = 12, LINK_ROWS = 5; // headings of a file; when the folder is higher than two windows, only those with a link
const W = 226, GAP = 28, PITCH = W + GAP; const HEAD = 32, ROW = 19, FOOT = 19, EDGE = 1; // as docs-box.js counts
const SMALL = HEAD + FOOT, STEP = 12, BELOW = 14, CLOSE = 6; const PAD = 10, NAME = 28; // of a frame
const TOP = 28; // the words over a side of the near view
const SIDE = { least: 60, most: 240 }, AIR = 12, FIRST = 0.92; // FIRST as in branch-zoom.js

export const FILE_KINDS = [
  { kind: 'claude', sigil: 'CL' }, { kind: 'skill', sigil: 'SK' }, { kind: 'ticket', sigil: 'TK' }, { kind: 'runbook', sigil: 'RB' }, { kind: 'reference', sigil: 'RE' },
  { kind: 'rule', sigil: 'RU' }, { kind: 'memory', sigil: 'ME' }, { kind: 'kit', sigil: 'KI' }, { kind: 'doc', sigil: 'MD' },
];
const SIGIL = new Map(FILE_KINDS.map((k) => [k.kind, k.sigil]));
export function kindOf(file, home) {
  const path = file.path ?? file.name; const name = file.name ?? path.split('/').at(-1);
  if (['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md'].includes(name)) return 'claude';
  if (name === 'SKILL.md') return 'skill';
  if (/(?<![a-z0-9])T-\d{3,4}(?!\d)/i.test(path)) return 'ticket';
  if (/(?<![a-z0-9])(?:run|play)books?(?![a-z0-9])/i.test(path)) return 'runbook';
  if (/(?:^|\/)references?\//i.test(path)) return 'reference';
  return SIGIL.has(home?.kind) ? home.kind : 'doc';
}
export const LINK_LOOK = {
  import: { tone: 'violet', dash: '6 4', head: 'open', says: 'loads the file' }, link: { tone: 'brand', dash: null, head: 'open', says: 'a link in the text' },
  memory: { tone: 'status-good', dash: null, head: 'filled', says: 'a [[memory]] mark' }, skill: { tone: 'status-warn', dash: '8 3 2 3', head: 'open', says: 'names a skill' },
  path: { tone: 'text-muted', dash: '2 4', head: 'open', says: 'names a path' },
};
const OTHER = { tone: 'text-muted', dash: null, head: 'filled' }; // lines of a folder, kinds together
export const lookOf = (edge) => LINK_LOOK[edge.kind] ?? (edge.kind === 'lost' ? { tone: 'status-warn', dash: '2 4', head: 'open' } : OTHER);

/* ---- the payload as objects, read once for each map ---- */
const read = new WeakMap();
export function readMap(map) {
  let v = read.get(map); if (v) return v;
  const objects = (cols, rows) => rows.map((r, i) => { const o = { i }; cols.forEach((c, k) => { o[c] = r[k]; }); return o; });
  const homes = map.homes.map((h, i) => ({ ...h, i, pkgs: [], list: [], names: new Map() }));
  const pkgs = map.packages.map((p, i) => ({ ...p, i, list: [] }));
  for (const p of pkgs) { const h = homes[p.home]; h.pkgs.push(p); p.title = p.path || h.label; p.hue = hueOf(`${h.id}/${p.path}`); }
  const files = objects(map.fileCols, map.files);
  for (const f of files) {
    const p = pkgs[f.pkg]; const h = homes[p.home]; f.home = h.i; f.kind = h.kind; f.fkind = kindOf(f, h); f.group = p.path; f.to = []; f.by = [];
    const [total = 0, ...heads] = map.heads?.[f.i] ?? []; f.total = total; f.heads = heads.map(([n, level, text]) => ({ n, level, text }));
    p.list.push(f); h.list.push(f); h.names.set(f.name, (h.names.get(f.name) ?? 0) + 1);
  }
  // a home full of SKILL.md: the folder tells them apart
  for (const f of files) f.title = homes[f.home].names.get(f.name) > 1 && f.path.includes('/') ? f.path.split('/').slice(-2).join('/') : f.name;
  const links = objects(map.linkCols, map.links);
  for (const l of links) { l.word = map.kinds[l.kind]; l.at = l.at?.length ? l.at : [[0, 0, l.n, l.line]]; files[l.from].to.push(l); files[l.to].by.push(l); }
  v = { homes, pkgs, files, links, file: new Map(files.map((f) => [f.id, f])), pkg: new Map(pkgs.map((p) => [p.id, p])) };
  read.set(map, v); return v;
}
function hueOf(text) { let h = 0; for (const c of text) h = (h * 31 + c.codePointAt(0)) % 360; return h; } // as dept-color.ts
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byPath = (a, b) => order(a.path, b.path) || a.i - b.i;
const count = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
const some = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const push = (m, k, x) => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); };
const under = (path, f) => !path || f.path.startsWith(`${path}/`);
// Which files the chips and "Only this folder" leave in sight.
function sight(v, state) {
  const off = new Set(state.off ?? []), kinds = new Set(state.kinds ?? []);
  return (f) => !off.has(v.homes[f.home].id) && !kinds.has(f.fkind) && (!state.only || (v.pkgs[f.pkg].id === state.only && under(state.onlySub, f)));
}

/* ---- the open folder ---- */
const partOf = (pkg, path) => (path === pkg.path ? pkg.id : `${pkg.id}/${pkg.path ? path.slice(pkg.path.length + 1) : path}`);
// The next folder on the way from path down to f; null = f lies right in path.
function nextOf(path, f) {
  if (!under(path, f)) return null; const rest = path ? f.path.slice(path.length + 1) : f.path; const cut = rest.indexOf('/');
  return cut < 0 ? null : (path ? `${path}/` : '') + rest.slice(0, cut);
}
// parts = closed folders in it, files = drawn, hidden = behind "n more", outer = closed parts of the group beside it, boxOf(file) = the id of its box
function openFolder(pkg, state, seen) {
  const all = pkg.list.filter(seen); let path = state.sub ?? pkg.path; if (!under(pkg.path, { path: `${path}/` })) path = pkg.path;
  let mine = path === pkg.path ? all : all.filter((f) => under(path, f)); if (!mine.length) { path = pkg.path; mine = all; } // the folder went away
  const key = partOf(pkg, path); const box = new Map(), parts = new Map(), outer = new Map(); let here = mine;
  if (pkg.archive || mine.length > CAP) { here = []; for (const f of mine) { const p = nextOf(path, f); if (p === null) here.push(f); else push(parts, p, f); } }
  const most = state.shown?.[key] ?? CAP; const linked = [...here].sort((a, b) => b.in + b.out - a.in - a.out || byPath(a, b));
  const files = linked.slice(0, most).sort(byPath), hidden = linked.slice(most);
  for (const f of hidden) box.set(f, `more:${key}`);
  for (const [p, list] of parts) for (const f of list) box.set(f, partOf(pkg, p));
  if (path !== pkg.path) for (const f of all) if (!under(path, f)) {
    let at = pkg.path, next = nextOf(at, f); while (next && under(next, { path: `${path}/` })) { at = next; next = nextOf(at, f); }
    const id = partOf(pkg, next ?? at); box.set(f, id);
    const o = outer.get(id) ?? { path: next ?? at, title: next ?? `${at ? `${at}/` : ''}*.md`, list: [] }; o.list.push(f); outer.set(id, o);
  }
  const closed = [...parts].sort((a, b) => order(a[0], b[0])).map(([p, list]) => ({ id: partOf(pkg, p), path: p, title: p, list }));
  return { key, title: path === pkg.path ? pkg.title : path, count: mine.length, files, hidden, outer, parts: closed, boxOf: (f) => box.get(f) ?? f.id };
}
// The box that stands for a file in the view.
function standing(v, state, seen) {
  if (state.view === 'near') return (f) => f.id;
  const pkg = state.view === 'package' ? v.pkg.get(state.pkg) : null; if (!pkg) return (f) => v.pkgs[f.pkg].id;
  const open = openFolder(pkg, state, seen); return (f) => (f.pkg === pkg.i ? open.boxOf(f) : v.pkgs[f.pkg].id);
}

/* ---- boxes ---- */
const sized = (b) => { b.w = W; b.h = HEAD + ROW * (b.rows.length + (b.more ? 1 : 0)) + (b.foot ? FOOT : EDGE); return b; };
const PLAIN = { mark: null, more: 0, file: null, x: 0, y: 0 };
function folderBox(v, pkg, { id = pkg.id, title = pkg.title, list, path = null }, seen) {
  const mine = new Set(list); const cross = (dir, end) => sum(list, (f) => f[dir].filter((l) => { const o = v.files[l[end]]; return !mine.has(o) && seen(o); }).length);
  return sized({ ...PLAIN, rows: [], id, type: 'folder', title, kind: v.homes[pkg.home].kind, sigil: 'FO', hue: pkg.hue, pkg: pkg.id, ...(path === null ? {} : { sub: path === pkg.path ? null : path }),
    foot: `${some(list.length, 'file')}, ${count(cross('by', 'from'))} in, ${count(cross('to', 'to'))} out${pkg.archive ? ', archive' : ''}` });
}
const carriers = (f) => new Set(f.to.flatMap((l) => l.at.map((a) => a[0])));
const targets = (f) => new Set(f.by.flatMap((l) => l.at.map((a) => a[1])));
function rowsOf(v, f, heads) {
  const to = new Map(); for (const l of f.to) for (const [from] of l.at) { const s = to.get(from) ?? new Set(); s.add(l.to); to.set(from, s); }
  return heads.map((h) => { const t = to.get(h.n); const end = !t ? null : t.size === 1 ? v.files[[...t][0]].title : `${t.size} links`; return { id: h.n, text: h.text, level: h.level, end, on: Boolean(t), mark: null, t: null, file: null }; });
}
// how: 'all' = 12 headings, those with a link first; 'links' = only those with a link; a Set = these, and no word on the rest
function fileBox(v, f, how) {
  const from = carriers(f); let heads, more = 0;
  if (how instanceof Set) heads = f.heads.filter((h) => how.has(h.n));
  else if (how === 'links') heads = f.heads.filter((h) => from.has(h.n)).slice(0, LINK_ROWS);
  else {
    const to = targets(f); const rank = (h) => (from.has(h.n) ? 0 : to.has(h.n) ? 1 : 2);
    heads = [...f.heads].sort((a, b) => rank(a) - rank(b) || a.n - b.n).slice(0, ROWS).sort((a, b) => a.n - b.n); more = Math.max(0, f.total - heads.length);
  }
  return sized({ ...PLAIN, id: f.id, type: 'file', title: f.title, kind: f.fkind, sigil: SIGIL.get(f.fkind), hue: v.pkgs[f.pkg].hue, file: f.id, rows: rowsOf(v, f, heads), more,
    foot: `${how === 'links' ? some(f.total, 'heading') : some(f.lines, 'line')}, ${count(f.in)} in, ${count(f.out)} out${f.missing > 0 ? `, ${count(f.missing)} missing` : ''}` });
}

/* ---- lines ---- */
const line = (from, fromRow, to, toRow, kind, n, both = false) => ({ from, fromRow, to, toRow, label: null, back: false, mark: null, points: null, labelAt: null, kind, n, both });
// One line for each heading, target heading and kind; where a closed box is an end, one for each row, its kinds together.
function linesOf(v, links, boxOf, boxes) {
  const at = new Map(boxes.map((b) => [b.id, b])); const out = new Map();
  const row = (b, n) => (n && b.type === 'file' && (b.more || b.rows.some((r) => r.id === n)) ? n : null);
  for (const l of links) {
    const a = at.get(boxOf(v.files[l.from])), b = at.get(boxOf(v.files[l.to])); if (!a || !b || (a === b && a.type !== 'file')) continue;
    const files = a.type === 'file' && b.type === 'file';
    for (const [from, to, n] of l.at) {
      const e = line(a.id, row(a, from), b.id, row(b, to), l.word, n); const key = [e.from, e.fromRow, e.to, e.toRow, files ? e.kind : ''].join('|'); const was = out.get(key);
      if (!was) out.set(key, e); else { was.n += n; if (was.kind !== e.kind) was.kind = 'mixed'; }
    }
  }
  return [...out.values()];
}
const right = (list) => list.reduce((n, b) => Math.max(n, b.x + b.w), 0);
const foot = (list) => list.reduce((n, b) => Math.max(n, b.y + b.h), 0);
const scaleOf = (size, { w, h }) => (size.w > 0 && size.h > 0 ? Math.min(1, w / size.w, h / size.h) : 1);
const nothing = (view, gone) => ({ view, w: 0, h: 0, scale: 1, first: { fit: 1 }, boxes: [], frames: [], edges: [], rest: [], gone });

/* ---- the start ---- */
export function layoutHomes(map, state, { w, h }) {
  const v = readMap(map); const seen = sight(v, state); const sets = [];
  for (const home of v.homes) {
    const boxes = home.pkgs.map((p) => ({ p, list: p.list.filter(seen) })).filter((g) => g.list.length).map(({ p, list }) => folderBox(v, p, { list }, seen));
    if (boxes.length) sets.push({ home, boxes, files: home.list.filter(seen).length });
  }
  const cols = Math.max(1, Math.floor((w + GAP) / PITCH)); let best = null;
  for (let c = Math.max(1, cols - 1); c <= cols + 3; c++) {
    const frames = framed(sets, c); const size = { w: right(frames), h: foot(frames) }; const scale = scaleOf(size, { w, h });
    if (!best || scale > best.scale + 1e-9) best = { ...size, scale, frames };
  }
  const boxes = sets.flatMap(({ boxes: list }, k) => { const f = best.frames[k]; return list.map((b, i) => ({ ...b, x: f.x + PAD + (i % f.span) * PITCH, y: f.y + NAME + Math.floor(i / f.span) * (SMALL + STEP) })); });
  const pairs = new Map();
  for (const l of v.links) {
    const [a, b] = [v.files[l.from], v.files[l.to]]; if (a.pkg === b.pkg || !seen(a) || !seen(b)) continue;
    const [p, q] = a.pkg < b.pkg ? [a.pkg, b.pkg] : [b.pkg, a.pkg]; const k = `${p} ${q}`; const pair = pairs.get(k) ?? { p, q, there: 0, back: 0 };
    pair[a.pkg === p ? 'there' : 'back'] += l.n; pairs.set(k, pair);
  }
  const lines = [...pairs.values()].sort((a, b) => b.there + b.back - a.there - a.back || a.p - b.p || a.q - b.q)
    .map(({ p, q, there, back }) => { const [from, to] = there ? [p, q] : [q, p]; return line(v.pkgs[from].id, null, v.pkgs[to].id, null, 'mixed', there + back, there > 0 && back > 0); });
  const edges = lines.slice(0, LINES); const frames = best.frames.map(({ span, ...f }) => f);
  return { view: 'homes', w: best.w, h: best.h, scale: best.scale, first: { fit: 1 }, boxes, frames, edges, rest: lines.slice(LINES), lines: { drawn: edges.length, all: lines.length } };
}
// Each home, in the order of the config, takes the columns where it ends highest, then with the least room left over, then at the left.
function framed(sets, cols) {
  const top = Array(cols).fill(0);
  return sets.map(({ home, boxes, files }) => {
    let best = null;
    for (let span = 1; span <= Math.min(cols, boxes.length); span++) {
      const rows = Math.ceil(boxes.length / span); const high = NAME + rows * (SMALL + STEP) - STEP + PAD;
      for (let c = 0; c + span <= cols; c++) {
        const y = Math.max(...top.slice(c, c + span)); const end = y + high, waste = span * rows - boxes.length;
        if (!best || (end - best.end || waste - best.waste || c - best.c) < 0) best = { end, waste, c, span, y, high };
      }
    }
    for (let c = best.c; c < best.c + best.span; c++) top[c] = best.end + 2 * PAD;
    return { id: home.id, title: home.label, count: files, x: best.c * PITCH, y: best.y, w: best.span * PITCH - GAP + 2 * PAD, h: best.high, span: best.span };
  });
}

/* ---- one open folder ---- */
export function layoutPackage(map, state, { w, h }) {
  const v = readMap(map); const pkg = v.pkg.get(state.pkg); if (!pkg) return nothing('package', true);
  const seen = sight(v, state); const open = openFolder(pkg, state, seen); if (!open.count) return { ...nothing('package', false), inside: 0, moreFolders: 0, rowsMode: 'all' };
  const cols = Math.max(1, Math.floor((w + GAP) / PITCH)); const pad = Math.max(0, Math.min(PAD, Math.floor((w + GAP - cols * PITCH) / 2))); // a window with no room for the frame
  const boxOf = (f) => (f.pkg === pkg.i ? open.boxOf(f) : v.pkgs[f.pkg].id); const inside = (f) => f.pkg === pkg.i && !open.outer.has(open.boxOf(f));
  const links = v.links.filter((l) => { const [a, b] = [v.files[l.from], v.files[l.to]]; return seen(a) && seen(b) && (inside(a) || inside(b)); });
  // on top: the folders it links with, and with them the parts of its own group that are closed
  const ways = new Map(); for (const l of links) for (const o of [v.files[l.from], v.files[l.to]]) if (!inside(o)) { const id = boxOf(o); const at = ways.get(id) ?? { id, p: v.pkgs[o.pkg], n: 0 }; at.n++; ways.set(id, at); }
  const twice = (p) => p.home !== pkg.home && p.path && v.pkgs.some((o) => o.home !== p.home && o.path === p.path); // "docs" of another home
  const wanted = [...ways.values()].sort((a, b) => b.n - a.n || a.p.i - b.p.i || order(a.id, b.id));
  const tops = wanted.slice(0, 2 * cols).map(({ id, p }, i) => {
    const part = open.outer.get(id); const b = folderBox(v, p, part ? { id, ...part } : { list: p.list.filter(seen), title: twice(p) ? `${v.homes[p.home].label}: ${p.path}` : p.title }, seen);
    b.x = pad + (i % cols) * PITCH; b.y = Math.floor(i / cols) * (SMALL + STEP); return b;
  });
  const y0 = tops.length ? foot(tops) + 2 * PAD : 0;
  const fill = (how) => {
    const list = [...open.parts.map((p) => folderBox(v, pkg, p, seen)), ...open.files.map((f) => fileBox(v, f, how))]; const left = open.hidden.length;
    if (left) list.push(sized({ ...PLAIN, rows: [], id: `more:${open.key}`, type: 'more', title: `${count(left)} more`, kind: 'more', sigil: '..', hue: pkg.hue, key: open.key, count: left, foot: `${count(open.files.length)} of ${some(open.files.length + left, 'file')} shown` }));
    const end = Array(cols).fill(y0 + NAME); for (const b of list) { const c = end.indexOf(Math.min(...end)); b.x = pad + c * PITCH; b.y = end[c]; end[c] += b.h + BELOW; }
    return list;
  };
  let rowsMode = 'all', mine = fill('all'); if (foot(mine) + PAD > 2 * h) { rowsMode = 'links'; mine = fill('links'); }
  const boxes = [...tops, ...mine]; const size = { w: right(boxes) + pad, h: foot(mine) + PAD }; const own = new Set(mine.map((b) => b.id));
  const within = [], across = []; for (const e of linesOf(v, links, boxOf, boxes)) (own.has(e.from) && own.has(e.to) ? within : across).push(e);
  const all = [...within, ...across]; const drawn = within.length > REST ? 0 : all.length > REST ? within.length : all.length;
  return { view: 'package', ...size, scale: scaleOf(size, { w, h }), first: { cx: size.w / 2, cy: Math.min(size.h / 2, h / (2 * FIRST)) }, boxes,
    frames: [{ id: open.key, title: open.title, count: open.count, x: 0, y: y0, w: size.w, h: size.h - y0 }], edges: all.slice(0, drawn), rest: all.slice(drawn), inside: within.length, moreFolders: wanted.length - tops.length, rowsMode };
}

/* ---- one file and its neighbours ---- */
export function layoutNear(map, state, { w, h, detail = null }) {
  const v = readMap(map); const f = v.file.get(state.file); if (!f) return nothing('near', true);
  const seen = sight(v, state); const missing = lost(f, detail); const ring = new Map();
  const meet = (o, l, out) => { if (o === f || !seen(o)) return; const r = ring.get(o) ?? { o, out: false, n: 0, links: [] }; r.out ||= out; r.n += l.n; r.links.push(l); ring.set(o, r); };
  for (const l of f.to) meet(v.files[l.to], l, true); for (const l of f.by) meet(v.files[l.from], l, false); // a file that is both stands at the right
  const all = [...ring.values()].sort((a, b) => b.n - a.n || a.o.i - b.o.i); const kept = all.slice(0, CAP - 1); // over the cap: those that link most with it
  // In the order of the rows of the middle file, so that few lines cross.
  for (const r of kept) {
    const own = r.links.filter((l) => l.from === f.i), back = r.links.filter((l) => l.to === f.i);
    r.place = Math.min(...(r.out ? own.flatMap((l) => l.at.map((a) => a[0])) : back.flatMap((l) => l.at.map((a) => a[1])))); r.lands = back.flatMap((l) => l.at.map((a) => a[1]));
    r.rows = new Set([...own.flatMap((l) => l.at.map((a) => a[1])), ...back.flatMap((l) => l.at.map((a) => a[0]))]);
  }
  kept.sort((a, b) => a.place - b.place || a.o.pkg - b.o.pkg || order(a.o.title, b.o.title) || a.o.i - b.o.i);
  const hub = fileBox(v, f, new Set([...carriers(f), ...kept.flatMap((r) => r.lands)]));
  // All neighbours whole in the window: more columns first, then no rows, then the titles alone.
  let sides, tight = 0;
  for (; ; tight++) {
    const slim = (b) => { if (tight) { b.rows = []; b.more = 0; } if (tight > 1) b.foot = null; return sized(b); };
    const boxes = (out) => kept.filter((r) => r.out === out).map((r) => slim(fileBox(v, r.o, r.rows))); const last = missing ? [slim({ ...missing })] : [];
    sides = columns([boxes(false), [...boxes(true), ...last]], { w, h: h - TOP, below: tight > 1 ? CLOSE : BELOW }); if (tight === 2 || sides.every((s) => s.high <= h - TOP)) break;
  }
  const [into, out] = sides; const many = into.cols.length + out.cols.length; const joints = sides.filter((s) => s.cols.length).length; const packed = W * (many + 1) + GAP * (many - joints);
  const gap = Math.floor(Math.min(SIDE.most, Math.max(SIDE.least, (w - 2 * AIR - packed) / Math.max(1, joints)))); const wide = packed + gap * joints;
  const size = { w: Math.max(w, wide + 2 * AIR), h: Math.max(hub.h, ...sides.filter((s) => s.cols.length).map((s) => TOP + s.high)) }; let x = Math.round((size.w - wide) / 2);
  // The columns of a side start at one height, so that the spaces between their boxes lie in line; over them the words.
  const frames = [], links = (f_, end) => new Set(f_.map((l) => v.files[l[end]]).filter((o) => o !== f && seen(o))); const to = links(f.to, 'to'), by = links(f.by, 'from'); const both = [...by].filter((o) => to.has(o)).length;
  const stand = (s, cols, id, title, n) => {
    const top = Math.max(TOP, Math.round((size.h - s.high) / 2)), left = x; cols.forEach((col, i) => { if (i) x += GAP; let y = top; for (const b of col) { b.x = x; b.y = y; y += b.h + s.below; } x += W; });
    if (n) frames.push({ id, title, count: n, bare: true, x: left, y: top - TOP, w: x - left, h: TOP });
  };
  if (into.cols.length) { stand(into, [...into.cols].reverse(), 'in', 'In', `${count(by.size)}${both ? ` (${count(both)} also out)` : ''}`); x += gap; } // the first ones stand next to the file
  hub.x = x; hub.y = Math.round((size.h - hub.h) / 2); x += W; if (out.cols.length) { x += gap; stand(out, out.cols, 'out', 'Out', to.size ? count(to.size) : null); }
  const boxes = [hub, ...into.cols.flat(), ...out.cols.flat()]; const edges = linesOf(v, [...f.to, ...f.by.filter((l) => l.from !== f.i)], (o) => o.id, boxes);
  if (missing) edges.push(line(f.id, null, missing.id, null, 'lost', missing.count));
  const ways = new Map([...waysOf(into, -1), ...waysOf(out, 1)]);
  for (const e of edges) { e.keep = true; const own = e.from === f.id, via = ways.get(own ? e.to : e.from); if (via) e.via = own ? via : [...via].reverse(); }
  const scale = scaleOf(size, { w, h });
  return { view: 'near', ...size, scale, whole: scale >= FIRST, tight, first: { cx: hub.x + W / 2, cy: hub.y + hub.h / 2 }, boxes, frames, edges, rest: [], moreFiles: all.length - kept.length };
}
// The way from the middle file to each box past the first column of a side: through the space under a box of every column before it, one lane for each column it goes to.
function waysOf(side, dir) {
  const { cols, below } = side; const ways = new Map(); if (cols.length < 2) return ways;
  const lane = cols.length > 2 ? Math.min(4, (below - 3) / (cols.length - 2)) : 0; const spaces = cols.map((col) => col.map((b) => b.y + b.h + below / 2));
  cols.forEach((col, k) => { if (k) for (const b of col) {
    let y = b.y + b.h / 2; const via = []; const off = (k - 1 - (cols.length - 2) / 2) * lane;
    for (let j = k - 1; j >= 0; j--) { y = spaces[j].reduce((best, s) => (Math.abs(s - y) <= Math.abs(best - y) ? s : best)); const x = cols[j][0].x; via.unshift(...(dir > 0 ? [[x, y + off], [x + W, y + off]] : [[x + W, y + off], [x, y + off]])); }
    ways.set(b.id, via);
  } });
  return ways;
}
// The columns of both sides. A side that is higher than the window gets one more while the gaps beside the file stay wide enough.
function columns(lists, { w, h, below }) {
  const tall = (col) => sum(col, (b) => b.h + below) - (col.length ? below : 0);
  const make = (list, k) => {
    const cols = Array.from({ length: k }, () => []), end = Array(k).fill(0);
    for (const b of list) { const c = end.indexOf(Math.min(...end)); cols[c].push(b); end[c] += b.h + below; }
    return { list, cols, below, high: Math.max(0, ...cols.map(tall)) + (k > 1 ? below : 0) }; // lines pass under the last box too
  };
  const sides = lists.map((l) => make(l, l.length ? 1 : 0)); const joints = sides.filter((s) => s.cols.length).length; const most = Math.max(3, Math.floor((w + GAP) / PITCH));
  for (;;) {
    const next = sides[0].cols.length + sides[1].cols.length + 1; if (next >= most || W * (next + 1) + GAP * (next - joints) + SIDE.least * joints + 2 * AIR > w) return sides;
    const s = sides.filter((x) => x.high > h && x.cols.length < x.list.length).sort((a, b) => b.high - a.high)[0]; if (!s) return sides;
    sides[sides.indexOf(s)] = make(s.list, s.cols.length + 1);
  }
}
// What the file names and nobody has: one box; the names stand in the file answer.
function lost(f, detail) {
  const named = (detail?.unresolved ?? []).filter((u) => u.why === 'missing' || u.why === 'ambiguous'); const n = f.missing + f.ambiguous || sum(named, (u) => u.n ?? 1); if (!n) return null;
  const rows = named.slice(0, ROWS).map((u, i) => ({ id: `lost:${i}`, text: u.want, level: 2, end: u.why === 'ambiguous' ? 'more than one' : null, on: false, mark: null, t: null, file: null }));
  return { ...PLAIN, id: `lost:${f.id}`, type: 'lost', title: `Not found ${count(n)}`, kind: 'lost', sigil: '??', hue: 0, rows, more: named.length - rows.length, foot: null, count: n };
}

/* ---- the rings round a file ---- */
export function hopsOf(map, state, id) {
  const v = readMap(map); const seen = sight(v, state); const boxOf = standing(v, state, seen); const own = v.file.get(id); const self = own ? boxOf(own) : id;
  const start = own ? [own] : v.files.filter((f) => seen(f) && boxOf(f) === id); const known = new Set(start);
  const next = (list) => { const got = []; for (const f of list) for (const o of [...f.to.map((l) => v.files[l.to]), ...f.by.map((l) => v.files[l.from])]) if (!known.has(o) && seen(o)) { known.add(o); got.push(o); } return got; };
  const near = next(start), far = next(near); const one = new Set(), two = new Set(), closed = new Map();
  for (const f of near) { const b = boxOf(f); if (b === self) continue; one.add(b); if (b !== f.id) closed.set(b, (closed.get(b) ?? 0) + 1); }
  for (const f of far) { const b = boxOf(f); if (b !== self && !one.has(b)) two.add(b); }
  return { one, two, badges: new Map([...closed].map(([b, n]) => [b, `${count(n)} linked`])), count: { one: near.length, two: far.length } };
}
export function ringIn(layout, ids, seen) {
  const at = new Map(layout.boxes.map((b) => [b.id, b])); const by = 0.5; // px of rounding
  return [...ids].every((id) => { const b = at.get(id); return Boolean(b) && b.x >= seen.x - by && b.y >= seen.y - by && b.x + b.w <= seen.x + seen.w + by && b.y + b.h <= seen.y + seen.h + by; });
}

/* ---- the way to a file ---- */
// A filter goes only when it hides the file.
export function wayTo(map, state, id) {
  const v = readMap(map); const f = v.file.get(id); if (!f) return null; const pkg = v.pkgs[f.pkg]; const home = v.homes[f.home].id; const only = state.only === pkg.id && under(state.onlySub, f);
  const next = { ...state, view: 'package', pkg: pkg.id, file: id, shown: { ...state.shown }, off: (state.off ?? []).filter((x) => x !== home), kinds: (state.kinds ?? []).filter((k) => k !== f.fkind), only: only ? pkg.id : null, onlySub: only ? state.onlySub ?? null : null };
  next.sub = state.pkg === pkg.id && state.sub && under(state.sub, f) ? state.sub : null; const seen = sight(v, next);
  for (;;) {
    const open = openFolder(pkg, next, seen); if (open.files.includes(f)) return next;
    if (open.hidden.includes(f)) next.shown[open.key] = (next.shown[open.key] ?? CAP) + CAP; else next.sub = open.parts.find((p) => p.list.includes(f)).path;
  }
}
