// Shared, no test in here (T-0208 clarity round 2): every branch that the desk's own rules (src/branch-stages.mjs) can make, about 60 thousand of them.
// The generator is the one of BRN-T41, copied as it stood on 2026-12-22 (that file runs its tests when it is imported). BRN-T49 draws them.
// everyBranch() yields [project, facts, repo, read]; rowFor(facts, repo, read) is its row, as GET /api/branches sends it.
// Changed 12-23 (T-0223, owner 09:25): "barnches that are merged to dev adn deokoyed on aws should show all green". A merged row says if it is complete; concludeAt is in
// one project still, and must change nothing. New here: mergedRig, the scratch project of BRN-T60, T61 and T63 (real git, made-up answers of GitHub and the dev server).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doneRow, rowOf } from '../src/branch-stages.mjs';
import { openBranches } from '../src/branches.mjs';
import { makeRun } from '../src/branch-read.mjs';

export const H = 3600_000; export const NOW = new Date(2026, 11, 22, 17, 0).getTime(); const TIP = 'a'.repeat(40); const OLD = 'b'.repeat(40);
const LIB = { name: 'library', remote: 'gh', github: 'acme/library', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], proof: true, deploy: { kind: 'log', from: 'dev' } }; // all nine stages, ends at dev
const REPOS = { LIB, ENDS_AT_MAIN: { ...LIB, name: 'annex', concludeAt: 'main' }, SHELF: { name: 'shelf', remote: 'gh', github: 'acme/shelf', main: 'gh/main', ci: ['ci'], deploy: { kind: 'log', from: 'main' } }, NO_CI: { name: 'plainhub', remote: 'gh', github: 'acme/plain', main: 'gh/main' }, LAMP: { name: 'lamp', main: 'main' }, NO_DEPLOY: { ...LIB, name: 'cellar', deploy: undefined } };
const good = { ok: true, at: NOW, why: null }; const bad = { ok: false, at: NOW - H, why: 'failed' }; const ctx = (read = {}) => ({ now: NOW, stuckMs: 2 * H, windowDays: 7, mergedHours: 24, tickets: [], machine: 'q', seen: (b, stage, key, first) => first, read: { git: good, remote: good, gh: good, proof: good, base: { ...good, sha: '1f' }, deploy: { ...good, sha: '1f' }, ...read } });
const FACTS = { branch: 'work/a', local: true, trunk: false, tip: TIP, tipAt: NOW - 3 * H, by: 'Test Person', subject: 's', worktree: 'none', ahead: 3, onBaseLine: false, inBase: { dev: false, main: false }, remoteSha: null, remoteAhead: null, pr: null, proof: null, live: false };
const suite = (status, conclusion) => (h) => [{ status, conclusion, createdAt: NOW - h * H, updatedAt: NOW - h * H, workflowRun: { runNumber: 7, workflow: { name: 'ci' } } }];
const CI = { none: () => [], queued: suite('QUEUED', null), running: suite('IN_PROGRESS', null), red: suite('COMPLETED', 'FAILURE'), cancelled: suite('COMPLETED', 'CANCELLED'), skipped: suite('COMPLETED', 'SKIPPED'), green: suite('COMPLETED', 'SUCCESS'), odd: suite('COMPLETED', 'A_NEW_WORD') };
const pull = (more, ci = 'none', h = 1) => ({ number: 330, state: 'open', draft: false, title: 't', base: 'dev', head: TIP, createdAt: NOW - 5 * H, updatedAt: NOW - H, closedAt: null, mergedAt: null, review: null, suites: CI[ci](h), suiteTotal: 1, ...more });
const PROOFS = [null, ...['green', 'passed', 'failed', 'running', 'unfinished'].map((kind) => ({ kind, step: 'A7a', at: NOW - 3 * H })), { kind: 'passed', at: NOW - 99 * H, older: true }]; const HUBS = [{}, { remoteSha: TIP }, ...[1, 12, 1200].map((n) => ({ remoteSha: OLD, remoteAhead: n })), { remoteSha: OLD, remoteAhead: null }];
const PRS = (ci, h) => [null, ...[null, 'APPROVED', 'REVIEW_REQUIRED', 'CHANGES_REQUESTED'].map((review) => pull({ review }, ci, h)), pull({ draft: true }, ci, h), ...[TIP, OLD].map((head) => pull({ state: 'closed', closedAt: NOW - H, head })), pull({ state: 'merged', mergedAt: NOW - H, base: 'work/other' }), pull({ state: 'merged', mergedAt: NOW - H, head: OLD })];
const EVERY = 41; // about three million ways to combine them: every 41st, a prime, so each pair of facts still meets
export function* everyBranch() {
  let k = 0;
  for (const [name, repo] of Object.entries(REPOS)) for (const read of [{}, { gh: bad }, { remote: bad }, { deploy: bad }]) {
    for (const hub of HUBS) for (const live of [true, false]) yield [name, { ...FACTS, ...hub, branch: 'main', trunk: true, live }, repo, read]; yield [name, { ...FACTS, ahead: 0, onBaseLine: true }, repo, read];
    for (const local of repo.remote ? [true, false] : [true]) for (const hub of !repo.remote ? [{}] : local ? HUBS : [HUBS[1]]) for (const ci of Object.keys(CI)) for (const h of [0.5, 3]) for (const pr of hub.remoteSha ? PRS(ci, h) : [null]) {
      if (!pr && (ci !== 'none' || h !== 3)) continue; if (['closed', 'merged'].includes(pr?.state) && (ci !== 'none' || h !== 3)) continue;
      for (const proof of local ? PROOFS : [null]) for (const live of [true, false, null]) for (const inBase of [{ dev: false, main: false }, { dev: true, main: false }, { dev: false, main: true }, { dev: true, main: true }, { dev: null, main: null }]) for (const [ahead, tipAt] of [[1, NOW - H], [12, NOW - 60 * H], [null, NOW - 3 * H]]) if (k++ % EVERY === 0) yield [name, { ...FACTS, local, ...hub, pr: pr && { ...pr, base: pr.base === 'dev' && !repo.dev ? 'main' : pr.base }, prAhead: 2, proof, live, inBase, ahead, tipAt }, repo, read];
    }
  }
}
// A merged row is complete when its project has no live copy, or when the live copy has it (T-0223).
export const rowFor = (facts, repo, read) => { const row = rowOf(facts, repo, ctx(read)); if (row.state !== 'merged') return row; const complete = ['live', 'na'].includes(row.cells.deployed.s); return { ...doneRow(row, repo, NOW - 5 * H), complete, completeAt: complete ? NOW - 5 * H : null, usedAt: null, recent: complete }; };

// ---- a scratch project with a remote, pull requests and a dev server (T-0223) ----
// dev: 'gh/dev', main: 'gh/main'. g.live = the sha the dev server says, g.heads = what ls-remote answers, g.done = the merged pull requests, g.down = the sources that fail.
export const sha40 = (c) => c.repeat(40).slice(0, 40);
export function mergedRig(t, { repo: own = {}, conf = {} } = {}) {
  const MIN = 60_000; const T0 = Math.floor(Date.now() / 1000) * 1000; const iso = (ms) => new Date(ms).toISOString(); const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-merged-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['repo', 'home', 'data', 'logs']) mkdirSync(join(top, d));
  const g = { top, T0, now: T0, live: null, heads: new Map(), open: [], done: [], down: new Set(), hang: false, asks: [], ssh: 0, file: join(top, 'data', 'branches-state.json') };
  const git = g.git = (ago, ...a) => { const d = `${Math.floor((T0 - ago) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...a], { cwd: join(top, 'repo'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim(); };
  git(0, 'init', '-q'); git(0, 'symbolic-ref', 'HEAD', 'refs/heads/main'); git(0, 'config', 'core.logAllRefUpdates', 'false'); const tree = git(0, 'write-tree');
  g.commit = (subject, parents, ago) => git(ago, 'commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', subject);
  g.put = (name, sha) => { git(0, 'update-ref', `refs/heads/${name}`, sha); git(0, 'update-ref', `refs/remotes/gh/${name}`, sha); g.heads.set(name, sha); return sha; };
  g.drop = (name) => { git(0, 'update-ref', '-d', `refs/heads/${name}`); git(0, 'update-ref', '-d', `refs/remotes/gh/${name}`); g.heads.delete(name); };
  const trunk = (name, sha) => { git(0, 'update-ref', `refs/remotes/gh/${name}`, sha); g.heads.set(name, sha); return sha; }; g.setMain = (sha) => { git(0, 'update-ref', 'refs/heads/main', sha); return trunk('main', sha); }; g.setDev = (sha) => { g.dev = trunk('dev', sha); return sha; };
  const start = g.setMain(g.commit('start', [], 900 * H)); g.base = g.setDev(g.commit('dev base', [start], 800 * H)); g.live = g.base;
  g.work = (name, ago, n = 1) => { let p = g.base; for (let i = 0; i < n; i++) p = g.commit(`${name} ${i + 1}`, [p], ago + (n - i) * MIN); return g.put(name, p); };
  g.land = (subject, ago, ...more) => g.setDev(g.commit(subject, [g.dev, ...more], ago)); // a new commit on the first-parent line of dev
  g.pr = (number, branch, head, ago, oid, more = {}) => { g.done.push({ number, title: `PR ${branch}`, url: `https://github.com/acme/alpha/pull/${number}`, state: 'MERGED', createdAt: iso(T0 - ago - H), closedAt: iso(T0 - ago), mergedAt: iso(T0 - ago), headRefName: branch, headRefOid: head, baseRefName: 'dev', isCrossRepository: false, mergeCommit: oid ? { oid } : null, ...more }); return T0 - ago; };
  g.squash = (number, name, ago) => { const tip = g.work(name, ago + H); return { tip, at: g.pr(number, name, tip, ago, g.land(`${name} (#${number})`, ago)) }; }; // the usual way: a squash by a pull request
  const real = makeRun(); const fail = () => { throw Object.assign(new Error('no network'), { code: 1 }); };
  const run = async (file, args, o) => {
    if (/gh$/.test(file)) { if (g.down.has('gh')) fail(); if (args[0] === 'run') return '[]'; return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(g.now + H) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: g.done } } } }); }
    if (file === 'ssh') { g.ssh++; if (g.down.has('ssh')) fail(); return `${g.live}\n`; }
    if (args[0] === 'ls-remote') { if (g.down.has('remote')) fail(); return [...g.heads].map(([b, s]) => `${s}\trefs/heads/${b}\n`).join(''); }
    assert.ok(!['fetch', 'pull', 'push', 'clone'].includes(args[0]), `the desk never runs git ${args[0]}`);
    if (args[0] === 'merge-base' && args.includes('--is-ancestor')) { g.asks.push(args.filter((a) => /^[0-9a-f]{40}$/.test(a)).join(' ')); if (g.hang) throw Object.assign(new Error('late'), { killed: true, signal: 'SIGKILL' }); }
    return real(file, args, o);
  };
  g.repo = { name: 'alpha', dir: join(top, 'repo'), remote: 'gh', github: 'acme/alpha', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], deploy: { kind: 'ssh', host: 'box-1', path: '/srv/live', everyMs: 2 * MIN, from: 'dev' }, ...own };
  g.start = () => { g.b = openBranches({ config: { branches: { enabled: true, repos: [g.repo], ...conf } }, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), env: { PATH: process.env.PATH }, now: () => g.now, run }); };
  g.read = async (later = 0) => { g.now += later; await g.b.watch(); for (let i = 0; i < 6000 && g.b.view().reading; i++) await new Promise((r) => setTimeout(r, 2)); assert.equal(g.b.view().reading, false, 'the round ended'); g.whole(); };
  g.p = (all = false) => g.b.view(all ? { repo: 'alpha', all: true } : {}).repos[0]; g.state = () => JSON.parse(readFileSync(g.file, 'utf8'));
  // Every merged row of every answer says true or false, and a branch that stands in both lists says the same in both.
  g.whole = () => { const p = g.p(true); for (const r of [...p.rows, ...p.done]) if (r.state === 'merged') assert.equal(typeof r.complete, 'boolean', `${r.branch}: complete is ${r.complete}`); for (const d of p.done) { const r = p.rows.find((x) => x.id === d.id); if (r) assert.deepEqual([r.complete, r.completeAt, r.usedAt, r.doneAt, r.doneIn, r.recent], [d.complete, d.completeAt, d.usedAt, d.doneAt, d.doneIn, d.recent], `${d.branch} in both lists`); } };
  g.row = (name) => { const p = g.p(true); return p.rows.find((r) => r.branch === name) ?? p.done.find((r) => r.branch === name) ?? null; }; g.inSight = (name) => g.p().rows.some((r) => r.branch === name); g.said = (name) => { const r = g.row(name); assert.ok(r, `a row of ${name}`); return [r.state, r.complete === true, r.cells.deployed.s]; };
  g.start(); return g;
}
