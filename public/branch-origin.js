// Delta 2026-12-26 (T-0297): the outer ring of the dial, which says where each branch was pulled from. Owner 12-26: "Just have one outer circle up on the radial part,
// which shows which branch from where it has been pulled".
// Delta 2026-12-29 (T-0392): the ring is a thick band, one segment per source, each with its word. Owner 12-29: "what branch have been just pulled from, right? Main, dev, any other feature branch,
// that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
// Pure: it reads the layout of branch-dial.js and changes nothing in it. Inside the group only g, path, text, textPath, title.

const SVG = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;
const GAP = 2; const BAND = 16; const THIN = 6; const SRC_PAD = 8; const SRC_CHAR = 6.9; const REPEAT = 320; const TINTS = 6; const ROOM = 24; const CUT = 0.75; // px; characters; sources
const LEAST_ROOM = 5; const NOT_KNOWN_PX = 76; const ASK_PX = 20; const MOST_LEGEND = 8;
let serial = 0;
const r2 = (v) => Math.round(v * 100) / 100;

// The words of the card, of the aria-label of the name and of the legend: "Pulled from dev", "Probably pulled from x", "Origin not known".
export const NOT_KNOWN = 'Origin not known';
export function originWords(row) {
  const o = row?.origin; if (!o) return '';
  if (o.sure === 'unknown' || o.branch == null || o.branch === row.branch) return NOT_KNOWN;
  return `${o.sure === 'guessed' ? 'Probably pulled' : 'Pulled'} from ${o.branch}`;
}
// The same for a row of an answer that has origins elsewhere: a row without the key is not known (a trunk row says nothing).
export const wordsFor = (row, { any = false, trunk = false } = {}) => (trunk || !any ? '' : originWords(row) || NOT_KNOWN);

// What a row pulled from: { src: 'main' | 'dev' | 'branch' | 'none', name, sure, parent }. `parent`: the spoke of the parent branch when the dial has it (same project).
export function sourceOf(row, spoke, spokeBy) {
  const o = row.origin;
  if (!o || o.sure === 'unknown' || o.branch == null || o.branch === row.branch) return { src: 'none', name: null, sure: 'unknown', parent: null };
  const sure = o.sure === 'guessed' ? 'guessed' : 'exact';
  // Delta 2026-12-29 (T-0392): main and dev are always main and dev by name, whatever `base` says (a cut from main in a project that has dev comes with base false)
  if (o.branch === 'main' || o.branch === 'master') return { src: 'main', name: o.branch, sure, parent: null };
  if (o.base || o.branch === 'dev') return { src: 'dev', name: o.branch, sure, parent: null };
  const parent = o.row != null && o.row !== row.id ? spokeBy.get(o.row) : null;
  return { src: 'branch', name: o.branch, sure, parent: parent && parent.repo === spoke.repo ? parent : null };
}

// ---- short names ----
const wordsOf = (name) => name.replace(/^(?:[\w.-]+\/)?(?:\d{4}-\d{2}-\d{2}-)?/, '').split(/[-_/]+/).filter(Boolean);
// The stem of each source: type and date dropped, then the leading words it shares with another source (all of them share the first ones). The word left has 3 letters or more, else one word more stays.
// names: full names; gives a Map full name -> stem.
export function shortNames(names) {
  const list = [...new Set(names)]; const all = list.map((n) => { const w = wordsOf(n); return w.length ? w : [n]; });
  const alike = (a, b) => a.join('-') === b.join('-'); const kinds = all.filter((w, i) => all.findIndex((x) => alike(x, w)) === i); // two names of the same words (feature/x, fix/x) share nothing to drop: a number tells them apart
  const common = (a, b) => { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; };
  let every = 0;
  if (kinds.length > 1) { every = Math.min(...kinds.map((w) => w.length - 1)); for (let i = 1; i < kinds.length; i++) every = Math.min(every, common(kinds[0], kinds[i])); every = Math.max(0, every); }
  const out = new Map();
  list.forEach((n, i) => {
    const w = all[i].slice(every); let k = 0; for (let j = 0; j < all.length; j++) if (j !== i && !alike(all[i], all[j])) k = Math.max(k, common(all[i].slice(every), all[j].slice(every)));
    k = Math.min(k, w.length - 1); while (k > 0 && w[k].length < 3) k--;
    out.set(n, w.slice(k).join('-') || n);
  });
  return out;
}
// A stem in `room` characters: whole when it fits; else cut after the last whole word inside room - 1 when that keeps 4 letters or more, else the first room - 1 letters; then "…". n: 2, 3 ... ends the label.
export function fitLabel(stem, room, n = 1) {
  const tail = n > 1 ? ` ${n}` : ''; const r = Math.max(1, room - tail.length);
  if (stem.length <= r) return stem + tail;
  const parts = stem.split('-'); let at = ''; for (const p of parts) { const next = at ? `${at}-${p}` : p; if (next.length > r - 1) break; at = next; }
  const cut = at.length >= 4 ? at : stem.slice(0, r - 1).replace(/-+$/, '');
  return `${cut}…${tail}`;
}
export const roomOf = (px) => Math.max(0, Math.min(ROOM, Math.floor((px - SRC_PAD) / SRC_CHAR)));

// The line of a row on hover and in the window: "from dev", "probably from x", "origin not known". Empty for a trunk.
export function tipWords(row, { any = true, trunk = false } = {}) {
  if (trunk || !any) return ''; const o = row?.origin;
  if (!o || o.sure === 'unknown' || o.branch == null || o.branch === row.branch) return 'origin not known';
  return `${o.sure === 'guessed' ? 'probably ' : ''}from ${o.branch}`;
}

// ---- the plan ----
// lay: dialLayout; rows: the rows of the dial (each with `origin` or without).
export function originPlan(lay, rows, opts = {}) {
  const byId = new Map(rows.map((r) => [r.id, r])); const any = rows.some((r) => r.origin != null);
  if (!any) return { any: false };
  const { cx, cy, outer } = lay; const away = lay.nameR - outer; const thin = Boolean(lay.small) || (lay.fit != null && lay.fit < 1) || away < 20;
  const r0 = outer + GAP; const r1 = r0 + (thin ? THIN : BAND); const mid = (r0 + r1) / 2; const lane = outer + (thin ? 11 : 21.5); const stub = outer + (thin ? 9 : 19);
  const spokeBy = new Map(lay.spokes.map((s) => [s.id, s]));
  // Segments: a run of neighbouring rows of one sector with one source and one `sure`. A trunk row ends a run.
  const segments = []; const edges = []; let last = null;
  for (const s of lay.spokes) {
    const row = byId.get(s.id); if (!row) continue;
    if (s.m?.trunk) { last = null; continue; }
    const q = sourceOf(row, s, spokeBy); const key = `${s.sector}|${q.src}|${q.name ?? ''}|${q.sure}`;
    if (q.src === 'branch' && q.parent) edges.push({ id: s.id, from: q.parent.id, ca: s.angle, pa: q.parent.angle, parent: q.parent, guessed: q.sure === 'guessed' });
    if (last && last.key === key) { last.to = s.to; last.ids.push(s.id); } else { last = { key, src: q.src, name: q.name, sure: q.sure, sector: s.sector, from: s.from, to: s.to, ids: [s.id] }; segments.push(last); }
  }
  // Tints: the branch sources by name, tint i mod 6; then a source whose tint equals a neighbour's moves on (6 moves at most for each).
  const sources = [...new Set(segments.filter((g) => g.src === 'branch').map((g) => g.name))].sort();
  const tintOf = new Map(sources.map((n, i) => [n, i % TINTS]));
  for (const name of sources) for (let k = 0; k < TINTS; k++) {
    const clash = segments.some((g, i) => g.src === 'branch' && g.name === name && [segments[i - 1], segments[i + 1]].some((h) => h && h.src === 'branch' && h.name !== name && tintOf.get(h.name) === tintOf.get(name)));
    if (!clash) break; tintOf.set(name, (tintOf.get(name) + 1) % TINTS);
  }
  const stems = shortNames(sources); const counter = new Map(); const byHead = new Map(); let serialNo = 1;
  for (const name of sources) { const head = stems.get(name).slice(0, 4); if (byHead.has(head)) { counter.set(name, ++serialNo); } byHead.set(head, true); }
  // Geometry and words.
  const px = (deg) => deg * RAD * mid;
  segments.forEach((g, i) => {
    const prev = segments[i - 1]; const next = segments[i + 1];
    const cut = Math.min(CUT / (RAD * mid), 0.2); // 0.75 px, but never more than 0.2 degree on a small circle
    g.cutFrom = prev && prev.sector === g.sector && Math.abs(prev.to - g.from) < 1e-6 ? cut : 0; g.cutTo = next && next.sector === g.sector && Math.abs(next.from - g.to) < 1e-6 ? cut : 0;
    g.a = g.from + g.cutFrom; g.b = g.to - g.cutTo; g.px = px(g.b - g.a); g.count = g.ids.length;
    g.tint = g.src === 'branch' ? tintOf.get(g.name) + 1 : null; g.stem = g.src === 'branch' ? stems.get(g.name) : null; g.n = g.src === 'branch' ? counter.get(g.name) ?? 1 : 1;
    /* not known stays quiet: one word */ g.repeats = thin ? 0 : g.src === 'none' ? 1 : Math.max(1, Math.min(6, Math.round(g.px / REPEAT))); const part = g.px / Math.max(1, g.repeats); const guess = g.sure === 'guessed' ? 2 : 0; g.label = '';
    if (!thin) {
      if (g.src === 'main' || g.src === 'dev') { const t = g.src + (guess ? ' ?' : ''); if (part >= t.length * SRC_CHAR + SRC_PAD) g.label = t; }
      else if (g.src === 'branch') { g.part = part; g.guess = guess; }
      else if (part >= NOT_KNOWN_PX) g.label = 'not known'; else if (part >= ASK_PX) g.label = '?';
    }
    if (!g.label && g.src !== 'branch') g.repeats = 0;
  });
  // No two sources read the same, guessed or sure: a source whose word is already another's takes the next number, counted inside its room after " ?".
  const labelsOf = (name, n) => segments.filter((g) => g.src === 'branch' && g.name === name && g.part != null).map((g) => { const room = roomOf(g.part); return [g, room >= LEAST_ROOM ? fitLabel(g.stem, room - g.guess, n) + (g.guess ? ' ?' : '') : '']; });
  const owner = new Map(); for (const g of segments) if (g.label) owner.set(g.label, g.src);
  for (const name of sources) {
    let n = counter.get(name) ?? 1; let got;
    for (; n < 100; n = Math.max(2, n + 1)) { got = labelsOf(name, n); if (!got.some(([, l]) => l && owner.has(l) && owner.get(l) !== name)) break; }
    for (const [g, l] of got) { g.n = n; g.label = l; if (l) owner.set(l, name); else g.repeats = 0; }
  }
  // The arcs: the stubs of the parent are moved a little toward the child, so sisters nest and never share one.
  const group = new Map(); for (const e of edges) { const side = Math.sign(e.ca - e.pa) || 1; e.side = side; const key = `${e.from}|${side}`; group.set(key, [...(group.get(key) ?? []), e]); }
  for (const list of group.values()) {
    list.sort((a, b) => Math.abs(b.ca - b.pa) - Math.abs(a.ca - a.pa)); const p = list[0].parent;
    const w = Math.min(0.6, (p.to - p.from) / (2 * (list.length + 1))); list.forEach((e, j) => { e.sa = e.pa + e.side * (j + 1) * w; });
  }
  return { any: true, cx, cy, thin, r0, r1, mid, lane, stub, segments, edges, sources, tintOf, stems, folded: edges.length, crossings: 0, rest: 0 };
}

const svg = (document, tag, attrs = {}) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
const titleOf = (g) => `${g.src === 'none' ? 'Origin not known' : `${g.sure === 'guessed' ? 'Probably pulled' : 'Pulled'} from ${g.name}`}: ${g.count} branch${g.count === 1 ? '' : 'es'}`;
const mark = (n, g) => { n.dataset.src = g.src; n.dataset.sure = g.src === 'none' ? 'unknown' : g.sure; if (g.name != null) n.dataset.name = g.name; if (g.tint) { n.dataset.tint = String(g.tint); n.setAttribute('style', `--bo-t:var(--bo-t${g.tint})`); } return n; };
function geometry(document, plan) {
  const { cx, cy } = plan; const on = (deg, r) => { const t = deg * RAD; return [cx + Math.sin(t) * r, cy - Math.cos(t) * r]; }; const P = (deg, r) => on(deg, r).map(r2).join(' ');
  const arc = (from, to, r, back = false) => `M${P(back ? to : from, r)}A${r2(r)} ${r2(r)} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${back ? 0 : 1} ${P(back ? from : to, r)}`;
  const slice = (g) => `${arc(g.a, g.b, plan.r1)}L${P(g.b, plan.r0)}A${r2(plan.r0)} ${r2(plan.r0)} 0 ${Math.abs(g.b - g.a) > 180 ? 1 : 0} 0 ${P(g.a, plan.r0)}Z`;
  return { P, arc, slice };
}
// The invisible layer that answers to the pointer with the title of each segment. It stands BEFORE the lines of the branches, so a lead line (drawn later) still wins; it is no data-spoke.
export function drawOriginHits(document, plan) {
  if (!plan?.any) return null; const { slice } = geometry(document, plan); const g = svg(document, 'g', { class: 'brorghits' });
  plan.segments.forEach((s) => { const p = svg(document, 'path', { class: 'brorghit', d: slice(s) }); const t = svg(document, 'title'); t.textContent = titleOf(s); p.append(t); g.append(p); });
  return g;
}
export function drawOrigins(document, lay, rows, plan) {
  if (!plan?.any) return null;
  const g = svg(document, 'g', { class: 'brorigins' }); const id = `bro${++serial}`; const { P, arc, slice } = geometry(document, plan);
  for (const [k, v] of [['crossings', 0], ['rest', 0], ['folded', plan.folded]]) g.dataset[k] = String(v);
  if (plan.thin) g.dataset.thin = '1';
  plan.segments.forEach((s, i) => {
    const p = svg(document, 'path', { class: 'brorgseg', d: slice(s) }); mark(p, s); p.dataset.sector = s.sector; p.dataset.label = s.label; p.dataset.count = String(s.count); if (s.stem) { p.dataset.stem = s.stem; p.dataset.n = String(s.n); } g.append(p);
    if (!s.label) return;
    const len = (s.b - s.a) / s.repeats;
    for (let k = 0; k < s.repeats; k++) {
      const a = s.a + k * len; const b = a + len; const middle = (a + b) / 2; const low = middle > 90 && middle < 270; const lo = low ? plan.mid + 4 : plan.mid - 4; // never upside down: each part by its own middle
      const pid = `${id}-${i}-${k}`;
      g.append(svg(document, 'path', { id: pid, class: 'brguide', d: arc(a, b, lo, low) }));
      const tp = svg(document, 'textPath', { href: `#${pid}`, startOffset: '50%' }); tp.textContent = s.label; const t = svg(document, 'text', { class: 'brorgword' }); mark(t, s); t.append(tp); g.append(t);
    }
  });
  for (const e of plan.edges) {
    const sweep = e.sa > e.ca ? 1 : 0; const d = `M${P(e.ca, plan.stub)}L${P(e.ca, plan.lane)}A${r2(plan.lane)} ${r2(plan.lane)} 0 ${Math.abs(e.sa - e.ca) > 180 ? 1 : 0} ${sweep} ${P(e.sa, plan.lane)}L${P(e.sa, plan.stub)}`;
    const p = svg(document, 'path', { class: 'brorgarc', d, fill: 'none', 'stroke-dasharray': e.guessed ? '4 3' : null }); p.dataset.origin = e.id; p.dataset.from = e.from; p.dataset.sign = 'branch'; p.dataset.sure = e.guessed ? 'guessed' : 'exact'; p.dataset.lane = '0'; p.dataset.rest = '0'; g.append(p);
  }
  return g;
}

// One swatch for the legend: the same segment as on the circle, so one css paints both.
function swatch(document, g) {
  const s = svg(document, 'svg', { class: 'brorgkey', viewBox: '-7 -7 14 14', 'aria-hidden': 'true' }); const p = svg(document, 'rect', { class: 'brorgseg', x: -6, y: -4, width: 12, height: 8, rx: 1 }); mark(p, g); s.append(p); return s;
}
// The lines of the legend for what the drawing shows: [key, word, make, title]. Read from the drawing alone.
export function originLegend(document, dial) {
  if (!dial?.dataset?.origins) return []; const segs = [...dial.querySelectorAll('.brorgseg')]; if (!segs.length) return [];
  const has = (src, sure) => segs.some((n) => n.dataset.src === src && (sure == null || (n.dataset.sure === 'guessed') === sure));
  const items = []; const line = (src, name, sure, tint) => ({ src, name, sure, tint });
  for (const w of ['main', 'dev']) if (has(w)) { const named = segs.find((n) => n.dataset.src === w && n.dataset.sure !== 'guessed') ?? segs.find((n) => n.dataset.src === w); items.push([`o:${w}`, `from ${w}`, () => swatch(document, line(w, named.dataset.name, 'exact')), `Pulled from ${named.dataset.name ?? w}`]); }
  const named = new Map(); for (const n of segs) if (n.dataset.src === 'branch' && !named.has(n.dataset.name)) named.set(n.dataset.name, n);
  const names = [...named.keys()].sort();
  for (const name of names.slice(0, MOST_LEGEND)) {
    const n = named.get(name); const tint = Number(n.dataset.tint ?? 1);
    items.push([`o:src:${encodeURIComponent(name)}:${tint}`, `from ${fitLabel(n.dataset.stem ?? name, ROOM, Number(n.dataset.n ?? 1))}`, () => swatch(document, line('branch', name, 'exact', tint)), `Pulled from ${name}`]);
  }
  if (names.length > MOST_LEGEND) items.push([`o:more:${names.length - MOST_LEGEND}`, `+${names.length - MOST_LEGEND} more`, () => swatch(document, line('branch', null, 'exact', 1)), `${names.length - MOST_LEGEND} more branches that others were pulled from`]);
  if (segs.some((n) => n.dataset.sure === 'guessed')) items.push(['o:guess', 'probably', () => swatch(document, line('main', null, 'guessed')), 'A guess: the desk is not sure of the source']);
  if (has('none')) items.push(['o:none', 'origin not known', () => swatch(document, line('none', null, 'unknown')), NOT_KNOWN]);
  return items;
}
