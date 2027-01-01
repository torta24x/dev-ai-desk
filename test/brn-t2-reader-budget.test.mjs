// BRN-T2 [sev:high] Dev Desk T-0208: what one read of the Branches page costs, when it starts, and what a failed source does.
// Owner words (2026-12-22, verbatim): "where the branches are and what state they are in, where are they stuck"
// BRN-T2 s1 the same number of git and gh calls for 4 and for 400 branches.
// BRN-T2 s2 one read at a time, one child process at a time, the cache during a read.
// BRN-T2 s3 nobody watches = nothing is read.
// BRN-T2 s4 refreshMs from the start of a read, 15 s from its end.
// BRN-T2 s5 hostile branch names and titles never reach an argument list.
// BRN-T2 s6 how a child process is started.
// BRN-T2 s7 gh and ls-remote failures: reason word, nothing raw, waiting time.
// BRN-T2 s8 the state file across a restart.
// BRN-T2 s9 one project that cannot be read never hides the others.
// BRN-T2 s10 the time cap of a read, and a fair order after it.
// BRN-T2 s11 branches that are only on GitHub.
// BRN-T2 s12 the Mac notice, an old base, and off.
// BRN-T2 s13 the deployed version read over ssh (owner Q10: read it from the dev server; lead addendum 2 point 1).
// BRN-T2 s14 projects: most active first (owner Q5, verbatim: "order by most active").
// Changed 12-25 (T-0276, lead ruling; owner: "pull request issue ... multiple feature branches ... PR has no CI run"): a project with an open pull request asks GitHub two more things, by name: the state of its
//   workflows and its runners, once for the project and not for each branch. s1 still holds what it was made for: the same number for 4 and for 400 branches, 2 calls as before plus these 2; a project without an open pull request makes none of them.
//   The fake gh answers the two (one active workflow, one online runner), so no row changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withPins } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
    const state = isGh ? /^repos\/([^/]+\/[^/?]+)\/actions\/(workflows|runners)\?/.exec(argv[1] ?? '') : null; // T-0276: can the CI of the project run
    if (isGh) { const slug = argv.join('\n'); m = [...repos.values()].find((x) => (state ? (x.slug ?? 'acme/alpha') === state[1] : slug.includes(`owner=${(x.slug ?? 'acme/alpha').split('/')[0]}`) && slug.includes(`name=${(x.slug ?? 'acme/alpha').split('/')[1]}`))); }
    const kind = isSsh ? 'ssh' : isGh ? 'gh' : args[0] === 'ls-remote' ? 'remote' : 'git'; log.push({ file, args: argv, cwd, kind, repo: m, opts });
    const h = hook({ kind, args, m }); if (h) return h;
    const f = m?.fail?.[kind]; if (f) return { error: f };
    if (!m) return { error: Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }) };
    if (state) return { stdout: JSON.stringify(state[2] === 'workflows' ? { total_count: 1, workflows: [{ name: 'ci', path: '.github/workflows/ci.yml', state: 'active', updated_at: iso(NOW - H) }] } : { total_count: 1, runners: [{ name: 'box-1', status: 'online', labels: [{ name: 'self-hosted' }] }] }) };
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

let R = null; let B = null; let missing = '';
try { R = await import('../src/branch-read.mjs'); B = await import('../src/branches.mjs'); } catch (e) { missing = e.message; }
const ready = () => assert.ok(R && B, `the reader files load: ${missing}`);
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const boom = (code, more = {}) => Object.assign(new Error('Command failed: stderr says /secret/place'), { code, ...more });

// models: { alpha: gitModel(), ... }; each project has its own folder, remote gh and GitHub name acme/<project>.
function rig(t, models, { config = {}, repo = {}, hook, data = null } = {}) {
  ready();
  const top = mkdtempSync(join(tmpdir(), 'brn-t2-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'live']) mkdirSync(join(top, d)); writeFileSync(join(top, 'bin', 'gh'), '#!/bin/sh\nexit 9\n', { mode: 0o755 });
  const repos = new Map(); for (const [name, m] of Object.entries(models)) { if (!m) continue; mkdirSync(join(top, name)); m.slug = `acme/${name}`; repos.set(join(top, name), m); }
  const first = Object.values(models).find(Boolean); repos.set(join(top, 'live'), first);
  const clock = { now: NOW }; const log = []; const dataDir = data ?? join(top, 'data');
  const cfg = { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(top, 'replay'), ...config,
    repos: Object.keys(models).map((name) => ({ name, dir: join(top, name), remote: 'gh', github: `acme/${name}`, dev: 'gh/dev', main: 'gh/main', ci: ['ci'], ...(repo[name] ?? {}) })) } };
  const open = () => B.openBranches({ config: withPins(cfg), example: {}, dataDir, home: join(top, 'home'), tickets: () => [], run: R.makeRun({ execFile: fakeExec(repos, log, hook && ((x) => hook(x, clock))) }), now: () => clock.now, env: { PATH: `${join(top, 'bin')}:${process.env.PATH}`, SECRET_KEY: 'do-not-pass', HOME: join(top, 'home') } });
  const b = open(); const g = { b, top, clock, log, dataDir, cfg, open };
  g.done = async (x = g.b) => { for (let i = 0; i < 5000 && x.view().reading; i++) await nap(2); assert.equal(x.view().reading, false, 'the read ended'); };
  g.read = async (x = g.b) => { await x.watch(); await nap(5); await g.done(x); };
  g.project = (name = 'alpha', x = g.b) => x.view({ repo: name, all: true }).repos.find((p) => p.name === name); g.row = (branch, name = 'alpha', x = g.b) => { const r = g.project(name, x).rows.find((q) => q.branch === branch); assert.ok(r, `a row for ${branch}`); return r; };
  g.n = (kind) => log.filter((c) => c.kind === kind).length;
  return g;
}

test('BRN-T2 s1 the number of git and gh calls does not grow with the number of branches', async (t) => {
  const isNew = (c) => c.kind === 'gh' && /\/actions\/(workflows|runners)\?/.test(c.args[1] ?? ''); const newOf = (g) => g.log.filter(isNew).map((c) => /actions\/(\w+)/.exec(c.args[1])[1]); const fresh = []; // T-0276: the two calls for the state of CI, by their names
  const counts = []; for (const n of [4, 400]) {
    const m = gitModel(); for (let i = 0; i < n; i++) { const w = m.work(`work/b${i}`, { n: 1 + (i % 3), pushed: i % 2 === 0 }); if (i < 50) m.open.push(pull({ n: i + 1, branch: `work/b${i}`, head: w.tip })); } m.head = m.base;
    const g = rig(t, { alpha: m }, { repo: { alpha: {} } }); g.cfg.branches.repos[0].deploy = { kind: 'head', dir: join(g.top, 'live'), from: 'main' }; g.b = g.open(); await g.read(); assert.equal(g.project().counts.local, n); counts.push([g.n('git'), g.n('remote'), g.log.filter((c) => c.kind === 'gh' && !isNew(c)).length]); fresh.push(newOf(g));
  }
  assert.deepEqual(counts[0], counts[1]); assert.ok(counts[1][0] <= 11 && /* one log per project tells when a branch came in (BRN-T20) */ counts[1][0] > 0, `${counts[1][0]} local git calls`); assert.deepEqual(counts[1].slice(1), [1, 2], 'one ls-remote; one gh call for the pull requests and one for the runs of the project (BRN-T23)'); // Delta 2026-12-30 (T-0397, D19 "see the last 7 days branches"): one more for-each-ref, the archive tags
  assert.deepEqual(fresh, [['workflows', 'runners'], ['workflows', 'runners']], 'T-0276: the workflows and the runners, once for the project, the same for 4 and for 400 branches');
  const m = gitModel(); for (let i = 0; i < 4; i++) m.work(`work/b${i}`, { pushed: true }); const quiet = rig(t, { alpha: m }); await quiet.read(); assert.deepEqual(newOf(quiet), [], 'no open pull request: none of the two'); assert.ok(quiet.n('gh') >= 1, 'GitHub was asked for the pull requests');
});

test('BRN-T2 s2 one read at a time, one child at a time; a call during a read gets the cache and "reading"', async (t) => {
  let now = 0; let most = 0; const m = gitModel(); m.work('work/a');
  const g = rig(t, { alpha: m }, { hook: () => { now++; most = Math.max(most, now); return null; } }); g.b.watch(); await g.done(); const each = g.log.length;
  let free; const gate = new Promise((r) => { free = r; }); const m2 = gitModel(); m2.work('work/a'); let held = 0;
  const g2 = rig(t, { alpha: m2 }, { hook: ({ kind }) => (kind === 'gh' && ++held ? { wait: gate, stdout: '{}' } : null) });
  const w1 = g2.b.watch(); const w2 = g2.b.watch(); for (let i = 0; i < 2000 && !held; i++) await nap(2);
  const v = g2.b.view(); assert.equal(v.reading, true); assert.ok(v.repos[0].rows.some((r) => r.branch === 'work/a'), 'git columns show before GitHub answers'); assert.equal(v.repos[0].rows.find((r) => r.branch === 'work/a').cells.pr.tone, 'unknown');
  g2.clock.now += 5 * MIN; g2.b.watch(); await nap(20); free(); await Promise.all([w1, w2]); await g2.done(); assert.equal(held, 1, 'one gh call for three watchers'); assert.equal(g2.log.length, each, 'the same calls as one read');
});
test('BRN-T2 s2 child processes run one after another', async (t) => {
  const ms = { alpha: gitModel(), beta: gitModel() }; let live = 0; let most = 0;
  const g = rig(t, ms, { hook: () => { live++; most = Math.max(most, live); return { get wait() { return nap(3).then(() => { live--; }); }, error: boom(1) }; } }); await g.read(); assert.ok(g.log.length >= 2); assert.equal(most, 1);
});

test('BRN-T2 s3 nobody watches = nothing is read: open, view and time passing start no child', async (t) => {
  const m = gitModel(); m.work('work/a'); const g = rig(t, { alpha: m }); for (let i = 0; i < 6; i++) { g.b.view(); g.clock.now += 30_000; await nap(10); }
  assert.equal(g.log.length, 0); assert.equal(g.b.calls(), 0); assert.equal(g.b.view().enabled, true); await g.read(); const n = g.log.length; assert.ok(n > 0); for (let i = 0; i < 6; i++) { g.clock.now += 60_000; g.b.view(); await nap(10); } assert.equal(g.log.length, n, 'and nothing after the viewer left');
  for (const f of ['branch-stages.mjs', 'branch-read.mjs', 'branches.mjs']) assert.doesNotMatch(readFileSync(join(ROOT, 'src', f), 'utf8'), /setInterval/, f);
});

test('BRN-T2 s4 not sooner than refreshMs after the last start, nor 15 s after the last end', async (t) => {
  const m = gitModel(); m.work('work/a'); const g = rig(t, { alpha: m }); await g.read(); assert.equal(g.n('gh'), 1);
  g.clock.now += 50_000; await g.read(); assert.equal(g.n('gh'), 1, 'inside refreshMs'); g.clock.now += 11_000; await g.read(); assert.equal(g.n('gh'), 2);
  let slow = true; const m2 = gitModel(); m2.work('work/a'); const s = rig(t, { alpha: m2 }, { hook: ({ kind }, clock) => { if (kind === 'gh' && slow) { slow = false; clock.now += 100_000; } return null; } });
  await s.read(); assert.equal(s.n('gh'), 1); s.clock.now += 10_000; await s.read(); assert.equal(s.n('gh'), 1, '10 s after a slow read ended'); s.clock.now += 6_000; await s.read(); assert.equal(s.n('gh'), 2, '16 s after');
});

const HOSTILE = ['$(touch x)', '<img src=x onerror=alert(1)>', '"quoted"', "it's", '-rf', '--output=x', '`id`', 'a;b&&c|d', 'work/\u2028line', 'work/\u0085next', 'work/%00x', 'work/T-0001 x', '{{7*7}}', '../../up'];
test('BRN-T2 s5 names and titles are only ever parsed: none reaches an argument list, all rows survive', async (t) => {
  const m = gitModel(); for (const [i, n] of HOSTILE.entries()) { const w = m.work(n, { subject: `s ${n}`, by: `by ${n}`, pushed: true }); m.open.push(pull({ n: i + 1, branch: n, head: w.tip, title: `title ${n}` })); }
  const long = 'x'.repeat(201); m.work(long); m.work('bell\u0007'); m.work('work/last', { n: 2 }); const g = rig(t, { alpha: m }); await g.read(); g.clock.now += 5 * MIN; await g.read();
  const p = g.project(); const names = p.rows.map((r) => r.branch); for (const n of HOSTILE.filter((x) => !/[\u2028\u0085]/.test(x))) { assert.ok(names.includes(n), n); assert.equal(g.row(n).tip, m.refs.get(`refs/heads/${n}`), n); assert.equal(g.row(n).pr?.number, HOSTILE.indexOf(n) + 1, n); }
  assert.equal(g.row('work/last').ahead, 2); assert.ok(!names.includes(long) && !names.some((n) => n.includes('\u0007'))); assert.ok(p.counts.skipped >= 2); const own = p.rows.filter((r) => r.machines.includes('qserver')).length; assert.equal(own + p.counts.skipped, HOSTILE.length + 3, 'every local branch is a row or counted as skipped'); assert.equal(p.counts.local, HOSTILE.length + 3);
  assert.doesNotMatch(JSON.stringify(p.rows), /\\u0007|\u202e/);
  for (const c of g.log) { assert.ok(Array.isArray(c.args) && c.args.every((x) => typeof x === 'string')); assert.match(c.file, /(^|\/)(git|gh)$/); for (const a of c.args) for (const n of [...HOSTILE, 'title $', 'title <', long]) assert.ok(!a.includes(n) || n === '-rf', `argument ${a}`); assert.ok(!c.args.includes('-rf')); }
});

test('BRN-T2 s6 how a child is started: no shell, a time limit, a small clean env, only reading commands', async (t) => {
  const m = gitModel(); m.work('work/a'); const g = rig(t, { alpha: m }); await g.read(); const env = g.log[0].opts.env;
  assert.deepEqual([env.GIT_OPTIONAL_LOCKS, env.GIT_TERMINAL_PROMPT, env.GH_PROMPT_DISABLED].map(String), ['0', '0', '1']); assert.match(env.GIT_SSH_COMMAND, /^ssh -o BatchMode=yes -o ConnectTimeout=10$/); assert.equal(env.SECRET_KEY, undefined); assert.equal(env.HOME, join(g.top, 'home'));
  for (const c of g.log) { assert.ok(!c.opts.shell); assert.ok(c.opts.timeout > 0 && c.opts.timeout <= 25_000, `${c.args[0]} limit ${c.opts.timeout}`); assert.equal(c.opts.killSignal, 'SIGKILL');
    if (c.kind === 'gh') { assert.deepEqual(c.args.slice(0, 2), ['api', 'graphql']); assert.ok(!c.args.some((a) => a === '-F' || a.startsWith('--field'))); assert.ok(!c.args.some((a) => /mutation/.test(a))); } else { const verb = c.args.filter((a, i) => !a.startsWith('-') && !['-c', '-C'].includes(c.args[i - 1]))[0]; assert.ok(['for-each-ref', 'log', 'rev-list', 'worktree', 'rev-parse', 'ls-remote', 'cat-file'].includes(verb), verb); if (verb === 'worktree') assert.ok(c.args.includes('list')); } }
});

for (const [what, error, why] of [['no gh', boom('ENOENT'), 'no gh'], ['a time limit', boom(null, { killed: true, signal: 'SIGKILL' }), 'timeout'], ['exit 1', boom(1), 'failed'], ['a bad answer', null, 'bad answer']])
  test(`BRN-T2 s7 gh down (${what}): the reason word shows, nothing raw, git cells unchanged, the next try after a start waits 30 s`, async (t) => {
    const m = gitModel(); m.work('work/a', { pushed: true, at: NOW - 30 * H }); let down = true; const g = rig(t, { alpha: m }, { hook: ({ kind }) => (kind === 'gh' && down ? (error ? { error } : { stdout: '<html>oops' }) : null) }); await g.read();
    const p = g.project(); assert.deepEqual([p.read.gh.ok, p.read.gh.why], [false, why]); const r = g.row('work/a'); for (const k of ['pr', 'ci', 'review']) assert.equal(r.cells[k].tone, 'unknown', k); assert.equal(r.cells.pushed.word, 'pushed'); assert.equal(r.cells.local.word.replace(/s$/, ''), '1 commit'); assert.ok(!['stuck', 'red'].includes(r.state));
    assert.doesNotMatch(JSON.stringify(g.b.view()), /secret|person|fatal|Command failed|oops/); down = false; g.clock.now += 20_000; await g.read(); assert.equal(g.n('gh'), 1, 'still waiting'); assert.equal(g.project().read.gh.ok, false); g.clock.now += 11_000; await g.read(); assert.equal(g.n('gh'), 3, 'the pull requests, then the runs'); assert.equal(g.project().read.gh.ok, true); assert.equal(g.row('work/a').cells.pr.word, 'no PR');
  });
test('BRN-T2 s7 a low rate limit stops gh until its reset time; ls-remote down makes only Pushed unknown', async (t) => {
  const m = gitModel(); m.work('work/a', { pushed: true, at: NOW - 30 * H }); m.remaining = 150; m.resetAt = NOW + H; const g = rig(t, { alpha: m }); await g.read(); g.clock.now += 5 * MIN; await g.read(); assert.equal(g.n('gh'), 1); assert.equal(g.project().read.gh.why, 'rate limit'); m.remaining = 4000; m.resetAt = NOW + 3 * H; g.clock.now = NOW + 61 * MIN; await g.read(); assert.equal(g.n('gh'), 3, 'the pull requests, then the runs');
  const m2 = gitModel(); m2.work('work/a', { pushed: true, at: NOW - 30 * H }); m2.fail.remote = boom(128); const s = rig(t, { alpha: m2 }); await s.read(); const r = s.row('work/a'); assert.deepEqual([r.cells.pushed.s, r.cells.pushed.tone, r.cells.pr.word], ['unread', 'unknown', 'no PR']); assert.notEqual(r.state, 'stuck');
});

test('BRN-T2 s8 the state file: a since time and an old squash merge survive a restart; a bad file starts empty', async (t) => {
  const m = gitModel(); const w = m.work('work/a', { at: NOW - 40 * H }); const q = m.work('work/sq', { at: NOW - 5 * H }); m.done.push(pull({ n: 3, branch: 'work/sq', head: q.tip, state: 'MERGED', merged: NOW - 2 * H, created: NOW - 4 * H }));
  const g = rig(t, { alpha: m }); await g.read(); m.remote['work/a'] = w.tip; g.clock.now = NOW + 10 * MIN; await g.read(); const seen = g.row('work/a').cells.pushed.at; assert.equal(seen, NOW + 10 * MIN, 'pushed when the desk first saw it');
  const file = join(g.dataDir, 'branches-state.json'); assert.equal(statSync(file).mode & 0o777, 0o600); m.done.length = 0; g.clock.now = NOW + 10 * MIN + 121 * MIN;
  const again = g.open(); await g.read(again); const r = g.row('work/a', 'alpha', again); assert.equal(r.cells.pushed.at, seen); assert.equal(r.state, 'stuck'); assert.equal(r.stuck.since, seen); assert.equal(g.row('work/sq', 'alpha', again).state, 'merged', 'gone from the last 100 of GitHub, still merged');
  writeFileSync(file, '{ nope'); const bad = g.open(); await g.read(bad); assert.ok(g.row('work/a', 'alpha', bad));
});

test('BRN-T2 s9 one project that cannot be read never hides the others', async (t) => {
  const ok = () => { const m = gitModel(); m.work('work/a', { pushed: true }); return m; }; const broken = ok(); broken.fail.git = boom(128); const noGh = ok(); noGh.fail.gh = boom(1); const badRef = ok();
  const g = rig(t, { alpha: ok(), gone: null, broken, nogh: noGh, badref: badRef, badarg: ok(), omega: ok() }, { repo: { badref: { dev: 'gh/not-there' }, badarg: { remote: '--upload-pack=x' } } }); await g.read(); const v = g.b.view();
  for (const n of ['alpha', 'omega', 'nogh']) { const p = v.repos.find((x) => x.name === n); assert.equal(p.read.git.ok, true, n); assert.ok(p.rows.some((r) => r.branch === 'work/a'), n); } assert.equal(v.repos.find((x) => x.name === 'omega').read.gh.ok, true); assert.equal(v.repos.find((x) => x.name === 'nogh').read.gh.ok, false);
  for (const n of ['gone', 'broken']) { const p = v.repos.find((x) => x.name === n); assert.ok(p, `${n} keeps its heading`); assert.equal(p.read.git.ok, false, n); assert.equal(p.rows.length, 0, n); }
  assert.equal(g.row('work/a', 'badref').cells.dev.tone, 'unknown'); assert.ok(!g.log.some((c) => c.args.some((a) => a.includes('upload-pack'))));
});

// Two of three projects miss each read here, so "skipped last time" alone would leave the last one waiting for ever.
test('BRN-T2 s10 a read over its time cap ends; the projects it did not reach say "skipped" and go first next time', async (t) => {
  const ms = { alpha: gitModel(), beta: gitModel(), gamma: gitModel() }; for (const m of Object.values(ms)) m.work('work/a'); const g = rig(t, ms, { hook: ({ kind }, clock) => { if (kind !== 'git') clock.now += 80_000; return null; } }); await g.read();
  const net = () => [...new Set(g.log.filter((c) => c.kind !== 'git').map((c) => c.repo.slug))]; assert.deepEqual(net(), ['acme/alpha']); const p = g.project('gamma'); assert.equal(p.read.gh.ok, false); assert.equal(p.read.gh.why, 'skipped'); assert.ok(p.rows.length, 'its git rows are there');
  g.log.length = 0; g.clock.now += 60_000; await g.read(); assert.equal(net()[0], 'acme/beta'); g.log.length = 0; g.clock.now += 60_000; await g.read(); assert.equal(net()[0], 'acme/gamma');
});

test('BRN-T2 s10 a project without a remote that was skipped once goes back to its own place after one good read', async (t) => {
  let slow = true; const a = gitModel(); a.work('work/a'); const b = gitModel(); b.work('work/b'); const g = rig(t, { alpha: a, beta: b }, { repo: { alpha: { remote: null, github: null }, beta: { remote: null, github: null } }, hook: ({ kind }, clock) => { if (kind === 'git' && slow) clock.now += 100_000; return null; } }); await g.read(); assert.equal(g.project('beta').read.git.why, 'skipped'); slow = false;
  const first = async () => { g.log.length = 0; g.clock.now += 5 * MIN; await g.read(); return g.log[0].repo.slug; }; assert.equal(await first(), 'acme/beta', 'first after it was skipped'); assert.equal(g.project('beta').read.git.ok, true); assert.equal(await first(), 'acme/alpha', 'then the config order again');
});

test('BRN-T2 s11 a branch only on GitHub has a row tagged GitHub; a stale local remote ref makes none', async (t) => {
  const m = gitModel(); const far = m.commit('far', [m.base], NOW - H); m.remote['work/far'] = far; m.open.push(pull({ n: 4, branch: 'work/far', head: far, title: 'Far work' })); m.refs.set('refs/remotes/gh/work/stale', m.commit('stale', [m.base], NOW - H)); m.work('work/here', { pushed: true });
  const g = rig(t, { alpha: m }); await g.read(); const r = g.row('work/far'); assert.deepEqual(r.machines, ['github']); assert.equal(r.cells.local.tone, 'na'); assert.equal(r.cells.pr.word, '#4'); assert.deepEqual(g.row('work/here').machines, ['qserver']); assert.ok(!g.project().rows.some((x) => /stale/.test(x.branch))); assert.equal(g.project().counts.local, 1);
});

test('BRN-T2 s12 machines, base age and off', async (t) => {
  const m = gitModel(); m.work('work/a'); m.remote.dev = sha('newer dev'); const g = rig(t, { alpha: m }); await g.read(); const v = g.b.view(); assert.equal(v.machines.find((x) => x.name === 'mac').state, 'not_reporting'); assert.match(v.machines.find((x) => x.name === 'mac').note, /not reporting/); assert.equal(g.project().read.base.behindRemote, true); assert.equal(g.project().read.base.fetchedAt ?? null, null);
  g.cfg.branches.enabled = false; const off = g.open(); const n = g.log.length; if (off) { assert.equal(off.enabled, false); await off.watch?.(); await nap(20); } assert.equal(g.log.length, n, 'off reads nothing');
});

const LIVE = '/opt/desk/live-sha'; const ssh = (more = {}) => ({ kind: 'ssh', host: 'box-1', path: LIVE, everyMs: 300_000, from: 'dev', ...more });
function sshRig(t, answer, deploy = ssh(), log = null) {
  const m = gitModel(); const w = m.work('work/in', { at: NOW - H }); m.live = m.commit('live', [m.base, w.tip], NOW - MIN); m.work('work/out');
  const g = rig(t, { alpha: m }, { hook: (x, clock) => (x.kind === 'ssh' ? answer(m, clock) : null) }); if (log) { mkdirSync(join(g.top, 'logs')); writeFileSync(join(g.top, 'logs', 'n-1.log'), `serving: ${m.live}\n`); }
  g.cfg.branches.repos[0].deploy = log ? { ...deploy, fallback: { kind: 'log', dir: join(g.top, 'logs'), pattern: '^serving: ([0-9a-f]{40})$', from: 'dev' } } : deploy; g.b = g.open(); g.m = m;
  g.until = async (ok) => { for (let i = 0; i < 1500 && !ok(); i++) await nap(2); assert.ok(ok(), 'the answer landed'); }; return g;
}
test('BRN-T2 s13 the live commit over ssh: one fixed read-only command, asked once per everyMs, only while watched', async (t) => {
  const g = sshRig(t, (m) => ({ stdout: ` ${m.live}\n` })); g.b.view(); await nap(20); assert.equal(g.n('ssh'), 0, 'nobody watches'); await g.read(); await g.until(() => g.project().read.deploy.ok);
  const c = g.log.find((x) => x.kind === 'ssh'); assert.deepEqual(c.args, ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '--', 'box-1', 'cat', LIVE]); assert.ok(!c.opts.shell); assert.ok(c.opts.timeout <= 20_000 && c.opts.timeout > 0); assert.ok(c.opts.maxBuffer <= 4096);
  assert.equal(g.project().read.deploy.source, 'dev server'); g.clock.now += 61_000; await g.read(); assert.equal(g.row('work/in').cells.deployed.word, 'live'); assert.equal(g.row('work/out').cells.deployed.word, 'not live');
  g.clock.now = NOW + 290_000; await g.read(); assert.equal(g.n('ssh'), 1); g.clock.now = NOW + 380_000; await g.read(); await nap(10); assert.equal(g.n('ssh'), 2);
  const s = JSON.stringify(g.b.view()); assert.ok(!s.includes('box-1') && !s.includes(LIVE), 'host and path are never sent to the page');
});
test('BRN-T2 s13 everyMs has a floor of one minute', async (t) => { const g = sshRig(t, (m) => ({ stdout: m.live }), ssh({ everyMs: 1000 })); await g.read(); await g.until(() => g.project().read.deploy.ok); g.cfg.branches.refreshMs = 30_000; g.b = g.open(); g.log.length = 0; await g.read(); await nap(10); g.clock.now += 45_000; await g.read(); await nap(10); assert.equal(g.n('ssh'), 1); });
test('BRN-T2 s13 only 40 hex characters count; anything else falls back to the nightly log', async (t) => {
  for (const [what, out] of [['junk', () => ({ stdout: 'hello' })], ['41 hex', (m) => ({ stdout: `${m.live}a` })], ['two lines', (m) => ({ stdout: `${m.live}\n${m.live}\n` })], ['upper case word around it', (m) => ({ stdout: `sha ${m.live}` })], ['empty', () => ({ stdout: '' })], ['a time limit', () => ({ error: boom(null, { killed: true, signal: 'SIGKILL' }) })], ['no ssh', () => ({ error: boom('ENOENT') })]]) {
    const bare = sshRig(t, out); await bare.read(); await nap(15); assert.equal(bare.project().read.deploy.ok, false, what); assert.equal(bare.row('work/in').cells.deployed.tone, 'unknown', what); assert.doesNotMatch(JSON.stringify(bare.b.view()), /hello|secret|Command failed/);
    const g = sshRig(t, out, ssh(), true); await g.read(); await nap(15); g.clock.now += 61_000; await g.read(); assert.equal(g.project().read.deploy.source, 'nightly log', what); assert.equal(g.project().read.deploy.sha, g.m.live.slice(0, 8), what); assert.equal(g.row('work/in').cells.deployed.word, 'live', what);
  }
});
test('BRN-T2 s13 a later failure keeps the last good value and its time', async (t) => {
  let down = false; const g = sshRig(t, (m) => (down ? { error: boom(255) } : { stdout: m.live })); await g.read(); await g.until(() => g.project().read.deploy.ok); const at = g.project().read.deploy.at; down = true; g.clock.now += 400_000; await g.read(); await nap(15);
  const d = g.project().read.deploy; assert.deepEqual([d.ok, d.sha, d.at, d.source], [false, g.m.live.slice(0, 8), at, 'dev server']); assert.equal(g.n('ssh'), 2);
});
test('BRN-T2 s13 a slow server does not hold up git and gh, and is never asked twice at once', async (t) => {
  let free; const gate = new Promise((r) => { free = r; }); const g = sshRig(t, (m) => ({ wait: gate, stdout: m.live })); g.b.watch(); await g.until(() => g.b.view().repos[0]?.read.gh.ok); assert.ok(g.project().rows.length >= 2); g.clock.now += 400_000; g.b.watch(); await nap(30); assert.equal(g.n('ssh'), 1); free(); await g.done();
});
test('BRN-T2 s13 a host or path that could be an option or a command is refused at open', async (t) => {
  for (const bad of [{ host: '-oProxyCommand=x' }, { host: '-V' }, { host: 'a b' }, { host: 'u@h' }, { host: '' }, { host: 'a;b' }, { path: 'live-sha' }, { path: '/a/../b' }, { path: '/a b' }, { path: '/a;id' }, { path: '/$(id)' }, { path: '/a\n' }]) { const g = sshRig(t, (m) => ({ stdout: m.live }), ssh(bad)); await g.read(); await nap(5); assert.equal(g.n('ssh'), 0, JSON.stringify(bad)); }
});

test('BRN-T2 s14 the project with the newest move comes first, whatever the config order', async (t) => {
  const mk = (ago) => { const m = gitModel(); m.work('work/a', { at: NOW - ago }); return m; }; const ms = { alpha: mk(9 * H), beta: mk(20 * MIN), gamma: mk(3 * H) }; const g = rig(t, ms); await g.read(); const names = () => g.b.view().repos.map((p) => p.name); assert.deepEqual(names(), ['beta', 'gamma', 'alpha']);
  ms.alpha.work('work/new', { at: NOW - MIN }); g.clock.now += 5 * MIN; await g.read(); assert.deepEqual(names(), ['alpha', 'beta', 'gamma']);
});

test('BRN-T2 s13 a time limit while the live commit is compared says so, not "commit not in the local copy"', async (t) => {
  for (const [error, why] of [[boom(null, { killed: true, signal: 'SIGKILL' }), 'timeout'], [boom(128), 'commit not in the local copy']]) {
    const m = gitModel(); m.work('work/in'); m.head = m.base; const g = rig(t, { alpha: m }, { hook: ({ kind, args }) => (kind === 'git' && args.some((a, i) => a === `--merged=${m.base}` || (a === '--merged' && args[i + 1] === m.base)) ? { error } : null) }); g.cfg.branches.repos[0].deploy = { kind: 'head', dir: join(g.top, 'live'), from: 'main' }; g.b = g.open(); await g.read(); const d = g.project().read.deploy; assert.deepEqual([d.ok, d.why], [false, why]); assert.equal(g.row('work/in').cells.deployed.tone, 'unknown');
  }
});
