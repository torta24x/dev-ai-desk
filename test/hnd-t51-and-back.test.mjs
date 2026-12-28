// HND-T51 [sev:critical] Dev Desk T-0247: the hand back. The same run the other way round, and again and again.
// Owner words (verbatim): "safley and completed move requried context to new account and back" · "this may happen multiple times on and off between accounts, so to be able to manage that well"
// HND-T51 s1 back: from and to turned round, the flow word as it was before, every session once under the first account with the sign-in it had, both runs in the history.
// HND-T51 s2 there, back and there again: the sign-ins renewed on the way are never lost, and each run tells each session once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from './fixtures/handover/world-box.mjs';
import { cameBack, closed, ready } from './fixtures/handover/world-checks.mjs';

test('HND-T51 s1 there and back', async (t) => {
  const w = await makeWorld(t); await w.start(); const one = await w.continue(); closed(w, one, { flow: 'advanced3', account: 'beryl' });
  w.renew(); const beryl = w.liveToken(), amber = w.slotToken('amber'); assert.notEqual(w.slotToken('beryl'), beryl, 'beryl was renewed while it was in use');
  const stop = await w.back(); ready(w, stop); assert.deepEqual([stop.run.from, stop.run.to, stop.run.flowAfter, stop.run.backOf, stop.run.kind], ['beryl', 'amber', 'advanced2', one.run.id, 'real']);
  assert.equal(w.slotToken('beryl'), beryl, 'the renewed sign-in is saved before the way back'); assert.equal(w.liveAccount(), 'beryl');
  const two = await w.continue(); cameBack(w, two, { account: 'amber', from: 3 }); closed(w, two, { flow: 'advanced2', account: 'amber' }); assert.equal(w.liveToken(), amber);
  const list = await w.history(); assert.deepEqual(list.map((r) => [r.id, r.from, r.to, r.state, r.backOf]), [[two.run.id, 'beryl', 'amber', 'CLOSED', one.run.id], [one.run.id, 'amber', 'beryl', 'CLOSED', null]]);
  const old = await w.view(one.run.id); assert.ok(old.progress.every((p) => p.state === 'back'), 'the first run can still be read'); assert.notEqual(one.run.dir, two.run.dir);
});
test('HND-T51 s2 on and off', async (t) => {
  const w = await makeWorld(t); let from = 0;
  for (const [k, account] of ['beryl', 'amber', 'beryl', 'amber'].entries()) {
    if (k % 2) await w.back(); else await w.start(); const v = await w.continue(); cameBack(w, v, { account, from }); closed(w, v, { flow: k % 2 ? 'advanced2' : 'advanced3', account }); from = w.opens.length; w.renew(); w.pass(3600);
  }
  assert.equal(w.count('pause'), 12); assert.equal(w.count('resume'), 12); assert.equal((await w.history()).length, 4); assert.deepEqual(w.lost(), []);
  for (const n of ['oak', 'ash', 'elm']) assert.equal(w.transcript(n).split('\n').filter((l) => l.includes(`counted`)).length, 1, `${n}: the first talk is still there`);
});
