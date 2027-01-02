// WLK-T7 [sev:critical] Dev Desk T-0448: the life of the passcode and of an unsent secret in the page.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 the passcode is kept while a half-done chain stands in an open window: the retry of a change call sends it with no pass step; a retry of `test` alone needs none either
// s2 idle: the window calls later(fn, 300000) at open and at each keydown and click; only the newest fn acts; an older fn does nothing; after the drop a retry with a change call opens the pass step, a retry of test alone does not
// s3 page hidden, pagehide, a call with no answer, a refusal of the door: each drops it (the retry opens the pass step)
// s4 close by Cancel, Esc, hide() or a turn of the strip drops it: the next window sends only the new passcode
// s5 the unsent secret goes at the idle drop; Back from the pass step empties the box
// s6 a typed secret, then "Connect without one" or Back out of it, with the idle drop before or after: nothing typed for one subject is asked for, kept or sent for the other; Connect goes on
// Red first: on main no later(fn, 300000) is called (s2 fails at "an idle call was made"), there is no walk-again or pass step id (s1).
// Mutants for the run agent: "timer never drops" (s2); "drop at close taken out" (s4); "hidden ignored" (s3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, marker, refuse, PASS, IDLE, restoreConsole } from './helpers/walk-kit.mjs';

const halfDone = () => walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/connect': (b, n) => (n === 1 ? refuse('needs_off', { message: 'Connect Claude accounts first' }, 409) : undefined) } });
const testFails = () => walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/test': (b, n) => (n === 1 ? { ok: false, why: 'it does not answer', fix: 'look at the log' } : undefined) } });
const toHalf = async (d, pw = PASS) => { await d.press(d.has('sessions', 'mod-connect')); await d.pass(pw); assert.ok(d.dlg(), 'the window stays open'); };
test('WLK-T7 s1 kept while a half-done chain stands: no pass step on the retry', async (t) => {
  t.after(restoreConsole); const d = await halfDone(); await toHalf(d, 'first words'); assert.match(d.text(d.dlg()), /Not connected/); await d.press(d.tid('walk-again')); assert.notEqual(d.step(), 'pass');
  assert.deepEqual(d.posts().map((c) => [c.path, c.body.passcode]), [['/api/modules/sessions/connect', 'first words'], ['/api/modules/sessions/connect', 'first words'], ['/api/modules/sessions/test', undefined]], 'the retry is save, test, with the kept passcode');
  const e = await testFails(); await toHalf(e); assert.equal(e.result(), 'fails'); await e.press(e.tid('walk-again')); assert.equal(e.names().filter((x) => x === 'modules/sessions/test').length, 2); assert.equal(e.names().filter((x) => x === 'modules/sessions/connect').length, 1, 'test alone: no connect again');
});
test('WLK-T7 s2 idle: the newest later fn drops, an older one does nothing', async (t) => {
  t.after(restoreConsole); let d = await halfDone(); await toHalf(d); const n = d.idle().length; assert.ok(n >= 1, 'later(fn, 300000) was called at open'); d.p.fire(d.dlg(), 'keydown', { key: 'a' }); d.p.fire(d.dlg(), 'click');
  assert.ok(d.idle().length >= n + 2, 'each keydown and click calls later again'); await d.fireIdle('oldest'); assert.ok(d.tid('walk-again'), 'the retry control is there'); await d.press(d.tid('walk-again')); assert.notEqual(d.step(), 'pass', 'an older fn does nothing');
  d = await halfDone(); await toHalf(d); d.p.fire(d.dlg(), 'click'); await d.fireIdle('newest'); await d.press(d.tid('walk-again')); assert.equal(d.step(), 'pass', 'after the drop a retry with a change call opens the pass step');
  const e = await testFails(); await toHalf(e); await e.fireIdle('newest'); await e.press(e.tid('walk-again')); assert.notEqual(e.step(), 'pass', 'a retry of test alone needs no passcode'); assert.equal(e.names().filter((x) => x === 'modules/sessions/test').length, 2);
});
test('WLK-T7 s3 hidden, pagehide, no answer and a refusal of the door each drop it', async (t) => {
  t.after(restoreConsole);
  for (const way of ['hidden', 'pagehide', 'noanswer', 'door']) {
    let d; if (way === 'noanswer') d = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/connect': (b, n) => (n === 1 ? new Error('network down') : undefined) } }); else if (way === 'door') d = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/connect': (b, n) => (n === 1 ? refuse('bad_passcode', { message: 'Wrong passcode' }) : undefined) } }); else d = await halfDone();
    await toHalf(d); if (way === 'hidden') { await d.hidden(true); await d.hidden(false); } else if (way === 'pagehide') await d.pagehide();
    if (way === 'noanswer') assert.match(d.text(d.dlg()), /The desk did not answer/); if (way === 'door') assert.equal(d.tid('con-pass').value, '');
    if (way === 'door') { assert.equal(d.step(), 'pass'); continue; } await d.press(d.tid('walk-again') ?? d.tid('con-save')); assert.equal(d.step(), 'pass', `${way}: the retry opens the pass step first`);
  }
});
test('WLK-T7 s4 a close drops the passcode: the next window sends only the new one', async (t) => {
  t.after(restoreConsole);
  for (const way of ['cancel', 'esc', 'hide', 'strip']) {
    const old = marker(), fresh = marker(), d = await halfDone(); await toHalf(d, old);
    if (way === 'cancel') await d.press(d.tid('con-cancel')); else if (way === 'esc') await d.key(d.dlg(), 'Escape'); else if (way === 'hide') { d.m.page.hide(); await d.m.page.show(); } else { await d.toConnectors(); await d.toModules(); }
    assert.equal(d.dlg(), null, way); assert.deepEqual(d.scan(old), [], `${way}: nowhere in the page`); const sent = d.posts().length; await d.press(d.has('sessions', 'mod-connect')); assert.equal(d.step(), 'pass', `${way}: a new window asks again`); await d.pass(fresh);
    assert.deepEqual(d.posts().slice(sent).map((c) => c.body.passcode), [fresh, undefined], `${way}: only the new passcode`); assert.deepEqual(d.inBodies(old), ['/api/modules/sessions/connect'], `${way}: the old one is in its one call only`);
  }
});
test('WLK-T7 s5 the unsent secret goes at the idle drop; Back from the pass step empties the box', async (t) => {
  t.after(restoreConsole); const secret = marker(); const d = await walkDesk({ modules: [mod('github', 'GitHub', 'off', { instances: 'many' })], start: 'connectors', replies: { 'POST /api/connectors': (b, n) => (n === 1 ? refuse('bad_passcode', { message: 'Wrong passcode' }) : undefined) } });
  await d.press(d.tid('con-add-github')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-login', login: 'someone' }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next'));
  d.type(d.tid('con-pass'), 'half typed'); await d.press(d.tid('walk-back')); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); assert.equal(d.tid('con-pass').value, '', 'Back from pass emptied the box');
  await d.pass(); assert.equal(d.posts().length, 1, 'the door refused the save'); await d.fireIdle('newest'); await d.pass(); assert.deepEqual(d.inBodies(secret), [], 'the unsent secret was dropped and is in no request'); assert.deepEqual(d.scan(secret), []);
});
test('WLK-T7 s6 a change of subject takes the typed secret with it, idle or not', async (t) => {
  t.after(restoreConsole);
  for (const idle of ['before', 'after', 'never']) { // the connector has a token, the module has none
    const secret = marker(), d = await walkDesk({ modules: [mod('github', 'GitHub', 'off', { instances: 'many' })] }); await d.press(d.has('github', 'mod-connect')); await d.press(d.tid('walk-next')); d.fill({ name: 'a', login: 'someone' }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-back'));
    if (idle === 'before') await d.fireIdle(); await d.press(d.tid('walk-skip')); if (idle === 'after') await d.fireIdle(); assert.equal(d.step(), 'pass'); await assert.doesNotReject(d.pass(), `${idle}: Connect does not crash`);
    assert.deepEqual(d.names(), ['modules/github/connect', 'modules/github/test'], `${idle}: Connect goes on`); assert.equal(d.result(), 'works'); assert.deepEqual(d.inBodies(secret), []);
  }
  for (const idle of [true, false]) { // the module has a secret, the connector (a repo) has none
    const secret = marker(), d = await walkDesk({ modules: [mod('repos', 'Repos', 'off', { instances: 'many', secrets: [{ key: 'hook', label: 'Hook', set: false }] })] }); await d.press(d.has('repos', 'mod-connect')); await d.press(d.tid('walk-next')); await d.press(d.tid('walk-skip')); assert.equal(d.step(), 'secret'); d.type(d.tid('con-s-hook'), secret); await d.press(d.tid('walk-back')); if (idle) await d.fireIdle();
    await d.press(d.tid('walk-back')); assert.equal(d.step(), 'fields'); d.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await d.press(d.tid('walk-next')); await assert.doesNotReject(d.pass(), `Back, idle ${idle}: Connect does not crash`); assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect', 'connectors/test'], `Back, idle ${idle}: Connect goes on`); assert.equal(d.result(), 'works'); assert.deepEqual(d.inBodies(secret), []);
  }
  // one key on both sides: the secret of the module is not the token of the connector
  const secret = marker(), d = await walkDesk({ modules: [mod('github', 'GitHub', 'off', { instances: 'many', secrets: [{ key: 'token', label: 'Key', set: false }] })] }); await d.press(d.has('github', 'mod-connect')); await d.press(d.tid('walk-next')); await d.press(d.tid('walk-skip')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-back')); await d.press(d.tid('walk-back'));
  d.fill({ name: 'a', login: 'someone' }); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'secret'); assert.match(d.text(d.tid('walk-s-state-token')), /not set/); await d.press(d.tid('walk-next')); await d.pass(); assert.deepEqual(d.inBodies(secret), [], 'it never crosses'); assert.equal(d.result(), 'works');
});
