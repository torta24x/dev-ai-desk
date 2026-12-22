// BMV-T1 [sev:high] Dev Desk T-0214: a ticket with a running agent goes to Building by itself.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T1 s1 an inbox ticket takes both steps in one round, by the user auto. s2 a ready ticket takes one.
// BMV-T1 s3 empty agent, model and branch are filled from the build agent. s4 the branch is that of the worktree its order
// names, never the one of the session's folder (lead's ruling 12-22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, load, MIN } from './fixtures/bmv/desk.mjs';

test('BMV-T1 s1 inbox: one round, two moves by auto, the start time is set, no mark', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' });
  const r = g.round(); assert.equal(r.moved, 1); assert.equal(g.status(key), 'building'); assert.deepEqual(g.moves(key), ['inbox>ready', 'ready>building']);
  assert.ok(g.get(key).startedAt); assert.equal(g.mark(key), null); g.round(); assert.equal(g.moves(key).length, 2, 'a second round moves nothing');
});
test('BMV-T1 s1 test, run and rework agents start a ticket too, in any letter case', async (t) => {
  for (const word of ['test', 'run', 'Rework']) { const g = await rig(t); const key = g.ticket(); g.agent(`${word} ${key}: do it`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), 'building', word); }
});
test('BMV-T1 s2 ready: one move', async (t) => {
  const g = await rig(t); const key = g.at('ready'); g.agent(`build ${key}`); g.round(); assert.equal(g.status(key), 'building'); assert.deepEqual(g.moves(key), ['ready>building']);
});
test('BMV-T1 s3 the newest build agent fills the empty fields; a test agent that began later does not', async (t) => {
  const g = await rig(t); const key = g.ticket(); const at = Date.now();
  g.agent(`build ${key} old`, { model: 'm-old', branch: 'work/old', started: at - 9 * MIN }); g.agent(`build ${key} new`, { model: 'm-new', branch: 'work/new', started: at - 5 * MIN }); g.agent(`test ${key}`, { model: 'm-test', branch: 'work/test', started: at - MIN });
  g.round(); const x = g.get(key); assert.deepEqual([x.agent, x.model, x.branch], [`build ${key} new`, 'm-new', 'work/new']); assert.equal(x.status, 'building');
});
test('BMV-T1 s3 an agent on a shared branch fills no branch: the ticket waits in Ready and says why', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'dev' }); g.round();
  assert.equal(g.status(key), 'ready'); assert.equal(g.get(key).branch, null); assert.equal(g.mark(key).code, 'not_assigned'); assert.equal(g.mark(key).reason, 'Needs a branch');
});
test('BMV-T1 s4 which branch an order names', async () => {
  const { branchOf } = await load(); const home = ['/ho', 'me/casey'].join(''); const W = [['/trees/one', 'work/one'], ['/trees/one-two', 'work/one-two'], [`${home}/trees/three`, 'work/three'], ['/trees/live', 'live/2026-12-22'], ['/trees/integ', 'integ/a'], ['/trees/dev', 'next', true], ['/trees/main', 'main']].map(([path, branch, trunk = false]) => ({ repo: 'alpha', path, branch, trunk }));
  const is = (prompt, want) => assert.equal(branchOf(prompt, W), want, prompt);
  is('Folder /trees/one.', 'work/one'); is('Edit /trees/one/src/a.mjs and /trees/one/b.mjs', null); is('Worktree: /trees/one\nBase /trees/one-two (read-only)', 'work/one'); is('Folder /trees/one-two', 'work/one-two'); is('Work in `/trees/one/`, then stop', 'work/one'); is('Folder ~/trees/three', 'work/three'); is(`Folder ${home}/trees/three`, 'work/three');
  is('Read /trees/one/plan.md. Folder /trees/one-two. Then test.', 'work/one-two'); is('Folder /trees/one (cut from base dev)', 'work/one'); is('Folder /trees/one, do not commit', 'work/one'); is('Folder /trees/one, never push', 'work/one'); is('Never touch the worktree /trees/one. Folder /trees/one-two.', 'work/one-two'); is('Compare /trees/one with /trees/one-two', null);
  for (const p of ['Folder /trees/live', 'Folder /trees/integ', 'Folder /trees/dev', 'Folder /trees/main', 'Folder /trees/onetwo', 'Folder /old/trees/one', 'see https://x.example/trees/one', 'no folder', '', null, 'Folder /trees/one (read-only)', 'Reference worktree /trees/one', 'Base folder /trees/one', 'Compare it with folder /trees/one', 'Do not work in /trees/one', 'Folder /trees/one is read-only.', 'Copy the fix from folder /trees/one', 'Never touch the worktree /trees/one', 'Folder /trees/one, do not touch']) is(p, null); assert.equal(branchOf('Folder /trees/one', null), null);
});
const TREES = [['/trees/one', 'work/one'], ['/trees/two', 'work/two']].map(([path, branch]) => ({ repo: 'alpha', path, branch, trunk: false }));
for (const [prompt, want] of [
  ['Don’t work in /trees/one', null], ['Folder /trees/one, don’t touch', null], ['You must not work in /trees/one', null], ['Leave the folder /trees/one', null], ['Avoid the folder /trees/one', null], ['Ignore the folder /trees/one', null],
  ['Keep out of folder /trees/one', null], ['Look at the folder /trees/one', null], ['See folder /trees/one', null],
  ['Folder /trees/one must not be changed', null], ['Folder /trees/one, don\'t edit', null], ['Folder /trees/one is not yours', null], ['Folder /trees/one belongs to W2', null], ['Folder /trees/one: leave it alone', null],
  ['Do not edit:\n- folder /trees/one\n- folder /trees/two', null], ['Do not edit:\n\n1. the page\n   in folder /trees/one', null], ['Do not edit:\n- pages:\n  - folder /trees/one', null],
  ['Do not edit:\n- folder /trees/one\nFolder /trees/two', 'work/two'], ['Do not push. Places:\n- folder /trees/one', 'work/one'], ['Do not edit src/a.mjs\n- folder /trees/one', 'work/one'],
  ['Folder /trees/one, do not commit or push', 'work/one'], ['Folder /trees/one (cut from base dev)', 'work/one'], ['Folder /trees/one, leave the tests green', 'work/one'], ['Folder /trees/one. Look at /trees/two', 'work/one'],
]) test(`BMV-T1 s4 ${JSON.stringify(prompt)} gives ${want ?? 'no branch'}`, async () => { const { branchOf } = await load(); assert.equal(branchOf(prompt, TREES), want); });
test('BMV-T1 s4 the branch of the session folder is never taken', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { rowBranch: 'feature/of-the-session', prompt: 'Do it' }); g.round(); assert.equal(g.get(key).branch, null); assert.equal(g.status(key), 'ready'); assert.equal(g.mark(key).reason, 'Needs a branch');
  const h = await rig(t); const k = h.ticket(); h.agent(`build ${k}`, { rowBranch: 'feature/of-the-session', branch: 'work/own' }); h.round(); assert.equal(h.get(k).branch, 'work/own'); assert.equal(h.status(k), 'building');
});
test('BMV-T1 s5 the card says exactly what is missing', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { model: null }); g.round(); assert.equal(g.mark(key).code, 'not_assigned'); assert.equal(g.mark(key).reason, 'Needs a model and a branch');
  g.store.update(key, { branch: 'work/one' }, 'manager'); g.round(); assert.equal(g.mark(key).reason, 'Needs a model'); assert.equal(g.refusals(key).length, 2, 'another reason is another row');
});
test('BMV-T1 s6 a move by auto carries no transition prompt; one by hand still does', async (t) => {
  const row = (from, to) => ({ from, to, label: 'Go', shows: 'x', prompt: 'Start now: {prompt}' }); const g = await rig(t, { config: { transitions: [row('inbox', 'ready'), row('ready', 'building')] } });
  const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); const hand = g.at('building'); const rows = (k) => g.get(k).history.filter((h) => h.action === 'moved').map((h) => h.detail.prompt ?? null);
  assert.equal(g.status(key), 'building'); assert.deepEqual(rows(key), [null, null]); assert.equal(rows(hand).length, 2); assert.ok(rows(hand).every((p) => /^Start now: Do /.test(p)));
});
