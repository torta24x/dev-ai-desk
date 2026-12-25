// Reads the style sheets of the desk as a browser does, far enough for one question: what value does this element of fake-dom.mjs get? (T-0251, DFM-T4)
// Order: inline, then !important, specificity and place in the page, then the svg attribute. Custom properties are worked out on the element that declares
// them and go down the tree, so a colour of :root that needs a variable of the box is no colour, here as in the browser. States (:hover, :focus-visible) and
// @media blocks do not hold, unless asked for by name.
import { readFileSync } from 'node:fs';
const PUB = new URL('../../../public/', import.meta.url);
const read = (f) => { try { return readFileSync(new URL(f, PUB), 'utf8'); } catch { return ''; } };
export const sheetText = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '');
const split = (s, sep) => { const out = []; let deep = 0, at = 0; for (let i = 0; i < s.length; i++) { if ('([{'.includes(s[i])) deep++; else if (')]}'.includes(s[i])) deep--; else if (s[i] === sep && !deep) { out.push(s.slice(at, i)); at = i + 1; } } out.push(s.slice(at)); return out.map((x) => x.trim()).filter(Boolean); };
function parse(css, media = null, out = []) {
  for (let i = 0; i < css.length;) {
    const open = css.indexOf('{', i); if (open < 0) break; let end = open + 1; for (let deep = 1; deep && end < css.length; end++) deep += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
    const head = css.slice(i, open).split(';').at(-1).trim(), body = css.slice(open + 1, end - 1); i = end;
    if (head.startsWith('@')) { if (/^@(media|supports|layer|container)/.test(head)) parse(body, `${media ?? ''} ${head}`.trim(), out); continue; }
    const decls = split(body, ';').map((d) => { const k = d.indexOf(':'); return [d.slice(0, k).trim(), d.slice(k + 1).replace(/!important/, '').trim(), /!important/.test(d)]; }).filter(([k]) => k);
    for (const sel of split(head, ',')) out.push({ sel, decls, media });
  }
  return out;
}
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const attr = (el, k) => (k.startsWith('data-') && camel(k.slice(5)) in el.dataset ? String(el.dataset[camel(k.slice(5))]) : el.getAttribute(k) ?? (k === 'hidden' && el.hidden ? '' : null));
// one compound such as button.uml-head[data-x="1"]:not(.y) -> its specificity, or null when it does not fit
function compound(el, part, states) {
  let rest = part, a = 0, b = 0, c = 0; const take = (re) => { const m = re.exec(rest); if (m) rest = rest.slice(m[0].length); return m; };
  const tag = take(/^(\*|[a-zA-Z][\w-]*)/); if (tag && tag[1] !== '*') { if (tag[1].toLowerCase() !== el.tagName.toLowerCase()) return null; c++; }
  while (rest) {
    let m;
    if ((m = take(/^\.([\w-]+)/))) { if (!el.classList.contains(m[1])) return null; b++; }
    else if ((m = take(/^#([\w-]+)/))) { if (attr(el, 'id') !== m[1]) return null; a++; }
    else if ((m = take(/^\[\s*([\w-]+)\s*(?:([~^$*|]?=)\s*("[^"]*"|'[^']*'|[^\]\s]+)\s*)?\]/))) {
      const got = attr(el, m[1]); if (got === null) return null; const v = m[3]?.replace(/^["']|["']$/g, ''); b++;
      if (m[2] && !{ '=': got === v, '^=': got.startsWith(v), '$=': got.endsWith(v), '*=': got.includes(v), '~=': got.split(/\s+/).includes(v), '|=': got === v || got.startsWith(`${v}-`) }[m[2]]) return null;
    } else if ((m = take(/^:(not|is|where)\(/))) {
      let deep = 1, i = 0; for (; deep && i < rest.length; i++) deep += rest[i] === '(' ? 1 : rest[i] === ')' ? -1 : 0; const inner = split(rest.slice(0, i - 1), ','); rest = rest.slice(i);
      const hits = inner.map((s) => fits(el, s, states)); if (m[1] === 'not' ? hits.some(Boolean) : !hits.some(Boolean)) return null;
      const most = (m[1] === 'not' ? inner.map((s) => weigh(s)) : hits.filter(Boolean)).sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2])[0]; if (m[1] !== 'where') { a += most[0]; b += most[1]; c += most[2]; }
    } else if ((m = take(/^:root/))) { if (el.tagName !== 'HTML') return null; b++; } else if ((m = take(/^:([\w-]+)/)) && states.includes(m[1])) b++; else return null;
  }
  return [a, b, c];
}
const weigh = (s) => [(s.match(/#[\w-]+/g) ?? []).length, (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!not|is|where)[\w-]+/g) ?? []).length, (s.match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length];
function fits(el, sel, states) {
  const parts = []; let deep = 0, cur = '', comb = ' '; for (const ch of `${sel.trim()} `) { if ('(['.includes(ch)) deep++; if (')]'.includes(ch)) deep--; if (!deep && /[\s>+~]/.test(ch)) { if (cur) { parts.push([comb, cur]); cur = ''; comb = ' '; } if (ch.trim()) comb = ch; } else cur += ch; }
  if (!parts.length) return null; const up = (n) => (n.parentNode?.tagName ? n.parentNode : null);
  const go = (n, i) => {
    const own = compound(n, parts[i][1], states); if (!own) return null; if (!i) return own; const add = (r) => r && r.map((x, k) => x + own[k]); const how = parts[i][0];
    if (how === '>') { const p = up(n); return p && add(go(p, i - 1)); }
    if (how === ' ') { for (let p = up(n); p; p = up(p)) { const r = go(p, i - 1); if (r) return add(r); } return null; }
    const row = [...(up(n)?.children ?? [])].filter((x) => x.tagName !== '#TEXT'); const before = row.slice(0, row.indexOf(n)); for (const p of how === '+' ? before.slice(-1) : before) { const r = go(p, i - 1); if (r) return add(r); } return null;
  };
  return go(el, parts.length - 1);
}
const INHERIT = new Set(['color', 'font-size', 'font-weight', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'text-anchor', 'dominant-baseline', 'cursor', 'pointer-events', 'visibility', 'white-space']);
const SHORT = { 'border-left-color': ['border-left', 'border', 'border-color'], 'border-left-width': ['border-left', 'border', 'border-width'], 'border-top-width': ['border-top', 'border', 'border-width'], 'background-color': ['background'], 'font-size': ['font'], 'font-weight': ['font'] };
// the sheets of index.html in the order of the page, its own <style> first
export const pageSheets = () => { const html = read("index.html").replace(/<!--[\s\S]*?-->/g, ""); return [...html.matchAll(/<style>([\s\S]*?)<\/style>|<link rel="stylesheet" href="\/([\w-]+\.css)">/g)].map((m) => (m[2] ? sheetText(m[2]) : m[1].replace(/\/\*[\s\S]*?\*\//g, ""))); };
export function makeSheets(texts, states = []) {
  const rules = texts.flatMap((t) => parse(t)).filter((r) => !r.media).map((r, i) => ({ ...r, i })); const kept = new WeakMap();
  const won = (el) => { // every declared property of the element, last word first
    if (kept.has(el)) return kept.get(el); const got = new Map();
    const hits = rules.map((r) => ({ r, w: fits(el, r.sel, states) })).filter((h) => h.w).sort((x, y) => x.w[0] - y.w[0] || x.w[1] - y.w[1] || x.w[2] - y.w[2] || x.r.i - y.r.i); let n = 0;
    const put = (k, v, at) => { const old = got.get(k); if (!old || at >= old.at) got.set(k, { v, at }); };
    for (const { r } of hits) for (const [k, v, imp] of r.decls) put(k, v, ++n + (imp ? 1e9 : 0));
    const inline = [...Object.entries(el.style).filter(([, v]) => typeof v === 'string' && v !== '').map(([k, v]) => [kebab(k), v]), ...split(el.getAttribute('style') ?? '', ';').map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()])];
    for (const [k, v] of inline) put(k, v, 1e8 + ++n); kept.set(el, got); return got;
  };
  const custom = (el, name) => { for (let n = el; n?.tagName; n = n.parentNode) { const set = n.style.getPropertyValue(name); const raw = set !== '' ? { v: String(set) } : won(n).get(name); if (raw) return fill(n, raw.v, name); } return null; };
  function fill(el, v, self) {
    let s = v; for (let turn = 0; turn < 60; turn++) {
      const at = s.indexOf('var('); if (at < 0) return s; let deep = 1, i = at + 4; for (; deep; i++) { if (i >= s.length) throw new Error(`css not closed: ${v}`); deep += s[i] === '(' ? 1 : s[i] === ')' ? -1 : 0; }
      const [name, ...rest] = split(s.slice(at + 4, i - 1), ','); const got = name === self ? null : custom(el, name) ?? (rest.length ? fill(el, rest.join(','), self) : null); if (got === null) return null; s = s.slice(0, at) + got + s.slice(i);
    }
    throw new Error(`css goes round: ${v}`);
  }
  const own = (el, prop) => { const set = el.style.getPropertyValue(prop); if (set !== '') return { k: prop, v: fill(el, String(set)) }; let best = null; for (const k of [prop, ...(SHORT[prop] ?? [])]) { const g = won(el).get(k); if (g && (!best || g.at > best.at)) best = { ...g, k }; } return best && { k: best.k, v: fill(el, best.v) }; };
  function get(el, prop) {
    for (let n = el; n?.tagName; n = INHERIT.has(prop) ? n.parentNode : null) { const g = own(n, prop); if (g && g.v !== null && g.v !== 'inherit') return g.k === prop ? g.v : part(g.v, prop); const a = n.getAttribute(prop); if (!g && a !== null) return a; }
    return null;
  }
  const part = (v, prop) => { const words = split(v, ' '); if (prop === 'font-size') return words.map((w) => w.split('/')[0]).find((w) => /^[\d.]+(px|rem|em)$/.test(w)) ?? null; if (prop === 'font-weight') return words.find((w) => /^([1-9]00|bold)$/.test(w)) ?? '400'; return prop.endsWith('width') ? words.find((w) => /^[\d.]+(px)?$/.test(w)) ?? null : words.find((w) => /^(#|rgb|hsl|color-mix|transparent)/.test(w)) ?? null; };
  // how much of the element is left when every group above it fades too
  const seen = (el, top) => { let o = 1; for (let n = el; n?.tagName && n !== top; n = n.parentNode) o *= Number(get(n, 'opacity') ?? 1) * (n === el ? Number(get(n, 'stroke-opacity') ?? 1) : 1); return o; };
  return { get, custom, seen, raw: (el, prop) => own(el, prop)?.v ?? null };
}
/* ---- colour ---- */
export function rgb(c) {
  let m; const s = String(c).trim();
  if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s))) { const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  if ((m = /^hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/.exec(s))) { const [h, S, L] = [m[1] % 360, m[2] / 100, m[3] / 100]; const a = S * Math.min(L, 1 - L); return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }); }
  if ((m = /^rgb\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*\)$/.exec(s))) return m.slice(1).map(Number);
  if ((m = /^color-mix\(\s*in srgb\s*,([\s\S]*)\)$/.exec(s))) { const [x, y] = split(m[1], ',').map((p) => /^([\s\S]*?)(?:\s+([\d.]+)%)?$/.exec(p)); const k = x[2] ? x[2] / 100 : y[2] ? 1 - y[2] / 100 : 0.5; const [p, q] = [rgb(x[1]), rgb(y[1])]; return p.map((v, i) => v * k + q[i] * (1 - k)); }
  throw new Error(`this colour is not read here: ${c}`);
}
const light = (c) => { const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
