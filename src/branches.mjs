// Delta 2026-12-22 (T-0208): the cache behind the Branches page. A read starts only when a viewer asks and the cache is
// old; nobody watching = no child process. One read at a time for every viewer: local git of every project, then
// GitHub, then the dev server's commit, so a slow source never holds up a quick one.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { STAGES, ROW_STATES, baseCol, bucketOf, byOrder, concludeCol, refName, rowOf, shotsOf, ticketIndex } from './branch-stages.mjs';
import * as rd from './branch-read.mjs';
import { countShots, shotSettings } from './branch-shots.mjs';

const MIN = 60_000, DAY = 24 * 60 * MIN;
const READ_MAX_MS = 150_000, MIN_GAP_MS = 15_000, FIRST_WAIT_MS = 8000, KEEP_MERGED = 3000, HUES = 8;
const COUNT_KEEP_MS = 5 * MIN, COUNT_WAIT_MS = 20_000;
const WAIT_MS = [2, 4, 8, 10].map((n) => n * MIN); // after a failed GitHub or remote read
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
    return { kind, from, ok: rd.sshAllowed(d.host, d.path), host: d.host, path: d.path, everyMs: num(d.everyMs, 5 * MIN, MIN), fallback };
  }
  const dir = tilde(d.dir, home);
  if (!['head', 'log'].includes(kind) || typeof dir !== 'string' || !isAbsolute(dir)) return { kind: 'bad', from };
  if (kind === 'head') return { kind, from, dir };
  try { return { kind, from, dir, pattern: new RegExp(d.pattern) }; } catch { return { kind: 'bad', from }; }
}
// One project from the config. A value that may not reach an argument list makes it "not readable"; the others go on.
function checkRepo(r, home) {
  const dir = tilde(r.dir, home), ref = (v) => v == null || (REF.test(v) && !v.includes('..'));
  const bad = typeof dir !== 'string' || !isAbsolute(dir) || (r.remote != null && !REMOTE.test(r.remote)) || (r.github != null && !SLUG.test(r.github)) || !ref(r.dev) || !ref(r.main);
  return { name: r.name, bad, dir, remote: r.remote ?? null, github: r.github ?? null, dev: r.dev ?? null, main: r.main ?? null,
    ci: Array.isArray(r.ci) ? r.ci.filter((x) => typeof x === 'string') : [], proof: r.proof === true, concludeAt: r.concludeAt ?? null,
    deploy: checkDeploy(r.deploy, home), private: r.private !== false };
}
const naOf = (r) => STAGES.map((s) => s.id).filter((id) => ({ proof: !r.proof, pushed: !r.remote, pr: !r.github, ci: !r.github || !r.ci.length,
  review: !r.github, dev: !r.dev, deployed: r.deploy.kind === 'none', main: !r.main })[id]);

export function openBranches({ config = {}, example = {}, dataDir, home, tickets = () => [], run = rd.makeRun(), now = Date.now, env = process.env } = {}) {
  const c = { ...(example?.branches ?? {}), ...(config.branches ?? {}) };
  const enabled = c.enabled === true;
  const refreshMs = num(c.refreshMs, MIN, 30_000), stuckMs = num(c.stuckMs, 120 * MIN);
  const windowDays = num(c.windowDays, 7), mergedHours = num(c.mergedHours, 24);
  const replayHome = tilde(c.replayHome ?? '~/.cache/ag-ci-replay', home), preflightDir = tilde(c.preflightDir ?? null, home);
  const machine = config.flow?.localMachine ?? { id: 'qserver', label: 'QServer' };
  const kidEnv = rd.childEnv(env, home), gh = rd.findGh(typeof c.gh === 'string' && c.gh && !c.gh.startsWith('-') ? c.gh : 'gh', { env, home });
  const shotSet = shotSettings(c.shots, { home, warn: () => {} }), shots = shotSet.roots.length > 0; // the server says what it refused
  let calls = 0, startedAt = null, endedAt = null, busy = null, first = true;
  const counted = (...a) => { calls += 1; return run(...a); };
  const complain = (where, why, e) => console.error(`branches: ${where}: ${why}${e?.stderr ? ` (${e.stderr.replace(/\/\/[^@\s/]*@/g, '//').replace(/\s+/g, ' ').slice(0, 200)})` : ''}`);

  const unread = (has) => (has ? { ok: false, at: null, why: 'not read yet' } : { ok: true, at: null, why: null }); // a source a project does not have is not a failure
  const projects = [], names = new Set();
  for (const [place, r] of (enabled && Array.isArray(c.repos) ? c.repos : []).entries()) {
    if (!r || !NAME.test(r.name ?? '') || names.has(r.name)) { complain('config', 'a project with a bad or repeated name is left out'); continue; }
    names.add(r.name);
    const repo = checkRepo(r, home);
    if (repo.bad) complain(repo.name, 'a config value is not allowed');
    projects.push({ repo, hue: place % HUES, at: { run: counted, dir: repo.dir, env: kidEnv }, keep: new Map(), late: false, hubAt: 0, rows: [], skipped: 0, dirs: new Map(),
      git: null, heads: null, prs: null, live: null, hold: {}, said: {}, ssh: { askedAt: null, good: null, why: null }, logs: new Map(),
      read: { git: { ok: false, at: null, why: 'not read yet' }, remote: unread(repo.remote), gh: unread(repo.github),
        base: { ref: repo[baseCol(repo)] ?? null, sha: null, fetchedAt: null, behindRemote: null }, deploy: { ...unread(repo.deploy.kind !== 'none'), sha: null, source: null }, proof: { ok: true, at: null } } });
  }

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
  function save() {
    const known = new Set(projects.flatMap((p) => p.rows.map((r) => `${p.repo.name}\n${r.branch}`)));
    const unsure = new Set(projects.filter((p) => !p.git).map((p) => p.repo.name)); // never read since the start: keep its times
    for (const k of Object.keys(state.seen)) if (!known.has(k) && !unsure.has(k.split('\n')[0])) delete state.seen[k];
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

  async function readGit(p) {
    const { repo, at } = p, goodAt = p.read.git.at; p.subWhy = null; p.gitNow = false;
    const got = await source(p, 'git', 'git', async () => {
      if (repo.bad || !isDir(repo.dir)) throw Object.assign(new Error('dir'), { why: 'not readable' });
      return rd.gitRefs(at, repo);
    });
    if (!got) return;
    const { raw, refs } = got, base = resolve(refs, repo[baseCol(repo)]);
    const inRef = (col) => (resolve(refs, repo[col]) ? kept(p, `in ${col}`, raw, () => rd.gitMerged(at, { ref: repo[col], remote: repo.remote })) : null);
    const git = { raw, refs, base, dev: await inRef('dev'), main: await inRef('main') };
    git.line = base && await kept(p, 'base line', base, () => rd.gitFirstParent(at, { sha: base }));
    git.own = base && await kept(p, 'own commits', `${base}\n${raw}`, () => rd.gitOwn(at, { base, remote: repo.remote }));
    try { git.worktrees = await rd.gitWorktrees(at); } catch (e) { git.worktrees = new Map(); p.subWhy ??= rd.whyOf(e); }
    if (p.subWhy) p.read.git = { ok: false, at: goodAt, why: p.subWhy }; // the branches are there, but not all that is said of them
    p.git = git; p.gitNow = true; p.walks = new Map();
    p.read.base = { ...p.read.base, sha: base?.slice(0, 8) ?? null };
    if (repo.deploy.kind === 'ssh' ? !sshDue(p) : repo.deploy.kind !== 'none') await readDeploy(p);
  }

  // ---- the live commit ----
  const sshDue = (p) => p.repo.deploy.kind === 'ssh' && p.repo.deploy.ok && (p.ssh.askedAt === null || now() - p.ssh.askedAt >= p.repo.deploy.everyMs);
  async function askSsh(p) {
    p.ssh.askedAt = now();
    try { p.ssh.good = { sha: await rd.sshSha(p.at, p.repo.deploy), at: now() }; p.ssh.why = null; }
    catch (e) { const why = rd.whyOf(e, 'ssh'); if (p.ssh.why !== why) complain(`${p.repo.name} dev server`, why, e); p.ssh.why = why; }
  }
  async function liveFrom(p, d) {
    if (d.kind === 'head') return { sha: await rd.gitHeadOf({ ...p.at, dir: d.dir }), at: now(), source: 'live folder' };
    if (d.kind === 'log') return { ...rd.readDeployLog({ dir: d.dir, pattern: d.pattern, cache: p.logs }), source: 'nightly log' };
    throw Object.assign(new Error('deploy'), { why: 'bad config' });
  }
  async function readDeploy(p) {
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
    p.read.deploy = { ok: !why, at: v?.at ?? p.read.deploy.at, sha: v?.sha.slice(0, 8) ?? null, source: v?.source ?? p.read.deploy.source, ...(why ? { why } : {}) };
  }

  // ---- GitHub: the remote heads, then one call for the PRs and their CI ----
  async function held(p, key, tool, fn) {
    const h = p.hold[key]; if (h && now() < h.until) return null;
    const v = await source(p, key, tool, fn);
    p.hold[key] = v ? null : { fails: (h?.fails ?? 0) + 1, until: now() + WAIT_MS[Math.min(h?.fails ?? 0, WAIT_MS.length - 1)] };
    return v;
  }
  async function readHub(p) {
    const { repo, at } = p; p.hubAt = now();
    if (repo.remote) p.heads = await held(p, 'remote', 'git', () => rd.lsRemote(at, repo)) ?? p.heads;
    if (repo.github) {
      let limit = null;
      const prs = await held(p, 'gh', 'gh', async () => {
        const v = await rd.ghPrs(at, { gh, github: repo.github }); keepMerged(p, v.done);
        if (v.limit.remaining < rd.RATE_FLOOR) { limit = v.limit; throw Object.assign(new Error('limit'), { why: 'rate limit' }); }
        return v;
      });
      if (limit) p.hold.gh.until = Math.max(p.hold.gh.until, limit.resetAt ?? 0);
      if (prs) { p.prs = prs; if (prs.over) p.read.gh.why = 'over 100 open PRs'; }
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
  function lineOf(p, tip, branch, tips) {
    const named = new Set(); let firstAt = null;
    for (let sha = tip, x = p.git.own?.get(sha); x; sha = x.parents[0], x = p.git.own.get(sha)) {
      if (sha !== tip && tips.get(sha)?.some((b) => b !== branch)) break;
      for (const k of x.named) named.add(k);
      if (firstAt === null || x.at < firstAt) firstAt = x.at;
    }
    return { named: [...named], firstAt };
  }
  // Own commits of the tip that `sha` does not have; null when the two cannot be compared from here.
  function aheadOf(p, own, sha) {
    if (!own || !sha) return null;
    if (own.shas.has(sha)) return own.shas.size - ownOf(p, sha).shas.size;
    return own.edge.has(sha) || p.git.line?.has(sha) ? own.shas.size : null;
  }
  function prOf(p, branch, tip, open, done) {
    const { repo } = p, kept = state.merged[repo.name] ?? {}, end = refName(repo[concludeCol(repo)], repo.remote);
    const full = (head) => { const k = kept[head]; return k && (done.find((x) => x.number === k.number) ?? { ...k, head, title: '', url: `https://github.com/${repo.github}/pull/${k.number}`, state: 'merged', draft: false, createdAt: null, closedAt: k.mergedAt }); };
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
  function build(p) {
    if (!p.git) return;
    const { repo, git } = p, hub = p.read.gh.ok && p.prs, open = hub ? p.prs.open : [], done = hub ? p.prs.done : [];
    const devs = ['dev', 'main'].filter((k) => repo[k]), trunks = new Set(devs.map((k) => refName(repo[k], repo.remote)));
    p.read.base.behindRemote = p.read.remote.ok && p.heads && git.base ? (p.heads.get(refName(p.read.base.ref, repo.remote)) ?? git.base) !== git.base : null;
    const stamps = repo.proof ? rd.readStamps({ replayHome, preflightDir, now: now(), cache: p.logs }) : null;
    const ctx = { now: now(), stuckMs, windowDays, mergedHours, tickets: board, machine: machine.id, read: p.read, seen: seenIn(repo.name) };
    const list = [], dirs = new Map(), common = repo.bad ? null : rd.commonDir(repo.dir); p.skipped = 0;
    for (const x of git.refs.values()) if (x.ref.startsWith('refs/heads/')) list.push({ branch: x.ref.slice(11), ref: x.ref, tip: x.sha, info: x, local: true });
    const local = new Set(list.map((x) => x.branch));
    if (p.heads) for (const [branch, tip] of p.heads) if (!local.has(branch)) {
      const ref = `refs/remotes/${repo.remote}/${branch}`, info = git.refs.get(ref);
      list.push({ branch, ref, tip, info: info?.sha === tip ? info : null, local: false });
    }
    const rows = [], tips = new Map(), far = `refs/remotes/${repo.remote}/`; // tips: sha -> the branches that end there, here or on GitHub
    for (const x of git.refs.values()) tips.set(x.sha, [...(tips.get(x.sha) ?? []), x.ref.startsWith(far) ? x.ref.slice(far.length) : x.ref.slice(11)]);
    for (const { branch, ref, tip, info, local: here } of list) {
      if (branch.length > 200 || MARKED.test(branch)) { if (here) p.skipped += 1; continue; }
      const own = info ? ownOf(p, tip) : null, pr = repo.github ? prOf(p, branch, tip, open, done) : null, path = here ? info.worktree ?? git.worktrees.get(ref) ?? null : null;
      const line = info ? lineOf(p, tip, branch, tips) : null;
      const has = (set) => (set && info ? set.has(ref) : null);
      const f = {
        branch, local: here, trunk: trunks.has(branch), tip, tipAt: info?.at ?? null, by: info?.by ?? '', subject: info?.subject ?? pr?.title ?? '',
        worktree: !path ? 'none' : isDir(path) ? 'present' : 'gone', ahead: own ? own.shas.size : null, firstOwnAt: line?.firstAt ?? null, named: line?.named ?? [],
        onBaseLine: git.line ? git.line.has(tip) : null, inBase: { dev: has(git.dev), main: has(git.main) },
        remoteSha: p.heads?.get(branch) ?? null, pr, prUnknown: Boolean(hub && p.prs.over),
        prAhead: pr ? aheadOf(p, own, pr.head) ?? (own && info.at > pr.mergedAt ? own.shas.size : null) : null,
        inPrHead: Boolean(info && pr?.state === 'merged' && git.own?.has(pr.head) && ownOf(p, pr.head).shas.has(tip)),
        live: p.live ? (p.live.line.has(pr?.mergeOid) ? true : has(p.live.inIt)) : null,
      };
      f.remoteAhead = aheadOf(p, own, f.remoteSha);
      f.proof = stamps?.find(tip, own?.shas) ?? null;
      if (stamps) p.read.proof = { ok: stamps.ok, at: stamps.ok ? now() : p.read.proof.at };
      const row = rowOf(f, repo, ctx);
      rows.push({ ...row, bucket: bucketOf(row, ctx) });
      if (f.worktree === 'present') {
        const began = [f.firstOwnAt, rd.branchBegan(common, branch)].filter(Number.isFinite);
        dirs.set(row.id, { dir: path, since: began.length ? Math.min(...began) : (f.tipAt ?? now()) - 7 * DAY });
      }
    }
    p.rows = rows.sort(byOrder); p.dirs = dirs;
  }

  // ---- how many screenshots each branch has ----
  // The walk starts when the local git of a round is read and runs beside the rest of it, one folder at a time. The page
  // gets all new counts in one go at the end of a round; until then the old ones stay.
  let counting = null, counts = new Map(), walked = new Map();
  const wanted = new Set(); // projects whose hidden rows were asked for since the last walk
  function startCount() {
    if (!shots || counting) return;
    const due = [];
    for (const p of projects) for (const r of p.rows) {
      const at = p.dirs.get(r.id), had = walked.get(r.id);
      if (!at || (r.bucket !== 'shown' && !wanted.has(p.repo.name))) continue;
      if (!had || had.dir !== at.dir || now() - had.at >= COUNT_KEEP_MS) due.push([r.id, at]);
    }
    wanted.clear();
    counting = (async () => {
      for (const [id, at] of due) walked.set(id, { dir: at.dir, at: now(), count: await countShots({ ...shotSet, ...at }) });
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
    const t0 = now(), late = () => now() - t0 > READ_MAX_MS;
    try { board = ticketIndex(tickets()); } catch { /* the last board stays */ }
    const skip = (p, keys) => { p.late = true; if (keys[0] === 'git') p.gitNow = false; for (const k of keys) p.read[k] = { ...p.read[k], ok: false, why: 'skipped' }; build(p); };
    const order = projects.toSorted((a, b) => Number(b.late) - Number(a.late) || (a.late ? a.hubAt - b.hubAt : 0)); // left over = first now, the longest wait in front
    const servers = order.filter(sshDue);
    const asked = servers.reduce((prev, p) => prev.then(() => askSsh(p)), Promise.resolve()); // beside the reads, never in front of them
    for (const p of order) { if (late()) { skip(p, ['git']); continue; } await readGit(p); p.late = p.read.git.why === 'timeout'; build(p); }
    startCount();
    for (const p of order) {
      if (!p.gitNow || (!p.repo.remote && !p.repo.github)) continue;
      if (late()) { skip(p, [...(p.repo.remote ? ['remote'] : []), ...(p.repo.github ? ['gh'] : [])]); continue; }
      await readHub(p); build(p);
    }
    await asked;
    for (const p of servers) if (p.git) { await readDeploy(p); build(p); }
    await endCount();
    save();
  }

  // ---- what the page gets ----
  function view({ repo = null, all = false } = {}) {
    if (all && repo !== null) wanted.add(repo);
    const newest = (p) => p.rows.reduce((m, r) => Math.max(m, r.movedAt ?? 0), 0);
    const gitAt = projects.reduce((m, p) => Math.max(m, p.read.git.at ?? 0), 0) || null;
    return {
      enabled, now: now(), refreshMs, stuckMs, windowDays, reading: busy !== null, shots, stages: STAGES.map((s) => ({ ...s })),
      machines: [{ name: machine.id, label: machine.label, state: 'live', at: gitAt }, { name: 'mac', label: 'Mac', state: 'not_reporting', at: null, note: 'Mac: not reporting branches yet' }],
      repos: projects.toSorted((a, b) => newest(b) - newest(a)).map((p) => {
        const shown = p.rows.filter((r) => r.bucket === 'shown'), hidden = (b) => p.rows.filter((r) => r.bucket === b).length;
        const local = p.rows.filter((r) => r.machines[0] !== 'github').length;
        const { proof, ...health } = p.read;
        return {
          name: p.repo.name, hue: p.hue, private: p.repo.private, na: naOf(p.repo), read: structuredClone(health),
          counts: { total: p.rows.length, local: local + p.skipped, githubOnly: p.rows.length - local, skipped: p.skipped, shown: shown.length,
            ...Object.fromEntries(ROW_STATES.filter((s) => s !== 'nocommits').map((s) => [s, shown.filter((r) => r.state === s).length])),
            hidden: { merged: hidden('merged'), old: hidden('old'), nocommits: hidden('nocommits') } },
          rows: (all && p.repo.name === repo ? p.rows : shown).map(({ bucket, ...r }) => ({ ...r, shots: shotsOf(r.shots.need, p.dirs.has(r.id) ? counts.get(r.id) : null) })),
        };
      }),
    };
  }
  async function watch(want) {
    const due = startedAt === null || now() - startedAt >= refreshMs - slackOf(refreshMs);
    if (enabled && !busy && due && (endedAt === null || now() - endedAt >= MIN_GAP_MS)) {
      startedAt = now();
      busy = read().catch((e) => complain('read', e?.message ?? 'failed')).finally(() => { busy = null; endedAt = now(); });
      if (first) { // the first viewer of this process waits a little, so the page does not open empty
        first = false; let timer;
        await Promise.race([busy, new Promise((r) => { timer = setTimeout(r, FIRST_WAIT_MS); })]); clearTimeout(timer);
      }
    }
    return view(want);
  }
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
    if (!enabled || busy || (startedAt !== null && now() - startedAt < refreshMs - slackOf(refreshMs)) || (endedAt !== null && now() - endedAt < MIN_GAP_MS)) return;
    startedAt = now(); busy = read().catch((e) => complain('read', e?.message ?? 'failed')).finally(() => { busy = null; endedAt = now(); });
  }
  return { merged, worktrees, look, enabled, watch, view, calls: () => calls, shotSource: (id) => { for (const p of projects) if (p.dirs.has(id)) return { ...p.dirs.get(id) }; return null; } };
}
