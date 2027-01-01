// FGT-T7 [sev:critical] Dev Desk T-0437: a link works once, for 15 minutes, and a wrong link says nothing about why.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 opening the page (20 times GET /login) uses nothing; the first POST /login/reset is 200 and the second is 401 with the bytes of a wrong token
// §2 two posts at once: exactly one 200
// §3 14:59 is good, 15:00 is refused; a link whose `at` is in the future is refused
// §4 a token of a wrong shape is refused as any wrong token, and no file read error is logged
// Mutants: `<=` at the end time; the link not removed; an await between the test and the write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { BAD_LINK, BOTH, MIN, T0, look, resetDesk, sha, wrongToken } from './fixtures/reset-desk.mjs';

const DONE = { ok: true, message: 'Passcode changed. Sign in.' };
for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T7 s1 ${way}: opening the page uses nothing; the second use is a wrong token`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1');
    for (let i = 0; i < 20; i++) assert.equal((await d.call('public', 'GET', '/login', { ip: '198.51.100.30' })).status, 200);
    assert.equal(d.liveLinks('owner1'), 1, '20 page loads used nothing');
    const first = await d.use(token, undefined, undefined, { ip: '198.51.100.1' }); assert.equal(first.status, 200); assert.deepEqual(first.json, DONE);
    const second = await d.use(token, undefined, undefined, { ip: '198.51.100.2' }); const wrong = await d.use(wrongToken(1), undefined, undefined, { ip: '198.51.100.3' });
    assert.equal(second.status, 401); assert.deepEqual(second.json, BAD_LINK); assert.equal(look(second), look(wrong), 'the bytes of a wrong token');
    assert.equal(d.liveLinks('owner1'), 0); assert.deepEqual(d.rows().filter((r) => r.action === 'used').map((r) => r.name), ['owner1']);
  });
  test(`FGT-T7 s2 ${way}: two posts at once, one 200`, async (t) => {
    for (let round = 0; round < 3; round++) {
      const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1');
      const both = await Promise.all([d.use(token, 'first made up passcode', undefined, { ip: '198.51.100.1' }), d.use(token, 'second made up passcode', undefined, { ip: '198.51.100.2' })]);
      assert.deepEqual(both.map((r) => r.status).sort(), [200, 401], `round ${round}`);
      const winner = both.find((r) => r.status === 200) === both[0] ? 'first made up passcode' : 'second made up passcode'; assert.equal(d.passcodes.check('owner1', winner), true);
    }
  });
  test(`FGT-T7 s3 ${way}: 14:59 is good, 15:00 is refused, a link from the future is refused`, async (t) => {
    const good = await resetDesk(t, { signInOn: on }); const a = await good.send('owner1'); good.tick(14 * MIN + 59_000); assert.equal((await good.use(a.token)).status, 200, '14:59');
    const late = await resetDesk(t, { signInOn: on }); const b = await late.send('owner1'); late.tick(15 * MIN); const r = await late.use(b.token); assert.equal(r.status, 401, '15:00'); assert.deepEqual(r.json, BAD_LINK);
    assert.equal(late.passcodes.check('owner1', 'made up words of owner1'), true, 'the old passcode stays');
    const early = await resetDesk(t, { signInOn: on }); const c = await early.send('owner1'); const file = JSON.parse(readFileSync(early.files.links, 'utf8'));
    file.links[sha(c.token)].at = T0 + 5 * MIN; file.links[sha(c.token)].until = T0 + 20 * MIN; writeFileSync(early.files.links, JSON.stringify(file), { mode: 0o600 });
    assert.equal((await early.use(c.token)).status, 401, 'at in the future'); early.tick(6 * MIN); assert.equal((await early.use(c.token, undefined, undefined, { ip: '198.51.100.40' })).status, 200, 'good once its time has come');
  });
  test(`FGT-T7 s4 ${way}: a token of a wrong shape is an ordinary wrong token, with no read error`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const mark = d.lines.length; rmSync(d.files.links, { force: true }); const base = look(await d.use(wrongToken(2), undefined, undefined, { ip: '198.51.100.1' })); let n = 1;
    for (const bad of ['short', 'a'.repeat(44), 'a'.repeat(42), `${'a'.repeat(42)}=`, `${'a'.repeat(42)}\n`, '../../etc/passwd', '__proto__', 'constructor', 42, null, {}, ['x'], undefined]) {
      const r = await d.call('public', 'POST', '/login/reset', { ip: `198.51.100.${++n}`, body: { token: bad, passcode: 'a made up passcode', again: 'a made up passcode' } });
      assert.equal(look(r), base, JSON.stringify(bad)); }
    assert.deepEqual(d.lines.slice(mark).filter((l) => /reset|ENOENT|EACCES|JSON/i.test(l)), [], 'no read error, no line'); assert.equal((await d.call('public', 'POST', '/login/reset', { ip: '198.51.100.99', body: '{not json' })).status, 400);
  });
}
