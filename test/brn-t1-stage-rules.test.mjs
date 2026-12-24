// BRN-T1 [sev:high] Dev Desk T-0208: the stage rules of the Branches page, read through openBranches on a fake git and gh.
// Owner words (2026-12-22, verbatim): "where the branches are and what state they are in, where are they stuck"
// BRN-T1 s1 a branch that only points at a base commit is "no commits", never merged.
// BRN-T1 s2 merged by a merge commit.
// BRN-T1 s3 merged by squash: known by the PR head sha, never by the branch name.
// BRN-T1 s4 work after the merge is "merged +N"; an older PR head whose tip is in the base is merged.
// BRN-T1 s5 a PR merged into another work branch is a stack.
// BRN-T1 s6 only the named workflows count; a suite with no workflow run is ignored.
// BRN-T1 s7 cancelled, newest run, worst workflow, over 30 suites.
// BRN-T1 s8 a project with no dev branch, from config alone.
// BRN-T1 s9 GitHub not read is never a verdict, not even after an old red.
// BRN-T1 s10 not reached, not read and no such stage differ in tone and word.
// BRN-T1 s11 every stuck line at 1 h 59 min and 2 h 1 min, a CI re-run from its own start, and the rows that never are.
// BRN-T1 s12 hidden buckets, counts, order (owner 2026-12-22 Q5, verbatim: "order by most active"; it replaced red first).
// BRN-T1 s13 ticket of a branch.
// BRN-T1 s14 text cleaning, fixed lists, word length (last: it reads the cells of all sections).
// BRN-T1 s15 local proof result files (lead addendum 3).
// BRN-T1 s16 trunk branches.
// BRN-T1 s17 Pushed words.
// BRN-T1 s18 Deployed words.
// BRN-T1 s19 Review and draft words.
// BRN-T1 s20 a failed git read is never a verdict (review R1).
// BRN-T1 s21 squash merged with an older local tip (review R4).
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev": a project with dev has no main cell; s10 reads main in a project without dev.
//   In dev and not live is no longer "stuck": it waits for the next deploy, and nobody has to act (s11). concludeAt is not read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// ---- a small git and gh, in memory: only the child process is fake (makeRun({ execFile }) is the seam) ----
const H = 3600_000; const MIN = 60_000; const NOW = 1_900_000_000_000;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (label) => createHash('sha1').update(String(label)).digest('hex');
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
function gitModel() {
  const m = { commits: new Map(), refs: new Map(), worktrees: [], remote: {}, open: [], done: [], head: null, fail: {} };
  m.commit = (label, parents = [], at = NOW - H, extra = {}) => { const id = sha(label); m.commits.set(id, { id, parents, at, by: 'Test Person', subject: `work ${label}`, ...extra }); return id; };
  m.branch = (name, id) => { m.refs.set(`refs/heads/${name}`, id); return id; };
  m.resolve = (r) => { const x = String(r).replace(/\^\{commit\}$/, ''); if (x === 'HEAD') return m.head; if (m.commits.has(x)) return x; for (const p of ['', 'refs/', 'refs/heads/', 'refs/remotes/']) if (m.refs.has(p + x)) return m.refs.get(p + x); return null; };
  m.reach = (id) => { const seen = new Set(); const todo = [id]; while (todo.length) { const x = todo.pop(); if (!x || seen.has(x) || !m.commits.has(x)) continue; seen.add(x); todo.push(...m.commits.get(x).parents); } return seen; };
  m.line = (id) => { const out = []; for (let x = id; x && m.commits.has(x); x = m.commits.get(x).parents[0]) out.push(x); return out; };
  // The base line every fixture shares: r0 - r1 - r2 (dev), main at r1.
  const r0 = m.commit('r0', [], NOW - 300 * H); const r1 = m.commit('r1', [r0], NOW - 200 * H); m.base = m.commit('r2', [r1], NOW - 100 * H); m.r1 = r1; m.r0 = r0;
  m.refs.set('refs/remotes/gh/dev', m.base); m.refs.set('refs/remotes/gh/main', r1); m.remote = { dev: m.base, main: r1 };
  // n own commits on the base; the tip is last. pushed: true = the remote has the tip.
  m.work = (name, { n = 1, at = NOW - H, from = m.base, pushed = false, subject, by } = {}) => {
    let p = from; const ids = []; for (let i = 1; i <= n; i++) { p = m.commit(`${name}#${i}`, [p], at - (n - i) * 1000, { ...(subject ? { subject } : {}), ...(by ? { by } : {}) }); ids.push(p); }
    m.branch(name, p); if (pushed) m.remote[name] = p; return { tip: p, ids };
  };
  return m;
}
const suite = ({ wf = 'ci', status = 'COMPLETED', conclusion = null, created = NOW - H, updated = created, run = 7 } = {}) => ({ status, conclusion, createdAt: iso(created), updatedAt: iso(updated),
  workflowRun: wf === null ? null : { url: `https://github.com/acme/alpha/actions/runs/${run}`, runNumber: run, workflow: { name: wf } } });
const pull = ({ n = 5, branch, head, base = 'dev', state = 'OPEN', draft = false, title = `PR ${n}`, created = NOW - H, updated = created, merged = null, closed = null, review = null, oid = null, suites = [], total = suites.length, fork = false }) => ({
  number: n, title, url: `https://github.com/acme/alpha/pull/${n}`, state, isDraft: draft, createdAt: iso(created), updatedAt: iso(merged ?? closed ?? updated), closedAt: iso(closed ?? merged), mergedAt: iso(merged),
  headRefName: branch, headRefOid: head, baseRefName: base, reviewDecision: review, isCrossRepository: fork, mergeCommit: oid ? { oid } : null,
  commits: { nodes: [{ commit: { oid: head, checkSuites: { totalCount: total, nodes: suites } } }] } });
// repos: Map of folder -> model. log gets every call. hook(file, args, cwd) may return { error, stdout, wait }.
function fakeExec(repos, log = [], hook = () => null) {
  const git = (m, argv) => {
    const a = [...argv]; const cmd = a.shift();
    const val = (name) => { const i = a.findIndex((x) => x === name || x.startsWith(name + '=')); if (i < 0) return undefined; if (a[i] === name) { const [, v] = a.splice(i, 2); return v; } return a.splice(i, 1)[0].slice(name.length + 1); };
    const need = (r) => { const id = m.resolve(r); if (!id) throw Object.assign(new Error(`fatal: bad revision in /secret/place`), { code: 128 }); return id; };
    if (cmd === 'for-each-ref') {
      const f = val('--format') ?? '%(refname)'; const merged = val('--merged'); val('--sort'); const inSet = merged === undefined ? null : m.reach(need(merged));
      const pats = a.filter((x) => !x.startsWith('-'));
      return [...m.refs].filter(([r, id]) => (!pats.length || pats.some((p) => r === p || r.startsWith(p.replace(/\/?$/, '/')))) && (!inSet || inSet.has(id))).map(([r, id]) => { const c = m.commits.get(id); const wt = m.worktrees.find((w) => w.branch === r);
        const atom = { refname: r, 'refname:short': r.replace(/^refs\/(heads|remotes)\//, ''), objectname: id, objecttype: 'commit', 'committerdate:unix': String(Math.floor(c.at / 1000)), authorname: c.by, 'contents:subject': c.subject, subject: c.subject, worktreepath: wt?.path ?? '' };
        return f.replace(/%\(([^)]+)\)|%([0-9a-f]{2})/g, (_, k, x) => (x ? String.fromCharCode(parseInt(x, 16)) : (atom[k] ?? ''))); }).map((l) => l + '\n').join('');
    }
    if (cmd === 'log' || cmd === 'rev-list') {
      const f = val('--format') ?? '%H'; const n = Number(val('-n') ?? val('--max-count') ?? Infinity); const cut = a.indexOf('--not');
      const out = new Set(); for (const r of cut < 0 ? [] : a.slice(cut + 1).filter((x) => !x.startsWith('-'))) for (const x of m.reach(need(r))) out.add(x);
      const pos = (cut < 0 ? a : a.slice(0, cut)); const tips = pos.filter((x) => !x.startsWith('-')).map(need); if (pos.includes('--branches')) for (const [r, id] of m.refs) if (r.startsWith('refs/heads/')) tips.push(id); for (const x of pos.filter((y) => y.startsWith('--remotes='))) for (const [r, id] of m.refs) if (r.startsWith(`refs/remotes/${x.slice(10)}/`)) tips.push(id);
      const ids = pos.includes('--first-parent') ? m.line(tips[0]) : [...new Set(tips.flatMap((x) => [...m.reach(x)]))].sort((x, y) => m.commits.get(y).at - m.commits.get(x).at);
      const keep = ids.filter((x) => !out.has(x)).slice(0, n);
      return keep.map((x) => { const c = m.commits.get(x); return (cmd === 'rev-list' ? '%H' : f).replace('%H', x).replace('%P', c.parents.join(' ')).replace('%ct', String(Math.floor(c.at / 1000))).replace(/%x00/g, '\0'); }).map((l) => l + '\n').join('');
    }
    if (cmd === 'worktree' && a[0] === 'list') return m.worktrees.map((w) => `worktree ${w.path}\nHEAD ${m.resolve(w.branch)}\nbranch ${w.branch}\n\n`).join('');
    if (cmd === 'rev-parse') return a.filter((x) => !x.startsWith('-')).map(need).join('\n') + '\n';
    if (cmd === 'cat-file') return need(a.at(-1)) && 'commit\n';
    if (cmd === 'ls-remote') return Object.entries(m.remote).map(([b, id]) => `${id}\trefs/heads/${b}\n`).join('');
    throw Object.assign(new Error('not a read the plan names'), { code: 1 });
  };
  const answer = (file, argv, opts) => {
    let args = [...argv]; let cwd = opts?.cwd; while (args[0]?.startsWith('-')) { if (args[0] === '-C') { cwd = args[1]; args = args.slice(2); } else if (args[0] === '-c') args = args.slice(2); else args = args.slice(1); }
    const isSsh = /(^|\/)ssh$/.test(file); const isGh = !isSsh && !/(^|\/)git$/.test(file); let m = repos.get(cwd);
    if (isGh) { const slug = argv.join('\n'); m = [...repos.values()].find((x) => slug.includes(`owner=${(x.slug ?? 'acme/alpha').split('/')[0]}`) && slug.includes(`name=${(x.slug ?? 'acme/alpha').split('/')[1]}`)); }
    const kind = isSsh ? 'ssh' : isGh ? 'gh' : args[0] === 'ls-remote' ? 'remote' : 'git'; log.push({ file, args: argv, cwd, kind, repo: m, opts });
    const h = hook({ kind, args, m }); if (h) return h;
    const f = m?.fail?.[kind]; if (f) return { error: f };
    if (!m) return { error: Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }) };
    if (isGh) return { stdout: JSON.stringify({ data: { rateLimit: { cost: 2, limit: 5000, remaining: m.remaining ?? 4800, resetAt: iso(m.resetAt ?? NOW + H) }, repository: {
      open: { totalCount: m.openTotal ?? m.open.length, pageInfo: { hasNextPage: (m.openTotal ?? 0) > 100 }, nodes: m.open }, done: { totalCount: m.done.length, pageInfo: { hasNextPage: false }, nodes: m.done } } } }) };
    try { return { stdout: git(m, args) }; } catch (e) { return { error: e }; }
  };
  const child = { pid: 1, stdin: { end() {}, on() {}, destroy() {} }, stdout: { on() {} }, stderr: { on() {} }, on() { return child; }, once() { return child; }, kill() {}, unref() {} };
  const go = (file, args, opts) => { const r = answer(file, args, opts); const stderr = r.error ? `fatal: ${r.error.message} https://person:pw@example.org/x` : ''; return Promise.resolve(r.wait).then(() => (r.error ? Promise.reject(Object.assign(r.error, { stdout: r.stdout ?? '', stderr })) : { stdout: r.stdout, stderr: '' })); };
  const ef = (file, args, opts, cb) => { if (typeof opts === 'function') { cb = opts; opts = {}; } go(file, args, opts).then((o) => setImmediate(() => cb?.(null, o.stdout, o.stderr)), (e) => setImmediate(() => cb?.(e, e.stdout, e.stderr))); return child; };
  ef[promisify.custom] = (file, args, opts) => Object.assign(go(file, args, opts), { child });
  return ef;
}

let R = null; let B = null; let S = null; let missing = '';
try { S = await import('../src/branch-stages.mjs'); R = await import('../src/branch-read.mjs'); B = await import('../src/branches.mjs'); } catch (e) { missing = e.message; }
const ready = () => assert.ok(S && R && B, `the reader files load: ${missing}`);
const seenWords = []; // every cell any section drew: s14 reads them all

// One project "alpha" (remote gh, dev and main, workflow "ci") unless `repo` says otherwise.
async function rig(t, m, { repo = {}, config = {}, tickets = [], now = NOW, stamps = {}, proofs = {}, preflight = true, hook } = {}) {
  ready();
  const top = mkdtempSync(join(tmpdir(), 'brn-t1-')); t.after(() => { for (const d of ['replay/green', 'replay/tried']) try { chmodSync(join(top, d), 0o700); } catch { /* none */ } rmSync(top, { recursive: true, force: true }); });
  for (const d of ['alpha', 'home', 'data', 'bin', 'replay/green', 'replay/tried', 'preflight', 'logs', 'live']) mkdirSync(join(top, d), { recursive: true });
  writeFileSync(join(top, 'bin', 'gh'), '#!/bin/sh\nexit 9\n', { mode: 0o755 });
  const put = (file, text, at) => { writeFileSync(join(top, file), text); utimesSync(join(top, file), new Date(at), new Date(at)); };
  for (const [file, at] of Object.entries(stamps)) put(`replay/${file}`, '{}', at);
  for (const [name, [text, at]] of Object.entries(proofs)) put(`preflight/${name}`, text, at);
  const clock = { now }; const log = []; const repos = new Map([[join(top, 'alpha'), m], [join(top, 'live'), m]]);
  const cfg = { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(top, 'replay'), ...(preflight ? { preflightDir: join(top, 'preflight') } : {}), ...config,
    repos: [{ name: 'alpha', dir: join(top, 'alpha'), remote: 'gh', github: 'acme/alpha', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], proof: true, ...(typeof repo === 'function' ? repo(top) : repo) }] } };
  const b = B.openBranches({ config: cfg, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), tickets: () => tickets, run: R.makeRun({ execFile: fakeExec(repos, log, hook) }), now: () => clock.now, env: { PATH: `${join(top, 'bin')}:${process.env.PATH}` } });
  const read = async () => { await b.watch(); for (let i = 0; i < 4000 && (i === 0 || b.view().reading); i++) await new Promise((r) => setTimeout(r, 2)); assert.equal(b.view().reading, false, 'the read ended'); };
  const view = () => { const v = b.view({ repo: 'alpha', all: true }); for (const p of v.repos) for (const x of p.rows) for (const [k, c] of Object.entries(x.cells)) seenWords.push([k, c]); return v; };
  await read();
  return { b, top, put, clock, log, read, view, project: () => view().repos[0], shown: () => b.view().repos[0], row: (name) => { const r = view().repos[0].rows.find((x) => x.branch === name); assert.ok(r, `a row for ${name}`); return r; } };
}
const cell = (row, k) => [row.cells[k].s, row.cells[k].word, row.cells[k].tone];
const one = async (t, name, set, opts) => { const m = gitModel(); const w = set(m); const r = await rig(t, m, opts); return { ...r, m, w, r: r.row(name) }; };

test('BRN-T1 s1 a branch that only points at a base commit reads "no commits", never merged', async (t) => {
  const m = gitModel(); m.remote = {}; m.branch('work/at-tip', m.base); m.branch('work/on-line', m.r0);
  const g = await rig(t, m);
  for (const n of ['work/at-tip', 'work/on-line']) {
    const r = g.row(n); assert.equal(r.state, 'nocommits', n); assert.deepEqual(cell(r, 'local'), ['nocommits', 'no commits', 'none'], n);
    assert.equal(r.cells.dev.s, 'none', n); assert.equal(r.cells.main.s, 'na', n); assert.equal(r.cells.deployed.s === 'live', false, n); assert.equal(r.stuck, null, n);
  }
  assert.equal(g.project().counts.hidden.nocommits, 2); assert.equal(g.shown().rows.length, 0, 'hidden behind the count at first');
});

test('BRN-T1 s2 a tip that came in through a merge commit reads merged', async (t) => {
  const m = gitModel(); const w = m.work('work/mc'); const mc = m.commit('merge', [m.base, w.tip], NOW - MIN); m.refs.set('refs/remotes/gh/dev', mc); m.remote.dev = mc;
  const r = (await rig(t, m)).row('work/mc');
  assert.equal(r.state, 'merged'); assert.deepEqual(cell(r, 'dev'), ['merged', 'merged', 'good']); assert.deepEqual(cell(r, 'local'), ['done', 'done', 'good']); assert.equal(r.cells.main.s, 'na', 'main is not followed'); assert.equal(r.stuck, null);
});

test('BRN-T1 s3 a squash merge is known by the PR head sha, not by the branch name', async (t) => {
  const m = gitModel(); const a = m.work('work/squash', { pushed: true, at: NOW - 30 * H }); m.work('work/reused', { at: NOW - H });
  m.done.push(pull({ n: 8, branch: 'work/squash', head: a.tip, state: 'MERGED', merged: NOW - 2 * H, created: NOW - 5 * H, oid: sha('squashed') }),
    pull({ n: 3, branch: 'work/reused', head: sha('somebody else'), state: 'MERGED', merged: NOW - 40 * H, created: NOW - 50 * H }));
  const g = await rig(t, m); const r = g.row('work/squash');
  assert.equal(r.state, 'merged'); assert.deepEqual(cell(r, 'dev'), ['merged', 'merged', 'good']); assert.equal(r.cells.dev.at, NOW - 2 * H); assert.deepEqual(cell(r, 'pr'), ['merged', '#8', 'good']);
  assert.deepEqual([r.cells.ci.s, r.cells.ci.tone, r.cells.review.s], ['past', 'na', 'past']); assert.notEqual(g.row('work/reused').state, 'merged', 'an old PR of the same name proves nothing');
});

test('BRN-T1 s4 work after a merge reads "merged +N" and stays open; an older PR head whose tip is in the base is merged', async (t) => {
  const m = gitModel(); const w = m.work('work/more', { n: 5, at: NOW - H }); m.done.push(pull({ n: 9, branch: 'work/more', head: w.ids[2], state: 'MERGED', merged: NOW - 3 * H, created: NOW - 9 * H }));
  const v = m.work('work/old-head', { n: 4, at: NOW - 6 * H }); m.done.push(pull({ n: 17, branch: 'work/old-head', head: v.ids[1], state: 'MERGED', merged: NOW - 5 * H, created: NOW - 9 * H }));
  const mc = m.commit('merge', [m.base, v.tip], NOW - 5 * H); m.refs.set('refs/remotes/gh/dev', mc); m.remote.dev = mc;
  const g = await rig(t, m); const r = g.row('work/more');
  assert.deepEqual(cell(r, 'dev'), ['moved', 'merged +2', 'run']); assert.notEqual(r.state, 'merged');
  const o = g.row('work/old-head'); assert.equal(o.state, 'merged'); assert.deepEqual(cell(o, 'dev'), ['merged', 'merged', 'good']);
});

test('BRN-T1 s5 a PR merged into another work branch is a stack, not a merge into dev', async (t) => {
  const { r } = await one(t, 'work/part', (m) => { const w = m.work('work/part', { pushed: true }); m.done.push(pull({ n: 12, branch: 'work/part', head: w.tip, base: 'work/parent', state: 'MERGED', merged: NOW - MIN, created: NOW - H })); });
  assert.deepEqual(cell(r, 'pr'), ['stack', '#12 stack', 'info']); assert.match(r.cells.pr.note, /work\/parent/); assert.equal(r.cells.dev.s, 'none'); assert.notEqual(r.state, 'merged');
});

const ciCase = (suites, extra = {}) => (m) => { const w = m.work('work/ci', { pushed: true, at: NOW - 30 * H }); m.open.push(pull({ branch: 'work/ci', head: w.tip, created: NOW - 29 * H, suites, ...extra })); return w; };
test('BRN-T1 s6 only the workflows the config names count: a failed review check is not a red CI', async (t) => {
  for (const [suites, want, state] of [
    [[suite({ wf: 'review', conclusion: 'FAILURE' }), suite({ status: 'IN_PROGRESS' })], ['running', 'running', 'run'], 'open'],
    [[suite({ wf: 'review', conclusion: 'FAILURE' }), suite({ conclusion: 'SUCCESS' })], ['green', 'green', 'good'], 'open'],
    [[suite({ conclusion: 'FAILURE' }), suite({ wf: 'review', conclusion: 'SUCCESS' })], ['red', 'red', 'bad'], 'red'],
    [[suite({ wf: null, status: 'QUEUED' }), suite({ conclusion: 'SUCCESS' })], ['green', 'green', 'good'], 'open'],
    [[suite({ wf: null, status: 'QUEUED' })], ['none', 'no run', 'none'], 'stuck'],
    [[suite({ status: 'QUEUED' })], ['queued', 'queued', 'run'], 'open'],
    [[suite({ conclusion: 'SKIPPED' })], ['skipped', 'skipped', 'info'], 'open'],
    [[suite({ conclusion: 'TIMED_OUT' })], ['red', 'red', 'bad'], 'red'],
    [[suite({ conclusion: 'STARTUP_FAILURE' })], ['red', 'red', 'bad'], 'red'],
    [[suite({ conclusion: 'ACTION_REQUIRED' })], ['red', 'red', 'bad'], 'red'],
  ]) { const { r } = await one(t, 'work/ci', ciCase(suites)); const what = JSON.stringify(suites.map((s) => [s.workflowRun?.workflow.name, s.status, s.conclusion])); assert.deepEqual(cell(r, 'ci'), want, what); assert.equal(r.state, state, what); }
});

test('BRN-T1 s7 cancelled is a note, not red; two runs of one workflow: the newest decides; two workflows: the worst; over 30 suites: not read', async (t) => {
  const c = (await one(t, 'work/ci', ciCase([suite({ conclusion: 'CANCELLED' })]))).r; assert.deepEqual(cell(c, 'ci'), ['cancelled', 'cancelled', 'info']); assert.notEqual(c.state, 'red');
  const old = suite({ conclusion: 'FAILURE', created: NOW - 5 * H }); const fresh = suite({ conclusion: 'SUCCESS', created: NOW - H });
  for (const list of [[old, fresh], [fresh, old]]) assert.equal((await one(t, 'work/ci', ciCase(list))).r.cells.ci.s, 'green');
  const two = (await one(t, 'work/ci', ciCase([suite({ wf: 'test', conclusion: 'FAILURE' }), suite({ conclusion: 'SUCCESS' })]), { repo: { ci: ['ci', 'test'] } })).r; assert.equal(two.cells.ci.s, 'red');
  const many = (await one(t, 'work/ci', ciCase([suite({ conclusion: 'FAILURE' })], { total: 31 }))).r; assert.equal(many.cells.ci.tone, 'unknown'); assert.match(many.cells.ci.note, /over 30/); assert.notEqual(many.state, 'red');
});

test('BRN-T1 s8 a project with no dev branch: dev is "no such stage", from config alone; no default ref in the source', async (t) => {
  const m = gitModel(); m.work('work/a'); const g = await rig(t, m, { repo: { dev: null } });
  assert.equal(cell(g.row('work/a'), 'dev')[2], 'na'); assert.ok(g.project().na.includes('dev')); assert.ok(!g.project().na.includes('main'));
  for (const f of ['branch-stages.mjs', 'branch-read.mjs', 'branches.mjs']) assert.doesNotMatch(readFileSync(join(ROOT, 'src', f), 'utf8'), /['"`](?:refs\/remotes\/)?(?:gh|origin)\/(?:dev|main|master)\b/, f);
});

test('BRN-T1 s9 GitHub not read: the last answer holds for 24 hours; after that its three cells say so, git cells stay, and an old red never keeps a row red or stuck', async (t) => {
  const g = await one(t, 'work/ci', ciCase([suite({ conclusion: 'FAILURE', created: NOW - 20 * H })])); assert.equal(g.r.state, 'red');
  const before = g.r.cells; g.m.fail.gh = Object.assign(new Error('boom'), { code: 1 }); g.clock.now += 5 * MIN; await g.read(); assert.equal(g.row('work/ci').state, 'red', 'the last answer (BRN-T19)'); assert.equal(g.project().read.gh.ok, false, 'and it is said'); g.clock.now += 25 * H; await g.read();
  const r = g.row('work/ci'); for (const k of ['pr', 'ci', 'review']) { assert.deepEqual(cell(r, k), ['unread', 'unread', 'unknown'], k); assert.match(r.cells[k].note, /not read/i, k); }
  assert.ok(!['red', 'stuck'].includes(r.state), r.state); assert.equal(r.stuck, null); assert.deepEqual(cell(r, 'pushed'), ['pushed', 'pushed', 'good']); assert.deepEqual(r.cells.local.s, before.local.s); assert.equal(g.project().read.gh.ok, false);
});

test('BRN-T1 s10 not reached, not read and no such stage never look the same', async (t) => {
  const none = (await one(t, 'work/a', (m) => m.work('work/a'), { repo: { deploy: undefined } })).r;
  const m = gitModel(); m.work('work/a'); m.fail = { gh: Object.assign(new Error('x'), { code: 1 }), remote: Object.assign(new Error('x'), { code: 128 }) };
  const g = await rig(t, m, { repo: (top) => ({ main: 'gh/nowhere', deploy: { kind: 'log', dir: join(top, 'no-such-folder'), pattern: '^serving: ([0-9a-f]{40})$', from: 'dev' } }) });
  for (const d of ['green', 'tried']) chmodSync(join(g.top, 'replay', d), 0); g.clock.now += 5 * MIN; await g.read(); const unread = g.row('work/a');
  const lost = (await one(t, 'work/a', (x) => x.work('work/a'), { repo: { dev: 'gh/nowhere' } })).r;
  const na = (await one(t, 'work/a', (x) => x.work('work/a'), { repo: { remote: null, github: null, dev: null, proof: false, ci: [], main: 'gh/main' } })).r;
  const live = (await one(t, 'work/a', (x) => { x.head = x.base; return x.work('work/a'); }, { repo: (top) => ({ deploy: { kind: 'head', dir: join(top, 'live'), from: 'dev' } }) })).r;
  const U = { ...unread.cells, dev: lost.cells.dev }; const N = { ...none.cells, deployed: live.cells.deployed };
  for (const k of ['proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed']) {
    assert.deepEqual([N[k].tone, U[k].tone, na.cells[k].tone], ['none', 'unknown', 'na'], k); assert.equal(new Set([N[k].word, U[k].word, na.cells[k].word]).size, 3, `${k}: three words`); assert.equal(new Set([N[k].s, U[k].s, na.cells[k].s]).size, 3, k);
  }
  const alone = async (main) => (await one(t, 'work/a', (x) => x.work('work/a'), { repo: { dev: null, main } })).r.cells.main.tone; assert.deepEqual([await alone('gh/main'), await alone('gh/nowhere')], ['none', 'unknown']); assert.deepEqual([none.cells.main.tone, unread.cells.main.tone], ['na', 'na'], 'not followed beside dev'); assert.deepEqual([unread.state, lost.state].filter((s) => ['red', 'stuck', 'merged', 'nocommits'].includes(s)), [], 'an unread source is never a verdict');
});

const at = (x, y) => x + y; // a case is built around T, then read at T + 1 h 59 min and T + 2 h 1 min
const T0 = NOW - 10 * H;
const STUCK = [
  ['pushed, no PR', (m) => m.work('work/s', { pushed: true, at: T0 }), {}, 'pushed', /^no PR 2 h$/],
  ['PR, no counted run', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 5 * H }); m.open.push(pull({ branch: 'work/s', head: w.tip, created: T0 })); }, {}, 'pr', /^no CI 2 h$/],
  ['CI running', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 5 * H }); m.open.push(pull({ branch: 'work/s', head: w.tip, created: T0 - 4 * H, suites: [suite({ status: 'IN_PROGRESS', created: T0 })] })); }, {}, 'ci', /^CI running 2 h$/],
  ['a CI re-run counts from its own start', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 50 * H }); m.open.push(pull({ branch: 'work/s', head: w.tip, created: T0 - 40 * H, suites: [suite({ status: 'IN_PROGRESS', created: T0 - 20 * H, updated: T0 })] })); }, {}, 'ci', /^CI running 2 h$/],
  ['CI cancelled', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 5 * H }); m.open.push(pull({ branch: 'work/s', head: w.tip, created: T0 - 4 * H, suites: [suite({ conclusion: 'CANCELLED', created: T0 - 3 * H, updated: T0 })] })); }, {}, 'ci', /^CI cancelled 2 h$/],
  ['CI green, not merged', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 5 * H }); m.open.push(pull({ branch: 'work/s', head: w.tip, created: T0 - 4 * H, suites: [suite({ conclusion: 'SUCCESS', created: T0 - 3 * H, updated: T0 })] })); }, {}, 'ci', /^green, not merged 2 h$/],
  ['proved, not pushed', (m) => m.work('work/s', { at: T0 - 5 * H }), { stamps: { [`green/${sha('work/s#1')}.json`]: T0 } }, 'proof', /^proved, not pushed 2 h$/],
  ['local proof failed', (m) => m.work('work/s', { at: T0 - 5 * H }), { proofs: { [`${sha('work/s#1').slice(0, 8)}-stages.log`]: ['A3 start 08:23:13\nA3 rc=1 08:42:08\n', T0] } }, 'proof', /^local proof failed\b/],
];
test('BRN-T1 s11 never stuck: in dev, not live: it waits for the next deploy, also after a day', async (t) => {
  for (const concludeAt of [undefined, 'main']) for (const ago of [119 * MIN, 121 * MIN, 25 * H]) {
    const { r } = await one(t, 'work/s', (m) => { const w = m.work('work/s', { pushed: true, at: T0 - 5 * H }); m.head = m.base; m.done.push(pull({ branch: 'work/s', head: w.tip, state: 'MERGED', merged: T0, created: T0 - 4 * H })); }, { repo: (top) => ({ concludeAt, deploy: { kind: 'head', dir: join(top, 'live'), from: 'dev' } }), now: at(T0, ago) });
    assert.deepEqual([r.state, r.stuck, r.complete], ['merged', null, false], `after ${ago / MIN} m`);
  }
});
for (const [what, set, opts, stage, word] of STUCK) test(`BRN-T1 s11 stuck: ${what}`, async (t) => {
  const early = await one(t, 'work/s', set, { ...opts, now: at(T0, 119 * MIN) }); assert.equal(early.r.state, 'open', '1 h 59 min is not stuck'); assert.equal(early.r.stuck, null);
  const late = await one(t, 'work/s', set, { ...opts, now: at(T0, 121 * MIN) }); assert.equal(late.r.state, 'stuck', '2 h 1 min is stuck'); assert.match(late.r.stuck.word, word); assert.equal(late.r.stuck.since, T0); assert.equal(late.r.stuck.stage, stage);
});

test('BRN-T1 s11 never stuck: local only is quiet; red at once; merged, live, closed and no commits rows', async (t) => {
  const m = gitModel(); m.head = null; m.work('work/quiet', { at: NOW - 20 * H }); m.work('work/new', { at: NOW - H });
  const a = m.work('work/red', { pushed: true, at: NOW - 3 * H }); m.open.push(pull({ n: 1, branch: 'work/red', head: a.tip, created: NOW - 2 * H, suites: [suite({ conclusion: 'FAILURE', created: NOW - 20 * MIN, updated: NOW - 5 * MIN })] }));
  const b = m.work('work/merged', { pushed: true, at: NOW - 30 * H }); m.done.push(pull({ n: 2, branch: 'work/merged', head: b.tip, state: 'MERGED', merged: NOW - 20 * H, created: NOW - 25 * H }));
  const c = m.work('work/closed', { pushed: true, at: NOW - 30 * H }); m.done.push(pull({ n: 3, branch: 'work/closed', head: c.tip, state: 'CLOSED', closed: NOW - 20 * H, created: NOW - 25 * H }));
  const l = m.work('work/live', { pushed: true, at: NOW - 30 * H }); m.head = l.tip; m.branch('work/none', m.base);
  const g = await rig(t, m, { repo: (top) => ({ deploy: { kind: 'head', dir: join(top, 'live'), from: 'main' } }) });
  const st = (n) => g.row(n).state; assert.equal(st('work/quiet'), 'quiet'); assert.deepEqual(cell(g.row('work/quiet'), 'local'), ['quiet', 'quiet', 'info']); assert.equal(st('work/new'), 'open'); assert.equal(g.row('work/new').cells.local.tone, 'good'); assert.match(g.row('work/new').cells.local.word, /^1 commits?$/);
  assert.equal(st('work/red'), 'red'); assert.equal(st('work/merged'), 'merged'); assert.equal(st('work/closed'), 'closed'); assert.deepEqual(cell(g.row('work/closed'), 'pr'), ['closed', '#3 closed', 'info']);
  assert.deepEqual(cell(g.row('work/live'), 'deployed'), ['live', 'live', 'good']); assert.notEqual(st('work/live'), 'stuck');
  for (const n of ['work/quiet', 'work/merged', 'work/closed', 'work/live', 'work/none']) assert.equal(g.row(n).stuck, null, n);
});

test('BRN-T1 s12 what is hidden: merged over 24 h, not moved for 7 days, no commits; the counts always add up; newest first (owner Q5 "order by most active")', async (t) => {
  const m = gitModel(); m.remote = {}; const mg = (n, name, ago) => { const w = m.work(name, { at: NOW - ago - H }); m.done.push(pull({ n, branch: name, head: w.tip, state: 'MERGED', merged: NOW - ago, created: NOW - ago - H })); };
  mg(1, 'work/m23', 23 * H); mg(2, 'work/m25', 25 * H); m.work('work/d6', { at: NOW - 144 * H }); m.work('work/d8', { at: NOW - 192 * H }); m.branch('work/n1', m.base); m.branch('work/n2', m.r1);
  m.work('work/o1', { at: NOW - 30 * MIN }); m.work('work/o2', { at: NOW - 10 * MIN }); m.work('work/st', { at: NOW - 5 * H, pushed: true });
  const r = m.work('work/red', { at: NOW - 9 * H, pushed: true }); m.open.push(pull({ n: 4, branch: 'work/red', head: r.tip, created: NOW - 8 * H, suites: [suite({ conclusion: 'FAILURE', created: NOW - 7 * H })] }));
  const g = await rig(t, m); const p = g.shown(); const c = p.counts;
  assert.deepEqual(p.rows.map((x) => x.branch), ['work/o2', 'work/o1', 'work/st', 'work/red', 'work/m23', 'work/d6']);
  assert.deepEqual(c.hidden, { merged: 1, old: 1, nocommits: 2 }); assert.deepEqual([c.red, c.stuck, c.open, c.quiet, c.closed, c.merged, c.shown, c.local, c.total], [1, 1, 2, 1, 0, 1, 6, 10, 10]);
  assert.equal(c.shown + c.hidden.merged + c.hidden.old + c.hidden.nocommits, c.total); assert.equal(g.project().rows.length, 10, 'all rows on request');
  assert.equal(g.b.view().windowDays, 7); const three = await rig(t, m, { config: { windowDays: 3 } }); assert.equal(three.b.view().windowDays, 3, 'the page reads the number from the answer'); assert.equal(three.shown().counts.hidden.old, 2);
});

test('BRN-T1 s13 ticket: the board branch field first, then T-n in the name; an unknown ticket is none', async (t) => {
  const board = [{ key: 'T-0009', name: 'Exact', branch: 'work/t0151-x' }, { key: 'T-0151', name: 'Prune', branch: '' }, { key: 'T-0044', name: 'Two', branch: 'work/a + work/b' }];
  const m = gitModel(); for (const n of ['work/t0151-x', 'work/t0151-y', 'work/T-151-z', 'work/b', 'work/t-0999-u', 'work/part0151']) m.work(n);
  const g = await rig(t, m, { tickets: board }); const k = (n) => g.row(n).ticket;
  assert.deepEqual([k('work/t0151-x'), k('work/t0151-y')], [{ key: 'T-0009', by: 'branch' }, { key: 'T-0151', by: 'name' }]); assert.equal(k('work/T-151-z')?.key, 'T-0151'); assert.equal(k('work/b')?.key, 'T-0044'); assert.equal(k('work/t-0999-u') ?? null, null); assert.equal(k('work/part0151') ?? null, null);
  assert.equal(g.row('work/t0151-y').title, 'Prune'); assert.equal(g.row('work/t-0999-u').title, 'work work/t-0999-u#1', 'no ticket, no PR = the subject');
  const p = gitModel(); for (const [n, title] of [['work/t0032-p5', 'P5 amend check'], ['work/t0032-p6', 'P6 short close']]) { const w = p.work(n, { pushed: true }); p.open.push(pull({ n: Number(n.at(-1)), branch: n, head: w.tip, title })); } const two = await rig(t, p, { tickets: [{ key: 'T-0032', name: 'One name for all parts', branch: '' }] });
  assert.deepEqual(['work/t0032-p5', 'work/t0032-p6'].map((n) => [two.row(n).title, two.row(n).ticket.key]), [['P5 amend check', 'T-0032'], ['P6 short close', 'T-0032']], 'the PR title comes first, the key stays');
});

const PF = (text, ago, more = {}) => [(m) => m.work('work/p', { n: 3, at: NOW - 30 * MIN }), { proofs: { [`${sha('work/p#3').slice(0, 8)}-stages.log`]: [text, NOW - ago] }, ...more }];
test('BRN-T1 s15 local proof files: the real sample reads "failed A3", with the file time', async (t) => {
  const { r } = await one(t, 'work/p', ...PF('A3 start 08:23:13\nA3 rc=1 08:42:08\nA4 rc=125 08:42:30\nA5 rc=2 08:42:32\n', 10 * MIN));
  assert.deepEqual(cell(r, 'proof'), ['failed', 'failed A3', 'bad']); assert.equal(r.cells.proof.at, NOW - 10 * MIN); assert.equal(r.state, 'open', 'not stuck before 2 h');
});
test('BRN-T1 s15 local proof files: running, unfinished, passed, and lines that do not count', async (t) => {
  for (const [what, text, ago, want] of [
    ['a start with no end, 2 h 59 min old', 'A3 start 08:23:13\n', 179 * MIN, ['running', 'running A3', 'run']],
    ['the same, 3 h 1 min old', 'A3 start 08:23:13\n', 181 * MIN, ['unfinished', 'unfinished', 'info']],
    ['one step done, the next running', 'A3 start 08:00:00\nA3 rc=0 08:10:00\nA4 start 08:10:01\n', MIN, ['running', 'running A4', 'run']],
    ['a failure of one step wins over the next one running', 'A3 start 08:00:00\nA3 rc=1 08:10:00\nA4 start 08:10:01\n', MIN, ['failed', 'failed A3', 'bad']],
    ['all ended with 0', 'A3 start 08:00:00\nA3 rc=0 08:10:00\nA4 rc=0 08:20:00\n', MIN, ['passed', 'passed', 'good']],
    ['the first failing step is named, not the first step', 'A3 rc=0 08:10:00\nA4 rc=125 08:20:00\nA5 rc=2 08:30:00\n', MIN, ['failed', 'failed A4', 'bad']],
    ['other lines do not count', 'said: A9 rc=9 08:00:00\nA9 rc=9\nA9 rc=x 08:00:00\nA9 begin 08:00:00\nB9 rc=9 08:00:00\nA3 rc=0 08:10:00\nload 33\n', MIN, ['passed', 'passed', 'good']],
    ['no line that counts', 'hello\n', MIN, ['none', 'none', 'none']], ['an empty file', '', MIN, ['none', 'none', 'none']],
    ['a very large file', `A3 rc=1 08:00:00\n${'x'.repeat(99)}\n`.repeat(4000), MIN, ['failed', 'failed A3', 'bad']],
  ]) { const { r } = await one(t, 'work/p', ...PF(text, ago)); assert.deepEqual(cell(r, 'proof'), want, what); if (want[0] === 'passed' && /A4/.test(text)) assert.match(r.cells.proof.note, /A3.*A4/, 'the steps are in the note'); }
});
test('BRN-T1 s15 local proof files: the last line of a step decides (lead ruling 2026-12-22)', async (t) => {
  for (const [what, text, ago, want] of [
    ['failed, then passed', 'A3 start 08:00:00\nA3 rc=1 08:10:00\nA3 start 08:11:00\nA3 rc=0 08:20:00\n', MIN, ['passed', 'passed', 'good']], ['passed, then failed', 'A3 rc=0 08:00:00\nA3 rc=1 08:10:00\n', MIN, ['failed', 'failed A3', 'bad']],
    ['failed, then started again', 'A3 rc=1 08:00:00\nA3 start 08:10:00\n', MIN, ['running', 'running A3', 'run']], ['the same, over 3 h old', 'A3 rc=1 08:00:00\nA3 start 08:10:00\n', 181 * MIN, ['unfinished', 'unfinished', 'info']],
    ['one step passed again, another still failed', 'A3 rc=1 08:00:00\nA4 rc=125 08:01:00\nA3 rc=0 08:10:00\n', MIN, ['failed', 'failed A4', 'bad']],
  ]) assert.deepEqual(cell((await one(t, 'work/p', ...PF(text, ago))).r, 'proof'), want, what);
});
test('BRN-T1 s15 local proof files: at most 64 KB is read', async (t) => {
  const pad = `${'x'.repeat(99)}\n`.repeat(3000); // the one line that counts sits in the middle, over 64 KB from both ends
  const { r } = await one(t, 'work/p', ...PF(`${pad}A3 rc=1 08:00:00\n${pad}`, MIN)); assert.deepEqual(cell(r, 'proof'), ['none', 'none', 'none']);
});
test('BRN-T1 s15 local proof files: against a replay stamp the newer one wins; an older own commit reads older; a strange sha is ignored', async (t) => {
  const tip = sha('work/p#3'); const f = 'A3 rc=1 08:42:08\n';
  assert.deepEqual(cell((await one(t, 'work/p', ...PF(f, 20 * MIN, { stamps: { [`green/${tip}.json`]: NOW - 10 * MIN } }))).r, 'proof'), ['green', 'green', 'good'], 'the stamp is newer');
  assert.deepEqual(cell((await one(t, 'work/p', ...PF(f, 10 * MIN, { stamps: { [`green/${tip}.json`]: NOW - 20 * MIN } }))).r, 'proof'), ['failed', 'failed A3', 'bad'], 'the file is newer');
  const set = (m) => m.work('work/p', { n: 3, at: NOW - 30 * MIN });
  const old = (await one(t, 'work/p', set, { proofs: { [`${sha('work/p#1').slice(0, 8)}-stages.log`]: [f, NOW - 10 * MIN] } })).r; assert.deepEqual(cell(old, 'proof').slice(0, 3), ['older', 'older sha', 'info']); assert.equal(old.cells.proof.at, NOW - 10 * MIN);
  assert.equal((await one(t, 'work/p', set, { proofs: { [`${sha('stranger').slice(0, 8)}-stages.log`]: [f, NOW], [`${tip.slice(0, 8)}-a3.log`]: [f, NOW] } })).r.cells.proof.s, 'none');
  assert.deepEqual(cell((await one(t, 'work/p', set, { stamps: { [`tried/${tip}.json`]: NOW - 10 * MIN } })).r, 'proof'), ['tried', 'tried', 'good']);
  assert.equal((await one(t, 'work/p', set, { stamps: { [`green/${sha('work/p#1')}.json`]: NOW - 10 * MIN } })).r.cells.proof.s, 'older');
});
test('BRN-T1 s15 local proof files: off without preflightDir, never read for a project without proof, and a red GitHub CI stays the first reason', async (t) => {
  const text = 'A3 rc=1 08:42:08\n';
  assert.equal((await one(t, 'work/p', ...PF(text, 5 * H, { preflight: false }))).r.cells.proof.s, 'none'); const na = (await one(t, 'work/p', ...PF(text, 5 * H, { repo: { proof: false } }))).r; assert.equal(na.cells.proof.tone, 'na'); assert.notEqual(na.state, 'stuck');
  const both = await one(t, 'work/ci', ciCase([suite({ conclusion: 'FAILURE', created: NOW - 5 * H })]), { proofs: { [`${sha('work/ci#1').slice(0, 8)}-stages.log`]: [text, NOW - 9 * H] } });
  assert.equal(both.r.state, 'red'); assert.match(both.r.stuck.word, /^CI red 5 h$/); assert.equal(both.r.cells.proof.s, 'failed');
});

test('BRN-T1 s16 trunk branches: never merged, never stuck, the unpushed count still shows', async (t) => {
  const m = gitModel(); m.branch('dev', m.r1); let p = m.r1; for (let i = 0; i < 21; i++) p = m.commit(`main+${i}`, [p], NOW - 9 * H + i * 1000); m.branch('main', p);
  const g = await rig(t, m, { stamps: { [`green/${p}.json`]: NOW - 8 * H } });
  for (const n of ['dev', 'main']) { const r = g.row(n); assert.deepEqual([r.cells.local.word, r.cells.local.tone], ['trunk', 'info'], n); assert.equal(r.stuck, null, n); assert.ok(!['merged', 'stuck', 'red'].includes(r.state), `${n} is ${r.state}`); }
  assert.deepEqual(cell(g.row('main'), 'pushed'), ['behind', '21 unpushed', 'run']);
  assert.equal(g.row('dev').cells.dev.word, 'trunk', 'its own column'); assert.equal(g.row('main').cells.main.tone, 'na', 'main is not followed beside dev (T-0223); its first cell says trunk'); const b = await rig(t, m, { tickets: [{ key: 'T-0001', name: 'x', branch: 'main, dev' }] }); for (const n of ['dev', 'main']) assert.equal(b.row(n).ticket, null, `${n} carries no ticket`);
});

test('BRN-T1 s17 Pushed: same sha, N unpushed, differs, not pushed', async (t) => {
  const m = gitModel(); m.work('work/same', { pushed: true }); const b = m.work('work/behind', { n: 4 }); m.remote['work/behind'] = b.ids[1]; m.work('work/none'); m.work('work/other'); m.remote['work/other'] = sha('rewritten'); m.work('work/zero', { n: 2 }); m.remote['work/zero'] = m.base;
  const g = await rig(t, m); const w = (n) => cell(g.row(n), 'pushed');
  assert.deepEqual([w('work/same'), w('work/behind'), w('work/none'), w('work/other'), w('work/zero')], [['pushed', 'pushed', 'good'], ['behind', '2 unpushed', 'run'], ['none', 'not pushed', 'none'], ['differs', 'differs', 'info'], ['behind', '2 unpushed', 'run']]);
});

test('BRN-T1 s18 Deployed: an ancestor of the live commit or its merge commit on the live line is live; an unknown live commit is not read', async (t) => {
  const m = gitModel(); const a = m.work('work/in', { at: NOW - H }); const q = m.work('work/squashed', { at: NOW - 3 * H }); m.work('work/out');
  const sq = m.commit('squash commit', [m.base], NOW - 2 * H); m.done.push(pull({ n: 6, branch: 'work/squashed', head: q.tip, state: 'MERGED', merged: NOW - 2 * H, oid: sq })); const live = m.commit('live', [sq, a.tip], NOW - MIN);
  const repo = (top) => ({ deploy: { kind: 'log', dir: join(top, 'logs'), pattern: '^serving: ([0-9a-f]{40})$', from: 'dev' } }); const g = await rig(t, m, { repo });
  assert.equal(g.row('work/in').cells.deployed.tone, 'unknown', 'no log file yet');
  g.put('logs/n-1.log', `start\nserving: ${live}\n`, NOW - 5 * H); g.put('logs/n-2.log', 'start\nfailed early\n', NOW - 2 * H); g.clock.now += 5 * MIN; await g.read();
  const s = (n) => cell(g.row(n), 'deployed'); assert.deepEqual([s('work/in'), s('work/squashed'), s('work/out')], [['live', 'live', 'good'], ['live', 'live', 'good'], ['none', 'not live', 'none']]); assert.equal(g.row('work/in').cells.deployed.at, NOW - 5 * H, 'the time of the log that has the line');
  g.put('logs/n-3.log', `serving: ${sha('not here')}\n`, NOW); g.clock.now += 5 * MIN; await g.read(); assert.deepEqual(s('work/in'), ['unread', 'unread', 'unknown']);
});

test('BRN-T1 s19 Review and draft PR words', async (t) => {
  for (const [review, want] of [['APPROVED', ['approved', 'approved', 'good']], ['CHANGES_REQUESTED', ['changes', 'changes', 'bad']], ['REVIEW_REQUIRED', ['waiting', 'waiting', 'none']], [null, ['none', 'none', 'none']]])
    assert.deepEqual(cell((await one(t, 'work/ci', ciCase([], { review }))).r, 'review'), want);
  const d = (await one(t, 'work/ci', ciCase([], { draft: true }))).r; assert.deepEqual(cell(d, 'pr'), ['draft', '#5 draft', 'info']);
});

for (const cmd of ['rev-list', 'log']) test(`BRN-T1 s20 one git read fails (${cmd}): never merged, neither stuck nor quiet, a red CI still shows, and it heals`, async (t) => {
  const m = gitModel(); m.branch('work/none', m.r0); const w = m.work('work/mc', { pushed: true, at: NOW - 5 * H }); m.work('work/quiet', { at: NOW - 9 * H }); const mc = m.commit('mc', [m.base, w.tip], NOW - 4 * H); m.refs.set('refs/remotes/gh/dev', mc); m.remote.dev = mc;
  const r = m.work('work/red', { pushed: true, at: NOW - 9 * H }); m.refs.set('refs/remotes/gh/dev', m.commit('mr', [mc, r.tip], NOW - 3 * H)); m.open.push(pull({ n: 7, branch: 'work/red', head: r.tip, created: NOW - 8 * H, suites: [suite({ conclusion: 'FAILURE', created: NOW - 7 * H })] })); const q = m.work('work/sq', { pushed: true }); m.done.push(pull({ n: 8, branch: 'work/sq', head: q.tip, state: 'MERGED', merged: NOW - MIN }));
  let broken = true; const g = await rig(t, m, { hook: ({ args }) => (broken && args[0] === cmd ? { error: Object.assign(new Error('x'), { code: 128 }) } : null) });
  for (const n of ['work/none', 'work/mc']) { const x = g.row(n); assert.deepEqual(cell(x, 'dev'), ['unread', 'unread', 'unknown'], n); assert.equal(x.state, 'open', n); assert.equal(x.stuck, null, n); }
  assert.equal(g.row('work/red').state, 'red'); assert.match(g.row('work/red').stuck.word, /^CI red 7 h$/); assert.equal(g.row('work/sq').state, 'merged', 'a PR head still proves a merge'); const git = g.project().read.git; assert.deepEqual([git.ok, git.why], [false, 'failed']); assert.equal(g.project().read.gh.ok, true);
  broken = false; g.clock.now += 5 * MIN; await g.read(); assert.deepEqual(['work/none', 'work/mc', 'work/quiet'].map((n) => g.row(n).state), ['nocommits', 'merged', 'quiet']); assert.equal(g.project().read.git.ok, true);
});
test('BRN-T1 s20 the list of merged branches fails: a branch that waits is neither stuck nor quiet', async (t) => {
  const m = gitModel(); m.work('work/pushed', { pushed: true, at: NOW - 9 * H }); m.work('work/local', { at: NOW - 9 * H }); const base = await rig(t, m); assert.deepEqual(['work/pushed', 'work/local'].map((n) => base.row(n).state), ['stuck', 'quiet']);
  const g = await rig(t, m, { hook: ({ args }) => (args.some((a) => a.startsWith('--merged')) ? { error: Object.assign(new Error('x'), { code: 128 }) } : null) }); for (const n of ['work/pushed', 'work/local']) { assert.equal(g.row(n).cells.dev.tone, 'unknown', n); assert.deepEqual([g.row(n).state, g.row(n).stuck], ['open', null], n); }
});

test('BRN-T1 s21 squash merged while the local copy was behind: an older commit of the merged PR head is merged too; into another branch it is not', async (t) => {
  const m = gitModel(); for (const [n, name, base] of [[5, 'work/old-copy', 'dev'], [6, 'work/old-stack', 'work/parent']]) { const w = m.work(name, { n: 3, at: NOW - 3 * H }); m.branch(name, w.ids[1]); m.refs.set(`refs/remotes/gh/${name}`, w.tip); m.done.push(pull({ n, branch: name, head: w.tip, base, state: 'MERGED', merged: NOW - H, created: NOW - 2 * H, oid: sha('sq') })); }
  const g = await rig(t, m); assert.equal(g.row('work/old-copy').state, 'merged'); assert.deepEqual(cell(g.row('work/old-copy'), 'dev'), ['merged', 'merged', 'good']); assert.equal(g.row('work/old-copy').cells.dev.at, NOW - H); assert.notEqual(g.row('work/old-stack').state, 'merged');
});

test('BRN-T1 s14 text is cleaned and cut; stage and tone lists are the fixed ones; every word fits 12 characters', async (t) => {
  ready();
  assert.equal(S.cleanText('a\u0000b\u001b[31m\u202ec\u2066d\ne', 100).replace(/ /g, ''), 'ab[31mcde'); assert.equal(S.cleanText('x'.repeat(300), 100).length, 100);
  assert.deepEqual(S.STAGES.map((s) => s.id ?? s), ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main']); const tones = [...(Array.isArray(S.TONES) ? S.TONES : Object.keys(S.TONES))]; for (const x of ['good', 'run', 'bad', 'stuck', 'info', 'none', 'unknown', 'na']) assert.ok(tones.includes(x), x);
  const m = gitModel(); m.work('work/huge', { n: 1200 }); m.remote['work/huge'] = m.base; const w = m.work('work/long', { subject: 's'.repeat(400), by: 'n'.repeat(90) }); m.open.push(pull({ n: 1, branch: 'work/long', head: w.tip, title: 't'.repeat(400) }));
  const z = m.work('work/closed', { pushed: true }); m.done.push(pull({ n: 1234567, branch: 'work/closed', head: z.tip, state: 'CLOSED', closed: NOW - MIN })); const g = await rig(t, m); g.view(); const r = g.row('work/long'); assert.ok(r.subject.length <= 100 && r.title.length <= 120 && r.by.length <= 40, 'cut'); assert.equal(g.row('work/huge').ahead, 1200);
  assert.ok(seenWords.length > 300, 'the sections above filled the list'); for (const [k, c] of seenWords) { assert.ok(typeof c.word === 'string' && c.word.length >= 1 && c.word.length <= 12, `${k}: "${c.word}"`); assert.ok(tones.includes(c.tone), `${k}: tone ${c.tone}`); assert.ok(String(c.note ?? '').length <= 160, `${k} note`); if ('url' in c) assert.match(c.url, /^https:\/\/github\.com\//); }
});
