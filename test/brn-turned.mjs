import { withDone as wD } from './helpers/show-done.mjs';
// Shared by the page tests of T-0235 (BRN-T70 to T75, T78): made-up runs for a row, a page on a whole answer, and a reader of the turned dial that measures
// the drawing itself. The shares below are those of the plan (section 4), written here once more on purpose: nothing is read back from the constants of the code. No test in here.
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { H, NOW, SHAPES, STAGES, viewOf } from './brn-shapes.mjs';

export const MIN = 60_000; const RAD = Math.PI / 180;
export const SHARES = { branch: [1, 0.86], proof: [0.86, 0.62], ci: [0.62, 0.36], merged: [0.36, 0.2] }; // from the outer edge to the inner edge of each band
export const discOf = (R) => Math.max(48, 0.2 * R); // the centre
export const bandOf = (r, R) => (r <= discOf(R) + 7 ? 'live' : Object.entries(SHARES).find(([, [a, b]]) => r <= a * R + 0.5 && r > b * R - 0.5)?.[0] ?? `${r.toFixed(0)} px of ${R}`);

// ---- runs, as a row of GET /api/branches carries them (plan 3.1, 3.2) ----
export const SHA = { head: '9c41d07e', old: '5b2a4f6c', older: '1a3b5c7d' };
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
export const when = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MONTH[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const ci = (n, result, more = {}) => { const { id = 70000000001, of = n, ago = 10 - n, sha8 = SHA.head, ...rest } = more; const at = result === 'unread' ? null : NOW - ago * H; return { key: `ci:${id}:${n}`, kind: 'ci', sha8, head: sha8 === SHA.head, result, at, startedAt: at == null ? null : at - (result === 'running' ? 0 : H / 2), n, of, id, name: 'ci', failed: null, ...rest }; };
export const proof = (k, result, more = {}) => { const { ago = 20 - k, sha8 = SHA.head, ...rest } = more; return { key: `proof:${sha8}:${k}`, kind: 'proof', sha8, head: sha8 === SHA.head, result, at: NOW - ago * H, startedAt: NOW - ago * H - H / 2, n: 1, of: 1, id: null, name: 'Local proof', failed: result === 'failed' ? 1 : 0, ...rest }; };
export const attempts = (results, more = {}) => results.map((r, i) => ci(i + 1, r, { of: results.length, ago: results.length - i, ...more }));
export const runsOf = ({ proof: p = [], ci: c = [], more = {}, moreBad = {} } = {}) => ({ proof: p, ci: c, more: { proof: 0, ci: 0, ...more }, moreBad: { proof: 0, ci: 0, ...moreBad }, known: { proof: 'files', ci: 'kept' } });
let made = 0;
// One branch: a shape of brn-shapes.mjs, with its own id and name, and runs.
export const withRuns = (shape, runs, more = {}) => ({ ...structuredClone({ ...SHAPES()[shape], want: null }), id: (0x235000 + ++made).toString(16).padStart(16, '0'), branch: `feature/2026-12-20-harbour-ledger-${made}`, tip: `${SHA.head}5b2a4f6c8d0e1a3b5c7d9e0f1a2b3c4d`, ...(runs ? { runs: runsOf(runs) } : {}), ...more });
export const cellOf = (s, tone, word = s, h = 2) => ({ s, tone, word, at: NOW - h * H, note: `note ${word}` });
export const cellsWith = (row, own) => ({ ...row, cells: { ...row.cells, ...own } });

// ---- the drawing, measured ----
const num = parseFloat;
export const geo = (box) => { const [cx, cy, outer] = ['cx', 'cy', 'r'].map((k) => num(box.dataset[k])); const R = outer - 22; return { cx, cy, outer, R, far: (p) => Math.hypot(p.x - cx, p.y - cy), deg: (p) => (Math.atan2(p.x - cx, cy - p.y) / RAD + 360) % 360 }; }; // 22: the coloured band outside the lines, as before
export const spoke = (box, id) => box.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id);
const moved = (n) => { let x = 0; let y = 0; for (let q = n; q?.getAttribute; q = q.parentNode) { const m = /translate\(\s*(-?[\d.e-]+)[ ,]+(-?[\d.e-]+)/.exec(q.getAttribute('transform') ?? ''); if (m) { x += num(m[1]); y += num(m[2]); } } return [x, y]; };
const numbers = (d) => (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
const STEP = { M: 2, L: 2, C: 6, Q: 4, A: 7, H: 1, V: 1 };
// The straight and curved lines of a path as lists of points; an arc of a circle in steps.
export function lineOf(d) {
  const out = []; let own = null; let x = 0; let y = 0; for (const [, c, rest] of d.matchAll(/([MLHVCQAZmlhvcqaz])([^MLHVCQAZmlhvcqaz]*)/g)) {
    const C = c.toUpperCase(); const rel = c !== C; if (C === 'Z') { if (own) { own.push(own[0]); [x, y] = own[0]; } continue; } const v = numbers(rest); const step = STEP[C];
    for (let i = 0; i + step <= v.length; i += step) {
      const [px, py] = [x, y]; const [ox, oy] = rel ? [x, y] : [0, 0]; if (C === 'H') x = v[i] + ox; else if (C === 'V') y = v[i] + oy; else { x = v[i + step - 2] + ox; y = v[i + step - 1] + oy; }
      if (C === 'M' && i === 0) out.push(own = []);
      if (C === 'A') { const r = v[i]; const large = v[i + 3]; const sweep = v[i + 4]; const dx = x - px; const dy = y - py; const l = Math.hypot(dx, dy); if (l && r) { const rr = Math.max(r, l / 2); const h = Math.sqrt(Math.max(0, rr * rr - l * l / 4)) * (large === sweep ? -1 : 1); const mx = (px + x) / 2 - dy / l * h; const my = (py + y) / 2 + dx / l * h; const a = Math.atan2(py - my, px - mx); let b = Math.atan2(y - my, x - mx); if (sweep && b < a) b += 2 * Math.PI; if (!sweep && b > a) b -= 2 * Math.PI; for (let k = 1; k < 24; k++) { const t = a + (b - a) * k / 24; own.push([mx + Math.cos(t) * rr, my + Math.sin(t) * rr]); } } }
      own.push([x, y]);
    }
  } return out;
}
// Half the size of a mark: its farthest drawn part from its middle, with the half of a line that lies outside, without the halo round it and what beats.
const UNSEEN = /halo|pulse|move|hit|glow/;
const shapesIn = (n) => { const own = [...(n.children ?? [])].flatMap((c) => (UNSEEN.test(c.getAttribute?.('class') ?? '') ? [] : c.tagName === 'g' || c.tagName === 'G' ? shapesIn(c) : [c])); return own; };
const partsOf = (n) => (['circle', 'rect', 'path'].includes(String(n.tagName).toLowerCase()) ? [n] : shapesIn(n)).filter((c) => ['circle', 'rect', 'path', 'text', 'line'].includes(String(c.tagName).toLowerCase()));
const turnOf = (n) => { const m = /rotate\(\s*(-?[\d.]+)/.exec(n.getAttribute('transform') ?? ''); return m ? num(m[1]) * RAD : 0; };
const own = (n, k, or = 0) => { const v = num(n.getAttribute(k)); return Number.isFinite(v) ? v : or; };
// The marks of branch-graph.js are drawn large and scaled down.
const scaleAt = (n) => { let k = 1; for (let q = n; q?.getAttribute && !q.classList?.contains('brspoke'); q = q.parentNode) { const m = /scale\(\s*([\d.]+)/.exec(q.getAttribute('transform') ?? ''); if (m) k *= num(m[1]); } return k; };
// The outline of one part of a mark in px from the middle of the mark: a list of lines, a circle in 48 steps.
function outline(n) {
  const tag = String(n.tagName).toLowerCase(); const t = turnOf(n); const k = scaleAt(n); const turn = ([x, y]) => [(x * Math.cos(t) - y * Math.sin(t)) * k, (x * Math.sin(t) + y * Math.cos(t)) * k];
  if (tag === 'circle') { const [x, y, r] = [own(n, 'cx'), own(n, 'cy'), own(n, 'r')]; return [Array.from({ length: 49 }, (_, k) => [x + Math.cos(k / 24 * Math.PI) * r, y + Math.sin(k / 24 * Math.PI) * r]).map(turn)]; }
  if (tag === 'rect') { const [x, y, w, h] = [own(n, 'x'), own(n, 'y'), own(n, 'width'), own(n, 'height')]; return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(turn)]; }
  if (tag === 'line') return [[[own(n, 'x1'), own(n, 'y1')], [own(n, 'x2'), own(n, 'y2')]].map(turn)];
  if (tag === 'path') return lineOf(n.getAttribute('d') ?? '').map((l) => l.map(turn)); return [];
}
export const halfOf = (n) => Math.max(0, ...partsOf(n).map((c) => Math.max(0, ...outline(c).flat().map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)))) + (c.hasAttribute('stroke-width') ? own(c, 'stroke-width') / 2 * scaleAt(c) : 0)));
// The bars of a push across the line of a branch, as distances from the middle: short straight lines that stand across it and belong to no mark.
export function barsOf(box, id) { const g = geo(box); const marks = marksOf(box, id).map((p) => p.n); const [x, y] = lineOf(spoke(box, id).querySelector('.brlead').getAttribute('d'))[0][0]; const l = Math.hypot(x - g.cx, y - g.cy); const u = [(x - g.cx) / l, (y - g.cy) / l]; return spoke(box, id).querySelectorAll('path').filter((n) => !marks.some((m) => m.contains(n))).flatMap((n) => lineOf(n.getAttribute('d') ?? '')).filter((l) => l.length === 2).map(([a, b]) => ({ long: Math.hypot(a[0] - b[0], a[1] - b[1]), along: Math.abs((a[0] - b[0]) * u[0] + (a[1] - b[1]) * u[1]), r: Math.hypot((a[0] + b[0]) / 2 - g.cx, (a[1] + b[1]) / 2 - g.cy) })).filter((l) => l.long > 2 && l.along < 0.5).map((l) => l.r); }
// Every mark on the line of a branch: where it stands, how large it is, what it carries.
export function marksOf(box, id = null) {
  const g = geo(box); return box.querySelectorAll('[data-spoke]').filter((s) => !id || s.dataset.spoke === id).flatMap((s) => { const seen = new Set(); return ['[data-run]', '[data-fold]', '[data-shape]', '[data-now]', '[data-kind]', '[data-node]'].flatMap((q) => s.querySelectorAll(q)).filter((n) => !seen.has(n) && seen.add(n) && !/^(path)$/i.test(n.tagName) && !UNSEEN.test(n.getAttribute('class') ?? '')).filter((n, _, all) => !all.some((q) => q !== n && q.contains(n))).map((n) => {
    const [x, y] = moved(n); const p = { n, id: s.dataset.spoke, x, y, run: n.dataset.run ?? null, fold: n.dataset.fold ?? null, shape: n.dataset.shape ?? null, node: n.dataset.node ?? null, kind: n.dataset.kind ?? null, now: 'now' in n.dataset, half: halfOf(n), title: n.querySelector('title')?.textContent ?? '' }; p.r = g.far(p); p.band = bandOf(p.r, g.R); return p; }); });
}
export const isTick = (p) => p.run != null || p.fold != null;
// Distances from the middle that the paths of a branch with one of these classes run from and to.
export function spanOf(box, id, ...classes) { const g = geo(box); const all = classes.flatMap((c) => spoke(box, id).querySelectorAll(c)).flatMap((n) => lineOf(n.getAttribute('d') ?? '')).flat().map(([x, y]) => Math.hypot(x - g.cx, y - g.cy)); return all.length ? [Math.min(...all), Math.max(...all)] : null; }

// ---- the style sheet, enough of it to know what a part of the drawing is painted with ----
export const cssText = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rulesOf = (css) => { const flat = css.replace(/@(?:media|keyframes)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''); const out = []; let order = 0; for (const [, sel, body] of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const one of sel.replace(/:is\([^)]*\)/g, '.never').split(',')) out.push({ sel: one.trim(), order: order++, set: Object.fromEntries(body.split(';').map((d) => d.split(/:(.*)/s).slice(0, 2).map((x) => (x ?? '').trim())).filter(([k]) => k)) }); return out; };
const simple = (n, s) => { if (/:(hover|focus|not|is|has|nth)/.test(s)) return false; const tag = /^[a-z][\w-]*/i.exec(s)?.[0]; if (tag && String(n.tagName).toLowerCase() !== tag.toLowerCase()) return false; for (const [, c] of s.matchAll(/\.([\w-]+)/g)) if (!n.classList?.contains(c)) return false; for (const [, k, , v] of s.matchAll(/\[data-([\w-]+)(=["']?([^"'\]]*)["']?)?\]/g)) { const key = k.replace(/-(\w)/g, (_, c) => c.toUpperCase()); if (!(key in (n.dataset ?? {})) || (v !== undefined && n.dataset[key] !== v)) return false; } return true; };
const hits = (n, sel) => { const parts = sel.replace(/\s*>\s*/g, ' > ').split(/\s+/); const go = (x, i) => { if (!simple(x, parts[i])) return false; if (i === 0) return true; if (parts[i - 1] === '>') return Boolean(x.parentNode?.getAttribute) && go(x.parentNode, i - 2); for (let p = x.parentNode; p?.getAttribute; p = p.parentNode) if (go(p, i - 1)) return true; return false; }; return go(n, parts.length - 1); };
const weight = (s) => (s.match(/\.|\[/g) ?? []).length * 100 + (s.match(/(^|[\s>])[a-z]/gi) ?? []).length;
const INHERIT = new Set(['fill', 'stroke', 'stroke-width', 'color', 'stroke-dasharray']); let sheets = null;
const inline = (n, k) => { const css = n.getAttribute?.('style') ?? ''; const m = new RegExp(`(?:^|;)\\s*${k}\\s*:\\s*([^;]+)`).exec(css); return m?.[1].trim() || n.style?.getPropertyValue?.(k) || null; };
export function paint(n, k) { // the value of a property as the browser would take it: style, then the rules by weight, then the attribute, then the parent
  sheets ??= rulesOf(['theme.css', 'branches.css', 'branch-dial.css', 'branch-detail.css'].map(cssText).join('\n').replace(/:root[^{]*\{[^}]*\}/g, ''));
  for (let q = n; q?.getAttribute; q = INHERIT.has(k) || k.startsWith('--') ? q.parentNode : null) { const mine = inline(q, k); const best = mine ? null : sheets.filter((r) => k in r.set && hits(q, r.sel)).sort((a, b) => weight(a.sel) - weight(b.sel) || a.order - b.order).at(-1); const v = mine ?? best?.set[k] ?? q.getAttribute(k); if (v != null && v !== 'inherit') return v.replace(/var\((--[\w-]+)\)/g, (all, name) => (/^--[kt]$|^--w[01]$/.test(name) ? paint(q, name) ?? all : all)); } return null;
}
const inkOf = (v) => (v == null || v === 'none' || v === 'transparent' ? 0 : /--(g-pg|surface)\b/.test(v) ? -1 : 1); // 0 nothing, -1 the ground of the page, 1 ink
export const colourOf = (n) => { const all = partsOf(n).flatMap((c) => [paint(c, 'fill') ?? '#000', paint(c, 'stroke')]).filter((v) => inkOf(v) === 1); return [...new Set(all.map((v) => /--[\w-]+/.exec(v)?.[0] ?? v))]; };
// What a person sees of a mark when every ink is black: a picture of 41 x 41 with the mark in the same size for all. A sign without a word for it is its outline only.
export function pictureOf(n) {
  const half = halfOf(n) || 1; const N = 41; const out = new Uint8Array(N * N); const near = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2; const t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.hypot(x - a - t * (c - a), y - b - t * (d - b)); };
  const inside = ([x, y], poly) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i]; const [c, d] = poly[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) on = !on; } return on; };
  for (const part of partsOf(n)) { const tag = String(part.tagName).toLowerCase(); if (tag === 'text') { for (let i = 0; i < N * N; i++) { const p = [(i % N / 20 - 1) * 1.1, (Math.floor(i / N) / 20 - 1) * 1.1]; if (Math.abs(p[0]) < 0.12 && Math.abs(p[1]) < 0.4) out[i] = 1; } continue; } const lines = outline(part); const fill = inkOf(paint(part, 'fill') ?? '#000'); const stroke = inkOf(paint(part, 'stroke')); const w = num(paint(part, 'stroke-width') ?? '1') / 2 * scaleAt(part);
    for (let i = 0; i < N * N; i++) { const p = [(i % N / 20 - 1) * half * 1.1, (Math.floor(i / N) / 20 - 1) * half * 1.1]; if (fill && tag !== 'line' && lines.some((l) => l.length > 2 && inside(p, l))) out[i] = fill === 1 ? 1 : 0; if (stroke && lines.some((l) => l.some((a, k) => k && near(p, l[k - 1], a) <= w))) out[i] = stroke === 1 ? 1 : 0; } }
  return out;
}
// The part of the ink that is not the same, 0 to 1. A place counts only when the other picture has nothing like it right beside it: a line that is a little thicker is the same mark.
export const differ = (a, b) => { const N = 41; const alone = (v, i, o) => { const [x, y] = [i % N, Math.floor(i / N)]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [p, q] = [x + dx, y + dy]; if (p >= 0 && q >= 0 && p < N && q < N && o[q * N + p] === v) return false; } return true; }; let n = 0; let any = 0; a.forEach((v, i) => { if (v || b[i]) any++; if (v !== b[i] && alone(v, i, b) && alone(b[i], i, a)) n++; }); return any ? n / any : 0; };

// ---- the whole page on an answer: the rows, the events of a branch and the run route, as the desk gives them ----
export async function pageWith(rows, { doneHours = 48, stored = {}, view: change = null, events = () => ({ events: [] }), run = () => ({ run: null }), wide = null, rects = null } = {}) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document; const tune = (make) => (...a) => { const n = Object.assign(make(...a), { setPointerCapture() {}, releasePointerCapture() {} }); if (rects) { const old = n.getBoundingClientRect; n.getBoundingClientRect = () => rects(n) ?? old?.call(n) ?? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; } return n; }; document.createElement = tune(document.createElement); if (rects) document.createElementNS = tune(document.createElementNS);
  const root = document.createElement('main'); const tab = document.createElement('button'); document.body.append(tab, root); const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], view: 'dial', viewPicked: true, ...stored }) }; const view = viewOf(rows); if (doneHours != null) view.doneHours = doneHours; change?.(view); const calls = []; const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms));
  const timers = []; const win = { setTimeout: (f, ms) => { if (ms >= 5000) { timers.push(f); return {}; } return setTimeout(f, ms); }, clearTimeout: (x) => { if (typeof x !== 'object' || x?.unref) clearTimeout(x); }, addEventListener() {}, removeEventListener() {}, URL, ...(wide == null ? {} : { matchMedia: () => ({ matches: !wide, addEventListener() {} }) }) };
  const g = { document, root, kept, calls, wait, view, now: NOW };
  const api = async (_, path) => { calls.push(path); const url = new URL(path, 'http://desk.test'); const id = url.searchParams.get('id'); if (url.pathname === '/api/branches/events') return structuredClone(events(id)); if (url.pathname === '/api/branches/run') return structuredClone(run(id, url.searchParams.get('key'))); return structuredClone(g.view); };
  const p = mountBranches({ document, root, tab, count: document.createElement('span'), win, watching: () => true, storage: wD({ getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }), openTicket() {}, api, shot: async () => new Response('{}', { status: 404 }) }); await p.show(); await wait();
  const text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); const seen = (n) => { for (let q = n; q && q !== document; q = q.parentNode) if (q.hidden) return false; return true; };
  g.text = text; g.seen = seen; g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k && seen(x)) ?? null; g.press = async (k) => { const b = typeof k === 'string' ? g.key(k) : k; if (!b) throw new Error(`no button ${k}`); await b.click(); await wait(); };
  g.dial = () => root.querySelectorAll('[data-spoke]').map((x) => x.dataset.spoke).sort(); g.lanes = () => root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow).sort(); g.box = () => root.querySelector('.brdial'); g.name = (id) => root.querySelectorAll('[data-row]').find((x) => x.dataset.row === id); g.lane = (id) => root.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === id);
  g.card = () => { const c = root.querySelector('.brcard'); return c && !c.hidden ? c : null; }; g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => seen(x)) ?? null; g.gone = async () => { for (let i = 0; i < 90 && g.panel(); i++) await wait(10); }; g.store = () => JSON.parse(kept['desk-branches']);
  g.tick = async () => { for (const f of timers.splice(0)) f(); await wait(); }; g.until = async (f, ms = 1500) => { for (let t = 0; t < ms; t += 10) { const v = f(); if (v) return v; await wait(10); } return f(); }; return g;
}
// A tree of nodes as text, with the numbers that only count drawings (brb7-3) taken out: two drawings of the same rows read the same; how long a drawing took is left out too.
export const dump = (n) => (n.tagName === '#TEXT' ? JSON.stringify(n.textContent) : `<${n.tagName} ${JSON.stringify([['class', n.getAttribute('class')], ...['id', 'd', 'x', 'y', 'cx', 'cy', 'r', 'href', 'style', 'transform', 'title', 'aria-label', 'aria-description', 'aria-expanded', 'role'].map((k) => [k, n.getAttribute(k)]), ['title', n.title], ['data', { ...n.dataset, drawMs: undefined }], ...['left', 'top', 'width', 'height', 'max-width', 'transform', '--t'].map((k) => [k, n.style.getPropertyValue(k)])].filter(([, v]) => v != null && v !== ''))}>${n.children.length ? [...n.children].map(dump).join('') : n.textContent}</>`).replace(/\b(br[a-z]|by|bl)\d+\b/g, '$1#');
export { H, NOW, STAGES };
