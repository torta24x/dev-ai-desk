// Delta 2026-12-22 (T-0208 round 9): how far one branch is. Owner 12-22: "it just is not comprehensible in terms of where we are for
// that particular branch". The ONE place that says done, here, early and the sentence; the dial, the Stages view and the card only draw it.
// Delta 2026-12-23 (T-0223): a merged branch waits for the deploy (`complete: false`) or is complete, all green to the end. Owner 12-23: "barnches that are
// merged to dev adn deokoyed on aws should show all green". A project ends at dev when it has one: no step "main" for it.
// Delta 2026-12-24 (T-0235): dialOf, where a branch stands on the turned dial. Owner 12-24: "we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying".
// Pure: no DOM, no imports. row: a row of GET /api/branches, as the page hands it on (`noCi: true` when its project never had a CI run, see ciLess).
//
// milestonesOf(row, now = Date.now()) = {
//   list:  [{ id, label, state, tone, word, at, stage }], in order: build, pr, ci, merged, live. What the project does not have is not in it.
//          state: 'done' | 'here' | 'ahead' | 'early' (happened after a gap: a filled point ON the dashed part) | 'skipped' (a merged branch
//          jumped over it: hollow ON the solid line) | 'unread' (not known: hollow "?", never reached).
//          tone, word, at, stage: of the cell that says most about it ('bad' first, then its commits, its PR, its CI); word: "2 commits", "#320".
//   here:  its place in list, from 0 (-1 on a trunk);  id: its milestone ('build' ...);  n: here + 1;  of: how many the project has;
//   stage: the last stage (cell id) reached inside the here milestone, or the one of them that is red or stuck (red CI, though its review is approved); the Stages line is solid up to it;
//   stages: { local: state, proof: ..., pushed, pr, ci, review, dev, deployed, main }, the same states for the nine stages, plus 'na' (draw nothing, the line runs through);
//          real (always the plain truth): 'reached' | 'skipped' | 'unread' (and 'ahead' while the branch is not complete). A complete row has state 'done' everywhere; what a view
//          says in words comes from real, see missedOf.
//   truth: { local: real, ... }, the same for the stages ('na' where the project has none);
//   early: [stage ids];  landed: merged into its base;  done: complete, so merged and in use (merged alone where the desk knows no live copy);  closed: its PR was closed, `list` ends there;  trunk: a base branch: no milestones;
//   sign:  what stands inside the here marker: 'bad' | 'stuck' | 'run' | 'check' (done) | 'closed' | 'dot' | null (trunk); in the group action it is the tone of the sentence, 'bad' or 'stuck'; what runs is 'run';
//   A branch that is not merged never stands at Merged or Live, also when it was merged once and moved on: that merge is 'early'. }
//
// clubbed(row) = { build: { git: [point], work: [point] }, pr, ci, merged, live: point | null }, oldest first, at most 5 in a lane of Build.
//   point = { lane: 'git' | 'work', kind: 'commit' | 'pull' | 'push' | 'pr' | 'ci' | 'merge' | 'deploy' | 'step', n (events in it), i (place in the trail of
//   its newest event; null when the trail has none), at (ms or null), stage (cell id), items: [{ kind, at, x, i, ms?, state?, model? }] oldest first,
//   role?, state? (of a round: 'running' when a step runs), result? (of CI), fold? (so many points folded into this first one), more? (events the desk left out) }
// sentenceOf(row, now = Date.now()) = { id, state, next (null: nothing for a person to do), text (state + next, at most 60 characters), group (of GROUPS),
//   tone: 'bad' | 'stuck' | 'run' | 'good' | 'unknown' | 'none', cannot (a tooltip: what the desk does not know; or null),
//   do (the next step in at most 17 characters, for the place under the marker; or null) }: one plain sentence for each branch. A base branch names row.repo, when the page hands it on.
// markerOf(row, now = Date.now()) = { at (milestone id, null on a base branch), between, next, sign, word, tip }: a point says a result, the marker says where the branch is and what a person does next.
//   A base branch has no steps, so no marker: when it is not pushed, the triangle stands at its sentence only.
//   between: CI passed and a person must review, merge or mark it ready: the marker stands half way to the milestone `next`. word: `do` under a stuck or a bad sign, else null; tip: the sentence.
// pointsOf(row) = the same points in one list, in the order of the line.  isBaseMerge(row, i): is event i of trail.git the merge INTO dev or main.

const REACHED = new Set(['good', 'run', 'bad', 'info']);
export const MILESTONES = Object.freeze([['build', 'Build'], ['pr', 'PR'], ['ci', 'CI'], ['merged', 'Merged'], ['live', 'Live']].map(([id, label]) => Object.freeze({ id, label })));
const NINE = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
const OWN = new Set(['local', 'pr', 'ci']); // the cell that names its milestone best
const MOST = 5; // points in one lane of Build
const CHECKS = new Set(['run', 'review', 'final']); const WORKS = new Set(['rewrite', 'plan', 'check', 'context', 'build', 'test', 'rework']);

const toneOf = (row, id) => row.cells?.[id]?.tone ?? 'na';
const reached = (row, id) => REACHED.has(toneOf(row, id));
const hasDev = (row) => !row.noDev && toneOf(row, 'dev') !== 'na';
// Delta 2026-12-30 (T-0397, R17): a gone row (a deleted or archived branch, state 'gone') has nine na cells and no stage: it is drawn as a plain line, like a base branch.
const isTrunk = (row) => row.state === 'gone' || ['local', 'dev', 'main'].some((id) => row.cells?.[id]?.s === 'trunk');
const orderOf = (row) => (hasDev(row) ? NINE : [...NINE.slice(0, 6), 'main', 'deployed', 'dev']); // without dev the merge into main comes before the deploy
// The stages this branch has, in the order it takes them (ids of the cells).
export const stagesOf = (row) => orderOf(row).filter((id) => tellsOf(row, id) !== 'na');
// Merged and nothing left to do. A merged row that does not say is a complete one.
export const isComplete = (row) => row.state === 'merged' && row.complete !== false;
// Delta 2026-12-23 (T-0223): the tone of a cell, for a complete branch with what "na" means after the merge: CI and the review are not read any more (cell "past"), a deleted branch
// has no local and no pushed cell. The project has these steps all the same: they were done, or are not known. A project that never had CI (noCi) still has no CI step.
function tellsOf(row, id) {
  const tone = toneOf(row, id); if (!isComplete(row)) return tone;
  if (id === 'local' && tone === 'na') return 'good'; if (id === 'pushed' && ['na', 'none', 'unknown'].includes(tone) && reached(row, 'pr')) return 'good'; // there was a pull request, so it was pushed
  return ['ci', 'review'].includes(id) && row.cells?.[id]?.s === 'past' && row.cells.ci?.s === 'past' && !row.noCi ? 'unknown' : tone;
}
const did = (row, id) => REACHED.has(tellsOf(row, id));
const mergeCell = (row) => (hasDev(row) ? 'dev' : 'main');
const cellsOf = (row) => ({ build: ['local', 'proof'], pr: ['pushed', 'pr'], ci: ['ci', 'review'], merged: [mergeCell(row)], live: ['deployed'] });
const ms = (s) => (Number.isFinite(s) ? s * 1000 : null);

// A project whose branches never had a CI run has no CI milestone: else its branches would wait for ever for something that does not come.
// Delta (T-0276): a project whose CI is off (row.ciOff) has CI, also when no run was ever seen: it says "CI off", it does not lose the step.
export const ciLess = (rows) => !rows.some((row) => row.ciOff || reached(row, 'ci') || toneOf(row, 'ci') === 'unknown' || row.trail?.git?.some(([kind]) => kind === 'ci'));

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
function doneOn(at, now) { // " 22 Dec 09:59", or nothing when the desk has no date
  if (at == null) return ''; const d = new Date(at); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return ` ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// Delta 2026-12-30 (T-0397, R18): the date of the newest known event of a branch, in words; one function for Stages and the Dial.
// row.when = { at: ms | null, kind, since? } (GET /api/branches?window=); an older desk sends none: then nothing is said.
const day = (at) => `${new Date(at).getDate()} ${MONTH[new Date(at).getMonth()]}`; // the browser's day, like every date on this page
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const whenKinds = Object.freeze(['merged', 'closed', 'deleted', 'archived', 'archived-commit', 'pushed', 'commit', 'created']);
export function eventWords(when) {
  if (!when || when.at == null || !whenKinds.includes(when.kind)) return 'date not known';
  const d = day(when.at);
  return { merged: `merged ${d}`, closed: `closed ${d}`, deleted: when.since != null && !sameDay(when.since, when.at) ? `deleted by ${d}` : `deleted ${d}`, archived: `archived ${d}`, 'archived-commit': `archived, last commit ${d}`, pushed: `pushed ${d}`, commit: `last commit ${d}`, created: `created ${d}` }[when.kind];
}
// A finished row says its own end first and a later event after it: "merged 26 Dec, deleted 30 Dec".
export function whenWords(row) {
  if (!row?.when) return ''; const w = row.when; const later = ['deleted', 'archived', 'archived-commit'].includes(w.kind);
  if (later && row.state === 'merged' && row.doneAt != null) return `merged ${day(row.doneAt)}, ${eventWords(w)}`;
  return eventWords(w);
}
// The state of a finished row for data-ended: merged, closed, deleted or archived; null for a branch that is not finished.
// Delta 2026-12-30 (T-0397, R25): a row that exists only as an archive tag: the same rule as the server's counts.window.archived.
export const archivedOnly = (row) => row?.state === 'gone' && row.gone === 'archived' && ['archived', 'archived-commit'].includes(row.when?.kind);
export const endedOf = (row) => (row.state === 'gone' ? (row.gone === 'archived' ? 'archived' : 'deleted') : row.state === 'closed' ? 'closed' : isComplete(row) ? 'merged' : null);

// What did not happen, in plain words, by the cell that would tell of it. missedOf(item of list) or missedOf({ stage, real }) = such a word, or null when it did happen.
const MISSED = { local: 'no commits', proof: 'no local check', pushed: 'not pushed', pr: 'no pull request', ci: 'no run', review: 'no review', dev: 'not in dev', deployed: 'not in use', main: 'not in main' };
// ran: of the CI item of a complete branch, what its last run in the trail said; the desk reads no CI after a merge, but it may have seen that run.
// Delta (T-0276): a project whose CI cannot run says "CI off", not "no run". Owner: "PR has no CI run". row (or off: true): the row of the item, for its ciOff.
export const missedOf = ({ stage, real, ran }) => (real === 'skipped' ? MISSED[stage] ?? 'not done' : real === 'unread' ? ran ?? 'not read' : null);
// What the desk read about CI that is off, with the result of the local check of this commit: one text for the tip, the window and the list (T-0276).
export const ciOffWords = (row) => (row?.ciOff ? `${row.ciOff.note}${LOCAL_SAYS[row.ciOff.local] ? `; local check ${row.ciOff.local}` : ''}` : null);
const LOCAL_SAYS = { passed: 'good', failed: 'bad' }; // T-0276: the tone of a sentence about CI that is off, by the local check
const ranOf = (row) => { const x = String(row.trail?.git?.findLast(([kind]) => kind === 'ci')?.[2] ?? ''); return /^(fail|red|bad|time|start|error)/i.test(x) ? 'last run failed' : /^(success|green|pass|good)/i.test(x) ? 'passed' : null; };

export function milestonesOf(row, now = Date.now()) {
  const order = orderOf(row); const nine = (f) => Object.fromEntries(order.map((id, i) => [id, tellsOf(row, id) === 'na' ? 'na' : f(id, i)]));
  if (isTrunk(row)) return { list: [], here: -1, id: null, n: 0, of: 0, stage: null, stages: nine(() => 'na'), truth: nine(() => 'na'), early: [], landed: false, done: false, closed: false, trunk: true, sign: null };

  const cells = cellsOf(row); const closed = row.state === 'closed'; const landed = row.state === 'merged' && tellsOf(row, mergeCell(row)) !== 'unknown'; const done = landed && isComplete(row); const waits = landed && !done;
  // A branch always has its commits, also when only GitHub has it (then the local cell is "na").
  const has = (id) => id === 'build' || (cells[id].some((c) => tellsOf(row, c) !== 'na') && !(id === 'ci' && row.noCi && !did(row, 'ci') && !did(row, 'review')));
  const known = (id) => (id === 'build' || cells[id].some((c) => did(row, c)) ? 'reached' : cells[id].some((c) => tellsOf(row, c) === 'unknown') ? 'unread' : 'none');
  let list = MILESTONES.filter((m) => has(m.id)).map((m) => ({ ...m, known: known(m.id) })); const of = list.length;

  // Here: the end of the reached run that starts at Build. A merged one that waits: the merge. A complete one: its last milestone.
  let here = 0; while (list[here + 1]?.known === 'reached' && list[here + 1].id !== 'merged') here++; // new commits after a merge, or merged into dev only: not merged, so never past CI
  if (closed) here = Math.max(0, list.findIndex((m) => m.id === 'pr'));
  if (landed) here = done ? list.length - 1 : list.findIndex((m) => m.id === 'merged');
  if (closed) list = list.slice(0, here + 1);
  list = list.map(({ known: k, ...m }, i) => {
    const mine = cells[m.id]; const stage = mine.find((c) => tellsOf(row, c) === 'bad') ?? mine.find((c) => OWN.has(c) && did(row, c)) ?? mine.findLast((c) => did(row, c)) ?? mine.find((c) => tellsOf(row, c) !== 'na') ?? mine[0]; const c = row.cells?.[stage];
    const real = k === 'reached' || (landed && m.id === 'merged') ? 'reached' : k === 'unread' ? 'unread' : done || i < here ? 'skipped' : 'ahead';
    // The desk may have an old sign of life for a branch that waits: then it is not known, never "early".
    const state = done ? 'done' : i === here ? 'here' : i < here ? (real === 'reached' ? 'done' : real) : real === 'reached' ? (waits ? 'unread' : 'early') : real;
    return { ...m, state, real, ...(done && m.id === 'ci' && real === 'unread' ? { ran: ranOf(row) } : {}), tone: c?.tone ?? 'na', word: done && stage === 'local' && c?.s === 'na' ? 'done' : c?.word ?? '', at: c?.at ?? null, stage: done && real === 'skipped' && m.id === 'pr' ? 'pr' : stage };
  });

  const id = list[here].id; const last = (ids) => ids.findLast((c) => did(row, c));
  const hurt = cells[id].find((c) => tellsOf(row, c) === 'bad') ?? cells[id].find((c) => row.stuck?.stage === c && did(row, c));
  const stage = (landed ? cells[id][0] : hurt ?? last(cells[id])) ?? cells[id][0]; const at = order.indexOf(stage);
  const truth = nine((c, i) => (did(row, c) || (landed && c === mergeCell(row)) ? 'reached' : tellsOf(row, c) === 'unknown' ? 'unread' : done || i < at ? 'skipped' : 'ahead'));
  const stages = nine((c, i) => (done ? 'done' : i === at ? 'here' : i < at ? (did(row, c) ? 'done' : tellsOf(row, c) === 'unknown' ? 'unread' : 'skipped') : closed ? 'na' : did(row, c) ? (waits ? 'unread' : 'early') : tellsOf(row, c) === 'unknown' ? 'unread' : 'ahead'));
  if (stages[stage] === 'na') stages[stage] = 'here'; // the commits of a branch that only GitHub has
  const early = order.filter((c) => stages[c] === 'early');

  const runs = row.state === 'open' && (tellsOf(row, stage) === 'run' || (row.trail?.steps ?? []).some((s) => s[3] === 'running'));
  // The triangle or the square and the group "Needs action" are one rule, from the first minute on: a person must do the next step. The sign is that of the sentence.
  // A run is a run, whatever cell says the most: with an approval from before, the stage is the review, and its tone is good.
  const said = sentenceOf(row, now);
  const sign = done ? 'check' : closed ? 'closed' : said.group === 'action' ? (said.tone === 'bad' ? 'bad' : 'stuck') : row.state === 'red' ? 'bad' : runs || said.tone === 'run' ? 'run' : 'dot';
  return { list, here, id, n: here + 1, of, stage, stages, truth, early, landed, done, closed, trunk: false, sign };
}

// Only a merged branch has a merge into its base, and it is the last one of its trail. Every other "merge" brought another branch in: a pull.
export function isBaseMerge(row, i) { const git = row.trail?.git ?? []; return row.state === 'merged' && git[i]?.[0] === 'merge' && !git.slice(i + 1).some(([kind]) => kind === 'merge'); }

export function clubbed(row) {
  const git = row.trail?.git ?? []; const steps = row.trail?.steps ?? []; const left = row.trail?.more ?? {}; const { list } = milestonesOf(row); const trunk = isTrunk(row);
  const items = git.map(([kind, at, x], i) => ({ kind: kind === 'merge' && !isBaseMerge(row, i) ? 'pull' : kind, at: ms(at), x: x ?? null, i }));
  const club = (lane, kind, own, stage, rest = {}) => ({ lane, kind, n: own.length, i: own.at(-1)?.i ?? null, at: own.at(-1)?.at ?? row.cells?.[stage]?.at ?? null, stage, items: own, ...rest });
  // The oldest fold into the first, and what the desk left out is counted there.
  const fold = (points, more) => {
    let out = points; if (points.length > MOST) { const old = points.slice(0, points.length - MOST + 1); const all = old.flatMap((q) => q.items); out = [{ ...old.at(-1), kind: old.at(-1).kind === 'pull' ? 'commit' : old.at(-1).kind, items: all, n: all.length, fold: old.length }, ...points.slice(points.length - MOST + 1)]; }
    return more > 0 && out.length ? [{ ...out[0], kind: out[0].kind === 'pull' ? 'commit' : out[0].kind, n: out[0].n + more, more }, ...out.slice(1)] : out;
  };

  // Commits: a run goes on until a pull after a commit, or a push, a PR or CI. A pull or a rebase belongs to the commits after it.
  const runs = []; let run = null;
  for (const e of items) {
    if (e.kind === 'cut') continue; if (e.kind !== 'commit' && e.kind !== 'pull' && e.kind !== 'rebase') { run = null; continue; }
    if (!run || (e.kind !== 'commit' && run.at(-1).kind === 'commit')) runs.push(run = []); run.push(e);
  }
  let commits = runs.map((own) => club('git', own.some((e) => e.kind === 'commit') ? 'commit' : 'pull', own, 'local')); if (!commits.length) commits = [{ ...club('git', 'commit', [], 'local'), n: left.git > 0 ? 0 : 1 }];

  // Agents: a round ends when work follows a check.
  const rounds = []; let round = null; let checked = false;
  steps.forEach(([role, at, lasted, state, model], i) => { if (!round || (checked && WORKS.has(role))) { rounds.push(round = []); checked = false; } if (CHECKS.has(role)) checked = true; round.push({ kind: role || 'step', at: ms(at), x: null, i, ms: lasted ?? null, state: state ?? null, model: model ?? null }); });
  const work = rounds.map((own) => club('work', 'step', own, 'local', { role: own.at(-1).kind, state: own.some((s) => s.state === 'running') ? 'running' : own.at(-1).state }));

  const one = (id, kinds) => {
    const m = list.find((q) => q.id === id); if (!m || m.real !== 'reached' || !['done', 'here', 'early'].includes(m.state)) return null; const own = items.filter((e) => kinds.includes(e.kind)); // green because the branch is complete is no event
    const kind = id === 'pr' ? (own.some((e) => e.kind === 'pr') || reached(row, 'pr') ? 'pr' : 'push') : { ci: 'ci', merged: 'merge', live: 'deploy' }[id];
    return { ...club('git', kind, own, m.stage), n: Math.max(1, own.length), ...(id === 'ci' ? { result: own.at(-1)?.x ?? { good: 'success', bad: 'failure', run: 'running', info: 'cancelled' }[toneOf(row, 'ci')] ?? null } : {}) };
  };
  return { build: { git: trunk ? [] : fold(commits, left.git ?? 0), work: trunk || row.state === 'merged' ? [] : fold(work, left.steps ?? 0) }, pr: one('pr', ['push', 'pr']), ci: one('ci', ['ci']), merged: one('merged', ['merge']), live: one('live', ['deploy']) };
}
export const pointsOf = (row) => { const c = clubbed(row); return [...c.build.git, ...c.build.work, c.pr, c.ci, c.merged, c.live].filter(Boolean); };

// ---- One sentence for each branch (T-0208 clarity 1). Owner 12-22: "still the clarity is missing". The page draws these words and adds none.
export const GROUPS = [ // in the order of the page
  { id: 'action', label: 'Needs action', tip: 'A person must do the next step' },
  // Delta 2026-12-31 (T-0402, D21): Finished and Archived only stand last, so the open groups read first.
  { id: 'building', label: 'Being built', tip: 'Work goes on, or a check is running' },
  { id: 'landed', label: 'Merged, waiting for the deploy', tip: 'Merged already. It goes live with the next deploy. Nothing to do' },
  { id: 'inuse', label: 'In use, merge still to do', tip: 'Runs on the live copy already; the base branch does not have it' },
  { id: 'quiet', label: 'Quiet', tip: 'No change for over 2 hours, and the branch is not pushed' },
  { id: 'base', label: 'Base branches', tip: 'The branches all work is merged into' },
  { id: 'finished', label: 'Finished', tip: 'Merged and in use, or closed' },
  { id: 'archived', label: 'Archived only', tip: 'Branches that exist only as an archive tag' }, // Delta 2026-12-30 (T-0397, R25)
];
export const STEPS = {
  build: { name: 'Build', tip: 'Commits and local checks' }, pr: { name: 'Pull request', tip: 'Pushed to GitHub, pull request open' },
  ci: { name: 'CI tests', tip: 'Automatic tests on GitHub, and the review' }, merged: { name: 'Merged', tip: 'In the branch all work is merged into' }, live: { name: 'In use', tip: 'On the copy that people use' },
};
export const STAGE_NAMES = { local: 'Commits', proof: 'Local checks', pushed: 'Pushed', pr: 'Pull request', ci: 'CI tests', review: 'Review', dev: 'In dev', deployed: 'In use', main: 'In main' };
export const KEY_LINES = { dial: 'One line = one branch. It starts at the rim and moves in. The centre = deployed.', stages: 'One row = one branch. Further right = further along.' }; // the line above each view
export const KEY_SIGNS = [['here', 'here now'], ['check', 'passed or finished'], ['bad', 'failed'], ['stuck', 'waits for a person']];

const CANNOT = {
  why: 'The desk knows that a run failed, not why. Open the run.', newer: 'The newer commits were not tested.', cancelled: 'The desk cannot tell who cancelled it or why.',
  running: 'The desk reads the result when the whole run has ended. Open the run to see its parts.', others: 'The desk reads the CI tests only. Look at the other checks on GitHub before the merge.',
  copy: 'The desk compares commits. Work merged as a copy under another branch name still shows here, and so does the branch that the live copy is deployed from.',
  differs: 'Newer on GitHub, or rewritten here: the desk cannot tell which.', givenUp: 'The desk cannot tell if this work is given up.', deploy: 'The desk compares commits: the same work may be live under another branch name. It cannot tell when the next deploy comes.',
};
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const numberIn = (text, re) => { const n = re.exec(text ?? '')?.[1]; return n == null ? null : Number(n); };
function agoOf(at, now) {
  if (at == null) return ''; const m = Math.floor((now - at) / 60000);
  return m < 1 ? ' just now' : m < 60 ? ` ${m} m ago` : m < 2880 ? ` ${Math.floor(m / 60)} h ago` : ` ${Math.floor(m / 1440)} d ago`;
}

// The next step in at most 17 characters, for the place under the marker; ready-behind and unpushed say how many commits.
const DO = {
  'ci-cancelled': 'run again', 'local-stopped': 'run again', 'ci-skipped': 'run tests', 'pr-no-run': 'start tests', 'ready-review': 'review', ready: 'merge', 'ready-draft': 'mark ready', 'ready-behind': 'push', unpushed: 'push', 'local-ok': 'push', building: 'push', changes: 'answer review', 'local-failed': 'fix, run again',
  'no-pr': 'open pull request', moved: 'open pull request', differs: 'compare', 'ci-long': 'look at run', 'ci-queued-long': 'check runners', 'main-only': 'merge to dev',
  'ci-off': 'turn CI on', 'ci-off-runner': 'start a runner', // T-0276: when the row names no fix of its own
};
const OFF_DO = new Set(['turn CI on', 'connect a runner', 'start a runner']); // T-0276: the fixes a row may name (row.ciOff.fix), each within 17 characters
const PLAIN_DO = { 'review it': 'review', 'merge it': 'merge', 'mark it ready': 'mark ready' }; // of pr-plain, by its next step
const HALF = new Set(['ready-review', 'ready', 'ready-draft']); // CI passed and a person decides. Not with newer commits: the next push runs CI again

export function sentenceOf(row, now = Date.now()) {
  const cell = (id) => row.cells?.[id] ?? {}; const s = (id) => cell(id).s; const is = (id, ...any) => any.includes(s(id)); const tone = (id) => toneOf(row, id);
  // Without a next step `state` is the whole sentence.
  const say = (id, group, colour, state, next = null, cannot = null) => ({ id, state, next, text: next ? `${state}. Next: ${next}` : state, group, tone: colour, cannot: cannot || null, do: !next ? null : id === 'pr-plain' ? PLAIN_DO[next] : ahead != null && (id === 'ready-behind' || id === 'unpushed') ? `push ${count(ahead, 'commit')}` : OFF_DO.has(next) && id.startsWith('ci-off') ? next : DO[id] ?? null });
  const act = (id, state, next, cannot, colour = 'stuck') => say(id, 'action', colour, state, next, cannot);
  const waits = row.state === 'stuck'; const work = (id, state, next, cannot) => say(id, waits ? 'action' : 'building', waits ? 'stuck' : 'none', state, next, cannot); // a person is asked only after two hours
  const number = row.pr?.number != null ? `#${row.pr.number}` : /^#\d+/.exec(cell('pr').word ?? '')?.[0]; const pull = number ? `Pull request ${number}` : 'The pull request'; const it = number ? `pull request ${number}` : 'the pull request'; const base = tone('dev') === 'na' ? 'main' : 'dev';
  const ahead = numberIn(cell('pushed').word, /^(\d+) unpushed/); const newer = ahead == null ? 'the newer commits' : count(ahead, 'newer commit');
  const span = / (\d+ [hd])$/.exec(row.stuck?.word ?? '')?.[1]; const long = waits && span ? ` for ${span}` : null;

  if (row.state === 'gone') return say('gone', archivedOnly(row) ? 'archived' : 'finished', 'none', whenWords(row) || 'date not known'); // Delta 2026-12-30 (T-0397, R17)
  if (isTrunk(row)) {
    // It names its project, when the sentence stays within 60 characters.
    const of = (rest, next = '') => { const named = `Base branch of ${row.repo}. ${rest}`; return row.repo && named.length + (next ? `. Next: ${next}`.length : 0) <= 60 ? named : `Base branch. ${rest}`; };
    if (tone('pushed') === 'unknown') return say('base-unread', 'base', 'unknown', of('GitHub was not read'), null, cell('pushed').note);
    if (is('pushed', 'behind')) return act('base-behind', of(`${ahead == null ? 'Newer commits' : count(ahead, 'commit')} not pushed`, 'push'), 'push');
    if (is('pushed', 'differs')) return say('base-differs', 'base', 'none', of('Differs from GitHub', 'compare them'), 'compare them', CANNOT.differs);
    return say('base', 'base', 'none', of('Nothing to do here'));
  }
  if (row.state === 'merged') {
    const end = row.doneIn ?? base; const into = cell(end); const when = row.doneAt ?? (/^PR #/.test(into.note ?? '') ? into.at : null); // the time of a pull request is the merge; without one it is only when the desk first saw it
    // At most 60 characters: a longer one leaves the clock of its dates out.
    const day = (at) => doneOn(at, now).replace(/ \d\d:\d\d$/, ''); const fit = (words) => { const text = words((at) => doneOn(at, now)); return text.length <= 60 ? text : words(day); };
    if (!isComplete(row)) return is('deployed', 'none') ? say('merged-waits', 'landed', 'none', fit((on) => `Merged into ${end}${on(when)}. Goes live with the next deploy`), null, CANNOT.deploy)
      : say('merged-use-unread', 'landed', 'unknown', fit((on) => `Merged into ${end}${on(when)}. Not known if it is in use`), null, tone('deployed') === 'unknown' ? cell('deployed').note : CANNOT.deploy);
    if (tone('deployed') === 'na') return say('merged', 'finished', 'good', fit((on) => `Merged into ${end}${on(when)}. Nothing left to do`));
    // Delta 2026-12-23 (T-0223): the deployed version is not read now. The branch stays complete, and its sentence says only what the last read said.
    if (tone('deployed') === 'unknown') return say('merged-used', 'finished', 'good', fit((on) => `Merged into ${end}${on(when)}, in use when last read`), null, cell('deployed').note);
    return say('merged-used', 'finished', 'good', fit((on) => (row.usedAt != null ? `Merged into ${end}${on(when)}, in use since${on(row.usedAt)}` : `Merged into ${end}${on(when)} and in use`)));
  }
  if (row.state === 'closed') return say('closed', 'finished', 'none', `${pull} was closed without a merge`);
  if (row.state === 'nocommits') return say('empty', 'building', 'none', 'No commits of its own yet');

  // Something failed.
  const red = is('ci', 'red'); const step = /^failed (\S+)/.exec(cell('proof').word ?? '')?.[1]; const failedAt = `CI tests failed${agoOf(cell('ci').at, now)}`;
  if (red && is('proof', 'failed')) return act('ci-and-local', 'CI tests and the local check failed', 'fix, then push', CANNOT.why, 'bad');
  if (red && is('pushed', 'behind')) return act('ci-red-behind', failedAt, `push ${newer}`, `${CANNOT.why} ${CANNOT.newer}`, 'bad');
  if (red) return act('ci-red', failedAt, 'open the run and fix it', CANNOT.why, 'bad');
  if (is('review', 'changes')) return is('ci', 'green') ? act('changes', 'CI tests passed', number ? `answer the review of ${number}` : 'answer the review', CANNOT.others) : act('changes', 'A reviewer asked for changes', 'make them, then push'); // nothing failed: a person answers, so its tone is "stuck" like its marker
  // Delta (T-0276): CI cannot run for this project. Nobody can "start one" or "run them again": the sentence says why, and what the local check of this commit said. Not "Needs action", unless the local check of this commit failed.
  const off = is('pr', 'open', 'draft') ? row.ciOff : null;
  if (is('proof', 'failed')) return act('local-failed', `Local check failed${step ? ` at step ${step}` : ''}`, 'fix, run again', off ? off.note : null, 'bad'); // T-0276: a failed local check of this commit keeps its own sentence; that CI is off stands behind it as the note
  if (off) { const fix = OFF_DO.has(off.fix) ? off.fix : DO[off.why === 'workflow' ? 'ci-off' : 'ci-off-runner']; return say(off.why === 'workflow' ? 'ci-off' : 'ci-off-runner', 'building', LOCAL_SAYS[off.local] ?? 'none', `${pull}: CI is off, ${off.reason}${LOCAL_SAYS[off.local] ? `. Local check ${off.local}` : ''}`, fix); }

  // GitHub was not read, or not to the end.
  const dark = ['pushed', 'pr'].find((id) => tone(id) === 'unknown');
  if (dark) return say('unread', 'building', 'unknown', 'GitHub was not read. The state is not known', null, cell(dark).note);
  if (tone('ci') === 'unknown') return say('ci-unread', 'building', 'unknown', 'The result of the CI tests could not be read', null, cell('ci').note);

  // A pull request is open.
  if (is('pr', 'open', 'draft')) {
    if (is('ci', 'running')) return long ? act('ci-long', `CI tests running${long}`, 'look at the run') : say('ci-running', 'building', 'run', 'CI tests are running. Wait for the result', null, CANNOT.running);
    if (is('ci', 'queued')) return long ? act('ci-queued-long', `CI tests queued${long}`, 'check the runners') : say('ci-queued', 'building', 'run', 'CI tests wait for a free runner. Nothing to do yet');
    if (is('ci', 'cancelled')) return act('ci-cancelled', `CI tests were cancelled${agoOf(cell('ci').at, now)}`, 'run them again', CANNOT.cancelled);
    if (is('ci', 'skipped')) return act('ci-skipped', 'CI tests were skipped', 'run them');
    if (is('ci', 'green')) {
      if (is('pushed', 'behind')) return act('ready-behind', 'CI tests passed', `push ${newer}`, CANNOT.newer);
      if (is('pr', 'draft')) return act('ready-draft', `CI tests passed on ${number ? `draft ${number}` : 'the draft'}`, 'mark it ready');
      if (!is('review', 'approved')) return act('ready-review', 'CI tests passed', `review ${it}`, CANNOT.others); // "merge" only after an approval: another check on GitHub may have failed (#330)
      return act('ready', 'CI tests passed', `merge ${it}`, CANNOT.others);
    }
    if (tone('ci') !== 'na' && !row.noCi) return act('pr-no-run', `${pull} has no CI run yet`, 'start one');
    return is('pr', 'draft') ? act('pr-plain', `${pull} is a draft`, 'mark it ready') : is('review', 'approved') ? act('pr-plain', `${pull} is approved`, 'merge it', CANNOT.others) : act('pr-plain', `${pull} is open`, 'review it');
  }

  // In the live copy, or in a part of the way only.
  if (tone(base) === 'unknown') return say('merge-unread', 'building', 'unknown', 'The desk could not read if this is merged', null, cell(base).note);
  if (is('deployed', 'live')) return say('used-unmerged', 'inuse', 'good', `In use, not in ${base} yet`, `compare it with ${base}`, CANNOT.copy);
  if (is(base, 'moved')) { const n = numberIn(cell(base).word, /\+(\d+)$/); return work('moved', `Merged without ${n == null ? 'the newer commits' : count(n, 'newer commit')}`, 'open a pull request'); }
  if (base === 'dev' && is('main', 'merged')) return act('main-only', 'Merged into main, not in dev yet', 'merge it into dev');
  if (is('pr', 'merged')) return say('pr-merged', 'building', 'none', `${pull} is merged, the last commit is not in ${base}`);
  if (is('pr', 'stack')) return say('pr-elsewhere', 'building', 'none', `${pull} went into another branch, not ${base}`);
  if (is('pr', 'closed')) return say('closed-newer', 'building', 'none', `${pull} was closed, ${is('pushed', 'behind') && ahead != null ? `${count(ahead, 'newer commit')} not pushed` : 'newer commits are not in it'}`, null, CANNOT.givenUp);

  // No pull request.
  const commits = row.ahead == null ? null : count(row.ahead, 'commit'); const where = is('pushed', 'none') ? 'branch not pushed' : is('pushed', 'pushed') ? 'all pushed' : null; const hub = tone('pr') !== 'na';
  if (row.state === 'quiet') { const more = [commits, where].filter(Boolean).join(', '); const age = agoOf(row.movedAt, now).trim().replace(/ ago$/, ''); return say('quiet', 'quiet', 'none', `No change${age ? ` for ${age}` : ''}${more ? `. ${more[0].toUpperCase()}${more.slice(1)}` : ''}`, null, CANNOT.givenUp); }
  if (is('pushed', 'behind')) return work('unpushed', `${ahead == null ? 'Newer commits' : count(ahead, 'commit')} not pushed${hub ? ', no pull request' : ''}`, 'push');
  if (is('pushed', 'differs')) return work('differs', 'Differs from GitHub', 'compare them', CANNOT.differs);
  if (is('pushed', 'pushed') && hub) return work('no-pr', 'Pushed, no pull request yet', 'open one');
  if (is('proof', 'green', 'tried', 'passed') && is('pushed', 'none')) return work('local-ok', 'Local checks passed, not pushed', 'push');
  if (is('proof', 'running')) { const now2 = /^running (\S+)/.exec(cell('proof').word ?? '')?.[1]; return say('local-running', 'building', 'run', `The local check is running${now2 ? `, at step ${now2}` : ''}`); }
  if (is('proof', 'unfinished')) { const stop = /stopped at (\S+) with/.exec(cell('proof').note ?? '')?.[1]; return work('local-stopped', `Local check stopped${stop && stop.length < 6 ? ` at ${stop}` : ''}, no result`, 'run again'); }
  const late = waits && is('pushed', 'none'); return (late ? act : (id, state) => say(id, 'building', 'none', state))('building', `Still being built${commits ? `: ${commits}` : ''}${where && !late ? `, ${where}` : ''}`, late ? 'push' : null); // "Next: push" says that it is not pushed
}

// The sign before a sentence, in the card and in the window. The merge sign is for what is finished.
const SIGN = { good: 'good', bad: 'bad', stuck: 'stuck', run: 'run', unknown: 'unknown' };
export const signOf = ({ tone, group }) => (tone === 'good' && group === 'finished' ? 'merge' : SIGN[tone] ?? 'none');

export function markerOf(row, now = Date.now()) {
  const m = milestonesOf(row, now); const s = sentenceOf(row, now); const stuck = m.sign === 'stuck'; const next = m.list[m.here + 1]?.id ?? null;
  const between = Boolean(stuck && !m.done && m.id === 'ci' && toneOf(row, 'ci') === 'good' && HALF.has(s.id) && next);
  return { at: m.id, between, next: between ? next : null, sign: m.sign, word: stuck || m.sign === 'bad' ? s.do : null, tip: s.text };
}

// The same state in at most 24 characters, for the place beside a name on the circle. It is read from the sentence, so the two never differ.
const SHORT = {
  base: 'Base branch', 'base-behind': 'Base branch, not pushed', 'base-differs': 'Base branch', 'base-unread': 'Base branch', closed: 'Closed, not merged', empty: 'No commits yet', changes: 'Changes asked for', 'local-failed': 'Local check failed', unread: 'GitHub not read', 'ci-unread': 'CI tests not read',
  'ci-and-local': 'CI tests failed', 'ci-red-behind': 'CI tests failed', 'ci-red': 'CI tests failed', 'ci-long': 'CI tests running', 'ci-running': 'CI tests running', 'ci-queued-long': 'CI tests queued', 'ci-queued': 'CI tests queued', 'ci-cancelled': 'CI tests cancelled', 'ci-skipped': 'CI tests skipped',
  'ready-behind': 'Not pushed', 'ready-draft': 'Draft, mark ready', 'ready-review': 'Review needed', ready: 'Ready to merge', 'pr-no-run': 'No CI run yet', 'ci-off': 'CI off', 'ci-off-runner': 'CI off', 'pr-plain': 'Pull request open', 'merge-unread': 'Merge not read', 'used-unmerged': 'In use, not merged',
  moved: 'New commits, not merged', 'main-only': 'In main, not in dev', 'pr-merged': 'Pull request merged', 'pr-elsewhere': 'In another branch', 'closed-newer': 'Pull request closed', quiet: 'Quiet', unpushed: 'Not pushed', differs: 'Differs from GitHub', 'no-pr': 'No pull request',
  'local-ok': 'Not pushed', 'local-running': 'Local check running', 'local-stopped': 'Local check stopped', building: 'Being built',
};
export function shortOf(row, now = Date.now()) {
  const s = sentenceOf(row, now); const { id, state, group, tone } = s; const out = (text) => ({ id, text: text.replace(/^./, (c) => c.toUpperCase()), group, tone }); // C8: a capital first letter on the Dial
  if (group === 'landed') return out(id === 'merged-waits' ? 'Merged, not deployed' : 'Merged, use not known');
  if (id.startsWith('merged')) { const later = ['deleted', 'archived', 'archived-commit'].includes(row.when?.kind) && row.doneAt != null ? `, ${eventWords(row.when)}` : ''; return out(`Merged${/^Merged(?: into \w+)?( \d+ \w{3}(?: \d{4})?)/.exec(state)?.[1] ?? ''}${later}`); }
  if (id === 'closed' && row.when?.kind === 'closed') return out(`Closed${row.when.at == null ? '' : ` ${eventWords(row.when).replace(/^closed /, '')}`}`); // Delta 2026-12-30 (T-0397): the date of the close, beside the name
  if (id === 'pr-plain') return out(`Pull request ${/(approved|draft)$/.exec(state)?.[1] ?? 'open'}`);
  const long = id === 'ci-and-local' ? agoOf(row.cells?.ci?.at, now).replace(/ ago$| just now$/, '') : / (\d+ [mhd])(?: ago$|$|\.)/.exec(state)?.[1]; const timed = id === 'quiet' || /^CI tests (failed|cancelled|running|queued)$/.test(SHORT[id] ?? '');
  return out(`${SHORT[id] ?? state}${timed && long ? ` ${long.trim()}` : ''}`);
}

// ---- The turned dial (T-0235): the rim is the branch, the centre is deployed. The one place that says on which ring a branch stands.
// dialOf(row, now = Date.now()) = { ring: 'branch' | 'proof' | 'ci' | 'merged' | 'live' (null on a base branch), sign (as milestonesOf; on a run ring of the newest run of the head), done,
//   fellBack: null | { from: 'ci' | 'proof', sha8 } (an older commit passed further in than the head stands),
//   rings: { proof, ci } = { state: 'here' | 'passed' (the branch went through) | 'ahead' | 'norun' (went through, no run of the head found) | 'off' (T-0276: CI cannot run for this project, row.ciOff) | 'unread' | 'na' (draw nothing), ticks: runs of every commit, oldest first },
//   gate: 'pr' | 'pushed' | null, failed, total: { proof: n, ci: n } of the runs of the head in the row: the history, not the present state }
const INWARD = ['branch', 'proof', 'ci', 'merged', 'live'];
export function dialOf(row, now = Date.now()) {
  const m = milestonesOf(row, now); const done = !m.trunk && isComplete(row); const ticks = (id) => (Array.isArray(row.runs?.[id]) ? row.runs[id].filter(Boolean) : []); const own = (id) => ticks(id).filter((r) => r.head);
  const says = (id) => reached(row, id) && row.cells[id].s !== 'older'; const fact = (id) => own(id).length > 0 || says(id); // an "older" proof is of another commit
  const ring = m.trunk ? null : done ? 'live' : row.state === 'merged' ? 'merged' : ['ci', 'proof'].find(fact) ?? 'branch'; const at = INWARD.indexOf(ring);
  const stateOf = (id) => {
    const cell = row.cells?.[id]; const past = cell?.s === 'past'; // CI is not read after a merge: the project has it all the same
    if (m.trunk || (!ticks(id).length && !says(id) && ((toneOf(row, id) === 'na' && !past) || (id === 'ci' && row.noCi && !row.ciOff)))) return 'na'; // T-0276: ciOff wins over noCi
    if (ring === id) return 'here'; if (fact(id)) return 'passed'; if (toneOf(row, id) === 'unknown') return 'unread'; if (id === 'ci' && row.ciOff && !fact('ci')) return 'off'; /* T-0276 */ if (at < INWARD.indexOf(id)) return 'ahead';
    return past && (!row.runs || row.runs.known?.[id] === 'off') ? 'unread' : 'norun'; // nobody looked for its runs, so not "none found"
  };
  const last = ['proof', 'ci'].includes(ring) && !m.closed ? own(ring).at(-1)?.result : null;
  const asks = sentenceOf(row, now).group === 'action'; // a run that takes too long asks for a person: the sign of the sentence, as in Stages
  const sign = last === 'failed' ? 'bad' : last === 'running' ? (asks ? m.sign : 'run') : last === 'passed' ? (asks ? 'stuck' : 'check') : done ? 'check' : m.sign;
  const from = ring && !m.closed ? ['ci', 'proof'].find((id) => INWARD.indexOf(id) > at && ticks(id).some((r) => !r.head && r.result === 'passed')) : null;
  const fellBack = from ? { from, sha8: ticks(from).findLast((r) => !r.head && r.result === 'passed').sha8 } : null;
  const both = (f) => ({ proof: f('proof'), ci: f('ci') });
  return { ring, sign, done, fellBack, rings: both((id) => ({ state: stateOf(id), ticks: ticks(id) })), gate: m.trunk ? null : did(row, 'pr') ? 'pr' : did(row, 'pushed') ? 'pushed' : null, failed: both((id) => own(id).filter((r) => r.result === 'failed').length), total: both((id) => own(id).length) };
}
