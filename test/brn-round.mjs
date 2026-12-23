// Shared by BRN-T24 and BRN-T25 (T-0208 round 6): made-up branches with real-looking names and trails, the dial drawn from them, and what
// stands where, read from the drawing itself. No test in here.
import { makeDocument } from './fake-dom.mjs';
import * as D from '../public/branch-dial.js';

export const H = 3600_000; export const NOW = 1_900_000_000_000; const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other']; const IDS = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
export const VIEW = { stages: IDS.map((id) => ({ id, label: id })), now: NOW, repos: [] }; const ROLES = ['plan', 'check', 'build', 'test', 'run', 'review', 'final', 'rework'];
const NAMES = ['feature/2026-12-21-t0901-shelf-labels', 'work/t-0902-p7', 'feature/2026-12-20-t0903-a-long-made-up-name-for-a-page-of-shelves', 'fix/2026-12-19-lamp', 'integ/2026-12-22-library', 'live/reading-room', 'feature/t-0904-graph_of_loans_and_returns', 'docs/house-rules', 'work/2026-12-18-t0905-s3-count-of-books-by-week', 'dev-notes'];
// i-th branch: every third one is in development with a long trail, the rest thin.
export function rowOf(i, more = {}) {
  const wide = i % 3 === 0; const done = i % 7 === 5 && !wide; const n = wide ? 6 + (i * 7) % 40 : 0; const sec = (ms) => Math.floor(ms / 1000); const at = (k, of) => sec(NOW - (of - k) * H / 2); const git = [['cut', sec(NOW - 90 * H)]]; // the times of a trail are in seconds
  if (wide) for (let k = 0; k < n; k++) { const kind = ['commit', 'commit', 'push', 'commit', 'pull', 'commit', 'ci', 'commit'][k % 8]; git.push([kind, at(k, n), ...(kind === 'ci' ? [k % 16 === 6 ? 'failure' : 'success'] : [])]); if (k === 3) git.push(['pr', at(k, n) + 1, 300 + i]); } else if (done) git.splice(0, 1, ['pr', sec(NOW - 50 * H), 200 + i], ['ci', sec(NOW - 49 * H), 'success'], ['merge', sec(NOW - 48 * H)]); else git.push(['commit', sec(NOW - 30 * H)]);
  const steps = wide ? Array.from({ length: (i * 5) % 26 }, (_, k, a) => [ROLES[k % 8], at(k, 26), H / 3, 'done', 'opus 5.5']) : []; if (steps.length && i % 2 === 0) steps.at(-1)[3] = 'running'; const state = done ? 'merged' : wide ? ['open', 'red', 'stuck'][i % 9 / 3] : 'quiet'; const base = NAMES[i % NAMES.length];
  return { id: i.toString(16).padStart(16, '0'), branch: i < NAMES.length ? base : `${base}-${i}`, kind: KINDS[i % 6], machines: ['q'], tip: 'a'.repeat(40), tipAt: NOW - H, by: 'Test Person', subject: 's', title: `title ${i}`, ticket: null, features: [], worktree: 'none', pr: null, ahead: n, state, at: state === 'red' ? 'ci' : 'pushed', movedAt: NOW - i * H, repo: `p${i % 3}`, stuck: state === 'stuck' ? { stage: 'pushed', since: 1, word: 'no PR 8 h' } : state === 'red' ? { stage: 'ci', since: 1, word: 'CI red 8 h' } : null,
    shots: i % 6 === 0 ? { need: 2, have: 0, state: 'missing' } : null, ...(done ? { doneAt: NOW - 48 * H, doneIn: 'dev' } : {}), cells: Object.fromEntries(IDS.map((s, k) => [s, { s: state === 'stuck' && s === 'pushed' ? 'pushed' : 'x', word: k <= 2 ? 'done' : 'none', tone: k <= 2 ? 'good' : 'none', at: k <= 2 ? NOW - H : null, note: 'n' }])), trail: { git: git.slice(-60), steps, more: { git: 0, steps: 0 } }, pale: state === 'quiet', ...more };
}
export const crowd = (n) => Array.from({ length: n }, (_, i) => rowOf(i)).sort((a, b) => a.repo.localeCompare(b.repo));
export function drawn(rows, opts = {}) {
  const document = makeDocument(); const repos = [...new Set(rows.map((r) => r.repo))].map((name) => ({ name, hue: Number(name.slice(1)), na: opts.na?.[name] ?? [], read: { base: { ref: opts.na?.[name]?.includes('dev') ? 'gh/main' : 'gh/dev' } }, rows: rows.filter((r) => r.repo === name), done: [] }));
  const box = D.drawDial({ ...VIEW, repos }, rows, { document, width: 1888, height: 960, hue: (x) => Number(x.slice(1)), ...opts }); document.body.append(box); box.document = document; return box;
}
const num = parseFloat; const css = (n, k) => num(n.style.getPropertyValue(k) || (typeof n.style[k] === 'string' ? n.style[k] : ''));
export const edges = (box) => ({ cx: num(box.dataset.cx), cy: num(box.dataset.cy), r: num(box.dataset.r), fs: num(box.dataset.fs), w: css(box, 'width'), h: css(box, 'height') });
// The box of a name: its lines as they are written, the width from the letters (monospace 12 px strong, 11 px pale; the words beside it 12 px).
export function nameBoxes(box) {
  return box.querySelectorAll('[data-row]').map((n) => {
    const left = 'left' in n.dataset; const x = css(n, 'left'); const y = css(n, 'top'); const h = css(n, 'height'); const lines = n.querySelectorAll('.brline'); const wide = (l) => l.querySelectorAll('span').reduce((k, q) => k + q.textContent.length * (q.classList.contains('brpre') ? 6.62 : 7.23), 0); const px = lines.map(wide);
    const rows = (q) => { const out = ['']; const walk = (x) => { if (/^br$/i.test(x.tagName ?? '')) out.push(''); else if (x.children?.length) [...x.children].forEach(walk); else out[out.length - 1] += x.textContent; }; walk(q); return Math.max(...out.map((t) => t.length)); }; // the words beside a name may stand on two lines: the longer one counts
    const more = n.querySelectorAll('.brsay').reduce((k, q) => k + rows(q) * 6.3 + 4, 0) + 18 * n.querySelectorAll('.brcam').length; const all = Number(n.dataset.lines ?? px.length); if (all > px.length) px.push(more); else px[left ? 0 : px.length - 1] += more; const w = Math.max(...px) + 20;
    return { id: n.dataset.row, text: n.querySelector('.brname').textContent, lines: lines.map((l) => l.textContent), all, room: css(n, 'max-width'), x0: left ? x - w : x, x1: left ? x : x + w, y0: y - h / 2, y1: y + h / 2, w, h };
  });
}
const shift = (n) => { let x = 0; let y = 0; let k = 1; for (let q = n; q?.getAttribute; q = q.parentNode) { const t = q.getAttribute('transform') ?? ''; const m = /translate\(\s*(-?[\d.e-]+)[ ,]+(-?[\d.e-]+)/.exec(t); const s = /scale\(\s*([\d.]+)/.exec(t); if (s) { x *= num(s[1]); y *= num(s[1]); k *= num(s[1]); } if (m) { x += num(m[1]); y += num(m[2]); } } return { x, y, k }; };
// How far a path goes from its middle.
const reach = (d, how) => { let x = 0; let y = 0; let far = 0; for (const [, c, rest] of d.matchAll(/([A-Z])([^A-Z]*)/gi)) { const v = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number); const at = (a, b) => { x = a; y = b; far = Math.max(far, how(x, y)); }; if (c === 'H') at(v[0], y); else if (c === 'V') at(x, v[0]); else if (c === 'A') at(v[5], v[6]); else for (let i = 0; i + 1 < v.length; i += 2) at(v[i], v[i + 1]); } return far; };
const size = (n, how = (x, y) => Math.max(Math.abs(x), Math.abs(y))) => Math.max(0, ...n.querySelectorAll('circle').filter((x) => !/pulse|move|halo/.test(x.getAttribute('class') ?? '')).map((x) => num(x.getAttribute('r'))), ...n.querySelectorAll('rect').map((x) => how(num(x.getAttribute('width')) / 2, num(x.getAttribute('height')) / 2)), ...n.querySelectorAll('path').filter((x) => !/sign|line/.test(x.getAttribute('class') ?? '')).map((x) => reach(x.getAttribute('d') ?? '', how)));
// Every point that is drawn: which branch, kind, place in the trail, lane, where, half its width (r) and its farthest corner (tip).
export const pointsOf = (box) => box.querySelectorAll('[data-spoke]').flatMap((s) => s.querySelectorAll('[data-kind]').filter((n) => 'lane' in n.dataset).map((n) => { const p = shift(n); return { n, id: s.dataset.spoke, kind: n.dataset.kind, i: n.dataset.i === undefined ? null : Number(n.dataset.i), lane: n.dataset.lane, x: p.x, y: p.y, r: size(n) * p.k, tip: size(n, Math.hypot) * p.k }; }));
