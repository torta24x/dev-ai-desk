// ACS-T50 [sev:critical] Dev Desk T-0334: "Sign in again" renews the account of that row, also the one in use; an older sign-in never comes back.
// Owner words (2026-12-29, verbatim): "when we create a new account, it creates a new ID as well. So we would rather have just 2 accounts switching back and forth"
// §1 a row that is not live. §2 the live row. §3 its live sign-in has expired. §4 Anthropic refuses it (401), or the live file holds no token. §5 trouble on the way:
// nothing is written, the same sign-in is saved at the second press. §6 cannot ask, and nothing says that it is this row. §7 a later refresh by Claude wins.
// §8 the browser is signed in to the other account. §9 the other account is live. §10 a handover is open. §11 what the route passes on. §12-§15 saved without
// "use now": a later switch does not put the older one back, a refreshed one still wins, and a save by a handover is as before. §16 the switch after the save
// is refused. §20 a new sign-in takes the place of the one it names, but not of one that is being saved. §17 Replace and use now. §18 two presses at once. §19 the accounts are busy, or the live file is not a plain file.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { accountsRoute } from '../src/accounts-api.mjs';
import { accountOf, bytes, codeOf, cred, pair, profileThat, tokenIn } from './helpers/accounts-two-box.mjs';
import { other, until } from './hnd-t60-signin-box.mjs';

const NOW = { useNow: true }; const DONE = { done: true, kept: null };
// The live account is renewed: the new sign-in N is live and saved, the mark says so, two names, and no older token is lost.
function renewed(e, name, before, { tok = `tok-${name}-new` } = {}) {
  assert.deepEqual([tokenIn(e.live), tokenIn(e.slot(name)), e.current(), e.shown()], [tok, tok, name, ['a', 'b']]); assert.equal(bytes(e.live), bytes(e.slot(name))); assert.equal(e.acc.liveIs(name), true); assert.deepEqual([e.lost(before), e.litter()], [[], []]); assert.equal(statSync(e.live).mode & 0o777, 0o600);
}

test('ACS-T50 §1 a row that is not live, not "use now": saved, one copy of the old one, the live file as it was', async (t) => {
  const e = await pair(t); const live = bytes(e.live); const r = await e.press('b'); assert.deepEqual([r.name, 'use' in r], ['b', false]); assert.deepEqual([tokenIn(e.slot('b')), e.past('b'), bytes(e.live) === live, e.current(), e.names()], ['tok-b-new', ['tok-b-slot'], true, 'a', ['a', 'b']]); assert.deepEqual(e.profile.asked, []);
});

test('ACS-T50 §2 the live row: the new sign-in is live at once, both older ones are in the history', async (t) => {
  const e = await pair(t); const before = e.tokens(); const r = await e.press('a', 'a/a', NOW); assert.deepEqual(r.use, DONE); assert.equal(r.name, 'a'); renewed(e, 'a', before); assert.deepEqual([e.past('a'), e.kept(), e.profile.asked], [['tok-a-live', 'tok-a-slot'], [], ['tok-a-live']]);
  const m = e.meta('a'); assert.ok(m.ids.length > 0); assert.equal(m.plan, 'Max 20x'); assert.equal((await e.acc.useVerified('a')).verified, true); assert.equal(tokenIn(e.live), 'tok-a-new'); await e.acc.useVerified('b'); await e.acc.useVerified('a'); assert.equal(tokenIn(e.live), 'tok-a-new', 'it stays after a switch there and back');
});
test('ACS-T50 §2 the live file is what was saved: one copy is enough; a wrong mark is set right', async (t) => {
  const e = await pair(t); e.putLive(bytes(e.slot('a'))); e.mark('b\n'); const before = e.tokens(); assert.deepEqual((await e.press('a', 'a/a', NOW)).use, DONE); renewed(e, 'a', before); assert.deepEqual(e.past('a'), ['tok-a-slot']); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot');
});
test('ACS-T50 §2 nobody is signed in: the new sign-in is saved and live', async (t) => { const e = await pair(t); rmSync(e.live); const before = e.tokens(); assert.deepEqual((await e.press('b', 'b/b', NOW)).use, DONE); renewed(e, 'b', before); assert.deepEqual(e.profile.asked, []); });

const SILENT = { 'expired': cred('tok-a-live', { expiresAt: 1 }), 'no expiry': cred('tok-a-live', { expiresAt: undefined }) }; const REFUSED = { '401': cred('dead-token'), 'no token': '{"claudeAiOauth":{}}', 'half a file': '{"claudeAi' };
for (const [part, kinds] of [['§3', SILENT], ['§4', REFUSED]]) test(`ACS-T50 ${part} the live sign-in cannot be asked (${Object.keys(kinds).join(', ')}) and the mark says this row: renewed, its bytes kept, hidden`, async (t) => {
  for (const [what, live] of Object.entries(kinds)) {
    const e = await pair(t); e.putLive(live); const before = e.tokens(); const r = await e.press('a', 'a/a', NOW); const [kept, ...more] = e.kept(); assert.equal(more.length, 0, what); assert.deepEqual(r.use, { done: true, kept }, what); assert.equal(bytes(e.slot(kept)), live, what); assert.deepEqual([e.meta(kept).ids, e.meta(kept).email], [[], null]); renewed(e, 'a', before);
    assert.equal(e.profile.asked.length, what === '401' ? 1 : 0, `${what}: an expired token is never sent`); e.putLive(live); e.mark('a\n'); assert.equal((await e.press('a', 'a/a/again', NOW)).use.kept, kept, `${what}: the same bytes are kept once`); assert.deepEqual(e.kept(), [kept]);
  }
});
test('ACS-T50 §4 cannot be asked, no mark, but byte for byte what this row holds: renewed, nothing put aside', async (t) => {
  for (const live of [SILENT.expired, REFUSED['401']]) { const e = await pair(t); e.save('a', JSON.parse(live).claudeAiOauth.accessToken); e.putLive(live); const { writeFileSync } = await import('node:fs'); writeFileSync(e.slot('a'), live); e.mark(''); const before = e.tokens(); assert.deepEqual((await e.press('a', 'a/a', NOW)).use, DONE); renewed(e, 'a', before); assert.deepEqual(e.kept(), []); }
});

test('ACS-T50 §5 trouble (500, 429, no answer, no account in it): nothing is written, and the same sign-in is saved at the second press', async (t) => {
  for (const [what, bad] of Object.entries({ 500: 500, 429: 429, timeout: null, 'no account': [200, {}] })) {
    let down = true; const p = await profileThat(t, (tok) => (down ? bad : accountOf(tok))); const e = await pair(t, { more: { profileUrl: p.url, profileTimeoutMs: 400 } }).catch((x) => { throw x; }); assert.equal(e.current(), 'a'); // the mark names the row: trouble is not "cannot ask"
    const before = e.everything(); const tokens = e.tokens(); const { id } = await e.acc.startLogin('a'); assert.equal(await codeOf(() => e.acc.finishLogin(id, 'a/a', NOW)), 'profile_unavailable', what); assert.equal(e.everything(), before, what);
    down = false; assert.deepEqual((await e.acc.finishLogin(id, '', NOW)).use, DONE, what); renewed(e, 'a', tokens);
  }
});
test('ACS-T50 §5 Claude refreshes the live file while Anthropic is asked: nothing is written; the second press keeps the refreshed one too', async (t) => {
  const e = await pair(t); const { id } = await e.acc.startLogin('a'); const all = e.all(); e.profile.hold(); const p = codeOf(() => e.acc.finishLogin(id, 'a/a', NOW)); await until('Anthropic is asked', () => e.profile.asked.length === 1, 5000).catch(() => {}); e.putLive(cred('tok-a-refreshed')); const before = e.tokens(); e.profile.letGo();
  assert.equal(await p, 'profile_unavailable'); assert.deepEqual([e.all() === all, tokenIn(e.live)], [true, 'tok-a-refreshed']); assert.deepEqual((await e.acc.finishLogin(id, '', NOW)).use, DONE); renewed(e, 'a', before); assert.ok(e.past('a').includes('tok-a-refreshed'));
});

test('ACS-T50 §6 cannot be asked, and the mark names the other row, or nobody: saved, not live, and the page is told', async (t) => {
  for (const mark of ['b\n', '', 'gone\n']) for (const live of [...Object.values(SILENT), ...Object.values(REFUSED)]) { const e = await pair(t); e.putLive(live); e.mark(mark); const r = await e.press('a', 'a/a', NOW); assert.deepEqual([r.use.done, r.use.code, typeof r.use.message, typeof r.use.fix], [false, 'profile_unavailable', 'string', 'string']); assert.deepEqual([tokenIn(e.slot('a')), bytes(e.live) === live, e.current() ?? '', e.kept(), e.past('a')], ['tok-a-new', true, mark.trim(), [], ['tok-a-slot']]); }
});

test('ACS-T50 §7 after a renew Claude refreshes the live file: at the next switch the refreshed one wins', async (t) => {
  const e = await pair(t); await e.press('a', 'a/a', NOW); e.putLive(cred('tok-a-r1')); const r = await e.acc.useVerified('a'); assert.deepEqual([r.verified, tokenIn(e.live), tokenIn(e.slot('a'))], [true, 'tok-a-r1', 'tok-a-r1']); e.putLive(cred('tok-a-r2')); await e.acc.useVerified('b'); await e.acc.useVerified('a'); assert.equal(tokenIn(e.live), 'tok-a-r2');
});

test('ACS-T50 §8 the browser is signed in to the other account: refused, that row is named, nothing changes', async (t) => {
  const e = await pair(t); const before = e.everything(); const { id } = await e.acc.startLogin('a'); await assert.rejects(e.acc.finishLogin(id, 'b/b', NOW), (x) => x.code === 'wrong_account' && /saved as b\b/.test(x.message)); assert.equal(e.everything(), before);
});

test('ACS-T50 §9 the other account is live: it is filed under its own name, and the new sign-in is live', async (t) => {
  const e = await pair(t); await e.acc.use('b'); e.putLive(cred('tok-b-live')); const before = e.tokens(); const r = await e.press('a', 'a/a', NOW); assert.deepEqual(r.use, DONE); renewed(e, 'a', before); assert.equal(tokenIn(e.slot('b')), 'tok-b-live');
  const z = await pair(t); z.putLive(cred('tok-zed-hand')); const u = (await z.press('a', 'a/a', NOW)).use; assert.deepEqual([u, z.kept().length, z.shown()], [{ done: true, kept: z.kept()[0] }, 1, ['a', 'b']]);
});

test('ACS-T50 §10 a handover is open: the live row waits; another row is saved and not put live', async (t) => {
  const post = async (e, name, body) => { const { id } = await e.acc.startLogin(name); return accountsRoute({ method: 'POST', path: `/api/accounts/login/${id}/code`, isOwner: true, accounts: e.acc, readBody: async () => body, held: () => 'H-20261229-090000-abcd' }); };
  const e = await pair(t); const before = e.everything(); assert.equal(await codeOf(() => post(e, 'a', { code: 'a/a', useNow: true })), 'handover_open'); assert.equal(e.everything(), before);
  const live = bytes(e.live); const r = (await post(e, 'b', { code: 'b/b', useNow: true })).body; assert.deepEqual([r.name, r.use.done, r.use.code, tokenIn(e.slot('b')), bytes(e.live) === live, e.current()], ['b', false, 'handover_open', 'tok-b-new', true, 'a']); assert.ok(r.use.message && r.use.fix);
});

test('ACS-T50 §11 the route: only true is "use now", and it asks again whether a run is open', async () => {
  let run = null; for (const [v, want] of [[true, true], ['true', false], [1, false], [undefined, false], [null, false]]) {
    const got = []; const accounts = { loginIsLive: () => false, finishLogin: async (...a) => { got.push(a); return { name: 'a' }; } }; const id = '00000000-0000-4000-8000-000000000001';
    await accountsRoute({ method: 'POST', path: `/api/accounts/login/${id}/code`, isOwner: true, accounts, readBody: async () => ({ code: 'x', useNow: v }), held: () => run }); const [[, , o]] = got; assert.equal(o.useNow === true, want, String(v)); run = null; assert.equal(o.canUse(), true); run = 'H-20261229-090000-abcd'; assert.equal(o.canUse(), false); run = null;
  }
});

test('ACS-T50 §12 saved without "use now" while it is live, then Use: the new one is live, the older one is in the history', async (t) => {
  const e = await pair(t); const before = e.tokens(); await e.press('a'); assert.equal(tokenIn(e.live), 'tok-a-live', 'not live before the switch'); assert.equal((await e.acc.useVerified('a')).verified, true); renewed(e, 'a', before); assert.ok(e.past('a').includes('tok-a-live')); assert.deepEqual(e.kept(), []);
});
test('ACS-T50 §13 saved without "use now", then to the other account and back: the new one is live', async (t) => {
  for (const same of [false, true]) { const e = await pair(t); if (same) e.putLive(bytes(e.slot('a'))); const before = e.tokens(); await e.press('a'); await e.acc.use('b'); assert.deepEqual([tokenIn(e.live), tokenIn(e.slot('a'))], ['tok-b-slot', 'tok-a-new']); await e.acc.use('a'); renewed(e, 'a', before); }
});
test('ACS-T50 §14 saved without "use now", then Claude refreshes the live file: the refreshed one wins, the new one is kept', async (t) => {
  const e = await pair(t); await e.press('a'); e.putLive(cred('tok-a-refreshed')); const before = e.tokens(); assert.equal((await e.acc.useVerified('a')).verified, true); renewed(e, 'a', before, { tok: 'tok-a-refreshed' }); assert.ok(e.past('a').includes('tok-a-new'));
});
test('ACS-T50 §15 saved without "use now", then a handover saves the live sign-in: filed as before, and the live file is what the name holds', async (t) => {
  const e = await pair(t); await e.press('a'); const before = e.tokens(); const s = await e.acc.saveLive({ expect: 'a' }); assert.deepEqual([s.slot, s.verified, e.acc.liveIs('a'), tokenIn(e.slot('a'))], ['a', true, true, 'tok-a-live']); assert.deepEqual(e.lost(before), []);
});

test('ACS-T50 §16 the switch after the save is refused: the answer says saved and not live; the sign-in is not waiting any more', async (t) => {
  const p = await profileThat(t, (tok, n) => (n === 1 ? accountOf(tok) : 500)); const e = await pair(t, { more: { profileUrl: p.url } }); // the box asks nobody before the first press? then n counts from its set-up
  p.asked.length = 0; const live = bytes(e.live); const { id } = await e.acc.startLogin('b'); const r = await e.acc.finishLogin(id, 'b/b', NOW); assert.deepEqual([r.name, r.use.done, r.use.code, tokenIn(e.slot('b')), bytes(e.live) === live, e.current()], ['b', false, 'profile_unavailable', 'tok-b-new', true, 'a']); assert.equal(await codeOf(() => e.acc.finishLogin(id, '', NOW)), 'no_login');
});

test('ACS-T50 §17 Replace and use now on the live row: the other account is live under that name, the old one kept; two questions at most', async (t) => {
  const e = await pair(t); const before = e.tokens(); const { id } = await e.acc.startLogin('a'); assert.equal(await codeOf(() => e.acc.finishLogin(id, 'c/c', NOW)), 'wrong_account'); assert.deepEqual([e.lost(before), tokenIn(e.live)], [[], 'tok-a-live']); e.profile.asked.length = 0;
  const r = await e.acc.finishLogin(id, '', { ...NOW, replace: true }); assert.equal(r.use.done, true); renewed(e, 'a', before, { tok: 'tok-c-new' }); assert.ok(e.profile.asked.length <= 2, `${e.profile.asked.length} questions under one lock`); assert.equal(e.kept().length, 1); assert.equal(tokenIn(e.slot(e.kept()[0])), 'tok-a-live');
});

test('ACS-T50 §18 a renew here and a switch in another process, in both orders: the later one decides, the new sign-in is never undone', async (t) => {
  const body = (tag) => `const { id } = await acc.startLogin('a'); tell(await acc.finishLogin(id, 'a/a/${tag}', { useNow: true }))`;
  for (const first of ['renew', 'switch']) {
    const e = await pair(t); const before = e.tokens(); e.profile.hold(); const work = { renew: body('two'), switch: `tell(await acc.use('b'))` }; const x = other(t, e, work[first]); await until('the first one asks under the lock', () => e.profile.asked.length === 1, 8000).catch(() => {});
    const y = other(t, e, work[first === 'renew' ? 'switch' : 'renew']); await new Promise((r) => setTimeout(r, 700)); e.profile.letGo(); const [rx, ry] = await Promise.all([x.end, y.end]); for (const r of [rx, ry]) assert.equal(r.lines.at(-1)?.done, true, r.text);
    const last = first === 'renew' ? 'b' : 'a'; assert.deepEqual([tokenIn(e.slot('a')), tokenIn(e.slot('b')), e.current(), tokenIn(e.live)], ['tok-a-two', 'tok-b-slot', last, last === 'a' ? 'tok-a-two' : 'tok-b-slot'], first); assert.deepEqual([e.lost(before), e.shown(), e.kept(), e.litter()], [[], ['a', 'b'], [], []], first);
  }
});
test('ACS-T50 §18 two renews of one row at once in one desk: both saved one after the other, the last is live', async (t) => {
  const e = await pair(t); const before = e.tokens(); const ids = await Promise.all([1, 2].map(() => e.acc.startLogin('a'))); const all = await Promise.all(ids.map(({ id }, i) => e.acc.finishLogin(id, `a/a/p${i}`, NOW))); assert.deepEqual(all.map((r) => r.use), [DONE, DONE]);
  const now = tokenIn(e.live); assert.ok(['tok-a-p0', 'tok-a-p1'].includes(now)); renewed(e, 'a', new Set([...before, 'tok-a-p0', 'tok-a-p1']), { tok: now });
});

test('ACS-T50 §19 the accounts are busy, or the live file is a link to nothing: refused, nothing changed, the sign-in waits', async (t) => {
  const e = await pair(t, { more: { lockWaitMs: 1000 } }); const { id } = await e.acc.startLogin('a'); const before = e.tokens(); const all = e.all(); e.profile.hold(); const p = other(t, e, `tell(await acc.use('b'))`); await until('the other one holds the lock', () => e.profile.asked.length === 1);
  assert.equal(await codeOf(() => e.acc.finishLogin(id, 'a/a', NOW)), 'switch_busy'); assert.equal(e.all(), all); e.profile.letGo(); await p.end; assert.deepEqual((await e.acc.finishLogin(id, '', NOW)).use, DONE); renewed(e, 'a', before);
  const f = await pair(t); rmSync(f.live); symlinkSync(join(f.dir, 'nothing'), f.live); const was = f.all(); const l = await f.acc.startLogin('a'); assert.equal(await codeOf(() => f.acc.finishLogin(l.id, 'a/a', NOW)), 'bad_live'); assert.equal(f.all(), was); rmSync(f.live); assert.deepEqual((await f.acc.finishLogin(l.id, '', NOW)).use, DONE);
});

test('ACS-T50 §20 a sign-in started instead of another one ends that one only; one that is being saved goes on; an odd value ends nothing', async (t) => {
  const e = await pair(t); const x = await e.acc.startLogin('a'), y = await e.acc.startLogin('b'); const z = await e.acc.startLogin('a', { instead: x.id }); assert.equal(await codeOf(() => e.acc.finishLogin(x.id, 'a/a')), 'no_login'); assert.equal((await e.acc.finishLogin(y.id, 'b/b')).name, 'b');
  for (const odd of ['none', null, 7, {}, [z.id], '']) e.acc.cancelLogin((await e.acc.startLogin('b', { instead: odd })).id); e.profile.hold(); const p = e.acc.finishLogin(z.id, 'a/a', NOW); await until('it is being saved', () => e.profile.asked.length === 1); const w = await e.acc.startLogin('b', { instead: z.id }); e.profile.letGo(); assert.deepEqual((await p).use, DONE); assert.equal(tokenIn(e.live), 'tok-a-new'); e.acc.cancelLogin(w.id);
  assert.equal(await codeOf(() => e.acc.startLogin('old', { instead: 'none' })), 'not_listed'); const v = await e.acc.startLogin('a'); assert.equal(await codeOf(() => e.acc.startLogin('old', { instead: v.id })), 'not_listed'); assert.equal((await e.acc.finishLogin(v.id, 'a/a')).name, 'a', 'a refused start ends nothing');
});
