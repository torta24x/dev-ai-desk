// FGT-T11 [sev:critical] Dev Desk T-0437: no typed text, link, token or passcode is kept, logged or answered back.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 rows of asked, sent, refused and used hold a name of the config (or unknown), a net, a reason, and nothing else
// §2 a passcode typed as the name, the token, the link and both passcodes stand in no file of the data folder (sqlite too), no console line, no answer
// Mutants: write the typed text as the name; log the link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTH, NEW_PASS, PASS, SITE, T0, flush, resetDesk, walk } from './fixtures/reset-desk.mjs';

const NAMES = new Set(['owner1', 'owner2', 'viewer1', 'viewer2', 'agent1', 'agent2', 'unknown']);
const ACTIONS = new Set(['asked', 'sent', 'refused', 'used']);
const REASONS = new Set([null, 'unknown', 'access', 'limit_name', 'limit_desk', 'limit_address', 'no_address', 'store', 'command_exit', 'command_timeout', 'command_missing', 'note_failed', 'bad_link', 'not_saved']);

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T11 s1 ${way}: nothing typed, and no secret, is kept, logged or answered`, async (t) => {
    const heard = []; const saved = {}; for (const m of ['log', 'warn', 'error', 'info', 'debug']) { saved[m] = console[m]; console[m] = (...a) => { heard.push(a.map(String).join(' ')); }; }
    t.after(() => { for (const m of Object.keys(saved)) console[m] = saved[m]; });
    const d = await resetDesk(t, { signInOn: on }); const answers = [];
    const typedSecret = PASS('owner1'), odd = 'zz typed-secret-words 9f8e7d', mail = 'someone@example.test';
    for (const [n, text] of [typedSecret, odd, mail, 'agent1'].entries()) answers.push(await d.asked(text, { ip: `198.51.100.${n + 1}` }));
    answers.push((await d.send('owner1', { ip: '198.51.100.10' })).r);
    const { token, job } = await d.send('viewer1', { ip: '198.51.100.20' }); const link = JSON.parse(job.stdin).link; assert.ok(link.startsWith(`${SITE}/login#reset=`));
    answers.push(await d.use('q'.repeat(43), NEW_PASS, NEW_PASS, { ip: '198.51.100.21' }), await d.use(token, 'short', 'short', { ip: '198.51.100.22' }));
    d.box.fail = new Error(`disk trouble with ${token}`); answers.push(await d.use(token, NEW_PASS, NEW_PASS, { ip: '198.51.100.23' })); d.box.fail = null;
    const used = await d.use(token, NEW_PASS, NEW_PASS, { ip: '198.51.100.24' }); answers.push(used); assert.equal(used.status, 200);
    const note = await d.spawn.until(d.spawn.jobs.length); await flush(); note.exit(0); await d.reset.idle(); await flush();
    const secrets = [typedSecret, odd, mail, token, link, `reset=${token}`, NEW_PASS];
    for (const row of d.rows()) { assert.ok(NAMES.has(row.name), `a row name: ${row.name}`); assert.ok(ACTIONS.has(row.action), row.action); assert.ok(REASONS.has(row.reason), String(row.reason));
      assert.match(row.net, /^(\d{1,3}(\.\d{1,3}){3}|other)$/); for (const s of secrets) for (const v of Object.values(row)) assert.ok(!String(v).includes(s), `a row holds a secret: ${s}`); }
    for (const { file, bytes } of walk(d.dir)) for (const s of secrets) for (const enc of ['utf8', 'latin1', 'utf16le']) assert.ok(!bytes.includes(Buffer.from(s, enc)), `${file.slice(d.dir.length)} holds ${s.slice(0, 12)} (${enc})`);
    const said = [...heard, ...d.lines].join('\n'); for (const s of secrets) assert.ok(!said.includes(s), `a console line holds ${s.slice(0, 12)}`);
    for (const r of answers) for (const s of secrets) assert.ok(!r.text.includes(s) && !JSON.stringify(r.headers).includes(s), `an answer holds ${s.slice(0, 12)}`);
    assert.ok(new Date(T0).toISOString());
  });
}
