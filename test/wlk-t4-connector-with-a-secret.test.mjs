// WLK-T4 [sev:critical] Dev Desk T-0448: a connector with a secret goes through the steps; the secret and the passcode are in no value, text or attribute of the page.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 GitHub (name, login, gh folder, one secret): about, fields, secret, pass, test; Back keeps the fields; the secret box is empty when we come back and says "typed"
// s2 the calls in order: save, secret (with the id), module (off, not a fresh desk), test (with the id); the passcode in each change call and not in test
// s3 the id is the row of the same kind and name, also when another new row of the kind is in the answer (one that this walk did not make, listed first)
// s4 the secret and the passcode are in no value, text or attribute at any step after the press, nor in the address or a console call, and after close; the secret is in the one secret body only
// Red first: on main con-add-github opens the edit dialog with no walk-count (s1 fails at the first step check); no secret step exists.
// Mutants for the run agent: "box filled again on Back" (s1); "id = first new row" (s3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../src/connectors-contract.mjs';
import { walkDesk, mod, marker, restoreConsole } from './helpers/walk-kit.mjs';

const MODS = () => [mod('github', 'GitHub', 'off', { instances: 'many' })];
test('WLK-T4 s1 s2 s4 the steps, Back, the calls, and nothing of the secret or the passcode in the page', async (t) => {
  t.after(restoreConsole); const secret = marker(), pw = marker(); const d = await walkDesk({ modules: MODS(), start: 'connectors' });
  await d.press(d.tid('con-add-github')); assert.equal(d.step(), 'about'); assert.deepEqual(d.steps(), ['about', 'fields', 'secret', 'pass', 'test']); assert.equal(d.count(), 'Step 1 of 5'); assert.equal(d.tid('walk-back'), null, 'no Back at the first step');
  await d.press(d.tid('walk-next')); assert.equal(d.step(), 'fields'); d.fill({ name: 'my-login', login: 'someone' }); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'secret'); assert.equal(d.tid('con-s-token').getAttribute('type'), 'password'); assert.equal(d.tid('con-s-token').getAttribute('autocomplete'), 'off');
  assert.match(d.text(d.tid('walk-s-state-token')), /not set/); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); assert.deepEqual(d.scan(secret), [], 'the box is empty after Next'); assert.equal(d.posts().length, 0);
  await d.press(d.tid('walk-back')); assert.equal(d.step(), 'secret'); assert.equal(d.tid('con-s-token').value, '', 'the value is never put into a box again'); assert.match(d.text(d.tid('walk-s-state-token')), /typed/); assert.deepEqual(d.scan(secret), []);
  await d.press(d.tid('walk-back')); assert.equal(d.step(), 'fields'); assert.equal(d.tid('con-f-name').value, 'my-login', 'Back keeps what was typed'); assert.equal(d.tid('con-f-login').value, 'someone'); assert.equal(d.tid('con-f-token'), null, 'a secret has no field box');
  await d.press(d.tid('walk-next')); assert.equal(d.step(), 'secret'); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); d.type(d.tid('con-pass'), pw); assert.equal(d.posts().length, 0, '0 POST before con-save'); await d.press(d.tid('con-save'));
  assert.deepEqual(d.scan(secret), [], 'after the chain'); assert.deepEqual(d.scan(pw), [], 'the passcode left the box at the press'); const id = d.st.list[0].id;
  assert.deepEqual(d.posts().map((c) => c.path), ['/api/connectors', '/api/connectors/secret', '/api/modules/github/connect', '/api/connectors/test']);
  const [save, sec, mm, tst] = d.posts().map((c) => c.body); assert.equal(save.connector.name, 'my-login'); assert.equal(save.connector.id, undefined, 'no id on the first save'); assert.equal(save.passcode, pw); assert.deepEqual(sec, { id, field: 'token', value: secret, passcode: pw }); assert.deepEqual(mm, { passcode: pw }); assert.deepEqual(tst, { id });
  assert.deepEqual(d.inBodies(secret), ['/api/connectors/secret'], 'the secret is in its own call only'); assert.ok(!d.inBodies(pw).includes('/api/connectors/test')); assert.deepEqual(d.scan(secret), []); assert.deepEqual(d.scan(pw), []); assert.equal(d.result(), 'works');
  await d.press(d.tid('con-cancel')); assert.equal(d.dlg(), null); assert.deepEqual(d.scan(secret), [], 'after close'); assert.deepEqual(d.scan(pw), []); assert.deepEqual(d.consoleCalls, [], 'no console call');
});
test('WLK-T4 s3 the id is the row of the same kind and name, not the first new row', async (t) => {
  t.after(restoreConsole); const secret = marker(); let desk;
  const other = { id: 'c_aaaaaaaaaaaa', kind: 'github', name: 'another-window', login: 'zzz', secrets: { token: 'not set' }, test: null, fromConfig: [], live: true };
  const d = desk = await walkDesk({ modules: MODS(), start: 'connectors', replies: { 'POST /api/connectors': (b) => { desk.st.list.push(other, { ...b.connector, id: 'c_bbbbbbbbbbbb', secrets: { token: 'not set' }, test: null, fromConfig: [], live: true }); return { kinds: structuredClone(KINDS), connectors: structuredClone(desk.st.list), checklist: [], audit: [], broken: null, restart: false }; } } });
  await d.press(d.tid('con-add-github')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-login', login: 'someone' }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); await d.pass();
  const sec = d.posts().find((c) => c.path === '/api/connectors/secret'), tst = d.posts().find((c) => c.path === '/api/connectors/test'); assert.equal(sec?.body.id, 'c_bbbbbbbbbbbb'); assert.equal(tst?.body.id, 'c_bbbbbbbbbbbb');
});
