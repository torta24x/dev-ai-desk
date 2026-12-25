// HND-T68 [sev:critical] T-0247 part 4, fixes after the review. §1 a slot filed wrongly can be repaired, a new name cannot be filed wrongly;
// §2 an unconfirmed save never replaces a fresher sign-in, nor one that .current does not name; §3 held is asked again under the lock;
// §4 a finished sign-in outlives a busy lock; §5 no import circle; §6 old left-over sign-in copies go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lutimesSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { accountsRoute } from '../src/accounts-api.mjs';
import { procStat } from '../src/proc-stat.mjs';
import { HOUR, box, bytes, cred, outcome, tokenIn, until } from './hnd-t60-signin-box.mjs';

// b holds the sign-in and the ids of a, as an old sign-in with the wrong browser left it.
function fileWrongly(e) { for (const x of ['json', 'meta']) writeFileSync(join(e.slots, `b.${x}`), readFileSync(join(e.slots, `a.${x}`))); }
const holdLock = (e) => writeFileSync(e.lock, JSON.stringify({ pid: process.pid, start: procStat(process.pid)?.start, token: 'z' }));
const route = (e, path, body, held) => outcome(() => accountsRoute({ method: 'POST', path, query: new URLSearchParams(), isOwner: true, accounts: e.acc, restarter: null, readBody: async () => body, held }));

test('HND-T68 §1 a new name, or one without ids, never takes the sign-in of another saved account', async (t) => {
  const e = await box(t); let before = e.everything(); let o = await outcome(() => e.signIn('fresh', 'a/a'));
  assert.deepEqual([o.code, e.everything() === before], ['wrong_account', true]); assert.match(o.error.message, /already saved as a\b/);
  rmSync(join(e.slots, 'b.meta')); before = e.everything(); o = await outcome(() => e.signIn('b', 'a/a')); assert.deepEqual([o.code, e.everything() === before], ['wrong_account', true]);
});

test('HND-T68 §1 a slot that holds the account of another slot is repaired by the right sign-in, and only by that', async (t) => {
  const e = await box(t); fileWrongly(e); await e.signIn('c'); writeFileSync(join(e.slots, '.current'), 'b\n');
  const before = e.everything(); assert.equal((await outcome(() => e.signIn('b', 'c/c'))).code, 'wrong_account'); assert.equal(e.everything(), before); // c is saved too
  assert.equal((await outcome(() => e.signIn('b', 'b/none'))).code, 'wrong_account'); assert.equal(e.everything(), before);
  await e.signIn('b', 'b/b'); assert.deepEqual([tokenIn(e.slot('b')), tokenIn(e.slot('a')), e.current()], ['tok-b-new', 'tok-a-new', 'a']); // live is still a
  assert.equal(e.history('b').length, 1); assert.equal((await e.acc.useVerified('b')).verified, true);
});

test('HND-T68 §1 every other sign-in with other ids stays refused and names the way out; a kept before-desk slot is no owner', async (t) => {
  const e = await box(t); const o = await outcome(() => e.signIn('a', 'c/c')); assert.equal(o.code, 'wrong_account'); assert.match(o.error.reason, /use a new short name/);
  e.putLive(cred('tok-zed-1')); await e.acc.use('a'); assert.equal((await e.signIn('zed')).name, 'zed');
});

test('HND-T68 §2 an unconfirmed save does not replace a sign-in that differs and ends later', async (t) => {
  for (const [slotEnd, liveEnd, code, filed] of [[HOUR, -HOUR, 'live_older', false], [HOUR, 'soon', 'live_older', false], [-2 * HOUR, -HOUR, 'token_expired', true]]) {
    const e = await box(t); writeFileSync(e.slot('a'), cred('tok-a-1', { expiresAt: Date.now() + slotEnd })); const was = bytes(e.slot('a')), meta = JSON.stringify(e.meta('a'));
    e.putLive(cred('tok-a-2', { expiresAt: typeof liveEnd === 'number' ? Date.now() + liveEnd : liveEnd }));
    const r = await e.acc.saveLive({ expect: 'a', unverifiedOk: true }); assert.deepEqual([r.slot, r.verified, r.code], [filed ? 'a' : null, false, code]);
    if (!filed) assert.deepEqual([bytes(e.slot('a')), JSON.stringify(e.meta('a'))], [was, meta]);
  }
});

test('HND-T68 §2 an unconfirmed save is refused when .current names another slot', async (t) => {
  const e = await box(t); writeFileSync(e.slot('a'), cred('tok-a-1', { expiresAt: 5 })); e.putLive(cred('tok-a-2', { expiresAt: 9 })); const cur = join(e.slots, '.current');
  writeFileSync(cur, 'b\n'); const before = e.everything(); assert.deepEqual(await e.acc.saveLive({ expect: 'a', unverifiedOk: true }), { slot: null, verified: false, code: 'from_mismatch' });
  assert.equal(e.everything(), before); rmSync(cur); assert.equal((await e.acc.saveLive({ expect: 'a', unverifiedOk: true })).slot, 'a');
});

test('HND-T68 §3 a handover that opens while a press waits for the lock stops that press', async (t) => {
  const e = await box(t); const { id } = await e.acc.startLogin('a'); t.after(() => e.acc.cancelLogin(id)); const before = e.everything();
  for (const [path, body] of [['/api/accounts/b/use', {}], [`/api/accounts/login/${id}/code`, { code: 'a/a' }]]) {
    let run = null, asked = 0; holdLock(e); const work = route(e, path, body, () => { asked += 1; return run; });
    await until('first look', () => asked > 0); await new Promise((r) => setTimeout(r, 100)); run = 'R-7'; rmSync(e.lock);
    assert.equal((await work).code, 'handover_open', path); assert.equal(e.everything(), before, path);
  }
});

test('HND-T68 §3 a sign-in to the other account is finished during a handover', async (t) => {
  const e = await box(t); const { id } = await e.acc.startLogin('b'); t.after(() => e.acc.cancelLogin(id));
  const r = await route(e, `/api/accounts/login/${id}/code`, { code: 'b/b' }, () => 'R-7'); assert.deepEqual([r.answer?.status, r.answer?.body.name], [200, 'b']);
});

test('HND-T68 §4 a sign-in that met a busy lock is saved by the second try, without a new code', async (t) => {
  const e = await box(t); const acc = e.open({ lockWaitMs: 100 }); const { id } = await acc.startLogin('c'); t.after(() => acc.cancelLogin(id));
  holdLock(e); await assert.rejects(acc.finishLogin(id, 'c/c'), (x) => x.code === 'switch_busy'); assert.equal(existsSync(e.slot('c')), false); rmSync(e.lock);
  assert.equal((await acc.finishLogin(id, '')).name, 'c'); assert.equal(tokenIn(e.slot('c')), 'tok-c-new');
  await assert.rejects(acc.finishLogin(id, ''), (x) => x.code === 'no_login');
});

test('HND-T68 §5 the accounts module does not load the module that types into panes', () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(src('accounts.mjs'), /chat-pane|sessions\.mjs/); assert.doesNotMatch(src('proc-stat.mjs'), /from '\.\//);
});

test('HND-T68 §6 sign-in copies older than an hour that a killed switch left are removed on opening, nothing else', async (t) => {
  const e = await box(t); const old = new Date(Date.now() - HOUR - 60_000); const at = (d, n) => join(d, n); const left = `.tmp-${randomUUID()}`, young = `.tmp-${randomUUID()}`, link = `.tmp-${randomUUID()}`;
  const keep = [at(e.slots, '.tmp-notes'), at(e.slots, '.tmp.AbC123'), at(e.slots, `x${left}`), at(e.slots, `${left}.json`), at(e.dir, left)];
  for (const f of [at(e.slots, left), ...keep]) { writeFileSync(f, cred('tok-a')); utimesSync(f, old, old); }
  writeFileSync(at(e.slots, young), 'x'); symlinkSync(keep[0], at(e.slots, link)); lutimesSync(at(e.slots, link), old, old); e.open();
  assert.equal(existsSync(at(e.slots, left)), false); for (const f of [...keep, at(e.slots, young), at(e.slots, link)]) assert.equal(existsSync(f), true, f);
});
