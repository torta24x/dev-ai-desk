// Shared, no test in here (T-0208 clarity round 2): every branch that the desk's own rules (src/branch-stages.mjs) can make, about 60 thousand of them.
// The generator is the one of BRN-T41, copied as it stood on 2026-12-22 (that file runs its tests when it is imported). BRN-T49 draws them.
// everyBranch() yields [project, facts, repo, read]; rowFor(facts, repo, read) is its row, as GET /api/branches sends it.
import { doneRow, rowOf } from '../src/branch-stages.mjs';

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
export const rowFor = (facts, repo, read) => { const row = rowOf(facts, repo, ctx(read)); return row.state === 'merged' ? doneRow(row, repo, NOW - 5 * H) : row; };
