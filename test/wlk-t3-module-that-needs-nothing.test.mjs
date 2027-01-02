// WLK-T3 [sev:high] Dev Desk T-0448: Connect on a Modules row opens ONE window that goes step by step; a module that needs nothing: the pass step, then the test by itself.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 a module with no typed field and no secret: one dialog con-dlg at the step pass, "Step 1 of 2", one con-pass; con-save sends connect, then test, and nothing else; 0 POST before con-save
// s2 the test starts by itself (no second press), the result says "works", con-cancel says Close after the press
// s3 a module with typed fields: about, fields, pass; Next sends nothing; the values go in the connect call, test has {}
// s4 Cancel, Esc, the screen's hide() and a turn of the Settings strip close the window with 0 POST
// Red first: on main Connect opens a plain passcode dialog with no walk-count, walk-steps or walk-step (s1 fails at walk-count), and test is not sent by the dialog (s2).
// Mutants for the run agent: "test not started by itself" (s2); "a POST at Next" (s3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, PASS, restoreConsole } from './helpers/walk-kit.mjs';

const MODS = () => [mod('sessions', 'Sessions', 'off'), mod('ci', 'CI', 'off', { found: true, fields: [{ key: 'runsDir', label: 'Runs folder', type: 'path', required: true, configKey: 'ci.runsDir', value: '/srv/made-up/runs', from: 'config.json' }, { key: 'repo', label: 'Repo', type: 'text', required: false, value: 'someone/app', from: 'page' }] })];
test('WLK-T3 s1 s2 a module that needs nothing: the pass step, Connect, then the test by itself', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS() }); await d.press(d.has('sessions', 'mod-connect'));
  assert.equal(d.root.querySelectorAll('dialog').length, 1, 'one dialog'); assert.ok(d.dlg()); assert.equal(d.step(), 'pass'); assert.equal(d.count(), 'Step 1 of 2'); assert.equal(d.tid('walk-count').getAttribute('role'), 'status'); assert.deepEqual(d.steps(), ['pass', 'test']);
  assert.equal(d.root.querySelectorAll('[data-testid="con-pass"]').length, 1, 'one passcode box'); assert.equal(d.posts().length, 0, 'no POST before con-save'); assert.ok(d.tid('walk-about'), 'the pass step also shows the about text');
  await d.pass(); assert.deepEqual(d.posts(), [{ method: 'POST', path: '/api/modules/sessions/connect', body: { passcode: PASS } }, { method: 'POST', path: '/api/modules/sessions/test', body: {} }], 'connect, then test; test has no passcode');
  assert.equal(d.result(), 'works'); assert.match(d.text(d.tid('walk-result')), /Connected/); assert.equal(d.text(d.tid('con-cancel')), 'Close'); assert.ok(d.root.querySelectorAll('[data-testid="con-pass"]').length <= 1, 'C4: never a second passcode box (the result step needs none)');
  await d.press(d.tid('con-cancel')); assert.equal(d.dlg(), null); assert.equal(d.text(d.has('sessions', 'mod-state')), 'connected');
});
test('WLK-T3 s3 fields: Next sends nothing; the typed value goes in the connect call', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS() }); await d.press(d.has('ci', 'mod-connect'));
  assert.deepEqual(d.steps(), ['about', 'fields', 'pass', 'test']); assert.equal(d.step(), 'about'); assert.equal(d.count(), 'Step 1 of 4'); assert.match(d.text(d.tid('walk-about')), /About CI/);
  assert.match(d.text(d.dlg()), /\/srv\/made-up\/runs/, 'the value of config.json is read only'); assert.equal(d.tid('con-f-runsDir'), null, 'and has no box'); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'fields'); assert.equal(d.count(), 'Step 2 of 4');
  assert.equal(d.tid('con-f-repo').value, 'someone/app'); d.type(d.tid('con-f-repo'), 'someone/other'); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); assert.equal(d.posts().length, 0, 'Next sent nothing');
  await d.pass(); assert.deepEqual(d.posts().map((c) => [c.path, c.body]), [['/api/modules/ci/connect', { passcode: PASS, values: { repo: 'someone/other' } }], ['/api/modules/ci/test', {}]]);
});
test('WLK-T3 s4 Cancel, Esc, hide() and a turn of the strip send nothing', async (t) => {
  t.after(restoreConsole);
  for (const way of ['cancel', 'esc', 'hide', 'strip']) {
    const d = await walkDesk({ modules: MODS() }); await d.press(d.has('sessions', 'mod-connect')); assert.ok(d.dlg(), way); d.type(d.tid('con-pass'), PASS);
    if (way === 'cancel') await d.press(d.tid('con-cancel')); else if (way === 'esc') await d.key(d.dlg(), 'Escape'); else if (way === 'hide') d.m.page.hide(); else await d.press(d.tid('set-connectors'));
    await d.later1(); assert.equal(d.dlg(), null, `${way}: closed`); assert.equal(d.posts().length, 0, `${way}: 0 POST`); assert.deepEqual(d.scan(PASS), [], `${way}: the passcode is nowhere`);
  }
});
