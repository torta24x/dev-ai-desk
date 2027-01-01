// FGT-T9 [sev:critical] Dev Desk T-0437: after a reset only the new passcode works, and the old sessions of that person end.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 the new passcode signs in, the old one does not
// §2 the person's older sessions get 401 on the public door (both ways) and on the local door (sign-in on); another person's session stays
// §3 the answer of the reset carries no Set-Cookie and starts no session
// Mutants: start a session in use().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTH, NEW_PASS, PASS, resetDesk } from './fixtures/reset-desk.mjs';

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T9 s1 ${way}: the new passcode signs in, the old does not, and no cookie comes with the reset`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1');
    const r = await d.use(token); assert.equal(r.status, 200); assert.deepEqual(r.cookies, [], 'no Set-Cookie'); assert.equal(r.headers['set-cookie'], undefined);
    const old = await d.login('public', 'owner1', PASS('owner1')); assert.equal(old.status, 401); assert.equal(old.cookie, '');
    const fresh = await d.login('public', 'owner1', NEW_PASS, { ip: '198.51.100.30' }); assert.equal(fresh.status, 200); assert.ok(fresh.cookie, 'a session now');
    assert.equal((await d.call('public', 'GET', '/api/board', { cookie: fresh.cookie })).status, 200);
  });
  test(`FGT-T9 s2 ${way}: older sessions of the person end; another person's stay`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const owner = (await d.login('public', 'owner1')).cookie; const viewer = (await d.login('public', 'viewer1')).cookie;
    const local = on ? (await d.login('local', 'owner1')).cookie : null; const localViewer = on ? (await d.login('local', 'viewer1')).cookie : null;
    assert.ok(owner && viewer && (!on || (local && localViewer)), 'everybody signed in first');
    for (const c of [owner, viewer]) assert.equal((await d.call('public', 'GET', '/api/board', { cookie: c })).status, 200);
    const { token } = await d.send('owner1'); assert.equal((await d.use(token)).status, 200);
    assert.equal((await d.call('public', 'GET', '/api/board', { cookie: owner })).status, 401, 'public door, old session of the person');
    assert.equal((await d.call('public', 'GET', '/api/board', { cookie: viewer })).status, 200, 'another person stays');
    if (on) { assert.equal((await d.call('local', 'GET', '/api/board', { cookie: local })).status, 401, 'local door, old session of the person');
      assert.equal((await d.call('local', 'GET', '/api/board', { cookie: localViewer })).status, 200, 'local door, another person stays'); }
  });
}
