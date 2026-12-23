// Delta 2026-12-22 (T-0208 round 9): how far one branch is. Owner 12-22: "it just is not comprehensible in terms of where we are for
// that particular branch". The ONE place that says done, here, early and the sentence; the dial, the Stages view and the card only draw it.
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
//   early: [stage ids];  done: merged into its base, nothing else;  closed: its PR was closed, `list` ends there;  trunk: a base branch: no milestones;
//   sign:  what stands inside the here marker: 'bad' | 'stuck' | 'run' | 'check' (done) | 'closed' | 'dot' | null (trunk); 'stuck' = the sentence is in the group action;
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
//   between: CI passed and a person must review, merge or mark it ready: the marker stands half way to the milestone `next`. word: `do` under a stuck sign, else null; tip: the sentence.
// pointsOf(row) = the same points in one list, in the order of the line.  isBaseMerge(row, i): is event i of trail.git the merge INTO dev or main.

const REACHED = new Set(['good', 'run', 'bad', 'info']);
export const MILESTONES = Object.freeze([['build', 'Build'], ['pr', 'PR'], ['ci', 'CI'], ['merged', 'Merged'], ['live', 'Live']].map(([id, label]) => Object.freeze({ id, label })));
const STAGES = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
const OWN = new Set(['local', 'pr', 'ci']); // the cell that names its milestone best
const MOST = 5; // points in one lane of Build
const CHECKS = new Set(['run', 'review', 'final']); const WORKS = new Set(['rewrite', 'plan', 'check', 'context', 'build', 'test', 'rework']);

const toneOf = (row, id) => row.cells?.[id]?.tone ?? 'na';
const reached = (row, id) => REACHED.has(toneOf(row, id));
const hasDev = (row) => !row.noDev && toneOf(row, 'dev') !== 'na';
const isTrunk = (row) => ['local', 'dev', 'main'].some((id) => row.cells?.[id]?.s === 'trunk');
const mergeCell = (row) => (hasDev(row) ? 'dev' : 'main');
const cellsOf = (row) => ({ build: ['local', 'proof'], pr: ['pushed', 'pr'], ci: ['ci', 'review'], merged: [mergeCell(row)], live: ['deployed'] });
const ms = (s) => (Number.isFinite(s) ? s * 1000 : null);

// A project whose branches never had a CI run has no CI milestone: else its branches would wait for ever for something that does not come.
export const ciLess = (rows) => !rows.some((row) => reached(row, 'ci') || toneOf(row, 'ci') === 'unknown' || row.trail?.git?.some(([kind]) => kind === 'ci'));

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
function doneOn(at, now) { // " 22 Dec 09:59", or nothing when the desk has no date
  if (at == null) return ''; const d = new Date(at); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return ` ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function milestonesOf(row, now = Date.now()) {
  const nine = (f) => Object.fromEntries(STAGES.map((id, i) => [id, toneOf(row, id) === 'na' ? 'na' : f(id, i)]));
  if (isTrunk(row)) return { list: [], here: -1, id: null, n: 0, of: 0, stage: null, stages: nine(() => 'na'), early: [], done: false, closed: false, trunk: true, sign: null };

  const cells = cellsOf(row); const closed = row.state === 'closed'; const done = row.state === 'merged' && toneOf(row, mergeCell(row)) !== 'unknown';
  // A branch always has its commits, also when only GitHub has it (then the local cell is "na").
  const has = (id) => id === 'build' || (cells[id].some((c) => toneOf(row, c) !== 'na') && !(id === 'ci' && row.noCi && !reached(row, 'ci') && !reached(row, 'review')));
  const known = (id) => (id === 'build' || cells[id].some((c) => reached(row, c)) ? 'reached' : cells[id].some((c) => toneOf(row, c) === 'unknown') ? 'unread' : 'none');
  let list = MILESTONES.filter((m) => has(m.id)).map((m) => ({ ...m, known: known(m.id) })); const of = list.length;

  // Here: the end of the reached run that starts at Build. A merged one: the merge, or Live when it is live too.
  let here = 0; while (list[here + 1]?.known === 'reached' && list[here + 1].id !== 'merged') here++; // new commits after a merge, or merged into dev only: not merged, so never past CI
  if (closed) here = Math.max(0, list.findIndex((m) => m.id === 'pr'));
  if (done) { here = list.findIndex((m) => m.id === 'merged'); if (list[here + 1]?.known === 'reached') here++; }
  if (closed) list = list.slice(0, here + 1);
  list = list.map(({ known: k, ...m }, i) => {
    const mine = cells[m.id]; const stage = mine.find((c) => toneOf(row, c) === 'bad') ?? mine.find((c) => OWN.has(c) && reached(row, c)) ?? mine.findLast((c) => reached(row, c)) ?? mine.find((c) => toneOf(row, c) !== 'na') ?? mine[0]; const c = row.cells?.[stage];
    const behind = k === 'reached' || (done && m.id === 'merged') ? 'done' : k === 'unread' ? 'unread' : 'skipped';
    const state = i === here ? (done ? 'done' : 'here') : i < here ? behind : k === 'reached' ? 'early' : k === 'unread' ? 'unread' : 'ahead';
    return { ...m, state, tone: c?.tone ?? 'na', word: c?.word ?? '', at: c?.at ?? null, stage };
  });

  const id = list[here].id; const last = (ids) => ids.findLast((c) => reached(row, c)); const way = STAGES.slice(STAGES.indexOf('dev'));
  const hurt = cells[id].find((c) => toneOf(row, c) === 'bad') ?? cells[id].find((c) => row.stuck?.stage === c && reached(row, c));
  const stage = (done ? last(way) ?? mergeCell(row) : hurt ?? last(cells[id])) ?? cells[id][0]; const at = STAGES.indexOf(stage);
  const stages = nine((c, i) => (i === at ? (done ? 'done' : 'here') : i < at ? (reached(row, c) ? 'done' : toneOf(row, c) === 'unknown' ? 'unread' : 'skipped') : closed ? 'na' : reached(row, c) ? 'early' : toneOf(row, c) === 'unknown' ? 'unread' : 'ahead'));
  if (stages[stage] === 'na') stages[stage] = done ? 'done' : 'here'; // the commits of a branch that only GitHub has
  const early = STAGES.filter((c) => stages[c] === 'early');

  const runs = row.state === 'open' && (toneOf(row, stage) === 'run' || (row.trail?.steps ?? []).some((s) => s[3] === 'running'));
  // The triangle and the group "Needs action" are one rule, from the first minute on: a person must do the next step.
  const sign = done ? 'check' : closed ? 'closed' : row.state === 'red' ? 'bad' : sentenceOf(row, now).group === 'action' ? 'stuck' : runs ? 'run' : 'dot';
  return { list, here, id, n: here + 1, of, stage, stages, early, done, closed, trunk: false, sign };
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
    const m = list.find((q) => q.id === id); if (!m || !['done', 'here', 'early'].includes(m.state)) return null; const own = items.filter((e) => kinds.includes(e.kind) && (id !== 'merged' || e.kind !== 'main' || !hasDev(row)));
    const kind = id === 'pr' ? (own.some((e) => e.kind === 'pr') || reached(row, 'pr') ? 'pr' : 'push') : { ci: 'ci', merged: 'merge', live: 'deploy' }[id];
    return { ...club('git', kind, own, m.stage), n: Math.max(1, own.length), ...(id === 'ci' ? { result: own.at(-1)?.x ?? { good: 'success', bad: 'failure', run: 'running', info: 'cancelled' }[toneOf(row, 'ci')] ?? null } : {}) };
  };
  return { build: { git: trunk ? [] : fold(commits, left.git ?? 0), work: trunk || row.state === 'merged' ? [] : fold(work, left.steps ?? 0) }, pr: one('pr', ['push', 'pr']), ci: one('ci', ['ci']), merged: one('merged', ['merge', 'main']), live: one('live', ['deploy']) };
}
export const pointsOf = (row) => { const c = clubbed(row); return [...c.build.git, ...c.build.work, c.pr, c.ci, c.merged, c.live].filter(Boolean); };

// ---- One sentence for each branch (T-0208 clarity 1). Owner 12-22: "still the clarity is missing". The page draws these words and adds none.
export const GROUPS = [ // in the order of the page
  { id: 'action', label: 'Needs action', tip: 'A person must do the next step' },
  { id: 'building', label: 'Being built', tip: 'Work goes on, or a check is running' },
  { id: 'inuse', label: 'In use, merge still to do', tip: 'Runs on the live copy already; the main line does not have it' },
  { id: 'finished', label: 'Finished', tip: 'Merged into dev or main, or closed; the last ten' },
  { id: 'quiet', label: 'Quiet', tip: 'No change for over 2 hours, and the branch is not pushed' },
  { id: 'base', label: 'Base branches', tip: 'The main lines themselves' },
];
export const STEPS = {
  build: { name: 'Build', tip: 'Commits and local checks' }, pr: { name: 'Pull request', tip: 'Pushed to GitHub, pull request open' },
  ci: { name: 'CI tests', tip: 'Automatic tests on GitHub, and the review' }, merged: { name: 'Merged', tip: 'In the main line of the project (dev or main)' }, live: { name: 'In use', tip: 'On the copy that people use' },
};
export const STAGE_NAMES = { local: 'Commits', proof: 'Local checks', pushed: 'Pushed', pr: 'Pull request', ci: 'CI tests', review: 'Review', dev: 'In dev', deployed: 'In use', main: 'In main' };
export const KEY_LINES = { dial: 'One line = one branch. Further out = further along. The outer ring = in use.', stages: 'One row = one branch. Further right = further along.' }; // the line above each view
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
  'no-pr': 'open pull request', moved: 'open pull request', differs: 'compare', 'ci-long': 'look at run', 'ci-queued-long': 'check runners', 'dev-only': 'merge to main', 'dev-undeployed': 'deploy dev', 'main-only': 'merge to dev',
};
const PLAIN_DO = { 'review it': 'review', 'merge it': 'merge', 'mark it ready': 'mark ready' }; // of pr-plain, by its next step
const HALF = new Set(['ready-review', 'ready', 'ready-draft']); // CI passed and a person decides. Not with newer commits: the next push runs CI again

export function sentenceOf(row, now = Date.now()) {
  const cell = (id) => row.cells?.[id] ?? {}; const s = (id) => cell(id).s; const is = (id, ...any) => any.includes(s(id)); const tone = (id) => toneOf(row, id);
  // Without a next step `state` is the whole sentence.
  const say = (id, group, colour, state, next = null, cannot = null) => ({ id, state, next, text: next ? `${state}. Next: ${next}` : state, group, tone: colour, cannot: cannot || null, do: !next ? null : id === 'pr-plain' ? PLAIN_DO[next] : ahead != null && (id === 'ready-behind' || id === 'unpushed') ? `push ${count(ahead, 'commit')}` : DO[id] ?? null });
  const act = (id, state, next, cannot, colour = 'stuck') => say(id, 'action', colour, state, next, cannot);
  const waits = row.state === 'stuck'; const work = (id, state, next, cannot) => say(id, waits ? 'action' : 'building', waits ? 'stuck' : 'none', state, next, cannot); // a person is asked only after two hours
  const number = row.pr?.number != null ? `#${row.pr.number}` : /^#\d+/.exec(cell('pr').word ?? '')?.[0]; const pull = number ? `Pull request ${number}` : 'The pull request'; const it = number ? `pull request ${number}` : 'the pull request'; const base = tone('dev') === 'na' ? 'main' : 'dev';
  const ahead = numberIn(cell('pushed').word, /^(\d+) unpushed/); const newer = ahead == null ? 'the newer commits' : count(ahead, 'newer commit');
  const span = / (\d+ [hd])$/.exec(row.stuck?.word ?? '')?.[1]; const long = waits && span ? ` for ${span}` : null;

  if (isTrunk(row)) {
    // It names its project, when the sentence stays within 60 characters.
    const of = (rest, next = '') => { const named = `Base branch of ${row.repo}. ${rest}`; return row.repo && named.length + (next ? `. Next: ${next}`.length : 0) <= 60 ? named : `Base branch. ${rest}`; };
    if (tone('pushed') === 'unknown') return say('base-unread', 'base', 'unknown', of('GitHub was not read'), null, cell('pushed').note);
    if (is('pushed', 'behind')) return act('base-behind', of(`${ahead == null ? 'Newer commits' : count(ahead, 'commit')} not pushed`, 'push'), 'push');
    if (is('pushed', 'differs')) return say('base-differs', 'base', 'none', of('Differs from GitHub', 'compare them'), 'compare them', CANNOT.differs);
    return say('base', 'base', 'none', of('Nothing to do here'));
  }
  if (row.state === 'merged') {
    const into = cell(row.doneIn ?? base); const when = row.doneAt ?? (/^PR #/.test(into.note ?? '') ? into.at : null); // the time of a pull request is the merge; without one it is only when the desk first saw it
    const devOnly = (row.doneIn ?? base) === 'dev' && !is('main', 'merged') && tone('main') !== 'na'; const done = `Merged${devOnly ? ' into dev' : ''}${doneOn(when, now)}`; const id = devOnly ? 'merged-dev' : 'merged'; const good = (kind, text, cannot) => say(kind, 'finished', 'good', text, null, cannot);
    if (is('deployed', 'live')) return good(`${id}-used`, `${done} and in use${devOnly ? '' : '. Nothing left to do'}`);
    if (tone('deployed') === 'na') return good(id, `${done}${devOnly ? '' : '. Nothing left to do'}`);
    if (tone('deployed') === 'unknown') return good('merged-use-unread', `${done}. Not known if it is in use`, cell('deployed').note);
    return good(`${id}-waits`, `${done}. Not seen in the live copy`, CANNOT.deploy);
  }
  if (row.state === 'closed') return say('closed', 'finished', 'none', `${pull} was closed without a merge`);
  if (row.state === 'nocommits') return say('empty', 'building', 'none', 'No commits of its own yet');

  // Something failed.
  const red = is('ci', 'red'); const step = /^failed (\S+)/.exec(cell('proof').word ?? '')?.[1]; const failedAt = `CI tests failed${agoOf(cell('ci').at, now)}`;
  if (red && is('proof', 'failed')) return act('ci-and-local', 'CI tests and the local check failed', 'fix, then push', CANNOT.why, 'bad');
  if (red && is('pushed', 'behind')) return act('ci-red-behind', failedAt, `push ${newer}`, `${CANNOT.why} ${CANNOT.newer}`, 'bad');
  if (red) return act('ci-red', failedAt, 'open the run and fix it', CANNOT.why, 'bad');
  if (is('review', 'changes')) return is('ci', 'green') ? act('changes', 'CI tests passed', number ? `answer the review of ${number}` : 'answer the review', CANNOT.others, 'bad') : act('changes', 'A reviewer asked for changes', 'make them, then push', null, 'bad');
  if (is('proof', 'failed')) return act('local-failed', `Local check failed${step ? ` at step ${step}` : ''}`, 'fix, run again', null, 'bad');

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

  // In the base, in the live copy, or in one of them only. A project may end at main (concludeAt): then dev is only half of the way.
  if (is('dev', 'merged')) return is('deployed', 'none') && row.stuck?.word?.startsWith('not deployed') ? act('dev-undeployed', 'Merged into dev, not in use yet', 'deploy dev') : act('dev-only', 'Merged into dev', 'merge dev into main');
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
  return { at: m.id, between, next: between ? next : null, sign: m.sign, word: stuck ? s.do : null, tip: s.text };
}

// The same state in at most 24 characters, for the place beside a name on the circle. It is read from the sentence, so the two never differ.
const SHORT = {
  base: 'Base branch', 'base-behind': 'Base branch, not pushed', 'base-differs': 'Base branch', 'base-unread': 'Base branch', closed: 'Closed, not merged', empty: 'No commits yet', changes: 'Changes asked for', 'local-failed': 'Local check failed', unread: 'GitHub not read', 'ci-unread': 'CI tests not read',
  'ci-and-local': 'CI tests failed', 'ci-red-behind': 'CI tests failed', 'ci-red': 'CI tests failed', 'ci-long': 'CI tests running', 'ci-running': 'CI tests running', 'ci-queued-long': 'CI tests queued', 'ci-queued': 'CI tests queued', 'ci-cancelled': 'CI tests cancelled', 'ci-skipped': 'CI tests skipped',
  'ready-behind': 'Not pushed', 'ready-draft': 'Draft, mark ready', 'ready-review': 'Review needed', ready: 'Ready to merge', 'pr-no-run': 'No CI run yet', 'pr-plain': 'Pull request open', 'dev-undeployed': 'Merged into dev', 'dev-only': 'Merged into dev', 'merge-unread': 'Merge not read', 'used-unmerged': 'In use, not merged',
  moved: 'New commits, not merged', 'main-only': 'In main, not in dev', 'pr-merged': 'Pull request merged', 'pr-elsewhere': 'In another branch', 'closed-newer': 'Pull request closed', quiet: 'Quiet', unpushed: 'Not pushed', differs: 'Differs from GitHub', 'no-pr': 'No pull request',
  'local-ok': 'Not pushed', 'local-running': 'Local check running', 'local-stopped': 'Local check stopped', building: 'Being built',
};
export function shortOf(row, now = Date.now()) {
  const s = sentenceOf(row, now); const { id, state, group, tone } = s; const out = (text) => ({ id, text, group, tone });
  if (id.startsWith('merged')) return out(`Merged${/^Merged(?: into \w+)?( \d+ \w{3}(?: \d{4})?)/.exec(state)?.[1] ?? ''}`);
  if (id === 'pr-plain') return out(`Pull request ${/(approved|draft)$/.exec(state)?.[1] ?? 'open'}`);
  const long = id === 'ci-and-local' ? agoOf(row.cells?.ci?.at, now).replace(/ ago$| just now$/, '') : / (\d+ [mhd])(?: ago$|$|\.)/.exec(state)?.[1]; const timed = id === 'quiet' || /^CI tests (failed|cancelled|running|queued)$/.test(SHORT[id] ?? '');
  return out(`${SHORT[id] ?? state}${timed && long ? ` ${long.trim()}` : ''}`);
}
