// Delta 2026-12-22 (T-0208 round 5): the dial of the Branches page, a round git graph. main is the hub, dev the ring round it; each branch
// forks off its base and runs outward to the rim, its events on it, the oldest inside. A branch in development has a wide band with
// two lanes, git and the work of the agents. Its whole name stands level beside the circle. Sectors are the projects in category parts,
// or the categories of one project. Zoom and pan are not known here (branch-zoom.js); the kinds of points are those of branch-graph.js.
// Owner 12-22: "brnach name need full , with git graph style also , when a feature bracnch is still indevelopment under
// implementiaon it should ahva wider spectrum with multipoe point to showcase progress".
// Drawing only: branches.js keeps the choices and listens for clicks, hover and keys. Text goes in with textContent.

import { drawPoint, EVENT_KINDS, STEP_ROLES } from './branch-graph.js';

const SVG = 'http://www.w3.org/2000/svg';
export const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
const HUES = 8; const RAD = Math.PI / 180;
const FROM = 8; const TO = 352; const GAP = 4; const PART = 1; // degrees from 12 o'clock; between two projects; between two categories of one project
const HUB = 60; const LEAST = 240; // px: main; the end of the lines, at least
const BAND = 13; const OUT = 22; // px outside the lines: the middle of the coloured band, its outer edge
const ROW = 18; const LINE = 12; const FS = 11; const EDGE = 4; // px: a name of one line, each line more, its smallest font (data-fs), the free edge of the canvas
const PALE = 6.7; const CHAR = 7.3; const WORD = 6.5; const MARK = 21; const CAM = 18; // px per character of the pale part, the strong part, the alarm word; the category mark with the padding; the camera sign
const DOT = 3; const BIG = 7; const FOLD = 8; const ALONE = 20; // px: a point at least, the newest, a folded one; so many of the last points stand alone
const REACH = { commit: 4.2, cut: 5, next: 4.5, main: 7.4 }; // half of these marks in the box of 7 that branch-graph.js draws in: with it a point is as large as said here
const reachOf = (kind) => (Object.hasOwn(REACH, kind) ? REACH[kind] : Object.hasOwn(EVENT_KINDS, kind) || Object.hasOwn(STEP_ROLES, kind) || ['ci', 'group', 'step'].includes(kind) ? 6.8 : REACH.commit);
const TIP = 17; const NEXT = 5.5; // px inside the end of the lines: the newest point of a wide branch, the pale one of what comes next


export const mergeStage = (row) => (row.state !== 'merged' ? null : ['main', 'dev'].find((id) => row.cells?.[id]?.s === 'merged') ?? row.doneIn ?? null);
export const markOf = (row, id) => { const c = row.cells[id]; return id === mergeStage(row) ? 'merge' : row.stuck?.stage === id && c.tone !== 'bad' ? 'stuck' : c.tone; };
export const kindOf = (row) => (KINDS.includes(row.kind) ? row.kind : 'other');
// In development: neither merged nor closed nor quiet. Only these have a wide band.
export const inWork = (row) => ['open', 'red', 'stuck'].includes(row.state) && row.doneAt == null && !row.pale;
const nowOf = (row) => mergeStage(row) ?? row.at;
const isRunning = (row) => row.state === 'open' && row.cells?.[nowOf(row)]?.tone === 'run';
// Where a branch in development stands, in one word: the review, CI or PR while the PR is open; else Deployed, when its last commit is live;
// else how far its commits went. A trunk has its name only.
const HAPPENED = new Set(['good', 'run', 'bad', 'info']);
function stageWord(row) {
  const has = (id) => HAPPENED.has(row.cells?.[id]?.tone); if (row.cells?.main?.s === 'trunk' || row.cells?.dev?.s === 'trunk') return null;
  if (['open', 'draft'].includes(row.cells?.pr?.s)) return has('review') ? 'Review' : has('ci') ? 'CI' : 'PR'; if (row.cells?.deployed?.tone === 'good') return 'Deployed'; return has('pushed') ? 'Pushed' : has('proof') ? 'Local CI' : 'Local';
}
const saidOf = (row, now) => (row.doneAt != null ? doneWords(row, now) : alarmWord(row) ?? (inWork(row) ? stageWord(row) : null));
const alarmWord = (row) => row.stuck?.word ?? (row.state === 'red' ? 'CI red' : null);
// When a completed branch was merged, in the desk's own time; the year only when it is another one.
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
export const doneWords = (row, now = Date.now()) => { if (row.doneAt == null) return ''; const d = new Date(row.doneAt); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`; return `merged ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const doneInto = (row, now) => [doneWords(row, now), row.doneAt != null && row.doneIn && `into ${row.doneIn}`].filter(Boolean).join(' ');
export const lastAt = (row) => row.doneAt ?? row.movedAt ?? 0; // what "newest first" goes by
// The type and the date in front of a name are the pale part, the rest is strong.
const nameParts = (name) => { const [, pale = '', rest] = /^((?:[\w.-]+\/)?(?:\d{4}-\d{2}-\d{2}-)?)(.*)$/s.exec(name) ?? []; return rest ? [pale, rest] : ['', name]; };
// What is said about the screenshots of a branch; nothing when they were not counted.
export const shotWords = (shots) => ({ missing: () => `Screenshots missing: ${shots.have} of ${shots.need}`, ok: () => `Screenshots ${shots.have}, ${shots.need} needed`, none_needed: () => 'None needed' }[shots?.state]?.() ?? '');
const lacksShots = (row) => row.shots?.state === 'missing' && mergeStage(row) == null;


// One small mark per category, so the tint is not the only sign: plus, cross, chevrons, lines, wave, dot.
const KIND_MARK = { feature: 'M5 1.5v7M1.5 5h7', fix: 'M2 2l6 6M8 2l-6 6', ci: 'M1.5 2l3 3-3 3M5.5 2l3 3-3 3', docs: 'M1.5 2.5h7M1.5 5h7M1.5 7.5h4.5', design: 'M1 6.5q2-5 4-1.5t4-1.5', other: 'M5 5h.01' };
export function kindMark(document, kind, colour) {
  const g = document.createElementNS(SVG, 'svg'); g.setAttribute('class', 'brkindmark'); g.setAttribute('viewBox', '0 0 10 10'); g.setAttribute('aria-hidden', 'true'); g.setAttribute('style', `--t:var(${colour})`); g.dataset.kind = kind;
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', KIND_MARK[kind]); g.append(p); return g;
}

// The css variable that holds the colour of one category in one project (branch-dial.css sets all 48).
export const tint = (hue, kind) => `--bd-${Number.isInteger(hue) && hue >= 0 ? hue % HUES : 0}-${KINDS.includes(kind) ? kind : 'other'}`;

// ---- names ----
// A strong part in n lines, broken after "/", "-" or "_" so that the longest line is as short as it can be. A word that is longer than any screen is cut in pieces.
const WORDS = /(?:\d{4}-\d{2}-\d{2}|[^/_-]*)[/_-]+|\d{4}-\d{2}-\d{2}$|[^/_-]+$/g; // a date is one word
function wrap(text, n) {
  if (n <= 1) return [text]; const words = (text.match(WORDS) ?? [text]).flatMap((w) => w.match(/.{1,60}/gs)); let best = null;
  for (let most = Math.max(Math.ceil(text.length / n), ...words.map((w) => w.length)); !best; most++) { const out = ['']; for (const w of words) if (out.at(-1).length + w.length <= most || !out.at(-1)) out[out.length - 1] += w; else out.push(w); if (out.length <= n) best = out; }
  return best;
}
// A whole name in n lines where every "/", "-" and "_" may end a line, also in the pale part.
function wrapAll(pale, strong, n) {
  const words = [...(pale.match(WORDS) ?? []).map((t) => [t, '', t.length * PALE]), ...wrap(strong, 99).flatMap((t) => t).map((t) => ['', t, t.length * CHAR])]; if (words.length < n) return null; let best = null;
  const total = words.reduce((k, w) => k + w[2], 0); for (let most = Math.max(total / n, ...words.map((w) => w[2])); !best; most += 3) { const out = []; let px = Infinity; for (const [a, b, w] of words) { if (px + w > most + 0.01) { out.push(['', '']); px = 0; } out.at(-1)[0] += a; out.at(-1)[1] += b; px += w; } if (out.length <= n) best = out; }
  return best;
}
// The ways to write one name, from one line to three (more only for a very long one), each narrower than the one before: { w, h, lines: [[pale, strong], ...], own }.
// extra: px of the camera, the alarm word or the date. It stands beside the line next to it (the last on the right half, the first on the left), or on a line of its own, which may be a fourth;
// own 2: on two, broken before its time.
const halves = (word) => /^(.+ )(\d+ \S+|\d\d:\d\d)$/.exec(word ?? '')?.slice(1) ?? null; // "CI cancelled 12 h" = "CI cancelled " and "12 h"
function waysOf(branch, cam, word, side) {
  const px = (text) => (text ? text.length * WORD + 6 : 0); const extra = cam + px(word); const two = halves(word); const apart = two ? Math.max(cam + px(two[0]), px(two[1])) : 0;
  const [pale, strong] = nameParts(branch); const most = strong.length > 66 ? Math.ceil(strong.length / 30) + 1 : 3; const out = [];
  const add = (lines, own) => { const wide = lines.map(([a, b]) => a.length * PALE + b.length * CHAR); const at = side > 0 ? wide.length - 1 : 0; if (!own) wide[at] += extra; const n = lines.length + own; if (lines.length <= most) out.push({ n, w: Math.ceil(Math.max(...wide, own === 2 ? apart : own ? extra : 0) + MARK), h: ROW + (n - 1) * LINE, lines, own }); };
  for (const own of two ? [0, 1, 2] : extra ? [0, 1] : [0]) { add([[pale, strong]], own); for (let k = 1; k <= most; k++) { const rest = wrap(strong, k).map((t) => ['', t]); if (pale) add([[pale, ''], ...rest], own); else if (k > 1) add(rest, own); } for (const k of [2, 3]) { const lines = wrapAll(pale, strong, k); if (lines) add(lines, own); } }
  return out.sort((a, b) => a.n - b.n || a.w - b.w).filter((x, i, all) => all.slice(0, i).every((y) => x.w < y.w));
}
// The names of one half, top to bottom: each as near as it can to the height it wants, none over another, none further than `most` from the middle.
function spread(wanted, high, most) {
  const off = [0]; for (let i = 1; i < high.length; i++) off.push(off[i - 1] + (high[i - 1] + high[i]) / 2); const runs = []; // names that stand close together move as one, to the middle of what they want
  wanted.forEach((y, i) => { let run = { sum: y - off[i], n: 1 }; while (runs.length && runs.at(-1).sum / runs.at(-1).n > run.sum / run.n) { const b = runs.pop(); run = { sum: b.sum + run.sum, n: b.n + run.n }; } runs.push(run); });
  const low = -most; const top = most - (off.at(-1) ?? 0); return runs.flatMap((b) => Array(b.n).fill(Math.max(low, Math.min(top, b.sum / b.n)))).map((y, i) => y + off[i]);
}

// ---- points ----
const UNKNOWN = '?'; // a step whose role nobody knows
const AT_STAGE = { commit: 'local', pull: 'local', rebase: 'local', cut: 'local', push: 'pushed', pr: 'pr', ci: 'ci', merge: 'dev', deploy: 'deployed', main: 'main' };
const hasDev = (row) => !row.noDev && Boolean(row.cells?.dev) && row.cells.dev.tone !== 'na';
const stageOf = (row, kind) => (kind === 'merge' && !hasDev(row) ? 'main' : Object.hasOwn(AT_STAGE, kind) ? AT_STAGE[kind] : 'local');
// What happened on a branch, both lanes, each oldest first. Without a trail the stages of the row stand for it (they have no index).
function eventsOf(row) {
  const git = Array.isArray(row.trail?.git) ? row.trail.git.map(([kind, at, x], i) => ({ lane: 'git', kind, at, result: x, i })) : [['local', 'commit'], ['pushed', 'push'], ['pr', 'pr'], ['ci', 'ci'], ['dev', 'merge'], ['deployed', 'deploy'], ['main', hasDev(row) ? 'main' : 'merge']]
    .filter(([id]) => ['good', 'run', 'bad', 'info'].includes(row.cells?.[id]?.tone)).map(([id, kind]) => ({ lane: 'git', kind, at: row.cells[id].at, result: kind === 'ci' ? row.cells[id].tone.replace('run', 'running') : null, i: null }));
  return { git, work: (row.trail?.steps ?? []).map(([role, at, ms, state], i) => ({ lane: 'work', kind: typeof role === 'string' && role ? role : 'step', role: Object.hasOwn(STEP_ROLES, role ?? '') ? role : UNKNOWN, at, ms, state, i })) };
}
// The two lanes as one row of events by time. The order inside a lane never changes, also when its times go back.
function inTime({ git, work }) { const out = []; let g = 0; let w = 0; while (g < git.length || w < work.length) out.push(w >= work.length || (g < git.length && (git[g].at ?? 0) <= (work[w].at ?? 0)) ? git[g++] : work[w++]); return out; }
// The points of a thin branch: at most four, in their order. back: on the way home to the base.
function fewOf(row) {
  const git = eventsOf(row).git.filter((e) => e.kind !== 'cut'); const last = (...k) => git.findLast((e) => k.includes(e.kind)); const done = mergeStage(row) != null || row.doneAt != null;
  const pr = last('pr'); const ci = last('ci'); if (!done) return git.filter((e) => e === pr || e === ci || e === git.at(-1) || e === last('commit')).map((e) => ({ ...e }));
  const merge = last('merge') ?? (hasDev(row) ? null : last('main')) ?? { lane: 'git', kind: 'merge', at: row.doneAt ?? null, i: null }; const home = [last('deploy') ?? last('main')].filter((e) => e && e !== merge);
  return [...git.filter((e) => e === pr || e === ci), merge, ...home.map((e) => ({ ...e, back: true }))].map((e) => ({ ...e }));
}
const nextOf = (row) => { const id = ['pushed', 'pr', 'ci', 'dev', 'deployed', 'main'].find((k) => row.cells?.[k] && row.cells[k].tone === 'none'); return id ?? null; };
// The events of a wide branch when the oldest of each lane are folded, gone = { git, work } of them: in git the commits first, then what else is old.
// The last ALONE over both lanes always stand alone. Each event has t, its place in the order of time.
const oldOf = (all) => { const old = all.slice(0, -ALONE); return { git: [...old.filter((e) => e.kind === 'commit' && e.lane === 'git'), ...old.filter((e) => e.kind !== 'commit' && e.lane === 'git')], work: old.filter((e) => e.lane === 'work') }; };
function folded(all, old, gone, more) {
  const lane = (name) => {
    const away = new Set(old[name].slice(0, gone[name])); const left = more?.[name === 'git' ? 'git' : 'steps'] ?? 0; const own = all.filter((e) => e.lane === name && !away.has(e)); const n = away.size + left; if (!n) return own;
    if (n === 1 && away.size) return all.filter((e) => e.lane === name); const last = [...away].reduce((a, b) => (a && a.t > b.t ? a : b), null); // one alone is no pile
    return [{ lane: name, kind: 'fold', fold: n, i: last?.i ?? null, at: last?.at ?? null, t: Math.min(own[0]?.t ?? Infinity, last?.t ?? -1) - 0.5 }, ...own];
  };
  return { git: lane('git'), work: lane('work') };
}
// Where the points of a wide branch stand between `low` and the rim (p: px from main), from the newest inward; null when they do not fit.
// a: its angle; sep: px between the lanes, 0 for one lane; r: a point; gap: between two points of one lane. The newest stands on the middle
// line, where the lanes meet. level: a point stands no further out than a later one of the other lane; without it each lane fills its own
// length. Further in, where the band is too narrow for two lanes, all stand on the middle line, by time.
function along({ git, work }, { a, low, top, sep, r, gap, level }) {
  const t = Math.tan(Math.min(a, 2) / 2); const list = { git, work }; const at = { git: git.length - 1, work: work.length - 1 }; const last = {}; const out = []; let one = sep === 0;
  const put = (e, p, off, size) => { const x = { ...e, p, off, size }; out.push(x); at[e.lane]--; return x; }; const next = (lane) => list[lane][at[lane]]; const later = () => (!next('work') || (next('git') && next('git').t > next('work').t) ? 'git' : 'work');
  const e0 = next(later()); const first = put(e0, top, 0, Math.min(BIG, Math.max(r, top * t - 0.6))); const half = { git: -sep / 2, work: sep / 2 };
  const inward = (lane) => { // the outermost place that is free for the next point of a lane
    const e = next(lane); const q = e.fold ? FOLD : r; const mine = last[lane]; const other = last[lane === 'git' ? 'work' : 'git']; let p = mine ? mine.p - mine.size - q - gap : top; if (level && other) p = Math.min(p, other.p);
    for (const x of other ? [first, other] : [first]) { const d = x.size + q + 0.8; const s = Math.abs(x.off - half[lane]); const c = s < d ? Math.sqrt(d * d - s * s) : 0; if (Math.abs(p - x.p) < c) p = x.p - c; }
    return { lane, e, q, p };
  };
  while (next('git') || next('work')) {
    if (!one) {
      const both = ['git', 'work'].filter(next).map(inward); const x = both.length < 2 ? both[0] : level ? both.find((y) => y.lane === later()) : both[0].p >= both[1].p ? both[0] : both[1];
      if (x.p * t < sep / 2 + x.q + 0.4 || x.p - x.q < low + 14) one = true; else { last[x.lane] = put(x.e, x.p, half[x.lane], x.q); continue; }
    }
    const e = next(later()); const q = e.fold ? FOLD : r; const p = Math.min(...out.slice(-4).map((x) => x.p - x.size), ...Object.values(last).map((x) => x.p - x.size)) - q - gap; if (p - q < low || p * t < q + 0.4) return null; put(e, p, 0, q);
  }
  out.sort((x, y) => x.p - y.p); out.split = Math.min(...out.filter((x) => x.off).map((x) => x.p - x.size)); return out; // split: where two lanes begin, from main outward; Infinity when all stand on one
}
function placeWide(row, a, base, R, ask = false) { // ask: only whether they fit
  const all = inTime(eventsOf(row)).filter((e) => e.kind !== 'cut').map((e, t) => ({ ...e, t })); if (!all.length) all.push({ lane: 'git', kind: 'commit', i: null, t: 0 }); const lanes = all.some((e) => e.lane === 'work') ? 2 : 1; const next = nextOf(row); const more = row.trail?.more;
  const top = R - TIP; const low = base + 14; const tight = { a, low, top, sep: lanes > 1 ? 7 : 0, r: DOT, gap: 1, level: true }; const old = oldOf(all); const gone = { git: 0, work: 0 };
  if (ask) return along(folded(all, old, { git: old.git.length, work: old.work.length }, more), { ...tight, level: false }) || along(folded(all, old, gone, more), { ...tight, level: false });
  // First all of them, level in time; then each lane for itself; then the lane with the most points folds its oldest, one by one.
  let got = folded(all, old, gone, more); if (!along(got, tight)) {
    tight.level = false; const alone = (lane) => got[lane].length;
    while (!along(got, tight)) { const lane = ['git', 'work'].filter((l) => gone[l] < old[l].length).sort((x, y) => alone(y) - alone(x))[0]; if (!lane) return null; gone[lane]++; got = folded(all, old, gone, more); }
  }
  const best = { ...tight }; for (const [key, values] of [['r', [5, 4.5, 4, 3.5]], ['sep', lanes > 1 ? [20, 17, 14, 11, 9] : []], ['gap', [20, 16, 13, 10, 8, 6, 5, 4, 3, 2]]]) for (const v of values) if (along(got, { ...best, [key]: v })) { best[key] = v; break; }
  return { points: along(got, best), sep: best.sep, lanes, next, top };
}

// Where everything stands, in px from the top left of a canvas that is at least opts.width by opts.height, main in its middle.
// rows: in page order, each with its project in `repo`. opts.by 'kind' makes the sectors the categories.
// A spoke's name: x (where it starts on the right half, side 1, and ends on the left half, side -1), y (its middle), width, room, height, lines;
// `line`: the two points of the line that joins branch and name; `points`: its events; `paths`: its lines. The circle takes the free space,
// gives way to the names down to LEAST, and then the canvas grows.
export function dialLayout(rows, opts = {}) {
  const w0 = Math.floor((opts.width ?? 960) / 2); const h0 = Math.floor((opts.height ?? 960) / 2); const byKind = opts.by === 'kind'; const kindsIn = (list) => KINDS.filter((k) => list.some((r) => kindOf(r) === k)); const newest = (a, b) => lastAt(b) - lastAt(a);
  const groups = (byKind ? kindsIn(rows) : [...new Set(rows.map((r) => r.repo))]).map((key) => { const own = rows.filter((r) => (byKind ? kindOf(r) : r.repo) === key); return { key, count: own.length, parts: kindsIn(own).map((kind) => ({ kind, rows: own.filter((r) => kindOf(r) === kind).sort(newest) })) }; });
  const cuts = groups.reduce((n, g) => n + g.parts.length - 1, 0); const free = TO - FROM - GAP * Math.max(0, groups.length - 1) - PART * cuts; const info = new Map(rows.map((r) => {
    const e = inWork(r) ? eventsOf(r) : null; const dated = r.doneAt != null; const word = saidOf(r, opts.now); const cam = lacksShots(r) ? CAM : 0;
    return [r.id, { wide: Boolean(e), share: e ? Math.max(2, Math.min(e.work.length ? 5 : 3, Math.ceil(Math.max(e.git.length, e.work.length) / 12))) : 1, dated, ways: { 1: waysOf(r.branch, cam, word, 1), [-1]: waysOf(r.branch, cam, word, -1) } }];
  }));

  // The branches round the circle: a wide one takes 2 to 5 times the angle of a thin one, one more for each 12 points of its longer lane; without a second lane 3 at most.
  const ring = (() => {
    const share = (r) => info.get(r.id).share; const step = free / Math.max(1, rows.reduce((n, r) => n + share(r), 0)); const spokes = []; const sectors = []; let a = FROM;
    for (const { key, count, parts } of groups) {
      const sector = { key, from: a, to: a, count, dev: groups.length > 0 && rows.some((r) => (byKind ? kindOf(r) : r.repo) === key && hasDev(r)), parts: [] };
      parts.forEach((part, i) => {
        if (i) a += PART; const from = a;
        for (const r of part.rows) { const span = share(r) * step; const angle = a + span / 2; const side = angle > 180 ? -1 : 1; const x = info.get(r.id); spokes.push({ id: r.id, repo: r.repo, kind: part.kind, sector: key, angle, from: a, to: a + span, side, wide: x.wide, dated: x.dated, dev: hasDev(r), ways: x.ways[side], row: r }); a += span; }
        sector.parts.push({ kind: part.kind, from, to: a, count: part.rows.length });
      });
      sector.to = a; sectors.push(sector); a += GAP;
    }
    return { step, spokes, sectors, halves: [spokes.filter((s) => s.side > 0), spokes.filter((s) => s.side < 0).reverse()]};
  })();
  const devAt = (R) => Math.round(Math.min(0.35 * R, Math.max(84, 3 / (ring.step * RAD)))); const baseOf = (s, R) => (s.dev ? devAt(R) : HUB + 2);
  // Do the points of all branches fit a circle of this size?
  const known = new Map(); const holds = (R) => { if (!known.has(R)) known.set(R, fitsAll(R)); return known.get(R); };
  const fitsAll = (R) => ring.spokes.every((s) => (s.wide ? placeWide(s.row, (s.to - s.from) * RAD, baseOf(s, R), R, true) != null : (s.to - s.from) * RAD * (R - 45) >= 2 * DOT + 0.6));
  // The names for a circle whose band ends at `outer`, on a circle `away` further out, in half a canvas of w: heights in the order of the branches, then x from
  // the circle at that height, but never nearer the middle than the end of the branch: its line would run through the name. A name that finds no room there
  // takes one more line, and all stand anew. null: no room, or a joining line would run into the band.
  const names = (outer, away, w, h) => {
    const far = outer + away; const out = [];
    for (const half of ring.halves) {
      const way = half.map(() => 0); let places = null;
      for (let again = true; again;) {
        again = false; const high = half.map((s, i) => s.ways[way[i]].h); const sum = high.reduce((a, b) => a + b, 0); if (sum > 1.96 * far) return null;
        const ys = spread(half.map((s) => -far * Math.cos(s.angle * RAD)), high, far - ROW / 2 * Math.min(1, sum / (1.96 * far))); places = half.map((s, i) => ({ s, y: ys[i], way: s.ways[way[i]], x: Math.max(Math.sqrt(Math.max(0, far * far - Math.max(0, Math.abs(ys[i]) - high[i] / 2) ** 2)), outer * Math.abs(Math.sin(s.angle * RAD))) }));
        for (const [i, p] of places.entries()) if (p.x + p.way.w > w - EDGE) { if (way[i] + 1 >= half[i].ways.length) return null; way[i]++; again = true; }
      }
      out.push(...places);
    }
    return out.every(({ s, x, y, way }) => Math.abs(y) + way.h / 2 + 1 <= h && Math.sin(s.angle * RAD) * s.side * x - Math.cos(s.angle * RAD) * y >= outer - 0.05) ? out : null;
  };
  const aways = (o) => [0.06, 0.1, 0.15, 0.2].map((f) => Math.max(26, f * o)).filter((v, i, all) => all.indexOf(v) === i); const near = (o) => [16, ...aways(o)]; // near: in a space too small, the names stand closer
  // The largest circle on the screen. A canvas a little larger than the space (names of 11 px read as 10) is taken when the circle gains by it.
  const largest = (w, h, from = aways) => { for (let o = h - 34; o >= least; o -= 2) for (const g of from(o)) { const places = names(o, g, w, h); if (places && holds(o - OUT)) return { outer: o, away: g, places, w, h }; } return null; };
  const least = LEAST + OUT; let got = largest(w0, h0); for (const f of [1, 1.045, 1.09]) { const more = !got || got.outer < h0 - 60 ? largest(Math.floor(w0 * f), Math.max(h0, Math.floor(h0 * f)), near) : null; if (more && (!got || more.outer / f > got.outer * w0 / got.w * 1.02)) got = more; }
  const grown = !got; let scale = 0;
  // No circle fits: the canvas grows, as little as it can.
  if (!got) for (let o = least; o < 6000; o = Math.ceil(o * 1.04)) {
    if (scale > 0 && h0 / (o + 30) <= scale) break;
    for (const g of aways(o)) for (let w = Math.max(w0, o + g + 60); w < 9000; w = Math.ceil(w * 1.05)) {
      const h = Math.max(h0, Math.ceil(o + g + 30)); const k = Math.min(1, w0 / w, h0 / h); if (k <= scale + 1e-9) break; const places = names(o, g, w, h); if (places && !holds(o - OUT)) break; if (places) { got = { outer: o, away: g, places, w, h }; scale = k; break; }
    }
  }
  const { outer, places, w, h } = got; const R = outer - OUT; const devR = ring.spokes.some((s) => s.dev) ? devAt(R) : null; const r1 = (v) => Math.round(v * 10) / 10;
  for (const { s, x, y, way } of places) { const [x0, y0] = at(w, h, s.angle, outer); s.name = { x: r1(w + s.side * x), y: r1(h + y), width: way.w, room: w - EDGE - x, height: way.h, lines: way.lines, own: way.own }; s.line = [[x0, y0], [s.name.x, s.name.y]]; }
  let seat = null; for (const s of ring.spokes) { shape(s, { w, h, R, base: baseOf(s, R) }); const cut = s.points.find((q) => q.kind === 'cut'); if (cut) { if (seat && Math.hypot(cut.x - seat.x, cut.y - seat.y) < cut.size + seat.size + 0.8) s.points.splice(s.points.indexOf(cut), 1); else seat = cut; } }
  return { spokes: ring.spokes.map(({ ways, row, ...s }) => s), sectors: ring.sectors, step: ring.step, R, R0: HUB, hub: HUB, devR, baseOf: (s) => (s.dev ? devAt(R) : HUB + 2), outer, nameR: outer + got.away, cx: w, cy: h, width: 2 * w, height: 2 * h, grown };
}
// The lines and points of one branch. on(r, off, turn): px from main along it, px beside it (clockwise), or an angle beside it.
function shape(s, { w, h, R, base }) {
  const on = (r, off = 0, turn = 0) => { const t = s.angle * RAD + turn; return [w + Math.sin(t) * r + Math.cos(t) * off, h - Math.cos(t) * r + Math.sin(t) * off].map((v) => Math.round(v * 10) / 10); }; const P = (...a) => on(...a).join(' ');
  const a = (s.to - s.from) * RAD; const row = s.row; s.base = base; s.points = []; s.paths = []; const put = (e, [x, y]) => { const { p, off, ...rest } = e; s.points.push({ stage: e.lane === 'git' && !e.fold ? stageOf(row, e.kind) : null, ...rest, x, y }); };
  const cutAt = eventsOf(row).git.find((e) => e.kind === 'cut'); const lean = Math.min(a / 4, 0.16); // the fork leaves its base ring sideways
  if (s.wide) {
    const { points, sep, lanes, next, top } = placeWide(row, a, base, R); const half = sep / 2; const first = points[0].p - points[0].size; const join = Math.max(base + 8, Math.min(first - 1, base + 30, points.split - 12)); const tip = R - NEXT; s.sep = sep;
    s.paths.push({ cls: 'brfork', d: `M${P(base, 0, -lean)}C${P(base + 8, 0, -lean)} ${P(base + 4)} ${P(join)}` }, { cls: 'brahead', d: `M${P(top)}L${P(R + 3)}` });
    const side = points.filter((e) => e.lane === 'work' && e.off); if (lanes > 1 && Number.isFinite(points.split)) {
      // The git lane runs from the fork to the newest point. The lane of the agents leaves it just before their first step there and comes back just after the last.
      const s1 = points.split; const s0 = Math.max(base + 4, Math.min(join, s1 - 12), s1 - 14); const end = points.at(-1); const over = top - 14; if (s0 > join) s.paths.push({ cls: 'brway', lane: 'git', d: `M${P(join)}L${P(s0)}` });
      const bend = (r0, o0, r1, o1) => `C${P((r0 + r1) / 2, o0)} ${P((r0 + r1) / 2, o1)} ${P(r1, o1)}`;
      s.paths.push({ cls: 'brway', lane: 'git', d: `M${P(s0)}${bend(s0, 0, s1, -half)}L${P(Math.max(s1, over), -half)}${bend(Math.max(s1, over), -half, top, 0)}` });
      if (side.length) {
        const from = side[0].p - side[0].size; const out = from - 14 > s1 ? [from - 14, -half] : [s0, 0]; const last = side.at(-1).p + side.at(-1).size; const back = end.lane === 'work' || last + 14 >= over ? [top, 0] : [last + 14, -half]; const turn = back[1] ? last : over;
        s.paths.unshift({ cls: 'brway', lane: 'work', d: `M${P(...out)}${bend(out[0], out[1], from, half)}L${P(turn, half)}${bend(turn, half, ...back)}` });
      }
    } else s.paths.push({ cls: 'brway', lane: 'git', d: `M${P(join)}L${P(top)}` });
    if (cutAt) put({ ...cutAt, size: DOT }, on(base, 0, -lean));
    for (const e of points) { const { off } = e; const beside = off || -0.001; put(e, on(e.p, off)); if (e.kind === 'pull' || e.kind === 'rebase') { const far = Math.min(9, Math.max(3, (e.p - 12) * Math.tan(a / 2) + beside - 1)); s.paths.push({ cls: 'brpull', d: `M${P(e.p - 12, beside - far)}Q${P(e.p - 2, beside - far)} ${P(e.p, off)}` }); } }
    s.points.at(-1).now = true; if (next) put({ lane: 'git', kind: 'next', i: null, size: 3.2, stage: next }, on(tip)); return;
  }
  // A thin one: its points one after the other from the rim inward. A completed one turns back at the rim, a short hook; the whole way home is drawn, seen only when it is open or lit.
  const few = fewOf(row); const done = few.some((e) => e.kind === 'merge' || e.back) || mergeStage(row) != null; const wide = a * (R - 45); const dot = Math.min(4.2, (wide - 0.6) / 2); const big = Math.min(6, (wide - 0.6) / 2); const pitch = dot + big + 1.6; const tip = R - TIP; const q = done ? Math.min(a / 4, Math.max(0, a / 2 - (big + 0.3) / (R - 45))) : 0; const bend = done ? Math.max(q, a / 4) : 0;
  s.paths.push({ cls: 'brfork', d: `M${P(base, 0, -bend - lean / 2)}C${P(base + 8, 0, -bend - lean / 2)} ${P(base + 4, 0, -bend)} ${P(base + 18, 0, -bend)}` }, { cls: 'brahead', d: `M${P(tip)}L${P(R + 3)}` });
  if (done) s.paths.push({ cls: 'brway', lane: 'git', d: `M${P(base + 18, 0, -bend)}L${P(tip - 9, 0, -bend)}Q${P(tip - 1, 0, -bend)} ${P(tip)}` }, { cls: 'brhook', d: `M${P(tip)}Q${P(tip - 1, 0, bend)} ${P(tip - 12, 0, bend)}` }, { cls: 'brhome', d: `M${P(tip - 12, 0, bend)}L${P(base, 0, bend)}` });
  else s.paths.push({ cls: 'brway', lane: 'git', d: `M${P(base + 18)}L${P(tip)}` });
  const m = done ? few.findIndex((e) => e.kind === 'merge') : few.length - 1; const homes = few.length - 1 - m;
  few.forEach((e, i) => put({ ...e, size: i === few.length - 1 ? big : dot, now: i === few.length - 1 }, i === m ? on(tip) : e.back ? on(tip - (i - m) * pitch, 0, q) : on(tip - (homes + m - i) * pitch, 0, -q)));
}
function at(cx, cy, deg, r) { const t = (deg - 90) * RAD; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r].map((v) => Math.round(v * 10) / 10); }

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
  const point = (deg, r) => at(cx, cy, deg, r).join(' ');
  const arc = (from, to, r, back = false) => `M${point(back ? to : from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} ${back ? 0 : 1} ${point(back ? from : to, r)}`;

  // The newest point carries the state: a red square, an amber triangle, a ring that beats. Else it is its own kind, only larger.
  const mark = (tone, n) => {
    const g = svg('g', { transform: `translate(${n.x} ${n.y})` }); g.dataset.g = tone; const q = n.size;
    if (tone === 'bad') g.append(svg('rect', { x: -q * 0.88, y: -q * 0.88, width: q * 1.76, height: q * 1.76, rx: 1 }));
    else if (tone === 'stuck') g.append(svg('path', { d: `M0 ${-q}L${q * 0.92} ${q * 0.68}H${-q * 0.92}Z` }));
    else g.append(svg('circle', { r: q - 0.9, class: 'brhole' }), svg('circle', { r: q * 0.42 }));
    return g;
  };
  const toneOf = (r) => (r.state === 'red' ? 'bad' : r.state === 'stuck' ? 'stuck' : isRunning(r) ? 'run' : null);

  const box = el('div', 'brdial'); for (const [k, v] of [['cx', cx], ['cy', cy], ['r', lay.outer], ['fs', FS]]) box.dataset[k] = String(v); box.style.setProperty('width', `${lay.width}px`); box.style.setProperty('height', `${lay.height}px`);
  const sweep = el('div', 'brsweep'); for (const [k, v] of [['left', cx - R], ['top', cy - R], ['width', 2 * R], ['height', 2 * R]]) sweep.style.setProperty(k, `${v.toFixed(1)}px`);
  sweep.style.setProperty('--ph', `${-(Date.now() % 8000)}ms`);
  const n = (k) => rows.filter((r) => r.state === k).length; const art = svg('svg', { class: 'brdialsvg', width: lay.width, height: lay.height, role: 'img',
    'aria-label': `Branches as a git graph round main${zoom ? ` in ${zoom}` : ''}: ${['red', 'stuck', 'open', 'quiet', 'merged'].map((k) => `${n(k)} ${k}`).join(', ')}. The names around it are buttons.` });

  lay.sectors.forEach((s, i) => {
    // The colour of the project in one strength per category, feature the strongest; the thin line has the tint of the spokes.
    const own = hue(zoom ?? s.key); const g = svg('g', { class: 'brband', style: `--p:var(${tint(own, 'feature')});transform-origin:${cx}px ${cy}px` }); g.dataset.sector = s.key;
    const inner = lay.baseOf(s); for (const q of s.parts) {
      const part = svg('g', { class: 'brpart', style: `--t:var(${tint(own, q.kind)})` }); part.dataset.part = q.kind; const big = q.to - q.from > 180 ? 1 : 0; const tip = svg('title'); tip.textContent = zoom ? `${q.kind}, ${q.count}` : `${s.key}, ${q.kind}, ${q.count} of ${s.count}`;
      part.append(svg('path', { class: 'brwedge', d: `${arc(q.from, q.to, R)}L${point(q.to, inner)}A${inner} ${inner} 0 ${big} 0 ${point(q.from, inner)}Z` }), svg('path', { class: 'brrim', d: arc(q.from, q.to, R + BAND) }), svg('path', { class: 'brrimline', d: arc(q.from, q.to, R + 4) }), tip); g.append(part);
    }
    // The name runs along the band, never upside down; a sector too short for it keeps its colour and the tooltip.
    const middle = (s.from + s.to) / 2; const low = middle > 90 && middle < 270; const room = (s.to - s.from) * RAD * (R + BAND);
    if (room > s.key.length * 6.6 + 12) { const id = `${uid}-${i}`; const line = svg('path', { id, class: 'brguide', d: arc(s.from, s.to, R + BAND + (low ? 5 : -3), low) }); const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = s.key; g.append(line, svg('text', { class: 'brbandname' }, p)); }
    art.append(g);
  });
  // The base lines: dev round the sectors that have one, main is the hub.
  if (lay.devR) art.append(svg('path', { class: 'brstem', d: `M${point(0, lay.hub)}L${point(0, lay.devR)}` }), svg('path', { class: 'brring', d: lay.sectors.length && lay.sectors.every((s) => s.dev) ? `${arc(0, 180, lay.devR)}${arc(180, 360, lay.devR)}` : lay.sectors.filter((s) => s.dev).map((s) => arc(s.from - 1, s.to + 1, lay.devR)).join('') + arc(-4, 4, lay.devR) }));

  const names = el('div', 'brnames');
  for (const p of lay.spokes) {
    const r = row.get(p.id); const colour = `--t:var(${r.pale ? '--border-strong' : tint(hue(p.repo), p.kind)})`; const running = isRunning(r);
    const g = svg('g', { class: 'brspoke', style: colour }); g.dataset.spoke = p.id; g.dataset.state = r.state; if (r.pale) g.dataset.pale = '1'; if (opts.open === p.id) g.dataset.open = '1';
    if (p.wide) { const q = p.base; g.dataset.wide = '1'; g.append(svg('path', { class: 'brwide', d: `${arc(p.from + 0.15, p.to - 0.15, R)}L${point(p.to - 0.15, q)}A${q} ${q} 0 ${p.to - p.from > 180.3 ? 1 : 0} 0 ${point(p.from + 0.15, q)}Z` })); }
    for (const q of p.paths) { const way = q.cls === 'brway'; const l = svg('path', { class: `${q.cls}${way && opts.animate?.(r) && !running ? ' brgrow' : ''}`, d: q.d, pathLength: way ? '1' : null }); if (q.lane) l.dataset.lane = q.lane; g.append(l); }
    if (p.wide && toneOf(r)) { const l = svg('path', { class: 'brstate', d: arc(p.from + 0.15, p.to - 0.15, R + 5) }); l.dataset.tone = toneOf(r); g.append(l); }
    g.append(svg('path', { class: 'brlead', d: `M${p.line[0].join(' ')}L${p.line[1].join(' ')}` }));
    g.append(svg('path', { class: 'brhit', d: `M${point(p.angle, p.base + 24)}L${point(p.angle, R)}`, style: `stroke-width:${Math.max(6, Math.min((p.to - p.from) * RAD * R * 0.6, (p.sep ?? 0) + 14)).toFixed(1)}` }));
    for (const q of p.points) {
      const tone = q.now ? toneOf(r) : null; if (tone === 'run' || q.state === 'running') g.append(svg('circle', { class: 'brpulse', cx: q.x, cy: q.y, r: q.size + 3, style: tone === 'run' ? null : `fill:var(${STEP_ROLES[q.role]?.colour ?? '--text-muted'})` }));
      const m = tone ? mark(tone, q) : drawPoint(document, { x: q.x, y: q.y, r: q.size * 7 / (reachOf(q.fold ? 'group' : q.lane === 'work' ? 'step' : q.kind)), kind: q.fold ? 'group' : q.kind, role: q.fold ? undefined : q.role, result: q.result, state: q.state, letter: true, count: q.fold ?? null });
      for (const t of m.querySelectorAll('text')) t.style.setProperty('font-size', `${t.getAttribute('font-size')}px`); // stronger than the size of the words in the drawing
      m.dataset.kind = q.kind; m.dataset.lane = q.lane; if (q.i != null) m.dataset.i = String(q.i); if (q.fold) m.dataset.count = String(q.fold); if (q.stage) m.dataset.node = q.stage; if (q.now) m.dataset.now = '1'; g.append(m);
    }
    if (opts.moved?.has(p.id)) { const q = p.points.find((x) => x.now); const [x0, y0] = at(cx, cy, p.angle, p.base); if (q) g.append(svg('circle', { class: 'brmove', cx: q.x, cy: q.y, r: 5, style: `--dx:${(x0 - q.x).toFixed(1)}px;--dy:${(y0 - q.y).toFixed(1)}px` })); }
    art.append(g);

    const left = p.side < 0; const b = el('button', 'brbranch'); b.setAttribute('type', 'button'); b.dataset.row = p.id; b.dataset.key = `b:${p.id}`; b.dataset.state = r.state; if (left) b.dataset.left = '1'; if (r.pale) b.dataset.pale = '1'; if (opts.open === p.id) b.dataset.open = '1';
    // left and top: the point where its line ends; the css puts the name beside it, on the left half with its end there.
    for (const [k, v] of [['left', `${p.name.x}px`], ['top', `${p.name.y}px`], ['max-width', `${Math.floor(p.name.room)}px`]]) b.style.setProperty(k, v);
    b.title = r.branch; b.setAttribute('aria-expanded', String(opts.open === p.id)); b.setAttribute('aria-label', [r.branch, p.repo, p.kind, r.doneAt != null ? doneInto(r, view.now) : r.state, r.doneAt != null ? null : alarmWord(r) ?? r.cells?.[nowOf(r)]?.word, lacksShots(r) ? shotWords(r.shots) : null].filter(Boolean).join(', '));
    // The whole name in its lines; the camera, the alarm word or the date beside the last one, on the left half before the first one.
    const name = el('span', 'brname'); p.name.lines.forEach(([pale, strong], i) => { if (i) name.append(el('br')); const l = el('span', 'brline'); if (pale) l.append(el('span', 'brpre', pale)); if (strong) l.append(el('span', '', strong)); name.append(l); });
    const more = []; if (lacksShots(r)) { const c = el('span', 'brcam'); c.title = shotWords(r.shots); c.append(svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z' }), svg('circle', { cx: 12, cy: 13, r: 3 }))); more.push(c); }
    const say = saidOf(r, view.now); if (say) { const q = el('span', 'brsay'); const two = p.name.own === 2 ? halves(say) : null; if (two) q.append(two[0], el('br'), two[1]); else q.textContent = say; if (p.dated) q.dataset.done = '1'; else if (!alarmWord(r)) q.dataset.stage = '1'; more.push(q); }
    const text = el('span', 'brtext'); const own = p.name.own ? [el('br')] : []; text.append(...(left ? [...more.reverse(), ...own, name] : [name, ...own, ...more])); b.dataset.lines = String(p.name.lines.length + p.name.own); b.style.setProperty('height', `${p.name.height}px`);
    b.append(kindMark(document, p.kind, r.pale ? '--border-strong' : tint(hue(p.repo), p.kind)), text); names.append(b);
  }
  if (lay.devR) art.append(words(cx, cy - lay.devR + 4, 'brringname', labelOf('dev')));
  const hub = svg('g', { class: 'brhub' }, svg('circle', { cx, cy, r: lay.hub }), words(cx, cy + (zoom ? -2 : 5), 'brhubname', labelOf('main'))); hub.dataset.hub = '1'; if (zoom) { hub.dataset.back = '1'; hub.append(words(cx, cy + 15, 'brhubsub', 'Show all')); } art.append(hub);
  box.append(sweep, art, names); return box;
}
