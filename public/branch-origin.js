// Delta 2026-12-26 (T-0297): the outer ring of the dial, which says where each branch was pulled from. Owner 12-26: "Just have one outer circle up on the radial part,
// which shows which branch from where it has been pulled". The ring is the base (dev or main): a branch cut from it has a dot on the ring, a branch cut from a feature has
// a triangle and an arc outside the ring to its parent, a branch whose origin is not known has a "?" and the ring is cut there. A guess is drawn hollow, its arc dashed.
// Pure: it reads the layout of branch-dial.js and changes nothing in it. Inside the group only path, g, text.brorgword and text.brorgask.

const SVG = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;
const WORD = 5.8; const MOST_CROSSINGS = 20; const MOST_LANES = 6; // px of a character of a ring word at 10 px; the crossings that may rest on one dial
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

// What a row shows: sign 'base' | 'branch' | 'none', guessed, and for a branch the spoke of its parent when the dial has it (same project).
function signOf(row, spoke, spokeBy) {
  const o = row.origin;
  if (!o || o.sure === 'unknown' || o.branch == null || o.branch === row.branch) return { sign: 'none', guessed: false };
  const guessed = o.sure === 'guessed';
  if (o.base) return { sign: 'base', guessed };
  const parent = o.row != null && o.row !== row.id ? spokeBy.get(o.row) : null;
  return { sign: 'branch', guessed, parent: parent && parent.repo === spoke.repo ? parent : null };
}

// lay: dialLayout; rows: the rows of the dial (each with `origin` or without). opts: { zoom, base }.
export function originPlan(lay, rows, opts = {}) {
  const byId = new Map(rows.map((r) => [r.id, r])); const any = rows.some((r) => r.origin != null);
  if (!any) return { any: false };
  const { cx, cy, outer } = lay; const away = lay.nameR - outer; const tight = away < 20;
  const RING = outer + (tight ? 6 : 7); const K = Math.max(1, Math.min(MOST_LANES, Math.floor((away - 17) / 4) + 1)); const lane = (k) => outer + (tight ? 11 : 13) + 4 * k;
  const quiet = Boolean(lay.small) || (lay.fit != null && lay.fit < 1) || tight;
  const spokeBy = new Map(lay.spokes.map((s) => [s.id, s]));
  const marks = []; const edges = [];
  for (const s of lay.spokes) {
    const row = byId.get(s.id); if (!row || s.m?.trunk) continue;
    const q = signOf(row, s, spokeBy); marks.push({ id: s.id, sign: q.sign, guessed: q.guessed, angle: s.angle, from: s.from, to: s.to, sector: s.sector });
    if (q.sign === 'branch' && q.parent) edges.push({ id: s.id, from: q.parent.id, ca: s.angle, pa: q.parent.angle, parent: q.parent, guessed: q.guessed });
  }
  // The ring: each sector one arc, cut out over the span of every spoke that is not from the base.
  const baseOf = (sector) => opts.base ?? (opts.zoom ? (lay.sectors.some((q) => q.dev) ? 'dev' : 'main') : sector.dev ? 'dev' : 'main');
  const ring = []; const words = []; let said = false;
  for (const sector of lay.sectors) {
    const cuts = marks.filter((m) => m.sector === sector.key && m.sign !== 'base').map((m) => [m.from, m.to]).sort((a, b) => a[0] - b[0]);
    const merged = []; for (const c of cuts) { const last = merged.at(-1); if (last && c[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], c[1]); else merged.push([...c]); }
    const parts = []; let at = sector.from; for (const [a, b] of merged) { if (a > at) parts.push([at, Math.min(a, sector.to)]); at = Math.max(at, b); } if (at < sector.to) parts.push([at, sector.to]);
    const word = baseOf(sector); const wide = word.length * WORD; let put = opts.zoom ? said : false;
    for (const [a, b] of parts) {
      let from = a; const px = (b - a) * RAD * RING;
      if (!put && px >= wide + 12) { const to = a + wide / (RING * RAD); words.push({ text: word, from: a, to, sector: sector.key }); from = a + (wide + 4) / (RING * RAD); put = true; if (opts.zoom) said = true; }
      if (b - from > 0.01) ring.push({ from, to: b, sector: sector.key });
    }
  }
  // The arcs: the stubs of the parent are moved a little toward the child, so sisters nest and never share one.
  const group = new Map(); for (const e of edges) { const side = Math.sign(e.ca - e.pa) || 1; e.side = side; const key = `${e.from}|${side}`; group.set(key, [...(group.get(key) ?? []), e]); }
  for (const list of group.values()) {
    list.sort((a, b) => Math.abs(b.ca - b.pa) - Math.abs(a.ca - a.pa)); const p = list[0].parent;
    const w = Math.min(0.6, (p.to - p.from) / (2 * (list.length + 1))); list.forEach((e, j) => { e.sa = e.pa + e.side * (j + 1) * w; });
  }
  for (const e of edges) { e.lo = Math.min(e.ca, e.sa); e.hi = Math.max(e.ca, e.sa); }
  const inside = (e, f) => [e.ca, e.sa].filter((a) => a > f.lo && a < f.hi).length; // the stubs of e that cross the arc of f (f lies nearer the ring)
  const occ = Array.from({ length: K }, () => []); const resting = [];
  for (const e of [...edges].sort((a, b) => a.hi - a.lo - (b.hi - b.lo) || a.ca - b.ca)) {
    e.lane = null; e.rest = false; if (quiet) continue;
    for (let k = 0; k < K; k++) {
      if (occ[k].some(([lo, hi]) => e.lo - 1 < hi && e.hi + 1 > lo)) continue;
      const added = resting.reduce((n, f) => n + (f.lane < k ? inside(e, f) : inside(f, { ...e, lane: k })), 0);
      if (cross(resting) + added > MOST_CROSSINGS) continue;
      e.lane = k; e.rest = true; occ[k].push([e.lo - 1, e.hi + 1]); resting.push(e); break;
    }
  }
  function cross(list) { let n = 0; for (const e of list) for (const f of list) if (e.lane > f.lane) n += inside(e, f); return n; }
  // data-lane / d of an arc that does not rest: drawn at the first lane when it is lit.
  for (const e of edges) if (!e.rest) e.lane = 0;
  const has = (sign, guessed) => marks.some((m) => m.sign === sign && m.guessed === guessed);
  const baseWords = [...new Set(marks.filter((m) => m.sign === 'base' && !m.guessed).map((m) => byId.get(m.id).origin.branch))];
  return { any: true, cx, cy, RING, K, quiet, lane, ring, words, marks, edges, crossings: cross(resting), rest: resting.length, folded: edges.length - resting.length,
    signs: { base: has('base', false), branch: marks.some((m) => m.sign === 'branch'), guessed: marks.some((m) => m.guessed), none: has('none', false) }, baseWords };
}

const svg = (document, tag, attrs = {}) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
const SHAPE = {
  base: (x, y) => `M${r2(x - 3)} ${r2(y)}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z`,
};
// One mark, drawn the same on the dial and in the legend: filled, or hollow when it is a guess. The sign "none" is a text and has no path.
export function originMark(document, sign, guessed = false) {
  const s = svg(document, 'svg', { class: 'brorgkey', viewBox: '-7 -7 14 14', 'aria-hidden': 'true' }); s.dataset.mark = sign;
  if (sign === 'none') { const t = svg(document, 'text', { class: 'brorgask', x: 0, y: 3.2, 'text-anchor': 'middle' }); t.textContent = '?'; s.append(t); return s; }
  const p = svg(document, 'path', { class: 'brorg', d: sign === 'base' ? SHAPE.base(0, 0) : 'M0 3L-3 -2.5H3Z' }); p.dataset.sign = sign; if (guessed) p.dataset.sure = 'guessed'; s.append(p); return s;
}

export function drawOrigins(document, lay, rows, plan) {
  if (!plan?.any) return null;
  const { cx, cy, RING } = plan; const g = svg(document, 'g', { class: 'brorigins' }); const id = `bro${++serial}`;
  for (const [k, v] of [['crossings', plan.crossings], ['rest', plan.rest], ['folded', plan.folded]]) g.dataset[k] = String(v);
  const on = (deg, r, off = 0) => { const t = deg * RAD; return [cx + Math.sin(t) * r + Math.cos(t) * off, cy - Math.cos(t) * r + Math.sin(t) * off]; };
  const P = (deg, r, off = 0) => on(deg, r, off).map(r2).join(' ');
  const arc = (from, to, r) => `M${P(from, r)}A${r2(r)} ${r2(r)} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${P(to, r)}`;
  for (const q of plan.ring) { const p = svg(document, 'path', { class: 'brorgring', d: arc(q.from, q.to, RING) }); p.dataset.sector = q.sector; g.append(p); }
  plan.words.forEach((w, i) => {
    const mid = (w.from + w.to) / 2; const low = mid > 90 && mid < 270; const pid = `${id}-w${i}`; // never upside down: on the lower half the path runs the other way
    g.append(svg(document, 'path', { id: pid, class: 'brguide', d: low ? `M${P(w.to, RING + 3.5)}A${r2(RING + 3.5)} ${r2(RING + 3.5)} 0 0 0 ${P(w.from, RING + 3.5)}` : arc(w.from, w.to, RING - 3.5) }));
    const p = svg(document, 'textPath', { href: `#${pid}`, startOffset: '50%' }); p.textContent = w.text; const t = svg(document, 'text', { class: 'brorgword' }); t.dataset.sector = w.sector; t.append(p); g.append(t);
  });
  const sure = (m) => (m.guessed ? 'guessed' : 'exact');
  for (const e of plan.edges) {
    const L = plan.lane(e.lane ?? 0); const sweep = e.sa > e.ca ? 1 : 0;
    const d = `M${P(e.ca, RING + 2.5)}L${P(e.ca, L)}A${r2(L)} ${r2(L)} 0 ${Math.abs(e.sa - e.ca) > 180 ? 1 : 0} ${sweep} ${P(e.sa, L)}L${P(e.sa, RING + 4)}`;
    const p = svg(document, 'path', { class: 'brorgarc', d, fill: 'none', 'stroke-dasharray': e.guessed ? '4 3' : null }); p.dataset.origin = e.id; p.dataset.from = e.from; p.dataset.sign = 'branch'; p.dataset.sure = sure(e); p.dataset.lane = String(e.lane ?? 0);
    if (!e.rest) p.dataset.rest = '0'; g.append(p);
  }
  for (const m of plan.marks) {
    let p;
    if (m.sign === 'none') { const [x, y] = on(m.angle, RING); p = svg(document, 'text', { class: 'brorg brorgask', x: r2(x), y: r2(y + 3.2), 'text-anchor': 'middle' }); p.textContent = '?'; }
    else if (m.sign === 'base') { const [x, y] = on(m.angle, RING); p = svg(document, 'path', { class: 'brorg', d: SHAPE.base(x, y) }); }
    else p = svg(document, 'path', { class: 'brorg', d: `M${P(m.angle, RING - 3)}L${P(m.angle, RING + 2.5, -3)}L${P(m.angle, RING + 2.5, 3)}Z` });
    p.dataset.origin = m.id; p.dataset.sign = m.sign; p.dataset.sure = m.sign === 'none' ? 'unknown' : sure(m); g.append(p);
  }
  return g;
}
