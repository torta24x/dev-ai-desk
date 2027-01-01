// Delta 2026-12-24 (T-0235): the circle is turned. Owner 12-24: "we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to [the server]",
// "whatever iteration happened, we should show it in detail there", "once the branch is completed, it should be green". A line starts at the rim and moves in through five bands
// (branch-rings.js): Feature branch, Local proof, GitHub CI, Merged, Deployed = the centre. Every run is a mark of its own in the band of its stage; a done branch is one green line.
// The dial of the Branches page: solid up to where the branch is, dashed after it, its wedge filled in the colour of its category up to the same place. Where a branch is, is said by
// branch-progress.js alone. Its whole name stands level beside the circle, where its line starts. Sectors are the projects in category parts, or the categories of one project.
// Owner 12-22: "it just is not comprehensible in terms of where we are for that particular branch"; "brnach name need full , with git graph style also".
// Drawing only: branches.js keeps the choices and listens for clicks, hover and keys; branch-zoom.js zooms. Text goes in with textContent.

import { drawPoint, EVENT_KINDS, STEP_ROLES } from './branch-graph.js';
import { foldTitle, runCount, runTitle } from './branch-legend.js';
import { ciOffWords, clubbed, dialOf, endedOf, isComplete, markerOf, milestonesOf, sentenceOf, shortOf, whenWords } from './branch-progress.js';
import { drawOriginHits, drawOrigins, originPlan, tipWords, wordsFor } from './branch-origin.js'; // Delta 2026-12-26 (T-0297): the outer ring of where each branch was pulled from; 12-29 (T-0392): a thick band of sources
import { bandOf, DIAL_RINGS, discOf, endAt, fitAt, gateOf, GUARD, HERE, holdsLines, scaleOf, seatOf, sizeOf, slotOf, ticksOf, waitAt } from './branch-rings.js';

const SVG = 'http://www.w3.org/2000/svg';
export const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
export const KIND_WORDS = Object.freeze({ feature: 'Feature', fix: 'Bug fix', ci: 'CI or tests', docs: 'Docs or prune', design: 'Design or UI', other: 'Other' });
export const KIND_SHORT = Object.freeze({ feature: 'Feature', fix: 'Fix', ci: 'CI', docs: 'Docs', design: 'Design', other: 'Other' });
const HUES = 8; const RAD = Math.PI / 180;
const FROM = [8, 11, 14, 17, 20]; const FEW = 30; const MANY = 50; const GAP = 4; const PART = 1; // degrees: free on each side of 12 o'clock for the ring names, the first that has room for all of them (up to FEW branches whatever it takes, up to MANY while the circle stays as large, then only the first); between two projects; between two categories of one project
const LEAST = 240; const FOOT = 50; const SHORT = 600; const ROOMY = 1200; // px: the radius of the lines, at least, and the part of it that is left between two windows, where the zoom buttons take the foot
const TIGHT = 3.6; // px between two lines at the inner edge of GitHub CI beside open windows: less than GUARD, for the whole circle must stay in view there
export const ringOf = (id, R) => Math.round(seatOf(id, R)); // where a branch that stands on this ring has its marker
const BAND = 13; const OUT = 22; // px outside the lines: the middle of the coloured band, its outer edge
// Delta 2026-12-29 (T-0392): the name of a project on its band. Owner 12-29: "it is very essential in the branches section to one highlight the name of the repo, even if it is a small space. So I think in current space [one app] is not visible."
const NAME_CHAR = 7.8; const NAME_PAD = 12; const NAME_EDGE = 6; const NAME_SLOT = 450; const NAME_SEP = 24; const NAME_SHORT = 600; const NAME_FLAT = 30; const CHIP_PAD = 18; // px: one character of 13 px bold, the room around a name, from the end of a part, a name every 450 px, from an inner slot end, an arc that has one name, a tilt that costs the same, a chip
export const needOf = (name) => name.length * NAME_CHAR + NAME_PAD;
const tiltOf = (deg) => Math.abs((((deg + 90) % 180) + 180) % 180 - 90); // 0 = level, 90 = upright
// The seats of the name of a sector: [{ deg, tilt, slot, low }]. One per slot of about 450 px; in a slot the least tilted place where the whole name lies in ONE category part. None: the name needs a chip.
export function bandSeats(sector, R, name) {
  const px = (R + BAND) * RAD; const need = needOf(name); const half = need / 2 / px; const edge = NAME_EDGE / px; const sep = (need / 2 + NAME_SEP) / px; const arc = (sector.to - sector.from) * px;
  const n = arc < NAME_SHORT ? 1 : Math.min(6, Math.max(2, Math.round(arc / NAME_SLOT))); const len = (sector.to - sector.from) / n; const out = [];
  for (let i = 0; i < n; i++) {
    const f = sector.from + i * len; const t = f + len; const lo = f + (i ? sep : 0); const hi = t - (i < n - 1 ? sep : 0); const mid = (f + t) / 2; let best = null;
    for (const part of sector.parts) {
      const a = Math.max(lo, part.from + edge + half); const b = Math.min(hi, part.to - edge - half); if (a > b) continue;
      const steps = Math.max(1, Math.ceil((b - a) / 0.1)); for (let k = 0; k <= steps; k++) { const deg = a + (b - a) * k / steps; const cost = Math.max(NAME_FLAT, tiltOf(deg)); const d = Math.abs(deg - mid); if (!best || cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) < 1e-9 && d < best.d)) best = { deg, cost, d }; }
    }
    if (best) out.push({ deg: best.deg, tilt: tiltOf(best.deg), slot: i, low: best.deg > 90 && best.deg < 270 });
  }
  return out;
}
const ROW = 18; const LINE = 12; const FS = 11; const EDGE = 4; // px: a name of one line, each line more, its smallest font (data-fs), the free edge of the canvas
const PALE = 6.7; const CHAR = 7.3; const WORD = 6.5; const MARK = 21; const CAM = 18; const RINGCHAR = 6.1; // px per character of the pale part, the strong part, the alarm word; the category mark with the padding; the camera sign; a character of a ring name
const AWAY = 16; const DOT = 3; const MOST = 5; const LANES = 31; // px: a word of a category keeps so far from a point, along the line; half a point; so many points of commits in one lane; the wedge that has room for two lanes
const REACH = { commit: 4.2, cut: 5, next: 4.5 }; // half of these marks in the box of 7 that branch-graph.js draws in: with it a point is as large as said here
const reachOf = (kind) => (Object.hasOwn(REACH, kind) ? REACH[kind] : Object.hasOwn(EVENT_KINDS, kind) || Object.hasOwn(STEP_ROLES, kind) || ['ci', 'group', 'step'].includes(kind) ? 6.8 : REACH.commit);

export const mergeStage = (row) => (row.state !== 'merged' ? null : row.doneIn ?? ['dev', 'main'].find((id) => row.cells?.[id]?.s === 'merged') ?? null);
export const kindOf = (row) => (KINDS.includes(row.kind) ? row.kind : 'other');
// The word of a category that has room in px along an arc: the whole one, the short one, or none.
const wordPx = (text) => text.length * RINGCHAR; export const partWord = (kind, px) => (kind === 'done' ? ['Done'] : [KIND_WORDS[kind], KIND_SHORT[kind]]).find((t) => px >= Math.round(wordPx(t) + 12)) ?? '';
// In development: neither merged nor closed nor quiet. Only these have a wide band.
export const inWork = (row) => ['open', 'red', 'stuck'].includes(row.state) && row.doneAt == null && !row.pale;
// Beside a name: the short state of its sentence, as branch-progress.js says it; in the colour of an alarm when a person must do something. It says what is true now: "2 failed" only while the newest
// finished run of this commit, on the ring where the branch stands, failed; after a push behind which an older commit had come further, what is known of the new one (fellTo).
const FAILED = / failed(?: (\d+ [mhd]))?$/;
const lastEnded = (d) => d.rings?.[d.ring]?.ticks.findLast((q) => q.head !== false && q.result !== 'running'); // of this commit, on the ring where the branch stands
const failing = (d) => (lastEnded(d)?.result === 'failed' ? d.failed[d.ring] : 0);
// What became of the local proof of a new commit, when an older one had passed further in (dialOf, fellBack): 'failed', 'passed', or 'open' (none, or no result yet). The words of the name and of the window go by it.
export function fellTo(row, d) { const run = lastEnded(d); if (run) return ['failed', 'passed'].includes(run.result) ? run.result : 'open'; const tone = d.ring === 'proof' ? row.cells?.proof?.tone : null; return tone === 'bad' ? 'failed' : tone === 'good' ? 'passed' : 'open'; }
function saysOf(row, now, d) {
  const { text, tone, group } = shortOf(row, now); const say = { text, tone: group === 'action' ? null : group === 'finished' && tone === 'good' ? 'done' : 'stage', bad: tone === 'bad' };
  if (d.done) return [say]; const n = failing(d); const to = d.fellBack && fellTo(row, d);
  if (to === 'failed') return n ? [{ text: `Local proof: ${n} failed`, tone: null, bad: true }] : [say]; if (to) return [{ ...say, text: to === 'passed' ? 'new commit, local proof passed' : 'new commit, not proven', bad: false }]; if (!n) return [say];
  if (FAILED.test(text)) return [{ ...say, text: text.replace(FAILED, (_, ago) => `: ${n} failed${ago ? `, ${ago}` : ''}`) }]; return [{ ...say, text: `${text}, ` }, { text: `${n} failed`, tone: null, bad: true }];
}
// When a completed branch was merged, in the desk's own time; the year only when it is another one.
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
export const doneWords = (row, now = Date.now()) => { if (row.doneAt == null) return ''; const d = new Date(row.doneAt); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`; return `merged ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const doneInto = (row, now) => [doneWords(row, now), row.doneAt != null && row.doneIn && `into ${row.doneIn}`].filter(Boolean).join(' ');
export const lastAt = (row) => ((row.state === 'gone' || row.state === 'closed' || isComplete(row)) && row.when?.at != null ? row.when.at : null) ?? row.completeAt ?? row.doneAt ?? row.movedAt ?? 0; // C4: a finished row goes by its newest event // what "newest first" goes by; Delta 2026-12-30 (T-0397): a gone row has no movedAt, its newest event is its date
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
function waysOf(branch, cam, says, side, { short = false, pale: thin = PALE, chip = 0 } = {}) {
  const px = (text) => (text ? text.length * WORD + 6 : 0); const extra = cam + says.reduce((k, q) => k + px(q.text), 0); const two = halves(says); const apart = two ? Math.max(cam + px(two[0]), px(two[1])) : 0;
  const parts = nameParts(branch); const strong = parts[1]; const pale = short ? '' : parts[0]; const most = strong.length > 66 ? Math.ceil(strong.length / 30) + 1 : 3; const out = [];
  const add = (lines, own) => { const wide = lines.map(([a, b]) => a.length * thin + b.length * CHAR); const at = side > 0 ? wide.length - 1 : 0; if (!own) wide[at] += extra; const n = lines.length + own; if (lines.length <= most) out.push({ n, w: Math.ceil(Math.max(...wide, own === 2 ? apart : own ? extra : 0) + MARK + chip), h: ROW + (n - 1) * LINE, lines, own }); };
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
// The points of the commits and of the agents, the oldest first: when they are more than there is room for, the longer list folds its two oldest into one.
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
  // Delta 2026-12-29 (T-0392): a project whose name has no seat on its band gets a chip beside its branch; the chip widens the names, so R may move: lay out again, three passes at most.
  const first = layOnce(rows, opts); if (opts.by === 'kind' || opts.chips) return first; let lay = first; let chips = new Set();
  for (let pass = 0; pass < 3; pass++) {
    const need = lay.sectors.filter((q) => !chips.has(q.key) && !bandSeats(q, lay.R, q.key).length).map((q) => q.key); if (!need.length) break;
    const set = new Set([...chips, ...need]); const next = layOnce(rows, { ...opts, chips: set });
    if ((next.grown && !first.grown) || (next.fit ?? 1) < (first.fit ?? 1) || next.R < 0.97 * first.R) return first; lay = next; chips = set;
  }
  return lay;
}
function layOnce(rows, opts = {}) {
  const first = layoutFrom(rows, opts, FROM[0]); if (rows.length > MANY || ringWords(first).every((q) => q.whole)) return first;
  // More free space at 12 o'clock. A layout takes time, so a gap that cannot hold "4 Merged", the name with the least room, is not tried. In the smallest areas numbers must do.
  const sides = [first.spokes[0].angle, 360 - first.spokes.at(-1).angle]; const high = 0.37 * first.R - 6; const need = 8 * RINGCHAR + 6;
  for (const from of FROM.slice(1)) { if (sides.reduce((sum, deg) => sum + Math.tan(Math.min(80, deg + from - FROM[0]) * RAD) * high, 0) < need) continue; const lay = layoutFrom(rows, opts, from); if (rows.length > FEW && (lay.grown !== first.grown || lay.fit !== first.fit || lay.R < 0.97 * first.R)) break; if (ringWords(lay).every((q) => q.whole)) return lay; } return first;
}
function layoutFrom(rows, opts, FROM) {
  const TO = 360 - FROM;
  const w0 = Math.floor((opts.width ?? 960) / 2); const h0 = Math.floor((opts.height ?? 960) / 2); const byKind = opts.by === 'kind'; const short = (opts.width ?? 960) < SHORT; // short: only the strong part of a name
   const kindsIn = (list) => KINDS.filter((k) => list.some((r) => kindOf(r) === k)); const newest = (a, b) => lastAt(b) - lastAt(a);
  // Delta 2026-12-31 (T-0402, D21): the done rows of a sector form one last part "Done"; a spoke keeps its own kind for its colour and gets `part`.
  const groups = (byKind ? kindsIn(rows) : [...new Set(rows.map((r) => r.repo))]).map((key) => { const own = rows.filter((r) => (byKind ? kindOf(r) : r.repo) === key); return { key, count: own.length, parts: [...kindsIn(own.filter((r) => endedOf(r) == null)).map((kind) => ({ kind, rows: own.filter((r) => endedOf(r) == null && kindOf(r) === kind).sort(newest) })), ...(own.some((r) => endedOf(r) != null) ? [{ kind: 'done', rows: own.filter((r) => endedOf(r) != null).sort((a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || newest(a, b)) }] : [])] }; });
  const cuts = groups.reduce((n, g) => n + g.parts.length - 1, 0); const free = TO - FROM - GAP * Math.max(0, groups.length - 1) - PART * cuts; const info = new Map(rows.map((r) => {
    const m = milestonesOf(r, opts.now); const c = clubbed(r); const d = dialOf(r, opts.now); const wide = inWork(r); const says = saysOf(r, opts.now, d); const cam = lacksShots(r) ? CAM : 0;
    return [r.id, { m, c, d, mk: markerOf(r, opts.now), wide, says, share: !wide ? 1 : (c.build?.git?.length ?? 0) + (c.build?.work?.length ?? 0) > MOST ? 3 : 2, cam }];
  }));

  // The branches round the circle: one in development takes 2 or 3 times the angle of a thin one.
  const ring = (() => {
    const share = (r) => info.get(r.id).share; const step = free / Math.max(1, rows.reduce((n, r) => n + share(r), 0)); const spokes = []; const sectors = []; let a = FROM;
    for (const { key, count, parts } of groups) {
      const sector = { key, from: a, to: a, count, dev: groups.length > 0 && rows.some((r) => (byKind ? kindOf(r) : r.repo) === key && hasDev(r)), parts: [] };
      parts.forEach((part, i) => {
        if (i) a += PART; const from = a;
        for (const r of part.rows) { const span = share(r) * step; const angle = a + span / 2; const side = angle > 180 ? -1 : 1; const x = info.get(r.id); spokes.push({ id: r.id, repo: r.repo, kind: kindOf(r), part: part.kind, sector: key, angle, from: a, to: a + span, side, wide: x.wide, says: x.says, m: x.m, c: x.c, d: x.d, mk: x.mk, dev: hasDev(r), ways: waysOf(r.branch, x.cam, x.says, side, { short }), small: waysOf(r.branch, x.cam, x.says, side, { short, pale: CHAR }), row: r }); a += span; }
        sector.parts.push({ kind: part.kind, from, to: a, count: part.rows.length });
      });
      sector.to = a; sectors.push(sector); a += GAP;
      if (opts.chips?.has(key)) { const mine = spokes.filter((q) => q.sector === key); const mid = (sector.from + sector.to) / 2; const at = mine.reduce((b, q) => (Math.abs(q.angle - mid) < Math.abs(b.angle - mid) ? q : b), mine[0]); if (at) { const chip = String(key).length * NAME_CHAR + CHIP_PAD; const x = info.get(at.id); at.chip = chip; at.ways = waysOf(at.row.branch, x.cam, x.says, at.side, { short, chip }); at.small = waysOf(at.row.branch, x.cam, x.says, at.side, { short, pale: CHAR, chip }); } }
    }
    const gap = spokes.reduce((least, s, i) => Math.min(least, (s.angle - (i ? spokes[i - 1].angle : spokes.at(-1).angle - 360)) * RAD), Infinity); // the two lines that stand closest
    return { step, gap, spokes, sectors, halves: [spokes.filter((s) => s.side > 0), spokes.filter((s) => s.side < 0).reverse()]};
  })();
  const roomy = 2 * w0 >= ROOMY;
  // Two branches beside each other stay two up to the inner edge of GitHub CI. Further in only a waiting branch has a mark, and it moves out when there is no room.
  const holds = (R) => holdsLines(R, ring.gap, roomy ? GUARD : TIGHT);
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
  // In a wide area with so many branches that their lines would run into each other, it grows instead.
  let fit = 1; const fitted = (k, from, to) => { const w = Math.floor(w0 / k); const h = Math.floor(h0 / k); for (let o = Math.min(h - 34, Math.floor(from)); o >= to; o -= 4) if (holds(o - OUT)) for (const g of near(o)) { const places = names(o, g, w, h, k); if (places) return { outer: o, away: g, places, w, h }; } return null; };
  if (!got) for (const [k, to] of [[1, 0.75], [0.95, 0.75], [0.9, 0.75], [0.85, 0.75], [0.8, 0.75], [0.75, 0.75], [0.75, 0.6]]) { got = fitted(k, least / k, roomy ? least : to * least); if (got) { fit = k; break; } }
  const grown = !got; let scale = 0;
  // No circle fits: the canvas grows, as little as it can.
  if (!got) for (let o = least; o < 6000; o = Math.ceil(o * 1.04)) {
    if (scale > 0 && h0 / (o + 30) <= scale) break;
    for (const g of aways(o)) for (let w = Math.max(w0, o + g + 60); w < 9000; w = Math.ceil(w * 1.05)) {
      const h = Math.max(h0, Math.ceil(o + g + 30)); const k = Math.min(1, w0 / w, h0 / h); if (k <= scale + 1e-9) break; const places = names(o, g, w, h); if (places && !holds(o - OUT)) break; if (places) { got = { outer: o, away: g, places, w, h }; scale = k; break; }
    }
  }
  const { outer, places, w, h } = got; const R = outer - OUT; const r1 = (v) => Math.round(v * 10) / 10;
  for (const { s, x, y, way } of places) { const [x0, y0] = at(w, h, s.angle, outer); s.name = { x: r1(w + s.side * x), y: r1(h + y), width: way.w, room: w - EDGE - x, height: way.h, lines: way.lines, own: way.own }; s.line = [[x0, y0], [s.name.x, s.name.y]]; }
  ring.spokes.forEach((s, i, all) => shape(s, { w, h, R, gap: ring.gap, beside: all.length < 2 ? [] : [all.at(i - 1), all[(i + 1) % all.length]].map((q) => { const deg = Math.abs(q.angle - s.angle); return { gap: Math.min(deg, 360 - deg) * RAD, waits: q.d.ring === 'merged' }; }) }));
  return { spokes: ring.spokes.map(({ ways, small, row, c, ...s }) => s), sectors: ring.sectors, step: ring.step, R, R0: discOf(R), hub: discOf(R), devR: null, gap: ring.gap, outer, nameR: outer + got.away, cx: w, cy: h, width: 2 * w, height: 2 * h, grown, small: fit < 1, fit: grown ? null : Math.min(1, w0 / w, h0 / h), chips: opts.chips ?? new Set() };
}
const TONES = { check: 'good', dot: 'here' };
// A run that only the cell or the trail tells of: the mark it gets, without a run behind it.
const cellShape = (tone, s) => ({ good: 'passed', bad: 'failed', run: 'running' }[tone] ?? (s === 'cancelled' || s === 'unfinished' ? 'stopped' : 'unread'));
// The lines and points of one branch, from the rim inward. on(r, off): r px from the middle along it, px beside it (clockwise).
function shape(s, { w, h, R, gap, beside }) { // beside: the two lines next to it, { gap: the angle to it, waits: it has a waiting marker too }
  const on = (r, off = 0) => { const t = s.angle * RAD; return [w + Math.sin(t) * r + Math.cos(t) * off, h - Math.cos(t) * r + Math.sin(t) * off].map((v) => Math.round(v * 10) / 10); }; const P = (...a) => on(...a).join(' ');
  const { m, c, d, mk, row } = s; const a = (s.to - s.from) * RAD; const k = scaleOf(R); const disc = discOf(R); const cap = (size, r) => fitAt(a, r, size);
  Object.assign(s, { base: disc, end: disc, points: [], paths: [], bars: [] }); const line = (cls, from, to, more) => { if (from > to) s.paths.push({ cls, d: `M${P(from)}L${P(to)}`, ...more }); };
  if (m.trunk) { line('brtrunk', R, disc); return; }
  const end = d.done ? disc : d.ring === 'merged' ? waitAt(R, gap) : seatOf(d.ring, R); s.end = end; line('brway', R, end, { lane: 'git' }); if (!d.done && !m.closed) line('brahead', end, disc);
  const put = (e, r, size, more = {}) => { const [x, y] = on(r, more.off); s.points.push({ ...e, size, x, y, r, ...more }); }; const tone = TONES[d.sign] ?? d.sign;

  // Feature branch: a run of commits and a round of the agents are one point each. The newest is the marker itself while the branch stands here.
  let lists = [c.build.git, c.build.work]; const newest = lists.map((l) => l.at(-1)).filter(Boolean).sort((p, q) => (q.at ?? 0) - (p.at ?? 0))[0]; const here = d.ring === 'branch'; if (here) lists = lists.map((l) => l.filter((e) => e !== newest));
  const { in: inner } = bandOf('branch', R); const top = R - 4 * k; const low = here ? end + cap(HERE, end) + 2 : inner + 3 * k; const two = lists[1].length > 0 && a * inner >= LANES; const off = two ? Math.min(10, a * inner / 6) : 0;
  const along = (list, beside) => { const pitch = Math.min(12, (top - low) / Math.max(1, list.length)); list.forEach((e, i) => { const r = top - (i + 0.5) * pitch; put(e, r, cap(DOT, r), { off: beside }); }); }; const many = Math.max(1, Math.min(MOST, Math.floor((top - low) / 7)));
  if (two) {
    along(fewer([lists[0]], many)[0], 0); const work = fewer([lists[1]], many)[0]; along(work, off); const last = top - (work.length - 0.5) * Math.min(12, (top - low) / work.length); const turn = Math.min(8, last - inner);
    s.paths.push({ cls: 'brway', lane: 'work', d: `M${P(R)}C${P(R - 3, 0)} ${P(R - 2, off)} ${P(R - 6, off)}L${P(last, off)}C${P(last - turn / 2, off)} ${P(last - turn / 2)} ${P(last - turn)}` });
  } else along(fewer(lists, many).flat().sort((p, q) => (p.at ?? 0) - (q.at ?? 0)), 0);
  // The pull request, else the push: only when the line came that far, or when an older commit did (then it stands behind the bar of the push). Never ahead of the marker.
  if (d.gate && c.pr && (['ci', 'merged', 'live'].includes(d.ring) || d.fellBack?.from === 'ci')) put({ ...c.pr, stage: c.pr.stage }, gateOf(R), cap(Math.max(DOT, 5 * k), gateOf(R)));

  // Local proof and GitHub CI: a mark for each run, the newest nearest the centre.
  for (const id of ['proof', 'ci']) {
    const q = d.rings[id]; const mine = d.ring === id && !d.done; const newRun = q.ticks.findLast((x) => x.head !== false); const plain = mine && newRun && !['stuck', 'closed'].includes(d.sign); // plain: the newest run is the marker itself; when a person is next, the triangle stands before it
    const cell = row.cells?.[id]; const ci = m.list.find((x) => x.id === 'ci'); const ran = id === 'ci' && d.done ? ci?.ran : null; const told = !newRun && (ran ? { shape: ran === 'passed' ? 'passed' : 'failed', word: ran } : !['na', 'ahead'].includes(q.state) && cell && !['na', 'none', 'unknown'].includes(cell.tone) && cell.s !== 'older' && { shape: cellShape(cell.tone, cell.s), word: null });
    const lost = !mine && !told && ['norun', 'unread', 'off'].includes(q.state); // off (T-0276): CI cannot run for this project
    const lone = mine && !plain ? 'marker' : told || lost || (d.ring === 'merged' && id === 'ci' && end > bandOf('ci', R).in - 4) ? 'mark' : null; const seen = d.sign === 'dot' && told?.shape === 'passed' ? 'good' : tone; const more = { n: row.runs?.more?.[id] ?? 0, bad: row.runs?.moreBad?.[id] ?? 0 }; const all = ticksOf(id, q.ticks, { R, span: a, more, lone, now: Boolean(plain) });
    if (mine && !plain) {
      // No run is known by itself (an older server), or a person is next: the marker stands at the inner edge and the run keeps its own mark behind it.
      const waits = d.sign === 'stuck' || !told || Boolean(id === 'ci' && row.ciOff); /* T-0276: CI is off, so nobody is asked: the cancelled run keeps its mark, and its tip says why */ put(waits || id === 'proof' ? { lane: 'git', kind: 'gate', i: null, stage: m.stage } : { ...(c.ci ?? { lane: 'git', kind: 'gate', i: null }), stage: m.stage }, end, cap(HERE * k, end), { now: true, tone: seen });
      if (waits && told && !all.marks.length) { const one = sizeOf(id, R, 1); const r = slotOf(id, R, 1, one, true); const size = cap(one.half, r); if (id === 'ci' && c.ci) put({ ...c.ci, stage: 'ci' }, r, size, { shape: told.shape, band: id, word: told.word }); else put({ lane: 'git', kind: 'run', i: null, stage: id }, r, size, { shape: told.shape, band: id, word: told.word }); }
    } else if (told) { const r = seatOf(id, R); put(id === 'ci' && c.ci ? { ...c.ci, stage: 'ci' } : { lane: 'git', kind: 'run', i: null, stage: id }, r, cap(all.size.half, r), { shape: told.shape, band: id, word: told.word }); }
    else if (lost) { const r = seatOf(id, R); put({ lane: 'git', kind: 'next', i: null, stage: id }, r, cap(all.size.half, r), { shape: q.state, band: id }); }
    for (const x of all.marks) put({ lane: 'git', kind: x.fold ? 'fold' : 'run', i: null, stage: id }, x.r, x.size, { shape: x.shape, band: id, run: x.run, old: x.old, now: x.now, fold: x.fold, count: x.fold ? runCount(row, id) : null });
    if (all.bar != null) { const half = Math.min(5, a * all.bar / 2 - 0.5); s.bars.push({ band: id, sha8: q.ticks.findLast((x) => x.head === false)?.sha8, d: `M${P(all.bar, -half)}L${P(all.bar, half)}` }); }
  }
  // Here on a ring without runs: the commits, or the merge that waits for the deploy. Done: the check at the centre when there is room.
  if (here) put({ ...newest, stage: m.stage }, end, cap(HERE, end), { now: true, tone });
  if (d.ring === 'merged') put({ ...(c.merged ?? { lane: 'git', kind: 'gate', i: null }), stage: m.stage }, end, Math.max(1, Math.min(HERE * k, end - disc - 1, ...beside.map((q) => (q.waits ? (q.gap * end - 0.6) / 2 : q.gap * end - 2.5)))), { now: true, tone }); // inside GitHub CI only lines and other waiting markers stand, so it may be wider than its own wedge
  if (d.done) { const r = endAt(R, gap); if (r) put({ ...(c.live ?? c.merged ?? { lane: 'git', kind: 'gate', i: null }), stage: m.stage }, r, Math.max(DOT, fitAt(gap, r, 4)), { now: true, tone: 'done' }); }
  // The marker is the largest mark on its line, at every size. Not on a done branch: there the green line says where it is, and the check at its end is small.
  const now = d.done ? null : s.points.find((p) => p.now); if (now) for (const p of s.points) if (p !== now) p.size = Math.min(p.size, Math.max(0.85 * now.size, Math.min(DOT, now.size - 0.2)));
}
function at(cx, cy, deg, r) { const t = (deg - 90) * RAD; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r].map((v) => Math.round(v * 10) / 10); }

// Where the word of a category part stands: { text, deg, r }, or null. said: the ring names, { x, y, half }.
function seatWord({ spokes, cx, cy, R }, sector, part, said) {
  const own = spokes.filter((s) => s.sector === sector.key && s.part === part.kind); const middle = (part.from + part.to) / 2; const edges = [part.from, ...own.map((s) => s.angle), part.to];
  const points = own.flatMap((s) => s.points.map((p) => ({ r: Math.hypot(p.x - cx, p.y - cy), deg: (Math.atan2(p.x - cx, cy - p.y) / RAD + 360) % 360, size: p.size })));
  const free = (deg, r, half) => !points.some((p) => Math.abs(p.r - r) < AWAY && Math.abs(p.deg - deg) * RAD * r < half + p.size + 2) && ![-1, -0.5, 0, 0.5, 1].some((k) => { const [x, y] = at(cx, cy, deg + k * half / r / RAD, r); return said.some((q) => Math.abs(q.x - x) < q.half + 8 && Math.abs(q.y - y) < 14); });
  const between = edges.slice(1).map((to, i) => ({ deg: (edges[i] + to) / 2, span: to - edges[i] })).sort((a, b) => Math.abs(a.deg - middle) - Math.abs(b.deg - middle)); const rings = [R - 12, Math.round(0.74 * R), Math.round(0.49 * R)];
  for (const seats of [between, [{ deg: middle, span: part.to - part.from }]]) for (const whole of [true, false]) for (const r of rings) for (const { deg, span } of seats) { const px = span * RAD * r; const text = partWord(part.kind, px); if (text && (!whole || text === (KIND_WORDS[part.kind] ?? 'Done')) && free(deg, r, wordPx(text) / 2)) return { text, deg, r }; }
  return null;
}

// What a ring name may not lie over: a line or a mark. x, y: its middle; half: half its width.
function groundOf({ spokes, cx, cy, R }) {
  const crosses = (x, y, half) => spokes.some((p) => { const deg = p.angle > 180 ? p.angle - 360 : p.angle; if (Math.abs(deg) >= 80) return false; const wide = 3 + (p.paths.some((q) => q.lane === 'work') && cy - y > bandOf('branch', R).in - 6 ? 10 : 0); const [a, b] = [y - 6, y + 6].map((v) => cx + (cy - v) * Math.tan(deg * RAD)); return Math.min(a, b) - wide < x + half && Math.max(a, b) + wide > x - half; });
  return { covers: (x, y, half) => crosses(x, y, half) || spokes.some((p) => p.points.some((q) => Math.abs(q.x - x) < half + q.size + 2 && Math.abs(q.y - y) < 6 + q.size)) };
}
// The seats of a ring name, the nearest to 12 o'clock first: up to 30 px beside it, up to 4% of R along its band, but never with an edge of a letter in the next band: a word in the wrong band says more than a missing one.
const SEATS = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30].flatMap((x) => [0, 0.02, 0.04].flatMap((y) => [x, -x].flatMap((dx) => [y, -y].map((dy) => ({ dx, dy, far: x + 300 * y }))))).sort((a, b) => a.far - b.far);
// Where the names of the four bands stand: [{ x, y, lines, ring, whole }]. A name moves aside before it leaves its number (whole: false); never nothing. into: "into dev", said when there is room.
function ringWords(lay, into = null) {
  const { cx, cy, R } = lay; const { covers } = groundOf(lay); const out = []; const taken = (x, y, half) => out.some((q) => q.lines.some((text, i) => Math.abs(q.x - x) < text.length * RINGCHAR / 2 + half + 1 && Math.abs(q.y + 12 * i - y) < 12)); const free = (x, y, text) => { const half = text.length * RINGCHAR / 2; return !taken(x, y, half) && !covers(x, y, half); };
  for (const ring of DIAL_RINGS.slice(0, 4)) {
    const y0 = cy - ring.word * R; const name = `${ring.n} ${ring.name}`; const ways = ring.id === 'merged' && into ? [[`${name} ${into}`], [name, into], [name]] : [[name]]; let seat = null; const band = bandOf(ring.id, R);
    // The highest and the lowest middle of n lines of 12 px that stay in the band; a band with less room takes its own middle.
    const within = (y, n) => { const [top, low] = [cy - band.out + 6, cy - band.in - 6 - 12 * (n - 1)]; return Math.round((top > low ? (top + low) / 2 : Math.max(top, Math.min(low, y))) * 10) / 10; }; const at = (n) => (q) => ({ x: cx + q.dx, y: within(y0 + q.dy * R, n) });
    for (const lines of ways) { const q = SEATS.map(at(lines.length)).find(({ x, y }) => lines.every((text, i) => free(x, y + 12 * i, text))); if (q) { seat = { ...q, lines, ring, whole: true }; break; } }
    if (!seat) { const beside = [0, 12, -12, 24, -24, 36, -36, 48, -48].map((dx) => cx + dx); const y = within(y0, 1); seat = { x: beside.find((x) => !taken(x, y, 4) && !covers(x, y, 4)) ?? beside.find((x) => !taken(x, y, 4)) ?? cx, y, lines: [String(ring.n)], ring, whole: false }; }
    out.push(seat);
  } return out;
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
  const zoom = opts.zoom ?? null; const row = new Map(rows.map((r) => [r.id, r])); const hue = opts.hue ?? (() => 0);
  const lay = dialLayout(rows, { width: opts.width, height: opts.height, now: view.now, by: zoom ? 'kind' : 'repo' }); const { cx, cy, R } = lay; const uid = `brb${++serial}`;
  const naOf = new Map((view.repos ?? []).map((q) => [q.name, q])); // the projects of the answer: what each has not, and what its deploy source is
  const wedge = ({ kind }) => { const k = KINDS.includes(kind) ? kind : 'other'; return `--w1:var(--bc-${k}-done);--w0:var(--bc-${k}-ahead)`; };
  const nameOf = (id) => DIAL_RINGS.find((q) => q.id === id).name;
  const point = (deg, r) => at(cx, cy, deg, r).join(' ');
  const slice = (from, to, r0, r1) => `${arc(from, to, r1)}L${point(to, r0)}A${r0} ${r0} 0 ${to - from > 180 ? 1 : 0} 0 ${point(from, r0)}Z`;
  const arc = (from, to, r, back = false) => `M${point(back ? to : from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} ${back ? 0 : 1} ${point(back ? from : to, r)}`;

  // Where the branch is, the largest thing on its line: a ring round a red square, an amber triangle, a dot that beats or a plain one. A check at the centre when it is done.
  const mark = (tone, n) => {
    const g = svg('g', { transform: `translate(${n.x} ${n.y})` }); g.dataset.g = tone; const r = n.size; const q = n.now && r >= 5 && ['bad', 'stuck', 'here'].includes(tone) ? r * 0.62 : r; g.append(svg('circle', { class: 'brhalo', r: r + 2 })); if (q < r) g.append(svg('circle', { class: 'brhole', r: r - 1 }));
    if (tone === 'done') { g.append(svg('circle', { r }), svg('path', { class: 'brcheck', d: `M${-r * 0.45} ${r * 0.05}L${-r * 0.1} ${r * 0.4}L${r * 0.5} ${-r * 0.35}` })); return g; }
    if (tone === 'good') { g.dataset.shape = 'passed'; g.append(svg('circle', { r })); return g; }
    if (tone === 'run') { g.append(svg('circle', { r }), svg('circle', { class: 'brcore', r: r * 0.4 })); return g; } // full with a light middle: not the plain dot, also without colour and motion
    if (tone === 'closed') { g.append(svg('path', { class: 'brcross', d: `M${-r * 0.7} ${-r * 0.7}L${r * 0.7} ${r * 0.7}M${r * 0.7} ${-r * 0.7}L${-r * 0.7} ${r * 0.7}` })); return g; }
    if (tone === 'bad') g.append(svg('rect', { x: -q * 0.88, y: -q * 0.88, width: q * 1.76, height: q * 1.76, rx: 1 }));
    else if (tone === 'stuck') g.append(svg('path', { d: `M0 ${-q}L${q * 0.92} ${q * 0.68}H${-q * 0.92}Z` }));
    else g.append(svg('circle', { r: q < r ? q * 0.8 : q }));
    return g;
  };
  // A run, or what stands where one was looked for. Nine marks, each with an outline of its own (with the bar of a push); the colour only says it again. Drawn as nodes of the line itself, so every style reaches them.
  const runMark = (q) => {
    const g = svg('g', { class: 'brtick', transform: `translate(${q.x} ${q.y})` }); const shape = q.shape; const bad = q.fold?.bad; g.dataset.shape = shape; const r = q.size; const w = Math.min(1.6, Math.max(0.7, r * 0.3)); const o = r - w / 2; const n = (v) => Math.round(v * 100) / 100; const ring = (radius, cls = 'brtickring') => svg('circle', { class: cls, r: n(radius), 'stroke-width': n(w) }); const lines = (d) => svg('path', { class: 'brtickline', d, 'stroke-width': n(w) });
    if (q.now) g.append(svg('circle', { class: 'brhalo', r: r + 2 })); else if (shape === 'stopped') g.append(svg('circle', { class: 'brhalo', r }));
    if (shape === 'passed') g.append(svg('circle', { class: 'brtickfill', r })); else if (shape === 'failed') g.append(svg('rect', { class: 'brtickfill', x: -r, y: -r, width: 2 * r, height: 2 * r }));
    else if (shape === 'running') g.append(svg('circle', { class: 'brtickfill', r }), svg('circle', { class: 'brcore', r: n(r * 0.45) })); else if (shape === 'partial') g.append(svg('path', { class: 'brtickring', d: `M0 ${n(-o)}L${n(o)} 0L0 ${n(o)}L${n(-o)} 0Z`, 'stroke-width': n(w) }));
    else if (shape === 'stopped') g.append(lines(`M${n(-o)} ${n(-o)}L${n(o)} ${n(o)}M${n(o)} ${n(-o)}L${n(-o)} ${n(o)}`)); else if (shape === 'norun') g.append(ring(o * 0.82), lines(`M${n(-o)} ${n(o)}L${n(o)} ${n(-o)}`));
    else if (shape === 'off') g.append(ring(o * 0.82), lines(`M${n(-o * 0.5)} 0L${n(o * 0.5)} 0`)); // T-0276: a ring with one level bar
    else if (shape === 'fold') g.append(ring(o), bad ? svg('rect', { class: 'brtickbad', x: n(-r * 0.52), y: n(-r * 0.52), width: n(r * 1.04), height: n(r * 1.04) }) : ring(r * 0.3)); else { g.append(ring(o)); if (r >= 5) g.append(words(0, 3, 'brask', '?')); }
    if (q.fold) g.dataset.fold = q.band; else if (q.run) g.dataset.run = q.run.key; if (q.old) g.dataset.old = '1'; if (bad) g.dataset.bad = '1';
    // A tick answers to the pointer and to the keys by itself; its place is larger than the mark, but never reaches into the next line.
    if (q.fold || q.run) { g.append(svg('circle', { class: 'brtickhit', r: n(Math.max(r, Math.min(4.5 * scaleOf(R), q.reach))) })); g.setAttribute('tabindex', '-1'); g.setAttribute('role', 'button'); } return g;
  };
  // Delta (T-0276): the mark of CI that is off says the reason the desk read; a cancelled run of such a project says it after its own word.
  const offTip = (q, r) => (q.band === 'ci' ? ciOffWords(r) : null);
  const tipOf = (q, r) => (q.fold ? foldTitle(q.band, q.count) : q.run ? runTitle(q.run, view.now) : q.shape === 'off' ? `${nameOf(q.band)}: ${offTip(q, r) ?? 'CI off'}` : `${nameOf(q.band)}: ${q.shape === 'norun' ? 'no run found' : q.word ?? { unread: 'not read' }[q.shape] ?? q.shape}${q.shape === 'unread' && r.cells?.[q.band]?.note ? `. ${r.cells[q.band].note}` : ''}${q.shape !== 'unread' && offTip(q, r) ? `. ${offTip(q, r)}` : ''}`);

  const box = el('div', 'brdial'); for (const [k, v] of [['cx', cx], ['cy', cy], ['r', lay.outer], ['fs', FS], ['fit', lay.fit], ['small', lay.small ? 1 : null]]) if (v != null) box.dataset[k] = String(v); const origins = originPlan(lay, rows, { zoom: Boolean(zoom) }); if (origins.any) box.dataset.origins = '1'; box.style.setProperty('width', `${lay.width}px`); box.style.setProperty('height', `${lay.height}px`);
  const sweep = el('div', 'brsweep'); for (const [k, v] of [['left', cx - R], ['top', cy - R], ['width', 2 * R], ['height', 2 * R]]) sweep.style.setProperty(k, `${v.toFixed(1)}px`);
  sweep.style.setProperty('--ph', `${-(Date.now() % 8000)}ms`);
  const n = (k) => rows.filter((r) => r.state === k).length; const art = svg('svg', { class: 'brdialsvg', width: lay.width, height: lay.height, role: 'img',
    'aria-label': `Branches as a git graph${zoom ? ` in ${zoom}` : ''}: ${['red', 'stuck', 'open', 'quiet', 'merged'].map((k) => `${n(k)} ${k}`).join(', ')}. The names around it are buttons.` });

  lay.sectors.forEach((s, i) => {
    // The outer band has the colour of the project; the categories are in the wedges.
    const own = hue(zoom ?? s.key); const g = svg('g', { class: 'brband', style: `--p:var(${tint(own)});transform-origin:${cx}px ${cy}px` }); g.dataset.sector = s.key;
    for (const q of s.parts) {
      const part = svg('g', { class: 'brpart' }); part.dataset.part = q.kind;
      part.append(svg('path', { class: 'brarea', d: slice(q.from, q.to, lay.hub, R) }), svg('path', { class: 'brrim', d: arc(q.from, q.to, R + BAND) })); g.append(part);
    }
    // The name runs along the band, never upside down, level where it can: it is said again on a long arc (bandSeats). A sector too short for it has a chip beside its branch.
    // One project chosen: the category word, once, in the middle.
    const rb = R + BAND; const label = zoom ? KIND_WORDS[s.key] ?? s.key : s.key; const mark = (deg, from, to, low) => { const id = `${uid}-${i}-${g.children.length}`; const line = svg('path', { id, class: 'brguide', d: arc(from, to, rb + (low ? 4.5 : -4.5), low) }); const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = label; const t = svg('text', { class: 'brbandname' }, p); t.dataset.deg = deg.toFixed(2); g.append(line, t); };
    if (zoom) { if ((s.to - s.from) * RAD * rb >= needOf(label)) { const middle = (s.from + s.to) / 2; mark(middle, s.from, s.to, middle > 90 && middle < 270); } }
    else for (const seat of bandSeats(s, R, label)) { const h = (needOf(label) / 2 + 5) / (rb * RAD); mark(seat.deg, seat.deg - h, seat.deg + h, seat.low); }
    art.append(g);
  });
  // What is done is filled, what is ahead has a trace of the colour; the mesh and the rings of the milestones lie over the wedges and under the lines.
  const fills = svg('g', { class: 'brwedges' }); for (const p of lay.spokes) {
    const g = svg('g', { style: wedge(p) }); g.dataset.wedge = p.id; if (row.get(p.id).pale) g.dataset.pale = '1'; if (endedOf(row.get(p.id))) g.dataset.ended = '1'; const gap = Math.min(0.25, (p.to - p.from) / 12);
    for (const [name, from, to] of [['done', p.m.trunk ? R : p.end, R], ['ahead', lay.hub, p.m.closed ? 0 : p.m.trunk ? R : p.end]]) if (to > from) { const w = svg('path', { class: 'brwedge', d: slice(p.from + gap, p.to - gap, from, to) }); w.dataset.part = name; g.append(w); } fills.append(g);
  }
  // The place that answers to the pointer is the whole wedge with its part of the band. Two of one sector meet in the middle of the gap between them, so there is no dead place.
  const reach = (p, i) => { const [a, b] = [lay.spokes[i - 1], lay.spokes[i + 1]]; return [a?.sector === p.sector ? (a.to + p.from) / 2 : p.from, b?.sector === p.sector ? (p.to + b.from) / 2 : p.to]; };
  const mesh = `${uid}-mesh`; art.append(fills, svg('pattern', { id: mesh, width: 40, height: 40, patternUnits: 'userSpaceOnUse' }, svg('path', { class: 'brmeshline', d: 'M.5 0V40M0 .5H40' })), svg('circle', { class: 'brmesh', cx, cy, r: R, fill: `url(#${mesh})` }));
  for (const { id } of DIAL_RINGS) { const c = svg('circle', { class: 'brmile', cx, cy, r: Math.round(bandOf(id, R).out * 10) / 10 }); c.dataset.ring = id; art.append(c); } // the outer edge of each band: here a branch comes in

  { const hits = drawOriginHits(document, origins); if (hits) art.append(hits); } // Delta 2026-12-29 (T-0392): the title of each segment; before the lines, so a lead line still wins
  const names = el('div', 'brnames');
  for (const [i, p] of lay.spokes.entries()) {
    const r = row.get(p.id); const running = p.d.sign === 'run';
    const g = svg('g', { class: 'brspoke', style: `--t:var(${catColour(p.kind)})` }); g.dataset.spoke = p.id; g.dataset.here = p.d.done ? 'done' : p.d.ring ?? 'base'; if (p.d.done) g.dataset.done = '1'; g.dataset.state = r.state; { const ended = endedOf(r); if (ended) g.dataset.ended = ended; } if (r.pale) g.dataset.pale = '1'; if (opts.open === p.id) g.dataset.open = '1'; // Delta 2026-12-30 (T-0397): a finished row is drawn pale
    if (p.wide) g.dataset.wide = '1'; g.append(svg('path', { class: 'brglow', d: slice(p.from, p.to, lay.hub, R) }));
    for (const q of p.paths) { const way = q.cls === 'brway'; const l = svg('path', { class: `${q.cls}${way && opts.animate?.(r) && !running ? ' brgrow' : ''}`, d: q.d, pathLength: way ? '1' : null }); if (q.lane) l.dataset.lane = q.lane; g.append(l); }
    if (['bad', 'stuck'].includes(p.d.sign)) { const l = svg('path', { class: 'brstate', d: arc(p.from + 0.15, p.to - 0.15, R + 5) }); l.dataset.tone = p.d.sign; g.append(l); }
    g.append(svg('path', { class: 'brlead', d: `M${p.line[0].join(' ')}L${p.line[1].join(' ')}` }));
    const ticks = [];
    for (const q of p.points) {
      const { tone } = q; const step = q.lane === 'work'; const count = q.size >= 6 && q.n > 1 && !q.now ? q.n : null;
      if (tone === 'run' || q.state === 'running' || q.shape === 'running') g.append(svg('circle', { class: 'brpulse', cx: q.x, cy: q.y, r: q.size + 3, style: q.shape || tone === 'run' ? null : `fill:var(${STEP_ROLES[q.role]?.colour ?? '--text-muted'})` }));
      if (q.shape) q.reach = (p.to - p.from) * RAD * q.r / 2; const m = q.shape ? runMark(q) : tone ? mark(tone, q) : drawPoint(document, { x: q.x, y: q.y, r: q.size * 7 / reachOf(count ? 'group' : q.kind), kind: count ? 'group' : q.kind, role: step ? (Object.hasOwn(STEP_ROLES, q.role ?? '') ? q.role : '?') : undefined, result: q.result, state: q.state, letter: true, count });
      for (const t of m.querySelectorAll('text')) if (t.getAttribute('font-size')) t.style.setProperty('font-size', `${t.getAttribute('font-size')}px`); // stronger than the size of the words in the drawing
      const tip = q.shape ? tipOf(q, r) : q.now && !p.d.done ? p.mk?.tip : null; if (q.shape && (q.run || q.fold)) m.setAttribute('aria-label', tip); if (tip) { const title = svg('title'); title.textContent = tip; m.append(title); if (q.kind === 'gate') { m.setAttribute('role', 'img'); m.setAttribute('aria-label', [p.mk.word, tip].filter(Boolean).join(': ')); } }
      for (const [k, v] of [['kind', q.kind], ['lane', q.lane], ['i', q.i], ['n', q.n], ['node', q.stage], ['now', q.now && '1'], ]) if (v != null && v !== false) m.dataset[k] = String(v); if (q.run || q.fold) ticks.push(m); else g.append(m);
    }
    for (const q of p.bars) { const l = svg('path', { class: 'brpush', d: q.d }); l.dataset.shape = 'older'; l.dataset.node = q.band; const title = svg('title'); title.textContent = `older commit ${q.sha8}`; l.append(title); g.append(l); }
    if (opts.moved?.has(p.id)) { const q = p.points.find((x) => x.now); const [x0, y0] = at(cx, cy, p.angle, R); if (q) g.append(svg('circle', { class: 'brmove', cx: q.x, cy: q.y, r: 5, style: `--dx:${(x0 - q.x).toFixed(1)}px;--dy:${(y0 - q.y).toFixed(1)}px` })); }
    for (const [name, d] of [['wedge', slice(...reach(p, i), p.base, lay.outer)], ['lead', `M${p.line[0].join(' ')}L${p.line[1].join(' ')}`]]) { const h = svg('path', { class: 'brhit', d }); h.dataset.hit = name; g.append(h); }
    g.append(...ticks); art.append(g);

    const left = p.side < 0; const b = el('button', 'brbranch'); b.setAttribute('type', 'button'); b.dataset.row = p.id; b.dataset.key = `b:${p.id}`; b.dataset.state = r.state; if (endedOf(r)) b.dataset.ended = endedOf(r); if (left) b.dataset.left = '1'; if (r.pale) b.dataset.pale = '1'; if (opts.open === p.id) b.dataset.open = '1';
    // left and top: the point where its line ends; the css puts the name beside it, on the left half with its end there.
    for (const [k, v] of [['left', `${p.name.x}px`], ['top', `${p.name.y}px`], ['max-width', `${Math.floor(p.name.room)}px`]]) b.style.setProperty(k, v);
    b.title = origins.any && !p.m?.trunk ? `${r.branch}\n${tipWords(r)}` : r.branch; b.setAttribute('aria-expanded', String(opts.open === p.id)); b.setAttribute('aria-label', [r.branch, p.repo, p.kind, r.state === 'gone' ? whenWords(r) : r.doneAt != null && isComplete(r) ? doneInto(r, view.now) : sentenceOf(r, view.now).text, r.runs && p.says.map((q) => q.text).join(''), lacksShots(r) ? shotWords(r.shots) : null, wordsFor(r, { any: origins.any, trunk: Boolean(p.m?.trunk) })].filter(Boolean).join(', '));
    // The whole name in its lines; the camera, the alarm word or the date beside the last one, on the left half before the first one.
    const name = el('span', 'brname'); p.name.lines.forEach(([pale, strong], i) => { if (i) name.append(el('br')); const l = el('span', 'brline'); if (pale) l.append(el('span', 'brpre', pale)); if (strong) l.append(el('span', '', strong)); name.append(l); });
    const more = []; let cam = null; if (lacksShots(r)) { const c = el('span', 'brcam'); c.title = shotWords(r.shots); c.append(svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z' }), svg('circle', { cx: 12, cy: 13, r: 3 }))); cam = c; }
    const two = p.name.own === 2 ? halves(p.says) : null; const say = el('span', 'brsay'); more.push(say); for (const [i, q] of p.says.entries()) { const e = el('span', q.tone ? '' : 'bralarm'); if (q.tone) say.dataset[q.tone] = '1'; else e.dataset.tone = q.bad ? 'bad' : 'stuck'; if (two && i) say.append(el('br')); if (two && p.says.length === 1) e.append(two[0], el('br'), two[1]); else e.textContent = q.text; say.append(e); }
    const text = el('span', 'brtext'); const own = p.name.own ? [el('br')] : []; text.append(...(left ? [...(cam ? [cam] : []), ...more, ...own, name] : [name, ...own, ...(cam ? [cam] : []), ...more])); b.dataset.lines = String(p.name.lines.length + p.name.own); b.style.setProperty('height', `${p.name.height}px`);
    b.append(kindMark(document, p.kind, catColour(p.kind)), text);
    if (p.chip) { const chip = el('span', 'brrepochip', p.sector); chip.setAttribute('style', `--p:var(${tint(hue(p.sector))})`); chip.setAttribute('aria-hidden', 'true'); b.prepend(chip); } // the whole name of a project whose arc is too short for it, next to the circle on both halves
    names.append(b);
  }
  { const ring = drawOrigins(document, lay, rows, origins); if (ring) art.append(ring); } // the outer ring: nothing inside the rim moves
  // The rings: a number and a name at 12 o'clock, with an arrow from each to the next one inward.
  const said = [];
  const put = (x, y, lines, ring) => {
    const t = svg('text', { x, y: y + 4, class: 'brringname' }); t.dataset.ring = ring.id; if (lines.length === 1) t.textContent = lines[0]; else lines.forEach((text, i) => { const l = svg('tspan', i ? { x, dy: 12 } : { x }); l.textContent = i ? ` ${text}` : text; t.append(l); });
    lines.forEach((text, i) => said.push({ x, y: y + 12 * i, half: text.length * RINGCHAR / 2 })); const title = svg('title'); title.textContent = ring.tip; art.append(svg('g', { class: 'brringword' }, title, t));
  };
  const into = zoom ? `into ${naOf.get(zoom)?.na?.includes('dev') ? 'main' : 'dev'}` : null; // of one project the dial can say where its branches are merged into
  for (const { x, y, lines, ring } of ringWords(lay, into)) put(x, y, lines, ring); const { covers } = groundOf(lay);
  for (const id of ['proof', 'ci', 'merged', 'live']) { const y = cy - bandOf(id, R).out - (id === 'live' ? 7 : 2); /* above the edge of the centre, not under it */ if (!said.some((q) => Math.abs(q.x - cx) < q.half + 6 && Math.abs(q.y - y) < 9) && !covers(cx, y, 5)) art.append(svg('path', { class: 'brinward', d: `M${cx - 4.5} ${(y - 2).toFixed(1)}L${cx} ${(y + 2.5).toFixed(1)}L${cx + 4.5} ${(y - 2).toFixed(1)}` })); }
  // One project chosen: its band says the categories. All projects: each category part says its word once, near the rim or further in, where no point of it and no ring name lies.
  // It stands between two lines where it can; over a line only when nothing else has room, so it comes after the lines.
  if (!zoom) { const all = svg('g', { class: 'brcatwords' }); for (const s of lay.sectors) for (const q of s.parts) { const w = seatWord(lay, s, q, said); if (!w) continue; const low = w.deg > 90 && w.deg < 270; const half = wordPx(w.text) / 2 / w.r / RAD + 2; const id = `${uid}-w${all.children.length}`;
    const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = w.text; const t = svg('text', { class: 'brcatword' }, p); for (const [k, v] of [['word', q.kind], ['of', s.key], ['deg', w.deg.toFixed(2)], ['r', w.r]]) t.dataset[k] = String(v); all.append(svg('g', {}, svg('path', { id, class: 'brguide', d: arc(w.deg - half, w.deg + half, w.r + (low ? 4 : -4), low) }), t)); } art.append(all); }
  // The centre: deployed. Its edge is dashed where a project has no server to deploy to; the title of each part says where that project is live.
  const over = lay.spokes.filter((p) => p.d.done).length; const lines = [`5 ${nameOf('live')}`, over ? `${over} done` : null, zoom ? 'Show all' : null].filter(Boolean); const first = cy + 5 - (lines.length - 1) * 7.5;
  const hub = svg('g', { class: 'brhub' }, svg('circle', { cx, cy, r: lay.hub })); hub.dataset.hub = '1';
  for (const q of lay.sectors) {
    const repo = naOf.get(zoom ?? q.key); if (!repo) continue; const none = repo.na?.includes('deployed') === true; const [from, to] = lay.sectors.length > 1 ? [q.from, q.to] : [0.01, 359.99]; const edge = svg('g', { class: 'brhubedge' }); if (none) edge.dataset.none = '1'; const title = svg('title');
    title.textContent = `${repo.name}: ${none ? 'no server: merged is done' : /folder/.test(repo.read?.deploy?.source ?? '') || repo.na?.includes('dev') ? 'live copy' : 'on the dev server'}`; edge.append(title, ...(none ? [svg('path', { class: 'brhubgap', d: arc(from, to, lay.hub) })] : []), svg('path', { class: 'brhubline', d: arc(from, to, lay.hub) })); hub.append(edge);
  }
  lines.forEach((text, i) => { const t = words(cx, first + i * 16, i ? `brhubsub${text === 'Show all' ? '' : ' brhubdone'}` : `brringname${lay.hub < 60 ? '' : ' brhubname'}`, text); if (i) { hub.append(t); return; } t.dataset.ring = 'live'; const title = svg('title'); title.textContent = DIAL_RINGS.at(-1).tip; hub.append(svg('g', { class: 'brringword' }, title, t)); }); if (zoom) hub.dataset.back = '1';
  // One project chosen: its name stands over the number, when it fits inside the circle (the first text of the hub stays "5 Deployed").
  if (zoom) { const y = first - 17; const room = 2 * Math.sqrt(Math.max(0, lay.hub * lay.hub - (cy - y + 10) ** 2)) - 8; if (zoom.length * NAME_CHAR <= room) hub.append(words(cx, y, 'brhubrepo', zoom)); }
  art.append(hub);
  box.append(sweep, art, names); return box;
}
