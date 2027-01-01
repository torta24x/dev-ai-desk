// ACS-T46 [sev:high] Dev Desk T-0334: the setting accounts.only and the list of accounts.
// Owner words (2026-12-29, verbatim): "When it comes to account, what I've seen is there are multiple accounts, despite we only use 2, and when we create
// a new account, it creates a new ID as well. So we would rather have just 2 accounts switching back and forth"
// §1 no list: all names, the answers have the keys of before. §2 a list of a and b: exactly these two. §3 no file is moved, written or removed by the setting.
// §4 a hidden file that cannot be opened is no matter. §5 hidden = names only; a name put in the list is back and works. §6 a listed name with no sign-in has
// its row. §7 onlyOf: what is a list and what is refused. §8 currentName: only a mark that names a plain saved sign-in.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountsRoute } from '../src/accounts-api.mjs';
import * as A from '../src/accounts.mjs'; // as a namespace: a missing onlyOf fails its own test, not the file
import { codeOf, pair, tokenIn } from './helpers/accounts-two-box.mjs';

const KEYS = ['accessEndsAt', 'checkedAt', 'current', 'email', 'masked', 'plan', 'problem', 'signInEndsAt', 'slot', 'verified']; // the two dates: 2027-01-01 (T-0431)
const hide = (e) => { e.stranger('old', 'c'); e.stranger('before-desk-x', 'd'); return e; };
const live = (acc, isOwner) => accountsRoute({ method: 'GET', path: '/api/accounts/live', query: new URLSearchParams(), isOwner, accounts: acc, readBody: async () => ({}) }).then((r) => r.body);

test('ACS-T46 §1 with no list every name shows and the answers have the keys of before', async (t) => {
  const e = hide(await pair(t, { only: null })); assert.deepEqual(e.shown(), ['a', 'b', 'before-desk-x', 'old']);
  assert.deepEqual(Object.keys(await e.acc.liveNow()).sort(), KEYS); for (const isOwner of [true, false]) assert.deepEqual(Object.keys(await live(e.acc, isOwner)).sort(), KEYS);
});

test('ACS-T46 §2 with a list only its names show, in one order, whatever else the folder holds', async (t) => {
  const e = hide(await pair(t, { only: ['b', 'a'] })); assert.deepEqual(e.shown(), ['a', 'b']); assert.deepEqual(e.acc.list().map((a) => [a.active, a.signedIn, a.plan]), [[true, true, 'Max 20x'], [false, true, 'Max 20x']]);
  assert.deepEqual(e.acc.allNames(), ['a', 'b', 'before-desk-x', 'old']);
});

test('ACS-T46 §3 the setting moves, writes and removes nothing', async (t) => {
  const e = hide(await pair(t)); const before = e.picture(); const acc = e.open(); acc.list(); acc.allNames(); acc.currentName(); await acc.liveNow({ fresh: true });
  assert.equal(await codeOf(() => acc.startLogin('old')), 'not_listed'); assert.equal(await codeOf(() => accountsRoute({ method: 'POST', path: '/api/accounts/old/use', isOwner: true, accounts: acc })), 'not_listed');
  assert.equal(e.picture(), before);
});

test('ACS-T46 §4 a hidden file that cannot be opened stops neither the list nor the hidden names', { skip: process.getuid() === 0 && 'root opens every file' }, async (t) => {
  const e = hide(await pair(t)); for (const f of [e.slot('old'), e.metaFile('old')]) chmodSync(f, 0o000);
  const acc = e.open(); assert.deepEqual(e.shown(acc), ['a', 'b']); const l = await acc.liveNow(); assert.deepEqual([l.slot, l.hidden], ['a', ['before-desk-x', 'old']]);
});

test('ACS-T46 §5 hidden is names only, for an owner only; it is read at each look', async (t) => {
  const e = hide(await pair(t)); const l = await live(e.acc, true); assert.deepEqual(l.only, ['a', 'b']); assert.deepEqual(l.hidden, ['before-desk-x', 'old']); assert.deepEqual((await live(e.acc, false)).hidden, []);
  e.stranger('older', 'f'); assert.deepEqual((await e.acc.liveNow()).hidden, ['before-desk-x', 'old', 'older'], 'not kept from the look before');
});

test('ACS-T46 §5 a hidden name that is put in the list is back, with its sign-in', async (t) => {
  const e = hide(await pair(t)); const acc = e.open({ only: ['a', 'b', 'old'] }); assert.deepEqual(e.shown(acc), ['a', 'b', 'old']); assert.deepEqual((await acc.liveNow()).hidden, ['before-desk-x']);
  const r = await acc.useVerified('old'); assert.deepEqual([r.verified, tokenIn(e.live), e.current()], [true, 'tok-c-kept', 'old']);
});

test('ACS-T46 §6 a listed name with no sign-in has its row, and Sign in again makes it', async (t) => {
  const e = await pair(t, { only: ['a', 'b', 'c'] }); assert.deepEqual(e.acc.list()[2], { name: 'c', active: false, plan: null, email: null, addedAt: null, signedIn: false, accessEndsAt: null, signInEndsAt: null });
  e.mark('c\n'); assert.deepEqual([e.acc.list().map((a) => a.active), e.acc.currentName(), e.open({ only: ['c'] }).list()[0].active], [[false, false, false], null, false], 'a mark alone makes no name the live one'); e.mark('a\n');
  symlinkSync(e.slot('b'), e.slot('c')); assert.deepEqual(e.acc.list()[2], { name: 'c', active: false, plan: null, email: null, addedAt: null, signedIn: false, accessEndsAt: null, signInEndsAt: null }, 'a link is not read');
  renameSync(e.slot('c'), join(e.dir, 'link')); await e.press('c'); assert.deepEqual([e.shown(), e.acc.list()[2].signedIn], [['a', 'b', 'c'], true]);
});

test('ACS-T46 §7 onlyOf: absent is no list; a good list comes back as a new frozen one', () => {
  for (const c of [{}, { accounts: undefined }, { accounts: {} }, { accounts: { other: 1 } }]) assert.equal(A.onlyOf(c), null, JSON.stringify(c));
  const only = ['b', 'A_1-x']; const got = A.onlyOf({ accounts: { only } }); assert.deepEqual(got, only); assert.ok(got !== only && Object.isFrozen(got)); assert.deepEqual(A.onlyOf({ accounts: { only: ['x'.repeat(40)] } }), ['x'.repeat(40)]);
});

test('ACS-T46 §7 onlyOf: anything else is refused, and the words name the key', () => {
  const lists = ['a', 1, null, { 0: 'a' }, [], [''], ['a', 'a'], ['a', 'b c'], ['../a'], ['a.json'], ['x'.repeat(41)], [1], [null], ['a\n'], [['a']]];
  for (const accounts of [...lists.map((only) => ({ only })), null, 'a', ['a'], 3]) assert.throws(() => A.onlyOf({ accounts }), (e) => e.code === 'bad_config' && /config key accounts\.only must /.test(e.message), JSON.stringify(accounts));
});

test('ACS-T46 §8 currentName gives a mark that names a plain saved sign-in, hidden or not; else null', async (t) => {
  const e = hide(await pair(t)); symlinkSync(e.slot('b'), e.slot('tied'));
  for (const [mark, want] of [['a\n', 'a'], ['old\n', 'old'], ['gone\n', null], ['', null], ['../a\n', null], ['a b\n', null], ['tied\n', null]]) { e.mark(mark); assert.equal(e.acc.currentName(), want, JSON.stringify(mark)); }
});
