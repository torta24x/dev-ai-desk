// T-0121: the ONE catalog of step shapes for the Flow graph and its legend. Data and geometry only: no imports, no DOM, no colours.
// Owner (2026-12-13): "different shapes for different kind of operations ... a set of catalog for these".
export const KINDS = ['input', 'rewrite', 'plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
export const SHAPES = {
  input: { label: 'Input', shape: 'tab' },
  rewrite: { label: 'Rewrite', shape: 'disk', size: 56 },
  plan: { label: 'Plan', shape: 'chamfer' },
  reprompt: { label: 'Re-prompt', shape: 'tip' },
  check: { label: 'Check', shape: 'hexa' },
  context: { label: 'Context', shape: 'scoop' },
  build: { label: 'Build', shape: 'slab' },
  testwrite: { label: 'Test cases', shape: 'leftcut' },
  testrun: { label: 'Test run', shape: 'rightcut' },
  review: { label: 'Review', shape: 'soft' },
  final: { label: 'Final', shape: 'diagcut' },
  rework: { label: 'Rework', shape: 'antidiag' },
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
// Δ 2026-12-15 (T-0133): contract stubs for W1 (C1 textBox, C4 marks); real geometry lands in the next commit
export const textBox = (kind, w, h) => ({ x: 14, y: 0, w: w - 22, h });
export const marks = () => [];
