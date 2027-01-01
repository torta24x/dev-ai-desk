// ACS-T55 [sev:high] Dev Desk T-0431: the desk reads when each saved sign-in ends, and says only the date.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 the list, the live account and the look at a slot give both dates. §2 milliseconds, seconds and digits as text are one date. §3 a missing or odd value is null, and nothing fails.
// §4 the live dates are those of the file of now, not of the answer kept from before. §5 no token and no address in any answer; nothing is written.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountsRoute } from '../src/accounts-api.mjs';
import { cred, pair } from './helpers/accounts-two-box.mjs';

const ACCESS = Date.now() + 5 * 3_600_000, END = Date.parse('2031-01-28T12:00:00.000Z'), iso = (ms) => new Date(ms).toISOString();
const live = (acc, isOwner) => accountsRoute({ method: 'GET', path: '/api/accounts/live', query: new URLSearchParams(), isOwner, accounts: acc, readBody: async () => ({}) }).then((r) => r.body);
const rowOf = (e, name) => e.acc.list().find((a) => a.name === name);
const dates = (o) => [o.accessEndsAt, o.signInEndsAt];

test('ACS-T55 §1 the list, the live account and the look at a slot give the dates', async (t) => {
  const e = await pair(t); e.save('b', 'tok-b-slot', { expiresAt: ACCESS, refreshTokenExpiresAt: END }); e.putLive(cred('tok-a-live', { expiresAt: ACCESS + 1000, refreshTokenExpiresAt: END + 1000 }));
  assert.deepEqual(dates(rowOf(e, 'b')), [iso(ACCESS), iso(END)]);
  for (const isOwner of [true, false]) assert.deepEqual(dates(await live(e.acc, isOwner)), [iso(ACCESS + 1000), iso(END + 1000)]);
  const p = await e.acc.probeSlot('b'); assert.deepEqual([p.verified, p.signInEndsAt], [true, iso(END)]);
  e.save('b', 'tok-b-slot', { expiresAt: Date.now() - 1000, refreshTokenExpiresAt: END }); const over = await e.acc.probeSlot('b'); assert.deepEqual([over.verified, over.code, over.signInEndsAt], [false, 'token_expired', iso(END)]);
  e.save('b', 'tok-down-x', { refreshTokenExpiresAt: END }); assert.deepEqual([(await e.acc.probeSlot('b')).code, (await e.acc.probeSlot('b')).signInEndsAt], ['profile_failed', iso(END)]);
  e.save('b', 'tok-c-slot', { refreshTokenExpiresAt: END }); assert.deepEqual([(await e.acc.probeSlot('b')).code, (await e.acc.probeSlot('b')).signInEndsAt], ['mismatch', iso(END)]);
  assert.equal((await e.acc.probeSlot('nobody')).signInEndsAt, null);
});

test('ACS-T55 §2 milliseconds, seconds and digits as text give the same date', async (t) => {
  const e = await pair(t); for (const v of [END, END / 1000, String(END), String(END / 1000)]) { e.save('b', 'tok-b-slot', { refreshTokenExpiresAt: v }); assert.equal(rowOf(e, 'b').signInEndsAt, iso(END), JSON.stringify(v)); }
});

test('ACS-T55 §3 a missing or odd value is null and nothing fails', async (t) => {
  const e = await pair(t); for (const v of [undefined, null, 0, -5, '', 'soon', '12x', {}, [], true, 1e300, '9'.repeat(40)]) { e.save('b', 'tok-b-slot', { refreshTokenExpiresAt: v }); assert.equal(rowOf(e, 'b').signInEndsAt, null, JSON.stringify(v)); assert.deepEqual([(await e.acc.probeSlot('b')).verified, (await e.acc.probeSlot('b')).signInEndsAt], [true, null]); }
  e.putLive('not json'); assert.deepEqual(dates(await live(e.acc, true)), [null, null]);
  const c = await pair(t, { only: ['a', 'b', 'c'] }); assert.deepEqual(dates(rowOf(c, 'c')), [null, null]); assert.equal(rowOf(c, 'c').signedIn, false);
});

test('ACS-T55 §4 the live dates follow the file, also while the name of the account is kept from before', async (t) => {
  const e = await pair(t); e.putLive(cred('tok-a-live', { expiresAt: ACCESS, refreshTokenExpiresAt: END })); await e.acc.liveNow(); const n = e.profile.asked.length;
  e.putLive(cred('tok-a-live', { expiresAt: ACCESS, refreshTokenExpiresAt: END + 86_400_000 })); assert.equal((await e.acc.liveNow()).signInEndsAt, iso(END + 86_400_000)); assert.equal(e.profile.asked.length, n, 'nobody was asked again');
});

test('ACS-T55 §5 no token and no address in an answer, and nothing is written', async (t) => {
  const e = await pair(t); e.save('b', 'tok-b-slot', { refreshTokenExpiresAt: END }); const before = e.picture();
  const said = JSON.stringify([e.acc.list(), await live(e.acc, false), await e.acc.probeSlot('b'), await e.acc.probeSlot('nobody')]); assert.doesNotMatch(said, /tok-|ref-|[\w.+-]@|accessToken|refreshToken|claudeAiOauth/); assert.equal(e.picture(), before);
});
