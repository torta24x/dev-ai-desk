// Delta 2026-12-23 (T-0223): the hub is the base of every project; a complete branch has a green check on each ring, one that waits for the deploy ends at Merged.
// Delta 2026-12-22 (T-0208 round 9): the dial of the Branches page. The base is the hub; each branch forks off its base and runs outward through five
// milestones, the same five rings for all: Build, Pull request, CI tests, Merged, In use (numbered from the middle). The distance is the progress and the rim is done: solid up to where the
// branch is, dashed after it, its wedge filled in the colour of its category up to the same place. Where a branch is, is said by branch-progress.js alone.
// Its whole name stands level beside the circle. Sectors are the projects in category parts, or the categories of one project.
// Owner 12-22: "it just is not comprehensible in terms of where we are for that particular branch"; "brnach name need full , with git graph style also".
// Drawing only: branches.js keeps the choices and listens for clicks, hover and keys; branch-zoom.js zooms. Text goes in with textContent.

import { drawPoint, EVENT_KINDS, STEP_ROLES } from './branch-graph.js';
import { clubbed, isComplete, markerOf, milestonesOf, missedOf, sentenceOf, shortOf, STEPS } from './branch-progress.js';

const SVG = 'http://www.w3.org/2000/svg';
export const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
export const KIND_WORDS = Object.freeze({ feature: 'Feature', fix: 'Bug fix', ci: 'CI or tests', docs: 'Docs or prune', design: 'Design or UI', other: 'Other' });
export const KIND_SHORT = Object.freeze({ feature: 'Feature', fix: 'Fix', ci: 'CI', docs: 'Docs', design: 'Design', other: 'Other' });
const HUES = 8; const RAD = Math.PI / 180;
const FROM = 8; const TO = 352; const GAP = 4; const PART = 1; // degrees from 12 o'clock; between two projects; between two categories of one project
const HUB = 60; const INNER = 84; const LEAST = 240; const FOOT = 50; const SHORT = 600; const ROOMY = 1200; // px: main; where the wedges begin (dev, where there is one); the end of the lines, at least, and the part of it that is left between two windows, where the zoom buttons take the foot
const RINGS = [['build', 0.45], ['pr', 0.57], ['ci', 0.72], ['merged', 0.86], ['live', 1]]; // how far out each milestone stands
export const ringOf = (id, R) => Math.round(INNER + (R - INNER) * RINGS.find(([k]) => k === id)[1]);
const BAND = 13; const OUT = 22; // px outside the lines: the middle of the coloured band, its outer edge
const ROW = 18; const LINE = 12; const FS = 11; const EDGE = 4; // px: a name of one line, each line more, its smallest font (data-fs), the free edge of the canvas
const PALE = 6.7; const CHAR = 7.3; const WORD = 6.5; const MARK = 21; const CAM = 18; const RINGCHAR = 6.1; // px per character of the pale part, the strong part, the alarm word; the category mark with the padding; the camera sign; a character of a ring name
const CLEAR = 16; const HERE = 7; const DOT = 3; const AHEAD = 1.5; const MOST = 5; const LANES = 31; // px: a word of a category keeps so far from a point, along the line; then, half: where the branch is, a point, a milestone ahead; so many points in Build; the wedge that has room for two lanes
const REACH = { commit: 4.2, cut: 5, next: 4.5 }; // half of these marks in the box of 7 that branch-graph.js draws in: with it a point is as large as said here
const reachOf = (kind) => (Object.hasOwn(REACH, kind) ? REACH[kind] : Object.hasOwn(EVENT_KINDS, kind) || Object.hasOwn(STEP_ROLES, kind) || ['ci', 'group', 'step'].includes(kind) ? 6.8 : REACH.commit);

export const mergeStage = (row) => (row.state !== 'merged' ? null : row.doneIn ?? ['dev', 'main'].find((id) => row.cells?.[id]?.s === 'merged') ?? null);
export const kindOf = (row) => (KINDS.includes(row.kind) ? row.kind : 'other');
// The word of a category that has room in px along an arc: the whole one, the short one, or none.
const wordPx = (text) => text.length * RINGCHAR; export const partWord = (kind, px) => [KIND_WORDS[kind], KIND_SHORT[kind]].find((t) => px >= Math.round(wordPx(t) + 12)) ?? '';
// In development: neither merged nor closed nor quiet. Only these have a wide band.
export const inWork = (row) => ['open', 'red', 'stuck'].includes(row.state) && row.doneAt == null && !row.pale;
// Beside a name: the short state of its sentence, as branch-progress.js says it; in the colour of an alarm when a person must do something.
const saysOf = (row, now) => { const { text, tone, group } = shortOf(row, now); return [{ text, tone: group === 'action' ? null : group === 'finished' && tone === 'good' ? 'done' : 'stage', bad: tone === 'bad' }]; };
// When a completed branch was merged, in the desk's own time; the year only when it is another one.
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
export const doneWords = (row, now = Date.now()) => { if (row.doneAt == null) return ''; const d = new Date(row.doneAt); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`; return `merged ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const doneInto = (row, now) => [doneWords(row, now), row.doneAt != null && row.doneIn && `into ${row.doneIn}`].filter(Boolean).join(' ');
export const lastAt = (row) => row.completeAt ?? row.doneAt ?? row.movedAt ?? 0; // what "newest first" goes by
// The type and the date in front of a name are the pale part, the rest is strong.
const nameParts = (name) => { const [, pale = '', rest] = /^((?:[\w.-]+\/)?(?:\d{4}-\d{2}-\d{2}-)?)(.*)$/s.exec(name) ?? []; return rest ? [pale, rest] : ['', name]; };
// What is said about the screenshots of a branch; nothing when they were not counted.
// Delta 2026-12-24 (T-0236): a branch with no screen change owes a flowchart and a result picture, and the gap is named. An older server sends no `want`: then the count is said.
const LACKS = { flowchart: 'the flowchart', result: 'the result picture' };
const lackWords = ({ want, lack }) => (want === 'logic' ? Object.keys(LACKS).filter((k) => lack?.includes(k)).map((k) => LACKS[k]).join(' and ') : '');
export const shotWords = (shots) => ({ missing: () => `Screenshots missing: ${lackWords(shots) || `${shots.have} of ${shots.need}`}`, ok: () => (shots.want === 'logic' ? 'Flowchart and result picture saved' : `Screenshots ${shots.have}, ${shots.need} needed`), none_needed: () => 'None needed' }[shots?.state]?.() ?? '');
const lacksShots = (row) => row.shots?.state === 'missing' && mergeStage(row) == null;


// One small mark per category, so the tint is not the only sign: plus, cross, chevrons, lines, wave, dot.
const KIND_MARK = { feature: 'M5 1.5v7M1.5 5h7', fix: 'M2 2l6 6M8 2l-6 6', ci: 'M1.5 2l3 3-3 3M5.5 2l3 3-3 3', docs: 'M1 1.3h8M1 5h8M1 8.7h5', design: 'M1 6.5q2-5 4-1.5t4-1.5', other: 'M5 5h.01' };
export function kindMark(document, kind, colour) {
  const g = document.createElementNS(SVG, 'svg'); g.setAttribute('class', 'brkindmark'); g.setAttribute('viewBox', '0 0 10 10'); g.setAttribute('aria-hidden', 'true'); g.setAttribute('style', `--t:var(${colour})`); g.dataset.kind = kind;
  for (const edge of kind === 'docs' ? [true, false] : [false]) { const p = document.createElementNS(SVG, 'path'); if (edge) p.setAttribute('class', 'brkindedge'); p.setAttribute('d', KIND_MARK[kind]); g.append(p); } return g;
}

// The css variables of branch-dial.css: the colour of a project, by its place in the config, and of a category.
export const tint = (hue) => `--bh${Number.isInteger(hue) && hue >= 0 ? hue % HUES : 0}`;
export const catColour = (kind) => `--bc-${KINDS.includes(kind) ? kind : 'other'}`;

// ---- names ----
// A strong part in n lines, broken after "/", "-" or "_" so that the longest line is as short as it can be. A word that is longer than any screen is cut in pieces.
const WORDS = /(?:\d{4}-\d{2}-\d{2}|[^/_-]*)[/_-]+|\d{4}-\d{2}-\d{2}$|[^/_-]+$/g; // a date is one word
function wrap(text, n) {
  if (n <= 1) return [text]; const words = (text.match(WORDS) ?? [text]).flatMap((w) => w.match(/.{1,60}/gs) ?? ['']); let best = null;
  for (let most = Math.max(Math.ceil(text.length / n), ...words.map((w) => w.length)); !best; most++) { const out = ['']; for (const w of words) if (out.at(-1).length + w.length <= most || !out.at(-1)) out[out.length - 1] += w; else out.push(w); if (out.length <= n) best = out; }
  return best;
}
// A whole name in n lines where every "/", "-" and "_" may end a line, also in the pale part.
function wrapAll(pale, strong, n, px = PALE) {
  const words = [...(pale.match(WORDS) ?? []).map((t) => [t, '', t.length * px]), ...wrap(strong, 99).flatMap((t) => t).map((t) => ['', t, t.length * CHAR])]; if (words.length < n) return null; let best = null;
  const total = words.reduce((k, w) => k + w[2], 0); for (let most = Math.max(total / n, ...words.map((w) => w[2])); !best; most += 3) { const out = []; let px = Infinity; for (const [a, b, w] of words) { if (px + w > most + 0.01) { out.push(['', '']); px = 0; } out.at(-1)[0] += a; out.at(-1)[1] += b; px += w; } if (out.length <= n) best = out; }
  return best;
}
// The ways to write one name, from one line to three (more only for a very long one), each narrower than the one before: { w, h, lines: [[pale, strong], ...], own }.
// extra: px of the camera, the alarm word or the date. It stands beside the line next to it (the last on the right half, the first on the left), or on a line of its own, which may be a fourth;
// own 2: on two, broken before its time.
const halves = (says) => (says.length > 1 ? says.map((q) => q.text) : /^(.+ )(\d+ \S+)$/.exec(says[0]?.text ?? '')?.slice(1) ?? null); // "CI tests cancelled 12 h" = "CI tests cancelled " and "12 h"
function waysOf(branch, cam, says, side, { short = false, pale: thin = PALE } = {}) {
  const px = (text) => (text ? text.length * WORD + 6 : 0); const extra = cam + says.reduce((k, q) => k + px(q.text), 0); const two = halves(says); const apart = two ? Math.max(cam + px(two[0]), px(two[1])) : 0;
  const parts = nameParts(branch); const strong = parts[1]; const pale = short ? '' : parts[0]; const most = strong.length > 66 ? Math.ceil(strong.length / 30) + 1 : 3; const out = [];
  const add = (lines, own) => { const wide = lines.map(([a, b]) => a.length * thin + b.length * CHAR); const at = side > 0 ? wide.length - 1 : 0; if (!own) wide[at] += extra; const n = lines.length + own; if (lines.length <= most) out.push({ n, w: Math.ceil(Math.max(...wide, own === 2 ? apart : own ? extra : 0) + MARK), h: ROW + (n - 1) * LINE, lines, own }); };
  for (const own of two ? [0, 1, 2] : extra ? [0, 1] : [0]) { add([[pale, strong]], own); for (let k = 1; k <= most; k++) { const rest = wrap(strong, k).map((t) => ['', t]); if (pale) add([[pale, ''], ...rest], own); else if (k > 1) add(rest, own); } for (const k of [2, 3]) { const lines = wrapAll(pale, strong, k, thin); if (lines) add(lines, own); } }
  return out.sort((a, b) => a.n - b.n || a.w - b.w).filter((x, i, all) => all.slice(0, i).every((y) => x.w < y.w));
}
// The names of one half, top to bottom: each as near as it can to the height it wants, none over another, none further than `most` from the middle (`foot`: below it).
function spread(wanted, high, most, foot = most) {
  const off = [0]; for (let i = 1; i < high.length; i++) off.push(off[i - 1] + (high[i - 1] + high[i]) / 2); const runs = []; // names that stand close together move as one, to the middle of what they want
  wanted.forEach((y, i) => { let run = { sum: y - off[i], n: 1 }; while (runs.length && runs.at(-1).sum / runs.at(-1).n > run.sum / run.n) { const b = runs.pop(); run = { sum: b.sum + run.sum, n: b.n + run.n }; } runs.push(run); });
  const low = -most; const top = foot - (off.at(-1) ?? 0); return runs.flatMap((b) => Array(b.n).fill(Math.max(low, Math.min(top, b.sum / b.n)))).map((y, i) => y + off[i]);
}

// ---- points ----
// The points of Build in one lane or two, the oldest first: when they are more than there is room for, the longer list folds its two oldest into one.
const both = (a, b) => ({ ...b, n: a.n + b.n, items: [...a.items, ...b.items], fold: (a.fold ?? 1) + (b.fold ?? 1) });
function fewer(lists, most) {
  const own = lists.map((l) => [...l]); while (own.reduce((n, l) => n + l.length, 0) > most) { const l = own.reduce((a, b) => (b.length > a.length ? b : a)); if (l.length < 2) break; l.splice(0, 2, both(l[0], l[1])); }
  return own;
}
const hasDev = (row) => !row.noDev && Boolean(row.cells?.dev) && row.cells.dev.tone !== 'na';

// Where everything stands, in px from the top left of a canvas that is at least opts.width by opts.height, main in its middle.
// rows: in page order, each with its project in `repo`. opts.by 'kind' makes the sectors the categories.
// A spoke's name: x (where it starts on the right half, side 1, and ends on the left half, side -1), y (its middle), width, room, height, lines;
// `line`: the two points of the line that joins branch and name; `points`: its events; `paths`: its lines. The circle takes the free space,
// gives way to the names down to LEAST, and then the canvas grows.
export function dialLayout(rows, opts = {}) {
  const w0 = Math.floor((opts.width ?? 960) / 2); const h0 = Math.floor((opts.height ?? 960) / 2); const byKind = opts.by === 'kind'; const short = (opts.width ?? 960) < SHORT; // short: only the strong part of a name
   const kindsIn = (list) => KINDS.filter((k) => list.some((r) => kindOf(r) === k)); const newest = (a, b) => lastAt(b) - lastAt(a);
  const groups = (byKind ? kindsIn(rows) : [...new Set(rows.map((r) => r.repo))]).map((key) => { const own = rows.filter((r) => (byKind ? kindOf(r) : r.repo) === key); return { key, count: own.length, parts: kindsIn(own).map((kind) => ({ kind, rows: own.filter((r) => kindOf(r) === kind).sort(newest) })) }; });
  const cuts = groups.reduce((n, g) => n + g.parts.length - 1, 0); const free = TO - FROM - GAP * Math.max(0, groups.length - 1) - PART * cuts; const info = new Map(rows.map((r) => {
    const m = milestonesOf(r, opts.now); const c = clubbed(r); const wide = inWork(r); const says = saysOf(r, opts.now); const cam = lacksShots(r) ? CAM : 0;
    return [r.id, { m, c, mk: markerOf(r, opts.now), wide, says, share: !wide ? 1 : (c.build?.git?.length ?? 0) + (c.build?.work?.length ?? 0) > MOST ? 3 : 2, cam }];
  }));

  // The branches round the circle: one in development takes 2 or 3 times the angle of a thin one.
  const ring = (() => {
    const share = (r) => info.get(r.id).share; const step = free / Math.max(1, rows.reduce((n, r) => n + share(r), 0)); const spokes = []; const sectors = []; let a = FROM;
    for (const { key, count, parts } of groups) {
      const sector = { key, from: a, to: a, count, dev: groups.length > 0 && rows.some((r) => (byKind ? kindOf(r) : r.repo) === key && hasDev(r)), parts: [] };
      parts.forEach((part, i) => {
        if (i) a += PART; const from = a;
        for (const r of part.rows) { const span = share(r) * step; const angle = a + span / 2; const side = angle > 180 ? -1 : 1; const x = info.get(r.id); spokes.push({ id: r.id, repo: r.repo, kind: part.kind, sector: key, angle, from: a, to: a + span, side, wide: x.wide, says: x.says, m: x.m, c: x.c, mk: x.mk, dev: hasDev(r), ways: waysOf(r.branch, x.cam, x.says, side, { short }), small: waysOf(r.branch, x.cam, x.says, side, { short, pale: CHAR }), row: r }); a += span; }
        sector.parts.push({ kind: part.kind, from, to: a, count: part.rows.length });
      });
      sector.to = a; sectors.push(sector); a += GAP;
    }
    return { step, spokes, sectors, halves: [spokes.filter((s) => s.side > 0), spokes.filter((s) => s.side < 0).reverse()]};
  })();
  // Two branches beside each other stay two at every ring.
  const holds = (R) => ring.step * RAD * (R - 45) >= 2 * DOT + 0.6;
  // The names for a circle whose band ends at `outer`, on a circle `away` further out, in half a canvas of w: heights in the order of the branches, then x from
  // the circle at that height, but never nearer the middle than the end of the branch: its line would run through the name. A name that finds no room there
  // takes one more line, and all stand anew. null: no room, or a joining line would run into the band.
  // k: the scale of a drawing that must fit; then the names may also stand above and below the circle, over the whole height; each then stands so far out that its line keeps clear of the band.
  const names = (outer, away, w, h, k = 0) => {
    const far = outer + away; const tall = k > 0; const foot = FOOT / (k || 1); const form = k && k < 1 ? 'small' : 'ways'; const out = [];
    for (const half of ring.halves) {
      const way = half.map(() => 0); let places = null;
      for (let again = true; again;) {
        again = false; const high = half.map((s, i) => s[form][way[i]].h); const sum = high.reduce((a, b) => a + b, 0); if (sum > (tall ? 2 * h - 4 - foot : 1.96 * far)) return null;
        const ys = spread(half.map((s) => -far * Math.cos(s.angle * RAD)), high, ...(tall ? [h - 4 - (high[0] ?? 0) / 2, h - foot - (high.at(-1) ?? 0) / 2] : [far - ROW / 2 * Math.min(1, sum / (1.96 * far))])); places = half.map((s, i) => ({ s, y: ys[i], way: s[form][way[i]], x: Math.max(Math.sqrt(Math.max(0, far * far - Math.max(0, Math.abs(ys[i]) - high[i] / 2) ** 2)), outer * Math.abs(Math.sin(s.angle * RAD)), tall ? (outer + 1 + Math.cos(s.angle * RAD) * ys[i]) / Math.abs(Math.sin(s.angle * RAD)) : 0) }));
        for (const [i, p] of places.entries()) if (p.x + p.way.w > w - EDGE) { if (way[i] + 1 >= half[i][form].length) return null; way[i]++; again = true; }
      }
      out.push(...places);
    }
    return out.every(({ s, x, y, way }) => Math.abs(y) + way.h / 2 + 1 <= h && Math.sin(s.angle * RAD) * s.side * x - Math.cos(s.angle * RAD) * y >= outer - 0.05) ? out : null;
  };
  const aways = (o) => [0.06, 0.1, 0.15, 0.2].map((f) => Math.max(26, f * o)).filter((v, i, all) => all.indexOf(v) === i); const near = (o) => [16, ...aways(o)]; // near: in a space too small, the names stand closer
  // The largest circle on the screen. A canvas a little larger than the space (names of 11 px read as 10) is taken when the circle gains by it.
  const largest = (w, h, from = aways) => { for (let o = h - 34; o >= least; o -= 2) for (const g of from(o)) { const places = names(o, g, w, h); if (places && holds(o - OUT)) return { outer: o, away: g, places, w, h }; } return null; };
  const least = LEAST + OUT; let got = largest(w0, h0); for (const f of [1, 1.045, 1.09]) { const more = !got || got.outer < h0 - 60 ? largest(Math.floor(w0 * f), Math.max(h0, Math.floor(h0 * f)), near) : null; if (more && (!got || more.outer / f > got.outer * w0 / got.w * 1.02)) got = more; }
  // No circle fits beside the windows that are open: the names stand on the whole height, on more lines where they must, and the circle goes down to 0.75 of
  // its least size; then the whole drawing gets smaller, down to 0.75, where 12 px (branch-dial.css, data-small) still read as 9.
  // In a wide area with so many branches that their points would get too small for the eye, it grows instead.
  const roomy = 2 * w0 >= ROOMY; const seen = (R) => !roomy || ring.step * RAD * (INNER + 14 + ringOf('build', R)) / 2 >= 2 * DOT + 1;
  let fit = 1; const fitted = (k, from, to) => { const w = Math.floor(w0 / k); const h = Math.floor(h0 / k); for (let o = Math.min(h - 34, Math.floor(from)); o >= to; o -= 4) if (holds(o - OUT) && seen(o - OUT)) for (const g of near(o)) { const places = names(o, g, w, h, k); if (places) return { outer: o, away: g, places, w, h }; } return null; };
  if (!got) for (const [k, to] of [[1, 0.75], [0.95, 0.75], [0.9, 0.75], [0.85, 0.75], [0.8, 0.75], [0.75, 0.75], [0.75, 0.6]]) { got = fitted(k, least / k, roomy ? least : to * least); if (got) { fit = k; break; } }
  const grown = !got; let scale = 0;
  // No circle fits: the canvas grows, as little as it can.
  if (!got) for (let o = least; o < 6000; o = Math.ceil(o * 1.04)) {
    if (scale > 0 && h0 / (o + 30) <= scale) break;
    for (const g of aways(o)) for (let w = Math.max(w0, o + g + 60); w < 9000; w = Math.ceil(w * 1.05)) {
      const h = Math.max(h0, Math.ceil(o + g + 30)); const k = Math.min(1, w0 / w, h0 / h); if (k <= scale + 1e-9) break; const places = names(o, g, w, h); if (places && !holds(o - OUT)) break; if (places) { got = { outer: o, away: g, places, w, h }; scale = k; break; }
    }
  }
  const { outer, places, w, h } = got; const R = outer - OUT; const devR = ring.spokes.some((s) => s.dev) ? INNER : null; const r1 = (v) => Math.round(v * 10) / 10;
  for (const { s, x, y, way } of places) { const [x0, y0] = at(w, h, s.angle, outer); s.name = { x: r1(w + s.side * x), y: r1(h + y), width: way.w, room: w - EDGE - x, height: way.h, lines: way.lines, own: way.own }; s.line = [[x0, y0], [s.name.x, s.name.y]]; }
  for (const s of ring.spokes) shape(s, { w, h, R });
  return { spokes: ring.spokes.map(({ ways, small, row, c, ...s }) => s), sectors: ring.sectors, step: ring.step, R, R0: HUB, hub: HUB, devR, outer, nameR: outer + got.away, cx: w, cy: h, width: 2 * w, height: 2 * h, grown, small: fit < 1, fit: grown ? null : Math.min(1, w0 / w, h0 / h) };
}
// Delta 2026-12-23 (T-0223): CI passed and a person is next: three marks on the way from the CI ring to the next one. ci, to: how far out the two rings are; ahead: the size of the
// point on the next ring; room: the largest half width the wedge has there. The marker stands half way and the CI point is 5/7 of it. A small circle has only 7 px between these rings,
// so both get smaller with the way that is free, with a tenth of it (at most 3 px) left open: no two of the three touch on any circle, and the marker is never more than 1 px off the middle. The next point takes a fifth of the way at most.
// Would the marker get under 3 px, its sign could not be read: then the CI point is left out (ci 0) and the marker takes its room, still between the two rings and clear of `before`, the outer end of the
// point on the ring before CI. Gives { ci, size, next: their sizes, end: where the marker stands }.
export function gateSeat(ci, to, ahead, room = HERE, before = -Infinity) {
  const way = to - ci; const free = Math.min(3, way / 10); const next = Math.min(ahead, way / 5); const both = 1 + 5 / HERE; const most = Math.min((way - next - free) / (both + 1), (way / 2 + 1 - free / 2) / both); const high = to - next - free / 2;
  if (most < 3) { const alone = Math.min(5, room, high - ci, (high - before - free / 2) / 2); return { ci: 0, size: alone, next, end: Math.min(Math.max((ci + to) / 2, before + alone + free / 2), high - alone) }; }
  const size = Math.min(HERE, room, most); const own = size * 5 / HERE;
  return { ci: own, size, next, end: Math.min(Math.max((ci + to) / 2, ci + own + size + free / 2), high - size) };
}
// The lines and points of one branch. on(r, off, turn): px from main along it, px beside it (clockwise), or an angle beside it.
function shape(s, { w, h, R }) {
  const on = (r, off = 0, turn = 0) => { const t = s.angle * RAD + turn; return [w + Math.sin(t) * r + Math.cos(t) * off, h - Math.cos(t) * r + Math.sin(t) * off].map((v) => Math.round(v * 10) / 10); }; const P = (...a) => on(...a).join(' ');
  const { m, c, mk } = s; const a = (s.to - s.from) * RAD; const fit = (cap, r) => Math.max(1, Math.min(cap, (a * r - 1) / 2)); const here = m.list[m.here]; const trunk = m.trunk;
  const base = s.dev ? INNER : HUB + 2; const lean = Math.min(a / 4, 0.16); const join = Math.max(INNER, base) + 14;
  const aheadOf = (q) => (['done', 'early'].includes(q.state) ? fit(q.tone === 'bad' ? 5 : DOT, ringOf(q.id, R)) : q.state === 'unread' ? fit(4, ringOf(q.id, R)) : AHEAD); // the size of a milestone that is not the marker
  const gate = mk?.between === true && mk.next != null ? gateSeat(ringOf('ci', R), ringOf(mk.next, R), aheadOf(m.list.find((q) => q.id === mk.next)), fit(HERE, ringOf('ci', R)), ringOf('pr', R) + DOT) : null; const end = trunk ? join : m.done ? R : gate ? gate.end : here ? ringOf(here.id, R) : join;
  Object.assign(s, { base, end, points: [], paths: [{ cls: 'brfork', d: `M${P(base, 0, -lean)}C${P(base + 8, 0, -lean)} ${P(base + 4)} ${P(join)}` }] });
  const line = (cls, from, to, more) => { if (to > from) s.paths.push({ cls, d: `M${P(from)}L${P(to)}`, ...more }); }; if (trunk) { s.paths[0].cls = 'brtrunk'; line('brtrunk', join, R); return; }
  line('brway', join, end, { lane: 'git' }); if (!m.closed) line('brahead', end, R);
  const put = (e, p, size, more = {}) => { const [x, y] = on(p, more.off); s.points.push({ ...e, size, x, y, ...more }); };
  // Build: a run of commits and a round of the agents are one point each. The newest is the marker itself while the branch is in Build.
  let lists = [c.build.git, c.build.work]; const newest = lists.map((l) => l.at(-1)).filter(Boolean).sort((p, q) => (q.at ?? 0) - (p.at ?? 0))[0]; const inBuild = m.id === 'build';
  if (inBuild) lists = lists.map((l) => l.filter((e) => e !== newest)); const last = ringOf('build', R); const top = last - (inBuild ? fit(HERE, last) + 2 : m.done ? fit(4, last) + 3 : 2); const two = lists[1].length > 0 && a * (INNER + last) / 2 >= LANES; const off = two ? Math.min(10, a * (INNER + last) / 8) : 0;
  const along = (list, low, beside) => { const pitch = (top - low) / Math.max(1, list.length); list.forEach((e, k) => { const p = low + (k + 0.5) * pitch; put(e, p, fit(DOT, p), { off: beside }); }); };
  if (two) {
    const low = Math.max(join, (off + DOT + 1) / Math.tan(Math.min(a, 2) / 2)); const [git, work] = [fewer([lists[0]], MOST)[0], fewer([lists[1]], Math.min(MOST, Math.max(1, Math.floor((top - low) / 8))))[0]]; const pitch = (top - low) / work.length; const from = low + pitch / 2; const to = top - pitch / 2; const turn = Math.max(14, pitch / 2);
    s.paths.push({ cls: 'brway', lane: 'work', d: `M${P(from - turn)}C${P(from - turn / 2)} ${P(from - turn / 2, off)} ${P(from, off)}L${P(to, off)}C${P(to + turn / 2, off)} ${P(to + turn / 2)} ${P(Math.min(last, to + turn))}` }); along(git, join, 0); along(work, low, off);
  } else along(fewer(lists, Math.min(MOST, Math.max(1, Math.floor((top - join) / 8)))).flat().sort((p, q) => (p.at ?? 0) - (q.at ?? 0)), join, 0);
  const sizeAt = (q) => (gate && q.id === mk.next ? gate.next : aheadOf(q));
  // The milestones: a point for each that was reached, a hollow one for each ahead; then the marker, over all.
  m.list.forEach((q, k) => {
    if (k === m.here && gate) { put({ lane: 'git', kind: 'gate', i: null, stage: m.stage }, end, gate.size, { now: true, tone: 'stuck' }); if (gate.ci) put({ ...c.ci, stage: 'ci' }, ringOf('ci', R), gate.ci, {}); return; } // the CI run keeps its own point, over the light edge of the marker; the marker is no event
    // Complete: a check on every ring. Where nothing happened it is no event, and its tooltip says so.
    const event = m.done && !c[q.id]?.kind ? { lane: 'git', kind: 'next', i: null, miss: missedOf(q) } : c[q.id];
    if (m.done && k !== m.here) { const r = ringOf(q.id, R); put({ ...event, stage: q.stage }, r, fit(4, r), { tone: 'done' }); return; }
    if (k === m.here) { put({ ...(q.id === 'build' ? newest : event), stage: m.stage }, end, fit(HERE, end), { now: true, tone: { check: 'done', dot: 'here' }[m.sign] ?? m.sign }); return; } if (q.id === 'build') return;
    const r = ringOf(q.id, R); const bad = q.tone === 'bad'; if (['done', 'early'].includes(q.state)) { put({ ...c[q.id], stage: q.stage }, r, sizeAt(q), { early: q.state === 'early', tone: bad ? 'bad' : null }); return; }
    const ask = q.state === 'unread'; put({ lane: 'git', kind: 'next', i: null, stage: q.stage }, r, sizeAt(q), { ask });
  });
}
function at(cx, cy, deg, r) { const t = (deg - 90) * RAD; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r].map((v) => Math.round(v * 10) / 10); }

// Where the word of a category part stands: { text, deg, r }, or null. said: the ring names, { x, y, half }.
function seatWord({ spokes, cx, cy, R }, sector, part, said) {
  const own = spokes.filter((s) => s.sector === sector.key && s.kind === part.kind); const middle = (part.from + part.to) / 2; const edges = [part.from, ...own.map((s) => s.angle), part.to];
  const points = own.flatMap((s) => s.points.map((p) => ({ r: Math.hypot(p.x - cx, p.y - cy), deg: (Math.atan2(p.x - cx, cy - p.y) / RAD + 360) % 360, size: p.size })));
  const free = (deg, r, half) => !points.some((p) => Math.abs(p.r - r) < CLEAR && Math.abs(p.deg - deg) * RAD * r < half + p.size + 2) && ![-1, -0.5, 0, 0.5, 1].some((k) => { const [x, y] = at(cx, cy, deg + k * half / r / RAD, r); return said.some((q) => Math.abs(q.x - x) < q.half + 8 && Math.abs(q.y - y) < 14); });
  const between = edges.slice(1).map((to, i) => ({ deg: (edges[i] + to) / 2, span: to - edges[i] })).sort((a, b) => Math.abs(a.deg - middle) - Math.abs(b.deg - middle)); const rings = [R - 12, Math.round((ringOf('ci', R) + ringOf('merged', R)) / 2)];
  for (const seats of [between, [{ deg: middle, span: part.to - part.from }]]) for (const whole of [true, false]) for (const r of rings) for (const { deg, span } of seats) { const px = span * RAD * r; const text = partWord(part.kind, px); if (text && (!whole || text === KIND_WORDS[part.kind]) && free(deg, r, wordPx(text) / 2)) return { text, deg, r }; }
  return null;
}

let serial = 0;
// The dial. rows: the branches to draw, in page order, each with `repo` (`pale: true` = drawn grey). opts, all optional:
//   document; width, height: the free space; zoom: the one project it shows (sectors = categories); hue(repo); open: row id;
//   moved: Set of row ids whose stage changed; animate(row).
export function drawDial(view, given, opts = {}) {
  const noDev = new Set((view.repos ?? []).filter((q) => q.na?.includes('dev')).map((q) => q.name)); const rows = given.map((r) => (noDev.has(r.repo) ? { ...r, noDev: true } : r));
  const document = opts.document ?? globalThis.document;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); n.append(...kids); return n; };
  const words = (x, y, cls, text) => { const t = svg('text', { x, y, class: cls }); t.textContent = text; return t; };
  const stages = view.stages ?? []; const labelOf = (id) => stages.find((q) => q.id === id)?.label ?? id; const zoom = opts.zoom ?? null; const row = new Map(rows.map((r) => [r.id, r])); const hue = opts.hue ?? (() => 0);
  const lay = dialLayout(rows, { width: opts.width, height: opts.height, now: view.now, by: zoom ? 'kind' : 'repo' }); const { cx, cy, R } = lay; const uid = `brb${++serial}`;
  const wedge = ({ kind }) => { const k = KINDS.includes(kind) ? kind : 'other'; return `--w1:var(--bc-${k}-done);--w0:var(--bc-${k}-ahead)`; };
  const point = (deg, r) => at(cx, cy, deg, r).join(' ');
  const slice = (from, to, r0, r1) => `${arc(from, to, r1)}L${point(to, r0)}A${r0} ${r0} 0 ${to - from > 180 ? 1 : 0} 0 ${point(from, r0)}Z`;
  const arc = (from, to, r, back = false) => `M${point(back ? to : from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} ${back ? 0 : 1} ${point(back ? from : to, r)}`;

  // Where the branch is, the largest thing on its line: a ring round a red square, an amber triangle, a dot that beats or a plain one. A check at the rim when it is done.
  const mark = (tone, n) => {
    const g = svg('g', { transform: `translate(${n.x} ${n.y})` }); g.dataset.g = tone; const r = n.size; const q = n.now && r >= 5 && ['bad', 'stuck', 'here'].includes(tone) ? r * 0.62 : r; g.append(svg('circle', { class: 'brhalo', r: r + 2 })); if (q < r) g.append(svg('circle', { class: 'brhole', r: r - 1 }));
    if (tone === 'done') { g.append(svg('circle', { r }), svg('path', { class: 'brcheck', d: `M${-r * 0.45} ${r * 0.05}L${-r * 0.1} ${r * 0.4}L${r * 0.5} ${-r * 0.35}` })); return g; }
    if (tone === 'run') { g.append(svg('circle', { r }), svg('circle', { class: 'brcore', r: r * 0.4 })); return g; } // full with a light middle: not the plain dot, also without colour and motion
    if (tone === 'closed') { g.append(svg('path', { class: 'brcross', d: `M${-r * 0.7} ${-r * 0.7}L${r * 0.7} ${r * 0.7}M${r * 0.7} ${-r * 0.7}L${-r * 0.7} ${r * 0.7}` })); return g; }
    if (tone === 'bad') g.append(svg('rect', { x: -q * 0.88, y: -q * 0.88, width: q * 1.76, height: q * 1.76, rx: 1 }));
    else if (tone === 'stuck') g.append(svg('path', { d: `M0 ${-q}L${q * 0.92} ${q * 0.68}H${-q * 0.92}Z` }));
    else g.append(svg('circle', { r: q < r ? q * 0.8 : q }));
    return g;
  };

  const box = el('div', 'brdial'); for (const [k, v] of [['cx', cx], ['cy', cy], ['r', lay.outer], ['fs', FS], ['fit', lay.fit], ['small', lay.small ? 1 : null]]) if (v != null) box.dataset[k] = String(v); box.style.setProperty('width', `${lay.width}px`); box.style.setProperty('height', `${lay.height}px`);
  const sweep = el('div', 'brsweep'); for (const [k, v] of [['left', cx - R], ['top', cy - R], ['width', 2 * R], ['height', 2 * R]]) sweep.style.setProperty(k, `${v.toFixed(1)}px`);
  sweep.style.setProperty('--ph', `${-(Date.now() % 8000)}ms`);
  const n = (k) => rows.filter((r) => r.state === k).length; const art = svg('svg', { class: 'brdialsvg', width: lay.width, height: lay.height, role: 'img',
    'aria-label': `Branches as a git graph${zoom ? ` in ${zoom}` : ''}: ${['red', 'stuck', 'open', 'quiet', 'merged'].map((k) => `${n(k)} ${k}`).join(', ')}. The names around it are buttons.` });

  lay.sectors.forEach((s, i) => {
    // The outer band has the colour of the project; the categories are in the wedges.
    const own = hue(zoom ?? s.key); const g = svg('g', { class: 'brband', style: `--p:var(${tint(own)});transform-origin:${cx}px ${cy}px` }); g.dataset.sector = s.key;
    for (const q of s.parts) {
      const part = svg('g', { class: 'brpart' }); part.dataset.part = q.kind;
      part.append(svg('path', { class: 'brarea', d: slice(q.from, q.to, INNER, R) }), svg('path', { class: 'brrim', d: arc(q.from, q.to, R + BAND) })); g.append(part);
    }
    // The name runs along the band, never upside down; a sector too short for it keeps its colour. The band is a sign, not a button: the tag picks the project.
    const middle = (s.from + s.to) / 2; const low = middle > 90 && middle < 270; const room = (s.to - s.from) * RAD * (R + BAND); const label = zoom ? KIND_WORDS[s.key] ?? s.key : s.key;
    if (room > label.length * 6.6 + 12) { const id = `${uid}-${i}`; const line = svg('path', { id, class: 'brguide', d: arc(s.from, s.to, R + BAND + (low ? 5 : -3), low) }); const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = label; g.append(line, svg('text', { class: 'brbandname' }, p)); }
    art.append(g);
  });
  // What is done is filled, what is ahead has a trace of the colour; the mesh and the rings of the milestones lie over the wedges and under the lines.
  const fills = svg('g', { class: 'brwedges' }); for (const p of lay.spokes) {
    const g = svg('g', { style: wedge(p) }); g.dataset.wedge = p.id; if (row.get(p.id).pale) g.dataset.pale = '1'; const gap = Math.min(0.25, (p.to - p.from) / 12);
    for (const [name, from, to] of [['done', INNER, p.m.trunk ? INNER : p.end], ['ahead', p.m.trunk ? INNER : p.end, p.m.closed ? 0 : R]]) if (to > from) { const w = svg('path', { class: 'brwedge', d: slice(p.from + gap, p.to - gap, from, to) }); w.dataset.part = name; g.append(w); } fills.append(g);
  }
  // The place that answers to the pointer is the whole wedge with its part of the band. Two of one sector meet in the middle of the gap between them, so there is no dead place.
  const reach = (p, i) => { const [a, b] = [lay.spokes[i - 1], lay.spokes[i + 1]]; return [a?.sector === p.sector ? (a.to + p.from) / 2 : p.from, b?.sector === p.sector ? (p.to + b.from) / 2 : p.to]; };
  const mesh = `${uid}-mesh`; art.append(fills, svg('pattern', { id: mesh, width: 40, height: 40, patternUnits: 'userSpaceOnUse' }, svg('path', { class: 'brmeshline', d: 'M.5 0V40M0 .5H40' })), svg('circle', { class: 'brmesh', cx, cy, r: R, fill: `url(#${mesh})` }));
  for (const [id] of RINGS) { const c = svg('circle', { class: 'brmile', cx, cy, r: ringOf(id, R) }); c.dataset.ring = id; art.append(c); }
  // The base lines: dev round the sectors that have one; the hub is the base.
  if (lay.devR) art.append(svg('path', { class: 'brstem', d: `M${point(0, lay.hub)}L${point(0, lay.devR)}` }), svg('path', { class: 'brring', d: lay.sectors.length && lay.sectors.every((s) => s.dev) ? `${arc(0, 180, lay.devR)}${arc(180, 360, lay.devR)}` : lay.sectors.filter((s) => s.dev).map((s) => arc(s.from - 1, s.to + 1, lay.devR)).join('') + arc(-4, 4, lay.devR) }));

  const names = el('div', 'brnames');
  for (const [i, p] of lay.spokes.entries()) {
    const r = row.get(p.id); const running = p.m.sign === 'run';
    const g = svg('g', { class: 'brspoke', style: `--t:var(${catColour(p.kind)})` }); g.dataset.spoke = p.id; g.dataset.here = p.m.done ? 'done' : p.m.id ?? 'base'; if (p.m.done) g.dataset.done = '1'; g.dataset.state = r.state; if (r.pale) g.dataset.pale = '1'; if (opts.open === p.id) g.dataset.open = '1';
    if (p.wide) g.dataset.wide = '1'; g.append(svg('path', { class: 'brglow', d: slice(p.from, p.to, INNER, R) }));
    for (const q of p.paths) { const way = q.cls === 'brway'; const l = svg('path', { class: `${q.cls}${way && opts.animate?.(r) && !running ? ' brgrow' : ''}`, d: q.d, pathLength: way ? '1' : null }); if (q.lane) l.dataset.lane = q.lane; g.append(l); }
    if (['bad', 'stuck'].includes(p.m.sign)) { const l = svg('path', { class: 'brstate', d: arc(p.from + 0.15, p.to - 0.15, R + 5) }); l.dataset.tone = p.m.sign; g.append(l); }
    g.append(svg('path', { class: 'brlead', d: `M${p.line[0].join(' ')}L${p.line[1].join(' ')}` }));
    for (const q of p.points) {
      const { tone } = q; const step = q.lane === 'work'; const count = q.size >= 6 && q.n > 1 && !q.now ? q.n : null;
      if (tone === 'run' || q.state === 'running') g.append(svg('circle', { class: 'brpulse', cx: q.x, cy: q.y, r: q.size + 3, style: tone === 'run' ? null : `fill:var(${STEP_ROLES[q.role]?.colour ?? '--text-muted'})` }));
      const m = tone ? mark(tone, q) : q.kind === 'next' ? svg('g', { transform: `translate(${q.x} ${q.y})` }, svg('circle', { class: 'brnext', r: q.size }), ...(q.ask ? [words(0, 3, 'brask', '?')] : [])) : drawPoint(document, { x: q.x, y: q.y, r: q.size * 7 / reachOf(count ? 'group' : q.kind), kind: count ? 'group' : q.kind, role: step ? (Object.hasOwn(STEP_ROLES, q.role ?? '') ? q.role : '?') : undefined, result: q.result, state: q.state, letter: true, count });
      for (const t of m.querySelectorAll('text')) if (t.getAttribute('font-size')) t.style.setProperty('font-size', `${t.getAttribute('font-size')}px`); // stronger than the size of the words in the drawing
      const tip = q.kind === 'next' && !q.now ? (q.tone === 'done' ? (q.miss ? `${labelOf(q.stage)}: ${q.miss}${q.miss === 'not read' && r.cells?.[q.stage]?.note ? `. ${r.cells[q.stage].note}` : ''}` : null) : `${labelOf(q.stage)}: ${q.ask ? 'not read' : 'not yet'}`) : q.now ? p.mk?.tip : null; if (tip) { const title = svg('title'); title.textContent = tip; m.append(title); if (q.kind === 'gate') { m.setAttribute('role', 'img'); m.setAttribute('aria-label', [p.mk.word, tip].filter(Boolean).join(': ')); } }
      for (const [k, v] of [['kind', q.kind], ['lane', q.lane], ['i', q.i], ['n', q.n], ['node', q.stage], ['now', q.now && '1'], ['early', q.early && '1']]) if (v != null && v !== false) m.dataset[k] = String(v); g.append(m);
    }
    if (opts.moved?.has(p.id)) { const q = p.points.find((x) => x.now); const [x0, y0] = at(cx, cy, p.angle, p.base); if (q) g.append(svg('circle', { class: 'brmove', cx: q.x, cy: q.y, r: 5, style: `--dx:${(x0 - q.x).toFixed(1)}px;--dy:${(y0 - q.y).toFixed(1)}px` })); }
    for (const [name, d] of [['wedge', slice(...reach(p, i), p.base, lay.outer)], ['lead', `M${p.line[0].join(' ')}L${p.line[1].join(' ')}`]]) { const h = svg('path', { class: 'brhit', d }); h.dataset.hit = name; g.append(h); }
    art.append(g);

    const left = p.side < 0; const b = el('button', 'brbranch'); b.setAttribute('type', 'button'); b.dataset.row = p.id; b.dataset.key = `b:${p.id}`; b.dataset.state = r.state; if (left) b.dataset.left = '1'; if (r.pale) b.dataset.pale = '1'; if (opts.open === p.id) b.dataset.open = '1';
    // left and top: the point where its line ends; the css puts the name beside it, on the left half with its end there.
    for (const [k, v] of [['left', `${p.name.x}px`], ['top', `${p.name.y}px`], ['max-width', `${Math.floor(p.name.room)}px`]]) b.style.setProperty(k, v);
    b.title = r.branch; b.setAttribute('aria-expanded', String(opts.open === p.id)); b.setAttribute('aria-label', [r.branch, p.repo, p.kind, r.doneAt != null && isComplete(r) ? doneInto(r, view.now) : sentenceOf(r, view.now).text, lacksShots(r) ? shotWords(r.shots) : null].filter(Boolean).join(', '));
    // The whole name in its lines; the camera, the alarm word or the date beside the last one, on the left half before the first one.
    const name = el('span', 'brname'); p.name.lines.forEach(([pale, strong], i) => { if (i) name.append(el('br')); const l = el('span', 'brline'); if (pale) l.append(el('span', 'brpre', pale)); if (strong) l.append(el('span', '', strong)); name.append(l); });
    const more = []; let cam = null; if (lacksShots(r)) { const c = el('span', 'brcam'); c.title = shotWords(r.shots); c.append(svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z' }), svg('circle', { cx: 12, cy: 13, r: 3 }))); cam = c; }
    const two = p.name.own === 2 ? halves(p.says) : null; const say = el('span', 'brsay'); more.push(say); for (const [i, q] of p.says.entries()) { const e = el('span', q.tone ? '' : 'bralarm'); if (q.tone) say.dataset[q.tone] = '1'; else e.dataset.tone = q.bad ? 'bad' : 'stuck'; if (two && i) say.append(el('br')); if (two && p.says.length === 1) e.append(two[0], el('br'), two[1]); else e.textContent = q.text; say.append(e); }
    const text = el('span', 'brtext'); const own = p.name.own ? [el('br')] : []; text.append(...(left ? [...(cam ? [cam] : []), ...more, ...own, name] : [name, ...own, ...(cam ? [cam] : []), ...more])); b.dataset.lines = String(p.name.lines.length + p.name.own); b.style.setProperty('height', `${p.name.height}px`);
    b.append(kindMark(document, p.kind, catColour(p.kind)), text); names.append(b);
  }
  // The rings: a number and a name at 12 o'clock. A name that would lie over another one or over a point leaves its number, beside the middle where it must; never nothing.
  const said = []; const taken = (x, y, half) => said.some((q) => Math.abs(q.x - x) < q.half + half + 1 && Math.abs(q.y - y) < 12); const covers = (x, y, half) => lay.spokes.some((p) => p.points.some((q) => Math.abs(q.x - x) < half + q.size + 2 && Math.abs(q.y - y) < 6 + q.size));
  const put = (x, y, half, text, ring) => { said.push({ x, y, half }); const t = words(x, y + 4, 'brringname', text); if (!ring) { art.append(t); return; } t.dataset.ring = ring; const title = svg('title'); title.textContent = STEPS[ring].tip; art.append(svg('g', { class: 'brringword' }, title, t)); };
  if (lay.devR) put(cx, cy - lay.devR, 11, labelOf('dev')); for (const id of ['build', 'live', 'ci', 'merged', 'pr']) {
    const y = cy - ringOf(id, R); const n = String(RINGS.findIndex(([q]) => q === id) + 1); const text = `${n} ${STEPS[id].name}`; const half = text.length * RINGCHAR / 2; if (!taken(cx, y, half) && !covers(cx, y, half)) { put(cx, y, half, text, id); continue; }
    const beside = [0, 12, -12, 24, -24, 36, -36, 48, -48].map((dx) => cx + dx); put(beside.find((x) => !taken(x, y, 4) && !covers(x, y, 4)) ?? beside.find((x) => !taken(x, y, 4)) ?? cx, y, 4, n, id);
  }
  // One project chosen: its band says the categories. All projects: each category part says its word once, near the rim or between CI tests and Merged, where no point of it and no ring name lies.
  // It stands between two lines where it can; over a line only when nothing else has room, so it comes after the lines.
  if (!zoom) { const all = svg('g', { class: 'brcatwords' }); for (const s of lay.sectors) for (const q of s.parts) { const w = seatWord(lay, s, q, said); if (!w) continue; const low = w.deg > 90 && w.deg < 270; const half = wordPx(w.text) / 2 / w.r / RAD + 2; const id = `${uid}-w${all.children.length}`;
    const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = w.text; const t = svg('text', { class: 'brcatword' }, p); for (const [k, v] of [['word', q.kind], ['of', s.key], ['deg', w.deg.toFixed(2)], ['r', w.r]]) t.dataset[k] = String(v); all.append(svg('g', {}, svg('path', { id, class: 'brguide', d: arc(w.deg - half, w.deg + half, w.r + (low ? 4 : -4), low) }), t)); } art.append(all); }
  const hub = svg('g', { class: 'brhub' }, svg('circle', { cx, cy, r: lay.hub }), words(cx, cy + (zoom ? -2 : 5), 'brhubname', 'Base')); hub.dataset.hub = '1'; if (zoom) { hub.dataset.back = '1'; hub.append(words(cx, cy + 15, 'brhubsub', 'Show all')); } art.append(hub);
  box.append(sweep, art, names); return box;
}
