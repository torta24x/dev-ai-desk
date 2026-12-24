// Shared by the tests of the 3D view, BRN-T50 to BRN-T59 (T-0208 3D). No test in here.
// yardRows(n): made-up branches for a full page, n = 5, 19, 25, 30 or 90. The 19 are shaped like the unfinished rows of the desk on 2026-12-22
// (14 need action, 4 are being built, 1 is in use): 11 stand at CI tests, 1 half way to Merged, 1 at Pull request, 1 is a base branch.
// yardKinds(): one row of every kind that the desk's own rules can make (brn-every.mjs), about 60 thousand rows sorted by what a person can tell apart.
import { ciLess, markerOf, milestonesOf, sentenceOf } from '../public/branch-progress.js';
import { everyBranch, NOW as EVERY_NOW, rowFor } from './brn-every.mjs';
import { H, make, NOW } from './brn-shapes.mjs';

export { EVERY_NOW, NOW };
const cell = (s, tone, word = s, h = 2) => ({ s, tone, word, at: NOW - h * H, note: `note ${word}` });
const built = (n = 3) => cell('commits', 'good', `${n} commits`, 18); const pushed = cell('pushed', 'good', 'pushed', 10); const behind = (n) => cell('behind', 'run', `${n} unpushed`, 4); const pr = (n) => cell('open', 'good', `#${n}`, 9);
const red = (h) => cell('red', 'bad', 'red', h); const green = cell('green', 'good', 'green', 3); const cancelled = cell('cancelled', 'info', 'cancelled', 23); const live = cell('live', 'good', 'live', 5); const merged = cell('merged', 'good', 'merged', 30);
const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
const row = (repo, branch, state, cells, more = {}) => make(repo, branch, state, cells, null, more);
const pull = (n) => ({ pr: { number: n } });

const ACTION = [ // in the order of the picture; "group by" may sort them another way
  () => row('library', 'work/2026-12-22-words-of-refusal', 'stuck', { local: built(), pushed, pr: pr(341), ci: cell('none', 'info', 'no run'), review: cell('changes', 'bad', 'changes') }, pull(341)),
  () => row('library', 'work/t-0901-p5', 'red', { local: built(), pushed: behind(2), pr: pr(342), ci: red(25) }, pull(342)),
  () => row('library', 'work/2026-12-21-a-process-of-testing', 'stuck', { local: built(), pushed, pr: pr(330), ci: green }, pull(330)),
  () => row('library', 'work/t-0901-p6', 'red', { local: built(), pushed: behind(3), pr: pr(343), ci: red(22) }, pull(343)),
  () => row('library', 'work/t-0901-p7', 'red', { local: built(), pushed: behind(6), pr: pr(344), ci: red(21) }, pull(344)),
  () => row('library', 'work/t-0901-p8', 'red', { local: built(), pushed: behind(9), pr: pr(345), ci: red(21) }, pull(345)),
  () => row('library', 'work/2026-12-21-hooks-of-the-reading-room', 'red', { local: built(), pushed, pr: pr(346), ci: red(20) }, pull(346)),
  () => row('library', 'work/trial-1', 'red', { local: built(), pushed, pr: pr(347), ci: red(22) }, pull(347)),
  ...['s3-deps', 's0-guard', 's1-docs', 's2-exports'].map((s, i) => () => row('library', `work/t0905-${s}`, 'stuck', { local: built(), pushed, pr: pr(348 + i), ci: cancelled }, pull(348 + i))),
  () => row('library', 'work/trial-2', 'stuck', { local: built(5), pushed: behind(5) }),
  () => row('shelf', 'main', 'open', { local: cell('trunk', 'good', 'trunk'), pushed: behind(27), main: cell('trunk', 'good', 'trunk') }),
];
const BUILDING = (i) => row(i % 2 ? 'shelf' : 'library', ['feature/2026-12-22-t0908-clarity-of-the-shelves', 'live/2026-12-22-room', 'fix/2026-12-21-t0906-race-of-the-profile', 'work/2026-12-21-t0909-lamps'][i % 4], 'open', { local: built([92, 92, 3, 18][i % 4]) }, { ahead: [92, 92, 3, 18][i % 4] });
const INUSE = () => row('shelf', 'live/desk-1213', 'open', { local: built(), pushed, deployed: live });
const FINISHED = (i) => row('library', `feature/returned-${i}`, 'merged', { local: cell('merged', 'good', 'merged'), pushed, pr: cell('merged', 'good', `#${300 + i}`), ci: cell('past', 'na', 'past'), dev: merged, deployed: i % 3 ? live : cell('none', 'none', 'none') }, { doneAt: NOW - (i + 1) * H, doneIn: 'dev', ...(i % 3 ? { complete: true, completeAt: NOW - i * H, usedAt: NOW - i * H, recent: true } : { complete: false, completeAt: null, usedAt: null, recent: false }) }); // every third one waits for the deploy
const QUIET = (i) => row(i % 3 ? 'library' : 'lamp', `work/old-lamp-${i}`, 'quiet', { local: cell('quiet', 'info', 'quiet', 80) });
const BASE = () => row('lamp', 'main', 'open', { local: cell('trunk', 'good', 'trunk'), pushed: cell('pushed', 'good', 'pushed'), main: cell('trunk', 'good', 'trunk') });
export const MIX = { // of the finished ones two in three are complete, the others stand in the group "landed"
  5: [3, 2, 0, 0, 0, 0], 19: [14, 4, 1, 0, 0, 0], 25: [16, 7, 2, 0, 0, 0], 30: [16, 8, 2, 4, 0, 0], 90: [14, 6, 2, 10, 57, 1] }; // action, building, inuse, finished, quiet, base

const page = (rows) => rows.map((r) => (ciLess(rows.filter((x) => x.repo === r.repo)) ? { ...r, noCi: true } : r)); // as the page hands them on
export function yardRows(n) {
  const mix = MIX[n]; if (!mix) throw new Error(`no page of ${n} rows; there are ${Object.keys(MIX).join(', ')}`);
  const made = [ACTION, BUILDING, INUSE, FINISHED, QUIET, BASE].flatMap((f, g) => Array.from({ length: mix[g] }, (_, i) => (Array.isArray(f) ? f[i % f.length]() : f(i))));
  const seen = new Map(); return page(made.map((r, i) => { const again = seen.get(r.branch) ?? 0; seen.set(r.branch, again + 1); return { ...r, id: (0x700000 + i).toString(16).padStart(16, '0'), kind: KINDS[i % 6], branch: again && !['main'].includes(r.branch) ? `${r.branch}-${again + 1}` : r.branch }; }).sort((a, b) => a.repo.localeCompare(b.repo)));
}

let kinds = null; const shapeOf = (t) => String(t ?? '').replace(/\d+/g, 'N');
export function yardKinds(visit = null) { // { rows, n }: two rows of one kind have the same sentence, marker and steps, but for the numbers. visit(row) sees each of the 60 thousand.
  if (kinds && !visit) return kinds; const out = new Map(); let n = 0;
  for (const [project, facts, repo, read] of everyBranch()) {
    const r = { ...rowFor(facts, repo, read), repo: project }; if (project === 'NO_CI' || project === 'LAMP') r.noCi = true; n++; visit?.(r);
    const m = milestonesOf(r, EVERY_NOW); const s = sentenceOf(r, EVERY_NOW); const k = markerOf(r, EVERY_NOW); const key = JSON.stringify([s.id, shapeOf(s.text), k.at, k.between, k.next, k.sign, shapeOf(k.word), m.list.map((q) => [q.id, q.state])]);
    if (!out.has(key)) out.set(key, { ...r, id: (0x590000 + out.size).toString(16).padStart(16, '0'), branch: `${r.branch}-${out.size}` });
  }
  kinds = { rows: [...out.values()], n }; return kinds;
}
