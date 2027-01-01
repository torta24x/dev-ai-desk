// Delta 2026-12-30 (T-0397, D19): rig of BWN-T1..T7. Real git in a temp folder, own HOME, a fixed clock, no network (a bare folder as the remote,
// the answer of GitHub made by this file). Made-up names and times only; the test never reads the real clock for a date.
//   box(t)            -> { top, env, git, init, cut, commit, leave, remote, push, tag, tagged, bulk, sha }
//   desk(x, repos, o) -> { b, read, route, move, at, calls, say, gh, restart, state }   one reader with a clock that only moves when told
import assert from 'node:assert/strict';
import { withPins } from '../fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { mock } from 'node:test';
import { openBranches } from '../../src/branches.mjs';
import { branchesRoute } from '../../src/branches-api.mjs';
import { makeRun } from '../../src/branch-read.mjs';

export const MIN = 60_000, H = 3_600_000, DAY = 86_400_000;
export const NOW = Date.parse('2026-12-30T20:00:00Z'); // 01:30 on 31 Dec in India
export const iso = (ms) => new Date(ms).toISOString();

export function box(t, prefix = 'bwn-') {
  const top = realpathSync(mkdtempSync(join(tmpdir(), prefix))); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'replay/green']) mkdirSync(join(top, d), { recursive: true });
  writeFileSync(join(top, 'bin', 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  // `at` = the time of the commit and of the reflog line the command writes.
  const git = (dir, args, at = NOW - H, input) => { const d = `${Math.floor(at / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: join(top, dir), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], input }).trim(); };
  const commit = (dir, subject, at = NOW - H, file = null) => {
    if (file) { const path = join(top, dir, file); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${subject}\n`); git(dir, ['add', '--', file], at); }
    git(dir, ['commit', '-q', '--allow-empty', '-m', subject], at); return git(dir, ['rev-parse', 'HEAD']);
  };
  const init = (dir, trunk = 'main') => { mkdirSync(join(top, dir), { recursive: true }); git(dir, ['init', '-q']); git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${trunk}`]); return commit(dir, 'start', NOW - 90 * DAY); };
  const cut = (dir, name, from = 'main', at = NOW - H) => git(dir, ['checkout', '-q', '-b', name, from], at);
  const leave = (dir, at = NOW - H) => git(dir, ['checkout', '-q', '--detach', 'main'], at);
  const remote = (dir) => { const bare = join(top, `${dir}.git`); execFileSync('git', ['init', '-q', '--bare', bare], { env, stdio: 'ignore' }); git(dir, ['remote', 'add', 'gh', bare]); return bare; };
  const push = (dir, refs, at = NOW - H) => git(dir, ['push', '-q', 'gh', ...refs], at);
  const sha = (dir, ref) => git(dir, ['rev-parse', ref]);
  // A tag on a commit: lightweight, or annotated with its own tagger time.
  const tag = (dir, name, ref, { annotated = false, at = NOW - H } = {}) => (annotated ? git(dir, ['tag', '-a', '-m', 'archived', name, ref], at) : git(dir, ['tag', name, ref], at));
  // A commit that only a tag holds (cut from main, no branch): commit time `at`, the tag made at `tagAt`. Returns the sha.
  const tagged = (dir, tagName, at, { annotated = false, tagAt = at } = {}) => { const s = git(dir, ['commit-tree', git(dir, ['rev-parse', 'main^{tree}']), '-p', 'main', '-m', `held by ${tagName}`], at); tag(dir, tagName, s, { annotated, at: tagAt }); return s; };
  // Many branches and tags in one go: bulk(dir, { heads: [[name, at]], tags: [[name, at]] }) by git fast-import; the commits are empty and cut from main.
  const bulk = (dir, { heads = [], tags = [] }) => {
    const base = sha(dir, 'main'); let n = 0, out = '';
    const one = (ref, at, label) => { n += 1; const msg = `${label} ${n}`; out += `commit ${ref}\nmark :${n}\ncommitter Test Person <person@example.com> ${Math.floor(at / 1000)} +0000\ndata ${Buffer.byteLength(msg)}\n${msg}\nfrom ${base}\n\n`; return n; };
    for (const [name, at] of heads) one(`refs/heads/${name}`, at, name);
    for (const [name, at] of tags) { const m = one(`refs/heads/zz-tmp-${n}`, at, name); out += `reset refs/tags/${name}\nfrom :${m}\n\n`; }
    git(dir, ['-c', 'core.logAllRefUpdates=false', 'fast-import', '--quiet', '--force'], NOW, out); // no reflog: a branch made in bulk has its commit date only
    for (const b of git(dir, ['for-each-ref', '--format=%(refname)', 'refs/heads/zz-tmp-*']).split('\n').filter(Boolean)) git(dir, ['update-ref', '-d', b]);
  };
  return { top, env, git, init, cut, commit, leave, remote, push, tag, tagged, bulk, sha, reflog: (dir, ref) => join(top, dir, '.git/logs', ref) };
}

// The answer of GitHub for a project: gh = { open: [], done: [ { number, branch, head, base, state, mergedAt, closedAt, createdAt } ] }.
const prNode = (p) => ({ number: p.number, title: p.title ?? `PR ${p.number}`, url: `https://github.com/acme/${p.repo ?? 'alpha'}/pull/${p.number}`, state: String(p.state).toUpperCase(), createdAt: iso(p.createdAt ?? NOW - 20 * DAY), closedAt: iso(p.closedAt ?? p.mergedAt), mergedAt: p.mergedAt ? iso(p.mergedAt) : null,
  headRefName: p.branch, headRefOid: p.head, baseRefName: p.base ?? 'main', isCrossRepository: false, mergeCommit: p.mergedAt ? { oid: p.head } : null });

// A reader with a clock that moves only by move(ms). say = a hook run(file, args) -> undefined (go on) | string (the answer) | throws: it fails what it wants.
// repos: config rows ({ name, dir, main, ... }); o.branches: more `branches` config; o.prs: { alpha: [pr, ...] } the answer of GitHub per project name.
export function desk(t, x, repos, { start = NOW, branches = {}, prs = {}, wrap = null } = {}) {
  let at = start; const calls = [], real = makeRun(), ctl = { say: null, prs, down: new Set() };
  const err = mock.method(console, 'error', () => {}); t.after(() => mock.restoreAll());
  const run = async (file, args, o) => {
    calls.push([file, ...args].join(' ')); if (wrap) wrap(file, args);
    const hooked = ctl.say?.(file, args, o); if (hooked !== undefined) return hooked;
    if (/gh$/.test(file) && args[0] === 'api' && args[1] === 'graphql') {
      const name = args.find((a) => a.startsWith('name='))?.slice(5); if (ctl.down.has('gh')) throw Object.assign(new Error('no network'), { code: 1 });
      const done = (ctl.prs[name] ?? []).map(prNode);
      return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(NOW + 5 * H) }, repository: { open: { totalCount: 0, nodes: [] }, done: { nodes: done } } } });
    }
    if (/gh$/.test(file)) throw Object.assign(new Error('no gh here'), { code: 1 });
    return real(file, args, o);
  };
  const make = (rs = repos) => openBranches({ config: withPins({ branches: { enabled: true, replayHome: join(x.top, 'replay'), repos: rs, ...branches } }), example: {}, dataDir: join(x.top, 'data'), home: join(x.top, 'home'), env: x.env, tickets: () => [], now: () => at, run });
  const d = { b: make(), ctl, calls, real, errors: () => err.mock.calls.map((c) => c.arguments.join(' ')), at: () => at, move: (ms) => { at += ms; }, say: (fn) => { ctl.say = fn; }, state: () => JSON.parse(readFileSync(join(x.top, 'data', 'branches-state.json'), 'utf8')) };
  d.restart = (rs) => { d.b = make(rs); return d.b; }; // a new process over the same data folder, with the same config or another
  // One round: the clock moves on (so a read is due), then the read ends.
  d.read = async (ms = 5 * MIN) => { at += ms; await d.b.watch(); for (let i = 0; i < 6000 && d.b.view().reading; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(d.b.view().reading, false, 'the read ended'); };
  // The answer of GET /api/branches?<q> through the route: { status, body } of branchesRoute.
  d.route = (q = '', who = {}) => branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams(q), branches: d.b, publicMode: false, isOwner: true, ownersOnly: true, ...who });
  d.window = async (id, who = {}, extra = '') => { const r = await d.route(`window=${id}${extra}`, who); assert.equal(r.status, 200, `window=${id}: ${JSON.stringify(r.body).slice(0, 200)}`); assert.deepEqual(r.body.window, { id }, `the answer names its window ${id}`); return r.body; };
  return d;
}
export const GUEST = { publicMode: true, isOwner: false };
export const repoOf = (answer, name = 'alpha') => answer.repos.find((r) => r.name === name);
export const allRows = (answer, name = 'alpha') => { const r = repoOf(answer, name); return [...(r?.rows ?? []), ...(r?.done ?? [])]; };
export const byBranch = (answer, branch, name = 'alpha') => allRows(answer, name).filter((r) => r.branch === branch);
export const namesOf = (answer, name = 'alpha') => allRows(answer, name).map((r) => r.branch).sort();
// The branches state file (the ledger lives here).
export const seedState = (x, state) => writeFileSync(join(x.top, 'data', 'branches-state.json'), JSON.stringify({ v: 1, seen: {}, merged: {}, ...state }));
export const repoRow = (x, dir = 'alpha', more = {}) => ({ name: dir, dir: join(x.top, dir), main: 'main', ...more });
