// ACS-T58 [sev:critical] Dev Desk T-0431 part B: the desk is killed (kill -9) before each write of a renewal, and while the program runs. No sign-in is lost or doubled, no name is added, the next start ends it.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 7) a kill before each write and before the start of the program (S1 to S6, F2 to F6): one whole sign-in under the name, the old one in history once when the new one is there, no mark, no folder.
// §2 a kill after the program was started, before its mark has the pid: the program is found by its folder; a hanging one is ended when overdue; a kill while the program runs: the next start files it.
// §3 (acceptance 8) SIGTERM of the desk (stopLogins and sweepLogins) leaves the program, the mark and the folder alone.
// §4 a kill between F4 and F5 ends as renewed with ONE history copy, never superseded.
// Mutants that turn it red: the folder removed before F4 (§1, §4); S4 left out is held by ACS-T59; the copy removed before the slot is on disk (§1); the program ended by stopLogins (§3).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { bytes, json, tokenIn } from './helpers/accounts-two-box.mjs';
import { FILE_ONLY, HOUR, START_AND_FILE, aliveOf, clean, desk, ms, renewBox, until } from './helpers/renew-box.mjs';

const NEW = 'tok-b-r1', OLD = 'tok-b-slot';
function whole(e, before, at) {
  for (const f of readdirSync(e.slots).filter((x) => /\.json$|\.meta$|\.json\.prev-/.test(x))) assert.notEqual(json(join(e.slots, f)), null, `${at}: ${f} is whole`);
  assert.deepEqual([e.names(), e.shown(), e.lost(before)], [['a', 'b'], ['a', 'b'], []], at);
}
const snap = (e) => ({ live: bytes(e.live), current: e.current(), a: bytes(e.slot('a')) });

test('ACS-T58 §1 killed before each write and before the start of the program, then the next start', async (t) => {
  const { ev, spawnAt } = await clean(t); assert.ok(spawnAt > 0, `the program is started: ${ev}`); assert.ok(ev.length >= 8, `there are writes to kill before: ${ev}`); assert.ok(ev.length > spawnAt + 3, 'and writes of the filing after the start');
  for (let k = 1; k <= ev.length; k += 1) {
    const e = await renewBox(t); e.plan('slow:300'); const before = e.tokens(); const was = snap(e); const at = `killed before write ${k} of ${ev.length} (${ev[k - 1]})`;
    const first = await desk(t, e, START_AND_FILE, { die: k }).end; assert.equal(first.signal, 'SIGKILL', `${at}: ${first.text}`);
    const second = await desk(t, e, FILE_ONLY).end; assert.equal(second.lines.at(-1)?.done, true, `${at}: ${second.text}`); await e.noProgram();
    whole(e, before, at); assert.deepEqual(e.rfiles(), [], `${at}: nothing of the renewal is left`); assert.deepEqual(snap(e), was, `${at}: live, .current and a are as before`);
    const tok = tokenIn(e.slot('b')); if (k > spawnAt) { assert.equal(tok, NEW, `${at}: the program was started, so its sign-in is filed`); assert.deepEqual(e.past('b'), [OLD], `${at}: the old sign-in once`); } else { assert.equal(tok, OLD, `${at}: no program, no change`); assert.deepEqual(e.history('b'), [], at); }
    assert.equal((await e.acc.useVerified('b')).verified, true, `${at}: the name works`); assert.deepEqual(e.lost(before), [], at);
  }
});

test('ACS-T58 §2 killed after the start and before the mark has the pid: a hanging program is found and ended when overdue', async (t) => {
  const { spawnAt } = await clean(t); const e = await renewBox(t); e.plan('hang'); const before = e.tokens();
  const first = await desk(t, e, START_AND_FILE, { die: spawnAt + 1 }).end; assert.equal(first.signal, 'SIGKILL', first.text); await until('the program ran', () => e.seen() !== null); assert.equal(e.programs().length, 1, 'it lives on');
  assert.equal(e.rmark('b').pid, null, 'the mark has no pid yet'); const open = e.renewer(); assert.deepEqual(open.renewals().map((r) => [r.name, r.pids.length > 0]), [['b', true]], 'found by its folder or its environment');
  const late = await desk(t, e, `T.t += 200000; tell({ settle: await acc.settleRenewals({ wait: 0 }) });`).end; assert.deepEqual(late.lines.find((l) => l.settle)?.settle.map((x) => [x.name, x.code]), [['b', 'timeout']], late.text);
  await e.noProgram(); assert.deepEqual(e.rfiles(), []); assert.equal(tokenIn(e.slot('b')), OLD); assert.deepEqual(e.history('b'), []); assert.deepEqual(e.lost(before), []); assert.equal(e.renewMeta('b').fails, 1);
});

test('ACS-T58 §2 killed while the program runs: the next start waits for it and files it', async (t) => {
  const e = await renewBox(t); e.plan('slow:3000'); const before = e.tokens(); const run = desk(t, e, `tell({ start: await acc.startRenewal('b') }); setInterval(() => {}, 1e6); await new Promise(() => {});`);
  await run.saw('start'); const pid = e.rmark('b').pid; assert.ok(pid > 0, 'the mark has the pid'); run.child.kill('SIGKILL'); await run.end; assert.ok(aliveOf(pid), 'the program was not stopped with the desk');
  const next = await desk(t, e, FILE_ONLY).end; assert.deepEqual(next.lines.find((l) => l.settle)?.settle.map((x) => [x.name, x.code]), [['b', 'renewed']], next.text);
  assert.equal(tokenIn(e.slot('b')), NEW); assert.deepEqual(e.past('b'), [OLD]); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.lost(before), []);
});

test('ACS-T58 §3 SIGTERM of the desk leaves the program, its mark and its folder; stopLogins and sweepLogins leave .renew alone', async (t) => {
  const e = await renewBox(t); e.plan('hang'); const run = desk(t, e, `process.on('SIGTERM', () => { acc.stopLogins(); acc.sweepLogins(); process.exit(0); }); tell({ start: await acc.startRenewal('b') }); setInterval(() => {}, 1e6); await new Promise(() => {});`);
  await run.saw('start'); await until('the program ran', () => e.seen() !== null); const pid = e.programs()[0]; const mark = JSON.stringify(e.rmark('b')); const files = e.rfiles().sort();
  run.child.kill('SIGTERM'); const end = await run.end; assert.equal(end.status, 0, end.text); assert.ok(aliveOf(pid), 'the program lives');
  assert.equal(JSON.stringify(e.rmark('b')), mark); assert.deepEqual(e.rfiles().sort(), files, 'the folder and the mark stay');
  const other = e.renewer(); other.stopLogins(); assert.deepEqual(other.sweepLogins(), { removed: 0, failed: 0 }); assert.ok(aliveOf(pid)); assert.deepEqual(e.rfiles().sort(), files); process.kill(pid, 'SIGKILL');
});

test('ACS-T58 §4 killed between F4 and F5 the renewal ends as renewed with one history copy, not as superseded', async (t) => {
  const { ev } = await clean(t, 'ok'); const f4 = ev.map((x, i) => [x, i]).filter(([x]) => x === 'renameSync').at(-1)[1] + 1; assert.ok(f4 < ev.length, `a removal follows the last rename: ${ev}`);
  const e = await renewBox(t); e.plan('ok'); const before = e.tokens(); const first = await desk(t, e, START_AND_FILE, { die: f4 + 1 }).end; assert.equal(first.signal, 'SIGKILL', first.text);
  assert.equal(tokenIn(e.slot('b')), NEW, 'F4 was done'); assert.ok(e.rfiles().length > 0, 'the folder or the mark is still there');
  const next = await desk(t, e, FILE_ONLY).end; assert.equal(next.lines.at(-1)?.done, true, next.text); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.past('b'), [OLD], 'one copy of the old sign-in, none of the new one');
  assert.equal(readdirSync(e.slots).filter((f) => /^b\.json\.prev-/.test(f)).length, 1); assert.deepEqual(e.lost(before), []); assert.ok(ms(e.renewMeta('b').lastOkAt) > Date.now() - HOUR);
});
