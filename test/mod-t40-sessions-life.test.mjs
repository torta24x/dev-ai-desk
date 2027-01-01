// MOD-T40 [sev:critical] Dev Desk T-0425: Claude sessions as a module, its def and its life.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 the def · §2 legacy of three configs · §3 test(): a good folder, no folder, a file in its place · §4 on, off, on, off: no worker, no timer, no child · §5 the part has the names of today only
// §6 a start that fails leaves nothing, and a start that the registry gave up does not go on behind its back
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineModule, PARTS, claimOf } from '../src/modules/contract.mjs';
import def from '../src/modules/sessions/index.mjs';
import { leftAfter, nothingLeft } from './mod-kit.mjs';
import { desk, until } from './helpers/mod-sessions-kit.mjs';

test('MOD-T40 §1 the def is taken: its tabs and its addresses, each off answer is the one of today', () => {
  const d = defineModule(def); assert.equal(d.kind, 'sessions'); assert.deepEqual(d.uses, [], 'repos is asked at each call'); assert.deepEqual(d.needs, []); assert.deepEqual(d.data, []); assert.equal(d.live, true);
  assert.deepEqual(d.tabs.map((x) => x.id), ['flowTab', 'actBtn']);
  for (const [m, p] of [['GET', '/api/activity'], ['GET', '/api/flow'], ['GET', '/api/flow/agents'], ['GET', '/api/flow/agents/x'], ['GET', '/api/flow/tasks'], ['GET', '/api/flow/usage'], ['GET', '/api/chainflow'], ['POST', '/api/chainflow'], ['GET', '/api/auto-move']])
    assert.deepEqual(claimOf([d], m, p), { kind: 'sessions', off: null }, `${m} ${p}`);
  for (const p of ['/api/accounts/sessions', '/api/board', '/api/system', '/api/flowers']) assert.equal(claimOf([d], 'GET', p), null, p);
});
test('MOD-T40 §2 legacy: on for each config of today, with the folders that it names and no others', () => {
  assert.deepEqual(def.legacy({}, {}), { on: true, values: {} });
  assert.ok(!def.fields.some((f) => f.key === 'claudeDir'), 'the folder of Claude Code is a field of claude only'); assert.deepEqual(def.legacy({ paths: { claudeDir: '/x/c' }, activityDir: '/x/a', flow: { projectsDir: '/x/p', credentialsFile: '/x/k', refreshMs: 5000 } }, {}), { on: true, values: { activityDir: '/x/a', flowDir: '/x/p', credentialsFile: '/x/k', refreshMs: 5000 } });
  assert.deepEqual(def.legacy({ flow: { refreshMs: 7000 } }, { flow: { refreshMs: 30000 } }).values, { refreshMs: 7000 }, 'the example is no value of this desk');
});
test('MOD-T40 §3 test(): a folder with logs is good; none, or a file in its place, says why and how to mend it', async (t) => {
  const d = desk(t); const none = await def.test({}, d); assert.equal(none.ok, false); assert.ok(none.why && none.fix); assert.ok(!none.why.includes(d.home), 'no path of a person in the answer');
  d.session(1); assert.deepEqual(await def.test({}, d), { ok: true });
  mkdirSync(join(d.home, 'other')); writeFileSync(join(d.home, 'other', 'projects'), 'x'); const file = await def.test({ activityDir: '~/other/projects' }, d); assert.equal(file.ok, false); assert.ok(file.fix);
  assert.equal(d.exec.calls.length, 0, 'nothing was run');
});
test('MOD-T40 §4 on, off, on, off: the worker, the timers and the children are gone', async (t) => {
  const d = desk(t); d.session(1); let alive = null;
  const left = await leftAfter(async () => {
    const m = d.modules([def]);
    for (const turn of [1, 2]) {
      const r = await m.connect('sessions'); assert.equal(r.ok, true, `${turn}: ${r.reason}`); const { flow, activityReader } = m.part('sessions'); alive = activityReader;
      await activityReader.ready(); const from = flow.status().runs; await until('two rounds', () => flow.status().runs >= from + 2); assert.equal(m.list()[0].status.ok, true);
      assert.equal((await m.disconnect('sessions')).ok, true); assert.equal(m.state('sessions'), 'off', m.list()[0].reason); assert.equal(m.part('sessions'), null);
    }
  });
  assert.equal(nothingLeft(left), null); assert.equal(await alive.refresh(), null, 'the reader is at its end'); assert.equal(d.flowDb.prepare('SELECT 1 AS n').get().n, 1, 'the flow connection is of the core and stays open');
});
test('MOD-T40 §5 the part: the names that the desk reads, no other, all there', async (t) => {
  const d = desk(t, { config: { repos: ['~/land/a/'] } }); d.session(1); const m = d.modules([def]); assert.equal((await m.connect('sessions')).ok, true);
  const p = m.part('sessions'); assert.deepEqual(Object.keys(p).sort(), [...PARTS.sessions].sort()); assert.deepEqual(p.activityRepos, [join(d.home, 'land', 'a')]); assert.equal(p.activityDir, join(d.home, '.claude', 'projects'));
  assert.deepEqual(Object.keys(p.flow).sort(), ['cache', 'chainFlow', 'config', 'credentialsFile', 'db', 'inboxDir', 'status']); assert.equal(p.flow.db, d.flowDb); assert.equal(p.flow.chainFlow, d.chainFlow); assert.equal(p.flow.inboxDir, d.inboxDir);
  assert.equal(p.flow.credentialsFile, join(d.home, '.claude', '.credentials.json')); assert.equal(typeof p.restarter.restart, 'function'); assert.equal(p.autoMove.status().mode, 'off');
});
test('MOD-T40 §6 a start that fails, or that the registry gave up, leaves nothing alive', async (t) => {
  const d = desk(t); d.session(1); const bad = desk(t, { flowDb: null });
  const left = await leftAfter(async () => { const m = bad.modules([def]); assert.equal((await m.connect('sessions')).ok, false); assert.equal(m.state('sessions'), 'failed'); assert.match(m.list()[0].reason, /database/); });
  assert.equal(nothingLeft(left), null);
  // given up: the ends run while start() still waits for its first list
  const late = await leftAfter(async () => {
    const ends = [], kids = [], timers = [];
    const ctx = { ...d, values: {}, part: () => null, secret: () => null, every: (_n, ms, f) => { const x = setInterval(f, ms); timers.push(x); return x; }, child: (k) => { kids.push(k); return k; }, onStop: (f) => { ends.push(f); } };
    const p = def.start(ctx); for (const f of ends.reverse()) await f(); for (const k of kids) k.kill?.(); await assert.rejects(p, /stopped/); assert.equal(timers.length, 0);
  });
  assert.equal(nothingLeft(late), null);
});
