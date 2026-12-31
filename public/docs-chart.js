// D23 (T-0404, 2026-12-31): the simple flowcharts of an MD file (a mermaid block), drawn without an outside library.
//   readChart(text) -> { nodes: [{ id, text, shape: box | ask | round }], edges: [{ from, to, text, dashed }] }, or null: then the page shows the text itself.
//   layoutChart(chart) -> the same with places, from left to right; drawChart(document, layout) -> svg
const NODE = /^\s*([\p{L}\p{N}_]+)\s*(?:\(\[(.+?)\]\)|\(\((.+?)\)\)|\[\((.+?)\)\]|\[(.+?)\]|\{(.+?)\}|\((.+?)\))?/u;
const LINK = /^\s*(?:(-->|---|-\.->|==>)(?:\|([^|]*)\|)?|(--|-\.|==)\s+(.+?)\s+(-->|\.->|==>|---))/;
const SKIP = /^(%%|classDef\b|class\b|style\b|linkStyle\b|click\b)/, NOT_HERE = /^(subgraph|end|direction)\b/;
const plain = (t) => t.trim().replace(/^"(.*)"$/s, '$1').replace(/<br\s*\/?>/gi, ' ');

export function readChart(source) {
  const lines = String(source).split(/[\n;]/).map((l) => l.trim()).filter((l) => l && !SKIP.test(l)); if (!/^(flowchart|graph)(\s+(LR|RL|TD|TB|BT))?$/.test(lines.shift() ?? '')) return null;
  const nodes = new Map(), edges = [];
  for (let l of lines) {
    if (NOT_HERE.test(l)) return null; let before = null, link = null;
    for (;;) {
      const group = [];
      for (;;) {
        const m = NODE.exec(l); if (!m) return null; l = l.slice(m[0].length); const text = m.slice(2).find((x) => x !== undefined);
        if (!nodes.has(m[1])) nodes.set(m[1], { id: m[1], text: m[1], shape: 'box' });
        if (text !== undefined) Object.assign(nodes.get(m[1]), { text: plain(text), shape: m[6] !== undefined ? 'ask' : m[5] !== undefined ? 'box' : 'round' });
        group.push(m[1]); const and = /^\s*&/.exec(l); if (!and) break; l = l.slice(and[0].length);
      }
      if (before) for (const from of before) for (const to of group) edges.push({ from, to, ...link });
      if (!l.trim()) break; const m = LINK.exec(l); if (!m) return null; l = l.slice(m[0].length); before = group; link = { text: plain(m[2] ?? m[4] ?? ''), dashed: (m[1] ?? m[3]).startsWith('-.') };
    }
  }
  return nodes.size ? { nodes: [...nodes.values()], edges } : null;
}

const LETTER = 7.2, H = 36, GAPX = 34, GAPY = 20, EDGE = 6, LANE = 24;
export function layoutChart({ nodes, edges }) {
  // a line to a box that is still open in the walk goes back
  const out = new Map(nodes.map((n) => [n.id, []])); edges.forEach((e, i) => out.get(e.from).push(i)); const state = new Map(), back = new Set(), order = [];
  const visit = (id) => { state.set(id, 1); for (const i of out.get(id)) { const to = edges[i].to; if (state.get(to) === 1) back.add(i); else if (!state.has(to)) visit(to); } state.set(id, 2); order.unshift(id); };
  for (const n of nodes) if (!state.has(n.id)) visit(n.id);
  const step = new Map(nodes.map((n) => [n.id, 0])); for (const id of order) for (const i of out.get(id)) if (!back.has(i)) step.set(edges[i].to, Math.max(step.get(edges[i].to), step.get(id) + 1));
  const cols = []; for (const n of nodes) (cols[step.get(n.id)] ??= []).push({ ...n, h: H, w: Math.round(Math.max(44, n.text.length * LETTER + (n.shape === 'ask' ? 44 : 24))) });
  // a way back goes under the boxes, or over them when another box stands under its goal
  const over = (e) => cols[step.get(e.to)].at(-1).id !== e.to, roof = EDGE + LANE * edges.filter((e, i) => back.has(i) && over(e)).length;
  const most = Math.max(...cols.map((c) => c.length)), tall = most * H + (most - 1) * GAPY; let x = EDGE; const at = new Map();
  cols.forEach((col, c) => {
    const w = Math.max(...col.map((n) => n.w)), h = col.length * H + (col.length - 1) * GAPY;
    col.forEach((n, i) => { n.x = x + (w - n.w) / 2; n.y = roof + (tall - h) / 2 + i * (H + GAPY); at.set(n.id, n); });
    const word = Math.max(0, ...edges.filter((e, i) => !back.has(i) && step.get(e.from) === c).map((e) => e.text.length)); x += w + Math.max(GAPX, word * LETTER + 26);
  });
  let lane = 0, high = 0; const floor = roof + tall;
  const lines = edges.map((e, i) => {
    const a = at.get(e.from), b = at.get(e.to), isBack = back.has(i);
    if (isBack && over(e)) { const y = roof - LANE * ++high + 6, x1 = a.x + a.w / 2, x2 = b.x + b.w / 2; return { ...e, back: true, d: `M${x1} ${a.y}V${y}H${x2}V${b.y}`, tx: (x1 + x2) / 2, ty: y + 14 }; }
    if (isBack) { const y = floor + LANE * ++lane, x1 = a.x + a.w / 2, x2 = b.x + b.w / 2 + (a === b ? 14 : 0); return { ...e, back: true, d: `M${x1} ${a.y + a.h}V${y}H${x2}V${b.y + b.h}`, tx: (x1 + x2) / 2, ty: y - 5 }; }
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, m = (x1 + x2) / 2; return { ...e, back: false, d: y1 === y2 ? `M${x1} ${y1}H${x2}` : `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, tx: m, ty: (y1 + y2) / 2 - 6 };
  });
  return { nodes: [...at.values()], edges: lines, w: Math.ceil(Math.max(...[...at.values()].map((n) => n.x + n.w)) + EDGE), h: Math.ceil(floor + LANE * lane + EDGE) };
}

let count = 0;
export function drawChart(document, { nodes, edges, w, h }) {
  const svg = (tag, attrs, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); n.append(...kids); return n; };
  const tip = `docsTip${++count}`, name = new Map(nodes.map((n) => [n.id, n.text]));
  const root = svg('svg', { class: 'docschart', style: `min-width:${Math.round(w * 0.75)}px`, width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': `Flow: ${edges.map((e) => `${name.get(e.from)} to ${name.get(e.to)}${e.text ? ` (${e.text})` : ''}`).join(', ')}` }); root.dataset.testid = 'docs-chart';
  root.append(svg('defs', {}, svg('marker', { id: tip, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, svg('path', { class: 'docschart-tip', d: 'M0 0L10 5L0 10z' }))));
  for (const e of edges) root.append(svg('path', { class: 'docschart-line', d: e.d, 'marker-end': `url(#${tip})`, ...(e.dashed ? { 'stroke-dasharray': '5 4' } : {}) }));
  for (const n of nodes) {
    const { x, y } = n, c = 12, d = `M${x + c} ${y}H${x + n.w - c}L${x + n.w} ${y + n.h / 2}L${x + n.w - c} ${y + n.h}H${x + c}L${x} ${y + n.h / 2}Z`;
    root.append(n.shape === 'ask' ? svg('path', { class: 'docschart-ask', d }) : svg('rect', { class: 'docschart-box', x, y, width: n.w, height: n.h, rx: n.shape === 'round' ? n.h / 2 : 6 }), svg('text', { x: x + n.w / 2, y: y + n.h / 2 + 4.5, 'text-anchor': 'middle' }, n.text));
  }
  for (const e of edges) if (e.text) root.append(svg('text', { class: 'docschart-word', x: e.tx, y: e.ty, 'text-anchor': 'middle' }, e.text));
  return root;
}
