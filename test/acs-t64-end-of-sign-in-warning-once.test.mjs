// ACS-T64 [sev:high] Dev Desk T-0431 part B: the end of a sign-in, a stop after 3 failures and another account each give one notice line, once, with no token in it.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 12) a sign-in that ends within warnDays: one notice line at the first tick, none at the next ticks, renew.told holds the finding; a new sign-in clears it, and a new end date warns again.
// §2 stopped after 3 failures: one line. §3 another account: one line. (The line of the setting noticeFile is not tested: C7 does not say where it is written; asked of the lead.)
// Mutants that turn it red: told not kept (§1 second tick); the key without the end date (§1 new end); notice on every failure instead of the third (§2).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOUR, MIN, need, renewBox } from './helpers/renew-box.mjs';

const setup = async (t, over = {}, more = {}) => {
  const e = await renewBox(t); const notes = [], logs = []; const acc = e.renewer(over); const tick = need('openRenewer')({ accounts: acc, cfg: e.cfg(over), log: (l) => logs.push(l), notice: (l) => notes.push(l), now: e.now, every: () => ({ unref() {} }) });
  const cycle = async () => { await tick.tick(); await e.noProgram(); await tick.tick(); };
  return { e, acc, tick, notes, logs, cycle, ...more };
};
const near = (days) => Date.now() + days * DAY;

test('ACS-T64 §1 a sign-in that ends in 5 days: one line, not again, cleared by a new sign-in, again for a new end', async (t) => {
  const { e, acc, tick, notes, cycle } = await setup(t); e.save('b', 'tok-b-slot', { refreshTokenExpiresAt: near(5) }); await cycle(); assert.equal(notes.length, 1, notes.join('|')); assert.match(notes[0], /\bb\b/); assert.doesNotMatch(notes[0], /tok-|ref-/);
  assert.ok(e.renewMeta('b').told, 'the finding is kept'); const row = acc.list().find((r) => r.name === 'b'); assert.ok(Date.parse(row.signInEndsAt) < Date.now() + 10 * DAY, 'the row holds the end the page needs');
  e.clock.t += 5 * HOUR; await cycle(); await tick.tick(); await tick.tick(); assert.equal(notes.length, 1, 'not again at the next tick, also after another renewal');
  await e.press('b', 'b/b/n2'); assert.ok(!e.renewMeta('b')?.told, 'a new sign-in clears it'); e.save('b', 'tok-b-n2', { refreshTokenExpiresAt: near(3) }); e.clock.t += 5 * HOUR; await cycle(); assert.equal(notes.length, 2, 'the new end warns again');
  e.clock.t += 5 * HOUR; await cycle(); assert.equal(notes.length, 2);
});

test('ACS-T64 §1 a sign-in that ends in 30 days: no line', async (t) => {
  const { e, notes, cycle } = await setup(t); e.save('b', 'tok-b-slot', { refreshTokenExpiresAt: near(30) }); await cycle(); e.clock.t += 5 * HOUR; await cycle(); assert.deepEqual(notes, []); assert.ok(!e.renewMeta('b').told);
});

test('ACS-T64 §2 stopped after 3 failures: one line at the third, none before, none after', async (t) => {
  const { e, notes, cycle } = await setup(t); e.plan('refuse'); await cycle(); e.clock.t += 16 * MIN; await cycle(); assert.deepEqual(notes, [], 'two failures say nothing'); e.clock.t += 31 * MIN; await cycle(); assert.equal(e.renewMeta('b').stopped, 'failed');
  assert.equal(notes.length, 1, notes.join('|')); assert.match(notes[0], /\bb\b/); e.clock.t += 24 * HOUR; await cycle(); await cycle(); assert.equal(notes.length, 1);
});

test('ACS-T64 §3 another account: one line, once', async (t) => {
  const { e, notes, cycle } = await setup(t); e.plan('other'); await cycle(); assert.equal(e.renewMeta('b').stopped, 'other_account'); assert.equal(notes.length, 1, notes.join('|')); assert.match(notes[0], /\bb\b/); assert.doesNotMatch(notes[0], /tok-|ref-|uuid/);
  e.clock.t += 24 * HOUR; await cycle(); assert.equal(notes.length, 1);
});
