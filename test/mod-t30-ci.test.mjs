// MOD-T30 [sev:high] Dev Desk T-0425: the CI tab is a module: connect, disconnect, the same answers as before.
// Owner 2027-01-01: every outside link of the desk is a module behind one interface; connect and disconnect on the page.
// s1 the def is taken; s2 legacy on three configs; s3 test() good and bad; s4 start, stop, start, nothing left; s5 the part; s6 the same runs as openCi, and a gh call in flight ends at stop
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineModule, PARTS } from '../src/modules/contract.mjs';
import { openModules, fakeCtx, fakeExec, leftAfter, nothingLeft } from './mod-kit.mjs';
import { ciDesk, ghRun } from './ci-gh-rig.mjs';
import { base, desk, onPath, program, reposDef, until } from './mod-w2-kit.mjs';
import { ciEnabled } from '../src/server.mjs';
import { openCi } from '../src/ci.mjs';
import ci from '../src/modules/ci/index.mjs';

const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
const SHA = 'a'.repeat(40);
function record(dir, id) {
  const at = new Date(Date.now() - 600_000).toISOString(), end = new Date(Date.now() - 300_000).toISOString(); mkdirSync(join(dir, id), { recursive: true }); writeFileSync(join(dir, id, 'log.txt'), 'ok\n');
  writeFileSync(join(dir, id, 'run.json'), JSON.stringify({ schema: 1, id, source: 'qserver', repo: 'harbour', cwd: '/x/harbour', branch: 'dev', sha: SHA, host: 'made-up', note: null, kind: 'gate', name: 'checks', command: 'pnpm check', starter: { via: 'shell', user: 'keeper', session: null, agent: null, ticket: null },
    pid: 1, pidStart: 1, state: 'passed', startedAt: at, endedAt: end, exit: 0, jobs: [{ key: 'run', name: 'checks', state: 'passed', startedAt: at, endedAt: end, seconds: 300, log: 'log.txt', steps: [] }] }));
}
const ID = '20261231t100000-checks-ab12';
const steady = (r) => ({ ...r, body: { ...r.body, at: 0, load: 0 } });

test('MOD-T30 s1 defineModule takes the def: it uses repos, owns /api/ci and ciTab', () => {
  const d = defineModule(ci); assert.equal(d.kind, 'ci'); assert.deepEqual([...d.uses], ['repos']); assert.deepEqual(d.tabs.map((x) => x.id), ['ciTab']);
  assert.ok(d.routes.every((r) => r.off === 'pass'));
});

test('MOD-T30 s2 legacy: absent and off are off, enabled true is on, as ciEnabled says; the values of the file come along', () => {
  for (const config of [{}, { ci: { enabled: false } }, { ci: { enabled: 'true' } }, { ci: { enabled: true } }]) assert.equal(ci.legacy(config, {}).on, ciEnabled(config), JSON.stringify(config));
  const v = ci.legacy({ ci: { enabled: true, runsDir: '/x/runs', days: 7, github: { enabled: false, perHour: 20 } } }, {}).values;
  assert.equal(v.runsDir, '/x/runs'); assert.equal(v.days, 7); assert.equal(v.github, false); assert.equal(v.perHour, 20); assert.equal(v.nightlyDir, undefined);
  assert.equal(ci.legacy({ ci: { github: false } }, {}).values.github, false);
  assert.ok(Object.keys(v).every((k) => ci.fields.some((f) => f.key === k)));
});

test('MOD-T30 s3 test(): folders that are there pass; a folder that is not, and a gh that is signed out, say what to do', async () => {
  const c = fakeCtx(); mkdirSync(join(c.home, 'runs'), { recursive: true }); mkdirSync(join(c.home, 'a', 'reports'), { recursive: true }); const off = { ...c, part: () => null };
  assert.deepEqual(await ci.test({}, off), { ok: true });
  assert.deepEqual(await ci.test({ runsDir: '~/runs', replayRoots: [join(c.home, '*', 'reports')] }, off), { ok: true });
  for (const values of [{ runsDir: '~/gone' }, { nightlyDir: '/x/none' }, { replayRoots: [join(c.home, 'gone', '*', 'reports')] }]) {
    const r = await ci.test(values, off); assert.equal(r.ok, false); assert.ok(r.why && r.fix);
  }
  const part = () => ({ branchesHold: { now: () => ({ branches: { hub: () => ({ repos: [{ name: 'harbour', github: 'acme/harbour', dir: c.home }], gh: 'gh', env: {} }) } }) } });
  const good = fakeExec(), bad = fakeExec([[/^gh /, { code: 1, stderr: 'zz-secret-text' }]]);
  assert.deepEqual(await ci.test({}, { ...c, exec: good, part }), { ok: true }); assert.equal(good.count(/^gh api rate_limit/), 1);
  const r = await ci.test({}, { ...c, exec: bad, part }); assert.equal(r.ok, false); assert.ok(!JSON.stringify(r).includes('zz-secret-text'));
  assert.deepEqual(await ci.test({ github: false }, { ...c, exec: bad, part }), { ok: true });
});

test('MOD-T30 s4 s5 s6 start, stop, start again: nothing left, only the names of PARTS, the same answer as the opener of today', async (t) => {
  const b = base(t, { ci: { enabled: true, days: 30 } }, { example }); record(join(b.dataDir, 'ci-runs'), ID);
  const mods = openModules({ defs: [ci], base: b });
  const left = await leftAfter(async () => { await mods.startAll(); assert.equal(mods.state('ci'), 'on'); assert.equal((await mods.part('ci').ci.list()).runs.length, 1); assert.equal((await mods.disconnect('ci')).ok, true); assert.equal(mods.part('ci'), null); assert.equal((await mods.connect('ci')).ok, true); await mods.stopAll(); });
  assert.equal(nothingLeft(left), null); assert.equal(mods.state('ci'), 'off');
  await mods.connect('ci'); assert.deepEqual(Object.keys(mods.part('ci')), PARTS.ci); assert.equal(mods.list()[0].status.ok, true);
  const today = openCi({ ...example.ci, ...b.config.ci }, { home: b.home, site: b.site, tickets: () => b.store.kept(), dataDir: b.dataDir });
  assert.deepEqual(mods.part('ci').ci.config, today.config);
  const a = await desk(t, b, mods.parts()), was = await desk(t, b, { ci: today });
  for (const path of ['/api/ci/runs', `/api/ci/runs/${ID}`, `/api/ci/runs/${ID}/log?job=run`, '/api/ci/runs/none']) assert.deepEqual(steady(await a('GET', path)), steady(await was('GET', path)), path);
  assert.equal((await a('GET', '/api/ci/runs')).body.runs.length, 1);
  await mods.stopAll();
});

test('MOD-T30 s6 a value of the page is used where the file has none, and the file wins', async (t) => {
  const b = base(t, { ci: { days: 3 } }, { example });
  const mods = openModules({ defs: [ci], base: b, want: { ci: true }, values: { ci: { days: 99, limit: 7, perHour: 11, runsDir: '/x/page' } } }); await mods.startAll();
  const c = mods.part('ci').ci.config; assert.equal(c.days, 3); assert.equal(c.limit, 7); assert.equal(c.github.perHour, 11); assert.equal(c.runsDir, '/x/page'); assert.equal(c.github.everyMs, example.ci.github.everyMs);
  await mods.stopAll();
});

test('MOD-T30 s6 stop ends the gh call in flight, starts no other and writes nothing after', async (t) => {
  const b = base(t, { ci: { enabled: true } }, { example }); const gh = program(b.root, 'gh', 'hang();'); onPath(t, b.root);
  const hub = () => ({ repos: [{ name: 'harbour', github: 'acme/harbour', dir: b.root }, { name: 'quay', github: 'acme/quay', dir: b.root }], run: () => { throw new Error('the run of the reader: nobody could end its child'); }, gh: gh.file, env: { PATH: process.env.PATH, HOME: b.home }, prOf: () => null });
  const mods = openModules({ defs: [reposDef(hub), ci], base: b, want: { repos: true } });
  const left = await leftAfter(async () => {
    await mods.startAll(); const held = mods.part('ci').ci; held.github.watch(); await until('a gh call', () => gh.alive().length === 1);
    assert.equal((await mods.disconnect('ci')).ok, true); assert.equal(mods.state('ci'), 'off', JSON.stringify(mods.list()));
    assert.equal(gh.alive().length, 0, 'a gh child lives on'); const n = gh.calls().length;
    await held.github.watch(); await held.github.get('gh-harbour-1-1', { mayAsk: true }); await new Promise((r) => { setImmediate(r); }); assert.equal(gh.calls().length, n, 'a call after the stop');
  });
  assert.equal(nothingLeft(left), null); await mods.stopAll();
});

test('MOD-T30 s6 the opener by itself: after stop() no question to GitHub or git and no write, and the calls of the hour are kept', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 11 })]; d.record({ id: ID }); await d.watch(); assert.ok(d.gh.calls.length > 0);
  await d.ci.stop(); const kept = readFileSync(d.kept, 'utf8'), n = d.gh.calls.length; assert.ok(JSON.parse(kept).calls.list.length > 0);
  d.clock.now += 3_600_000; d.record({ id: `${ID}-2`, sha: 'b'.repeat(40) }); await d.list(); await d.ci.github.watch(); await d.ci.github.get('gh-harbour-11-1', { mayAsk: true }); await d.ci.github.openLog('gh-harbour-11-1', 'j1'); await d.gh.quiet();
  assert.equal(d.gh.calls.length, n); assert.equal(readFileSync(d.kept, 'utf8'), kept);
});

test('MOD-T30 s6 a call that still waited for its token when stop came starts no child', async (t) => {
  const b = base(t, { ci: { enabled: true } }, { example }), gh = program(b.root, 'gh', 'hang();'); let give, asked = 0; const wait = new Promise((r) => { give = r; });
  b.connectors = { count: () => 1, tokenFor: () => ({ id: 'c1', field: 'token' }), secrets: { withSecret: async (id, field, f) => { asked++; await wait; return f('made-up'); } } };
  const hub = () => ({ repos: [{ name: 'harbour', github: 'acme/harbour', dir: b.root }], run: null, gh: gh.file, env: { PATH: process.env.PATH }, prOf: () => null });
  const mods = openModules({ defs: [reposDef(hub), ci], base: b, want: { repos: true } }); await mods.startAll(); mods.part('ci').ci.github.watch(); await until('the token is asked for', () => asked > 0);
  const end = mods.disconnect('ci'); setTimeout(give, 50); await end; assert.equal(mods.state('ci'), 'off', JSON.stringify(mods.list())); assert.equal(gh.calls().length, 0); await mods.stopAll();
});
