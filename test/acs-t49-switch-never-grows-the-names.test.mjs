// ACS-T49 [sev:critical] Dev Desk T-0334: switching back and forth never makes a name that a person sees, and loses no sign-in.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time."
// §1 ten switches with a refresh in between. §2 a live account that no name has is kept, hidden, and the answer says where. §3 the same unreadable live file is
// kept once. §4 a listed and a hidden name hold one account: the listed one gets the live sign-in. §5 a hidden name never blocks a sign-in to a listed one.
// §6 nobody can say who is live, or Claude refreshes the file while Anthropic is asked: nothing changes. §7 a hidden account that is live is filed under its own name. §8 two switches at once. §9 (T-0431 part B) each switch writes when the account that left the live place left it, with no renewal on.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { bytes, codeOf, cred, json, pair, tokenHash, tokenIn } from './helpers/accounts-two-box.mjs';
import { other, until } from './hnd-t60-signin-box.mjs';

test('ACS-T49 §1 a to b to a, ten times, Claude refreshes in between: two names, and the last tokens of each', async (t) => {
  const e = await pair(t); let here = 'a'; const last = { a: 'tok-a-live', b: 'tok-b-slot' };
  for (let i = 0; i < 10; i += 1) { const to = here === 'a' ? 'b' : 'a'; const r = await e.acc.useVerified(to); assert.equal(r.verified, true); assert.equal('kept' in r, false, 'nothing was put aside'); assert.deepEqual([tokenIn(e.live), tokenIn(e.slot(here)), e.current()], [last[to], last[here], to]); here = to; last[to] = `tok-${to}-r${i}`; e.putLive(cred(last[to])); }
  assert.deepEqual([e.names(), e.shown()], [['a', 'b'], ['a', 'b']]);
});

test('ACS-T49 §2 an account that no name has is live: the switch works, its sign-in is kept, the list shows two', async (t) => {
  const e = await pair(t); const zed = cred('tok-zed-hand'); e.putLive(zed); const r = await e.acc.useVerified('b'); const [kept, ...more] = e.kept();
  assert.deepEqual([more, r.kept, bytes(e.slot(kept)), e.shown(), tokenIn(e.live)], [[], kept, zed, ['a', 'b'], 'tok-b-slot']); assert.deepEqual((await e.acc.liveNow()).hidden, [kept]);
  e.putLive(cred('tok-zed-again')); assert.equal((await e.acc.useVerified('a')).kept, kept, 'it has its place now'); assert.deepEqual(e.kept(), [kept]); assert.equal(tokenIn(e.slot(kept)), 'tok-zed-again');
});

test('ACS-T49 §3 the same unreadable live file at three switches is kept once; other bytes once more', async (t) => {
  const e = await pair(t); const said = []; for (const [text, to] of [['{"half', 'b'], ['{"half', 'a'], ['{"half', 'b'], ['', 'a'], ['{"half', 'b'], ['{"half', 'a']]) { e.putLive(text); said.push((await e.acc.useVerified(to)).kept); assert.equal(bytes(e.slot(said.at(-1))), text); }
  const [x, , , y] = said; assert.deepEqual([said, x !== y], [[x, x, x, y, x, x], true]); assert.deepEqual(e.kept(), [x, y].sort()); assert.deepEqual(e.shown(), ['a', 'b']); assert.deepEqual(['a', 'b'].map((n) => tokenIn(e.slot(n))), ['tok-a-slot', 'tok-b-slot']);
});

test('ACS-T49 §4 one account under a listed and a hidden name: the listed name gets the live sign-in, whatever the mark says', async (t) => {
  for (const mark of ['', 'aa\n', 'm\n', 'b\n']) for (const only of [['m', 'b'], ['zz', 'b']]) {
    const m = only[0]; const e = await pair(t, { only }); e.copyOf('a', m, 'tok-a-m1'); e.copyOf('a', 'aa', 'tok-a-aa'); for (const f of [e.slot('a'), e.metaFile('a')]) rmSync(f); e.mark(mark); const twin = bytes(e.slot('aa'));
    assert.equal((await e.acc.liveNow()).slot, m, `${m}, mark ${mark}`); const r = await e.acc.useVerified('b'); assert.equal('kept' in r, false); assert.deepEqual([tokenIn(e.slot(m)), bytes(e.slot('aa')) === twin, e.kept()], ['tok-a-live', true, []], `${m}, mark ${mark}`); await e.acc.useVerified(m); assert.equal(tokenIn(e.live), 'tok-a-live');
  }
});
test('ACS-T49 §4 with no list the mark decides, as before', async (t) => {
  const e = await pair(t, { only: null }); e.copyOf('a', 'm', 'tok-a-m1'); e.mark('m\n'); await e.acc.useVerified('b'); assert.deepEqual([tokenIn(e.slot('m')), tokenIn(e.slot('a'))], ['tok-a-live', 'tok-a-slot']);
});

test('ACS-T49 §5 a hidden name of the same account does not block a sign-in to a listed name; a listed one does', async (t) => {
  const e = await pair(t, { only: ['a', 'b', 'c'] }); e.stranger('old', 'c'); assert.equal((await e.press('c')).name, 'c'); assert.deepEqual([e.shown(), tokenIn(e.slot('old'))], [['a', 'b', 'c'], 'tok-c-kept']);
  const f = await pair(t, { only: ['a', 'b', 'c'] }); assert.equal(await codeOf(() => f.press('c', 'b/b')), 'wrong_account'); assert.deepEqual(f.names(), ['a', 'b']);
});

test('ACS-T49 §6 nobody can say whose the live sign-in is, or it is refreshed meanwhile: refused, nothing changes', async (t) => {
  for (const live of [cred('tok-down-1'), cred('dead-token'), cred('tok-a-live', { expiresAt: 1 })]) { const e = await pair(t); e.putLive(live); const before = e.everything(); assert.equal(await codeOf(() => e.acc.useVerified('b')), 'profile_unavailable'); assert.equal(e.everything(), before); }
  const e = await pair(t); const before = e.all(); e.profile.hold(); const p = codeOf(() => e.acc.use('b')); await until('Anthropic is asked', () => e.profile.asked.length === 1); e.putLive(cred('tok-a-refreshed')); e.profile.letGo();
  assert.equal(await p, 'profile_unavailable'); assert.deepEqual([e.all() === before, tokenIn(e.live)], [true, 'tok-a-refreshed']); await e.acc.useVerified('b'); assert.equal(tokenIn(e.slot('a')), 'tok-a-refreshed', 'the second press files the refreshed one');
});

test('ACS-T49 §7 a hidden account is live: a switch to a listed name works, and the hidden name gets its sign-in', async (t) => {
  const e = await pair(t); e.stranger('old', 'c'); e.putLive(cred('tok-c-newer')); e.mark('old\n'); const r = await e.acc.useVerified('a'); assert.equal(r.verified, true); assert.deepEqual([tokenIn(e.slot('old')), tokenIn(e.live), e.current(), e.shown(), e.kept()], ['tok-c-newer', 'tok-a-slot', 'a', ['a', 'b'], []]);
});

test('ACS-T49 §8 two switches at once from two processes, five times: one of them is the last, no token is lost, two names', async (t) => {
  const e = await pair(t); e.stranger('old', 'c'); for (let i = 0; i < 5; i += 1) {
    const fresh = `tok-${/^tok-([a-z]+)/.exec(tokenIn(e.live))[1]}-two${i}`; e.putLive(cred(fresh)); const before = new Set([fresh, tokenIn(e.slot('a')), tokenIn(e.slot('b'))]);
    const [x, y] = await Promise.all(['a', 'b'].map((n) => other(t, e, `tell(await acc.use('${n}'))`).end)); for (const r of [x, y]) assert.equal(r.lines.at(-1)?.done, true, r.text);
    const now = e.current(); assert.ok(['a', 'b'].includes(now)); assert.equal(bytes(e.live), bytes(e.slot(now))); assert.deepEqual([e.shown(), e.kept(), e.lost(before), e.litter()], [['a', 'b'], [], [], []]); for (const n of ['a', 'b']) assert.match(tokenIn(e.slot(n)), new RegExp(`^tok-${n}-`));
  }
  writeFileSync(e.live, bytes(e.live)); assert.ok(json(e.live));
});

// 2027-01-01 (T-0431 part B): renew.leftLiveAt is written by each switch of an opener that has no renewal, and the rest of the meta is not lost.
test('ACS-T49 §9 each switch says when the account that left the live place left it', async (t) => {
  const e = await pair(t); const before = e.meta('a'); const t0 = Date.now(); await e.acc.useVerified('b'); const left = e.meta('a').renew?.leftLiveAt; const at = typeof left === 'number' ? left : Date.parse(left);
  assert.ok(at >= t0 - 2000 && at <= Date.now() + 2000, `a left at ${left}`); assert.deepEqual([e.meta('a').ids, e.meta('a').token], [before.ids, tokenHash('tok-a-live')], 'the other facts stay, and the token is the one that was live'); assert.equal(e.meta('b').renew?.leftLiveAt ?? null, null);
  await e.acc.useVerified('a'); assert.ok(e.meta('b').renew?.leftLiveAt); assert.deepEqual(e.names(), ['a', 'b']); assert.deepEqual(e.lost(e.tokens()), []);
});
