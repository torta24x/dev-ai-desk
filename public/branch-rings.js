// Delta 2026-12-24 (T-0235): the geometry of the turned circle. Owner 12-24: "we start off with the feature branch on top, and as we move towards center, we're
// progressing towards deploying to [the server]. So the center part would be, let's say, deployed. Before that would be dev". A branch starts at the rim (R) and moves in.
// Pure: no DOM, no imports. All lengths are px, all shares are parts of R. The one place that knows how far in a stage stands; branch-dial.js draws it.
//   along a band, from its inner edge outward:  [gate mark, Local proof only]  [seat: the marker]  [the ticks of the runs, the newest first]  outer edge

export const DIAL_RINGS = Object.freeze([
  { id: 'branch', n: 1, name: 'Feature branch', from: 1, to: 0.86, word: 0.93, tip: 'The branch starts here: its commits' },
  { id: 'proof', n: 2, name: 'Local proof', from: 0.86, to: 0.62, word: 0.74, tip: 'The checks on our own server, one mark for each run' },
  { id: 'ci', n: 3, name: 'GitHub CI', from: 0.62, to: 0.36, word: 0.49, tip: 'The automatic tests on GitHub, one mark for each attempt' },
  { id: 'merged', n: 4, name: 'Merged', from: 0.36, to: 0.2, word: 0.345, tip: 'In the branch all work is merged into, not deployed yet' },
  { id: 'live', n: 5, name: 'Deployed', from: 0.2, to: 0, word: 0, tip: 'On the copy that people use' },
].map(Object.freeze));
const ringBy = (id) => DIAL_RINGS.find((q) => q.id === id);

const LEAST = 240; const DISC = 48; // the smallest circle with marks of the full size; the smallest centre
const SEAT = 8; const PITCH = 9; const WIDE = 16; const GATE = 14; const ROOM = 10; const FREE = 2.5; // inner edge to the marker; tick to tick, at least and at most; the gate zone; what the marker takes of a band; between the marker and the first tick
export const HERE = 7; const TICK = 3; const BIG = 5.5; const OLD = 2 / 3; // half: the marker, a tick at least and at most; a run of an older commit, as a part of that
export const THIN = 2.5; // half a tick: under it a band shows two marks at most
export const GUARD = 5.6; export const CLEAR = 6.6; // between two lines beside each other: at the inner edge of GitHub CI at least; where a mark further in has room

// Beside two open windows the circle may be smaller than LEAST: then all these lengths shrink with it, so a band holds the same number of marks.
export const scaleOf = (R) => Math.min(1, R / LEAST);
export const discOf = (R) => Math.max(DISC, 0.2 * R);
export function bandOf(id, R) { const q = ringBy(id); return { out: id === 'live' ? discOf(R) : q.from * R, in: id === 'merged' ? discOf(R) : q.to * R }; }
// The seat of a band: where a branch that stands there has its marker.
export function seatOf(id, R) { const k = scaleOf(R); if (id === 'live') return discOf(R); if (id === 'merged') return Math.max(0.28 * R, discOf(R) + 4); return bandOf(id, R).in + (SEAT + (id === 'proof' ? GATE : 0)) * k; }
export const gateOf = (R) => bandOf('proof', R).in + GATE / 2 * scaleOf(R); // the pull request, between Local proof and GitHub CI
// What the ticks of a band may use of it, and so many of them fit. Never under 3.
const usable = (id, R) => { const b = bandOf(id, R); return (b.out - b.in) / scaleOf(R) - SEAT - ROOM - (id === 'proof' ? GATE : 0); };
export const roomOf = (id, R) => Math.max(3, Math.floor(usable(id, R) / PITCH + 1e-9));
// The marks grow with the room (the Lead, 12-24, after the first look): n marks in a band stand `pitch` apart and are `half` large, so that one or two runs are plain to see.
export function sizeOf(id, R, n) { const k = scaleOf(R); const pitch = Math.max(PITCH, Math.min(WIDE, usable(id, R) / Math.max(1, n))); return { pitch: pitch * k, half: Math.max(TICK, Math.min(BIG, pitch * 0.38)) * k }; }
// Place i in a band, 0 = the seat. marker: a marker of the full size stands there.
export const slotOf = (id, R, i, { pitch, half }, marker = false) => seatOf(id, R) + (i ? (marker ? (HERE + FREE) * scaleOf(R) + half : pitch) + pitch * (i - 1) : 0);
// Half a mark that stays inside its own wedge (span in rad) at the radius r.
export const fitAt = (span, r, cap) => Math.max(1, Math.min(cap, (span * r - 1) / 2));
export const isDense = (id, R, span) => (span * bandOf(id, R).in - 1) / 2 < THIN;

// gap: the smallest angle between two lines beside each other, in rad.
export const holdsLines = (R, gap, least = GUARD) => gap * 0.36 * R >= least - 1e-9;
// A branch that is merged and waits for the deploy: in the middle of its band when there is room, else at its outer edge.
export const waitAt = (R, gap) => (gap * 0.28 * R >= CLEAR ? seatOf('merged', R) : Math.max(0.36 * R - 5 * scaleOf(R), discOf(R) + 4)); // on the smallest circles the centre takes most of this band
// The check of a done branch, just outside the centre; null: no room, its green line runs into the green edge.
export const endAt = (R, gap) => { const r = discOf(R) + 5; return gap * r >= CLEAR ? r : null; };

// The ticks of one band. runs: oldest first, the newest last (Run of GET /api/branches). more: { n, bad }, runs the answer left out. lone: the seat is taken by a mark that is
// no run, 'marker' or 'mark'; now: the newest run is the marker. Gives { dense, size: of sizeOf, marks: [{ r, size, shape, run, old, now, fold: null | { bad } }] from the seat outward, bar: r | null }: the bar is the push,
// between the runs of this commit and those of older ones. No run is dropped without a word: what does not fit is in the fold.
export function ticksOf(id, runs, { R, span, more = { n: 0, bad: 0 }, lone = null, now = false }) {
  const k = scaleOf(R); const newest = [...runs].reverse(); const list = [...newest.filter((q) => q.head !== false), ...newest.filter((q) => q.head === false)]; /* first the runs of this commit, whenever those of an older one ended */ const first = lone ? 1 : 0; const marks = []; const dense = list.length > 0 && isDense(id, R, span); const most = roomOf(id, R); const over = !dense && (list.length > most || more.n > 0);
  const n = dense ? 2 : over ? Math.min(most, list.length + 1) : list.length; const size = sizeOf(id, R, n + (lone === 'mark' ? 1 : 0)); if (!list.length && !more.n) return { dense, size, marks, bar: null };
  // A square has corners: with less of the wedge it stays clear of the one beside it at every angle.
  const put = (shape, cap, extra) => { const r = slotOf(id, R, first + marks.length, size, now || lone === 'marker'); marks.push({ r, size: fitAt(shape === 'failed' ? span * 0.8 : span, r, cap), shape, run: null, old: false, now: false, fold: null, ...extra }); };
  const tick = (run, extra) => { const old = run.head === false; const mine = now && !old && run === list[0]; put(run.result, mine ? HERE * k : size.half * (old ? OLD : 1), { run, old, now: mine, ...extra }); };
  const bad = (l) => l.some((q) => q.result === 'failed');
  if (dense) {
    const all = { bad: bad(list) || more.bad > 0 }; tick(list[0], { fold: all }); const red = list.slice(1).find((q) => q.head !== false && q.result === 'failed'); if (red) tick(red); else if (more.bad > 0) put('failed', size.half, { fold: all, old: list[0].head === false }); // it failed among the runs that the answer only counts
  } else {
    const shown = over ? list.slice(0, most - 1) : list; for (const q of shown) tick(q);
    if (over) put('fold', size.half + k, { fold: { bad: bad(list.slice(shown.length)) || more.bad > 0 } });
  }
  const at = marks.findIndex((q) => q.old); const outer = marks[at]; const before = marks[at - 1] ?? null; // from edge to edge: the marker is larger than a tick
  return { dense, size, marks, bar: at < 0 ? null : before ? (before.r + before.size + outer.r - outer.size) / 2 : outer.r - outer.size - (lone ? 1.5 : 2.5) * k };
}
