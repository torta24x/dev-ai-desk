// FGT-T3 [sev:critical] Dev Desk T-0437: a link goes to a person who may sign in and has a passcode, and to nobody else.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 the command starts once for an owner and a view user: by name, by mapped e-mail (any case of the e-mail), and (sign-in on) by another letter case of the name
// §2 never for an agent, an unknown name, a person with no passcode; sign-in off does not fold the case of a name
// §3 Access on: a typed name that is not the Access identity gets no link
// §4 a person taken out of the config, or made an agent, after the ask: the link is refused at use
// Mutants: drop the has() test of the passcodes; drop the Access compare; skip the name test at use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTH, MIN, PASS, flush, resetDesk } from './fixtures/reset-desk.mjs';

const nameOf = (job) => JSON.parse(job.stdin).name;

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T3 s1 ${way}: an owner and a view user get a link, by name and by e-mail`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); let n = 0;
    const typed = [['owner1', 'owner1'], ['viewer1', 'viewer1'], ['  Owner1@Example.test ', 'owner1'], ['VIEWER1@example.test', 'viewer1'], ['viewer2', 'viewer2']];
    for (const [text, name] of typed) { const { job } = await d.send(text, { ip: `198.51.100.${++n}` }); assert.equal(nameOf(job), name, text); d.tick(21 * MIN); } // S4: one sent link a name in 20 minutes
    assert.equal(d.spawn.jobs.length, typed.length, 'one command for each ask');
  });
  test(`FGT-T3 s2 ${way}: another letter case of a name: ${on ? 'a link' : 'no link'}`, async (t) => {
    const d = await resetDesk(t, { signInOn: on });
    if (on) { const { job } = await d.send('OWNER1'); assert.equal(nameOf(job), 'owner1'); return; }
    await d.asked('OWNER1'); assert.equal(d.spawn.jobs.length, 0); assert.equal(d.rows().at(-1).name, 'unknown');
  });
  test(`FGT-T3 s3 ${way}: an agent, an unknown name, no passcode and no text get no command`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); let n = 0;
    for (const text of ['agent1', 'agent2', 'zz nobody', 'owner2', '', '   ', ' owner1; rm']) await d.asked(text, { ip: `198.51.100.${++n}` });
    await flush(); assert.equal(d.spawn.jobs.length, 0, 'no command for any of them');
    for (const r of d.rows().filter((r) => r.action === 'refused')) assert.equal(r.name, 'unknown', 'refused rows of these names say unknown');
    assert.equal(d.liveLinks('agent1') + d.liveLinks('owner2'), 0); assert.ok(!JSON.stringify(d.links() ?? {}).includes('agent1'));
  });
  test(`FGT-T3 s4 ${way}: a person whose passcode is missing in the file gets no link`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, people: ['owner1'] });
    await d.asked('viewer1'); assert.equal(d.spawn.jobs.length, 0); assert.equal(d.liveLinks(), 0);
    const { job } = await d.send('owner1'); assert.equal(nameOf(job), 'owner1');
  });
  test(`FGT-T3 s5 ${way}: Access on, only the Access identity gets a link`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, access: true });
    await d.asked('owner1', { jwt: 'viewer1' }); await d.asked('owner1', { jwt: 'zz' }); await d.asked('viewer1', { jwt: 'owner1', ip: '198.51.100.9' });
    assert.equal(d.spawn.jobs.length, 0, 'another identity: no command'); assert.equal(d.liveLinks(), 0);
    assert.ok(d.rows().some((r) => r.reason === 'access'), 'a refused row with the reason access');
    const { job } = await d.send('owner1', { jwt: 'owner1', ip: '198.51.100.10' }); assert.equal(nameOf(job), 'owner1');
    d.tick(21 * MIN); const mail = await d.send('owner1@example.test', { jwt: 'owner1', ip: '198.51.100.11' }); assert.equal(nameOf(mail.job), 'owner1');
  });
  test(`FGT-T3 s6 ${way}: a person taken out of the config after the ask has a dead link`, async (t) => {
    const d1 = await resetDesk(t, { signInOn: on }); const a = await d1.send('owner1'); const b = await d1.send('viewer1', { ip: '198.51.100.9' }); d1.close();
    const gone = await resetDesk(t, { signInOn: on, dir: d1.dir, edit: (c) => ({ ...c, users: c.users.filter((u) => u !== 'owner1'), owners: ['owner2'] }) });
    const r = await gone.use(a.token); assert.equal(r.status, 401, 'owner1 is out of the config'); assert.equal(gone.passcodes.check('owner1', PASS('owner1')), true, 'the old passcode stays');
    const asAgent = await resetDesk(t, { signInOn: on, dir: d1.dir, edit: (c) => ({ ...c, agents: [...c.agents, 'viewer1'] }) });
    assert.equal((await asAgent.use(b.token)).status, 401, 'viewer1 is an agent now');
    assert.equal(asAgent.passcodes.check('viewer1', PASS('viewer1')), true);
  });
}
