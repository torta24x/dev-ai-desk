// Delta 2026-12-22 (T-0208): the cache behind the Branches page. A read starts only when a viewer asks and the cache is
// old; nobody watching = no child process. One read at a time for every viewer: local git of every project, then
// GitHub, then the dev server's commit, so a slow source never holds up a quick one.
// Delta 2026-12-24 (T-0235): each local proof run and each CI attempt of a branch, in row.runs; the rules and the file reader stand in src/branch-runs.mjs.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { STAGES, ROW_STATES, baseCol, branchPrefixes, bucketOf, byOrder, cleanText, completeOf, concludeCol, doneRow, isHidden, isRecent, kindOf, mergeOf, refName, rowId, rowOf, shotsOf, ticketIndex, ticketOf } from './branch-stages.mjs';
import { foreignTo, isBase } from '../public/branch-about.js';
import { dayStart, isWindowId, tagTarget, whenOf, windowStart, zoneOf } from './branch-when.mjs'; // Delta 2026-12-30 (T-0397)
import * as rd from './branch-read.mjs';
import { askMemory, history, lifeOf, projectRuns, readReflog, trailOf } from './branch-events.mjs';
import * as rn from './branch-runs.mjs';
import { KEPT_MS, LEDGER_GONE_MAX, cleanAnswers, cleanComplete, cleanLedger, cleanLooks, cleanMerged, cleanRunlog, fromKept, ledgerKey, toKeep } from './branch-kept.mjs';
import { countShots, shotSettings } from './branch-shots.mjs';
import { step } from './stop-marks.mjs'; // Δ 2026-12-24 (T-0245): names the steps for the loop-lag line; log only
import { siteOf } from './connectors-contract.mjs'; // T-0425: what this machine is called, and its zone
import { machinesOf } from './board-config.mjs';
import { cleanNote, offOf, readCiState } from './branch-ci-state.mjs'; // Delta (T-0276): is the CI of a project off, and why

const MIN = 60_000, DAY = 24 * 60 * MIN;
const READ_MAX_MS = 150_000, MIN_GAP_MS = 15_000, FIRST_WAIT_MS = 8000, KEEP_MERGED = 3000, HUES = 8, DONE_MAX = 10;
const RUNS_EVERY_MS = 2 * MIN, ALL_KEPT_MS = 10 * MIN;
const DONE_SENT = 200; // complete branches of one project that the page gets for its "Done" switch
const ATTEMPTS_MAX = 6, API_HOUR = 120, REST_FLOOR = 1000, REST_MS = 10 * MIN; // GitHub REST calls for older attempts and red job names
const NAMES_MAX = 2; // workflow names asked in one go, each its own call
const COUNT_KEEP_MS = 5 * MIN, COUNT_WAIT_MS = 20_000;
const WAIT_MS = [2, 4, 8, 10].map((n) => n * MIN); // after a failed GitHub or remote read
const TRY_MS = [MIN / 2, MIN, ...WAIT_MS]; // the same until the first good one of this process: often the network is late after a restart
const IN_MAX = 50; // new questions of one round: is this merge in the deployed version
const slackOf = (ms) => Math.min(1000, ms / 10);
const NAME = /^[A-Za-z0-9._ -]{1,40}$/, REMOTE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,39}$/, REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
const SLUG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,59}\/[A-Za-z0-9._-]{1,60}$/;
const MARKED = /[\u0000-\u001f\u007f-\u009f]/;
const num = (v, d, floor = 0) => (Number(v) > 0 ? Math.max(Number(v), floor) : d);
const tilde = (p, home) => (typeof p === 'string' && (p === '~' || p.startsWith('~/')) ? join(home, p.slice(1)) : p);
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };

function checkDeploy(d, home) {
  const kind = d?.kind ?? 'none';
  if (kind === 'none') return { kind };
  const from = d.from === 'main' ? 'main' : 'dev';
  if (kind === 'ssh') {
    const fallback = d.fallback && d.fallback.kind !== 'ssh' ? checkDeploy(d.fallback, home) : { kind: 'none' };
    const more = { user: d.user ?? null, port: d.port ?? null, keyPath: d.keyPath == null ? null : tilde(d.keyPath, home) }; // T-0425: absent = the host alone, as before
    return { kind, from, ok: rd.sshAllowed(d.host, d.path, more), host: d.host, path: d.path, ...more, everyMs: num(d.everyMs, 5 * MIN, MIN), fallback };
  }
  const dir = tilde(d.dir, home);
  if (!['head', 'log'].includes(kind) || typeof dir !== 'string' || !isAbsolute(dir)) return { kind: 'bad', from };
  if (kind === 'head') return { kind, from, dir };
  try { return { kind, from, dir, pattern: new RegExp(d.pattern) }; } catch { return { kind: 'bad', from }; }
}
// One project from the config. A value that may not reach an argument list makes it "not readable"; the others go on.
function checkRepo(r, home) {
  const dir = tilde(r.dir, home), ref = (v) => v == null || (REF.test(v) && !v.includes('..'));
  const ghDir = r.ghDir == null ? null : tilde(r.ghDir, home); // Delta 2026-12-31 (T-0413): the gh folder with the sign-in of this project
  const bad = typeof dir !== 'string' || !isAbsolute(dir) || (r.ghDir != null && (typeof ghDir !== 'string' || !isAbsolute(ghDir) || ghDir.length > 300 || /[\x00-\x1f\x7f]/.test(ghDir))) || (r.remote != null && !REMOTE.test(r.remote)) || (r.github != null && !SLUG.test(r.github)) || !ref(r.dev) || !ref(r.main);
  return { name: r.name, bad, dir, ghDir: bad ? null : ghDir, remote: r.remote ?? null, github: r.github ?? null, dev: r.dev ?? null, main: r.main ?? null,
    ci: Array.isArray(r.ci) ? r.ci.filter((x) => typeof x === 'string') : [], ciOffNote: cleanNote(r.ciOffNote), proof: r.proof === true,
    screens: Array.isArray(r.screens) ? r.screens.filter((x) => typeof x === 'string' && x && x.length <= 100 && !isAbsolute(x) && !x.split('/').includes('..')).slice(0, 20) : [], // only compared, never an argument
    deploy: checkDeploy(r.deploy, home), private: r.private !== false };
}
const naOf = (r) => STAGES.map((s) => s.id).filter((id) => ({ proof: !r.proof, pushed: !r.remote, pr: !r.github, ci: !r.github || !r.ci.length,
  review: !r.github, dev: !r.dev, deployed: r.deploy.kind === 'none', main: !r.main || Boolean(r.dev) })[id]); // a project with dev ends there

export function openBranches({ config = {}, example = {}, dataDir, home, tickets = () => [], steps = null, run: runGiven = rd.makeRun(), now = Date.now, env = process.env } = {}) {
  // 2027-01-01 (T-0425): after stop() no child starts, neither here nor by the tools that hub() and the sources gave away; those that run are killed.
  const ender = new AbortController(), ended = () => ender.signal.aborted;
  const run = async (file, args, opts = {}) => { if (ended()) throw Object.assign(new Error('stopped'), { why: 'stopped' }); return runGiven(file, args, { ...opts, signal: ender.signal }); };
  const c = { ...(example?.branches ?? {}), ...(config.branches ?? {}) };
  const enabled = c.enabled === true;
  const refreshMs = num(c.refreshMs, MIN, 30_000), stuckMs = num(c.stuckMs, 120 * MIN);
  const windowDays = num(c.windowDays, 7), mergedHours = num(c.mergedHours, 24), doneHours = num(c.doneHours, 48);
  const { helpers, hide } = branchPrefixes(c); // helpers only mark a commit of another branch; hide = these make no row (T-0246)
  const replayHome = tilde(c.replayHome ?? null, home) /* null = no replay stamps are read */, preflightDir = tilde(c.preflightDir ?? null, home);
  const replayRoots = c.replayRoots ?? config.ci?.replayRoots ?? example?.ci?.replayRoots ?? [];
  const site = siteOf(config, { home, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }), machine = site.machine, others = machinesOf(config);
  const kidEnv = rd.childEnv(env, home), envOf = (repo) => (repo.ghDir ? { ...kidEnv, GH_CONFIG_DIR: repo.ghDir } : kidEnv), gh = rd.findGh(typeof c.gh === 'string' && c.gh && !c.gh.startsWith('-') ? c.gh : 'gh', { env, home });
  const shotSet = shotSettings(c.shots, { home, warn: () => {} }), shots = shotSet.roots.length > 0; // the server says what it refused
  let roundAt = 0; const late = () => ended() || now() - roundAt > READ_MAX_MS; // one round of reads ends after this long, or with the stop
  let calls = 0, startedAt = null, endedAt = null, busy = null, first = true;
  const counted = (...a) => { calls += 1; return run(...a); };
  const complain = (where, why, e) => ended() || console.error(`branches: ${where}: ${why}${e?.stderr ? ` (${e.stderr.replace(/\/\/[^@\s/]*@/g, '//').replace(/\s+/g, ' ').slice(0, 200)})` : ''}`);

  const unread = (has) => (has ? { ok: false, at: null, why: 'not read yet' } : { ok: true, at: null, why: null }); // a source a project does not have is not a failure
  const projects = [], names = new Set();
  for (const [place, r] of (enabled && Array.isArray(c.repos) ? c.repos : []).entries()) {
    if (!r || !NAME.test(r.name ?? '') || names.has(r.name)) { complain('config', 'a project with a bad or repeated name is left out'); continue; }
    names.add(r.name);
    const repo = checkRepo(r, home);
    if (repo.bad) complain(repo.name, 'a config value is not allowed');
    projects.push({ repo, hue: place % HUES, at: { run: counted, dir: repo.dir, env: envOf(repo) }, keep: new Map(), tags: null, whens: new Map(), liveNow: new Set(), headOf: new Map(), proofOf: new Map(), late: false, hubAt: 0, rows: [], finished: [], gone: new Set(), lastLook: null, fresh: false, heardRemote: false, fallback: false, asked: new Set(), shallow: null, notIn: new Set(), facts: new Map(), trails: new Map(), lives: new Map(), runs: { at: null, list: null, askedAt: null }, listed: new Set(), turn: 0, skipped: 0, dirs: new Map(),
      git: null, heads: null, prs: null, live: null, hold: {}, got: new Set(), said: {}, ssh: { askedAt: null, good: null, why: null, fails: 0 }, logs: new Map(), ci: { askedAt: null, at: null, state: null },
      read: { git: { ok: false, at: null, why: 'not read yet' }, remote: unread(repo.remote), gh: unread(repo.github),
        base: { ref: repo[baseCol(repo)] ?? null, sha: null, fetchedAt: null, behindRemote: null }, deploy: { ...unread(repo.deploy.kind !== 'none'), sha: null, source: null }, proof: { ok: true, at: null } } });
  }

  const allNames = projects.flatMap(({ repo }) => [repo.name, repo.github, repo.dir]); // which words in a ticket name a project of this desk
  const proofs = projects.some((p) => p.repo.proof && !p.repo.bad) ? rn.openProofs({ preflightDir, replayRoots, replayHome, home, now, everyMs: RUNS_EVERY_MS - slackOf(RUNS_EVERY_MS) }) : null;

  // ---- first-seen times and merged PRs, kept over a restart ----
  const stateFile = dataDir ? join(dataDir, 'branches-state.json') : null;
  let state = { v: 1, seen: {}, merged: {} }, saved = '';
  if (enabled && stateFile && existsSync(stateFile)) {
    try {
      const s = JSON.parse(readFileSync(stateFile, 'utf8')), obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
      if (s?.v !== 1 || ![s.seen, s.merged].every(obj) || ![...Object.values(s.seen), ...Object.values(s.merged)].every(obj)) throw new Error('shape');
      state = s; saved = JSON.stringify(s);
    } catch { complain('state file', 'not readable, starting empty'); }
  }
  state.merged = cleanMerged(state.merged); state.answers = cleanAnswers(state.answers); state.complete = cleanComplete(state.complete); state.looks = cleanLooks(state.looks); state.runlog = cleanRunlog(state.runlog); state.ledger = cleanLedger(state.ledger);
  // Without a prototype, so a branch named __proto__ is a key like any other.
  const plain = (x) => Object.assign(Object.create(null), x);
  state.complete = plain(Object.fromEntries(Object.entries(state.complete).map(([name, x]) => [name, plain(x)])));
  for (const p of projects) {
    p.lastLook = [state.looks[p.repo.name], state.answers[p.repo.name]?.deploy?.at].find(Number.isFinite) ?? null; // before this process looked
    const { gh: hub, remote, runs, deploy, ci } = p.repo.bad ? {} : fromKept(state.answers[p.repo.name], p.repo, now());
    if (hub) { p.prs = hub.v; p.read.gh.at = hub.at; }
    if (remote) { p.heads = remote.v; p.read.remote.at = remote.at; }
    if (runs) p.runs = { at: runs.at, list: runs.v, askedAt: null };
    if (ci) p.ci = { askedAt: null, at: ci.at, state: ci.v };
    if (deploy) { p.ssh.good = { sha: deploy.v, at: deploy.at }; p.ssh.why = 'not read yet'; p.read.deploy.at = deploy.at; }
  }
  // A good answer is kept for the next start; the file is written at the end of the round.
  const keep = (p, key, v) => { (state.answers[p.repo.name] ??= {})[key] = toKeep(key, p.repo, v, now()); };
  function save() {
    updateLedger();
    const known = new Set(projects.flatMap((p) => [...p.rows, ...p.finished].map((r) => `${p.repo.name}\n${r.branch}`)));
    const unsure = new Set(projects.filter((p) => !p.git).map((p) => p.repo.name)); // never read since the start: keep its times
    for (const k of Object.keys(state.seen)) if (!known.has(k) && !unsure.has(k.split('\n')[0])) delete state.seen[k];
    for (const of of [state.answers, state.complete, state.looks, state.ledger]) for (const k of Object.keys(of)) if (!names.has(k)) delete of[k];
    for (const [name, of] of Object.entries(state.runlog)) { if (!names.has(name)) delete state.runlog[name]; else if (!unsure.has(name)) for (const branch of Object.keys(of)) if (!known.has(`${name}\n${branch}`)) delete of[branch]; }
    const cut = rn.cutRunlog(state.runlog, { drawn: new Set(projects.flatMap((p) => (p.git ? drawnRows(p).map((r) => r.branch) : Object.keys(state.runlog[p.repo.name] ?? {})).map((b) => `${p.repo.name}\n${b}`))) }); if (cut) console.error(`branches: kept runs: ${cut} cut, the log was too large`);
    for (const p of projects) if (p.fresh) p.lastLook = state.looks[p.repo.name] = now();
    const body = JSON.stringify(state);
    if (!stateFile || body === saved) return;
    try { writeFileSync(`${stateFile}.tmp`, body, { mode: 0o600 }); renameSync(`${stateFile}.tmp`, stateFile); saved = body; } catch (e) { complain('state file', `not written: ${e.code ?? 'error'}`); }
  }
  const seenIn = (name) => (branch, stage, key, firstAt) => {
    const of = (state.seen[`${name}\n${branch}`] ??= {}), had = of[stage];
    if (had?.key !== key) of[stage] = { key, at: had ? now() : firstAt };
    return of[stage].at;
  };
  function keepMerged(p, done) {
    const kept = (state.merged[p.repo.name] ??= {});
    for (const x of done) if (x.state === 'merged') kept[x.head] = { number: x.number, base: x.base, mergedAt: x.mergedAt, mergeOid: x.mergeOid, branch: x.branch };
    const all = Object.entries(kept);
    if (all.length > KEEP_MERGED) state.merged[p.repo.name] = Object.fromEntries(all.sort((a, b) => b[1].mergedAt - a[1].mergedAt).slice(0, KEEP_MERGED));
  }

  // ---- one source read: its health, and one console line when the reason changes ----
  async function source(p, key, tool, fn) {
    try { const v = await fn(); p.read[key] = { ...p.read[key], ok: true, at: now(), why: null }; delete p.said[key]; return v; }
    catch (e) {
      const why = rd.whyOf(e, tool);
      p.read[key] = { ...p.read[key], ok: false, why };
      if (p.said[key] !== why) { p.said[key] = why; complain(`${p.repo.name} ${key}`, why, e); }
      return null;
    }
  }
  // The answer to a question about commits stays true while its key (refs, shas) is the same.
  async function kept(p, name, key, fn) {
    const had = p.keep.get(name); if (had?.key === key) return had.value;
    let value = null; try { value = await fn(); } catch (e) { complain(`${p.repo.name} ${name}`, rd.whyOf(e), e); p.subWhy ??= rd.whyOf(e); return null; }
    p.keep.set(name, { key, value }); return value;
  }
  const resolve = (refs, ref) => (ref ? (refs.get(`refs/heads/${ref}`) ?? refs.get(`refs/remotes/${ref}`))?.sha ?? null : null);

  // Delta 2026-12-30 (T-0397): the archive tags, once a round. A failed read keeps the last tags, says so once, and never fails the git read of the project.
  async function readTags(p) {
    try { p.tags = await rd.gitTags(p.at); delete p.said.tags; }
    catch (e) { const why = rd.whyOf(e); if (p.said.tags !== why) { p.said.tags = why; complain(`${p.repo.name} tags`, why, e); } }
  }
  async function readGit(p) {
    const { repo, at } = p, goodAt = p.read.git.at; p.subWhy = null; p.gitNow = false; p.fresh = false; p.heardRemote = false; p.asked = new Set();
    const got = await source(p, 'git', 'git', async () => {
      if (repo.bad || !isDir(repo.dir)) throw Object.assign(new Error('dir'), { why: 'not readable' });
      return rd.gitRefs(at, repo);
    });
    if (!got) return;
    const { raw, refs } = got, base = resolve(refs, repo[baseCol(repo)]);
    await readTags(p);
    const inRef = (col) => (resolve(refs, repo[col]) ? kept(p, `in ${col}`, raw, () => rd.gitMerged(at, { ref: repo[col], remote: repo.remote })) : null);
    const git = { raw, refs, base, dev: await inRef('dev'), main: await inRef('main') };
    const end = resolve(refs, repo[concludeCol(repo)]);
    git.line = base && await kept(p, 'base line', base, () => rd.gitFirstParent(at, { sha: base }));
    const common = rd.commonDir(repo.dir), moved = (ref) => ref.startsWith('refs/heads/') && lifeIn(p, common, ref.slice(11), refs.get(ref)?.sha).work !== null; // on the base line, with a merge before
    const merged = [...(git[concludeCol(repo)] ?? [])].some((ref) => git.line && (!git.line.has(refs.get(ref)?.sha) || moved(ref))); // only then is there a merge to date
    const into = end && merged ? await kept(p, 'end times', end, () => rd.gitArrivals(at, { sha: end })) : null;
    git.end = end; git.into = into;
    git.own = base && await kept(p, 'own commits', `${base}\n${raw}`, () => rd.gitOwn(at, { base, remote: repo.remote }));
    // Delta 2026-12-24 (T-0236): after a failed read the last answer still holds for the commits it knows.
    git.touch = git.own && (await kept(p, 'own files', `${base}\n${raw}`, () => rd.gitTouched(at, { base, remote: repo.remote, isScreen: (path) => rd.screenPath(path, repo.screens) })) ?? p.keep.get('own files')?.value ?? null);
    try { git.worktrees = await rd.gitWorktrees(at); } catch (e) { git.worktrees = new Map(); p.subWhy ??= rd.whyOf(e); }
    if (p.subWhy) p.read.git = { ok: false, at: goodAt, why: p.subWhy }; // the branches are there, but not all that is said of them
    p.git = git; p.gitNow = true; p.walks = new Map(); p.lines = new Map();
    p.read.base = { ...p.read.base, sha: base?.slice(0, 8) ?? null };
    if (repo.deploy.kind === 'ssh' ? !sshDue(p) || (p.ssh.good && !p.live) : repo.deploy.kind !== 'none') await readDeploy(p);
  }

  // ---- the live commit ----
  const sshDue = (p) => p.repo.deploy.kind === 'ssh' && p.repo.deploy.ok && (p.ssh.askedAt === null || now() - p.ssh.askedAt >= Math.min(p.repo.deploy.everyMs, (!p.got.has('ssh') && TRY_MS.slice(0, 2)[p.ssh.fails - 1]) || Infinity));
  async function askSsh(p) {
    p.ssh.askedAt = now(); p.ssh.next = null; // the new answer counts from the last build of the round on, which then knows it is fresh
    try { p.ssh.next = { sha: await rd.sshSha(p.at, p.repo.deploy), at: now() }; p.got.add('ssh'); keep(p, 'deploy', p.ssh.next.sha); }
    catch (e) { const why = rd.whyOf(e, 'ssh'); p.ssh.fails += 1; if (p.ssh.why !== why) complain(`${p.repo.name} dev server`, why, e); p.ssh.why = why; }
  }
  async function liveFrom(p, d) {
    if (d.kind === 'head') return { sha: await rd.gitHeadOf({ ...p.at, dir: d.dir }), at: now(), source: 'live folder' };
    if (d.kind === 'log') return { ...rd.readDeployLog({ dir: d.dir, pattern: d.pattern, cache: p.logs }), source: 'nightly log' };
    throw Object.assign(new Error('deploy'), { why: 'bad config' });
  }
  async function readDeploy(p, took = false) { // took: the server answered in this round
    const d = p.repo.deploy; let v = null, why = null;
    try {
      if (d.kind !== 'ssh') v = await liveFrom(p, d);
      else {
        why = d.ok ? p.ssh.why : 'bad config';
        v = p.ssh.good ? { ...p.ssh.good, source: 'dev server' } : d.fallback.kind !== 'none' ? await liveFrom(p, d.fallback) : null;
      }
    } catch (e) { why ??= rd.whyOf(e); }
    if (v) {
      p.subWhy = null;
      const inIt = await kept(p, 'live', `${v.sha}\n${p.git.raw}`, () => rd.gitMerged(p.at, { ref: v.sha, remote: p.repo.remote }));
      const line = inIt && await kept(p, 'live line', v.sha, () => rd.gitFirstParent(p.at, { sha: v.sha }));
      p.live = inIt ? { inIt, line: line ?? new Set() } : null;
      if (p.subWhy) why = p.subWhy === 'failed' && !inIt ? 'commit not in the local copy' : p.subWhy; // git refuses a sha it does not have with a plain failure
    } else p.live = null;
    p.liveSha = v?.sha ?? null;
    p.fresh = Boolean(v) && (d.kind !== 'ssh' || took); p.fallback = Boolean(v) && d.kind === 'ssh' && !p.ssh.good;
    p.read.deploy = { ok: !why, at: v?.at ?? p.read.deploy.at, sha: v?.sha.slice(0, 8) ?? null, source: v?.source ?? p.read.deploy.source, ...(why ? { why } : {}) };
  }

  // Delta 2026-12-23 (T-0223): a pull request whose merge commit is not on the first-parent line of the deployed version may still be in it.
  // Asked once for each merge and version. "No" holds only when this copy has the version and its whole history.
  const inKey = (oid) => `merge ${oid}`;
  function inLive(p, pr, inIt) {
    const oid = pr?.state === 'merged' ? pr.mergeOid : null;
    if (inIt === true || p.live.line.has(oid)) return true;
    if (!rd.SHA.test(oid ?? '')) return inIt;
    const had = p.keep.get(inKey(oid)); if (had?.key === p.liveSha) return had.value;
    p.notIn.add(oid); return null;
  }
  // Its question to git is open: not asked yet, or no answer came. A shallow copy never gets one, so there is nothing to wait for.
  const asking = (p, f) => f.live === null && Boolean(p.live) && p.shallow !== true && p.notIn.has(f.pr?.mergeOid);
  async function askIn(p) {
    const list = p.live ? [...p.notIn].filter((x) => !p.asked.has(`${x} ${p.liveSha}`)).slice(0, IN_MAX - p.asked.size) : []; if (!list.length) return false;
    const of = p.liveSha; let sure = null; // no answer is asked again in the next round
    for (const sha of list) {
      if (late()) { p.late = true; break; } // the rest is asked in the next round, this project first
      p.asked.add(`${sha} ${of}`); let value = await rd.gitIsAncestor(p.at, { sha, of });
      if (value === false) { p.shallow ??= await rd.gitShallow(p.at); sure ??= p.shallow === false && await rd.gitHas(p.at, of); if (!sure) value = null; }
      if (value !== null) p.keep.set(inKey(sha), { key: of, value });
    }
    return true;
  }
  async function buildAll(p) { build(p); if (await askIn(p)) build(p); }

  // ---- GitHub: the remote heads, then one call for the PRs and their CI ----
  async function held(p, key, tool, fn) {
    const h = p.hold[key]; if (h && now() < h.until) return null;
    const v = await source(p, key, tool, fn);
    if (v) p.got.add(key);
    const waits = p.got.has(key) ? WAIT_MS : TRY_MS, fails = (h?.fails ?? 0) + 1;
    p.hold[key] = v ? null : { fails, soon: waits === TRY_MS && fails === 1, until: now() + waits[Math.min(fails, waits.length) - 1] };
    return v;
  }
  // How often a round may start: sooner once after a failed first read.
  const everyMs = () => (projects.some((p) => p.hold.gh?.soon || p.hold.remote?.soon || (!p.got.has('ssh') && p.ssh.fails === 1)) ? Math.min(refreshMs, TRY_MS[0]) : refreshMs);
  // The last good answer holds for a day when the source cannot be read; `read` still says so, and from when it is.
  const answered = (p, key) => p.read[key].ok || (Boolean(key === 'gh' ? p.prs : p.heads) && p.read[key].at !== null && now() - p.read[key].at <= KEPT_MS);
  async function readHub(p) {
    const { repo, at } = p; p.hubAt = now();
    if (repo.remote) {
      const heads = await held(p, 'remote', 'git', () => rd.lsRemote(at, repo));
      if (heads) { p.heads = heads; p.heardRemote = true; keep(p, 'remote', heads); }
    }
    if (repo.github) {
      let limit = null;
      const prs = await held(p, 'gh', 'gh', async () => {
        const v = await rd.ghPrs(at, { gh, github: repo.github }); keepMerged(p, v.done);
        if (v.limit.remaining < rd.RATE_FLOOR) { limit = v.limit; throw Object.assign(new Error('limit'), { why: 'rate limit' }); }
        return v;
      });
      if (limit) Object.assign(p.hold.gh, { soon: false, until: Math.max(p.hold.gh.until, limit.resetAt ?? 0) });
      if (prs) { p.prs = prs; keep(p, 'gh', prs); if (prs.over) p.read.gh.why = 'over 100 open PRs'; }
    }
    p.late = ['remote', 'gh'].some((k) => p.read[k].why === 'timeout');
  }

  // ---- facts of one branch, from what is in memory ----
  function ownOf(p, tip) {
    if (!p.git.own) return null;
    if (p.walks.has(tip)) return p.walks.get(tip);
    const shas = new Set(), edge = new Set(), todo = [tip];
    while (todo.length) {
      const sha = todo.pop(); if (shas.has(sha)) continue;
      const x = p.git.own.get(sha); if (!x) { edge.add(sha); continue; }
      shas.add(sha); todo.push(...x.parents);
    }
    const v = { shas, edge }; p.walks.set(tip, v); return v;
  }
  // What the branch itself did: the tickets its commits name and the time of the first one. Only the first-parent line
  // counts, so a branch merged in keeps its own, and the line ends at the nearest tip of another branch, so a branch cut
  // from an open one does too. Two branches at the same tip both count it.
  // Delta 2026-12-25 (T-0246): it ends also at `born`, where its own reflog says it was cut, while another branch still owes the commits under it (lead ruling 26 Dec).
  function lineOf(p, tip, branch, tips, born = null, owing = []) {
    const named = new Set(), touched = new Set(); let firstAt = null, sha = tip, above = null;
    for (let x = p.git.own?.get(sha); x; above = sha, sha = x.parents[0], x = p.git.own.get(sha)) {
      if (sha !== tip && ((sha === born && owedElsewhere(p, born, above, branch, owing)) || tips.get(sha)?.some((b) => b !== branch))) break;
      for (const k of x.named) named.add(k);
      touched.add(p.git.touch?.get(sha));
      if (firstAt === null || x.at < firstAt) firstAt = x.at;
    }
    const screen = touched.has(2) ? true : !touched.size || touched.has(undefined) ? undefined : touched.has(1) ? false : null;
    return { named: [...named], firstAt, cut: sha, screen }; // cut: the commit under its own ones; screen: see branch-stages.mjs
  }
  // Does another branch count the commits from `born` down as its own? Only by its first-parent line, as lineOf counts. A branch that also has the commit
  // `above` is this one or stands on it, and one cut at `born` too would point back here: then nobody would owe them.
  function owedElsewhere(p, born, above, branch, owing) {
    return owing.some((o) => o.name !== branch && firstLine(p, o.sha).has(born) && !firstLine(p, o.sha).has(above) && o.cut() !== born);
  }
  function firstLine(p, tip) {
    let line = p.lines.get(tip); if (line) return line;
    line = new Set(); for (let sha = tip, x = p.git.own.get(sha); x; sha = x.parents[0], x = p.git.own.get(sha)) line.add(sha);
    p.lines.set(tip, line); return line;
  }
  // Own commits of the tip that `sha` does not have; null when the two cannot be compared from here.
  function aheadOf(p, own, sha) {
    if (!own || !sha) return null;
    if (own.shas.has(sha)) return own.shas.size - ownOf(p, sha).shas.size;
    return own.edge.has(sha) || p.git.line?.has(sha) ? own.shas.size : null;
  }
  // A merged PR by its head: all of it when it is among the last 100, else what the desk kept.
  const mergedPr = (p, head, done) => {
    const k = state.merged[p.repo.name]?.[head];
    return k && (done.find((x) => x.number === k.number) ?? { ...k, head, title: '', url: `https://github.com/${p.repo.github}/pull/${k.number}`, state: 'merged', draft: false, createdAt: null, closedAt: k.mergedAt });
  };
  function prOf(p, branch, tip, open, done) {
    const { repo } = p, kept = state.merged[repo.name] ?? {}, end = refName(repo[concludeCol(repo)], repo.remote), full = (head) => mergedPr(p, head, done);
    const same = Object.hasOwn(kept, tip) ? full(tip) : null;
    if (same?.base === end) return same;
    const mine = open.find((x) => x.branch === branch) ?? done.filter((x) => x.branch === branch).sort((a, b) => b.number - a.number)[0];
    if (mine?.state === 'open' || !same) {
      if (mine) return mine;
      const old = Object.entries(kept).filter(([, k]) => k.branch === branch).sort((a, b) => b[1].number - a[1].number)[0];
      return old ? full(old[0]) : null;
    }
    return same;
  }
  // The reflog of a branch is read again only when its file changed.
  function lifeIn(p, common, branch, tip) {
    const stamp = common && rd.reflogStamp(common, `refs/heads/${branch}`); if (!stamp) return { fresh: false, work: null, cut: null };
    const key = `${stamp} ${tip}`, had = p.lives.get(branch); if (had?.key === key) return had.life;
    const life = lifeOf(common, branch, tip, p.repo.remote); p.lives.set(branch, { key, life }); return life;
  }
  function build(p) { return step('branches build', () => buildNow(p)); }
  function buildNow(p) {
    if (!p.git) return;
    const { repo, git } = p, hub = answered(p, 'gh') && p.prs, heads = answered(p, 'remote') ? p.heads : null, open = hub ? p.prs.open : [], done = hub ? p.prs.done : [];
    const devs = ['dev', 'main'].filter((k) => repo[k]), trunks = new Set(devs.map((k) => refName(repo[k], repo.remote)));
    p.read.base.behindRemote = p.read.remote.ok && p.heads && git.base ? (p.heads.get(refName(p.read.base.ref, repo.remote)) ?? git.base) !== git.base : null;
    const stamps = repo.proof && (replayHome || preflightDir) ? rd.readStamps({ replayHome: replayHome ?? preflightDir /* there, and with no stamps in it */, preflightDir, now: now(), cache: p.logs }) : null;
    const ctx = { now: now(), stuckMs, windowDays, mergedHours, tickets: board, projects: allNames, machine: machine.id, read: { ...p.read, gh: { ...p.read.gh, ok: answered(p, 'gh') }, remote: { ...p.read.remote, ok: answered(p, 'remote') } }, seen: seenIn(repo.name), ci: ciOffOf(p) };
    p.headOf = new Map(); p.notIn = new Set(); for (const [k, x] of p.keep) if (k.startsWith('merge ') && x.key !== p.liveSha) p.keep.delete(k); // an answer of an older version
    const list = [], dirs = new Map(), common = repo.bad ? null : rd.commonDir(repo.dir); p.skipped = 0;
    for (const x of git.refs.values()) if (x.ref.startsWith('refs/heads/')) list.push({ branch: x.ref.slice(11), ref: x.ref, tip: x.sha, info: x, local: true });
    const local = new Set(list.map((x) => x.branch));
    if (heads) for (const [branch, tip] of heads) if (!local.has(branch)) {
      const ref = `refs/remotes/${repo.remote}/${branch}`, info = git.refs.get(ref);
      list.push({ branch, ref, tip, info: info?.sha === tip ? info : null, local: false });
    }
    const rows = [], finished = [], gone = new Set(), endCol = concludeCol(repo), tips = new Map(), far = `refs/remotes/${repo.remote}/`; // tips: sha -> the branches that end there, here or on GitHub
    if (!p.built) { p.built = true; winCache.clear(); } p.headsKnown = Boolean(heads); // N2: from now on liveNow is true; an earlier window answer is dropped
     p.liveNow = new Set(list.map((x) => x.branch)); if (!heads && repo.remote) for (const k of git.refs.keys()) if (k.startsWith(far)) p.liveNow.add(k.slice(far.length)); // Delta (T-0397): what is live; unknown heads = the tracking refs count too
    for (const x of git.refs.values()) {
      const name = x.ref.startsWith(far) ? x.ref.slice(far.length) : x.ref.slice(11);
      if (!helpers.some((h) => name.startsWith(h))) tips.set(x.sha, [...(tips.get(x.sha) ?? []), name]);
    }
    // The branches that can owe a commit: each end in tips but a base branch, and but a remote ref whose branch is gone from GitHub.
    const heldHere = (name) => git.refs.get(`refs/heads/${name}`)?.sha, cutOf = (name) => (heldHere(name) ? lifeIn(p, common, name, heldHere(name)).cut : null);
    const owing = [...tips].flatMap(([sha, all]) => all.filter((name) => !trunks.has(name) && (!heads || heads.has(name) || heldHere(name) === sha)).map((name) => ({ sha, name, cut: () => cutOf(name) })));
    // What the event reader asks of a row: only facts of this build. The first time the desk saw a tip live is kept in the
    // state file; null = it was live already when the desk first looked.
    const facts = new Map(), slim = ({ number, url, title, state: s, draft, base, head, createdAt, closedAt, mergedAt, mergeOid }) => ({ number, url, title, state: s, draft, base, head, createdAt, closedAt, mergedAt, mergeOid });
    // "live" is noted only from an answer of this round: the next build would take the note for a look, and an old answer never completes a branch.
    // The nightly log is not the dev server: nothing is noted from it.
    const remember = (id, f, cut) => {
      p.headOf.set(id, f.inPrHead ? f.pr.head : f.tip); // the current version: a local tip behind its pull request is not it
      const live = f.live && !f.fresh, key = `${live ? 'live' : 'none'}:${f.tip.slice(0, 8)}`, had = seenLive(f.branch);
      const first = f.live === null ? null : p.fallback || (live && !p.fresh) ? (had.key === key ? had.at : null) : seenIn(repo.name)(f.branch, 'deployed', key, null);
      facts.set(id, { branch: f.branch, tip: f.tip, cut: f.trunk ? null : cut, pr: f.pr ? slim(f.pr) : null, firstLiveAt: live ? first : null, trunk: f.trunk });
    };
    // Delta 2026-12-23 (T-0223): GitHub's own head of the end branch is what the server runs, so all that was merged by a pull request before the
    // heads were read is in it, also when this copy does not have that commit yet.
    const end = refName(repo[endCol], repo.remote), atHead = !p.live && p.liveSha && p.heardRemote && p.liveSha === p.heads.get(end);
    const byHead = (f) => (atHead && f.pr?.state === 'merged' && f.pr.base === end && (f.pr.head === f.tip || f.inPrHead) && f.pr.mergedAt + MIN < p.read.remote.at ? true : null);
    const complete = Object.hasOwn(state.complete, repo.name) ? state.complete[repo.name] : (state.complete[repo.name] = Object.create(null)), merged = new Map(), sourced = repo.deploy.kind !== 'none';
    const seenLive = (branch) => ({ ...state.seen[`${repo.name}\n${branch}`]?.deployed }); // as it stands before this build notes it
    // The merged row as the page gets it: when and where it was merged, and since when it is complete.
    const finish = (row, f, at, had, gone = false) => {
      const r = doneRow(row, repo, at ?? null, gone), told = r.about && { ...r.about, missing: null }; if (!sourced) return { ...r, about: told, complete: true, completeAt: at ?? null, usedAt: null };
      const sha = f.pr?.state === 'merged' && f.pr.base === end && f.inPrHead ? f.pr.head : f.tip, key = sha.slice(0, 8), tip8 = f.tip.slice(0, 8); // a local tip behind the pull request keeps its time when the branch is deleted
      const c = completeOf({ live: p.fallback ? null : f.live, fresh: p.fresh, key, mergeAt: at ?? null, now: ctx.now, entry: Object.hasOwn(complete, row.branch) ? complete[row.branch] : null,
        had: had.key ? { ...had, key: had.key.replace(tip8, key) } : null, lastLook: p.lastLook });
      merged.set(row.branch, key); if (c.store) complete[row.branch] = c.store;
      // Live by the nightly log, or not read again in this round: not known, and never "live" on a row that waits.
      if (!c.complete && r.cells.deployed.s === 'live') r.cells.deployed = { s: 'unread', word: 'unread', tone: 'unknown', at: null, note: p.fallback ? 'the dev server was not read; the nightly log has it' : 'the deployed version is being read again' };
      return { ...r, about: c.complete ? told : r.about, complete: c.complete, completeAt: c.complete ? c.at : null, usedAt: c.complete && c.seen ? c.at : null };
    };
    const hidden = (branch) => isHidden(branch, hide, trunks); // Delta 2026-12-25 (T-0246): no row, no count; the name stays in `known`, so it is not called deleted
    for (const { branch, ref, tip, info, local: here } of list) {
      if (hidden(branch)) continue;
      if (branch.length > 200 || MARKED.test(branch)) { if (here) p.skipped += 1; continue; }
      const life = here && !trunks.has(branch) ? lifeIn(p, common, branch, tip) : { fresh: false, work: null, cut: null };
      let pr = repo.github ? prOf(p, branch, tip, open, done) : null;
      const fresh = life.fresh && !(pr?.branch === branch && pr.head === tip);
      const cutIn = fresh && pr?.state === 'merged' && pr.head === tip && trunks.has(pr.base); if (fresh) pr = null; // it is the one of the branch it was cut from, or of an older branch of this name
      const own = info ? ownOf(p, tip) : null, path = here ? info.worktree ?? git.worktrees.get(ref) ?? null : null;
      const line = info ? lineOf(p, tip, branch, tips, life.cut, owing) : null;
      const has = (set) => (set && info ? set.has(ref) : null);
      const f = {
        branch, local: here, trunk: trunks.has(branch), tip, tipAt: info?.at ?? null, by: info?.by ?? '', subject: info?.subject ?? pr?.title ?? '',
        worktree: !path ? 'none' : isDir(path) ? 'present' : 'gone', ahead: own ? own.shas.size : null, firstOwnAt: line?.firstAt ?? null, named: line?.named ?? [], screen: line?.screen,
        onBaseLine: git.line ? git.line.has(tip) : null, inBase: { dev: has(git.dev), main: has(git.main) },
        remoteSha: heads?.get(branch) ?? null, pr, prUnknown: Boolean(hub && p.prs.over),
        prAhead: pr ? aheadOf(p, own, pr.head) ?? (own && info.at > pr.mergedAt ? own.shas.size : null) : null,
        fresh, cutIn, work: life.work,
        inPrHead: Boolean(info && pr?.state === 'merged' && git.own?.has(pr.head) && ownOf(p, pr.head).shas.has(tip)),
      };
      f.live = p.live ? inLive(p, pr, has(p.live.inIt)) : byHead(f); f.asking = asking(p, f);
      f.remoteAhead = aheadOf(p, own, f.remoteSha);
      f.proof = stamps?.find(tip, own?.shas) ?? null;
      if (stamps) ctx.read.proof = p.read.proof = { ok: stamps.ok, at: stamps.ok ? now() : p.read.proof.at };
      let row = rowOf(f, repo, ctx); const had = seenLive(branch);
      remember(row.id, f, line?.cut ?? null);
      if (row.state === 'merged') { // merged by git after its pull request: the later merge counts
        const m = mergeOf(f, repo)[endCol], came = git.into?.all.get(git.into.came.get(f.work ?? tip))?.at; // moved forward since: the merge of its own commits counts
        row = finish(row, f, (m.by === 'git' ? came ?? m.at : m.at ?? came) ?? f.tipAt, had); finished.push(row);
      }
      rows.push({ ...row, bucket: bucketOf(row, ctx) });
      if (f.worktree === 'present') {
        const began = [f.firstOwnAt, rd.branchBegan(common, branch)].filter(Number.isFinite);
        dirs.set(row.id, { dir: path, branch, dash: !local.has(branch.replaceAll('/', '-')) && !heads?.has(branch.replaceAll('/', '-')), since: began.length ? Math.min(...began) : (f.tipAt ?? now()) - 7 * DAY });
      }
    }
    // Merged and then deleted: the newest pull request into the end branch tells, unless a branch of that name is here again.
    // While the heads of the remote are not known, the branch may still be there: then it is not called deleted.
    const last = new Map(), known = new Set([...list.map((x) => x.branch), ...trunks]);
    for (const [head, k] of Object.entries(repo.github ? state.merged[repo.name] ?? {} : {})) {
      if (k.base === end && !known.has(k.branch) && !hidden(k.branch) && !MARKED.test(k.branch) && k.branch.length <= 200 && !(last.get(k.branch)?.k.mergedAt >= k.mergedAt)) last.set(k.branch, { head, k });
    }
    for (const [branch, { head, k }] of last) {
      const pr = mergedPr(p, head, done), inBase = { dev: null, main: null };
      const f = { branch, local: false, trunk: false, tip: head, tipAt: null, by: '', subject: pr.title || `Pull request #${k.number}`, worktree: 'none', ahead: null, firstOwnAt: null, named: [], onBaseLine: null, inBase,
        remoteSha: null, remoteAhead: null, pr, prUnknown: false, prAhead: null, inPrHead: false, proof: null };
      f.live = p.live ? inLive(p, pr, null) : byHead(f); f.asking = asking(p, f);
      const row = rowOf(f, repo, { ...ctx, seen: null }), had = seenLive(branch); remember(row.id, f, null);
      finished.push(finish(row, f, k.mergedAt, had, Boolean(heads))); gone.add(row.id);
    }
    // All was read, so what is kept for a branch that is not merged any more, or is another commit now, can go.
    if (p.gitNow && p.read.git.ok && (!repo.github || hub) && (!repo.remote || heads)) for (const [branch, x] of Object.entries(complete)) if (merged.get(branch) !== x.key) delete complete[branch];
    // One merge can bring in many branches: the one its pull request names is first, then the ones worked on last.
    const byPr = new Set(Object.values(state.merged[repo.name] ?? {}).map((k) => `${k.number} ${k.branch}`)), own = (r) => Number(byPr.has(`${r.pr?.number} ${r.branch}`));
    finished.sort((a, b) => (b.completeAt ?? 0) - (a.completeAt ?? 0) || b.doneAt - a.doneAt || own(b) - own(a) || (b.tipAt ?? 0) - (a.tipAt ?? 0) || (a.branch < b.branch ? -1 : 1));
    p.finished = finished; p.gone = gone; p.facts = facts;
    p.rows = rows.sort(byOrder); p.dirs = dirs;
  }

  // Delta 2026-12-23 (T-0223): the finished ones the page gets: each complete one that is still in sight, then the last ones, and the last ones of each kind.
  function doneOf(p, at = now()) {
    const of = {}; let n = 0, sent = 0;
    return p.finished.filter((r) => r.complete).map((r) => ({ ...r, recent: isRecent(r, at, mergedHours) }))
      .filter((r) => { if (r.recent || isRecent(r, at, doneHours)) return ++sent <= DONE_SENT; of[r.kind] = (of[r.kind] ?? 0) + 1; n += 1; return n <= DONE_MAX || of[r.kind] <= DONE_MAX; });
  }
  // Rows of deleted branches that stand among the others: they wait for the deploy, or are complete and still in sight.
  const goneRows = (p, at = now()) => p.finished.filter((r) => p.gone.has(r.id) && (!r.complete || isRecent(r, at, mergedHours)));
  const everyRow = (p) => [...new Map([...doneOf(p).filter((r) => !r.machines.length), ...goneRows(p), ...p.rows].map((r) => [r.id, r])).values()]; // each once

  // Delta (T-0276): can the CI of the project run at all: the state of its named workflows and its runners, at most two calls in two minutes
  // and only while a pull request is open. A failed read says so once and keeps the last answer, which holds for a day.
  async function readCi(p) {
    const { repo } = p;
    if (!repo.github || !repo.ci.length || !p.read.gh.ok || !(p.prs?.open?.length > 0) || (p.ci.askedAt !== null && now() - p.ci.askedAt < RUNS_EVERY_MS - slackOf(RUNS_EVERY_MS))) return;
    p.ci.askedAt = now();
    try {
      const { miss, ...state } = await readCiState({ run: counted, gh, github: repo.github, dir: p.at.dir, env: p.at.env, names: repo.ci });
      p.ci = { askedAt: p.ci.askedAt, at: now(), state }; keep(p, 'ci', state);
      const why = miss && `runners: ${miss}`; if (!why) delete p.said.ci; else if (p.said.ci !== why) complain(`${repo.name} CI state`, p.said.ci = why);
    } catch (e) { const why = rd.whyOf(e, 'gh'); if (p.said.ci !== why) complain(`${repo.name} CI state`, p.said.ci = why, e); }
  }
  // What the rows are told. A run of a named workflow that goes on, or ended green or red in the last day, proves a runner the
  // list of the repository does not have (one of an organisation): then nothing is called off. An answer older than two rounds says its time.
  function ciOffOf(p) {
    const t = now(); if (p.ci.at === null || t - p.ci.at > KEPT_MS) return null;
    const lower = (v) => String(v ?? '').toLowerCase(), runs = p.runs.at !== null && t - p.runs.at <= KEPT_MS ? p.runs.list ?? [] : [];
    const alive = runs.some((x) => p.repo.ci.includes(x.workflowName) && (lower(x.status) === 'in_progress' || (['success', 'failure'].includes(lower(x.conclusion)) && t - Date.parse(x.updatedAt) <= KEPT_MS)));
    return offOf({ ...p.ci.state, alive }, p.repo.ci, p.repo.ciOffNote, t - p.ci.at > 2 * RUNS_EVERY_MS ? p.ci.at : null);
  }

  // The CI runs of the whole project, for the points of the dial. A failed read keeps the last list.
  async function readRuns(p) {
    const onHub = p.rows.some((r) => r.bucket === 'shown' && !p.facts.get(r.id).trunk && (r.pr || ['pushed', 'behind', 'differs'].includes(r.cells.pushed.s))); // else no branch can have a run
    if (!p.repo.github || !p.repo.ci.length || !p.read.gh.ok || !onHub || (p.runs.askedAt !== null && now() - p.runs.askedAt < RUNS_EVERY_MS - slackOf(RUNS_EVERY_MS))) return;
    p.runs.askedAt = now();
    try { 
      const all = p.repo.ci, names = all.length > NAMES_MAX ? Array.from({ length: NAMES_MAX }, (_, i) => all[(p.turn + i) % all.length]) : all, asked = new Set(names); p.turn = (p.turn + NAMES_MAX) % all.length; // more than two names take turns
      const got = await projectRuns({ ...p.at, gh, github: p.repo.github, names, miss: (e, name) => { asked.delete(name); if (e) complain(`${p.repo.name} runs`, rd.whyOf(e, 'gh'), e); } });
      const list = got && [...got, ...(p.runs.list ?? []).filter((x) => all.includes(x.workflowName) && !asked.has(x.workflowName))].slice(0, 100 * all.length); // a name that was not read keeps its last answer
      if (list) { p.runs = { ...p.runs, at: now(), list }; p.listed = new Set(list.map((x) => String(x.databaseId))); keep(p, 'runs', list); delete p.said.runs; } }
    catch (e) { const why = e instanceof SyntaxError ? 'bad answer' : rd.whyOf(e, 'gh'); if (p.said.runs !== why) complain(`${p.repo.name} runs`, p.said.runs = why, e); }
  }

  // ---- the points of each branch, from the commits, refs and reflogs this round has read ----
  async function readTrails(p) {
    if (!p.git) return;
    const { git, repo } = p, common = repo.bad ? null : rd.commonDir(repo.dir), get = (sha) => git.own?.get(sha) ?? git.line?.get(sha) ?? git.into?.all.get(sha);
    const ask = askMemory({ refs: git.refs, get, came: (tip) => (tip === git.end ? git.into?.came : null) });
    const runs = p.runs.at !== null && now() - p.runs.at <= KEPT_MS ? p.runs.list : [], next = new Map(), done = new Set(doneOf(p).map((r) => r.id));
    const all = everyRow(p); let n = 0;
    for (const r of all) {
      if (r.bucket && r.bucket !== 'shown' && !done.has(r.id) && !(now() - wantAll.get(repo.name) <= ALL_KEPT_MS)) continue;
      const src = eventSource(r.id), ref = (x) => rd.reflogStamp(common, x);
      const key = JSON.stringify([p.facts.get(r.id), src.live, r.state, p.runs.at, ref(`refs/heads/${r.branch}`), repo.remote && ref(`refs/remotes/${repo.remote}/${r.branch}`)]), had = p.trails.get(r.id);
      if (had?.key === key && had.raw === git.raw && had.into === git.into) { next.set(r.id, had); continue; }
      try { const got = await history(src, { ask, runs, ci: repo.ci, helpers, unread: new Set() }); next.set(r.id, { key, raw: git.raw, into: git.into, mine: got.mine, origin: got.origin, ...trailOf(got.events, r.state === 'merged') }); }
      catch (e) { complain(`${repo.name} points`, e?.message ?? 'failed'); }
      if (++n % 10 === 0) await new Promise((ok) => { setImmediate(ok); }); // the desk answers others in between
    }
    p.trails = next;
  }

  // ---- every run of each branch (T-0235) ----
  const logOf = (p, branch) => state.runlog[p.repo.name]?.[branch] ?? null, hasCi = (p) => Boolean(p.repo.github && p.repo.ci.length);
  const drawnRows = (p) => [...p.rows.filter((r) => r.bucket === 'shown'), ...goneRows(p), ...doneOf(p)];
  // Runs once a round, when the points are there: they say which commits are the branch's own.
  async function readKeptRuns() {
    if (proofs) try { await proofs.round(); } catch (e) { complain('proof files', e?.code ?? 'not read'); }
    let t = performance.now();
    for (const p of projects) {
      if (!p.git) continue; const next = new Map();
      for (const r of everyRow(p)) {
        const point = p.trails.get(r.id), f = p.facts.get(r.id); if (!point || !f || f.trunk || r.state === 'nocommits') continue;
        const had = logOf(p, r.branch), log = had ?? rn.newLog(now()), was = had && JSON.stringify(had); let moved = false;
        if (hasCi(p) && p.runs.list && point.mine) moved = rn.mergeCi(log.ci, p.runs.list, point.mine, p.repo.ci);
        if (p.repo.proof) {
          const shas = [...new Set([f.tip, ...(ownOf(p, f.tip)?.shas ?? [])])], old = p.proofOf.get(r.id);
          if (proofs?.ready || !old) { const got = rn.walkBranch(log, shas, proofs); moved ||= got.moved; next.set(r.id, { ...got, shaOf: new Map(shas.map((x) => [x.slice(0, 8), x])) }); } else next.set(r.id, old);
        }
        if (moved) { rn.trimLog(log); if (JSON.stringify(log) !== was) { log.at = now(); (state.runlog[p.repo.name] ??= plain({}))[r.branch] = log; } }
        if (performance.now() - t > rn.STEP_MS) { await rn.pause(); t = performance.now(); }
      }
      p.proofOf = next;
    }
  }
  const runsOf = (p, r) => {
    const f = p.facts.get(r.id), log = logOf(p, r.branch); if (!f || f.trunk) return { proof: [], ci: [] };
    const head = p.headOf.get(r.id) ?? r.tip, x = p.proofOf.get(r.id), list = x?.list.filter((y) => !y.kept || log?.proof[`proof:${y.entry[0]}:${y.k}`]) ?? Object.entries(log?.proof ?? {}).map(([key, entry]) => ({ k: Number(key.split(':')[2]), entry }));
    return { proof: rn.byTime(list.map(({ k, entry }) => rn.proofRun(k, entry, { head, here: x?.here, shaOf: (s) => x?.shaOf.get(s) ?? (head.startsWith(s) ? head : null) }))),
      ci: log && hasCi(p) ? rn.ciRuns(log.ci, { head, listed: p.listed }) : [] };
  };
  // GitHub REST: at most 120 calls in an hour for attempts and red names, none when the login has under 1000 left or that is not known.
  const failed = new Map(); let spent = [], tried = [], rest = { at: null, ok: null };
  async function apiRoom() {
    const t = now(); spent = spent.filter((x) => t - x < 60 * MIN); if (spent.length >= API_HOUR) return false;
    if (rest.at === null || t - rest.at >= REST_MS) rest = { at: t, ok: (async () => { try { const left = JSON.parse(String(await counted(gh, ['api', 'rate_limit'], { cwd: home, env: kidEnv, timeoutMs: 10_000 })))?.resources?.core?.remaining; return Number.isFinite(left) && left >= REST_FLOOR; } catch { return false; } })() };
    return rest.ok;
  }
  const spend = () => { spent.push(now()); };
  // The attempts before the newest: the list of runs does not have them. Each is read once, the newest runs first.
  async function readAttempts() {
    const due = new Map();
    for (const p of projects) if (hasCi(p) && p.read.gh.ok) for (const r of drawnRows(p)) { const log = logOf(p, r.branch); if (log) for (const x of rn.dueAttempts(log.ci)) { const key = `${p.repo.name} ${x.id} ${x.n}`; due.set(key, { ...x, p, logs: new Set([...(due.get(key)?.logs ?? []), log]) }); } }
    const t = now(); tried = tried.filter((x) => t - x < RUNS_EVERY_MS - slackOf(RUNS_EVERY_MS)); const room = ATTEMPTS_MAX - tried.length;
    if (!due.size || room <= 0 || !(await apiRoom())) return;
    for (const { p, id, n, logs } of [...due.values()].map((x) => ({ ...x, lost: failed.get(`${x.p.repo.name} ${x.id} ${x.n}`) ?? 0 })).sort((a, b) => a.lost - b.lost || b.start - a.start || b.n - a.n).slice(0, room)) {
      if (late() || spent.length >= API_HOUR) break;
      const [log] = logs; spend(); tried.push(now()); let got = null, gone = false;
      try { got = rn.parseAttempt(await counted(gh, ['api', `repos/${p.repo.github}/actions/runs/${id}/attempts/${n}`], { cwd: p.at.dir, env: p.at.env, timeoutMs: 10_000 }), { n, sha: log.ci[id].sha }); }
      catch (e) { gone = /\bHTTP 404\b/.test(e?.stderr ?? ''); const why = rd.whyOf(e, 'gh'); if (p.said.attempts !== why) complain(`${p.repo.name} attempts`, p.said.attempts = why, e); }
      const name = `${p.repo.name} ${id} ${n}`; if (got || gone) failed.delete(name); else { failed.set(name, (failed.get(name) ?? 0) + 1); continue; } // no answer: asked again, after those that never failed
      for (const x of logs) { const run = x.ci[id]; if (!run) continue; if (got) { run.a[n] = got; delete run.tries[n]; } else run.tries[n] = (run.tries[n] ?? 0) + 1; x.at = now(); }
    }
  }
  // For GET /api/branches/events and /run: every run of one row, and the way to keep the red names an owner asked for.
  function runSource(id) {
    const p = projects.find((x) => x.facts.has(id)), f = p?.facts.get(id); if (!p) return null;
    const row = { id, branch: f.branch, tip: f.tip }, log = logOf(p, f.branch);
    return { at: log?.at ?? null, stamp: JSON.stringify([log?.at, p.runs.at, (p.proofOf.get(id)?.list ?? []).filter((x) => x.entry[1] === 'running')]), runs: () => runsOf(p, row), github: p.repo.github, dir: p.repo.dir, env: envOf(p.repo), gh, run: counted, now, room: apiRoom, spend,
      keepReds: (runId, n, reds) => { for (const x of Object.values(state.runlog[p.repo.name] ?? {})) if (x.ci[runId]) { x.ci[runId].reds[n] = reds; x.at = now(); } } };
  }

  // ---- how many screenshots each branch has ----
  // The walk starts when the local git of a round is read and runs beside the rest of it, one folder at a time. The page
  // gets all new counts in one go at the end of a round; until then the old ones stay.
  let counting = null, counts = new Map(), walked = new Map();
  const wanted = new Set(), wantAll = new Map(); // projects whose hidden rows were asked for: since the last walk, and when last
  function startCount() {
    if (!shots || counting) return;
    const due = [];
    for (const p of projects) { const done = new Set(doneOf(p).map((x) => x.id)); for (const r of p.rows) {
      const inDone = done.has(r.id);
      const at = p.dirs.get(r.id), had = walked.get(r.id);
      if (!at || (r.bucket !== 'shown' && !inDone && !wanted.has(p.repo.name))) continue;
      if (!had || had.dir !== at.dir || now() - had.at >= COUNT_KEEP_MS) due.push([r.id, at]);
    } }
    wanted.clear();
    counting = (async () => {
      for (const [id, at] of due) if (!ended()) walked.set(id, { dir: at.dir, at: now(), count: await countShots({ ...shotSet, ...at }) });
    })().catch((e) => complain('screenshots', e?.message ?? 'failed')).finally(() => { counting = null; });
  }
  async function endCount() {
    if (counting) { let timer; await Promise.race([counting, new Promise((r) => { timer = setTimeout(r, COUNT_WAIT_MS); })]); clearTimeout(timer); }
    if (counting) return; // a slow disk: the next round shows them
    for (const id of walked.keys()) if (!projects.some((p) => p.dirs.has(id))) walked.delete(id);
    counts = new Map([...walked].map(([id, x]) => [id, x.count]));
  }

  let board = ticketIndex([]);
  async function read() {
    roundAt = now();
    try { board = ticketIndex(tickets()); } catch { /* the last board stays */ }
    const skip = (p, keys) => { p.late = true; if (keys[0] === 'git') p.gitNow = p.fresh = p.heardRemote = false; for (const k of keys) p.read[k] = { ...p.read[k], ok: false, why: 'skipped' }; build(p); };
    const order = projects.toSorted((a, b) => Number(b.late) - Number(a.late) || (a.late ? a.hubAt - b.hubAt : 0)); // left over = first now, the longest wait in front
    const servers = order.filter(sshDue);
    const asked = servers.reduce((prev, p) => prev.then(() => askSsh(p)), Promise.resolve()); // beside the reads, never in front of them
    for (const p of order) { if (late()) { skip(p, ['git']); continue; } await readGit(p); p.late = p.read.git.why === 'timeout'; await buildAll(p); await readTrails(p); }
    startCount();
    for (const p of order) {
      if (!p.gitNow || (!p.repo.remote && !p.repo.github)) continue;
      if (late()) { skip(p, [...(p.repo.remote ? ['remote'] : []), ...(p.repo.github ? ['gh'] : [])]); continue; }
      await readHub(p); await readCi(p); await buildAll(p); await readRuns(p); await readTrails(p);
    }
    if (!late()) { await readKeptRuns(); await readAttempts(); } // before the dev server answers: it may take its time
    await asked;
    for (const p of servers) {
      const took = Boolean(p.ssh.next); if (took) { p.ssh.good = p.ssh.next; p.ssh.why = null; p.ssh.next = null; }
      if (!p.git) continue;
      await readDeploy(p, took); await buildAll(p); await readTrails(p); }
    await endCount();
    if (!ended()) step('branches save', save); // a round that was cut off is not kept
  }

  // ---- Delta 2026-12-30 (T-0397, D19): the ledger and the window answer ----
  // The ledger of a project (check-r1 R11): what its git held at the last complete read, so a deleted branch has a date. Called once a round, from save().
  // Complete = this round read the refs, the remote heads (where there is a remote) and no part failed. A first miss notes the time; the second one records the deletion.
  const LEDGER_EVERY_MS = 10 * MIN, trunksOf = (p) => new Set(['dev', 'main'].filter((k) => p.repo[k]).map((k) => refName(p.repo[k], p.repo.remote)));
  // W1: the address of the remote, from the git config file (no git call); another address is another GitHub, so a new baseline.
  function remoteUrl(repo) {
    const common = repo.remote ? rd.commonDir(repo.dir) : null; if (!common) return '';
    try { return new RegExp(`\\[remote "${repo.remote.replace(/[.]/g, '\\.')}"\\][^\\[]*?\\burl\\s*=\\s*([^\\n]*)`).exec(readFileSync(join(common, 'config'), 'utf8'))?.[1]?.trim().replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1').replace(/^[^@/:]+@(?=[^/]*:)/, '') ?? ''; } catch { return ''; } // N4: no user or token in the key
  }
  const okName = (b) => b.length <= 200 && !MARKED.test(b);
  function liveNow(p) { // branch -> [tip, tipAt] of the local and remote heads, without a base, a hidden or a bad name
    const { git, repo } = p, trunks = trunksOf(p), out = new Map(), far = `refs/remotes/${repo.remote}/`;
    const skip = (b) => !okName(b) || trunks.has(b) || isBase(b) || isHidden(b, hide, trunks);
    for (const x of git.refs.values()) if (x.ref.startsWith('refs/heads/') && !skip(x.ref.slice(11))) out.set(x.ref.slice(11), [x.sha, x.at ?? null]);
    if (p.heardRemote && p.heads) for (const [b, sha] of p.heads) if (!out.has(b) && !skip(b)) { const info = git.refs.get(`${far}${b}`); out.set(b, [sha, info?.sha === sha ? info.at ?? null : null]); }
    return out;
  }
  function updateLedger() {
    for (const p of projects) {
      const { repo } = p; if (repo.bad || !p.git || !p.gitNow || !p.read.git.ok) continue;
      if (![...p.git.refs.keys()].some((k) => k.startsWith('refs/heads/')) || (repo.remote && !(p.heardRemote && p.heads?.size > 0))) continue; // not a complete read: nothing changes
      const t = now(), of = ledgerKey(repo, remoteUrl(repo)), name = repo.name; let led = state.ledger[name], changed = false, base = false;
      if (!led || led.of !== of) { led = state.ledger[name] = { of, at: t, refs: Object.create(null), gone: Object.create(null), tags: null }; changed = base = true; } // N1: another folder or remote: its tags start from null
      const live = liveNow(p);
      for (const [b, [tip, tipAt]] of live) { const had = led.refs[b]; if (!had || had[0] !== tip || had[1] !== tipAt || had.length > 2) { led.refs[b] = [tip, tipAt]; changed = true; } if (led.gone[b]) { delete led.gone[b]; changed = true; } }
      if (!base) for (const [b, a] of Object.entries(led.refs)) {
        if (live.has(b)) continue;
        if (a.length < 3) { led.refs[b] = [a[0], a[1], t, led.at]; changed = true; continue; } // the first miss
        led.gone[b] = { at: a[2], since: a[3] ?? null, tip: a[0], tipAt: a[1] }; delete led.refs[b]; changed = true; // the second miss: deleted
      }
      if (p.tags && led.tags === null) { led.tags = Object.create(null); for (const n of p.tags.keys()) led.tags[n] = 0; changed = true; } // R27: the first good tag read is the baseline of the tags
      else if (p.tags) {
        for (const n of p.tags.keys()) if (!Object.hasOwn(led.tags, n)) { led.tags[n] = t; changed = true; }
        for (const n of Object.keys(led.tags)) if (!p.tags.has(n)) { delete led.tags[n]; changed = true; }
      }
      const old = Object.entries(led.gone); if (old.length > LEDGER_GONE_MAX) { for (const [b] of old.sort((a, b) => b[1].at - a[1].at).slice(LEDGER_GONE_MAX)) delete led.gone[b]; changed = true; }
      if (changed || t - led.at >= LEDGER_EVERY_MS) led.at = t;
    }
  }

  // The window answer. windowed(id, { peek, guest, ownersOnly }) never builds the plain view. The part that costs (the repos) is kept per window, viewer class and day start.
  const WIN_CAP = 1000, PORTION = 50, WIN_KEEP_MS = 15_000, WIN_BUSY_MS = 5000, DAY_ZONE = zoneOf(c.dayZone, zoneOf(site.timeZone));
  const turn = () => new Promise((ok) => { setImmediate(ok); });
  const winCache = new Map(), ZERO = '0'.repeat(40), NA = () => ({ s: 'na', word: '-', tone: 'na', at: null, note: '' });
  // pushed (the last "update by push" of the remote reflog) and created (the first line of the branch's reflog, when it starts at nothing); read again only when a reflog file changed.
  function reflogFacts(p, branch) {
    const common = p.repo.bad ? null : rd.commonDir(p.repo.dir); if (!common) return { pushed: null, created: null };
    const a = `refs/heads/${branch}`, b = p.repo.remote ? `refs/remotes/${p.repo.remote}/${branch}` : null;
    const key = `${rd.reflogStamp(common, a)} ${b ? rd.reflogStamp(common, b) : ''}`, had = p.whens.get(branch); if (had?.key === key) return had;
    const near = readReflog(common, a), far = b ? readReflog(common, b) : { lines: [] }, pushes = far.lines.filter((x) => x.msg === 'update by push' && x.to !== ZERO).map((x) => x.at);
    const v = { key, created: !near.cut && near.lines[0]?.from === ZERO ? near.lines[0].at : null, pushed: pushes.length ? Math.max(...pushes) : null };
    if (p.whens.size > 5000) p.whens.clear();
    p.whens.set(branch, v); return v;
  }
  // The tags of a project by the branch they stand for: { archived (a real tagging time), archivedCommit, sha, commitAt }. A live ref wins: its tags are left out.
  async function tagFacts(p, known, led, hidden, base) {
    const out = new Map(); if (!p.tags?.size) return out;
    const L = p.liveNow, tips = new Set([...(p.git?.refs.values() ?? [])].filter((x) => x.ref.startsWith('refs/heads/')).map((x) => x.sha).concat(p.headsKnown && p.heads ? [...p.heads.values()] : [])), heads = new Set([...Object.keys(state.merged[p.repo.name] ?? {}), ...(p.prs ? [...p.prs.open, ...p.prs.done].map((x) => x.head) : [])]);
    const seenAt = (tag) => (tag.annotated ? tag.taggerAt : null) ?? (led?.tags?.[tag.name] > 0 ? led.tags[tag.name] : null), newer = (a, b) => (seenAt(b) ?? b.commitAt) - (seenAt(a) ?? a.commitAt) || (a.name < b.name ? -1 : 1);
    const loose = new Map();
    let work = 0;
    for (const tag of p.tags.values()) {
      if (++work % PORTION === 0) await turn();
      const to = tagTarget(tag.name, { known, hidden, base }); if (to.hidden || !okName(to.branch)) continue;
      if (to.matched) { if (L.has(to.branch)) continue; } else if (tips.has(tag.sha) || heads.has(tag.sha)) continue; // a copy of a branch that stands
      if (!to.matched) { const had = loose.get(tag.sha); if (had && newer(had.tag, tag) >= 0) continue; loose.set(tag.sha, { to, tag }); continue; }
      const x = out.get(to.branch) ?? { archived: null, archivedCommit: null, sha: tag.sha, commitAt: 0 }, at = seenAt(tag);
      if (at !== null) x.archived = Math.max(x.archived ?? 0, at);
      if (tag.commitAt >= x.commitAt) { x.commitAt = tag.commitAt; x.sha = tag.sha; } x.archivedCommit = Math.max(x.archivedCommit ?? 0, tag.commitAt); out.set(to.branch, x);
    }
    const val = (v) => v.archived ?? v.archivedCommit;
    for (const { to, tag } of loose.values()) { const at = seenAt(tag), had = out.get(to.branch), mine = { archived: at, archivedCommit: tag.commitAt, sha: tag.sha, commitAt: tag.commitAt }; if (!had || val(mine) >= val(had)) out.set(to.branch, mine); } // W4: two tags, one shown name: the newer
    return out;
  }
  // Every row of a project that has a date, as { id, tier, at, when, make }. tier: 0 gone, 1 finished, 2 unfinished (cut order, R12). make() builds the row.
  async function poolOf(p, guest, at) {
    const { repo } = p, out = [], seen = new Set(), t = at; let work = 0;
    const tick = async () => { if (++work % PORTION === 0) await turn(); };
    if (!p.git || !p.built || repo.bad || !isDir(repo.dir)) return out; // R28: no row for anybody before a good git read of the project
    const trunks = trunksOf(p), hidden = (b) => isHidden(b, hide, trunks), base = (b) => trunks.has(b) || isBase(b), L = p.liveNow, led = guest ? null : state.ledger[repo.name], end = refName(repo[concludeCol(repo)], repo.remote);
    const finishedBy = new Map(p.finished.map((r) => [r.branch, r]));
    const known = new Set([...L, ...finishedBy.keys(), ...Object.values(guest ? {} : state.merged[repo.name] ?? {}).map((k) => k.branch), ...(!guest && p.prs ? [...p.prs.open, ...p.prs.done].map((x) => x.branch) : []), ...Object.keys(led?.refs ?? {}), ...Object.keys(led?.gone ?? {})]);
    const tagBy = guest ? new Map() : await tagFacts(p, known, led, hidden, base);
    const add = (id, tier, facts, make, goneVal = null) => { if (seen.has(id)) return; seen.add(id); const when = whenOf({ ...facts, now: t }), arch = goneVal === 'archived' && ['archived', 'archived-commit'].includes(when.kind); out.push({ p, id, tier: arch ? 0 : tier, arch, when, at: when.at, make: () => make(when) }); }; // R25: arch = archived only
    // the plain forms: finished (complete or waiting) and the live rows
    const finished = guest ? [...doneOf(p, t), ...goneRows(p, t)] : p.finished;
    for (const r of finished) {
      await tick();
      const gone = p.gone.has(r.id) && p.headsKnown && !L.has(r.branch), led1 = !guest && gone ? led?.gone[r.branch] : null, tag = !guest && gone ? tagBy.get(r.branch) : null;
      const facts = { live: !gone, merged: r.doneAt ?? null, commit: gone ? null : r.tipAt, deleted: led1 ? { at: led1.at, since: led1.since } : null, archived: tag?.archived ?? null, archivedCommit: gone ? tag?.archivedCommit ?? null : null, ...(gone ? {} : reflogFacts(p, r.branch)) };
      const waiting = r.complete === false;
      add(r.id, waiting ? 2 : 1, facts, (when) => ({ row: { ...r, recent: isRecent(r, t, mergedHours) }, when, gone: gone ? (tag && when.kind !== 'deleted' ? 'archived' : 'deleted') : null, side: waiting ? 'rows' : 'done' }));
    }
    for (const r of p.rows) {
      await tick();
      if (r.state === 'merged' && (!guest || seen.has(r.id))) continue; // the owner's finished ones come from p.finished; a guest's complete ones are here too (W6)
      const f = p.facts.get(r.id), merged = r.state === 'merged', done = r.state === 'closed' || (merged && r.complete !== false), lg = reflogFacts(p, r.branch);
      const facts = { live: true, nocommits: r.state === 'nocommits', merged: merged ? r.doneAt ?? null : null, closed: r.state === 'closed' ? f?.pr?.closedAt ?? null : null, pushed: lg.pushed, commit: r.tipAt, created: lg.created };
      const { bucket, ...row } = r;
      add(r.id, done ? 1 : 2, facts, (when) => ({ row: merged ? { ...row, recent: isRecent(r, t, mergedHours) } : row, when, gone: null, side: done ? 'done' : 'rows' }));
    }
    if (guest) return out;
    // branches with no ref: a merged pull request into another base, a closed one, the ledger, the tags
    const gones = new Map(), at1 = (b) => { if (!gones.has(b)) gones.set(b, {}); return gones.get(b); }, ok1 = (b) => !L.has(b) && !finishedBy.has(b) && !hidden(b) && okName(b) && !base(b);
    if (repo.github && p.headsKnown) { // N3: with the heads unknown a branch may still be there
      for (const [head, k] of Object.entries(state.merged[repo.name] ?? {})) if (k.base !== end && ok1(k.branch) && !(at1(k.branch).mergedAt >= k.mergedAt)) Object.assign(at1(k.branch), { mergedAt: k.mergedAt, head, pr: mergedPr(p, head, p.prs?.done ?? []) });
      for (const x of p.prs?.done ?? []) if (x.state === 'closed' && ok1(x.branch) && !(at1(x.branch).closedAt >= (x.closedAt ?? 0))) Object.assign(at1(x.branch), { closedAt: x.closedAt, head: at1(x.branch).head ?? x.head, pr: at1(x.branch).pr ?? x });
    }
    for (const [b, g] of Object.entries(led?.gone ?? {})) if (ok1(b)) Object.assign(at1(b), { ledger: g });
    for (const [b, tg] of tagBy) if (ok1(b)) Object.assign(at1(b), { tag: tg });
    const names = [repo.name, repo.github, repo.dir], foreign = foreignTo(names, allNames);
    for (const [branch, g] of gones) {
      const id = rowId(repo.name, branch), pr = g.pr ?? null, tip = g.ledger?.tip ?? g.tag?.sha ?? g.head ?? ZERO, tipAt = g.ledger?.tipAt ?? g.tag?.commitAt ?? null;
      const facts = { live: false, merged: g.mergedAt ?? null, closed: g.closedAt ?? null, deleted: g.ledger ? { at: g.ledger.at, since: g.ledger.since } : null, archived: g.tag?.archived ?? null, archivedCommit: g.tag?.archivedCommit ?? null };
      add(id, 1, facts, (when) => {
        const tk = ticketOf(branch, board, foreign), title = cleanText(pr?.title, 120) || cleanText(tk?.name, 120) || cleanText(branch, 120), known1 = { proof: repo.proof ? 'files' : 'off', ci: hasCi(p) ? 'kept' : 'off' };
        const row = { id, branch, machines: [], tip, tipAt, by: '', subject: cleanText(pr?.title, 100), title, ticket: tk ? { key: tk.key, by: tk.by } : null, about: { text: null, missing: null }, kind: kindOf(branch, tk, false),
          features: [], shots: null, ahead: null, worktree: 'none', pr: null, state: 'gone', at: 'local', movedAt: when.at, stuck: null, cells: Object.fromEntries(STAGES.map((s) => [s.id, NA()])), runs: rn.rowRuns({ proof: [], ci: [] }, known1), trail: null };
        return { row, when, gone: g.tag && when.kind !== 'deleted' ? 'archived' : 'deleted', side: 'done', built: true };
      }, g.tag ? 'archived' : 'deleted');
    }
    return out;
  }
  function plainCounts(p, at) { // the counts of the plain answer, unchanged in value and meaning
    const waiting = p.finished.filter((r) => !r.complete).length;
    const mine = p.rows.map((r) => (r.state === 'merged' ? { ...r, bucket: bucketOf(r, { now: at, mergedHours }) } : r)), hidden = (b) => mine.filter((r) => r.bucket === b).length;
    const extra = goneRows(p, at).map((r) => ({ ...r, bucket: 'shown' })), shown = [...mine.filter((r) => r.bucket === 'shown'), ...extra];
    const local = p.rows.filter((r) => r.machines[0] !== 'github').length;
    return { total: mine.length + extra.length, local: local + p.skipped, githubOnly: mine.length - local, skipped: p.skipped, shown: shown.length,
      ...Object.fromEntries(ROW_STATES.filter((s) => s !== 'nocommits').map((s) => [s, shown.filter((r) => r.state === s).length])),
      waiting, done: p.finished.length - waiting, hidden: { merged: hidden('merged'), old: hidden('old'), nocommits: hidden('nocommits') } };
  }
  async function windowRepos(id, { guest, ownersOnly, at }) {
    const start = windowStart(id, at, DAY_ZONE), list = projects.filter((p) => !(guest && ownersOnly && p.repo.private !== false));
    let stepsOf = null; try { stepsOf = steps?.forRows(projects.flatMap(everyRow)); } catch (e) { complain('steps', e?.message ?? 'failed'); }
    // 1. pick and date: small facts only
    const picked = []; let n = 0;
    for (const p of list) for (const e of await poolOf(p, guest, at)) { if (start === null || (e.at !== null && e.at >= start)) picked.push(e); if (++n % PORTION === 0) await turn(); }
    // 2. cut at 1,000: archived-only rows first, then the other finished ones, unfinished last; the oldest first inside each (R26)
    const doneN = new Map(list.map((p) => [p, 0])), totals = new Map(list.map((p) => [p, 0])), more = new Map(list.map((p) => [p, 0])), archived = new Map(list.map((p) => [p, 0])); // R25: archived-only rows are counted apart
    for (const e of picked) { if (e.arch) archived.set(e.p, archived.get(e.p) + 1); else { totals.set(e.p, totals.get(e.p) + 1); if (e.tier === 1) doneN.set(e.p, doneN.get(e.p) + 1); } } // Delta 2026-12-31 (T-0402, D21): done = finished and not archived-only, counted before the cut
    let kept = picked;
    if (picked.length > WIN_CAP) {
      const order = picked.toSorted((a, b) => a.tier - b.tier || (a.at ?? -Infinity) - (b.at ?? -Infinity) || (a.id < b.id ? -1 : 1)), cut = new Set(order.slice(0, picked.length - WIN_CAP));
      for (const e of cut) if (!e.arch) more.set(e.p, more.get(e.p) + 1); kept = picked.filter((e) => !cut.has(e));
    }
    await turn();
    // 3. build the rows in portions
    const by = new Map(list.map((p) => [p, { rows: [], done: [] }])); let built = 0;
    for (const e of kept) {
      const p = e.p, m = e.make(), mark = by.get(p), side = m.side === 'rows' ? mark.rows : mark.done;
      if (m.built) side.push({ ...m.row, when: m.when, gone: m.gone });
      else { const { row } = m, known = { proof: p.repo.proof ? 'files' : 'off', ci: hasCi(p) ? 'kept' : 'off' }, t = p.trails.get(row.id), s = stepsOf?.get(row.id), old = row.state === 'merged' && s;
        const trail = t || s ? { git: t?.git ?? [], steps: old ? [] : s?.steps ?? [], more: { git: t?.more ?? 0, steps: (s?.more ?? 0) + (old ? s.steps.length : 0) } } : null;
        side.push({ ...row, runs: rn.rowRuns(runsOf(p, row), known), trail, shots: row.shots && shotsOf(row.shots, p.dirs.has(row.id) ? counts.get(row.id) : null), when: m.when, gone: m.gone }); }
      if (++built % PORTION === 0) await turn();
    }
    const newest = (p) => p.rows.reduce((mx, r) => Math.max(mx, r.movedAt ?? 0), 0), pat = now();
    return list.toSorted((a, b) => newest(b) - newest(a)).map((p) => {
      const { proof, ...health } = p.read, { rows, done } = by.get(p), names = new Map(); for (const r of [...rows, ...done]) if (!names.has(r.branch)) names.set(r.branch, r.id);
      const origin = (r) => { const o = p.trails.get(r.id)?.origin; return o ? { ...r, origin: { branch: o.branch, sure: o.sure, base: o.base, row: !o.base && o.branch !== null && o.branch !== r.branch ? names.get(o.branch) ?? null : null } } : r; };
      return { name: p.repo.name, hue: p.hue, private: p.repo.private, na: naOf(p.repo), read: structuredClone(health), counts: { ...plainCounts(p, pat), window: { total: totals.get(p), more: more.get(p), archived: archived.get(p), done: doneN.get(p) } },
        rows: rows.sort(byOrder).map(origin), done: done.sort((a, b) => (b.when.at ?? -Infinity) - (a.when.at ?? -Infinity) || (a.branch < b.branch ? -1 : 1)).map(origin) };
    });
  }
  async function windowed(id, { peek = false, guest = false, ownersOnly = true } = {}) {
    if (!isWindowId(id)) throw new Error('bad window');
    if (!peek) await kick();
    const at = now(), key = `${id}|${guest ? 1 : 0}|${guest && ownersOnly ? 1 : 0}|${dayStart(at, DAY_ZONE)}`, hit = winCache.get(key);
    let flight = null; if (hit) flight = !hit.settled || at - hit.at < (busy ? WIN_BUSY_MS : WIN_KEEP_MS) ? hit.flight : null;
    if (!flight) {
      const entry = { at, settled: false, flight: null }; entry.flight = flight = windowRepos(id, { guest, ownersOnly, at }).finally(() => { entry.settled = true; });
      winCache.set(key, entry); flight.catch(() => { if (winCache.get(key) === entry) winCache.delete(key); });
    }
    const repos = await flight;
    return { ...topOf(), window: { id }, repos };
  }

  // Delta 2026-12-30 (T-0397): the top of every answer, made fresh each time (now, reading, refreshMs, machines).
  function topOf() {
    const gitAt = projects.reduce((m, p) => Math.max(m, p.read.git.at ?? 0), 0) || null;
    return { enabled, now: now(), refreshMs: everyMs(), stuckMs, windowDays, doneHours, reading: busy !== null, shots, stages: STAGES.map((s) => ({ ...s })),
      machines: [{ name: machine.id, label: machine.label, state: 'live', at: gitAt }, ...others.map(({ id, label }) => ({ name: id, label, state: 'not_reporting', at: null, note: `${label}: not reporting branches yet` }))] };
  }
  // ---- what the page gets ----
  function view(want) { return step('branches view', () => viewNow(want)); }
  function viewNow({ repo = null, all = false } = {}) {
    if (all && repo !== null) { wanted.add(repo); wantAll.set(repo, now()); }
    const newest = (p) => p.rows.reduce((m, r) => Math.max(m, r.movedAt ?? 0), 0);
    let stepsOf = null; // the agent steps of each row; all rows are asked for, so a step finds its own branch
    try { stepsOf = steps?.forRows(projects.flatMap(everyRow)); } catch (e) { complain('steps', e?.message ?? 'failed'); }
    return {
      ...topOf(),
      repos: projects.toSorted((a, b) => newest(b) - newest(a)).map((p) => {
        const at = now(), done = doneOf(p, at), waiting = p.finished.filter((r) => !r.complete).length; // the 24 h run on this clock alone
        const mine = p.rows.map((r) => (r.state === 'merged' ? { ...r, bucket: bucketOf(r, { now: at, mergedHours }) } : r)), hidden = (b) => mine.filter((r) => r.bucket === b).length;
        const extra = goneRows(p, at).map((r) => ({ ...r, bucket: 'shown' })), shown = [...mine.filter((r) => r.bucket === 'shown'), ...extra].sort(byOrder);
        const local = p.rows.filter((r) => r.machines[0] !== 'github').length;
        const { proof, ...health } = p.read;
        const trail = (r) => { const t = p.trails.get(r.id), s = stepsOf?.get(r.id); const old = r.state === 'merged' && s; // a completed branch has a thin line: no work lane
          return t || s ? { git: t?.git ?? [], steps: old ? [] : s?.steps ?? [], more: { git: t?.more ?? 0, steps: (s?.more ?? 0) + (old ? s.steps.length : 0) } } : null; };
        const known = { proof: p.repo.proof ? 'files' : 'off', ci: hasCi(p) ? 'kept' : 'off' };
        const withShots = (r) => ({ ...r, runs: rn.rowRuns(runsOf(p, r), known), trail: trail(r), shots: r.shots && shotsOf(r.shots, p.dirs.has(r.id) ? counts.get(r.id) : null) });
        // Delta 2026-12-26 (T-0297): `origin` = where the branch was pulled from; row = the id of the parent's row in this answer, else null.
        const rowsOut = (all && p.repo.name === repo ? [...mine, ...extra].sort(byOrder) : shown).map(({ bucket, ...r }) => withShots(r.state === 'merged' ? { ...r, recent: isRecent(r, at, mergedHours) } : r)), doneOut = done.map(withShots);
        const byName = new Map(); for (const r of [...rowsOut, ...doneOut]) if (!byName.has(r.branch)) byName.set(r.branch, r.id);
        const withOrigin = (r) => { const o = p.trails.get(r.id)?.origin; return o ? { ...r, origin: { branch: o.branch, sure: o.sure, base: o.base, row: !o.base && o.branch !== null && o.branch !== r.branch ? byName.get(o.branch) ?? null : null } } : r; };
        return {
          name: p.repo.name, hue: p.hue, private: p.repo.private, na: naOf(p.repo), read: structuredClone(health),
          counts: { total: mine.length + extra.length, local: local + p.skipped, githubOnly: mine.length - local, /* a deleted one that is still in sight is in total, and on no machine */ skipped: p.skipped, shown: shown.length,
            ...Object.fromEntries(ROW_STATES.filter((s) => s !== 'nocommits').map((s) => [s, shown.filter((r) => r.state === s).length])),
            waiting, done: p.finished.length - waiting, hidden: { merged: hidden('merged'), old: hidden('old'), nocommits: hidden('nocommits') } },
          rows: rowsOut.map(withOrigin),
          done: doneOut.map(withOrigin),
        };
      }),
    };
  }
  async function kick() {
    const due = startedAt === null || now() - startedAt >= everyMs() - slackOf(everyMs());
    if (enabled && !ended() && !busy && due && (endedAt === null || now() - endedAt >= MIN_GAP_MS)) {
      startedAt = now();
      busy = read().catch((e) => complain('read', e?.message ?? 'failed')).finally(() => { busy = null; endedAt = now(); winCache.clear(); });
      if (first) { // the first viewer of this process waits a little, so the page does not open empty
        first = false; let timer;
        await Promise.race([busy, new Promise((r) => { timer = setTimeout(r, FIRST_WAIT_MS); })]); clearTimeout(timer);
      }
    }
  }
  async function watch(want) { await kick(); return view(want); }
  // Δ 2026-12-22 (T-0214): for the auto-move. merged(): the merged PRs known now; look(): one read when one is due, with no viewer.
  const merged = () => projects.flatMap(({ repo }) => Object.entries(state.merged[repo.name] ?? {}).map(([head, x]) =>
    ({ repo: repo.name, branch: x.branch, head, base: x.base, mergedAt: x.mergedAt, number: x.number, repoBase: refName(repo[baseCol(repo)], repo.remote) })));
  // The worktrees beside each project's own checkout, from git's files, so one made a minute ago is there with no read and no viewer.
  const worktrees = () => projects.flatMap(({ repo }) => {
    const common = repo.bad ? null : rd.commonDir(repo.dir), root = common && join(common, 'worktrees'); let ids = []; try { ids = root ? readdirSync(root) : []; } catch { /* it has none */ }
    const trunks = [repo.dev, repo.main].filter(Boolean).map((r) => refName(r, repo.remote));
    return ids.flatMap((id) => { try {
      const path = readFileSync(join(root, id, 'gitdir'), 'utf8').trim().replace(/\/\.git$/, ''), branch = /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(root, id, 'HEAD'), 'utf8'))?.[1];
      return branch && isDir(path) ? [{ repo: repo.name, path, branch, trunk: trunks.includes(branch) }] : [];
    } catch { return []; } });
  });
  function look() {
    if (!enabled || ended() || busy || (startedAt !== null && now() - startedAt < everyMs() - slackOf(everyMs())) || (endedAt !== null && now() - endedAt < MIN_GAP_MS)) return;
    startedAt = now(); busy = read().catch((e) => complain('read', e?.message ?? 'failed')).finally(() => { busy = null; endedAt = now(); winCache.clear(); });
  }
  // What src/branch-events.mjs needs to tell the story of one row, or null for a row this desk does not have.
  function eventSource(id) {
    const p = projects.find((x) => x.facts.has(id)); if (!p) return null;
    const { repo } = p;
    return { dir: repo.dir, name: repo.name, base: repo[baseCol(repo)] ?? null, baseCol: baseCol(repo), main: repo.main, remote: repo.remote, github: repo.github, live: p.liveSha ?? null, liveFrom: p.read.deploy.source,
      run: counted, env: envOf(repo), gh, now, ci: repo.ci, ...p.facts.get(id) };
  }
  // Delta 2026-12-29 (T-0329): the tools the CI tab reads GitHub and git with: this reader's own runner (not `counted`: CI counts its own calls), the
  // checked projects, and the pull request of a commit from what is known now. It starts nothing and changes nothing here.
  function prKnown(name, branch, sha) {
    const p = projects.find((x) => x.repo.name === name); if (!p?.prs || !p.repo.github || !branch || !sha) return null;
    const pr = [...p.prs.open, ...p.prs.done].find((x) => x.branch === branch && x.head === sha && x.state !== 'closed');
    return pr && typeof pr.url === 'string' && pr.url.startsWith(`https://github.com/${p.repo.github}/`) ? { number: pr.number, url: pr.url } : null;
  }
  const hub = () => (enabled ? { repos: projects.filter(({ repo }) => !repo.bad).map(({ repo }) => ({ name: repo.name, github: repo.github, dir: repo.dir, ...(repo.ghDir ? { env: { ...envOf(repo) } } : {}) })), run, gh, env: { ...kidEnv }, prOf: prKnown } : null);
  const idle = async () => { while (busy) await busy; }; // T-0425: ends when no round runs, so another reader may take over the state file
  // 2027-01-01 (T-0425): the end of this reader: its children are killed, the round and the count in flight come to rest, no new one starts. view() still says what was known.
  const stop = async () => { ender.abort(); await idle(); await counting; };
  // One line for each project: why its git could not be read, or null. It starts nothing.
  const health = () => projects.map((p) => ({ name: p.repo.name, why: p.read.git.ok || p.read.git.at === null && p.read.git.why === 'not read yet' ? null : p.read.git.why }));
  return { merged, worktrees, look, idle, stop, health, enabled, watch, view, windowed, fresh: async () => { await steps?.fresh?.(); }, calls: () => calls, hub, eventSource, runSource, shotSource: (id) => { for (const p of projects) if (p.dirs.has(id)) return { ...p.dirs.get(id) }; return null; } };
}
