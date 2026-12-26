// HND-T11 (T-0247; plan HND-T8 "dialogs reported, zero keys"): what each session has running, and whether a question is open.
// Seam: openSnapshot().take() on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fullBox, calmBox, makeBox, U } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const { b, s } = await fullBox(); test.after(() => b.end());
const snap = await openSnapshot({ box: b.box, config: b.config, scan: b.scan }).take().catch((e) => e); // an error fails each test below on its own
const row = (n) => snap.sessions.find((r) => r.name === n);

test('HND-T11 §1 status is the word of the session file', () => {
  assert.deepEqual(['alder', 'cedar', 'dogwood', 'elm', 'fir:1.0'].map((n) => row(n).status), ['idle', 'waiting', 'busy', 'shell', 'busy']);
});
test('HND-T11 §2 an open question is seen from the session file or from the screen, and only there', () => {
  assert.deepEqual(snap.sessions.filter((r) => r.dialog).map((r) => r.name), ['cedar', 'fir:1.0']);
});
test('HND-T11 §3 every process below a Claude is listed with its program name and cpu ticks', () => {
  const kids = new Map(row('elm').children.map((c) => [c.pid, c]));
  assert.deepEqual([...kids.keys()].sort(), [s.shell, s.sleep, s.loose, s.waiter].map((p) => p.pid).sort());
  assert.equal(kids.get(s.shell.pid).comm, 'bash'); assert.equal(kids.get(s.shell.pid).ticks, 30);
  assert.equal(kids.get(s.sleep.pid).comm, 'sleep'); assert.equal(kids.get(s.sleep.pid).ticks, 12);
  assert.deepEqual(row('alder').children, []);
});
test('HND-T11 §4 a shell that Claude started ends with Claude, although it has its own process session', () => {
  const kid = (p) => row('elm').children.find((c) => c.pid === p.pid);
  assert.equal(kid(s.shell).detached, false); assert.equal(kid(s.sleep).detached, false);
});
test('HND-T11 §5 a job that left the process session of that shell outlives Claude', () => {
  assert.equal(row('elm').children.find((c) => c.pid === s.loose.pid).detached, true);
});
test('HND-T11 §6 agents by id and description, running or finished', () => {
  const by = new Map(row('elm').agents.map((a) => [a.id.replace(/^agent-/, ''), a])); assert.equal(by.size, 2);
  assert.equal(by.get('a1111111111111111').description, 'count the pears');
  assert.equal(by.get('a1111111111111111').running, false); assert.equal(by.get('a2222222222222222').running, true);
  assert.deepEqual(row('alder').agents, []);
});
test('HND-T11 §7 workflow runs by id', () => { assert.deepEqual(row('elm').workflows, ['wf_1a2b3c4d-5e6']); assert.deepEqual(row('birch').workflows, []); });
test('HND-T11 §8 crons: the one kept on disk and the one that ends with the session', () => {
  const c = row('elm').crons;
  assert.ok(c.some((x) => x.id === 'beef0002' && x.when === '3 4 * * *' && x.durable === true), 'durable');
  assert.ok(c.some((x) => x.when === '*/7 * * * *' && x.durable === false), 'session cron');
  assert.deepEqual(row('alder').crons, []);
});
test('HND-T11 §9 a helper marked finished in its meta file is finished, also when its last line is no closing answer', async () => {
  const c = await calmBox(); const cwd = c.panes[0].cwd; c.agent(cwd, U(1), { agent: 'a4444444444444444', description: 'fold the nets', running: true });
  c.file(join(c.folderOf(cwd), U(1), 'subagents', 'agent-a4444444444444444.meta.json'), JSON.stringify({ description: 'fold the nets', finished: true }));
  const r = (await openSnapshot({ box: c.box, config: c.config, scan: c.scan }).take()).sessions[0]; c.end();
  assert.deepEqual(r.agents.map((a) => [a.description, a.running]), [['fold the nets', false]]);
});
test('HND-T11 §10 helpers and crons from before this Claude started are left out, later ones stay', async () => {
  const c = makeBox(); const cwd = join(c.home, 'orchard'); const now = c.box.now();
  const at = (ago, line) => JSON.stringify({ ...JSON.parse(line), timestamp: new Date(now - ago).toISOString() }) + '\n'; const cron = (ago, when, id) => at(ago, c.used('CronCreate', { cron: when, prompt: 'x' }, id));
  c.claude('alder', { id: U(1), cwd, sf: { startedAt: now - 3600e3 }, more: cron(7200e3, '1 1 * * *', 'toolu_old') + cron(600e3, '2 2 * * *', 'toolu_new') });
  c.agent(cwd, U(1), { agent: 'a5555555555555555', description: 'old net', running: true, age: 7200 }); c.agent(cwd, U(1), { agent: 'a6666666666666666', description: 'new net', running: true, age: 60 });
  const r = (await openSnapshot({ box: c.box, config: c.config, scan: c.scan }).take()).sessions[0]; c.end();
  assert.deepEqual(r.agents.map((a) => a.description), ['new net']); assert.deepEqual(r.crons.map((x) => x.when), ['2 2 * * *']);
});
