// HND-T65 [sev:critical] T-0247 part 4. The desk and the engine are two processes: one switch at a time, a dead holder does not block, a living one does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { box, bytes, cred, other, outcome, sleep, tokenIn, until } from './hnd-t60-signin-box.mjs';

const whole = (e, what) => {
  const cur = e.current(); assert.ok(['a', 'b'].includes(cur), what);
  assert.equal(bytes(e.live), bytes(e.slot(cur)), `${what}: the record names what is live`);
  assert.deepEqual(['a', 'b'].map((n) => tokenIn(e.slot(n)).startsWith(`tok-${n}`)), [true, true], `${what}: each slot holds its own account`);
  assert.deepEqual([e.names(), e.litter()], [['a', 'b'], []], what);
};
// A process that is in the middle of a switch: it has asked Anthropic and waits for the answer.
async function inTheMiddle(t, e, body = `await acc.use('b');`) { e.profile.hold(); const p = other(t, e, body, { options: { profileTimeoutMs: 120_000 } });
      await until('the first process asks', () => e.profile.asked.length === 1); return p; }

test('HND-T65 two processes that switch at the same time, many times, end in a whole state', async (t) => {
  const e = await box(t); const loop = (x, y) => `for (let i = 0; i < 6; i += 1) { await acc.use(i % 2 ? '${x}' : '${y}'); }`;
  const ends = await Promise.all([other(t, e, loop('a', 'b')).end, other(t, e, loop('b', 'a')).end]);
  for (const end of ends) assert.equal(end.lines.at(-1)?.done, true, end.text);
  whole(e, 'after 12 switches');
});

test('HND-T65 while a living process switches, a second one does not even begin, however old the lock looks', async (t) => {
  const e = await box(t); const live = bytes(e.live); const first = await inTheMiddle(t, e);
  assert.equal(existsSync(e.lock), true, 'the lock is a file both can see'); const text = readFileSync(e.lock, 'utf8');
  const old = new Date(Date.now() - 86_400_000); utimesSync(e.lock, old, old);
  const works = [`await acc.use('b');`, `tell(await acc.saveLive({ expect: 'a' }));`].map((b) => other(t, e, b));
  await sleep(3000);
  assert.deepEqual([e.profile.asked.length, bytes(e.live) === live, readFileSync(e.lock, 'utf8') === text], [1, true, true]);
  e.profile.letGo(); const end = await first.end; assert.equal(end.lines.at(-1)?.done, true, end.text);
  for (const w of works) await w.end; // each waited its turn or refused; both are whole
  whole(e, 'after the wait');
});

test('HND-T65 two openers in one process take turns too', async (t) => {
  const e = await box(t); const two = e.open(); e.profile.hold();
  const first = outcome(() => e.acc.use('b')); await until('the first asks', () => e.profile.asked.length === 1);
  const second = outcome(() => two.use('a')); await sleep(800); assert.equal(e.profile.asked.length, 1);
  e.profile.letGo(); await first; await second; whole(e, 'two openers');
});

test('HND-T65 the lock of a killed process is taken over', async (t) => {
  const e = await box(t); const p = await inTheMiddle(t, e); p.child.kill('SIGKILL'); await p.end;
  assert.equal(existsSync(e.lock), true, 'the dead process left its lock'); e.profile.letGo();
  await e.acc.use('b'); whole(e, 'after a dead holder'); assert.equal(e.current(), 'b');
});

test('HND-T65 the number of a dead process, now used by another one, does not keep the lock', async (t) => {
  const e = await box(t); const p = await inTheMiddle(t, e); const pid = p.child.pid; p.child.kill('SIGKILL'); await p.end; e.profile.letGo();
  const left = readFileSync(e.lock, 'utf8'); assert.match(left, new RegExp(`\\b${pid}\\b`)); writeFileSync(e.lock, left.replace(new RegExp(`\\b${pid}\\b`), String(process.ppid)));
  await e.acc.use('b'); assert.equal(e.current(), 'b');
});

test('HND-T65 an old empty or broken lock file does not block for ever', async (t) => {
  for (const text of ['', '{"pid":', 'nonsense']) {
    const e = await box(t); writeFileSync(e.lock, text); const old = new Date(Date.now() - 3_600_000); utimesSync(e.lock, old, old);
    await e.acc.use('b'); assert.equal(e.current(), 'b', JSON.stringify(text));
  }
});

test('HND-T65 three that find a dead lock together: still one at a time', async (t) => {
  const e = await box(t); const p = await inTheMiddle(t, e); p.child.kill('SIGKILL'); await p.end; e.profile.asked.length = 0; // the server still holds its answers
  const all = [0, 1, 2].map(() => other(t, e, `await acc.use('b');`, { options: { profileTimeoutMs: 120_000 } }));
  await until('one of them asks', () => e.profile.asked.length >= 1); await sleep(2500);
  assert.equal(e.profile.asked.length, 1); e.profile.letGo(); for (const x of all) await x.end; whole(e, 'after three');
});

test('HND-T65 a refused switch gives the lock back', async (t) => {
  const e = await box(t); e.putLive(cred('tok-down-1')); assert.equal((await outcome(() => e.acc.use('b'))).code, 'profile_unavailable');
  assert.equal(existsSync(e.lock), false); e.putLive(cred('tok-a-back')); await e.open().use('b'); whole(e, 'after a refusal');
});

test('HND-T65 signing in again waits for a switch in another process', async (t) => {
  const e = await box(t); writeFileSync(e.slot('b'), cred('tok-b-older')); const first = await inTheMiddle(t, e); const b = bytes(e.slot('b'));
  const work = outcome(() => e.signIn('b')); await sleep(2500); assert.equal(bytes(e.slot('b')), b, 'not written during the switch');
  e.profile.letGo(); await first.end; assert.equal((await work).refused, false);
  assert.deepEqual([tokenIn(e.slot('b')), tokenIn(e.live), existsSync(e.lock)], ['tok-b-new', 'tok-b-older', false]);
});

test('HND-T65 the wait has an end: it says switch_busy and nothing is changed', async (t) => {
  const e = await box(t); const first = await inTheMiddle(t, e); const before = e.everything(); const short = e.open({ lockWaitMs: 300 });
  for (const work of [() => short.use('b'), () => short.useVerified('b'), () => short.saveLive({ expect: 'a', unverifiedOk: true })]) assert.equal((await outcome(work)).code, 'switch_busy');
  assert.deepEqual([e.everything() === before, e.profile.asked.length, existsSync(e.lock)], [true, 1, true]);
  e.profile.letGo(); await first.end; whole(e, 'after busy answers');
});
