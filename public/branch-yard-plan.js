// Delta 2026-12-23 (T-0208 3D): the plan of the rail yard, the third view of the Branches page: where everything stands, and how each branch looks.
// Owner 12-22: "redo teh dev desk branxh as more 3d and more understndable". Pure: no DOM. What a branch IS comes from branch-progress.js; nothing is decided here.
//
// The camera: a point x along the track, d away from the reader, z up stands on the screen at origin + [x + ax * d, -ay * d - az * z].
// Each row has its own step and its own origin: the front left corner of the top face of its step (x 0, d 0, z 0).
import { groupsOf } from './branch-lanes.js';
import { markerOf, milestonesOf, sentenceOf, STEPS } from './branch-progress.js';

export const CAMERA = Object.freeze({ ax: 0.40, ay: 0.342, az: 0.940, scale: 0.7906, azimuth: 90, elevation: 20 }); // scale, azimuth, elevation: the same camera in the words of the kit
export const AT = Object.freeze({ build: .07, pr: .29, ci: .51, merged: .75, live: .92 }); // the stations, as shares of the track length L
const stepOf = (riser) => Object.freeze({ depth: 64, riser, pitch: CAMERA.ay * 64 + CAMERA.az * riser }); // pitch: px from one row to the next
export const STEP = stepOf(19); // a wide view: 39.75 px a row
// Sizes in px. x, w: along the track; dep: [from, to] in depth; z: where it stands; h: height. A part with `gap` stands that far after the one before it.
export const PART = Object.freeze({
  step: { x: -8, over: 8 }, hall: { before: 46 }, // the step goes from x to L + over; the hall floor starts `before` the station Merged
  buffer: { x: -6, w: 6, dep: [16, 44], z: 0, h: 12 }, beam: { dep: [20, 40], z: 0, h: 6 }, rails: { dep: [24, 36] }, sleeper: { every: 16, dep: [16, 44] },
  carriage: { w: 60, dep: [14, 46], z: 6, h: 18 }, // 18, not 19: with 19 its roof is over the 38.6 px that the row has
  gate: { gap: 12, w: 6, dep: [6, 58], z: 0, h: 20 }, post: { gap: 22, w: 3, dep: [2, 5], z: 0, h: 10 }, head: { w: 18, dep: [1, 7], z: 10, h: 19, lens: 12 }, word: { gap: 16 },
  early: { w: 44 }, skipped: { w: 36 }, unread: { w: 36, dep: [16, 44] }, closed: { gap: 56 }, // closed: the second buffer stop, after the carriage and clear of the lamp
  board: { dep: [61, 64], z: 30, h: 20, pad: 18 }, wall: { dep: [61, 64], z: 0, h: 26 },
});
export const HEAD = 54; export const FOLDED = 30; export const GAP = 16; // the head of a platform with its boards; the line of a folded one; the free space after each
const TOP = 12; const LEFT = 12; const TO_TRACK = 14; const END = 50; // END: from the end of the track to the edge, with the right side of the step
const SHORTEST = 812; // fits beside an open window at 1920 (a view of 1308); a shorter track has no room for the lamp of a branch in use; the yard then stays this wide and pans
const MODES = { wide: { label: 420, cap: 16, step: STEP }, narrow: { label: 300, cap: 10, step: stepOf(26) } }; // narrow: labels of up to three lines
const NARROW = 1500; const LEAST = 4; // LEAST: rows on one platform, however low the view is

const LAMP = { bad: 'red', stuck: 'amber', check: 'green', run: 'ring', closed: 'off' }; const SHUT = new Set(['bad', 'stuck', 'closed']); const MARKS = new Set(['early', 'skipped', 'unread']);

// How one branch looks. x, laid, gate.x and marks[].x are shares of L and all mean the middle of a station; placesOf adds the px between the parts.
//   x: the carriage (null on a base branch);  laid: how far the beam goes;  between: half way to the next station;  ends: closed, nothing after it
//   gate: null | { x };  lamp: null | 'red' | 'amber' | 'green' | 'ring' (runs) | 'off' (closed) | 'ask' (not read);  word: what a person does next, or null
//   marks: [{ id, kind: 'early' | 'skipped' | 'unread', x }];  base: a base branch: two rail lines, nothing else;  tone: 'hi' | 'pale' (quiet) | 'faint' (not read);  key: the same for rows that look the same
// The lamp is the sign of the marker. The label shows the sign of the sentence; the two are not made equal here.
const looksOf = (row, m, mk, say) => {
  const dark = say.tone === 'unknown'; const tone = dark ? 'faint' : row.pale || row.state === 'quiet' ? 'pale' : 'hi';
  const out = m.trunk ? { x: null, laid: 0, between: false, ends: false, gate: null, lamp: null, word: null, marks: [], base: true, tone } : (() => {
    const x = mk.between ? (AT[mk.at] + AT[mk.next]) / 2 : AT[mk.at];
    return { x, laid: x, between: mk.between, ends: m.closed, gate: SHUT.has(mk.sign) ? { x } : null, lamp: LAMP[mk.sign] ?? (dark ? 'ask' : null), word: mk.word, marks: m.list.filter((q) => MARKS.has(q.state)).map((q) => ({ id: q.id, kind: q.state, x: AT[q.id] })), base: false, tone };
  })();
  return { ...out, key: JSON.stringify([out.x, out.ends, Boolean(out.gate), out.lamp, out.word, out.base, tone, ...out.marks.map((q) => `${q.id} ${q.kind}`)]) };
};
export const trackState = (row, now = Date.now()) => looksOf(row, milestonesOf(row, now), markerOf(row, now), sentenceOf(row, now));

// The same in px from the start of the track. x: the middle of the carriage; laid: the end of the beam, under its right side; gate: its left side; lamp: the middle of its head; word: its left side; end: where the track ends.
export function placesOf(state, L) {
  if (state.base) return { x: null, laid: 0, gate: null, lamp: null, word: null, end: L };
  const x = Math.round(L * state.x); const side = x + PART.carriage.w / 2; const gate = side + PART.gate.gap; const lamp = gate + PART.post.gap; const word = lamp + PART.head.w / 2 + PART.word.gap;
  return { x, laid: side, gate: state.gate ? gate : null, lamp: state.lamp ? lamp : null, word: state.lamp ? word : null, end: state.ends ? side + PART.closed.gap : L };
}

// The word says what to do, so it stands right after its lamp and wins: an early piece or a cover that it would lie on is not drawn on that row. The label and the card still tell it.
const LETTER = 7.2; const CLEAR = 8; // px: a letter of the word, and the free space on both sides
const wordWins = (state, px, L) => {
  if (!state.word || px.word == null) return state; const from = px.word - CLEAR; const to = px.word + state.word.length * LETTER + CLEAR;
  const covered = (q) => { if (q.kind === 'skipped') return false; const { w, dep: [near, far] = PART.beam.dep } = PART[q.kind]; const x = L * q.x; return x - w / 2 + CAMERA.ax * near < to && x + w / 2 + CAMERA.ax * far > from; };
  const marks = state.marks.filter((q) => !covered(q)); return marks.length === state.marks.length ? state : { ...state, marks, key: `${state.key} ${marks.map((q) => q.id)}` };
};

// Equal parts of at most `cap` rows: [[from, to), ...].
function partsOf(n, cap) { const many = Math.ceil(n / cap); const out = []; for (let i = 0, from = 0; i < many; i++) { const to = from + Math.floor(n / many) + (i < n % many ? 1 : 0); out.push([from, to]); from = to; } return out; }
const byProject = (rows) => { const out = []; for (const row of rows) { if (out.at(-1)?.label !== row.repo) out.push({ id: row.repo, label: row.repo, tip: null, rows: [] }); out.at(-1).rows.push(row); } return out; };

// rows: as drawDial and drawLanes take them. width, height: of the scroller. folded: the Set of the folded group ids (only by action, as in Stages). finished: the number of "Finished n", handed through.
// narrow: allow the form for a view under 1500 px (the second step of the 3D view); without it such a view has the wide form with a shorter track.
// Gives { width, height, L, X0, mode, cap, step, stations: [{ id, name, x (on the screen), at (px on the track) }], counts: { branches, red, amber, finished }: red and amber are lenses, a base branch has none,
//   platforms: [{ id (its own), key (of its group), label, tip, count (of the whole group), part: null | [from, to, of], folds (its head is a button), folded, top, height, has: [station ids], here: { station id: carriages that stand there },
//     tracks: [{ id, row, n, origin: [x, y], label: { left, top, width, height }, state, px, say, mark }] }] }
// n: the number on the carriage, from 1 in its group. label: also the band of the row for the mouse: it ends at the front edge of the step, so the carriage stands in its middle.
// width can be over the width of the view: then it pans.
export function yardLayout(rows, { width = 1886, height = 900, now = Date.now(), groupBy = 'action', folded = new Set(), finished = null, narrow = false } = {}) {
  const mode = narrow && width < NARROW ? 'narrow' : 'wide'; const { label, step, cap: most } = MODES[mode]; const { pitch, riser } = step; const X0 = LEFT + label + TO_TRACK; const L = Math.max(SHORTEST, Math.round(width) - X0 - END);
  const cap = Math.max(LEAST, Math.min(most, Math.floor((height - HEAD - GAP) / pitch))); const byAction = groupBy === 'action'; const groups = byAction ? groupsOf(rows, now) : byProject(rows);
  const counts = { branches: 0, red: 0, amber: 0, finished }; const platforms = []; const round = (v) => Math.round(v * 100) / 100; let top = TOP;
  const add = (g, more, high) => { platforms.push({ key: g.id, label: g.label, tip: g.tip, count: g.rows.length, folds: byAction, top: round(top), height: round(high), ...more }); top += high + GAP; };
  for (const g of groups) {
    const all = g.rows.map((row, i) => { const m = milestonesOf(row, now); const mark = markerOf(row, now); const say = sentenceOf(row, now); const looks = looksOf(row, m, mark, say); const px = placesOf(looks, L); const state = wordWins(looks, px, L); if (state.lamp in counts) counts[state.lamp]++; return { m, track: { id: row.id, row, n: i + 1, state, px, say, mark } }; }); counts.branches += all.length;
    if (byAction && folded.has(g.id)) { add(g, { id: g.id, part: null, folded: true, has: [], here: {}, tracks: [] }, FOLDED); continue; }
    const parts = partsOf(all.length, cap); parts.forEach(([from, to], p) => {
      const mine = all.slice(from, to); const own = new Set(mine.flatMap(({ m }) => m.list.map((q) => q.id))); const here = {}; for (const { track: t } of mine) if (t.mark.at && !t.mark.between) here[t.mark.at] = (here[t.mark.at] ?? 0) + 1;
      const tracks = mine.map(({ track }, i) => { const y = top + HEAD + (i + 1) * pitch - CAMERA.az * riser; return { ...track, origin: [X0, round(y)], label: { left: LEFT, top: round(y - pitch), width: label, height: pitch } }; });
      add(g, { id: p ? `${g.id}:${p + 1}` : g.id, part: parts.length > 1 ? [from + 1, to, all.length] : null, folded: false, has: Object.keys(AT).filter((id) => own.has(id) || id === 'merged' || id === 'live'), here, tracks }, HEAD + mine.length * pitch);
    });
  }
  return { width: X0 + L + END, height: round(top), L, X0, mode, cap, step, stations: Object.entries(AT).map(([id, share]) => ({ id, name: STEPS[id].name, x: X0 + L * share, at: L * share })), counts, platforms };
}
