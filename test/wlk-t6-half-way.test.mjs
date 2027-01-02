// WLK-T6 [sev:high] Dev Desk T-0448: a chain that stops half way: the retry sends only what is left, and never adds a second row.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 the secret is refused (bad_secret): "Saved. The Token is not set", step secret; the retry sends the secret again, module, test; no second add
// s2 the test fails: why and fix, Back to fields, change a field, Next: save WITH the id, one row, no pass step, module is not sent again
// s3 save with no answer: "The desk did not answer" (no text of the error); the list is read; the row is found; a later save carries the id, so one row only
// s4 an address field changed on a second save: the desk takes the token out; the secret step opens again with an empty box
// s5 a save with no answer, and a second window added the same name with another login, or with another gh folder only (both ways): that row is never taken, no secret goes to it, the name is said to be there
// s6 A, then B (applied, no answer), then A typed again: A is saved again, and the token that B took out is asked again
// s7 the same for a module: B has no answer, A typed back is sent again
// s8 a save with no answer and a list that cannot be read, then "Connect without one": the module walk goes on
// Red first: on main there is no walk and no id carried between calls; the first step check fails (no walk-step).
// Mutants for the run agent: "retry without id" (s2, s3 see a second add); "pass step asked again" (s2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, marker, refuse, restoreConsole } from './helpers/walk-kit.mjs';

const GH = () => [mod('github', 'GitHub', 'off', { instances: 'many' })], REPO = () => [mod('repos', 'Repos', 'off', { instances: 'many' })];
const ghTo = async (d, secret) => { await d.press(d.tid('con-add-github')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-login', login: 'someone' }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); };
const repoTo = async (d) => { await d.press(d.tid('con-add-repo')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await d.press(d.tid('walk-next')); };
const rows = (d, kind, name) => d.st.list.filter((r) => r.kind === kind && r.name === name).length;
test('WLK-T6 s1 the secret is refused after the save: the row says so, the retry is secret, module, test', async (t) => {
  t.after(restoreConsole); const s1 = marker(), s2 = marker(); const d = await walkDesk({ modules: GH(), start: 'connectors', replies: { 'POST /api/connectors/secret': (b, n) => (n === 1 ? refuse('bad_secret', { message: 'not a good token' }, 400) : undefined) } });
  await ghTo(d, s1); await d.pass(); assert.deepEqual(d.names(), ['connectors', 'connectors/secret'], 'stops at the first call that fails'); assert.match(d.text(d.dlg()), /Saved\. The Token is not set/); assert.match(d.text(d.dlg()), /not a good token/); assert.equal(d.step(), 'secret');
  d.type(d.tid('con-s-token'), s2); await d.press(d.tid('walk-next')); if (d.step() === 'pass') await d.pass(); assert.deepEqual(d.names(), ['connectors', 'connectors/secret', 'connectors/secret', 'modules/github/connect', 'connectors/test'], 'no second add');
  assert.equal(rows(d, 'github', 'my-login'), 1); assert.equal(d.posts().filter((c) => c.path === '/api/connectors/secret').at(-1).body.value, s2, 'typed again, not the refused one'); assert.deepEqual(d.inBodies(s1), ['/api/connectors/secret']);
});
test('WLK-T6 s2 the test fails: Back to fields, change, save with the id; one row; no pass step; module not sent again', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: REPO(), start: 'connectors', replies: { 'POST /api/connectors/test': (b, n) => (n === 1 ? { test: { ok: false, why: 'the folder is not there', fix: 'make the folder' } } : undefined) } });
  await repoTo(d); await d.pass(); assert.equal(d.result(), 'fails'); assert.match(d.text(d.tid('walk-why')), /the folder is not there/); assert.match(d.text(d.tid('walk-fix')), /make the folder/i); const id = d.st.list[0].id;
  await d.press(d.tid('walk-fields')); assert.equal(d.step(), 'fields'); assert.equal(d.tid('con-f-path').value, '/srv/made-up/my-app'); d.type(d.tid('con-f-path'), '/srv/made-up/other'); await d.press(d.tid('walk-next')); assert.notEqual(d.step(), 'pass', 'the passcode is kept: no pass step');
  assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect', 'connectors/test', 'connectors', 'connectors/test'], 'save with id, then test; module is not sent again'); const again = d.posts()[3].body.connector; assert.equal(again.id, id); assert.equal(again.path, '/srv/made-up/other'); assert.equal(d.st.list.length, 1, 'one row'); assert.equal(d.result(), 'works');
});
test('WLK-T6 s3 a save with no answer: the row is found in the list, no second add', async (t) => {
  t.after(restoreConsole); let desk; const d = desk = await walkDesk({ modules: REPO(), start: 'connectors', replies: { 'POST /api/connectors': (b, n) => { if (n > 1) return undefined; desk.st.list.push({ ...b.connector, id: 'c_cccccccccccc', secrets: {}, test: null, fromConfig: [], live: true }); return new Error('socket hang up at 10.9.8.7'); } } });
  await repoTo(d); const was = d.gets(); await d.pass(); assert.match(d.fault() ?? d.text(d.dlg()), /The desk did not answer/); assert.ok(!/socket hang up|10\.9\.8\.7/.test(d.text(d.root)), 'no text of the error'); assert.ok(d.gets() > was, 'the lists are read again');
  const retry = d.tid('walk-again') ?? d.tid('con-save') ?? d.tid('walk-next'); await d.press(retry); if (d.step() === 'pass') await d.pass();
  for (const c of d.posts().slice(1).filter((c) => c.path === '/api/connectors')) assert.equal(c.body.connector.id, 'c_cccccccccccc', 'a later save carries the id'); assert.equal(rows(d, 'repo', 'my-app'), 1); assert.ok(d.posts().some((c) => c.path === '/api/connectors/test' && c.body.id === 'c_cccccccccccc'), 'the test uses the found id');
});
test('WLK-T6 s4 an address field changed: the token goes, the secret step opens again, empty', async (t) => {
  t.after(restoreConsole); const secret = marker(); const d = await walkDesk({ modules: GH(), start: 'connectors', replies: { 'POST /api/connectors/test': (b, n) => (n === 1 ? { test: { ok: false, why: 'login not known', fix: 'check the login' } } : undefined) } });
  await ghTo(d, secret); await d.pass(); assert.equal(d.result(), 'fails'); await d.press(d.tid('walk-fields')); d.type(d.tid('con-f-login'), 'someone-else');
  for (let i = 0; i < 8 && !(d.step() === 'secret' && /not set|must be entered again/.test(d.text(d.tid('walk-s-state-token')) ?? '')); i++) { const n = d.tid('walk-next'); if (!n) break; await d.press(n); if (d.step() === 'pass') await d.pass(); }
  assert.equal(d.step(), 'secret'); assert.equal(d.tid('con-s-token').value, ''); assert.match(d.text(d.tid('walk-s-state-token')), /not set|must be entered again/); assert.equal(d.st.list.length, 1); assert.equal(d.st.list[0].secrets.token, 'not set');
});
test('WLK-T6 s5 a save with no answer never takes the row of another window', async (t) => {
  t.after(restoreConsole);
  for (const [mine, theirs] of [[{ login: 'mine' }, { login: 'other-login' }], [{ login: 'mine' }, { login: 'mine', configDir: '~/gh-other' }], [{ login: 'mine', configDir: '~/gh-mine' }, { login: 'mine' }]]) {
    const secret = marker(); let desk; const d = desk = await walkDesk({ modules: GH(), start: 'connectors', replies: { 'POST /api/connectors': (b, n) => { if (n > 1) return undefined; desk.st.list.push({ id: 'c_dddddddddddd', kind: 'github', name: 'a', ...theirs, secrets: { token: 'not set' }, test: null, fromConfig: [], live: true }); return new Error('gone'); } } });
    await d.press(d.tid('con-add-github')); await d.press(d.tid('walk-next')); d.fill({ name: 'a', ...mine }); await d.press(d.tid('walk-next')); d.type(d.tid('con-s-token'), secret); await d.press(d.tid('walk-next')); await d.pass(); assert.equal(d.result(), 'fails');
    await d.press(d.tid('walk-again')); if (d.step() === 'pass') await d.pass();
    assert.deepEqual(d.inBodies(secret), [], 'no secret goes to the row of the other window'); assert.deepEqual(d.names(), ['connectors', 'connectors'], 'the new save is the only call'); assert.equal(d.posts()[1].body.connector.id, undefined);
    assert.equal(d.step(), 'fields'); assert.match(d.fault(), /Name: this name is there already/); assert.equal(d.st.list[0].secrets.token, 'not set'); assert.equal(d.st.list.length, 1);
  }
});
test('WLK-T6 s6 a second save that was applied but not answered, then the first value again: saved again, and the token is asked again', async (t) => {
  t.after(restoreConsole); const secret = marker(), fresh = marker(); const d = await walkDesk({ modules: GH(), start: 'connectors', replies: { 'POST /api/connectors': (b, n) => (n === 2 ? 'applied' : undefined), 'POST /api/connectors/test': (b, n) => (n === 1 ? { test: { ok: false, why: 'login not known', fix: null } } : undefined) } });
  await ghTo(d, secret); await d.pass(); assert.equal(d.st.list[0].secrets.token, 'set'); await d.press(d.tid('walk-fields')); d.type(d.tid('con-f-login'), 'second'); await d.press(d.tid('walk-next')); assert.match(d.text(d.tid('walk-why')), /did not answer/); assert.equal(d.st.list[0].login, 'second'); assert.equal(d.st.list[0].secrets.token, 'not set');
  await d.press(d.tid('walk-fields')); d.type(d.tid('con-f-login'), 'someone'); await d.press(d.tid('walk-next')); if (d.step() === 'pass') await d.pass();
  assert.equal(d.names().filter((x) => x === 'connectors').length, 3, 'the shown value is saved again'); assert.equal(d.st.list[0].login, 'someone'); assert.equal(d.result(), null, 'not Connected with no token'); assert.equal(d.step(), 'secret'); assert.match(d.fault(), /The new address took the Token out/); assert.match(d.text(d.tid('walk-s-state-token')), /not set/);
  d.type(d.tid('con-s-token'), fresh); await d.press(d.tid('walk-next')); if (d.step() === 'pass') await d.pass(); assert.equal(d.result(), 'works'); assert.equal(d.st.list[0].secrets.token, 'set'); assert.equal(d.names().filter((x) => x === 'connectors').length, 3, 'a good save ends the doubt'); assert.equal(d.st.list.length, 1);
});
test('WLK-T6 s7 a module: the second connect has no answer, the first value typed back is sent again', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off', { fields: [{ key: 'folder', label: 'Folder', type: 'text', value: '' }] })], replies: { 'POST /api/modules/sessions/connect': (b, n) => (n === 2 ? 'applied' : undefined), 'POST /api/modules/sessions/test': (b, n) => (n === 1 ? { ok: false, why: 'not there', fix: null } : undefined) } });
  await d.press(d.has('sessions', 'mod-connect')); await d.press(d.tid('walk-next')); d.fill({ folder: '/srv/one' }); await d.press(d.tid('walk-next')); await d.pass(); assert.equal(d.result(), 'fails');
  for (const folder of ['/srv/two', '/srv/one']) { await d.press(d.tid('walk-fields')); d.fill({ folder }); await d.press(d.tid('walk-next')); if (d.step() === 'pass') await d.pass(); }
  assert.deepEqual(d.posts().filter((c) => c.path.endsWith('/connect')).map((c) => c.body.values?.folder), ['/srv/one', '/srv/two', '/srv/one'], 'what the window shows is what the desk has'); assert.equal(d.result(), 'works');
});
test('WLK-T6 s8 no answer, no list, then Connect without one: the module walk goes on', async (t) => {
  t.after(restoreConsole); let dead = false; const d = await walkDesk({ modules: REPO(), replies: { 'GET /api/connectors': () => (dead ? new Error('gone') : undefined), 'POST /api/connectors': () => { dead = true; return new Error('gone'); } } });
  await d.press(d.has('repos', 'mod-connect')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await d.press(d.tid('walk-next')); await d.pass(); assert.equal(d.result(), 'fails');
  await d.press(d.tid('walk-fields')); await d.press(d.tid('walk-skip')); dead = false; await assert.doesNotReject(d.pass(), 'Connect does not crash'); assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect', 'modules/repos/test']); assert.equal(d.result(), 'works');
});
