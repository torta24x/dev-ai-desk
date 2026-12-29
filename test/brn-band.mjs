// Shared by BRN-T104 to BRN-T107 (T-0392, D16): made-up rows and answers, and readers that measure the new repo names and the source band from the drawing alone. No test in here.
// Nothing is read back from the builder's code: names of classes and data keys are those of the plan (dial-plan-r1.md) with the rulings of the check (dial-check-r1.md, C1 to C17).
// Owner words (2026-12-29, verbatim): "it is very essential in the branches section to one highlight the name of the repo, even if it is a small space. So I think in current space AC ERP is not visible. Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring."
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import * as D from '../public/branch-dial.js';
import { NOW, SHAPES, viewOf } from './brn-shapes.mjs';
import { branchRow, fromBase, fromRow, geoOf, originsOf, projectOf, RAD, steps, unknownOf, walk, CSS } from './brn-origin.mjs';

export { NOW, RAD, CSS, walk, steps, geoOf, originsOf, branchRow, fromBase, fromRow, projectOf, unknownOf };
export const HUE = { library: 0, shelf: 1, lamp: 2, plain: 3, atlas: 4, 'tide-log': 5, 'career-ops-shelf': 6, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`repo-${i}`, i % 8])) };
export const hueOf = (n) => HUE[n] ?? 0;
export const near = (a, b, by, what) => { if (!(Math.abs(a - b) <= by)) throw new Error(`${what}: ${Number(a).toFixed(2)}, wanted ${Number(b).toFixed(2)} (+-${by})`); };

// ---- rows ----
let k = 0;
// A made-up open branch of a repo in a category (kind); `age` orders them newest first inside a part.
export const rowOf = (repo, kind = 'feature', more = {}) => { k++; return { ...branchRow(7000 + k, repo, { kind, movedAt: NOW - k * 3_600_000, ...more }), id: (0xb000 + k).toString(16).padStart(16, '0') }; };
export const withOrigin = (row, origin) => ({ ...row, origin });
export const base = (row, word = 'dev', sure = 'exact') => ({ ...row, origin: { branch: word, sure, base: true, row: null } });
export const kid = (row, parent, sure = 'exact') => ({ ...row, origin: { branch: parent.branch, sure, base: false, row: parent.id } });
export const far = (row, name, sure = 'exact') => ({ ...row, origin: { branch: name, sure, base: false, row: null } });
export const trunkOf = (repo, name = 'dev') => { k++; return { ...structuredClone(SHAPES().trunk), id: (0xb000 + k).toString(16).padStart(16, '0'), branch: name, repo, movedAt: NOW - 900 * 3_600_000 }; };
export const quietOf = (repo, kind = 'feature') => ({ ...rowOf(repo, kind), state: 'quiet', pale: true });

// The 8 segments of the plan, in this order of one repo: F, dev?, F, W, F, dev, J, F, with the three made-up parents of one shape (harbour-...).
export const PARENT = { F: 'feature/2026-12-20-harbour-round-2-fixes-unique-codes', W: 'work/harbour-round-2-purchase', J: 'feature/2026-12-21-harbour-junior-user-issue' };
export function harbour(repo = 'library') {
  const mk = () => rowOf(repo); const seq = [['F', 'exact'], ['dev', 'guessed'], ['F', 'exact'], ['W', 'exact'], ['F', 'exact'], ['dev', 'exact'], ['J', 'exact'], ['F', 'exact']];
  const rows = seq.map(([s, sure]) => (s === 'dev' ? base(mk(), 'dev', sure) : far(mk(), PARENT[s], sure)));
  return rows;
}
// The answer of the plan's section 9: library 12 rows, shelf 1 from main, atlas 7 from main and its trunk.
export function answer() {
  const library = [...harbour('library'), ...Array.from({ length: 4 }, () => base(rowOf('library', 'fix')))]; const shelf = [base(rowOf('shelf'), 'main')];
  const atlas = [...Array.from({ length: 6 }, () => base(rowOf('atlas'), 'main')), trunkOf('atlas', 'main')];
  return [...library, ...shelf, ...atlas];
}

// ---- layout and drawing ----
export const layOf = (rows, o = {}) => D.dialLayout(rows.map((r) => ({ ...r })), { width: o.width ?? 1888, height: o.height ?? 960, now: NOW, by: o.zoom ? 'kind' : 'repo', ...(o.zoom ? { zoom: o.zoom } : {}) });
export async function dial(rows, o = {}) {
  const document = makeDocument(); const box = D.drawDial(viewOf(rows), rows, { document, width: o.width ?? 1888, height: o.height ?? 960, hue: hueOf, ...o }); document.body.append(box); box.document = document; return box;
}
// The page with a view that the test can change: hide() then show() reads it again.
export async function pageLive(rows) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document; const make = document.createElement; document.createElement = (t) => Object.assign(make(t), { setPointerCapture() {}, releasePointerCapture() {} });
  const root = document.createElement('main'); const tab = document.createElement('button'); document.body.append(tab, root); const kept = {}; let view = viewOf(rows);
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener() {}, removeEventListener() {} }; const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
  const p = mountBranches({ document, root, tab, count: document.createElement('span'), win, watching: () => true, storage: { getItem: (q) => kept[q] ?? null, setItem: (q, v) => { kept[q] = v; } }, openTicket() {}, api: async () => structuredClone(view), shot: async () => new Response('{}', { status: 404 }) });
  await p.show(); await wait();
  return { document, root, wait, set: async (next) => { view = viewOf(next); p.hide(); await p.show(); await wait(); } };
}

// ---- reading the drawing ----
const num = (s) => Number(s);
const degOf = (g, [x, y]) => g.deg([x, y]);
const edge = (box, d) => { const g = geoOf(box); const s = steps(d).filter((q) => q.x != null); const degs = s.map((q) => degOf(g, [q.x, q.y])); const rs = s.map((q) => g.far([q.x, q.y])); return { from: Math.min(...degs), to: Math.max(...degs), inner: Math.min(...rs), outer: Math.max(...rs), s, first: s[0], last: s.at(-1), arc: s.find((q) => q.c === 'A') }; };
export const groupOf = (box) => originsOf(box);
export const hitsOf = (box) => box.querySelector('.brorghits');
// The segments of the band: where they stand in degrees and px, and what they say.
export function segsOf(box) {
  const g = groupOf(box); if (!g) return []; const geo = geoOf(box);
  return walk(g).filter((n) => n.tagName.toLowerCase() === 'path' && n.classList.contains('brorgseg')).map((n) => {
    const e = edge(box, n.getAttribute('d')); const mid = (e.inner + e.outer) / 2; return { n, src: n.dataset.src, sure: n.dataset.sure, name: n.dataset.name, label: n.dataset.label, sector: n.dataset.sector, from: e.from, to: e.to, inner: e.inner, outer: e.outer, width: e.outer - e.inner, len: ((e.to - e.from) * RAD) * mid, geo, style: n.getAttribute('style') ?? '' };
  }).sort((a, b) => a.from - b.from);
}
// The words along the band: text of the group with a textPath on a guide path; its centre angle and its length in px from its letters.
export function bandWords(box, char = 6.9) {
  const g = groupOf(box); if (!g) return []; const geo = geoOf(box); const guides = new Map(walk(g).filter((n) => n.tagName.toLowerCase() === 'path' && n.getAttribute('id')).map((n) => [n.getAttribute('id'), n]));
  return walk(g).filter((n) => n.tagName.toLowerCase() === 'text' && n.classList.contains('brorgword')).map((t) => {
    const tp = walk(t).find((q) => q.tagName.toLowerCase() === 'textpath'); const guide = tp && guides.get((tp.getAttribute('href') ?? '').replace(/^#/, '')); const text = t.textContent; const e = guide ? edge(box, guide.getAttribute('d')) : null;
    const r = e ? (e.inner + e.outer) / 2 : geo.outer + 10; const mid = e ? (e.from + e.to) / 2 : null; const px = text.length * char;
    return { n: t, text, guide, mid, r, px, lo: mid - (px / 2 / r) / RAD, hi: mid + (px / 2 / r) / RAD, up: e?.arc ? e.arc.sweep === 1 : null, fs: t.getAttribute('font-size'), geo };
  });
}
// What the oracle says each row's source is, and the segments the rows must make (the plan's 3.2): same sector, same source, same `sure`; a trunk row ends a run.
export function sourceOf(row) {
  const o = row.origin; if (!o || o.sure === 'unknown' || o.branch == null || o.branch === row.branch) return { src: 'none', name: null, sure: 'unknown' };
  return { src: o.base ? (/^(main|master)$/.test(o.branch) ? 'main' : 'dev') : 'branch', name: o.branch, sure: o.sure };
}
export function expectSegs(lay, rows) {
  const by = new Map(rows.map((r) => [r.id, r])); const out = []; let cur = null;
  for (const s of lay.spokes) {
    const r = by.get(s.id); if (!r || s.m?.trunk) { cur = null; continue; } const q = sourceOf(r); const key = [s.sector, q.src, q.name, q.sure === 'guessed' ? 'g' : q.sure === 'unknown' ? 'u' : 'e'].join('|');
    if (cur && cur.key === key) { cur.to = s.to; cur.ids.push(s.id); } else { cur = { key, ...q, sector: s.sector, from: s.from, to: s.to, ids: [s.id] }; out.push(cur); }
  }
  return out;
}
// The names of the repos on their bands: the angle of the middle (the middle of the guide path), the length from the letters, the category part it stands in, and the way the text runs.
export function repoNames(box, char = 7.8) {
  const geo = geoOf(box); const out = [];
  for (const band of box.querySelectorAll('.brband')) {
    const guides = new Map(walk(band).filter((n) => n.tagName.toLowerCase() === 'path' && n.getAttribute('id')).map((n) => [n.getAttribute('id'), n]));
    const parts = band.querySelectorAll('.brpart').map((p) => { const rim = p.querySelector('.brrim'); const e = edge(box, rim.getAttribute('d')); return { kind: p.dataset.part, from: e.from, to: e.to, r: (e.inner + e.outer) / 2 }; });
    for (const t of band.querySelectorAll('.brbandname')) {
      const tp = walk(t).find((q) => q.tagName.toLowerCase() === 'textpath'); const guide = guides.get((tp?.getAttribute('href') ?? '').replace(/^#/, '')); if (!guide) continue; const e = edge(box, guide.getAttribute('d')); const mid = (e.from + e.to) / 2; const r = parts[0]?.r ?? (e.inner + e.outer) / 2;
      const px = t.textContent.length * char; const half = (px / 2 / r) / RAD; const inPart = parts.find((p) => mid >= p.from - 1e-6 && mid <= p.to + 1e-6);
      out.push({ n: t, text: t.textContent, sector: band.dataset.sector, band, mid, px, half, part: inPart, r, runsUp: e.arc ? e.arc.sweep === 1 : null, tilt: Math.abs(((mid + 90) % 180) - 90), guide: e });
    }
  }
  return out;
}
export const chipsOf = (box) => box.querySelectorAll('.brrepochip');
export const tilt = (a) => Math.abs((((a % 360) + 360) % 360 + 90) % 180 - 90);

// ---- colour: oklch tokens of the css, three themes (the plan's section 4) ----
export const PAGE = { night: '#101418', day: '#fbfcfd', warm: '#f7f1e6' };
export const INK = { night: '#eceef2', day: '#1a2330', warm: '#2b2418' }; // --text of theme.css
export const THEME = {
  night: { good: '#34c072', warn: '#f0a72e', critical: '#ff6b5e', brand: '#4d9dff', muted: '#a3abb6', strong: '#6b7480' },
  day: { good: '#00713a', warn: '#8f5200', critical: '#c02a2a', brand: '#0969dd', muted: '#586270', strong: '#7a7f87' },
  warm: { good: '#0b6b38', warn: '#8a4e00', critical: '#b02020', brand: '#0b5cc7', muted: '#5e5444', strong: '#7d7466' },
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const toLab = ([r, g, b]) => { const [R, G, B] = [r, g, b].map(lin); const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B); const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B); const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const oklchRgb = (L, C, H) => { const a = C * Math.cos(H * RAD); const b = C * Math.sin(H * RAD); const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3; const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3; const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; const lr = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]; return lr.map((v) => { const c = Math.min(1, Math.max(0, v)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; }); };
export const rgbOf = (v, theme) => { // a colour word: #hex, oklch(L C H), or var(--text) of the theme
  v = v.trim(); if (v[0] === '#') return hex(v); const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(v); if (m) return oklchRgb(Number(m[1]), Number(m[2]), Number(m[3])); if (v === 'var(--text)') return hex(INK[theme]); throw new Error(`not a colour: ${v}`);
};
// The two halves of light-dark(a,b), cut at the top-level comma.
export function sides(v) { const m = /^light-dark\((.*)\)$/s.exec(v.trim()); if (!m) return [v.trim(), v.trim()]; let d = 0; for (let i = 0; i < m[1].length; i++) { const c = m[1][i]; if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && d === 0) return [m[1].slice(0, i).trim(), m[1].slice(i + 1).trim()]; } throw new Error(`light-dark: ${v}`); }
// Every custom property of one prefix declared in the css, by theme.
export function tokens(prefix, css = CSS()) {
  const out = {}; for (const [, name, val] of css.matchAll(new RegExp(`(--${prefix}[\\w-]*)\\s*:\\s*([^;}]+)[;}]`, 'g'))) { const [day, night] = sides(val); out[name] = { day, warm: day, night, raw: val.trim() }; } return out;
}
export const colourOf = (tok, theme) => rgbOf(tok[theme], theme);
export const lum = (rgb) => { const [r, g, b] = rgb.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const lab = (rgb) => toLab(rgb);
export const dist = (a, b) => { const x = toLab(a); const y = toLab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
export const pageRgb = (theme) => hex(PAGE[theme]);
export const themeRgb = (theme, key) => hex(THEME[theme][key]);
