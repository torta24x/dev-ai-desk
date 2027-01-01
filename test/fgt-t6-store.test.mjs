// FGT-T6 [sev:critical] Dev Desk T-0437: what the desk keeps about a link, and what it never keeps.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 the token has 43 signs; reset-links.json is mode 600, holds the sha256 hex of the token, never the token; the row is { user, at, until } with 15 minutes between
// §2 a link is good after a restart (a new openReset on the same folder); the ask counts too
// §3 two live links of one person are both good; one use ends both; a new ask never kills an older link; another person's link stays
// §4 a broken or wrongly shaped file: no link is good, and the next ask sets it aside and starts new; 50 rows in the file: refused store
// Mutants: store the token; a new ask deletes the older link; mode 644.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, chmodSync } from 'node:fs';
import { BAD_LINK, BOTH, MIN, T0, TOKEN_SHAPE, flush, modeOf, resetDesk, sha } from './fixtures/reset-desk.mjs';

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T6 s1 ${way}: 43 signs, mode 600, the hash and never the token`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1');
    assert.match(token, TOKEN_SHAPE); assert.equal(token.length, 43); assert.equal(modeOf(d.files.links), 0o600);
    const text = readFileSync(d.files.links, 'utf8'); assert.ok(!text.includes(token), 'no token text'); const file = JSON.parse(text);
    assert.equal(file.v, 1); assert.deepEqual(Object.keys(file.links), [sha(token)]); assert.match(Object.keys(file.links)[0], /^[0-9a-f]{64}$/);
    assert.deepEqual(file.links[sha(token)], { user: 'owner1', at: T0, until: T0 + 15 * MIN });
    const two = await d.send('viewer1', { ip: '198.51.100.9' }); assert.notEqual(two.token, token, 'a new token each time');
  });
  test(`FGT-T6 s2 ${way}: a link and the ask counts survive a restart`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const a = await d.send('owner1', { ip: '198.51.100.1' }); d.close();
    const again = await resetDesk(t, { signInOn: on, dir: d.dir, clock: d.clock }); assert.equal(again.liveLinks('owner1'), 1, 'the file is read again');
    await again.asked('owner1', { ip: '198.51.100.3' }); assert.equal(again.spawn.jobs.length, 0, 'S4: a name has one sent link in 20 minutes, also across the restart');
    assert.equal(again.rows().filter((r) => r.reason === 'limit_name').length, 1, 'the second ask of the name is refused limit_name');
    assert.equal((await again.use(a.token)).status, 200, 'the link of before the restart is good');
  });
  test(`FGT-T6 s3 ${way}: links of several people are good; an ask inside the 20 minutes kills no older link; one use ends the person's links`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const a = await d.send('owner1', { ip: '198.51.100.1' }); const v = await d.send('viewer1', { ip: '198.51.100.2' });
    await d.asked('owner1', { ip: '198.51.100.3' }); assert.equal(d.liveLinks('owner1'), 1, 'a refused ask did not kill the older link'); assert.equal(d.liveLinks(), 2);
    assert.equal((await d.use(a.token)).status, 200); assert.equal(d.liveLinks('owner1'), 0, 'every link of the person is out'); assert.equal(d.liveLinks('viewer1'), 1, 'another person keeps the link');
    const second = await d.use(a.token, undefined, undefined, { ip: '198.51.100.20' }); assert.equal(second.status, 401); assert.deepEqual(second.json, BAD_LINK);
    assert.equal((await d.use(v.token, 'another made up passcode', 'another made up passcode', { ip: '198.51.100.21' })).status, 200);
  });
  test(`FGT-T6 s4 ${way}: a broken file makes no link good, and the next ask sets it aside`, async (t) => {
    for (const [name, text] of [['no JSON', 'not json {'], ['no object', '[]'], ['links is a list', '{"v":1,"links":[]}'], ['wrong version', '{"v":2,"links":{}}'], ['a row of the wrong shape', `{"v":1,"links":{"${sha('x')}":{"user":5}}}`]]) {
      const d = await resetDesk(t, { signInOn: on }); const old = await d.send('owner1'); const good = old.token;
      writeFileSync(d.files.links, text); chmodSync(d.files.links, 0o600);
      assert.equal((await d.use(good)).status, 401, `${name}: no link is good`);
      const fresh = await d.send('viewer1', { ip: '198.51.100.9' }); assert.equal(fresh.r.status, 200);
      assert.ok(readdirSync(d.dir).some((f) => f.startsWith('reset-links.json.bad-')), `${name}: the broken file is set aside`);
      assert.equal(d.liveLinks(), 1, `${name}: a new file with the new link`); assert.equal(modeOf(d.files.links), 0o600);
      assert.equal((await d.use(fresh.token, undefined, undefined, { ip: '198.51.100.21' })).status, 200, `${name}: the new link works`);
    }
  });
  test(`FGT-T6 s5 ${way}: 50 rows in the file: the next ask is refused with store`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const links = {}; for (let i = 0; i < 50; i++) links[sha(`made up ${i}`)] = { user: 'owner2', at: T0, until: T0 + 15 * MIN };
    writeFileSync(d.files.links, JSON.stringify({ v: 1, links })); chmodSync(d.files.links, 0o600);
    await d.asked('owner1'); await flush(); assert.equal(d.spawn.jobs.length, 0, 'no command'); assert.deepEqual(d.rows().filter((r) => r.action === 'refused').map((r) => r.reason), ['store']);
    assert.equal(d.liveLinks(), 50, 'the file is as it was');
  });
}
