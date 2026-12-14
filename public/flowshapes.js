// T-0121: the ONE catalog of step shapes for the Flow graph and its legend. Data and geometry only: no imports, no DOM, no colours.
// Owner (2026-12-13): "different shapes for different kind of operations ... a set of catalog for these".
export const KINDS = ['input', 'rewrite', 'plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
export const SHAPES = {
  input: { label: 'Input', shape: 'tab' },
  rewrite: { label: 'Rewrite', shape: 'disk', size: 56 },
  plan: { label: 'Plan', shape: 'pennant' },
  reprompt: { label: 'Re-prompt', shape: 'backflag' },
  check: { label: 'Check', shape: 'lozenge' },
  context: { label: 'Context', shape: 'bowl' },
  build: { label: 'Build', shape: 'notchbar' },
  testwrite: { label: 'Test cases', shape: 'dogear' },
  testrun: { label: 'Test run', shape: 'bullet' },
  review: { label: 'Review', shape: 'stopsign' },
  final: { label: 'Final', shape: 'frame' },
  rework: { label: 'Rework', shape: 'harpoon' },
};
const ROLE_KIND = { rewrite: 'rewrite', check: 'check', context: 'context', build: 'build', review: 'review', final: 'final', rework: 'rework', test: 'testwrite', run: 'testrun' };
export function kindOf(n) {
  if (!n) return null;
  if (n.kind === 'ask') return 'input';
  if (n.kind !== 'helper' && n.kind !== 'lead' && n.kind !== 'stage') return null;
  const role = n.loop?.role; if (!role) return null;
  if (role === 'plan') return (n.loop.round ?? 1) >= 2 ? 'reprompt' : 'plan';
  return ROLE_KIND[role] ?? null;
}
const pts = (a) => a.map((p) => p.join(',')).join(' ');
// corner cuts at most 12 deep; points are listed clockwise from the top left
export function outline(kind, w, h) {
  const B = Math.min(12, Math.round(h * 0.3)); const m = h / 2; const box = { width: w, height: h };
  const poly = (a) => ({ tag: 'polygon', attrs: { points: pts(a), ...box } });
  switch (kind) {
    case 'rewrite': { const r = Math.min(w, h) / 2; return { tag: 'circle', attrs: { cx: w / 2, cy: h / 2, r, ...box } }; }
    case 'input': return poly([[B, 0], [w, 0], [w, h], [B, h], [0, m]]);
    case 'plan': return poly([[B, 0], [w - B, 0], [w, B], [w, h - B], [w - B, h], [B, h], [0, h - B], [0, B]]);
    case 'reprompt': return poly([[0, 0], [w - B, 0], [w, m], [w - B, h], [0, h]]);
    case 'check': return poly([[B, 0], [w - B, 0], [w, m], [w - B, h], [B, h], [0, m]]);
    case 'context': return poly([[B, 0], [w, 0], [w, h], [B, h], [0, h - B], [0, B]]);
    case 'build': return { tag: 'rect', attrs: { ...box, rx: 2 } };
    case 'testwrite': return poly([[B, 0], [w, 0], [w, h], [0, h], [0, B]]);
    case 'testrun': return poly([[0, 0], [w - B, 0], [w, B], [w, h], [0, h]]);
    case 'review': return { tag: 'path', attrs: { d: `M${B} 0 L${w - B} 0 Q${w} 0 ${w} ${B} L${w} ${h - B} Q${w} ${h} ${w - B} ${h} L${B} ${h} Q0 ${h} 0 ${h - B} L0 ${B} Q0 0 ${B} 0 Z`, ...box } };
    case 'final': return poly([[B, 0], [w, 0], [w, h - B], [w - B, h], [0, h], [0, B]]);
    case 'rework': return poly([[0, 0], [w - B, 0], [w, B], [w, h], [B, h], [0, h - B]]);
    default: return { tag: 'rect', attrs: { width: w, height: h, rx: 10 } };
  }
}
// Δ 2026-12-13 (T-0121 r2): one SVG path d per outline, for a CSS clip-path (no svg element in the card)
const num = (v) => String(Math.round(v * 100) / 100);
export function pathOf(kind, w, h) {
  const o = outline(kind, w, h); const a = o.attrs;
  if (o.tag === 'polygon') return `M${a.points.split(' ').join(' L')} Z`.replace(/,/g, ' ');
  if (o.tag === 'circle') return `M${num(a.cx - a.r)} ${num(a.cy)} A ${num(a.r)} ${num(a.r)} 0 1 0 ${num(a.cx + a.r)} ${num(a.cy)} A ${num(a.r)} ${num(a.r)} 0 1 0 ${num(a.cx - a.r)} ${num(a.cy)} Z`;
  if (o.tag === 'path') return a.d;
  const r = Math.min(a.rx ?? 0, w / 2, h / 2);
  if (!r) return `M0 0 L${num(w)} 0 L${num(w)} ${num(h)} L0 ${num(h)} Z`;
  return `M${num(r)} 0 L${num(w - r)} 0 Q${num(w)} 0 ${num(w)} ${num(r)} L${num(w)} ${num(h - r)} Q${num(w)} ${num(h)} ${num(w - r)} ${num(h)} L${num(r)} ${num(h)} Q0 ${num(h)} 0 ${num(h - r)} L0 ${num(r)} Q0 0 ${num(r)} 0 Z`;
}
export const legendItems = () => KINDS.map((kind) => ({ kind, label: SHAPES[kind].label, icon: outline(kind, 30, 18), d: pathOf(kind, 30, 18) }));
// Δ 2026-12-15 (T-0133): one ring of points per kind (silhouette), plus the text rectangle inside it and the extra strokes drawn over it.
// outline() and pathOf() above stay as live until the owner re-pins FLW-T41. Every measure is a share of h, so the 30 x 18 legend icon is the same shape.
// Every ring passes through the left-middle and right-middle of the card (FLW-T41 pass rule), so slants and points sit symmetric about the middle.
const RING_SEG = 16;
const arc = (cx, cy, rx, ry, a0, a1, n = RING_SEG) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const PI = Math.PI;
const dedupe = (r) => r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.001; });
export function silhouette(kind, w, h) {
  const m = h / 2; const S = h * 0.316; const P = h * 0.45; const C = h * 0.36; const bx = h * 0.184; const by = h * 0.21; const R = h * 0.25; let r;
  switch (kind) {
    case 'rewrite': r = arc(w / 2, h / 2, w / 2, h / 2, PI, 3 * PI, 48).slice(0, -1); break;
    case 'input': { const B = Math.min(12, Math.round(h * 0.3)); r = [[B, 0], [w, 0], [w, h], [B, h], [0, m]]; break; }
    case 'plan': r = [[0, 0], [w - P, 0], [w, m], [w - P, h], [0, h]]; break;
    case 'reprompt': r = [[S, 0], [w - R, 0], ...arc(w - R, R, R, R, -PI / 2, 0, 8), ...arc(w - R, h - R, R, R, 0, PI / 2, 8), [S, h], [0, m]]; break;
    case 'check': r = [[S, 0], [w - S, 0], [w, m], [w - S, h], [S, h], [0, m]]; break;
    case 'context': { const c = Math.min(w * 0.5, h * 1.7) / 2; const d = h * 0.16; const R2 = (c * c + d * d) / (2 * d); const a = Math.asin(c / R2);
      r = [[0, 0], [w / 2 - c, 0], ...arc(w / 2, d - R2, R2, R2, PI / 2 + a, PI / 2 - a, 14).slice(0), [w / 2 + c, 0], [w, 0], [w, h], [0, h]]; break; }
    case 'build': r = [[bx, 0], [w - bx, 0], [w - bx, by], [w, by], [w, h - by], [w - bx, h - by], [w - bx, h], [bx, h], [bx, h - by], [0, h - by], [0, by], [bx, by]]; break;
    case 'testwrite': { const C = h * 0.29; const n = 24; const wave = Array.from({ length: n + 1 }, (_, i) => { const x = w * (1 - i / n); return [x, h - h * 0.04 * (1 - Math.cos(4 * PI * (1 - i / n))) / 2]; });
      r = [[0, 0], [w - C, 0], [w, C], [w, h], ...wave.slice(1, -1), [0, h]]; break; }
    case 'testrun': r = [[0, 0], ...arc(w - h / 2, m, h / 2, m, -PI / 2, PI / 2, 14), [0, h]]; break;
    case 'review': r = [[C, 0], [w - C, 0], [w, C], [w, h - C], [w - C, h], [C, h], [0, h - C], [0, C]]; break;
    case 'final': r = [[0, 0], [w, 0], [w, h], [0, h]]; break;
    case 'rework': r = [[bx, 0], [w - S, 0], [w, m], [w - S, h], [bx, h], [bx, h - by * 1.15], [0, h - by * 1.15], [0, by * 1.15], [bx, by * 1.15]]; break;
    default: { const k = Math.min(10, h / 2); r = [...arc(w - k, k, k, k, -PI / 2, 0, 6), ...arc(w - k, h - k, k, k, 0, PI / 2, 6), ...arc(k, h - k, k, k, PI / 2, PI, 6), ...arc(k, k, k, k, PI, 3 * PI / 2, 6)]; }
  }
  return dedupe(r).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
}
// the rectangle the title and body sit in, inside the ring; x 14 and y 0 where the ring is straight enough (final, input, null)
export function textBox(kind, w, h) {
  const full = { x: 14, y: 0, w: w - 22, h };
  const row = (x, rx, y = 0.1, bh = 0.8) => ({ x: x * h, y: y * h, w: w - x * h - rx * h, h: bh * h });
  switch (kind) {
    case 'plan': return row(0.22, 0.46);
    case 'reprompt': return row(0.32, 0.1);
    case 'check': return row(0.32, 0.32);
    case 'context': return row(0.19, 0.1, 0.2, 0.8);
    case 'build': return row(0.2, 0.2);
    case 'testwrite': return row(0.19, 0.3);
    case 'testrun': return row(0.1, 0.22);
    case 'review': return row(0.27, 0.27);
    case 'rework': return row(0.2, 0.31);
    default: return full;
  }
}
// extra strokes drawn over the box with class fmark: final = inner border 4 px in, testwrite = the fold of the dog-ear
export function marks(kind, w, h) {
  if (kind === 'final') return [{ tag: 'rect', attrs: { x: 4, y: 4, width: w - 8, height: h - 8 } }];
  if (kind === 'testwrite') { const C = h * 0.29; return [{ tag: 'path', attrs: { d: `M${num(w - C)} 0 L${num(w - C)} ${num(C)} L${num(w)} ${num(C)}`, fill: 'none' } }]; }
  return [];
}

// Δ 2026-12-15 (T-0137): contract stubs for icons and the r14 look; bodies land after the tests are red
export const ICON_VIEW = 24;
export const ICONS = { input: [], rewrite: [], plan: [], reprompt: [], check: [], context: [], build: [], testwrite: [], testrun: [], review: [], final: [], rework: [], done: [] };
export function iconOf(n) { return null; }
export function shapeOf(kind, w, h, look) { return outline(kind, w, h); }
export function legendItemsFor(look) { return legendItems(); }
