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
// Δ 2026-12-15 (T-0094, FLW-T41 re-pinned under gate): the ten step kinds are drawn from silhouette(); input, rewrite and unknown kinds keep the live shape.
export function outline(kind, w, h) {
  if (STEP_KINDS.has(kind)) return { tag: 'polygon', attrs: { points: pts(silhouette(kind, w, h)), width: w, height: h } };
  return liveOutline(kind, w, h);
}
const STEP_KINDS = new Set(['plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework']);
function liveOutline(kind, w, h) {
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
  const row = (x, rx, y = 0.1, bh = 0.82) => ({ x: x * h, y: y * h, w: w - x * h - rx * h, h: bh * h });
  switch (kind) {
    case 'plan': return row(0.22, 0.46, 0.1, 0.82);
    case 'reprompt': return row(0.32, 0.1);
    case 'check': return row(0.32, 0.32);
    case 'context': return row(0.19, 0.1, 0.2, 0.8);
    case 'build': return row(0.2, 0.2);
    case 'testwrite': return row(0.19, 0.3);
    case 'testrun': return row(0.1, 0.22, 0.1, 0.8);
    case 'review': return row(0.36, 0.36, 0.1, 0.82);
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

// Δ 2026-12-15 (T-0137): one small role icon per step kind, drawn on a 24 x 24 grid, stroke only, no DOM here.
// Icons: lucide 1.28.0, ISC License, Copyright (c) Lucide Icons and Contributors
export const ICON_VIEW = 24;
export const ICONS = {
  input: [{ tag: 'polyline', attrs: { points:'22 12 16 12 14 15 10 15 8 12 2 12' } }, { tag: 'path', attrs: { d:'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' } }],
  rewrite: [{ tag: 'path', attrs: { d:'m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72' } }, { tag: 'path', attrs: { d:'m14 7 3 3' } }, { tag: 'path', attrs: { d:'M5 6v4' } }, { tag: 'path', attrs: { d:'M19 14v4' } }, { tag: 'path', attrs: { d:'M10 2v2' } }, { tag: 'path', attrs: { d:'M7 8H3' } }, { tag: 'path', attrs: { d:'M21 16h-4' } }, { tag: 'path', attrs: { d:'M11 3H9' } }],
  plan: [{ tag: 'circle', attrs: { cx:'12',cy:'12',r:'10' } }, { tag: 'path', attrs: { d:'m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z' } }],
  reprompt: [{ tag: 'path', attrs: { d:'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z' } }, { tag: 'path', attrs: { d:'M15 5.764v15' } }, { tag: 'path', attrs: { d:'M9 3.236v15' } }],
  check: [{ tag: 'path', attrs: { d:'m8 11 2 2 4-4' } }, { tag: 'circle', attrs: { cx:'11',cy:'11',r:'8' } }, { tag: 'path', attrs: { d:'m21 21-4.3-4.3' } }],
  context: [{ tag: 'path', attrs: { d:'M12 5v16' } }, { tag: 'path', attrs: { d:'M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z' } }],
  build: [{ tag: 'path', attrs: { d:'m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9' } }, { tag: 'path', attrs: { d:'m18 15 4-4' } }, { tag: 'path', attrs: { d:'m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5' } }],
  testwrite: [{ tag: 'path', attrs: { d:'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2' } }, { tag: 'path', attrs: { d:'M6.453 15h11.094' } }, { tag: 'path', attrs: { d:'M8.5 2h7' } }],
  testrun: [{ tag: 'path', attrs: { d:'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z' } }],
  review: [{ tag: 'path', attrs: { d:'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' } }, { tag: 'circle', attrs: { cx:'12',cy:'12',r:'3' } }],
  final: [{ tag: 'path', attrs: { d:'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z' } }, { tag: 'path', attrs: { d:'m9 12 2 2 4-4' } }],
  rework: [{ tag: 'path', attrs: { d:'m17 2 4 4-4 4' } }, { tag: 'path', attrs: { d:'M3 11v-1a4 4 0 0 1 4-4h14' } }, { tag: 'path', attrs: { d:'m7 22-4-4 4-4' } }, { tag: 'path', attrs: { d:'M21 13v1a4 4 0 0 1-4 4H3' } }],
  done: [{ tag: 'path', attrs: { d:'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528' } }],
};
export function iconOf(n) {
  let key = kindOf(n);
  if (!key && n?.kind === 'stage' && n.loop?.role === 'done') key = 'done';
  return key ? { key, nodes: ICONS[key] } : null;
}
// look 'r14' draws the silhouette ring as a polygon; any other look, and the kinds without a ring, keep outline()
export function shapeOf(kind, w, h, look) {
  if (look !== 'r14' || !kind || kind === 'rewrite' || kind === 'input') return outline(kind, w, h);
  return { tag: 'polygon', attrs: { points: pts(silhouette(kind, w, h)), width: w, height: h } };
}
export function legendItemsFor(look) {
  if (look !== 'r14') return legendItems();
  return KINDS.map((kind) => {
    const item = { kind, label: SHAPES[kind].label, icon: shapeOf(kind, 30, 18, 'r14'), d: pathOf(kind, 30, 18) };
    if (kind === 'input' || kind === 'rewrite') return item;
    const r = silhouette(kind, 30, 18);
    return { ...item, d: 'M' + r.map(([x, y]) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`).join(' L') + ' Z' };
  });
}
