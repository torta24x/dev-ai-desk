// Delta 2026-12-22 (T-0208 round 9): how far one branch is. Owner 12-22: "it just is not comprehensible in terms of where we are for
// that particular branch". The ONE place that says done, here, early and the word; the dial, the Stages view and the card only draw it.
// Pure: no DOM, no imports. row: a row of GET /api/branches, as the page hands it on (`noCi: true` when its project never had a CI run, see ciLess).
//
// milestonesOf(row, now = Date.now()) = {
//   list:  [{ id, label, state, tone, word, at, stage }], in order: build, pr, ci, merged, live. What the project does not have is not in it.
//          state: 'done' | 'here' | 'ahead' | 'early' (happened after a gap: a filled point ON the dashed part) | 'skipped' (a merged branch
//          jumped over it: hollow ON the solid line) | 'unread' (not known: hollow "?", never reached).
//          tone, word, at, stage: of the cell that says most about it ('bad' first, then its commits, its PR, its CI); word: "2 commits", "#320".
//   here:  its place in list, from 0 (-1 on a trunk);  id: its milestone ('build' ...);  n: here + 1;  of: how many the project has;
//   stage: the last stage (cell id) reached inside the here milestone, or the one of them that is red or stuck (red CI, though its review is approved); the Stages line is solid up to it;
//   stages: { local: state, proof: ..., pushed, pr, ci, review, dev, deployed, main }, the same states for the nine columns, plus 'na' (draw nothing, the line runs through);
//   early: [stage ids];  done: merged into its base, nothing else;  closed: its PR was closed, `list` ends there;  trunk: a base branch: no milestones;
//   sign:  what stands inside the here marker: 'bad' | 'stuck' | 'run' | 'check' (done) | 'closed' | 'dot' | null (trunk);
//   A branch that is not merged never stands at Merged or Live, also when it was merged once and moved on: that merge is 'early'.
//   word:  "CI 3/5" | "live, not merged" | "merged" | "merged, not live" | "closed" | "base";
//   alarm: "red 15 h" (without the milestone's name when word starts with it) | "no PR 17 h" | null;
//   say:   what stands beside the name: word and alarm; for a merged branch its date: "merged 22 Dec 09:59, not live" }
//
// clubbed(row) = { build: { git: [point], work: [point] }, pr, ci, merged, live: point | null }, oldest first, at most 5 in a lane of Build.
//   point = { lane: 'git' | 'work', kind: 'commit' | 'pull' | 'push' | 'pr' | 'ci' | 'merge' | 'deploy' | 'step', n (events in it), i (place in the trail of
//   its newest event; null when the trail has none), at (ms or null), stage (cell id), items: [{ kind, at, x, i, ms?, state?, model? }] oldest first,
//   role?, state? (of a round: 'running' when a step runs), result? (of CI), fold? (so many points folded into this first one), more? (events the desk left out) }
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
function mergedAt(row, now) {
  if (row.doneAt == null) return 'merged'; const d = new Date(row.doneAt); const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `merged ${d.getDate()} ${MONTH[d.getMonth()]}${year} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function milestonesOf(row, now = Date.now()) {
  const nine = (f) => Object.fromEntries(STAGES.map((id, i) => [id, toneOf(row, id) === 'na' ? 'na' : f(id, i)]));
  if (isTrunk(row)) return { list: [], here: -1, id: null, n: 0, of: 0, stage: null, stages: nine(() => 'na'), early: [], done: false, closed: false, trunk: true, sign: null, word: 'base', alarm: null, say: 'base' };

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
  const sign = done ? 'check' : closed ? 'closed' : row.state === 'red' ? 'bad' : row.state === 'stuck' ? 'stuck' : runs ? 'run' : 'dot';
  const live = list.find((m) => m.id === 'live'); const label = stage === 'pushed' ? 'Pushed' : list[here].label; // pushed without a PR stands on the PR ring, but is no PR
  const word = done ? (live?.state === 'ahead' ? 'merged, not live' : 'merged') : closed ? 'closed' : live?.state === 'early' ? 'live, not merged' : `${label} ${here + 1}/${of}`;
  const loud = row.stuck?.word ?? (row.state === 'red' || (done && toneOf(row, 'ci') === 'bad') ? 'CI red' : null); const alarm = loud && word.startsWith('CI ') ? loud.replace(/^CI /, '') : loud;
  const base = done ? word.replace('merged', mergedAt(row, now)) : word;
  return { list, here, id, n: here + 1, of, stage, stages, early, done, closed, trunk: false, sign, word, alarm, say: [base, alarm].filter(Boolean).join(alarm && alarm !== loud ? ' ' : ', ') };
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
