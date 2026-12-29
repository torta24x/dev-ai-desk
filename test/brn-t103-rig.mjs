// Shared, no test in here (T-0329): the scratch project of mergedRig (real git, made-up GitHub) as BRN-T103 needs it: one branch with an open pull request, and what openBranches was given, so a second reader can be opened on it.
import { join } from 'node:path';
import { makeRun } from '../src/branch-read.mjs';
import { H, mergedRig } from './brn-every.mjs';

export { H }; export const MIN = 60_000;
export function mergedRigOf(t) {
  const g = mergedRig(t); const iso = (ms) => new Date(ms).toISOString(); g.lamp = g.work('feature/lamp', 3 * H, 2);
  g.open.push({ number: 5, title: 'A lamp for the hall', url: 'https://github.com/acme/alpha/pull/5', state: 'OPEN', isDraft: false, createdAt: iso(g.T0 - H), updatedAt: iso(g.T0 - H), closedAt: null, mergedAt: null, headRefName: 'feature/lamp', headRefOid: g.lamp, baseRefName: 'dev', reviewDecision: null, isCrossRepository: false, mergeCommit: null, commits: { nodes: [{ commit: { oid: g.lamp, checkSuites: { totalCount: 0, nodes: [] } } }] } });
  const real = makeRun(); g.options = { config: { branches: { enabled: true, repos: [g.repo] } }, example: {}, dataDir: join(g.top, 'data'), home: join(g.top, 'home'), env: { PATH: process.env.PATH }, now: () => g.now };
  g.run = async (file, args, o) => {
    if (/gh$/.test(file)) return args[0] === 'run' ? '[]' : /actions\/workflows/.test(args[1]) ? JSON.stringify({ total_count: 1, workflows: [{ name: 'ci', path: '.github/workflows/ci.yml', state: 'active', updated_at: iso(g.T0 - H) }] }) : /actions\/runners/.test(args[1]) ? JSON.stringify({ total_count: 1, runners: [{ name: 'box-1', status: 'online', labels: [{ name: 'self-hosted' }] }] })
      : JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(g.now + H) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: g.done } } } });
    if (file === 'ssh') return `${g.live}\n`; if (args[0] === 'ls-remote') return [...g.heads].map(([b, s]) => `${s}\trefs/heads/${b}\n`).join(''); return real(file, args, o);
  };
  return g;
}
