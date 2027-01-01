// FGT-T1 [sev:critical] Dev Desk T-0437: with no public.reset the desk is what it is today, byte for byte.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 no public.reset: openReset gives null, no reset-links.json, no reset_audit table, no start line; GET /login is the named file with no header more
// §2 nobody signed in: POST /login/forgot and POST /login/reset answer byte for byte as POST /login/zz (status, headers but date, body)
// §3 signed in: sign-in on = 404 not_found; sign-in off = as POST /login/zz
// §4 the local listener has no reset at all, even when the reset object is handed to it
// §5 a wrong block (relative command, http address, relative urlFile) = one line `sign-in reset is off: <key>`, no value in it, the page is the file
// Mutants: take `reset &&` off a route; hand reset to the local listener.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOTH, ROOT, flush, look, resetDesk, sessionOf } from './fixtures/reset-desk.mjs';

const PATHS = ['/login/forgot', '/login/reset'];
const named = async (d) => { const { namedPage } = await import('../src/signin.mjs'); return namedPage(readFileSync(join(ROOT, 'public', 'login.html'), 'utf8'), d.config); };
const untouched = (d) => { assert.equal(d.files.links && d.links(), null, 'no link file'); assert.equal(d.table(), false, 'no reset_audit table'); assert.equal(d.spawn.jobs.length, 0, 'no command'); };

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T1 s1 ${way}: no public.reset gives null, no file, no table, no start line, and the page is the named file`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, block: null });
    assert.equal(d.reset, null); untouched(d);
    assert.deepEqual(d.lines.filter((l) => /reset/i.test(l)), [], 'no start line about the reset');
    const page = await d.call('public', 'GET', '/login');
    assert.equal(page.status, 200); assert.equal(page.text, await named(d));
    for (const h of ['referrer-policy', 'x-frame-options']) assert.equal(page.headers[h], undefined, h);
    assert.ok(!/frame-ancestors/.test(String(page.headers['content-security-policy'] ?? '')), 'no frame-ancestors added');
    assert.ok(!/data-testid="(forgot|reset|changed)|id="(fa|fr|fc)"/.test(page.text), 'no link and no card of the reset (C7: the script is in login.html for every desk)');
  });
  test(`FGT-T1 s2 ${way}: nobody signed in, both posts answer as an unknown post`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, block: null });
    const zz = look(await d.call('public', 'POST', '/login/zz', { ip: '198.51.100.7' }));
    for (const p of PATHS) for (const body of [{}, { user: 'owner1' }, { token: 'x'.repeat(43), passcode: 'a made up passcode', again: 'a made up passcode' }]) {
      assert.equal(look(await d.call('public', 'POST', p, { ip: '198.51.100.7', body })), zz, p); }
    await flush(); untouched(d);
  });
  test(`FGT-T1 s3 ${way}: signed in, the rows say nothing of the config`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, block: null });
    const cookie = (await d.login('public', 'owner1')).cookie; assert.ok(cookie, 'owner1 signed in');
    const zz = await d.call('public', 'POST', '/login/zz', { cookie });
    for (const p of PATHS) { const r = await d.call('public', 'POST', p, { cookie });
      if (on) { assert.equal(r.status, 404); assert.deepEqual(r.json, { error: 'not_found' }); } else assert.equal(look(r), look(zz), p); }
    await flush(); untouched(d);
  });
  test(`FGT-T1 s4 ${way}: the local listener has no reset, even when it is handed one`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, resetToLocal: true });
    assert.ok(d.reset, 'the reset is on');
    const who = on ? { cookie: (await d.login('local', 'owner1')).cookie } : { headers: { 'x-desk-user': 'owner1' } };
    for (const w of [{}, who]) { const zz = look(await d.call('local', 'POST', '/login/zz', w));
      for (const p of PATHS) { const r = await d.call('local', 'POST', p, { ...w, body: { user: 'owner1', token: 'x'.repeat(43) } });
        // C8: the two rows exist in every desk (doors public), so a signed-in person on the local door gets 404 not_found; nobody signed in gets what /login/zz gets.
        if (on && w === who) { assert.equal(r.status, 404, `local ${p}`); assert.equal(r.json.error, 'not_found'); } else assert.equal(look(r), zz, `local ${p}`); } }
    await flush(); await d.reset.idle(); untouched(d); assert.deepEqual(d.rows(), []);
  });
  test(`FGT-T1 s5 ${way}: a wrong block is one line with a key and no value, and the feature is off`, async (t) => {
    const cases = [['relative command', { block: { command: 'bin/send-reset' }, key: /command/, value: 'bin/send-reset' }],
      ['http address', { url: 'http://desk.example', key: /url/i, value: 'http://desk.example' }],
      ['address with a path', { url: 'https://desk.example/x', key: /url/i, value: 'desk.example/x' }],
      ['relative urlFile', { block: (dir) => ({ urlFile: 'addr/site.txt' }), key: /urlFile/, value: 'addr/site.txt' }]];
    for (const [name, c] of cases) {
      const d = await resetDesk(t, { signInOn: on, ...(c.block ? { block: c.block } : {}), ...(c.url ? { url: c.url } : {}) });
      assert.equal(d.reset, null, name); const said = d.lines.filter((l) => /^sign-in reset is off: /.test(l));
      assert.equal(said.length, 1, `${name}: ${JSON.stringify(d.lines)}`); assert.match(said[0], /^sign-in reset is off: [\w.-]+$/); assert.match(said[0], c.key, name);
      assert.ok(!d.lines.join('\n').includes(c.value), `${name}: no value in the line`);
      assert.equal((await d.call('public', 'GET', '/login')).text, await named(d), name); untouched(d);
    }
  });
}
