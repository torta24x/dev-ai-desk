// Delta 2026-12-22 (T-0208): the rules of the Branches page, pure. Facts in, one row of nine stage cells out. No file
// and no child process is touched here; src/branch-read.mjs reads, src/branches.mjs keeps the cache.
//
// facts (one branch) = {
//   branch, local (false = only on GitHub), trunk (the local dev or main itself), tip, tipAt, by, subject,
//   worktree: 'present' | 'gone' | 'none',
//   ahead (own commits not in the base; null = base not read), firstOwnAt, onBaseLine (tip on the base first-parent line),
//   inBase: { dev, main } (true, false, or null = ref not read),
//   fresh (true = by its reflog it stands where it was cut, with no commit and no pull request of its own),
//   cutIn (true = fresh, and the pull request of the branch it was cut from is merged),
//   work (its last own commit, when the branch was only moved forward after it; else null),
//   remoteSha (null = no such head on GitHub), remoteAhead (own commits GitHub does not have; null = cannot be told),
//   pr: null | { number, url, state: 'open'|'merged'|'closed', draft, title, base, head, createdAt, updatedAt, closedAt,
//                mergedAt, review (reviewDecision), suites (GraphQL checkSuites nodes), suiteTotal },
//   inPrHead (true = the tip is one of the PR head's own commits: the local branch is only behind it),
//   prAhead (own commits the PR head does not have; null = cannot be told),
//   proof: null | { kind: 'green'|'tried'|'passed'|'failed'|'running'|'unfinished', at, step, steps, older (true = for an older own sha) },
//   prUnknown (true = the PR list was cut and this branch is not in it),
//   live (true, false, or null = cannot be told), asking (true = live is null only until git answers; it is asked again),
//   screen (its own commits changed a file of a screen: true, false, null = they list no file, or undefined = git did not say),
//   named: the T-numbers in the subjects of its own line of commits, merges and the branch it is cut from left out }
// repo = one checked entry of the config list: { name, remote, github, dev, main, ci, proof, deploy }
// ctx = { now, stuckMs, windowDays, mergedHours, tickets, machine, read: { git, remote, gh, proof, base, deploy } (each { ok, at, why }),
//         seen(branch, stage, key, first) -> ms (first = the time when the desk has no earlier key of this stage) }
import { createHash } from 'node:crypto';
import { aboutOf, cleanText, foreignTo, isBase, namedIn, ticketIndex } from '../public/branch-about.js'; // Delta 2026-12-24 (T-0240): what a branch is about, one rule for the desk and its pages
export { aboutOf, cleanText, ticketIndex };

export const STAGES = [
  { id: 'local', label: 'Local' }, { id: 'proof', label: 'Local CI' }, { id: 'pushed', label: 'Pushed' },
  { id: 'pr', label: 'PR' }, { id: 'ci', label: 'GitHub CI' }, { id: 'review', label: 'Review' },
  { id: 'dev', label: 'dev' }, { id: 'deployed', label: 'Deployed' }, { id: 'main', label: 'main' },
];
export const TONES = ['good', 'run', 'bad', 'stuck', 'info', 'none', 'unknown', 'na'];
export const ROW_STATES = ['red', 'stuck', 'open', 'quiet', 'closed', 'merged', 'nocommits'];

const HOUR = 3600_000, DAY = 24 * HOUR;
export const WORD_MAX = 12, NOTE_MAX = 160, MAX_SUITES = 30;
const REACHED = new Set(['good', 'run', 'bad', 'info']);
const URL_OK = /^https:\/\/github\.com\/[\x21-\x7e]+$/;

const ms = (v) => { if (v == null) return null; const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) ? n : null; };
const newest = (list) => { const v = list.filter(Number.isFinite); return v.length ? Math.max(...v) : null; };
const oldest = (list) => { const v = list.filter(Number.isFinite); return v.length ? Math.min(...v) : null; };
const short = (sha) => String(sha ?? '').slice(0, 8);
const pad = (n) => String(n).padStart(2, '0');
const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayMon = (t) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; }; // Delta (T-0276): the day alone, for "since 3 Jan"
export const dayHm = (t) => `${dayMon(t)} ${hm(t)}`;

export const baseCol = (repo) => (repo.dev ? 'dev' : repo.main ? 'main' : null);
// Delta 2026-12-23 (T-0223): the branch all work ends in is dev when the project has one, else main; concludeAt is no longer read.
export const concludeCol = baseCol;
// gh/dev -> dev when the remote is gh: the name a PR base and a GitHub head carry.
export const refName = (ref, remote) => (ref && remote && ref.startsWith(`${remote}/`) ? ref.slice(remote.length + 1) : ref ?? null);
export const rowId = (repo, branch) => createHash('sha1').update(`${repo}\0${branch}`).digest('hex').slice(0, 16);

const cell = (s, word, tone, at = null, note = '', url = null) => ({
  s, word: cleanText(word, WORD_MAX), tone, at: Number.isFinite(at) ? at : null, note: cleanText(note, NOTE_MAX),
  ...(url && URL_OK.test(url) ? { url } : {}),
});
const na = (note) => cell('na', '-', 'na', null, note);

const RED = new Set(['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED']);
const WAITS = new Set(['QUEUED', 'REQUESTED', 'WAITING', 'PENDING']);
// One word for the GitHub CI of a sha. Only suites of a workflow named in `names` count; the newest suite per workflow
// decides for it. The clock is updatedAt also while it runs: a re-run keeps the suite and its createdAt.
// Delta (T-0276): off = what src/branch-ci-state.mjs offOf says when the CI of the project cannot run, else null. It speaks only
// where no run can say more: no suite at all, or a suite that was cancelled or skipped. Grey like "no run": not reached, not red.
export function ciOf(suites, names, off = null) {
  const c = ciNow(suites, names);
  if (!off) return c;
  if (c.s === 'none') return { s: 'off', word: 'CI off', tone: 'none', at: ms(off.since) ?? null, url: null, note: off.note };
  return c.s === 'cancelled' || c.s === 'skipped' ? { ...c, note: `${c.note}; ${off.note}` } : c;
}
function ciNow(suites, names) {
  const last = new Map();
  for (const x of suites ?? []) {
    const name = x?.workflowRun?.workflow?.name;
    if (!name || !(names ?? []).includes(name)) continue;
    const had = last.get(name), d = had ? (ms(x.createdAt) ?? 0) - (ms(had.createdAt) ?? 0) : 1;
    if (d > 0 || (d === 0 && (ms(x.updatedAt) ?? 0) > (ms(had.updatedAt) ?? 0))) last.set(name, x);
  }
  const all = [...last.values()];
  const say = (s, word, tone, list, end) => {
    const pick = list.toSorted((a, b) => (ms(b.updatedAt) ?? 0) - (ms(a.updatedAt) ?? 0));
    const x = tone === 'run' ? pick.at(-1) : pick[0];
    const run = Number.isInteger(x?.workflowRun?.runNumber) ? ` run ${x.workflowRun.runNumber}` : '';
    return { s, word, tone, at: (tone === 'run' ? oldest : newest)(list.map((y) => ms(y.updatedAt) ?? ms(y.createdAt))),
      url: x?.workflowRun?.url ?? null, note: `${x?.workflowRun?.workflow?.name ?? 'CI'}${run} ${end}` };
  };
  if (!all.length) return { s: 'none', word: 'no run', tone: 'none', at: null, url: null, note: 'no CI run for this sha' };
  const going = all.filter((x) => x.status !== 'COMPLETED');
  if (going.length) return all.every((x) => WAITS.has(x.status)) ? say('queued', 'queued', 'run', going, 'is queued') : say('running', 'running', 'run', going, 'is running');
  const by = (f) => all.filter((x) => f(x.conclusion));
  const red = by((c) => RED.has(c)); if (red.length) return say('red', 'red', 'bad', red, 'failed');
  const off = by((c) => c === 'CANCELLED' || c === 'STALE'); if (off.length) return say('cancelled', 'cancelled', 'info', off, 'cancelled');
  const odd = by((c) => !['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(c)); if (odd.length) return say('unread', 'unread', 'unknown', odd, 'has an answer this page does not know');
  const ok = by((c) => c === 'SUCCESS'); return ok.length ? say('green', 'green', 'good', ok, 'passed') : say('skipped', 'skipped', 'info', all, 'skipped');
}

// What the dev and main columns say, and the one kind of the row: trunk, merged, nocommits, moved or open.
export function mergeOf(facts, repo) {
  const pr = facts.pr?.state === 'merged' ? facts.pr : null;
  const intoRef = (col) => Boolean(pr && repo[col] && pr.base === refName(repo[col], repo.remote));
  const byHead = (col) => intoRef(col) && (pr.head === facts.tip || facts.inPrHead === true); // squash, rebase and merge commits alike
  const cols = ['dev', 'main'];
  // A branch cut from a tip that was merged later did none of it: nothing of it is merged. One that was moved forward to the
  // base after its own commits has them in the base.
  const cutOnly = facts.fresh === true && (facts.cutIn || cols.some((col) => facts.inBase?.[col] === true));
  const nocommits = !facts.trunk && (cutOnly || (!cols.some(byHead) && !facts.work && facts.ahead === 0 && facts.onBaseLine === true));
  const out = {};
  for (const col of cols) {
    const inIt = facts.inBase?.[col] ?? null;
    if (!repo[col]) out[col] = { s: 'na', at: null };
    else if (facts.trunk || nocommits) out[col] = { s: 'none', at: null };
    else if (byHead(col)) out[col] = { s: 'merged', at: ms(pr.mergedAt), by: 'pr' };
    // Without the own commits or the base line, a tip in the base may just as well be a branch with no commits.
    else if (inIt === true && (facts.ahead == null || facts.onBaseLine == null)) out[col] = { s: 'unread', at: null };
    else if (inIt === true) out[col] = { s: 'merged', at: intoRef(col) ? ms(pr.mergedAt) : null, by: 'git' };
    else if (inIt === null) out[col] = { s: 'unread', at: null };
    else if (intoRef(col) && facts.prAhead >= 1) out[col] = { s: 'moved', at: ms(pr.mergedAt), n: facts.prAhead };
    else out[col] = { s: 'none', at: null };
  }
  const end = out[concludeCol(repo)]?.s;
  const kind = facts.trunk ? 'trunk' : nocommits ? 'nocommits' : end === 'merged' ? 'merged' : end === 'moved' ? 'moved' : 'open';
  return { kind, dev: out.dev, main: out.main };
}

const okRead = (ctx, src) => ctx.read?.[src]?.ok !== false;
function unread(ctx, src, what) {
  const r = ctx.read?.[src] ?? {}, why = r.why ? ` (${r.why})` : '';
  return cell('unread', 'unread', 'unknown', r.at ?? null, r.at ? `${what} not read since ${hm(r.at)}${why}` : `${what} not read yet${why}`);
}

function proofCell(f, repo, ctx) {
  if (!repo.proof) return na('no local CI stage in this project');
  const p = f.proof;
  if (!p) return okRead(ctx, 'proof') ? cell('none', 'none', 'none', null, 'no proof found for this tip') : unread(ctx, 'proof', 'proof files');
  if (p.older) return cell('older', 'older sha', 'info', p.at, 'the last proof is for an older commit of this branch');
  const steps = p.steps?.length ? `: ${p.steps.join(', ')}` : '';
  if (p.kind === 'failed') return cell('failed', `failed ${p.step ?? ''}`, 'bad', p.at, `local proof failed at ${p.step}${steps}`);
  if (p.kind === 'running') return cell('running', `running ${p.step ?? ''}`, 'run', p.at, `local proof is at ${p.step}${steps}`);
  if (p.kind === 'unfinished') return cell('unfinished', 'unfinished', 'info', p.at, `local proof stopped at ${p.step} with no result${steps}`);
  if (p.kind === 'passed') return cell('passed', 'passed', 'good', p.at, `local proof passed${steps}`);
  return cell(p.kind, p.kind, 'good', p.at, p.kind === 'green' ? 'full CI replay green for this tip' : 'GitHub CI try green for this tip');
}

// The first time this stage read so for this tip. 'none' is noted too, so a later push or merge starts its clock then.
const seenAt = (ctx, f, stage, s) => ctx.seen?.(f.branch, stage, `${s}:${short(f.tip)}`, f.tipAt ?? null) ?? f.tipAt ?? null;

function pushedCell(f, repo, ctx) {
  if (!repo.remote) return na('this project has no remote');
  if (!okRead(ctx, 'remote')) return unread(ctx, 'remote', 'remote');
  const seen = (s) => seenAt(ctx, f, 'pushed', s);
  if (!f.remoteSha) { seen('none'); return cell('none', 'not pushed', 'none', null, 'GitHub has no such branch'); }
  if (f.remoteSha === f.tip) return cell('pushed', 'pushed', 'good', seen('pushed'), 'GitHub has the same sha');
  if (f.remoteAhead >= 1) { seen('behind'); return cell('behind', f.remoteAhead > 999 ? 'unpushed' : `${f.remoteAhead} unpushed`, 'run', f.tipAt, `${f.remoteAhead} not pushed; GitHub has ${short(f.remoteSha)}, local tip is ${short(f.tip)}`); }
  return cell('differs', 'differs', 'info', seen('differs'), `newer on GitHub or rewritten: GitHub has ${short(f.remoteSha)}, local tip is ${short(f.tip)}`);
}

function prCells(f, repo, ctx) {
  if (!repo.github) return { pr: na('this project is not on GitHub'), ci: na('this project is not on GitHub'), review: na('this project is not on GitHub') };
  const noCi = !repo.ci?.length;
  if (!okRead(ctx, 'gh')) {
    const u = () => unread(ctx, 'gh', 'GitHub');
    return { pr: u(), ci: noCi ? na('no CI workflow is named for this project') : u(), review: u() };
  }
  const p = f.pr, n = `#${p?.number}`;
  let pr;
  if (!p && f.prUnknown) { const cut = () => cell('unread', 'unread', 'unknown', null, 'over 100 open PRs; this branch is not in the first 100'); return { pr: cut(), ci: noCi ? na('no CI workflow is named for this project') : cut(), review: cut() }; }
  if (!p) pr = cell('none', 'no PR', 'none', null, 'no pull request');
  else if (p.state === 'open') pr = p.draft ? cell('draft', `${n} draft`, 'info', ms(p.createdAt), `draft into ${p.base}`, p.url) : cell('open', n, 'good', ms(p.createdAt), `into ${p.base}`, p.url);
  else if (p.state === 'merged') {
    const own = [repo.dev, repo.main].some((r) => r && refName(r, repo.remote) === p.base);
    pr = own ? cell('merged', n, 'good', ms(p.mergedAt), `merged into ${p.base}`, p.url) : cell('stack', `${n} stack`, 'info', ms(p.mergedAt), `merged into ${p.base}`, p.url);
  } else pr = cell('closed', `${n} closed`, 'info', ms(p.closedAt), 'closed, not merged', p.url);
  const over = p && p.state !== 'open';
  let ci;
  if (noCi) ci = na('no CI workflow is named for this project');
  else if (over) ci = cell('past', '-', 'na', null, `CI is not read after a ${p.state === 'merged' ? 'merge' : 'close'}`);
  else if (p && p.suiteTotal > MAX_SUITES) ci = cell('unread', 'unread', 'unknown', null, `over ${MAX_SUITES} check suites`);
  else {
    const c = ciOf(p?.suites, repo.ci, ctx.ci); // Delta (T-0276)
    const forSha = p && c.s !== 'none' && c.s !== 'off' && p.head !== f.tip ? `, for ${short(p.head)} (not the local tip)` : '';
    ci = cell(c.s, c.word, c.tone, c.at, c.note + forSha, c.url);
  }
  const upd = ms(p?.updatedAt);
  const review = over ? cell('past', '-', 'na', null, `review is not read after a ${p.state === 'merged' ? 'merge' : 'close'}`)
    : p?.review === 'APPROVED' ? cell('approved', 'approved', 'good', upd, 'approved on GitHub')
      : p?.review === 'CHANGES_REQUESTED' ? cell('changes', 'changes', 'bad', upd, 'a reviewer asked for changes')
        : p?.review === 'REVIEW_REQUIRED' ? cell('waiting', 'waiting', 'none', null, 'waits for a review') : cell('none', 'none', 'none', null, 'no review');
  return { pr, ci, review };
}

function refCell(col, m, f, repo, ctx) {
  const ref = repo[col];
  if (!ref) return na(`this project has no ${col} branch`);
  if (m.s === 'unread') return cell('unread', 'unread', 'unknown', null, f.inBase?.[col] ? 'a git read failed, so a merge cannot be told' : f.local === false ? 'this commit is not in the local copy' : `${ref} cannot be read`);
  // A trunk is never "merged": its own column says so, and a trunk another one holds reads "in".
  if (f.trunk && refName(ref, repo.remote) === f.branch) return cell('trunk', 'trunk', 'info', f.tipAt, `this is ${f.branch} itself`);
  if (f.trunk && f.inBase?.[col] === true) return cell('in', 'in', 'good', null, `all of it is in ${ref}`);
  const first = seenAt(ctx, f, col, m.s);
  if (m.s === 'merged') return cell('merged', 'merged', 'good', m.at ?? first, m.by === 'pr' ? f.pr.head === f.tip ? `PR #${f.pr.number} merged by head sha` : `PR #${f.pr.number} is merged; the local tip is older than its head` : `the tip is in ${ref}`);
  if (m.s === 'moved') return cell('moved', m.n > 999 ? 'merged +' : `merged +${m.n}`, 'run', m.at, `PR #${f.pr.number} is merged; ${m.n} newer here`);
  const b = ctx.read?.base;
  const age = col !== baseCol(repo) || !b ? '' : b.behindRemote === true ? `; local ${ref} is older than GitHub`
    : b.behindRemote === false && ctx.read?.remote?.at ? `; same as GitHub at ${hm(ctx.read.remote.at)}` : '; not compared with GitHub';
  return cell('none', 'not in', 'none', null, `not in ${ref}${col === baseCol(repo) && b?.sha ? ` ${b.sha}` : ''}${age}`);
}

function deployedCell(f, repo, ctx, merge) {
  if (!repo.deploy || (repo.deploy.kind ?? 'none') === 'none') return na('no deploy source is set for this project');
  // A source that failed may still have its last good commit, or its fallback: then the cell answers, and the note says from when.
  if (f.live == null) return okRead(ctx, 'deploy') ? cell('unread', 'unread', 'unknown', null, f.asking ? 'being checked: is this merge in the deployed version' : 'this commit is not in the local copy') : unread(ctx, 'deploy', 'deploy source');
  if (f.live && f.fresh) return cell('none', 'not live', 'none', null, 'the commit it was cut from is live; it has none of its own');
  const d = ctx.read?.deploy ?? {}, what = `${d.source ?? 'the live copy'} is at ${d.sha ?? '?'}${d.at ? ` as of ${dayHm(d.at)}` : ''}`;
  return f.live && merge.kind !== 'nocommits' ? cell('live', 'live', 'good', d.at, what) : cell('none', 'not live', 'none', null, `${what}; this tip is not in it`);
}

// Delta 2026-12-23 (T-0223): a project with dev does not follow main, except to say that a branch is in main and not in dev.
const mainCounts = (repo, m) => !repo.dev || (m.main.s === 'merged' && ['none', 'moved'].includes(m.dev.s));

export function cellsFor(facts, repo, ctx) {
  const f = facts, m = mergeOf(f, repo), stuckMs = ctx.stuckMs ?? 2 * HOUR;
  const c = { local: null, proof: proofCell(f, repo, ctx), pushed: pushedCell(f, repo, ctx), ...prCells(f, repo, ctx),
    dev: refCell('dev', m.dev, f, repo, ctx), deployed: deployedCell(f, repo, ctx, m),
    main: mainCounts(repo, m) ? refCell('main', m.main, f, repo, ctx) : na('main is not followed in this project') };
  const tip = `tip ${short(f.tip)}`;
  // Delta 2026-12-23 (T-0223): a base branch says so here also when only GitHub has it: main has no other cell for it in a project with dev.
  if (f.trunk) c.local = cell('trunk', 'trunk', 'info', f.tipAt, `${tip}; the project's own ${f.branch}${f.local === false ? ', only on GitHub' : ''}`);
  else if (f.local === false) c.local = na('only on GitHub, not on this machine');
  else if (m.kind === 'nocommits') {
    for (const id of Object.keys(c)) if (id !== 'local' && c[id].tone !== 'na') c[id] = cell('none', 'none', 'none', null, 'nothing of its own yet');
    c.local = cell('nocommits', 'no commits', 'none', f.tipAt, `${tip}: the branch points at a commit already on the base`);
  } else if (m.kind === 'merged') c.local = cell('done', 'done', 'good', f.tipAt, tip);
  else {
    const later = STAGES.slice(1).map((s) => c[s.id]);
    const maybe = [c.pushed, c.pr, c[concludeCol(repo)]].some((x) => x?.tone === 'unknown'); // an unread source is no proof that it went nowhere
    const quiet = !maybe && !later.some((x) => REACHED.has(x.tone)) && Number.isFinite(f.tipAt) && ctx.now - f.tipAt > stuckMs;
    const n = f.ahead, word = n == null || n > 9999 ? 'commits' : `${n} commit${n === 1 ? '' : 's'}`;
    c.local = quiet ? cell('quiet', 'quiet', 'info', f.tipAt, `${tip}; ${word}, only on this machine`) : cell('commits', word, 'good', f.tipAt, tip);
  }
  return Object.fromEntries(STAGES.map((s) => [s.id, c[s.id]]));
}

const span = (d) => (d >= 2 * DAY ? `${Math.floor(d / DAY)} d` : `${Math.floor(d / HOUR)} h`);
// The first line that fits is what the branch waits on. An unread cell matches no line, so it starts no clock.
function stuckOf(c, f, repo, ctx, kind) {
  if (f.trunk || ['merged', 'nocommits'].includes(kind) || c.pr.s === 'closed' && f.pr?.head === f.tip) return null;
  const red = c.ci.s === 'red';
  if (!red && (c.deployed.s === 'live' || c.main.s === 'merged')) return null;
  if (!red && c[concludeCol(repo)]?.s === 'unread') return null; // it may be merged: nothing to wait on is known
  const open = c.pr.s === 'open' || c.pr.s === 'draft', onHub = ['pushed', 'behind', 'differs'].includes(c.pushed.s);
  const line = red ? ['ci', 'CI red']
    : c.proof.s === 'failed' ? ['proof', 'local proof failed']
      : c.dev.s === 'merged' ? null
        : open && ['queued', 'running'].includes(c.ci.s) ? ['ci', c.ci.s === 'queued' ? 'CI queued' : 'CI running']
          : open && ['cancelled', 'skipped'].includes(c.ci.s) ? (ctx.ci ? null : ['ci', `CI ${c.ci.s}`]) // Delta (T-0276): CI is off, a new run cannot start: not stuck
            : open && c.ci.s === 'green' ? ['ci', 'green, not merged']
              : open && c.ci.s === 'none' ? ['pr', 'no CI']
                : onHub && c.pr.s === 'none' ? ['pushed', 'no PR']
                  : ['green', 'tried', 'passed'].includes(c.proof.s) && c.pushed.s === 'none' ? ['proof', 'proved, not pushed'] : null;
  const since = line && c[line[0]].at;
  if (!Number.isFinite(since) || ctx.now - since < (ctx.stuckMs ?? 2 * HOUR)) return null;
  return { stage: line[0], since, word: `${line[1]} ${span(ctx.now - since)}` };
}

// Delta 2026-12-25 (T-0246): `foreign` (see foreignTo) refuses a ticket of another project that only a number in a name or a subject points at.
// The Branch field of a ticket was written by a person: it links whatever the project.
export function ticketOf(branch, tickets, foreign = null) {
  const ix = ticketIndex(tickets), hit = ix.byBranch.get(branch);
  if (hit) return { key: hit.key, by: 'branch', name: hit.name ?? '', category: hit.category ?? '' };
  const t = namedIn(branch, ix).find((x) => !foreign?.(x));
  return t ? { key: t.key, by: 'name', name: t.name ?? '', category: t.category ?? '' } : null;
}

// Delta 2026-12-25 (T-0246): the two prefix lists of the config, for the reader and the event reader. hide = branches that make no row;
// helpers = branches that end no line of another one: the hidden ones too, also when helperPrefixes leaves them out.
const prefixes = (v, other) => (Array.isArray(v) ? v : other).filter((x) => typeof x === 'string' && x);
export function branchPrefixes(c) {
  const hide = prefixes(c?.hidePrefixes, ['ci-try/', 'e2e-try/']);
  return { hide, helpers: [...new Set([...prefixes(c?.helperPrefixes, ['backup/', 'ci-try/', 'e2e-try/', 'tmp/']), ...hide])] };
}
// A base branch is never hidden, whatever the config says.
export const isHidden = (branch, hide, trunks) => !isBase(branch) && !trunks.has(branch) && hide.some((x) => branch.startsWith(x));

// The T-numbers a commit subject names, written as the board writes them. T-0101 in "XT-0101" or "X-T-0101" is another name.
export const subjectKeys = (subject) => [...String(subject ?? '').matchAll(/(?<![\w-])T-\d{4,}(?!\w)/g)].map((m) => m[0]);

// The features of a branch: every ticket on the board that its name, a ticket's branch field or its own commits name.
const MAX_FEATURES = 20;
function featuresOf(f, tickets, foreign) {
  if (f.trunk) return [];
  const ix = ticketIndex(tickets), own = (f.named ?? []).toSorted().reverse().map((k) => ix.byKey.get(k)).filter(Boolean);
  const ours = (list) => list.filter((t) => !foreign(t));
  return [...new Set([...ours(namedIn(f.branch, ix)), ...(ix.allBy.get(f.branch) ?? []), ...ours(own)])].slice(0, MAX_FEATURES);
}
// Pictures a branch owes, whatever its kind (T-0236): a screen change = one screenshot per ticket that is itself a feature,
// a fix or design work, and at least one; no screen change = a flowchart and a test result. No file at all: its kind says
// which, and the other set (`alt` = its size) will do too. `state` tells "git did not say" from "nothing is owed".
const SHOWS = new Set(['feature', 'fix', 'design']);
const LOGIC_NEED = 2;
function shotNeed(kind, state, trunk, features, screen) {
  if (trunk || ['merged', 'nocommits'].includes(state)) return { need: 0, want: null };
  if (screen === undefined) return { need: 0, want: null, state: 'unknown' };
  const n = Math.max(1, features.filter((t) => SHOWS.has(kindOf('', t))).length), screens = screen ?? SHOWS.has(kind);
  return { ...(screens ? { need: n, want: 'screens' } : { need: LOGIC_NEED, want: 'logic' }), ...(screen === null ? { alt: screens ? LOGIC_NEED : n } : {}) };
}
// ask = a number of screenshots, or what shotNeed or an earlier answer without a count said.
// count = { have, results, cut, flow, result } of the walk, or null = not read (no folder here, screenshots off, not counted yet). A walk that
// stopped at its limit does not prove that one is missing.
export function shotsOf(ask, count = null) {
  const { need, want = 'screens', alt, state } = typeof ask === 'number' ? { need: ask } : ask;
  if (!need) return { need: 0, have: 0, state: state === 'unknown' ? state : 'none_needed', want: null, lack: [] };
  const pages = Math.min(MAX_FEATURES, (count?.have ?? 0) + (count?.results ?? 0)); // a page may have "result" in its name
  const set = (kind, size, other) => {
    const gaps = kind === 'logic' ? [...(count?.flow ? [] : ['flowchart']), ...(count?.result ? [] : ['result'])] : pages >= size ? [] : ['screenshot'];
    const s = !gaps.length ? 'ok' : !count || count.cut ? 'unknown' : 'missing';
    return { need: size, have: kind === 'logic' ? size - gaps.length : pages, state: s, want: kind, lack: s === 'missing' ? gaps : [], ...(other === undefined ? {} : { alt: other }) };
  };
  const asked = set(want, need, alt), second = alt !== undefined && asked.state !== 'ok' ? set(want === 'logic' ? 'screens' : 'logic', alt, need) : null;
  return second?.state === 'ok' ? second : asked;
}

// What sort of work a branch is. It colours the dial and changes no stage or state. The ticket's category, the branch name
// and the ticket's name are read in turn for a whole word; commit subjects and PR titles are never read.
export const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
const KIND_WORDS = [['fix', ['bug', 'bugs', 'fix', 'fixes', 'hotfix', 'hotfixes', 'bugfix', 'bugfixes', 'defect', 'defects', 'regression', 'errors']],
  ['ci', ['ci', 'test', 'tests', 'testing', 'flaky', 'flake', 'flakes', 'shard', 'shards', 'gate', 'gates', 'preflight', 'e2e', 'retro', 'hooks']],
  ['docs', ['docs', 'documentation', 'note', 'prune', 'lean', 'cleanup', 'chore']], ['design', ['design', 'ui', 'screens', 'look', 'icons', 'theme']]];
const NAME_ONLY = ['note', 'errors']; // in a ticket they are mostly the subject of a feature: a rejection note, a list of import errors
export function kindOf(branch, ticket = null, trunk = false) {
  const name = String(branch).toLowerCase().replace(/\d{4}-\d{2}-\d{2}/g, '');
  for (const text of [ticket?.category, name, ticket?.name]) {
    if (typeof text !== 'string') continue;
    const parts = new Set(text.toLowerCase().split(/[^a-z0-9]+/));
    if (text !== name) for (const w of NAME_ONLY) parts.delete(w);
    const hit = KIND_WORDS.find(([, list]) => list.some((w) => parts.has(w)));
    if (hit) return hit[0];
  }
  if (trunk || /^(live|integ)\//.test(name)) return 'other';
  return ticket || /^(feature|feat|work)\//.test(name) ? 'feature' : 'other';
}

export function rowOf(facts, repo, ctx) {
  const f = facts, m = mergeOf(f, repo), cells = cellsFor(f, repo, ctx), stuck = stuckOf(cells, f, repo, ctx, m.kind);
  // Delta (T-0276): CI is off for this row. The local check of this very commit stands in for it, and the note of the CI cell ends with it.
  let ciOff = null;
  if (ctx.ci && ['off', 'cancelled', 'skipped'].includes(cells.ci.s)) {
    const { why, reason, fix, note } = ctx.ci, local = ['passed', 'green', 'tried'].includes(cells.proof.s) ? 'passed' : cells.proof.s === 'failed' ? 'failed' : null;
    ciOff = { why, reason, fix, note, local };
    if (local) { const end = `; local check ${local}`; cells.ci = { ...cells.ci, note: `${cleanText(cells.ci.note, NOTE_MAX - end.length)}${end}` }; }
  }
  const state = m.kind === 'nocommits' ? 'nocommits' : m.kind === 'merged' ? 'merged'
    : cells.pr.s === 'closed' && f.pr?.head === f.tip && !f.trunk ? 'closed'
      : cells.ci.s === 'red' ? 'red' : stuck ? 'stuck' : cells.local.s === 'quiet' ? 'quiet' : 'open';
  // The deploy time is when the live copy moved, not this branch; the time of an unread cell is a read time.
  const cellTimes = STAGES.filter((s) => s.id !== 'deployed' && cells[s.id].tone !== 'unknown' && cells[s.id].s !== 'off').map((s) => cells[s.id].at); // Delta (T-0276): nor the day CI was switched off
  const p = f.pr, names = [repo.name, repo.github, repo.dir], foreign = foreignTo(names, ctx.projects), t = f.trunk ? null : ticketOf(f.branch, ctx.tickets, foreign);
  const movedAt = newest([f.tipAt, state === 'merged' ? null : ms(p?.updatedAt), ...cellTimes]);
  const subject = cleanText(f.subject, 100), kind = kindOf(f.branch, t, f.trunk), features = featuresOf(f, ctx.tickets, foreign);
  return {
    id: rowId(repo.name, f.branch), branch: f.branch, machines: [f.local === false ? 'github' : ctx.machine ?? 'qserver'],
    tip: f.tip, tipAt: f.tipAt ?? null, by: cleanText(f.by, 40), subject,
    title: cleanText(p?.title, 120) || cleanText(t?.name, 120) || subject, ticket: t ? { key: t.key, by: t.by } : null, about: f.trunk ? { text: null, missing: null } : aboutOf(f.branch, ctx.tickets, true, names), kind,
    features: features.map((x) => x.key), shots: shotsOf(shotNeed(kind, state, f.trunk, features, f.screen)),
    ahead: f.ahead ?? null, worktree: f.worktree ?? 'none',
    pr: p ? { number: p.number, ...(URL_OK.test(p.url ?? '') ? { url: p.url } : {}), state: p.state, draft: Boolean(p.draft), title: cleanText(p.title, 120),
      base: cleanText(p.base, 200), head: p.head, createdAt: ms(p.createdAt), ...(p.state === 'merged' ? { mergedAt: ms(p.mergedAt) } : {}) } : null,
    state, at: STAGES.findLast((s) => REACHED.has(cells[s.id].tone))?.id ?? (f.local === false ? 'pushed' : 'local'), movedAt, stuck, cells,
    ...(ciOff ? { ciOff } : {}),
  };
}

// A merged branch with its date: `at` = when it came into the project's end branch. gone = the branch was deleted after the
// merge, so only its pull request tells of it.
export function doneRow(row, repo, at, gone = false) {
  const col = concludeCol(repo), cells = { ...row.cells, [col]: { ...row.cells[col], at } };
  if (gone) for (const id of ['local', 'pushed']) cells[id] = { ...na('the branch was deleted after the merge') };
  return { ...row, cells, ...(gone ? { machines: [], shots: null } : {}), doneAt: at, doneIn: col };
}

// Delta 2026-12-23 (T-0223): when a merged branch is complete, and since when. Pure; called once per merged row and build.
//   live   true, false or null (not known) = is its merge in the deployed version; fresh = the source gave that version in this round
//   key    first 8 of the merged sha; mergeAt = when it was merged; lastLook = the last round before this one with a fresh answer
//   entry  what was kept for it: { key, at, seen, off? }; off = the first time it read as not deployed any more
//   had    the first-seen note of its deployed cell before this build: { key: 'live:<key>' or 'none:<key>', at }; `live:` is only ever
//          noted from a fresh answer, so it may complete a row also when this answer is old
// Out: complete, at, seen (true = the desk saw it go live, so `at` is the deploy), store (the entry to keep, or null).
export function completeOf({ live, fresh, key, mergeAt, now, entry = null, had = null, lastLook = null, gapMs = 1_500_000 }) {
  const no = (store = null) => ({ complete: false, at: null, seen: false, store });
  const yes = (at, seen) => ({ complete: true, at, seen, store: Number.isFinite(at) ? { key, at, seen } : null });
  if (entry?.key === key) {
    const off = Number.isFinite(entry.off);
    if (fresh && live === false) return no({ ...entry, off: off ? entry.off : now });
    if (!off) return yes(entry.at, entry.seen);
    if (!fresh || live !== true) return no(entry);
    return now - entry.off <= gapMs ? yes(entry.at, entry.seen) : yes(now, true);
  }
  if (live !== true) return no();
  if (had?.key === `live:${key}`) return yes(newest([mergeAt, had.at]), Number.isFinite(had.at) && had.at >= (mergeAt ?? 0));
  if (!fresh) return no();
  if (!had) return yes(mergeAt, false);
  const recent = lastLook !== null && now - lastLook <= gapMs;
  return had.key === `none:${key}` || recent ? yes(now, recent) : yes(newest([mergeAt, lastLook]), false);
}
// A complete branch stays in sight for mergedHours after it turned complete.
export const isRecent = (row, now, mergedHours = 24) => row.complete === true && Number.isFinite(row.completeAt) && now - row.completeAt < mergedHours * HOUR;

// 'shown', or the hidden bucket the row is counted in. A merged row that waits for the deploy is always shown.
export function bucketOf(row, ctx) {
  if (row.state === 'nocommits') return 'nocommits';
  if (row.state === 'merged') return row.complete === false || isRecent(row, ctx.now, ctx.mergedHours) ? 'shown' : 'merged';
  const age = Number.isFinite(row.movedAt) ? ctx.now - row.movedAt : Infinity;
  return age <= (ctx.windowDays ?? 7) * DAY ? 'shown' : 'old';
}
// Most active first (owner 2026-12-22), names break a tie.
export const byOrder = (a, b) => (b.movedAt ?? 0) - (a.movedAt ?? 0) || (a.branch < b.branch ? -1 : a.branch > b.branch ? 1 : 0);
