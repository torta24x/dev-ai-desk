// HND-T66 [sev:critical] T-0247 part 4. §1 signing in again with another account is refused; §2 the desk refuses switches while a handover is open.
// Check G5: "the new ids must match them, else FAIL wrong_account ("the browser was signed in to another account"), the old slot untouched."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountsRoute } from '../src/accounts-api.mjs';
import { box, outcome, tokenIn } from './hnd-t60-signin-box.mjs';

test('HND-T66 §1 the browser was signed in to another account: refused, the slot is as it was', async (t) => {
  for (const [what, code] of [['another account', 'c/c'], ['the other saved account', 'b/b'], ['same address, another id', 'a/other'], ['no account named', 'a/none']]) {
    const e = await box(t); await e.acc.use('b'); const before = e.everything(); // a is only saved, so its slot alone holds it
    const o = await outcome(() => e.signIn('a', code));
    assert.deepEqual([o.refused, o.code, e.everything() === before], [true, 'wrong_account', true], what); assert.equal(typeof o.error?.reason, 'string', what);
  }
});

test('HND-T66 §1 the same account signs in again: new tokens in, old copy kept, live untouched', async (t) => {
  const e = await box(t); writeFileSync(e.slot('b'), '{"claudeAiOauth":{"accessToken":"tok-b-old","refreshToken":"ref-b-old"}}');
  const r = await e.signIn('b'); assert.equal(r.name, 'b');
  assert.deepEqual([tokenIn(e.slot('b')), e.history('b').map((f) => tokenIn(join(e.slots, f))), tokenIn(e.live), e.current()], ['tok-b-new', ['tok-b-old'], 'tok-a-new', 'a']);
});

test('HND-T66 §1 a new name, or a slot saved without ids, takes the sign-in and its ids', async (t) => {
  const e = await box(t); await e.signIn('c'); rmSync(join(e.slots, 'b.meta')); await e.signIn('b');
  assert.deepEqual(['b', 'c'].map((n) => e.meta(n).ids.length), [2, 2]);
});

function desk({ held, isOwner = true }) {
  const did = []; const did1 = (name, answer) => async (...a) => { did.push([name, ...a]); return answer; };
  const accounts = { useVerified: did1('use', { name: 'b' }), use: did1('use', { name: 'b' }), finishLogin: did1('finish', { name: 'b' }), liveNow: did1('live', { email: 'x' }), list: () => [] };
  const restarter = { scan: did1('scan', { panes: [] }), restart: did1('restart', { sessions: [] }) };
  const call = async (method, path, body = {}) => {
    try { return await accountsRoute({ method, path, query: new URLSearchParams(), isOwner, accounts, restarter, readBody: async () => body, ...(held ? { held } : {}) }); }
    catch (e) { if (!e.code || e.name === 'TypeError') throw e; return { status: e.code === 'owner_only' ? 403 : 409, body: { error: e.code, message: e.message, reason: e.reason } }; }
  };
  return { call, did };
}

test('HND-T66 §2 while a handover is open, use and restart-sessions answer 409 and do nothing', async () => {
  const d = desk({ held: () => 'R-7' });
  for (const [path, body] of [['/api/accounts/b/use', {}], ['/api/accounts/b/use', { savedFrom: 'a' }], ['/api/accounts/restart-sessions', {}], ['/api/accounts/restart-sessions', { force: true }]]) {
    const r = await d.call('POST', path, body); assert.deepEqual([r.status, r.body.error, typeof r.body.message], [409, 'handover_open', 'string'], path);
  }
  assert.deepEqual(d.did, []);
});

test('HND-T66 §2 looking stays open during a handover', async () => {
  const d = desk({ held: () => 'R-7' });
  for (const path of ['/api/accounts/live', '/api/accounts/sessions']) assert.equal((await d.call('GET', path)).status, 200, path);
});

test('HND-T66 §2 held is asked each time, and without one the doors work as before', async () => {
  let run = 'R-7'; const d = desk({ held: () => run });
  assert.equal((await d.call('POST', '/api/accounts/b/use')).status, 409); run = null; assert.equal((await d.call('POST', '/api/accounts/b/use')).status, 200);
  const plain = desk({}); assert.equal((await plain.call('POST', '/api/accounts/b/use')).status, 200); assert.equal((await plain.call('POST', '/api/accounts/restart-sessions')).status, 200);
});

test('HND-T66 §2 a hold that cannot be read is not read as free', async () => {
  const d = desk({ held: () => { throw Object.assign(new Error('unreadable'), { code: 'EIO' }); } });
  assert.notEqual((await d.call('POST', '/api/accounts/b/use')).status, 200); assert.deepEqual(d.did, []);
});

test('HND-T66 §2 a person who is not an owner hears owner_only, not that a run is open', async () => {
  const d = desk({ held: () => 'R-7', isOwner: false });
  for (const path of ['/api/accounts/b/use', '/api/accounts/restart-sessions']) { const r = await d.call('POST', path); assert.deepEqual([r.status, r.body.error], [403, 'owner_only'], path); }
});

test('HND-T66 §2 the page cannot hand in savedFrom: the plain button always asks Anthropic', async () => {
  const d = desk({}); await d.call('POST', '/api/accounts/b/use', { savedFrom: 'a' }); assert.equal(JSON.stringify(d.did).includes('savedFrom'), false);
});

test('HND-T66 §2 during a handover a sign-in to the live account waits, one to the other account goes on', async (t) => {
  const e = await box(t); const before = e.everything(); let run = 'R-7';
  const code = async (name, isOwner = true) => {
    const { id } = await e.acc.startLogin(name); t.after(() => e.acc.cancelLogin(id));
   
      return outcome(() => accountsRoute({ method: 'POST', path: `/api/accounts/login/${id}/code`,
      query: new URLSearchParams(), isOwner, accounts: e.acc, restarter: null, readBody: async () => ({}), held: () => run }));
  };
  assert.equal((await code('a')).code, 'handover_open'); assert.equal((await code('a', false)).code, 'owner_only');
  assert.deepEqual(await code('b'), { refused: false, code: null, answer: null, error: null }, 'null = server.mjs finishes it');
  run = null; assert.equal((await code('a')).answer, null); assert.equal(e.everything(), before);
});
