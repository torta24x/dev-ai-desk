// Shared by BRN-T100 and BRN-T101 (T-0297): made-up rows with an `origin`, and a reader that measures the outer ring of the dial from the drawing alone. No test in here.
// Nothing is read back from public/branch-origin.js: the numbers (RING = outer + 7, lanes, stubs, the three signs) are those of the plan with the corrections of the check (C1 to C5).
// origin of a row, as the server sends it: { branch: string | null, sure: 'exact' | 'guessed' | 'unknown', base: boolean, row: id of the parent's row | null }.
import { readFileSync } from 'node:fs';
import * as D from '../public/branch-dial.js';
import { NOW, SHAPES, crowdOf } from './brn-shapes.mjs';

export const RAD = Math.PI / 180;
export const CSS = () => readFileSync(new URL('../public/branch-dial.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// ---- rows ----
let made = 0;
export const idOf = (i) => (0xa000 + i).toString(16).padStart(16, '0');
// One open branch of a project: a clone of a real shape with an id and a name of its own.
export function branchRow(i, repo = 'library', more = {}) {
  return { ...structuredClone({ ...SHAPES().local, want: null }), id: idOf(i), branch: `feature/2026-12-2${i % 10}-origin-ring-made-up-${i}`, repo, ...more };
}
export const fromBase = (row, sure = 'exact', word = 'dev') => ({ ...row, origin: { branch: word, sure, base: true, row: null } });
export const fromRow = (row, parent, sure = 'exact') => ({ ...row, origin: { branch: parent.branch, sure, base: false, row: parent.id } });
export const fromAway = (row, name = 'work/not-on-the-dial', sure = 'exact') => ({ ...row, origin: { branch: name, sure, base: false, row: null } });
export const unknownOf = (row) => ({ ...row, origin: { branch: null, sure: 'unknown', base: false, row: null } });
export const bare = (rows) => rows.map(({ origin, ...r }) => r); // the answer of an older server: no row has the key
// n rows of one project, every one from the base; `made` keeps ids apart between calls
export const projectOf = (n, repo = 'library', more = {}) => Array.from({ length: n }, () => fromBase(branchRow(++made, repo, more)));
// 60 mixed rows (crowdOf), 20 of them cut from another row of the same project; the rest from the base, some of them guessed. Returns { rows, children }.
export function sixty() {
  const rows = crowdOf(60).map((r) => structuredClone(r)); const by = new Map(); for (const r of rows) by.set(r.repo, [...(by.get(r.repo) ?? []), r]);
  const kids = new Set(); const parentOf = new Map();
  for (const list of by.values()) for (let j = 2; j < list.length && kids.size < 20; j += 2) { const back = 1 + ((j * 7) % Math.min(j, 9)); const p = list[j - back]; if (!parentOf.has(p.id)) { parentOf.set(list[j].id, p); kids.add(list[j].id); } }
  for (const list of [...by.values()].reverse()) for (let j = list.length - 1; j >= 1 && kids.size < 20; j--) { if (!kids.has(list[j].id) && !parentOf.has(list[j].id)) { parentOf.set(list[j].id, list[(j * 3) % j]); kids.add(list[j].id); } }
  const out = rows.map((r, i) => (parentOf.has(r.id) ? fromRow(r, parentOf.get(r.id), i % 5 === 0 ? 'guessed' : 'exact') : r.want?.trunk ? r : fromBase(r, i % 7 === 0 ? 'guessed' : 'exact', r.repo === 'shelf' ? 'main' : 'dev')));
  return { rows: out, children: [...kids] };
}

// ---- the layout the plan works from ----
export const layOf = (rows, opts = {}) => D.dialLayout(rows.map((r) => ({ ...r })), { width: opts.width ?? 1888, height: opts.height ?? 960, now: NOW, by: opts.zoom ? 'kind' : 'repo' });
// RING and the lanes; K = how many lanes there are; quiet = marks only at rest.
export function ringOfLay(lay) {
  const away = lay.nameR - lay.outer, tight = away < 20, K = Math.max(1, Math.min(6, Math.floor((away - 17) / 4) + 1));
  return { away, tight, ring: lay.outer + (tight ? 6 : 7), lane: (k) => lay.outer + (tight ? 11 : 13) + 4 * k, K, quiet: Boolean(lay.small) || (lay.fit != null && lay.fit < 1) || tight };
}

// ---- reading the drawing ----
export const originsOf = (box) => box.querySelector('.brorigins');
export const walk = (node) => [...(node?.children ?? [])].flatMap((c) => [c, ...walk(c)]);
const nums = (s) => (String(s).match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
// d of a path as steps in px (relative commands are made absolute): { c, x, y, r (arc radius), large, sweep }
export function steps(d) {
  const out = []; let x = 0; let y = 0; let sx = 0; let sy = 0;
  for (const [, c, rest] of String(d).matchAll(/([MmLlAaHhVvZz])([^MmLlAaHhVvZz]*)/g)) {
    const v = nums(rest); const rel = c === c.toLowerCase(); const C = c.toUpperCase();
    if (C === 'Z') { x = sx; y = sy; out.push({ c: 'Z' }); continue; }
    if (C === 'A') { for (let i = 0; i + 6 < v.length; i += 7) { x = rel ? x + v[i + 5] : v[i + 5]; y = rel ? y + v[i + 6] : v[i + 6]; out.push({ c: 'A', r: v[i], large: v[i + 3], sweep: v[i + 4], x, y }); } continue; }
    if (C === 'H') { x = rel ? x + v[0] : v[0]; out.push({ c: 'L', x, y }); continue; }
    if (C === 'V') { y = rel ? y + v[0] : v[0]; out.push({ c: 'L', x, y }); continue; }
    for (let i = 0; i + 1 < v.length; i += 2) { x = rel ? x + v[i] : v[i]; y = rel ? y + v[i + 1] : v[i + 1]; if (C === 'M' && i === 0) { sx = x; sy = y; out.push({ c: 'M', x, y }); } else out.push({ c: C === 'M' ? 'L' : C, x, y }); }
  }
  return out;
}
const shiftOf = (n, top) => { let x = 0; let y = 0; for (let q = n; q && q !== top?.parentNode && q.getAttribute; q = q.parentNode) { const m = /translate\(\s*(-?[\d.e-]+)[ ,]+(-?[\d.e-]+)/.exec(q.getAttribute('transform') ?? ''); if (m) { x += Number(m[1]); y += Number(m[2]); } } return [x, y]; };
// Every point a path or a text draws, in canvas px.
export function pointsIn(n, top) {
  const [sx, sy] = shiftOf(n, top); const own = n.tagName.toLowerCase() === 'text' ? [[Number(n.getAttribute('x')), Number(n.getAttribute('y'))]] : steps(n.getAttribute('d') ?? '').filter((s) => s.x != null).map((s) => [s.x, s.y]);
  return own.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => [x + sx, y + sy]);
}
// The middle of the box that a mark fills.
export const centreOf = (n, top) => { const all = [n, ...walk(n)].flatMap((q) => (['path', 'text'].includes(q.tagName.toLowerCase()) ? pointsIn(q, top) : [])); const xs = all.map((p) => p[0]); const ys = all.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
export function geoOf(box) {
  const cx = Number(box.dataset.cx); const cy = Number(box.dataset.cy); const outer = Number(box.dataset.r);
  return { cx, cy, outer, far: ([x, y]) => Math.hypot(x - cx, y - cy), deg: ([x, y]) => (Math.atan2(x - cx, cy - y) / RAD + 360) % 360, at: (deg, r) => [cx + Math.sin(deg * RAD) * r, cy - Math.cos(deg * RAD) * r] };
}
// Marks, arcs, words and ring pieces of the group.
export const marksOf = (box) => walk(originsOf(box)).filter((n) => n.dataset.origin !== undefined && n.dataset.from === undefined);
export const arcsOf = (box) => walk(originsOf(box)).filter((n) => n.dataset.from !== undefined);
export const markOf = (box, id) => marksOf(box).find((n) => n.dataset.origin === id);
export const arcOf = (box, id) => arcsOf(box).find((n) => n.dataset.origin === id);
export const wordsOf = (box) => walk(originsOf(box)).filter((n) => n.tagName.toLowerCase() === 'text' && n.classList.contains('brorgword'));
// Ring pieces: paths of the group that are no mark, no arc and no guide of a word (a guide has an id).
export function ringPieces(box) {
  const g = geoOf(box); return walk(originsOf(box)).filter((n) => n.tagName.toLowerCase() === 'path' && n.dataset.origin === undefined && n.dataset.from === undefined && !n.getAttribute('id')).map((n) => {
    const s = steps(n.getAttribute('d')).filter((q) => q.x != null); const a = g.deg([s[0].x, s[0].y]); const b = g.deg([s.at(-1).x, s.at(-1).y]); return { n, r: g.far([s[0].x, s[0].y]), from: Math.min(a, b), to: Math.max(a, b) };
  });
}
// Is the ring drawn at this angle? insideOf: one answer for each of n samples inside (from, to).
export const ringAt = (box, deg, ring) => ringPieces(box).some((p) => Math.abs(p.r - ring) < 1.5 && deg >= p.from - 0.01 && deg <= p.to + 0.01);
export const insideOf = (box, from, to, ring, n = 12) => Array.from({ length: n }, (_, i) => ringAt(box, from + ((i + 1) / (n + 1)) * (to - from), ring));
// A path as the points it runs over, about one for each degree of a circle about the middle of the dial.
export function trace(box, d) {
  const g = geoOf(box); const s = steps(d).filter((q) => q.x != null); const out = [];
  for (let i = 0; i < s.length; i++) {
    const to = s[i]; if (i === 0) { out.push([to.x, to.y]); continue; } const from = s[i - 1];
    if (to.c === 'A') { const a = g.deg([from.x, from.y]); let b = g.deg([to.x, to.y]); if (to.sweep === 1 && b < a) b += 360; if (to.sweep === 0 && b > a) b -= 360; const r = g.far([from.x, from.y]); const k = Math.max(2, Math.ceil(Math.abs(b - a))); for (let j = 1; j <= k; j++) out.push(g.at((a + ((b - a) * j) / k + 720) % 360, r)); } else for (let j = 1; j <= 8; j++) out.push([from.x + ((to.x - from.x) * j) / 8, from.y + ((to.y - from.y) * j) / 8]);
  }
  return out;
}
// The two ends of an arc: the child end is the one nearer the centre (RING + 2.5), the parent end the other (RING + 4); the lane is the radius of the part between them.
export function armOf(box, n) {
  const g = geoOf(box); const s = steps(n.getAttribute('d')).filter((q) => q.x != null); const a = s[0]; const z = s.at(-1); const ra = g.far([a.x, a.y]); const rz = g.far([z.x, z.y]); const firstIsChild = ra <= rz; const [c, p] = firstIsChild ? [a, z] : [z, a];
  const top = Math.max(ra, rz); const lane = s.find((q) => g.far([q.x, q.y]) > top + 0.5); const arc = s.find((q) => q.c === 'A');
  return { child: g.deg([c.x, c.y]), parent: g.deg([p.x, p.y]), rChild: g.far([c.x, c.y]), rParent: g.far([p.x, p.y]), rLane: lane ? g.far([lane.x, lane.y]) : null, large: arc?.large, sweep: arc?.sweep, firstIsChild };
}
// The count of crossings, worked out here: for every pair of resting arcs e, f with lane(e) > lane(f), the stubs of e whose angle lies inside (f.lo, f.hi).
export function crossingsOf(box) {
  const resting = arcsOf(box).filter((n) => n.dataset.rest !== '0').map((n) => { const a = armOf(box, n); return { lane: Number(n.dataset.lane), ends: [a.child, a.parent], lo: Math.min(a.child, a.parent), hi: Math.max(a.child, a.parent) }; }); let count = 0;
  for (const e of resting) for (const f of resting) if (e.lane > f.lane) for (const t of e.ends) if (t > f.lo && t < f.hi) count++;
  return count;
}

// ---- the look of a mark: its attributes and the css that applies to it ----
// The bodies of the rules whose last compound selector the node matches (classes, tag and data-x="v"; a rule with :not is left out).
export function rulesFor(n, css = CSS()) {
  const out = [];
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const one of sel.split(',')) {
    if (!/brorg|data-sure|data-sign|data-rest/.test(one) || /:not\(/.test(one)) continue; const last = one.trim().split(/[\s>]+/).at(-1);
    const classes = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]); const datas = [...last.matchAll(/\[data-([\w-]+)="([^"]*)"\]/g)].map((m) => [m[1], m[2]]); const tag = /^[a-z]+/i.exec(last)?.[0];
    if (classes.every((c) => n.classList.contains(c)) && datas.every(([k, v]) => n.dataset[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] === v) && (!tag || n.tagName.toLowerCase() === tag.toLowerCase())) out.push(body.trim());
  }
  return out;
}
export const lookOf = (n, css = CSS()) => [n.getAttribute('class'), n.getAttribute('fill'), n.getAttribute('stroke'), n.getAttribute('stroke-width'), n.getAttribute('style'), n.getAttribute('stroke-dasharray'), ...rulesFor(n, css)].join('|');
export function dashOf(n, css = CSS()) {
  const text = [n.getAttribute('stroke-dasharray') ? `stroke-dasharray:${n.getAttribute('stroke-dasharray')}` : '', n.getAttribute('style') ?? '', ...rulesFor(n, css)].join(';');
  return /stroke-dasharray:\s*([^;]+)/.exec(text)?.[1].trim() ?? '';
}
export { NOW };
