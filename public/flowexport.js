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
// Δ 2026-12-16 (ship): T-0121 draws step shapes as polygon and polyline; the image keeps them
const TAGS = new Set(['svg', 'g', 'defs', 'marker', 'rect', 'path', 'circle', 'line', 'polygon', 'polyline', 'text']);
const ATTRS = ['id', 'width', 'height', 'viewBox', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'rx', 'ry', 'points', 'cx', 'cy', 'r', 'd', 'transform', 'text-anchor', 'refX', 'refY',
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
const mk = (doc, tag, attrs = {}) => { const n = doc.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v)); return n; };
const styleOf = (cs, props) => props.map(([to, from = to]) => [to, cs.getPropertyValue(from)]).filter(([, v]) => v !== '').map(([k, v]) => `${k}:${v}`).join(';');
const px = (cs, fallback) => parseFloat(cs.getPropertyValue('font-size')) || fallback;
const TEXT = [['font-family'], ['font-size'], ['font-weight'], ['fill', 'color']];
const clear = (c) => !c || c === 'transparent' || c === 'none' || /^rgba\(.*[,/]\s*0\)$/.test(c);
// one element as text, from plain values (the header is never built as page elements)
const tagXml = (tag, attrs, inner = '') => `<${tag}${Object.entries(attrs).filter(([, v]) => v != null && v !== '')
  .map(([k, v]) => ` ${k}="${esc(k === 'style' ? safeStyle(v) : v)}"`).join('')}>${inner}</${tag}>`;

// ---- grey: a past agent is greyed on screen by CSS filter: grayscale(1), which an image must not carry (a filter is
// a link, and some viewers drop it). The greyed subtree's fills and strokes are written as their grey instead ----
const LUMA = [0.2126, 0.7152, 0.0722]; // the CSS grayscale() weights
// how grey a computed filter makes an element: 0 (none) to 1
export function greyAmount(filter) {
  const m = /grayscale\(\s*([\d.]*)(%?)\s*\)/i.exec(String(filter ?? '')); if (!m) return 0;
  const k = m[1] === '' ? 1 : Number(m[1]) / (m[2] ? 100 : 1);
  return Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 0;
}
function rgbOf(c) {
  const s = String(c ?? '').trim(); let m;
  if ((m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(s))) return { rgb: [+m[1], +m[2], +m[3]], a: m[4] ?? null };
  if ((m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(s))) { const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]; return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), a: null }; }
  return null;
}
// a colour as grayscale(k) shows it; a value that is no colour (none, a marker link) stays as it is
export function greyOf(c, k = 1) {
  const p = rgbOf(c); if (!p || !k) return c;
  const L = p.rgb.reduce((s, v, i) => s + v * LUMA[i], 0);
  const [r, g, b] = p.rgb.map((v) => Math.round(v + (L - v) * k));
  return p.a == null ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${p.a})`;
}
const greyStyle = (cs, ks) => PAINT.map((p) => [p, cs.getPropertyValue(p)]).filter(([, v]) => v !== '')
  .map(([p, v]) => `${p}:${p === 'fill' || p === 'stroke' ? ks.reduce((c, k) => greyOf(c, k), v) : v}`).join(';');

// ---- the legend key, read by the page from one key element's computed style and drawn here from plain values ----
const DASH = { solid: () => '', dashed: (shape) => (shape === 'line' ? '6 4' : '3 2'), dotted: () => '1 2' };
export function legendPaint(cs, shape) {
  const v = (p) => String(cs.getPropertyValue(p) ?? '').trim();
  const bg = v('background-color'), style = v('border-top-style'), colour = v('border-top-color');
  const width = parseFloat(v('border-top-width')) || 0, opacity = parseFloat(v('opacity'));
  const bordered = Boolean(style) && style !== 'none' && width > 0;
  return {
    shape,
    fill: shape === 'line' || clear(bg) ? 'none' : bg,
    stroke: shape === 'line' ? colour || 'none' : bordered ? colour : 'none',
    strokeWidth: style && style !== 'none' ? width : 0,
    dash: DASH[style]?.(shape) ?? '',
    opacity: Number.isFinite(opacity) ? opacity : 1,
  };
}
const KEY_W = { line: 28, dot: 16, box: 16 };
function legendKey(l, x, mid) {
  const style = `fill:${l.fill ?? 'none'};stroke:${l.stroke ?? 'none'};stroke-width:${Number(l.strokeWidth) || 0}${l.dash ? `;stroke-dasharray:${l.dash}` : ''};opacity:${l.opacity ?? 1}`;
  if (l.shape === 'box') return tagXml('rect', { x, y: mid - 5, width: 10, height: 10, rx: 2, style });
  if (l.shape === 'line') return tagXml('line', { x1: x, y1: mid, x2: x + 22, y2: mid, style });
  return tagXml('circle', { cx: x + 5, cy: mid, r: 5, style }); // a dot, and any shape it does not know
}

// doc: the page; layout: F.layoutFlow's; focus, matches: as drawn on screen; host: the card (.act), where the frozen copy
// is read, so the page's own cascade (Show past as active or not) decides grey; getStyle: getComputedStyle;
// legend: [{ label, width, shape, fill, stroke, strokeWidth, dash, opacity }] (plain values, see legendPaint);
// look: { stage, title, small } elements whose computed colour and type the header takes.
// Everything the page decides is read in this one call; noted(note) redraws the header from those values alone.
export function exportSvg({ doc, layout, focus = null, matches = null, host, getStyle, title, time, note = '', legend = [], look }) {
  const graph = mk(doc, 'svg', { class: 'fgraph' });
  // Δ 2026-12-16 (ship, SHIP-T04): the screen already grouped this layout (T-0132); draw it as it is, never group again
  drawFlow(graph, layout, { document: doc, focus, matches, groups: false });
  const probe = doc.createElement('div'); probe.className = 'fxprobe'; probe.setAttribute('aria-hidden', 'true');
  probe.style.setProperty('width', `${Math.ceil(layout.width)}px`); probe.style.setProperty('height', `${Math.ceil(layout.height)}px`);
  probe.append(graph); host.append(probe);
  const defs = graph.querySelector('defs'), cam = graph.querySelector('.fcam');
  const paint = [];
  try {
    const walk = (n, ks) => { for (const k of n.children) { const cs = getStyle(k); const g = greyAmount(cs.getPropertyValue('filter')); const mine = g ? [...ks, g] : ks; paint.push([k, greyStyle(cs, mine)]); walk(k, mine); } };
    walk(graph, []);
  } finally { probe.remove(); }
  for (const [el, style] of paint) {
    el.setAttribute('style', style);
    for (const a of ['class', 'tabindex', 'role', 'aria-label']) el.removeAttribute(a);
  }
  const defsXml = toXml(defs, false);
  const camStyle = cam.getAttribute('style'), camXml = Array.from(cam.children, (k) => toXml(k, false)).join('');

  const T = getStyle(look.title), S = getStyle(look.small), tSize = px(T, 16), sSize = px(S, 12);
  const tStyle = styleOf(T, TEXT), sStyle = styleOf(S, TEXT), bg = getStyle(look.stage).getPropertyValue('background-color');
  const keys = legend.map((l) => ({ ...l }));
  const W = Math.ceil(Math.max(layout.width, MIN_W) + 2 * MARGIN), graphH = layout.height;
  // one line each, cut to the frame (an estimate: no text is measured inside an image)
  const fitLine = (t, size) => { const n = Math.max(4, Math.floor((W - 2 * MARGIN) / (size * 0.6))); t = String(t ?? ''); return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t; };
  const line = (y, style, t, size) => tagXml('text', { x: MARGIN, y, style }, esc(fitLine(t, size)));

  const compose = (n) => {
    const head = [];
    let y = MARGIN + tSize;
    head.push(line(y, tStyle, title, tSize));
    y += Math.round(sSize * 1.7);
    head.push(line(y, sStyle, time, sSize));
    if (n) { y += Math.round(sSize * 1.5); head.push(line(y, sStyle, n, sSize)); }
    // the legend in one row, wrapping at the frame's edge, each key in its own shape
    y += Math.round(sSize * 1.9); let x = MARGIN;
    for (const l of keys) {
      const kw = KEY_W[l.shape] ?? KEY_W.dot;
      const w = (l.width || String(l.label).length * sSize * 0.6 + kw) + 12;
      if (x > MARGIN && x + w > W - MARGIN) { x = MARGIN; y += Math.round(sSize * 1.7); }
      head.push(legendKey(l, x, Math.round(y - sSize * 0.35)), tagXml('text', { x: x + kw, y, style: sStyle }, esc(l.label)));
      x += w;
    }
    const top = Math.ceil(y + sSize);
    const H = Math.ceil(top + graphH + MARGIN);
    const xml = `<svg xmlns="${SVG}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${tagXml('rect', { width: W, height: H, style: `fill:${bg}` })}${head.join('')}`
      + `${defsXml}${tagXml('g', { transform: `translate(${MARGIN} ${top})`, style: camStyle }, camXml)}</svg>`;
    return { xml, width: W, height: H, top };
  };
  return { ...compose(note), noted: (n) => compose(n) };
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

// A temporary <a download> with an object URL, revoked through `later` (60 s after the click by default: never in the
// same tick, or some browsers cancel the download). A browser without download support gets an "Open image" link to tap
// instead (a window opened after the awaits would be blocked as a popup); that URL lives until the caller calls revoke().
export function saveBlob({ doc, blob, name, URL, later = (fn) => setTimeout(fn, 60000)?.unref?.() }) {
  const url = URL.createObjectURL(blob); const a = doc.createElement('a');
  let done = false; const revoke = () => { if (!done) { done = true; URL.revokeObjectURL(url); } };
  if (!('download' in a)) {
    a.textContent = 'Open image'; a.href = url; a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
    return { link: a, revoke };
  }
  a.href = url; a.download = name; a.hidden = true;
  doc.body.append(a); a.click(); a.remove();
  later(revoke);
  return { link: null, revoke: () => {} };
}
