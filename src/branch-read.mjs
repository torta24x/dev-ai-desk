// Delta 2026-12-22 (T-0208): every read of the Branches page: git, gh, ssh and small files. Read only: no fetch, no
// checkout, no write. Every child process goes through one run(file, args, { cwd, timeoutMs, env, maxBytes }) without a
// shell; text that git or GitHub gave is only parsed, never put in an argument, except a full 40 hex sha.
import { execFile as nodeExecFile } from 'node:child_process';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { isAbsolute, join, resolve as fromDir } from 'node:path';
import { subjectKeys } from './branch-stages.mjs';
import { memo, readRange, readSmall } from './ci-files.mjs';

export const SHA = /^[0-9a-f]{40}$/;
const SEC = 1000, MAX_LINE = 20000, PROOF_BYTES = 64 * 1024, LOG_BYTES = 4 * 1024 * 1024, RUNNING_MS = 3 * 3600_000;
export const RATE_FLOOR = 200;

const no = (why, extra = {}) => Object.assign(new Error(why), { why, ...extra });
// The one word a failed read shows; the raw error text stays out of the page.
export function whyOf(e, tool = 'git') {
  if (e?.why) return e.why;
  if (e?.code === 'ENOENT') return `no ${tool}`;
  if (e?.killed || e?.code === 'ETIMEDOUT' || e?.signal === 'SIGKILL') return 'timeout';
  return 'failed';
}

// Nothing else of the desk's own environment reaches a child. BatchMode: an ssh prompt would wait on the terminal.
export const childEnv = (env = process.env, home = env.HOME) => ({
  PATH: env.PATH ?? '', HOME: home ?? '', LANG: 'C', LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=10', GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1',
});

export function makeRun({ execFile = nodeExecFile } = {}) {
  return (file, args, { cwd, timeoutMs = 15 * SEC, env = childEnv(), maxBytes = 32 * 1024 * 1024, signal } = {}) => new Promise((resolve, reject) => { // 2027-01-01 (T-0425): signal = the stop of the reader ends the child
    const child = execFile(file, args, { cwd, env, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: maxBytes, windowsHide: true, shell: false, encoding: 'utf8', ...(signal ? { signal } : {}) },
      (error, stdout, stderr) => (error ? reject(Object.assign(error, { stderr: String(stderr ?? '') })) : resolve(stdout)));
    child?.stdin?.on?.('error', () => {}); child?.stdin?.end?.();
  });
}
const text = (out) => (typeof out === 'string' ? out : String(out?.stdout ?? out ?? ''));
const lines = (out) => text(out).split('\n').filter(Boolean);
// at = { run, dir, env }: where a git command runs.
const git = (at, args, s = 15) => at.run('git', args, { cwd: at.dir, env: at.env, timeoutMs: s * SEC });
const needSha = (sha) => { if (!SHA.test(sha ?? '')) throw no('bad answer'); return sha; };

const REF_FORMAT = '%(refname)%00%(objectname)%00%(committerdate:unix)%00%(authorname)%00%(contents:subject)%00%(worktreepath)';
export function parseRefs(out) {
  const refs = new Map();
  for (const line of lines(out)) {
    const [ref, sha, unix, by, subject, worktree] = line.split('\0');
    if (SHA.test(sha ?? '')) refs.set(ref, { ref, sha, at: Number(unix) * 1000 || null, by: by ?? '', subject: subject ?? '', worktree: worktree || null });
  }
  return refs;
}
const refPlaces = (remote) => ['refs/heads', ...(remote ? [`refs/remotes/${remote}`] : [])];
export async function gitRefs(at, { remote }) {
  const raw = text(await git(at, ['for-each-ref', `--format=${REF_FORMAT}`, ...refPlaces(remote)]));
  return { raw, refs: parseRefs(raw) };
}
// Delta 2026-12-30 (T-0397): the archive tags of a project, in one call. Only refs/tags/archive/ counts. An annotated tag has a tagger date;
// a lightweight one has only the date of its commit. A tag of a blob or a tree, or one with no commit date, is left out.
const TAG_FORMAT = '%(refname)%00%(objecttype)%00%(objectname)%00%(*objectname)%00%(taggerdate:unix)%00%(*committerdate:unix)%00%(committerdate:unix)';
export function parseTags(out) {
  const tags = new Map();
  for (const line of lines(out)) {
    const [ref, type, sha, peeled, tagger, peeledAt, commitAt] = line.split('\0');
    if (!ref?.startsWith('refs/tags/archive/')) continue;
    const name = ref.slice('refs/tags/'.length), annotated = type === 'tag', at = Number(annotated ? peeledAt : commitAt) * 1000;
    if (!(annotated ? SHA.test(peeled ?? '') : type === 'commit' && SHA.test(sha ?? '')) || !Number.isFinite(at) || at <= 0 || name.length > 200 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) continue;
    const taggerAt = annotated && Number(tagger) > 0 ? Number(tagger) * 1000 : null;
    tags.set(name, { name, sha: annotated ? peeled : sha, annotated, taggerAt, commitAt: at });
  }
  return tags;
}
export async function gitTags(at) {
  return parseTags(await git(at, ['for-each-ref', `--format=${TAG_FORMAT}`, 'refs/tags/archive']));
}
// Full ref names whose tip is in `ref` (a configured ref, or a full sha).
export async function gitMerged(at, { ref, remote }) {
  return new Set(lines(await git(at, ['for-each-ref', '--merged', ref, '--format=%(refname)', ...refPlaces(remote)])));
}
// Delta 2026-12-23 (T-0223): is `sha` in `of`: git says no (1) or does not know one of them (128) = false. No answer at all = null.
export async function gitIsAncestor(at, { sha, of }) {
  try { await git(at, ['merge-base', '--is-ancestor', needSha(sha), needSha(of)]); return true; } catch (e) { return !e.killed && (e.code === 1 || e.code === 128) ? false : null; }
}
export const gitHas = async (at, sha) => { try { await git(at, ['cat-file', '-e', `${needSha(sha)}^{commit}`]); return true; } catch { return false; } };
// true, false, or null = git did not say. A shallow copy cannot prove that a commit is missing.
export const gitShallow = async (at) => { try { return { true: true, false: false }[text(await git(at, ['rev-parse', '--is-shallow-repository'])).trim()] ?? null; } catch { return null; } };
// The first-parent line of a ref, newest first: sha -> { parents, at, subject }. rev-list puts "commit <sha>" before each.
export async function gitFirstParent(at, { sha }) {
  const line = new Map(); let x = null;
  for (const row of text(await git(at, ['rev-list', '--first-parent', '-n', String(MAX_LINE), '--format=%P%x00%ct%x00%s', needSha(sha)])).split('\n')) {
    const id = /^(?:commit )?([0-9a-f]{40})$/.exec(row)?.[1];
    if (id) { x = { parents: [], at: null, subject: '' }; line.set(id, x); continue; }
    const [parents, unix, subject] = row.split('\0');
    if (x && unix) Object.assign(x, { parents: parents.split(' ').filter(Boolean), at: Number(unix) * 1000, subject });
  }
  return line;
}
// When each commit came into a ref: the time of the commit on its first-parent line that brought it, for a merge and for
// all that was merged into the branch before. One call for the whole ref.
// { all: sha -> commit, came: sha -> the commit of the line that brought it }
export async function gitArrivals(at, { sha }) {
  const all = parseOwn(await git(at, ['log', '-n', String(MAX_LINE), '--format=%H %P %ct', needSha(sha)], 20)), line = [];
  for (let x = sha; all.has(x); x = all.get(x).parents[0]) line.push(x);
  return { all, came: arrivals(line, (x) => all.get(x)) };
}
// line = shas, newest first; get(sha) = the commit, or undefined when it is not known here.
export function arrivals(line, get) {
  const came = new Map();
  for (const top of line.toReversed()) {
    const todo = [top];
    while (todo.length) { const x = todo.pop(), c = came.has(x) ? null : get(x); if (!c) continue; came.set(x, top); todo.push(...c.parents); }
  }
  return came;
}
export function parseOwn(out) {
  const own = new Map();
  for (const line of lines(out)) {
    const [ids, subject] = line.split('\0'), parts = ids.trim().split(/ +/), at = Number(parts.pop()) * 1000, sha = parts.shift();
    if (SHA.test(sha ?? '')) own.set(sha, { parents: parts, at, named: parts.length > 1 ? [] : subjectKeys(subject) }); // a merge names the work of others
  }
  return own;
}
// Every commit of any branch that the base does not have, in one call however many branches there are.
export async function gitOwn(at, { base, remote }) {
  return parseOwn(await git(at, ['log', '--format=%H %P %ct%x00%s', '--branches', ...(remote ? [`--remotes=${remote}`] : []), '--not', needSha(base)], 20));
}
// Delta 2026-12-24 (T-0236): is a changed file part of a screen. `extra`: more path starts from the project's `screens` key.
const NO_SCREEN = new Set(['__tests__', 'test', 'tests', 'e2e', 'docs', 'examples', 'dist']);
export function screenPath(path, extra = []) {
  const parts = path.toLowerCase().split('/'), name = parts.at(-1);
  if (parts.some((p) => p.startsWith('.') || NO_SCREEN.has(p)) || /\.(test|spec)\./.test(name)) return false;
  return /\.(tsx|jsx|css|scss|html|svg|vue|svelte)$/.test(name) || (/\.m?js$/.test(name) && parts.slice(0, -1).includes('public')) || extra.some((x) => path.startsWith(x));
}
// sha -> 0 (it lists no file: empty, or a merge), 1 (files, none of a screen) or 2 (a screen file). The paths end here.
export function parseTouched(out, isScreen) {
  const touched = new Map(), all = text(out); let sha = null, first = false;
  for (const part of all.slice(all.indexOf('\x01')).split('\0')) {
    if (part.startsWith('\x01')) { sha = SHA.test(part.slice(1)) ? part.slice(1) : null; first = true; if (sha) touched.set(sha, 0); continue; } // one that cannot be read is left out, with its paths
    const path = first ? part.replace(/^\n/, '') : part; first = false;
    if (sha && path && touched.get(sha) < 2) touched.set(sha, isScreen(path) ? 2 : 1);
  }
  return touched;
}
// What sort of file each commit of gitOwn changed, in one call too.
export async function gitTouched(at, { base, remote, isScreen }) {
  return parseTouched(await git(at, ['log', '--name-only', '-z', '--no-renames', '--format=%x01%H', '--branches', ...(remote ? [`--remotes=${remote}`] : []), '--not', needSha(base)], 20), isScreen);
}
// The git folder all worktrees of a project share, from its files; null when it is not there.
export function commonDir(dir) {
  const own = join(dir, '.git');
  try {
    if (lstatSync(own).isDirectory()) return own;
    const git = fromDir(dir, /^gitdir: (.+)$/m.exec(readSmall(own, 4096).toString('utf8'))[1]);
    return fromDir(git, readSmall(join(git, 'commondir'), 4096).toString('utf8').trim());
  } catch { return null; }
}
// When a branch was made here: the first line of its reflog. The first commit may come much later, and a rebase makes
// every commit new. null = no reflog.
export function branchBegan(common, branch) {
  try { return common ? Number(/> (\d+) [+-]\d{4}(?:\t|\n|$)/.exec(readRange(join(common, 'logs/refs/heads', branch), 0, 1024).toString('utf8').split('\n')[0])[1]) * 1000 : null; } catch { return null; }
}
// Size and time of a reflog file: the same stamp = the same lines.
export function reflogStamp(common, ref) {
  try { const st = lstatSync(join(common, 'logs', ref)); return `${st.size}:${st.mtimeMs}`; } catch { return null; }
}
export function parseWorktrees(out) {
  const by = new Map(); let path = null;
  for (const line of lines(out)) {
    if (line.startsWith('worktree ')) path = line.slice(9);
    else if (line.startsWith('branch ') && path) by.set(line.slice(7), path);
  }
  return by;
}
export const gitWorktrees = async (at) => parseWorktrees(await git(at, ['worktree', 'list', '--porcelain']));
export const gitHeadOf = async (at) => needSha(text(await git(at, ['rev-parse', 'HEAD'], 10)).trim());
export function parseHeads(out) {
  const heads = new Map();
  for (const line of lines(out)) { const m = /^([0-9a-f]{40})\trefs\/heads\/(.+)$/.exec(line); if (m) heads.set(m[2], m[1]); }
  return heads;
}
export const lsRemote = async (at, { remote }) => parseHeads(await git(at, ['ls-remote', '--heads', remote], 25));

const PR_QUERY = `query($owner:String!,$name:String!){rateLimit{cost remaining resetAt} repository(owner:$owner,name:$name){
open:pullRequests(states:OPEN,first:100,orderBy:{field:UPDATED_AT,direction:DESC}){totalCount nodes{number,title,url isDraft createdAt updatedAt headRefName headRefOid baseRefName reviewDecision isCrossRepository
commits(last:1){nodes{commit{oid checkSuites(first:30){totalCount nodes{status conclusion createdAt updatedAt workflowRun{url runNumber workflow{name}}}}}}}}}
done:pullRequests(states:[MERGED,CLOSED],first:100,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{number,title,url state createdAt closedAt mergedAt headRefName headRefOid baseRefName isCrossRepository mergeCommit{oid}}}}}`;
const time = (v) => { const n = Date.parse(v ?? ''); return Number.isFinite(n) ? n : null; };
export function parsePrs(out) {
  let data; try { data = JSON.parse(text(out)).data; } catch { throw no('bad answer'); }
  const open = data?.repository?.open?.nodes, done = data?.repository?.done?.nodes;
  if (!Array.isArray(open) || !Array.isArray(done)) throw no('bad answer');
  const same = (p) => ({ number: p.number, title: p.title ?? '', url: p.url, branch: p.headRefName, head: p.headRefOid, base: p.baseRefName, createdAt: time(p.createdAt) });
  const keep = (p) => p && !p.isCrossRepository && Number.isInteger(p.number) && SHA.test(p.headRefOid ?? '');
  return {
    limit: { remaining: Number(data.rateLimit?.remaining ?? Infinity), resetAt: time(data.rateLimit?.resetAt), cost: data.rateLimit?.cost ?? null },
    over: (data.repository.open.totalCount ?? open.length) > open.length,
    open: open.filter(keep).map((p) => {
      const c = p.commits?.nodes?.[0]?.commit, suites = c?.oid === p.headRefOid ? c.checkSuites : null;
      return { ...same(p), state: 'open', draft: Boolean(p.isDraft), updatedAt: time(p.updatedAt), review: p.reviewDecision ?? null, suites: suites?.nodes ?? [], suiteTotal: suites?.totalCount ?? 0 };
    }),
    done: done.filter(keep).map((p) => ({ ...same(p), state: p.state === 'MERGED' ? 'merged' : 'closed', draft: false, closedAt: time(p.closedAt), mergedAt: time(p.mergedAt), mergeOid: p.mergeCommit?.oid ?? null })),
  };
}
// One GitHub call per project: open PRs with their check suites, and the last 100 merged or closed ones.
export async function ghPrs(at, { gh, github }) {
  const [owner, name] = github.split('/');
  return parsePrs(await at.run(gh, ['api', 'graphql', '-f', `owner=${owner}`, '-f', `name=${name}`, '-f', `query=${PR_QUERY}`], { cwd: at.dir, env: at.env, timeoutMs: 25 * SEC }));
}
// Delta 2026-12-29 (T-0329): what the CI tab asks GitHub Actions, for src/ci-github.mjs. One builder makes every argument list: a GET of one of
// five kinds of path, and nothing else can come out of it. The --jq cuts keep e-mail addresses, runner names and labels inside `gh`.
const CI_PATH = /^(?:rate_limit|repos\/[A-Za-z0-9_][A-Za-z0-9._-]{0,59}\/[A-Za-z0-9._-]{1,60}\/actions\/(?:runs\?per_page=100(?:&page=[2-5])?|runs\/[1-9]\d{0,14}\/attempts\/[1-9]\d{0,2}(?:\/jobs\?per_page=100)?|jobs\/[1-9]\d{0,14}\/logs))$/;
export function ghCiArgs(path, { cut = null, raw = false } = {}) {
  if (typeof path !== 'string' || !CI_PATH.test(path) || path.includes('..')) throw no('bad path');
  return ['api', path, ...(cut ? ['--jq', cut] : []), ...(raw ? ['--allow-escape-sequences'] : [])];
}
const RUN_CUT = '{id, name, title:.display_title, number:.run_number, attempt:.run_attempt, event, status, conclusion, branch:.head_branch, sha:.head_sha, createdAt:.created_at, startedAt:.run_started_at, updatedAt:.updated_at, url:.html_url, actor:.actor.login, path, workflowId:.workflow_id}';
const JOBS_CUT = '{total:.total_count, jobs:[.jobs[]|{id, name, status, conclusion, startedAt:.started_at, completedAt:.completed_at, url:.html_url, steps:[.steps[]?|{number, name, status, conclusion, startedAt:.started_at, completedAt:.completed_at}]}]}';
const LIST_BYTES = 2 * 1024 * 1024;
async function ghCi(at, gh, path, { cut = null, raw = false, s = 30, maxBytes = LIST_BYTES } = {}) {
  const args = ghCiArgs(path, { cut, raw });
  let out; try { out = text(await at.run(gh, args, { cwd: at.dir, env: at.env, timeoutMs: s * SEC, maxBytes })); } catch (e) { throw e?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? no('too_big') : e; }
  if (raw) return out;
  try { return JSON.parse(out); } catch { throw no('bad answer'); }
}
const nat = (v) => Number.isSafeInteger(v) && v > 0, isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const cutText = (v, max) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null), word = (v) => v == null || (typeof v === 'string' && v.length <= 40);
const isoOf = (v) => { const n = typeof v === 'string' ? time(v) : null; return n === null || n <= 0 ? null : new Date(n).toISOString(); }; // GitHub writes year 1 for "not yet"
const badTime = (v) => v != null && (typeof v !== 'string' || time(v) === null);
// .github/workflows/review.yml@refs/heads/main -> review: the file that is the workflow of a run.
const flowFile = (path) => (typeof path === 'string' ? cutText(path.split('@')[0].split('/').at(-1).replace(/\.ya?ml$/, ''), 200) : null);
// One run as RUN_CUT gives it (and as the kept file holds it), or null when a value has a wrong shape.
// Text is cut to its last length only after it was cleaned (src/ci-github.mjs): half a secret is no longer known as one.
export function ciRunRow(x) {
  if (!isObj(x) || !nat(x.id) || !nat(x.attempt) || x.attempt > 999 || !SHA.test(x.sha ?? '') || typeof x.status !== 'string' || !word(x.status) || !word(x.conclusion) || !word(x.event)) return null;
  if ([x.createdAt, x.startedAt, x.updatedAt].some(badTime) || !(x.number == null || nat(x.number)) || [x.name, x.title, x.branch, x.actor, x.url].some((v) => v != null && typeof v !== 'string')) return null;
  const startedAt = isoOf(x.startedAt) ?? isoOf(x.createdAt); if (!startedAt) return null;
  return { id: x.id, workflow: cutText(x.name, 2000), file: flowFile(x.path), flow: nat(x.workflowId) ? x.workflowId : null, title: cutText(x.title, 2000), number: x.number ?? null, attempt: x.attempt, event: x.event || null, status: x.status, conclusion: x.conclusion || null, branch: cutText(x.branch, 2000), sha: x.sha,
    createdAt: isoOf(x.createdAt) ?? startedAt, startedAt, updatedAt: isoOf(x.updatedAt), url: x.url || null, actor: cutText(x.actor, 2000) };
}
const ciStep = (x) => (isObj(x) && nat(x.number) && typeof x.name === 'string' && typeof x.status === 'string' && word(x.status) && word(x.conclusion) && ![x.startedAt, x.completedAt].some(badTime)
  ? { number: x.number, name: cutText(x.name, 2000) ?? `step ${x.number}`, status: x.status, conclusion: x.conclusion || null, startedAt: isoOf(x.startedAt), completedAt: isoOf(x.completedAt) } : null);
export function parseCiJobs(v) {
  if (!isObj(v) || !Array.isArray(v.jobs)) throw no('bad answer');
  const jobs = v.jobs.slice(0, 100).map((x) => (isObj(x) && nat(x.id) && typeof x.name === 'string' && typeof x.status === 'string' && word(x.status) && word(x.conclusion) && ![x.startedAt, x.completedAt].some(badTime)
    ? { id: x.id, name: cutText(x.name, 2000) ?? `job ${x.id}`, status: x.status, conclusion: x.conclusion || null, startedAt: isoOf(x.startedAt), completedAt: isoOf(x.completedAt), url: typeof x.url === 'string' ? x.url : null,
      steps: (Array.isArray(x.steps) ? x.steps : []).slice(0, 500).map(ciStep).filter(Boolean).sort((a, b) => a.number - b.number) } : null));
  return { total: Math.max(jobs.length, nat(v.total) ? v.total : 0), jobs: jobs.filter(Boolean), skipped: jobs.filter((x) => !x).length };
}
// { left, resetAt } of the hour's REST calls. This question is free on GitHub.
export async function ghRate(at, { gh }) {
  const v = await ghCi(at, gh, 'rate_limit', { cut: '.resources.core|{left:.remaining,reset:.reset}' });
  if (!isObj(v) || !Number.isSafeInteger(v.left) || v.left < 0) throw no('bad answer');
  return { left: v.left, resetAt: nat(v.reset) ? v.reset * 1000 : null };
}
// One page of all runs, newest first: { rows, skipped, full }.
export async function ghRunsPage(at, { gh, github, page = 1 }) {
  const v = await ghCi(at, gh, `repos/${github}/actions/runs?per_page=100${page > 1 ? `&page=${page}` : ''}`, { cut: `[.workflow_runs[]|${RUN_CUT}]` });
  if (!Array.isArray(v)) throw no('bad answer');
  const rows = v.slice(0, 100).map(ciRunRow).filter(Boolean);
  return { rows, skipped: Math.min(v.length, 100) - rows.length, full: v.length >= 100 };
}
export async function ghRunAttempt(at, { gh, github, id, attempt }) {
  const row = ciRunRow(await ghCi(at, gh, `repos/${github}/actions/runs/${id}/attempts/${attempt}`, { cut: RUN_CUT }));
  if (!row || row.id !== id || row.attempt !== attempt) throw no('bad answer');
  return row;
}
export const ghRunJobs = async (at, { gh, github, id, attempt }) => parseCiJobs(await ghCi(at, gh, `repos/${github}/actions/runs/${id}/attempts/${attempt}/jobs?per_page=100`, { cut: JOBS_CUT }));
// The log of one ended job as text; over maxBytes = 'too_big'.
export async function ghJobLog(at, { gh, github, job, maxBytes }) {
  const out = await ghCi(at, gh, `repos/${github}/actions/jobs/${job}/logs`, { raw: true, s: 60, maxBytes: maxBytes + 1 });
  if (Buffer.byteLength(out) > maxBytes) throw no('too_big');
  return out;
}
// A cron or tmux PATH may miss the folder gh sits in.
export function findGh(name, { env, home }) {
  if (isAbsolute(name)) return name;
  if ((env.PATH ?? '').split(':').some((d) => d && existsSync(join(d, name)))) return name;
  const own = join(home, '.local/bin', name);
  return existsSync(own) ? own : name;
}

// The commit a server says it runs: one file, one value of 40 hex characters, nothing else is ever asked.
export const SSH_HOST = /^[A-Za-z0-9][A-Za-z0-9._-]*$/, SSH_PATH = /^\/[A-Za-z0-9._/-]+$/, SSH_USER = /^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/, SSH_KEY = /^\/[^\u0000-\u001f\u007f]{1,299}$/;
// 2027-01-01 (T-0425): a user, a port and a key file of a Server connector, each may be absent. keyPath is a full path: the caller has expanded "~/".
export const sshAllowed = (host, path, { user = null, port = null, keyPath = null } = {}) => SSH_HOST.test(host ?? '') && SSH_PATH.test(path ?? '') && !path.includes('..')
  && (user == null || SSH_USER.test(user)) && (port == null || (Number.isInteger(port) && port >= 1 && port <= 65535)) && (keyPath == null || (SSH_KEY.test(keyPath) && !keyPath.split('/').includes('..')));
export const sshArgs = ({ host, user = null, port = null, keyPath = null }, command) => ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10',
  ...(port != null ? ['-p', String(port)] : []), ...(user != null ? ['-l', user] : []), ...(keyPath != null ? ['-i', keyPath, '-o', 'IdentitiesOnly=yes'] : []), '--', host, ...command];
export async function sshSha(at, { host, path, user = null, port = null, keyPath = null }) {
  if (!sshAllowed(host, path, { user, port, keyPath })) throw no('bad config');
  return needSha(text(await at.run('ssh', sshArgs({ host, user, port, keyPath }, ['cat', path]), { cwd: at.dir, env: at.env, timeoutMs: 20 * SEC, maxBytes: 4096 })).trim());
}

const fileStat = (path) => { try { const st = lstatSync(path); return st.isFile() ? st : null; } catch { return null; } };
// Newest file of the folder with a line that matches; the two before it are tried too, with their own time.
export function readDeployLog({ dir, pattern, cache = new Map() }) {
  let names; try { names = readdirSync(dir); } catch { throw no('no log folder'); }
  const files = names.filter((n) => /^[\w.-]+$/.test(n)).map((n) => ({ path: join(dir, n), st: fileStat(join(dir, n)) })).filter((f) => f.st)
    .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, 3);
  for (const { path, st } of files) {
    const sha = memo(cache, path, st, () => {
      let body; try { body = readRange(path, 0, Math.min(st.size, LOG_BYTES)).toString('utf8'); } catch { return null; }
      for (const line of body.split('\n')) { const m = pattern.exec(line.replace(/\r$/, '')); if (m && SHA.test(m[1] ?? '')) return m[1]; }
      return null;
    });
    if (sha) return { sha, at: Math.round(st.mtimeMs) };
  }
  throw no('no commit in the log');
}

// A <sha8>-stages.log: only "A3 start 08:23:13" and "A3 rc=1 08:42:08" count, and the last line of a step decides for
// it, so a step that was run again reads as its newest run. null = no such line.
export function parseProof(body) {
  const last = new Map(); // step -> its last rc, or null while it has only started
  for (const line of body.split('\n')) {
    const m = /^(A\d{1,2}) (?:start|rc=(-?\d{1,6})) \d{2}:\d{2}:\d{2}\r?$/.exec(line);
    if (m) { last.delete(m[1]); last.set(m[1], m[2] === undefined ? null : Number(m[2])); }
  }
  if (!last.size) return null;
  const going = [...last].findLast(([, rc]) => rc === null)?.[0];
  const ended = [...last].filter(([, rc]) => rc !== null).sort((a, b) => a[0].slice(1) - b[0].slice(1));
  const steps = ended.map(([k, rc]) => `${k} ${rc ? `rc ${rc}` : 'ok'}`), bad = ended.find(([, rc]) => rc !== 0)?.[0];
  return bad ? { kind: 'failed', step: bad, steps } : going ? { kind: 'going', step: going, steps } : { kind: 'passed', step: null, steps };
}
// Local proof of any commit, from file names read once per read: replay stamps and preflight result files.
// find(tip, own) -> { kind, at, step, steps, older } or null.
export function readStamps({ replayHome, preflightDir = null, now, cache = new Map() }) {
  let ok = true;
  const list = (dir, must) => { try { return readdirSync(dir); } catch (e) { if (must || e.code !== 'ENOENT') ok = false; return []; } };
  if (!existsSync(replayHome)) ok = false;
  const stamps = Object.fromEntries(['green', 'tried'].map((k) => [k, new Set(list(join(replayHome, k), false).filter((n) => /^[0-9a-f]{40}\.json$/.test(n)).map((n) => n.slice(0, 40)))]));
  const logs = new Set(preflightDir ? list(preflightDir, true).filter((n) => /^[0-9a-f]{8}-stages\.log$/.test(n)).map((n) => n.slice(0, 8)) : []);
  function of(sha) {
    const kind = ['green', 'tried'].find((k) => stamps[k].has(sha));
    const st = kind && fileStat(join(replayHome, kind, `${sha}.json`));
    const stamp = st ? { kind, at: Math.round(st.mtimeMs), step: null, steps: [] } : null;
    if (!logs.has(sha.slice(0, 8))) return stamp;
    const path = join(preflightDir, `${sha.slice(0, 8)}-stages.log`), ls = fileStat(path);
    const got = ls && memo(cache, path, ls, () => { try { return parseProof(readRange(path, 0, Math.min(ls.size, PROOF_BYTES)).toString('utf8')); } catch { return null; } });
    if (!got || (stamp && stamp.at >= ls.mtimeMs)) return stamp;
    return { ...got, kind: got.kind !== 'going' ? got.kind : now - ls.mtimeMs < RUNNING_MS ? 'running' : 'unfinished', at: Math.round(ls.mtimeMs) };
  }
  return {
    get ok() { return ok; },
    find(tip, own) {
      const hit = of(tip); if (hit) return hit;
      let last = null;
      for (const sha of own ?? []) if (sha !== tip) { const p = of(sha); if (p && (!last || p.at > last.at)) last = p; }
      return last ? { ...last, older: true } : null;
    },
  };
}
