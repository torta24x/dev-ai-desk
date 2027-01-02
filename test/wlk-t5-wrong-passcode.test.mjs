// WLK-T5 [sev:high] Dev Desk T-0448: a refused passcode stops the chain at once; what was typed stays; the right passcode ends the chain.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 bad_passcode: exactly one POST, "Wrong passcode" and the server's fix, box empty and focused, step pass; fields and the secret are kept; the right passcode sends the same chain
// s2 locked, no_passcode, passcodes_unreadable, tries_unknown: the message and the fix of the answer, step pass, one POST, nothing later
// s3 held at `module` after a good save: "Saved. GitHub is not connected: ..." with the why; no test call
// s4 locked at `module` with a right passcode (the two doors count apart): the message and the fix are shown; the save is not sent again; nothing later
// Red first: on main the dialog has no walk-step and the chain of calls is not there (s1 fails at the first step check; s2 has no pass step id).
// Mutant for the run agent: "chain goes on after a refusal" (s1 and s2 see a second POST).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, marker, refuse, PASS, restoreConsole } from './helpers/walk-kit.mjs';

const GH = () => [mod('github', 'GitHub', 'off', { instances: 'many' })];
const toPass = async (d, secret) => { await d.press(d.tid('con-add-github')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-login', login: 'someone' }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); };
test('WLK-T5 s1 a wrong passcode: one POST, box empty and focused, fields and secret kept, the right one ends the chain', async (t) => {
  t.after(restoreConsole); const secret = marker(); const d = await walkDesk({ modules: GH(), start: 'connectors', replies: { 'POST /api/connectors': (b, n) => (n === 1 ? refuse('bad_passcode', { message: 'Wrong passcode', reason: 'Type it again' }) : undefined) } });
  await toPass(d, secret); await d.pass('wrong words'); assert.equal(d.posts().length, 1, 'exactly one POST'); assert.equal(d.step(), 'pass'); assert.match(d.fault(), /Wrong passcode/); assert.match(d.fault(), /Type it again/); assert.equal(d.tid('con-pass').value, ''); assert.equal(d.active(), 'con-pass'); assert.equal(d.tid('con-fault').getAttribute('role'), 'alert');
  await d.press(d.tid('walk-back')); await d.press(d.tid('walk-back')); assert.equal(d.tid('con-f-name').value, 'my-login', 'fields kept'); await d.press(d.tid('walk-next')); assert.match(d.text(d.tid('walk-s-state-token')), /typed/, 'the secret is kept');
  await d.press(d.tid('walk-next')); await d.pass(PASS); assert.deepEqual(d.names(), ['connectors', 'connectors', 'connectors/secret', 'modules/github/connect', 'connectors/test'], 'the refused call is sent again, then the rest'); assert.equal(d.posts().find((c) => c.path === '/api/connectors/secret').body.value, secret, 'the kept secret goes');
  assert.equal(d.posts()[0].body.passcode, 'wrong words'); assert.equal(d.posts()[1].body.passcode, PASS); assert.equal(d.result(), 'works');
});
test('WLK-T5 s2 locked, no_passcode, passcodes_unreadable, tries_unknown: message and fix, one POST', async (t) => {
  t.after(restoreConsole);
  for (const code of ['locked', 'no_passcode', 'passcodes_unreadable', 'tries_unknown']) {
    const d = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/connect': (b, n) => (n === 1 ? refuse(code, { message: `Message of ${code}`, reason: `Fix of ${code}` }) : undefined) } }); await d.press(d.has('sessions', 'mod-connect')); await d.pass();
    assert.equal(d.posts().length, 1, `${code}: one POST`); assert.equal(d.step(), 'pass', code); assert.match(d.text(d.dlg()), new RegExp(`Message of ${code}`)); assert.match(d.text(d.dlg()), new RegExp(`Fix of ${code}`)); assert.equal(d.tid('con-pass').value, '', `${code}: the box is empty`);
    await d.pass(); assert.deepEqual(d.names().slice(1), ['modules/sessions/connect', 'modules/sessions/test'], `${code}: the passcode typed again sends the rest`);
  }
});
const REPO = () => [mod('repos', 'Repos', 'off', { instances: 'many' })];
const repoTo = async (d) => { await d.press(d.tid('con-add-repo')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); };
test('WLK-T5 s3 s4 held and locked at the module call, after a good save', async (t) => {
  t.after(restoreConsole);
  for (const [code, why] of [['held', 'Finish or stop the handover run first'], ['locked', 'Too many wrong passcodes: wait 15 minutes']]) {
    const d = await walkDesk({ modules: REPO(), start: 'connectors', replies: { 'POST /api/modules/repos/connect': refuse(code, { message: why, reason: `Fix of ${code}` }) } }); await repoTo(d); await d.pass();
    assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect'], `${code}: the chain stops at module, no test`); assert.match(d.text(d.dlg()), /Saved\./); assert.match(d.text(d.dlg()), /Repos is not connected/); assert.match(d.text(d.dlg()), new RegExp(why.split(':')[0])); assert.match(d.text(d.dlg()), new RegExp(`Fix of ${code}`)); assert.ok(d.dlg(), 'the window stays open'); assert.equal(d.st.list.length, 1, 'one row');
  }
});
