// BRN-T103 [sev:critical] Dev Desk T-0329: the Branches page answers, asks and keeps the same, whether the CI tab reads GitHub or not.
// Owner words: none for Branches in D4 ("This CI view need to be exactly like GitHub view"): so nothing of Branches may move. Lead: "The Branches page: every answer, every call, every kept file exactly as today."
// s1 the same project read twice, once with an open CI tab on the same hub: equal view(), equal order of the reader's own child calls, equal calls(), equal branches-state.json. s2 hub() starts nothing, and gives the tools, not the reader's own lists.
// Mutant: hub() hands out p.runs and CI writes into it, or hands `counted` (R4) -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { openCi } from '../src/ci.mjs';
import { ciRoute } from '../src/ciapi.mjs';
import { H, MIN, mergedRigOf } from './brn-t103-rig.mjs';
import { ghJob, ghRun, makeGh } from './ci-gh-rig.mjs';

const see = { guest: false, runOpen: () => true, scrub: (v) => v };
// g = the scratch project (real git, made-up GitHub); own = the reader's calls, ci = those of the CI tab, told apart by who made them.
async function story(t, withCi) {
  const g = mergedRigOf(t); const gh = makeGh({ get now() { return g.now; } }); gh.runs['acme/alpha'] = [ghRun({ id: 7, slug: 'acme/alpha', branch: 'feature/lamp', from: g.now - H })]; gh.jobs['7/1'] = [ghJob({ id: 71, runId: 7, slug: 'acme/alpha' })];
  const own = []; const run = async (file, args, o) => { if (/gh$/.test(file) && args[0] === 'api' && args[1] !== 'graphql' && !/actions\/(workflows|runners)\?/.test(args[1])) return gh.run(file, args, o); if (args.includes('--no-walk')) return gh.run('git', args, o); own.push([/gh$/.test(file) ? 'gh' : file, ...args.map((a) => (a.length > 200 ? `long ${a.length}` : a))].join(' ')); return g.run(file, args, o); };
  g.b = openBranches({ ...g.options, run }); assert.equal(typeof g.b.hub, 'function', 'the CI tab gets its tools from the reader'); mkdirSync(join(g.top, 'ci-data'), { recursive: true });
  const ci = openCi({ enabled: true, runsDir: join(g.top, 'none'), replayRoots: [], replayHome: join(g.top, 'none'), nightlyDir: join(g.top, 'none') }, { home: g.top, now: () => g.now, tickets: () => [], hub: () => g.b.hub(), dataDir: join(g.top, 'ci-data') });
  const ask = (path) => ciRoute(ci, { method: 'GET', headers: {} }, new URL(path, 'http://127.0.0.1'), { publicMode: false, see, isOwner: true }); const views = [];
  for (let i = 0; i < 4; i++) { if (withCi) { await ask('/api/ci/runs'); await ask('/api/ci/runs/gh-alpha-7-1'); } await g.read(MIN + 1000); if (withCi) { await ask('/api/ci/runs/gh-alpha-7-1'); await gh.quiet(); } views.push(JSON.stringify(g.b.view({ repo: 'alpha', all: true })).replaceAll(g.top, '<top>')); }
  if (withCi) { const l = (await ask('/api/ci/runs')).body; assert.deepEqual(l.runs.map((r) => r.id), ['gh-alpha-7-1'], 'the case is real: CI read GitHub through the hub'); assert.ok(gh.counted().length >= 3); }
  return { views, own: own.map((x) => x.replaceAll(g.top, '<top>')), calls: g.b.calls(), kept: readFileSync(g.file, 'utf8').replaceAll(g.top, '<top>').replace(/"of":"[0-9a-f]{40}"/g, '"of":"<folder>"') }; // `of` is a hash with the scratch folder in it
}
test('BRN-T103 s1 the same with and without an open CI tab', { timeout: 120_000 }, async (t) => {
  const T0 = Math.floor(Date.now() / 1000) * 1000; const real = Date.now; Date.now = () => T0; t.after(() => { Date.now = real; }); const plain = await story(t, false); const ci = await story(t, true); assert.ok(plain.own.length > 10 && plain.calls > 10); assert.deepEqual(ci.own, plain.own, 'the reader\'s own calls, in order'); assert.equal(ci.calls, plain.calls, 'calls()'); assert.deepEqual(ci.views, plain.views, 'view()'); assert.equal(ci.kept, plain.kept, 'branches-state.json');
});
test('BRN-T103 s2 hub() starts nothing and gives tools', async (t) => {
  const g = mergedRigOf(t); let n = 0; g.b = openBranches({ ...g.options, run: async (...a) => { n++; return g.run(...a); } }); const h = g.b.hub(); assert.equal(n, 0); assert.equal(g.b.calls(), 0); assert.deepEqual(h.repos, [{ name: 'alpha', github: 'acme/alpha', dir: join(g.top, 'repo') }]); assert.equal(typeof h.run, 'function'); assert.equal(typeof h.prOf, 'function'); assert.ok(h.gh && h.env && !('runs' in h) && !('now' in h)); assert.equal(h.prOf('alpha', 'feature/lamp', null), null); assert.equal(h.prOf('no-such-project', 'x', null), null); assert.equal(n, 0);
  await g.read(0); const pr = g.b.hub().prOf('alpha', 'feature/lamp', g.lamp); assert.deepEqual(pr, { number: 5, url: 'https://github.com/acme/alpha/pull/5' }); h.repos.length = 0; assert.equal(g.b.hub().repos.length, 1, 'a copy');
});
