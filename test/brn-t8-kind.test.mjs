// BRN-T8 [sev:high] Dev Desk T-0208 round 2: the category of a branch (row.kind) and the colour place of a project (repo.hue).
// Owner words (2026-12-22, verbatim): "lets use circular shape ,with section color coded for repo , and then sub coloring for feature category"
// BRN-T8 s1 every word of every kind counts, in the ticket category, the branch name and the ticket name.
// BRN-T8 s2 the texts are read in turn; in one text the order is fix, ci, docs, design.
// BRN-T8 s3 whole words only; "note" only in the branch name (lead, 2026-12-22); the commit subject and the PR title are never read.
// BRN-T8 s4 no word: a ticket or a feature, feat or work prefix is a feature; live, integ and the trunks are other.
// BRN-T8 s5 strange names and categories.
// BRN-T8 s6 hue: the place in the config list, the same when the order of the page changes.
// BRN-T8 s7 both reach the page, also for a person who sees only some projects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withPins } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

let R = null; let B = null; let missing = '';
try { R = await import('../src/branch-read.mjs'); B = await import('../src/branches.mjs'); } catch (e) { missing = e.message; }
const ready = () => assert.ok(R && B, `the reader files load: ${missing}`);
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const boom = (code, more = {}) => Object.assign(new Error('Command failed: stderr says /secret/place'), { code, ...more });

// models: { alpha: gitModel(), ... }; each project has its own folder, remote gh and GitHub name acme/<project>.
function rig(t, models, { config = {}, repo = {}, hook, data = null, tickets = [] } = {}) {
  ready();
  const top = mkdtempSync(join(tmpdir(), 'brn-t8-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'live']) mkdirSync(join(top, d)); writeFileSync(join(top, 'bin', 'gh'), '#!/bin/sh\nexit 9\n', { mode: 0o755 });
  const repos = new Map(); for (const [name, m] of Object.entries(models)) { if (!m) continue; mkdirSync(join(top, name)); m.slug = `acme/${name}`; repos.set(join(top, name), m); }
  const first = Object.values(models).find(Boolean); repos.set(join(top, 'live'), first);
  const clock = { now: NOW }; const log = []; const dataDir = data ?? join(top, 'data');
  const cfg = { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(top, 'replay'), ...config,
    repos: Object.keys(models).map((name) => ({ name, dir: join(top, name), remote: 'gh', github: `acme/${name}`, dev: 'gh/dev', main: 'gh/main', ci: ['ci'], ...(repo[name] ?? {}) })) } };
  const open = () => B.openBranches({ config: withPins(cfg), example: {}, dataDir, home: join(top, 'home'), tickets: () => tickets, run: R.makeRun({ execFile: fakeExec(repos, log, hook && ((x) => hook(x, clock))) }), now: () => clock.now, env: { PATH: `${join(top, 'bin')}:${process.env.PATH}`, SECRET_KEY: 'do-not-pass', HOME: join(top, 'home') } });
  const b = open(); const g = { b, top, clock, log, dataDir, cfg, open };
  g.done = async (x = g.b) => { for (let i = 0; i < 5000 && x.view().reading; i++) await nap(2); assert.equal(x.view().reading, false, 'the read ended'); };
  g.read = async (x = g.b) => { await x.watch(); await nap(5); await g.done(x); };
  g.project = (name = 'alpha', x = g.b) => x.view({ repo: name, all: true }).repos.find((p) => p.name === name); g.row = (branch, name = 'alpha', x = g.b) => { const r = g.project(name, x).rows.find((q) => q.branch === branch); assert.ok(r, `a row for ${branch}`); return r; };
  g.n = (kind) => log.filter((c) => c.kind === kind).length;
  return g;
}

const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
// cases: [branch, wanted kind, ticket category, ticket name]; no category and no name = no ticket. Every branch is one row.
async function check(t, cases, make = (m, name) => m.work(name)) {
  const m = gitModel(); const tickets = []; for (const [i, [name, , category, title]] of cases.entries()) { make(m, name); if (category !== undefined || title !== undefined) tickets.push({ key: `T-${2000 + i}`, name: title ?? 'plain', branch: name, category: category ?? '' }); }
  const g = rig(t, { alpha: m }, { tickets }); await g.read(); const by = new Map(g.project().rows.map((r) => [r.branch, r])); const got = cases.map(([name]) => [name, by.get(name)?.kind]); assert.deepEqual(got, cases.map(([name, want]) => [name, want])); return g;
}
const WORDS = { fix: ['bug', 'fix', 'hotfix', 'bugfix'], ci: ['ci', 'test', 'tests', 'testing', 'flaky', 'gate', 'gates', 'preflight', 'e2e', 'retro', 'hooks'], docs: ['docs', 'documentation', 'note', 'prune', 'lean', 'cleanup', 'chore'], design: ['design', 'ui', 'screens', 'look', 'icons', 'theme'] };
const each = (f) => Object.entries(WORDS).flatMap(([kind, list]) => list.flatMap((w) => f(w, kind)));

test('BRN-T8 s1 every word of every kind, in the branch name: as a prefix, in the middle, at the end, in capitals', async (t) => {
  await check(t, each((w, kind) => [[`${w}/one`, kind], [`feature/2026-12-22-a-${w}-b`, kind], [`work/two-${w}`, kind], [`other/Big_${w.toUpperCase()}`, kind]]));
});
test('BRN-T8 s1 every word in the category and in the name of the ticket', async (t) => {
  await check(t, each((w, kind) => w === 'note' ? [] : [[`x/cat-of-${w}s-1`, kind, w], [`x/name-of-${w}s-1`, kind, undefined, `Some ${w.toUpperCase()}, part 2`]]));
});
test('BRN-T8 s2 the texts are read in turn: category, then branch name, then ticket name', async (t) => {
  await check(t, [['fix/b1', 'design', 'design', 'a test'], ['feature/b2-ci', 'docs', 'Docs', 'x'], ['work/b3-theme', 'design', 'Finance', 'fix the bug'], ['work/b4-docs', 'docs', undefined, 'A flaky test'], ['work/b5', 'ci', 'Feature', 'Agent hooks'], ['work/b6', 'fix', 'Finance', 'Bug in the total']]);
});
test('BRN-T8 s2 in one text the order is fix, ci, docs, design, wherever the words stand', async (t) => {
  await check(t, [['work/flaky-test-fix', 'fix'], ['work/docs-test', 'ci'], ['work/ui-gate', 'ci'], ['work/theme-docs', 'docs'], ['work/ui-cleanup', 'docs'], ['work/look-note-gate-hotfix', 'fix']]);
});
test('BRN-T8 s3 a part of a longer word does not count, in any of the texts', async (t) => {
  const parts = ['circle', 'latest', 'contest', 'delegate', 'gateway', 'testify', 'documents', 'notebook', 'cleaner', 'redesigned', 'build', 'guide', 'looking', 'themed', 'prefix', 'fixture', 'debug', 'guardian', 'guard', 'hook']; await check(t, parts.flatMap((w) => [[`x/${w}`, 'other'], [`y/${w}`, 'feature', w, w]]));
});
test('BRN-T8 s3 "note" counts in the branch name only, "guard" nowhere', async (t) => {
  await check(t, [['x/n1', 'feature', 'note', 'Plain'], ['x/n2', 'feature', 'Finance', 'Rejection note print'], ['work/n3-note', 'docs', 'Finance', 'Plain'], ['work/n4-guard', 'feature'], ['x/n5', 'feature', 'guard', 'Guard the total']]);
});
test('BRN-T8 s3 the commit subject and the PR title do not count', async (t) => {
  await check(t, [['work/c1', 'feature'], ['x/c2', 'other']], (m, name) => { const w = m.work(name, { subject: 'Fix the ci docs design' }); m.open.push(pull({ n: name.length + name.charCodeAt(0), branch: name, head: w.tip, title: 'Bug fix: flaky test' })); });
});
test('BRN-T8 s4 no word: a ticket or a feature/, feat/ or work/ prefix is a feature, the rest is other', async (t) => {
  await check(t, [['feature/billing', 'feature'], ['feat/billing', 'feature'], ['work/billing', 'feature'], ['feature/2026-01-05-v7-v8', 'feature'], ['x/d1', 'feature', 'Finance'], ['x/d2', 'feature', 'feature'], ['x/d3', 'feature', null], ['x/2026-12-22-plain', 'other'], ['features/x', 'other'], ['workbench/x', 'other'], ['plain', 'other'], ['my/work/x', 'other']]);
});
test('BRN-T8 s4 live/, integ/ and the trunks are other, also with a ticket; a word in their name still counts', async (t) => {
  const g = await check(t, [['live/shop-0101', 'other'], ['integ/z40', 'other'], ['live/shop-2', 'other', 'Finance'], ['integ/z41', 'other', 'feature'], ['integ/ci-one', 'ci'], ['dev', 'other', 'Finance'], ['main', 'other', 'feature']]); assert.ok(g);
});
test('BRN-T8 s4 shapes of names seen in use, with made-up names', async (t) => {
  await check(t, [['work/t-0901-p2', 'feature', 'Lending', 'Build the shelf plan: loan limit re-check'], ['work/sample-1', 'feature'], ['work/sample-3', 'feature'], ['work/t0902-s3-parts', 'docs', 'Library', 'Code prune'], ['work/robot-hooks', 'ci'], ['work/shelf-review-fix', 'fix'], ['feature/2026-01-19-t0903-label-note', 'docs']]);
});
test('BRN-T8 s5 strange names and categories give one of the six words', async (t) => {
  const m = gitModel(); const names = ['constructor', '__proto__', '<b>ui</b>', '-rf', '$(ci)', 'a"b', '../../fix', 'work/\u2028x']; for (const n of names) m.work(n); const g = rig(t, { alpha: m }, { tickets: names.map((n, i) => ({ key: `T-${3000 + i}`, name: 'x', branch: n, category: ['constructor', '__proto__', '<i>', 7, {}, [], 'toString', ' '][i] })) }); await g.read();
  const rows = g.project().rows.filter((r) => r.machines.includes('qserver')); assert.ok(rows.length >= names.length - 1); for (const r of rows) assert.ok(KINDS.includes(r.kind), `${r.branch}: ${r.kind}`); assert.ok(g.b.view().repos[0].rows.every((r) => KINDS.includes(r.kind)), 'also in the short answer');
});

const mk = (ago) => { const m = gitModel(); m.work('work/a', { at: NOW - ago }); return m; };
test('BRN-T8 s6 hue is the place in the config list and does not move when the order on the page does', async (t) => {
  const ms = { alpha: mk(9 * H), beta: mk(20 * MIN), gamma: mk(3 * H) }; const g = rig(t, ms); const hues = () => Object.fromEntries(g.b.view().repos.map((p) => [p.name, p.hue])); const want = { alpha: 0, beta: 1, gamma: 2 }; assert.deepEqual(hues(), want, 'before the first read');
  await g.read(); assert.equal(g.b.view().repos[0].name, 'beta'); assert.deepEqual(hues(), want); ms.alpha.work('work/new', { at: NOW - MIN }); g.clock.now += 5 * MIN; await g.read(); assert.equal(g.b.view().repos[0].name, 'alpha'); assert.deepEqual(hues(), want, 'after the order changed');
});
test('BRN-T8 s6 ten projects: the first eight have their own hue, all stay in 0 to 7, a project that cannot be read keeps its place', async (t) => {
  const names = Array.from({ length: 10 }, (_, i) => `p${i}`); const g = rig(t, Object.fromEntries(names.map((n, i) => [n, i === 2 ? null : gitModel()]))); await g.read(); const by = new Map(g.b.view().repos.map((p) => [p.name, p.hue])); assert.deepEqual(names.slice(0, 8).map((n) => by.get(n)), [0, 1, 2, 3, 4, 5, 6, 7]); for (const n of names) assert.ok(Number.isInteger(by.get(n)) && by.get(n) >= 0 && by.get(n) <= 7, `${n}: ${by.get(n)}`);
});
test('BRN-T8 s7 kind and hue pass the route unchanged, also for a person who sees only some of the projects', async (t) => {
  const { branchesRoute } = await import('../src/branches-api.mjs'); const g = rig(t, { alpha: mk(H), beta: mk(2 * H), gamma: mk(3 * H) }, { repo: { gamma: { private: false } } }); await g.read(); const ask = (more) => branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams('peek=1'), branches: g.b, ...more });
  const all = (await ask({ isOwner: true })).body.repos; assert.deepEqual(all.map((p) => [p.name, p.hue, p.rows[0].kind]), [['alpha', 0, 'feature'], ['beta', 1, 'feature'], ['gamma', 2, 'feature']]); const some = (await ask({ publicMode: true })).body.repos; assert.deepEqual(some.map((p) => [p.name, p.hue]), [['gamma', 2]], 'its colour is the one an owner sees');
});
