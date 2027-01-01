// FGT-T8 [sev:critical] Dev Desk T-0437: a bad new passcode, or a passcode file that fails, does not use up the link.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 under 12 signs, over 1,000, two that differ, no string: 400 bad_passcode with its message; the link stays; no lock count; no row
// §2 passcodes.set throws: 503 not_saved, the link stays, one refused not_saved row; set throws with `unsure`: the link is used
// Mutants: remove the link before the checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTH, NEW_PASS, PASS, resetDesk } from './fixtures/reset-desk.mjs';

const SHORT = 'A passcode needs at least 12 characters.', LONG = 'A passcode has at most 1,000 characters.', DIFF = 'The two passcodes differ.';
for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T8 s1 ${way}: four bad passcodes, the link stays, nothing is counted or written`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1'); const before = JSON.stringify(d.rows());
    const long = 'x'.repeat(1001); let n = 0;
    const bad = [[['short', 'short'], SHORT], [[undefined, undefined], SHORT], [[12345678901234, 12345678901234], SHORT], [['', ''], SHORT], [[long, long], LONG], [[NEW_PASS, `${NEW_PASS} x`], DIFF], [[NEW_PASS, undefined], DIFF]];
    for (const [[passcode, again], message] of bad) {
      const r = await d.call('public', 'POST', '/login/reset', { ip: '198.51.100.7', body: { token, passcode, again } });
      assert.equal(r.status, 400, message); assert.deepEqual(r.json, { error: 'bad_passcode', message }); n++; }
    assert.equal(d.liveLinks('owner1'), 1, 'the link stays'); assert.equal(JSON.stringify(d.rows()), before, 'no row');
    assert.equal(d.passcodes.check('owner1', PASS('owner1')), true, 'the old passcode stays'); assert.equal(n, 7);
    const ok = await d.use(token, NEW_PASS, NEW_PASS, { ip: '198.51.100.7' }); assert.equal(ok.status, 200, 'the same address is not locked by bad passcodes');
    assert.equal(d.passcodes.check('owner1', NEW_PASS), true);
  });
  test(`FGT-T8 s1b ${way}: a passcode of exactly 12 and exactly 1,000 signs is good`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const a = await d.send('owner1', { ip: '198.51.100.1' }); const p = 'y'.repeat(1000);
    assert.equal((await d.use(a.token, p, p, { ip: '198.51.100.2' })).status, 200); assert.equal(d.passcodes.check('owner1', p), true);
    const b = await d.send('viewer1', { ip: '198.51.100.3' }); assert.equal((await d.use(b.token, 'twelve signs', 'twelve signs', { ip: '198.51.100.4' })).status, 200);
  });
  test(`FGT-T8 s2 ${way}: a passcode file that cannot be written`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1'); d.box.fail = new Error('disk full');
    const r = await d.use(token); assert.equal(r.status, 503); assert.deepEqual(r.json, { error: 'not_saved', message: 'Not saved. Try again.' });
    assert.equal(d.liveLinks('owner1'), 1, 'the link stays'); assert.deepEqual(d.rows().filter((x) => x.action === 'refused').map((x) => [x.name, x.reason]), [['owner1', 'not_saved']]);
    assert.equal(d.passcodes.check('owner1', PASS('owner1')), true); assert.ok(!JSON.stringify(r.json).includes('disk'), 'no error text');
    d.box.fail = null; assert.equal((await d.use(token)).status, 200, 'the same link works once the disk does');
  });
  test(`FGT-T8 s3 ${way}: a write that may have happened counts as used`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1'); d.box.fail = Object.assign(new Error('not sure'), { unsure: true });
    const r = await d.use(token); assert.equal(r.status, 200); assert.equal(d.liveLinks('owner1'), 0, 'the link is gone'); assert.equal(d.rows().filter((x) => x.action === 'used').length, 1);
    assert.equal((await d.use(token, undefined, undefined, { ip: '198.51.100.50' })).status, 401);
  });
}
