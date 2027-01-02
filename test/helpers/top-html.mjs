// Helper of TOP-T1, T2, T11, T12 (T-0449): the header of public/index.html read as a small tree, and the rules of public/ui.css read as text.
// Not a test: the CI glob is test/**/*.test.mjs. Only text: no browser and no code of the page runs here.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PUBLIC = join(ROOT, 'public');
export const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
export const read = (f) => readFileSync(join(PUBLIC, f), 'utf8');
const VOID = new Set(['link', 'meta', 'input', 'br', 'img', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);

// The nodes between two tags, comments removed. A node: { tag, attrs, kids, text, parent }.
export function parse(html) {
  const root = { tag: '#root', attrs: {}, kids: [], text: '', parent: null }; let at = root;
  const src = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const m of src.matchAll(/<\/([\w-]+)>|<([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
    const [, close, tag, attrs, self, text] = m;
    if (close) { if (VOID.has(close)) continue; while (at !== root && at.tag !== close) at = at.parent; if (at !== root) at = at.parent; continue; }
    if (text !== undefined) { at.text += text; continue; }
    const n = { tag, attrs: {}, kids: [], text: '', parent: at };
    for (const [, k, v] of (attrs ?? '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) n.attrs[k] = v ?? '';
    at.kids.push(n); if (!VOID.has(tag) && !self) at = n;
  }
  return root;
}
export const walk = (n, fn) => { for (const k of n.kids) { fn(k); walk(k, fn); } };
export const all = (n) => { const out = []; walk(n, (x) => out.push(x)); return out; };
export const byId = (n, id) => all(n).find((x) => x.attrs.id === id) ?? null;
export const textOf = (n) => n.text + n.kids.map(textOf).join('');
export const inside = (n, pred) => { for (let x = n.parent; x; x = x.parent) if (pred(x)) return true; return false; };
export const isTabs = (x) => x.tag === 'nav' && /\btabs\b/.test(x.attrs.class ?? '');

export function header() {
  const src = /<header>([\s\S]*?)<\/header>/.exec(HTML)?.[1]; if (src === undefined) throw new Error('index.html has no <header>');
  return parse(src);
}
// The /* */ comments of a stylesheet removed; media blocks found by their query with the spaces taken out.
export const css = (f = 'ui.css') => read(f).replace(/\/\*[\s\S]*?\*\//g, '');
export function media(text, q) {
  const out = []; const re = /@media\s*([^{]*)\{/g; let m;
  while ((m = re.exec(text))) {
    let depth = 1, i = re.lastIndex; while (i < text.length && depth) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++; }
    if (m[1].replace(/[\s()]/g, '') === q.replace(/[\s()]/g, '')) out.push(text.slice(re.lastIndex, i - 1));
    re.lastIndex = i;
  }
  return out.join('\n');
}
// Every rule of a text as [selector, body], media blocks kept inside as rules of their own.
export const rules = (text) => [...text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim().replace(/\s+/g, ' '), m[2].trim()]);
