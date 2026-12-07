import { SVG, drawFlow } from './flow.js';

// "Export image" of the Flow graph (T-0007): the whole graph as a PNG at 2x, as it looks on screen, with a title, the
// time and the legend. The pure parts (name, scale, SVG text) come first; the browser parts take their objects as arguments.
const pad = (n) => String(n).padStart(2, '0');
// local date and time: "2026-11-22 21:50"
export const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// only [A-Za-z0-9._-]: anything else one dash, no leading dot or dash, at most 60 characters before the time
export const safeName = (s) => String(s ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[.-]+/, '').slice(0, 60).replace(/-+$/, '') || 'flow';
export const fileName = (base, d) => `${safeName(base)}-${stamp(d).replace(' ', '-').replace(':', '')}.png`;
// The picture's name (owner 11-24, T-0040 F3): the ticket only when every node drawn belongs to that one ticket; a second
// ticket, or a chain with no ticket (a plain session), gives "flow-live". Focus never narrows it: the image shows all.
export function liveName(layout) {
  const nodes = layout?.nodes ?? [];
  const t = nodes[0]?.ticket;
  return t && nodes.every((n) => n.ticket === t) ? t : 'flow-live';
}
// Canvas limits differ by browser (phones are the tightest); these are defaults, and render() still checks it drew.
export const LIMITS = { maxSide: 16000, maxArea: 64e6 };
export function exportScale(w, h, { maxSide = LIMITS.maxSide, maxArea = LIMITS.maxArea } = {}) {
  if (!(w > 0 && h > 0)) return 2;
  return Math.min(2, maxSide / w, maxSide / h, Math.sqrt(maxArea / (w * h)));
}

// ---- the standalone SVG as text: only drawing tags and attributes are written, so a label can never become markup
// and nothing in the image points outside it (the one link is the arrow head's internal marker) ----
const TAGS = new Set(['svg', 'g', 'defs', 'marker', 'rect', 'path', 'circle', 'line', 'text']);
const ATTRS = ['id', 'width', 'height', 'viewBox', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'rx', 'cx', 'cy', 'r', 'd', 'transform', 'text-anchor', 'refX', 'refY',
  'markerWidth', 'markerHeight', 'orient', 'marker-end', 'style'];
// the graph's three arrow heads (forward, Fable back, Opus rework): the only ids and the only links an image keeps
const MARKERS = new Set(['flow-arrow', 'flow-back', 'flow-rework']);
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
// characters XML 1.0 forbids (a control character makes the whole image fail to load)
// eslint-disable-next-line no-control-regex
export const xmlText = (s) => String(s ?? '').replace(/[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu, '');
const esc = (s) => xmlText(s).replace(/[&<>"']/g, (c) => ENT[c]);
// a style keeps plain values only: no url(), var() or at-rule can reach the image
const safeStyle = (s) => String(s).split(';').map((d) => d.trim()).filter((d) => d && !/url\(|var\(|@|\\/i.test(d)).join(';');
const tagOf = (n) => String(n.localName ?? n.tagName ?? '');
function attrText(n, name) {
  let v = n.getAttribute?.(name); if (v == null) return '';
  if (name === 'marker-end' && !MARKERS.has(/^url\(#([\w-]+)\)$/.exec(v)?.[1])) return '';
  if (name === 'id' && !MARKERS.has(v)) return '';
  if (name === 'style') { v = safeStyle(v); if (!v) return ''; }
  return ` ${name}="${esc(v)}"`;
}
export function toXml(n, root = true) {
  const tag = tagOf(n); if (!TAGS.has(tag)) return '';
  const kids = Array.from(n.children ?? []).filter((k) => TAGS.has(tagOf(k)));
  // words only inside a text element: a hover title (dropped above) never spills its text into a shape
  const inner = kids.length ? kids.map((k) => toXml(k, false)).join('') : tag === 'text' ? esc(n.textContent) : '';
  return `<${tag}${root ? ' xmlns="http://www.w3.org/2000/svg"' : ''}${ATTRS.map((a) => attrText(n, a)).join('')}>${inner}</${tag}>`;
}

// ---- the export SVG: the graph drawn again from the layout (so pan, zoom and scroll never clip it), its paint read
// from a frozen copy inside the card and written on as plain values, under a header band with title, time and legend ----
export const MARGIN = 16;
const MIN_W = 360;
// what the screen's stylesheet decides about each shape and text; written on as inline style, the classes then go
const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'paint-order', 'display'];
const mk = (doc, tag, attrs = {}, text) => { const n = doc.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v)); if (text != null) n.textContent = xmlText(text); return n; };
const styleOf = (cs, props) => props.map(([to, from = to]) => [to, cs.getPropertyValue(from)]).filter(([, v]) => v !== '').map(([k, v]) => `${k}:${v}`).join(';');
const px = (cs, fallback) => parseFloat(cs.getPropertyValue('font-size')) || fallback;
const TEXT = [['font-family'], ['font-size'], ['font-weight'], ['fill', 'color']];
const clear = (c) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c);

// doc: the page; layout: F.layoutFlow's; focus, inactive: as drawn on screen; host: an element inside the card (.act),
// where the frozen copy is read; getStyle: getComputedStyle; legend: [{ label, dot, width }] from the screen's legend;
// look: { stage, title, small } elements whose computed colour and type the header takes.
export function exportSvg({ doc, layout, focus = null, matches = null, host, getStyle, title, time, note = '', legend = [], look }) {
  const graph = mk(doc, 'svg', { class: 'fgraph' });
  drawFlow(graph, layout, { document: doc, focus, matches });
  const probe = doc.createElement('div'); probe.className = 'fxprobe'; probe.setAttribute('aria-hidden', 'true');
  probe.style.setProperty('width', `${Math.ceil(layout.width)}px`); probe.style.setProperty('height', `${Math.ceil(layout.height)}px`);
  probe.append(graph); host.append(probe);
  let paint;
  try {
    const all = []; const walk = (n) => { for (const k of n.children) { all.push(k); walk(k); } }; walk(graph); paint = all.map((el) => [el, styleOf(getStyle(el), PAINT.map((p) => [p]))]);
  } finally { probe.remove(); }
  const defs = graph.querySelector('defs'), cam = graph.querySelector('.fcam');
  for (const [el, style] of paint) {
    el.setAttribute('style', style);
    for (const a of ['class', 'tabindex', 'role', 'aria-label']) el.removeAttribute(a);
  }

  const T = getStyle(look.title), S = getStyle(look.small), tSize = px(T, 16), sSize = px(S, 12);
  const W = Math.ceil(Math.max(layout.width, MIN_W) + 2 * MARGIN);
  // one line each, cut to the frame (an estimate: no text is measured inside an image)
  const fitLine = (t, size) => { const n = Math.max(4, Math.floor((W - 2 * MARGIN) / (size * 0.6))); t = String(t ?? ''); return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t; };
  const head = [];
  let y = MARGIN + tSize;
  head.push(mk(doc, 'text', { x: MARGIN, y, style: styleOf(T, TEXT) }, fitLine(title, tSize)));
  y += Math.round(sSize * 1.7);
  head.push(mk(doc, 'text', { x: MARGIN, y, style: styleOf(S, TEXT) }, fitLine(time, sSize)));
  if (note) { y += Math.round(sSize * 1.5); head.push(mk(doc, 'text', { x: MARGIN, y, style: styleOf(S, TEXT) }, fitLine(note, sSize))); }
  // the legend in one row, wrapping at the frame's edge: model colours, Blocked, then the three looks with their counts
  y += Math.round(sSize * 1.9); let x = MARGIN;
  for (const l of legend) {
    const w = (l.width || String(l.label).length * sSize * 0.6 + 16) + 12;
    if (x > MARGIN && x + w > W - MARGIN) { x = MARGIN; y += Math.round(sSize * 1.7); }
    const d = getStyle(l.dot); const bg = d.getPropertyValue('background-color'); const border = d.getPropertyValue('border-top-style');
    const ring = clear(bg) && border && border !== 'none';
    const dot = ring ? `fill:none;stroke:${d.getPropertyValue('border-top-color')};stroke-width:2;stroke-dasharray:${border === 'dashed' ? '2.5 1.5' : 'none'}`
      : `fill:${bg};stroke:${d.getPropertyValue('outline-color') || 'none'};stroke-width:${d.getPropertyValue('outline-style') === 'solid' ? 1 : 0};opacity:${d.getPropertyValue('opacity') || 1}`;
    head.push(mk(doc, 'circle', { cx: x + 5, cy: Math.round(y - sSize * 0.35), r: 5, style: dot }), mk(doc, 'text', { x: x + 16, y, style: styleOf(S, TEXT) }, l.label));
    x += w;
  }
  const top = Math.ceil(y + sSize);
  const H = Math.ceil(top + layout.height + MARGIN);
  const root = mk(doc, 'svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  root.append(mk(doc, 'rect', { width: W, height: H, style: `fill:${getStyle(look.stage).getPropertyValue('background-color')}` }), ...head);
  cam.setAttribute('transform', `translate(${MARGIN} ${top})`);
  root.append(defs, cam);
  return { svg: root, xml: toXml(root), width: W, height: H, top, noted: () => { throw new Error('noted: not built yet (T-0040 P8m)'); } };
}

// T-0040 P9m seam: one legend key's paint as plain values (body not built yet)
export function legendPaint(cs, shape) {
  return { shape, fill: cs.getPropertyValue('background-color') || 'none', stroke: 'none', strokeWidth: 0, dash: '', opacity: 1 };
}

// ---- the PNG: the SVG text through an image (a data: URL, which never taints the canvas) onto a canvas. A canvas past
// the browser's limit draws nothing without an error, so the first pixel (the solid background) is read back; when it
// is empty the scale steps down and it tries again ----
const FAILED = 'The image could not be drawn in this browser';
const loadImage = (img, src) => new Promise((ok, no) => { img.onload = () => ok(img); img.onerror = () => no(new Error(FAILED)); img.src = src; });
const pngOf = (canvas) => new Promise((ok) => canvas.toBlob((b) => ok(b), 'image/png'));
export async function renderPng(xml, w, h, { createImage, createCanvas, limits = LIMITS, minScale = 0.25 }) {
  const img = await loadImage(createImage(), `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
  // the first try is at the scale that fits, however small; the next ones step down while above minScale
  for (let scale = exportScale(w, h, limits), first = true; first || scale >= minScale; scale *= 0.7, first = false) {
    const canvas = createCanvas(); canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
    try {
      const ctx = canvas.getContext('2d'); if (!ctx) continue;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (ctx.getImageData(0, 0, 1, 1).data[3] !== 255) continue;
      const blob = await pngOf(canvas); if (!blob) continue;
      return { blob, scale, width: canvas.width, height: canvas.height };
    } catch { /* past a limit, or tainted: smaller, or give up below */ } finally { canvas.width = 0; canvas.height = 0; }
  }
  throw new Error(FAILED);
}

// A temporary <a download> with an object URL, revoked afterwards. A browser without download support gets an
// "Open image" link to tap instead (a window opened after the awaits would be blocked as a popup).
export function saveBlob({ doc, blob, name, URL, later = (fn) => setTimeout(fn, 60000)?.unref?.() }) {
  const url = URL.createObjectURL(blob); const a = doc.createElement('a');
  if (!('download' in a)) {
    a.textContent = 'Open image'; a.href = url; a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
    later(() => URL.revokeObjectURL(url)); return { link: a };
  }
  a.href = url; a.download = name; a.hidden = true;
  doc.body.append(a); a.click(); a.remove();
  later(() => URL.revokeObjectURL(url));
  return { link: null };
}
