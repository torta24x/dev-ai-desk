// HND-T70 [sev:critical] Dev Desk T-0247: while a handover holds the machine, both listeners of the real desk refuse to change the accounts.
// Owner words (2026-12-24, verbatim): "this may happen multiple times on and off between accounts, so to be able to manage that well"
// HND-T70 s1 a switch and a restart of the sessions: 409 handover_open with the run and where to look, at the local and at the public address.
// HND-T70 s2 the hold is read at each request: gone = the doors work again. s3 the same with the Handover tab off: a run of the shell needs no tab.
// HND-T70 s4 a hold that names no run still holds, and the words do not make up a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desk } from './hnd-desk-box.mjs';

const RUN = 'H-20261224-230000-abcd';
const RESTART = ['/api/accounts/restart-sessions', { dryRun: true }];

test('HND-T70 s1 s2 s4 both listeners refuse while the hold is there, and only then', async (t) => {
  const d = await desk(t, true); d.hold(`${RUN}\n`);
  for (const [where, post] of d.doors) for (const [path, body] of [['/api/accounts/beta/use', {}], RESTART]) {
    const r = await post(path, body); assert.deepEqual([r.status, r.error], [409, 'handover_open'], `${where} ${path}`);
    assert.ok(r.message.includes(RUN), r.message); assert.match(r.reason, /Handover tab/); assert.match(r.reason, /bin\/handover\.mjs status/);
  }
  d.hold('something else\n');
  for (const [where, post] of d.doors) { const r = await post(...RESTART); assert.equal(r.status, 409, where); assert.ok(!/\(unknown\)|H-\d/.test(r.message), r.message); }
  d.free(); for (const [where, post] of d.doors) assert.equal((await post(...RESTART)).status, 200, where);
});

// Δ 2026-12-25 (T-0247 rework 4, lead's ruling 6): was "with handover off a HOLD file changes nothing".
test('HND-T70 s3 with the Handover tab off both listeners refuse all the same', async (t) => {
  const d = await desk(t, false, { more: { handover: { send: true, park: true } } }); d.hold(`${RUN}\n`);
  for (const [where, post] of d.doors) for (const [path, body] of [['/api/accounts/beta/use', {}], RESTART]) { const r = await post(path, body); assert.deepEqual([r.status, r.error], [409, 'handover_open'], `${where} ${path}`); }
  d.free(); for (const [where, post] of d.doors) assert.equal((await post(...RESTART)).status, 200, where);
});
