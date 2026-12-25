// HND-T68 [sev:critical] T-0247 part 4, fixes after the review. §1 other ids are always refused, only an express replace files them, and .current follows the live sign-in;
// §2 an unconfirmed save never replaces a fresher sign-in, nor one that .current does not name; §3 held is asked again under the lock;
// §4 a finished sign-in outlives a busy lock; §5 no import circle; §6 old left-over sign-in copies go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lutimesSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { accountsRoute } from '../src/accounts-api.mjs';
import { procStat } from '../src/proc-stat.mjs';
import { HOUR, box, bytes, cred, other, outcome, tokenIn, until } from './hnd-t60-signin-box.mjs';

// b holds the sign-in and the ids of a, as an old sign-in with the wrong browser left it.
function fileWrongly(e) { for (const x of ['json', 'meta']) writeFileSync(join(e.slots, `b.${x}`), readFileSync(join(e.slots, `a.${x}`))); }
const holdLock = (e) => writeFileSync(e.lock, JSON.stringify({ pid: process.pid, start: procStat(process.pid)?.start, token: 'z' }));
const route = (e, path, body, held) => outcome(() => accountsRoute({ method: 'POST', path, query: new URLSearchParams(), isOwner: true, accounts: e.acc, restarter: null, readBody: async () => body, held }));

test('HND-T68 §1 a new name, or one without ids, never takes the sign-in of another saved account', async (t) => {
  const e = await box(t); let before = e.everything(); let o = await outcome(() => e.signIn('fresh', 'a/a'));
  assert.deepEqual([o.code, e.everything() === before], ['wrong_account', true]); assert.match(o.error.message, /the one saved as a\b/);
  rmSync(join(e.slots, 'b.meta')); before = e.everything(); o = await outcome(() => e.signIn('b', 'a/a')); assert.deepEqual([o.code, e.everything() === before], ['wrong_account', true]);
});

// The page: the first press is refused, the second one says replace, with the same sign-in.
async function start(t, e, name, code) {
  const { id } = await e.acc.startLogin(name); t.after(() => e.acc.cancelLogin(id));
  return { id, first: () => outcome(() => e.acc.finishLogin(id, code)), again: () => outcome(() => e.acc.finishLogin(id, '', { replace: true })) };
}
const setCurrent = (e, name) => writeFileSync(join(e.slots, '.current'), name + '\n');

test('HND-T68 §1 other ids are refused, also in a slot filed wrongly once, and the answer names the slot that has the account', async (t) => {
  const e = await box(t); fileWrongly(e); let before = e.everything();
  for (const [name, code, says] of [['b', 'b/b', /not b\b/], ['a', 'b/b', /not a\b/], ['a', 'c/c', /not a\b/]]) {
    const o = await outcome(() => e.signIn(name, code)); assert.equal(o.code, 'wrong_account', name + code); assert.match(o.error.message, says);
    assert.match(o.error.reason, /use a new short name/); assert.equal(e.everything(), before);
  }
  await e.signIn('c'); before = e.everything(); const o = await outcome(() => e.signIn('b', 'c/c')); assert.equal(o.code, 'wrong_account'); assert.match(o.error.message, /saved as c\b/);
  assert.equal(e.everything(), before);
});

test('HND-T68 §1 a kept before-desk slot does not stop a new name', async (t) => {
  const e = await box(t); e.putLive(cred('tok-zed-1')); await e.acc.use('a'); assert.equal((await e.signIn('zed')).name, 'zed');
});

test('HND-T68 §1 replace files the kept sign-in, the old copy goes to the history; .current follows who is live', async (t) => {
  for (const [what, live, was, current] of [['the old account', 'tok-a-live', 'b', 'a'], ['the new account', 'tok-b-live', 'c', 'b'], ['a third saved account', 'tok-c-live', 'b', 'c']]) {
    const e = await box(t); await e.signIn('c'); fileWrongly(e); setCurrent(e, was); e.putLive(cred(live)); const now = bytes(e.live), a = bytes(e.slot('a'));
    const s = await start(t, e, 'b', 'b/b'); assert.equal((await s.first()).code, 'wrong_account', what); const o = await s.again(); assert.equal(o.error, null, what);
    assert.deepEqual([tokenIn(e.slot('b')), e.history('b').map((f) => tokenIn(join(e.slots, f))), e.current(), bytes(e.live), bytes(e.slot('a'))], ['tok-b-new', ['tok-a-new'], current, now, a], what);
    assert.equal((await s.again()).code, 'no_login', what);
  }
});

test('HND-T68 §1 live is an account no slot has after the replace: it gets a slot of its own', async (t) => {
  const e = await box(t); e.putLive(cred('tok-a-live')); const s = await start(t, e, 'a', 'c/c'); await s.first(); assert.equal((await s.again()).error, null);
  assert.match(e.current(), /^before-desk-/); assert.deepEqual([tokenIn(e.slot(e.current())), tokenIn(e.slot('a'))], ['tok-a-live', 'tok-c-new']);
});

test('HND-T68 §1 who is live is not known: refused, nothing changed, and the same sign-in works later', async (t) => {
  const e = await box(t); fileWrongly(e); setCurrent(e, 'b'); const s = await start(t, e, 'b', 'b/b'); await s.first();
  for (const live of [cred('tok-down-1'), cred('tok-a-x', { expiresAt: 5 }), '{broken']) {
    e.putLive(live); const before = e.everything(); assert.equal((await s.again()).code, 'profile_unavailable'); assert.equal(e.everything(), before);
  }
  e.putLive(cred('tok-a-live')); const before = e.everything(); e.profile.hold(); e.profile.asked.length = 0; const work = s.again();
  await until('asked', () => e.profile.asked.length === 1);
  e.putLive(cred('tok-b-live')); const changed = e.everything(); e.profile.letGo(); assert.equal((await work).code, 'profile_unavailable'); assert.notEqual(changed, before);
  assert.equal(e.everything(), changed); // live changed meanwhile
  assert.equal((await s.again()).error, null); assert.equal(e.current(), 'b');
});

test('HND-T68 §1 killed while a replace ends: the owner does it again, and .current is right', async (t) => {
  for (const dieBefore of ['.current', 'b.meta']) {
    const e = await box(t); fileWrongly(e); setCurrent(e, 'a'); e.putLive(cred('tok-b-live')); // .current is wrong already: b is live
    const press = `const { id } = await acc.startLogin('b'); await acc.finishLogin(id, 'b/b').catch(() => {}); await acc.finishLogin(id, '', { replace: true });`;
    assert.equal((await other(t, e, press, { dieBefore }).end).signal, 'SIGKILL', dieBefore);
    const s = await start(t, e, 'b', 'b/b'); const first = await s.first(); if (first.refused) assert.equal((await s.again()).error, null, dieBefore);
    assert.deepEqual([e.current(), tokenIn(e.slot('b')), (await e.acc.probeSlot('b')).verified], ['b', 'tok-b-new', true], dieBefore);
  }
});

test('HND-T68 §1 a refused replace says to press the same button again, not to switch', async (t) => {
  const e = await box(t); const s = await start(t, e, 'a', 'c/c'); await s.first(); e.putLive(cred('tok-a-x', { expiresAt: 5 }));
  const o = await s.again(); assert.match(o.error.reason, /then press the same button again\.$/); assert.doesNotMatch(o.error.message + o.error.reason, /switch/);
});

test('HND-T68 §1 two swapped slots are put right one after the other', async (t) => {
  const e = await box(t); const a = ['json', 'meta'].map((x) => bytes(join(e.slots, `a.${x}`))); fileWrongly(e);
  const s0 = await start(t, e, 'a', 'b/b'); await s0.first(); assert.equal((await s0.again()).error, null);
  assert.deepEqual([tokenIn(e.slot('a')), tokenIn(e.slot('b')), e.current()], ['tok-b-new', 'tok-a-new', 'b']); assert.ok(a[0]);
  const s1 = await start(t, e, 'a', 'a/a'); assert.match((await s1.first()).error.message, /saved as b\b/); assert.equal((await s1.again()).error, null);
  const s2 = await start(t, e, 'b', 'b/b'); assert.equal((await s2.first()).code, 'wrong_account'); assert.equal((await s2.again()).error, null);
  assert.deepEqual([tokenIn(e.slot('a')), tokenIn(e.slot('b')), e.current()], ['tok-a-new', 'tok-b-new', 'a']); for (const n of ['a', 'b']) assert.equal((await e.acc.probeSlot(n)).verified, true, n);
});

test('HND-T68 §1 replace counts only after a refusal, only as true, and never for a new name or a sign-in without a name', async (t) => {
  const e = await box(t); const before = e.everything(); const { id } = await e.acc.startLogin('a'); t.after(() => e.acc.cancelLogin(id));
  assert.equal((await outcome(() => e.acc.finishLogin(id, 'c/c', { replace: true }))).code, 'wrong_account');
  assert.equal((await outcome(() => e.acc.finishLogin(id, '', { replace: 'yes' }))).code, 'wrong_account');
  const s = await start(t, e, 'fresh', 'a/a'); await s.first(); assert.equal((await s.again()).refused, true);
  const n = await start(t, e, 'a', 'a/none'); assert.equal((await n.first()).code, 'login_failed'); assert.equal((await n.again()).refused, true); assert.equal(e.everything(), before);
  const path = `/api/accounts/login/${id}/code`; assert.equal((await route(e, path, { code: '' }, () => null)).code, 'wrong_account');
  assert.equal((await route(e, path, { code: '', replace: true }, () => null)).answer?.status, 200);
  assert.equal(tokenIn(e.slot('a')), 'tok-c-new');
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
