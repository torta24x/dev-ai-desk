// WLK-T9 [sev:high] Dev Desk T-0448: only three controls open the walk; every other button keeps its one dialog with one passcode.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 mod-connect, con-add-<kind>, con-first-<kind> open the walk: walk-steps, walk-step, one con-dlg
// s2 con-edit, mod-save, con-set-<key>, mod-set-<key>, Take out (con-drop, mod-drop), Remove, Disconnect, Delete data: one con-dlg, one con-pass, no walk-steps, no walk-step; Remove goes out as one POST with the passcode, no test
// s3 with isOwner false no opener is on the page (the desk refuses every route; nothing is sent beyond the one GET /api/connectors that main sends too)
// Red first: s1 fails on main at walk-steps (no such node); s2 is green on main by design (it holds what must not change); s3 is green on main by design.
// Mutant for the run agent: "Remove sent through the walk" (s2 sees walk-steps or a test POST).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, PASS, restoreConsole } from './helpers/walk-kit.mjs';

const MODS = () => [mod('sessions', 'Sessions', 'on', { data: ['sessions-kept'] }), mod('ci', 'CI', 'on', { fields: [{ key: 'repo', label: 'Repo', type: 'text', required: false, value: 'someone/app', from: 'page' }] }), mod('chat', 'Chat', 'on', { secrets: [{ key: 'chatKey', label: 'Chat key', set: true }, { key: 'hook', label: 'Hook', set: false }] }), mod('docs', 'Docs', 'off', { data: ['docs-kept'] }), mod('github', 'GitHub', 'off', { instances: 'many' })];
const ROWS = () => [{ id: 'c_000000000001', kind: 'github', name: 'one', login: 'one', secrets: { token: 'set' }, test: null, fromConfig: [], live: true }, { id: 'c_000000000002', kind: 'repo', name: 'app', path: '/srv/made-up/app', secrets: {}, test: null, fromConfig: [], live: true }];
const one = (d, why) => { assert.equal(d.root.querySelectorAll('dialog').length, 1, `${why}: one dialog`); assert.equal(d.root.querySelectorAll('[data-testid="con-pass"]').length, 1, `${why}: one passcode box`); assert.equal(d.tid('walk-steps'), null, `${why}: no walk-steps`); assert.equal(d.tid('walk-step'), null, `${why}: no walk-step`); };
test('WLK-T9 s1 the three openers open the walk', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: ROWS() });
  await d.press(d.has('docs', 'mod-connect')); assert.ok(d.tid('walk-steps') && d.tid('walk-step'), 'mod-connect'); assert.equal(d.root.querySelectorAll('dialog').length, 1); await d.key(d.dlg(), 'Escape');
  await d.toConnectors(); await d.press(d.tid('con-add-github')); assert.ok(d.tid('walk-steps'), 'con-add-github'); assert.equal(d.root.querySelectorAll('dialog').length, 1); await d.key(d.dlg(), 'Escape');
  const e = await walkDesk({ modules: MODS(), start: 'connectors', checklist: [{ id: 'passcode', done: true }, { id: 'github', kind: 'github', done: false }] }); assert.ok(e.tid('con-first-github'), 'first-run list'); await e.press(e.tid('con-first-github')); assert.ok(e.tid('walk-steps'), 'con-first-github');
});
test('WLK-T9 s2 every other button keeps its one dialog and its one passcode', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: ROWS() }); const close = async () => { await d.key(d.dlg(), 'Escape'); assert.equal(d.dlg(), null); };
  await d.press(d.has('ci', 'mod-open')); await d.press(d.has('ci', 'mod-save')); one(d, 'mod-save'); await close();
  await d.press(d.has('chat', 'mod-open')); d.type(d.has('chat', 'mod-s-hook').querySelector('input'), 'made up value'); await d.press(d.has('chat', 'mod-set-hook')); one(d, 'mod-set'); await close(); await d.press(d.has('chat', 'mod-drop-chatKey')); one(d, 'mod-drop'); await close();
  await d.press(d.has('sessions', 'mod-disconnect')); one(d, 'Disconnect'); await close(); await d.press(d.has('docs', 'mod-open')); await d.press(d.has('docs', 'mod-delete')); one(d, 'Delete data'); await close();
  await d.toConnectors(); const row = (n) => d.root.querySelector(`[data-testid="con-row"][data-id="c_00000000000${n}"]`); // by id: the cards run in the order of the kinds, repo before github
  await d.press(row(2).querySelector('[data-testid="con-edit"]')); one(d, 'con-edit'); await close(); d.type(row(1).querySelector('[data-testid="con-secret"]'), 'made up value'); await d.press(row(1).querySelector('[data-testid="con-set-token"]')); one(d, 'con-set'); await close();
  await d.press(row(1).querySelector('[data-testid="con-drop-token"]')); one(d, 'con-drop'); await close(); const was = d.posts().length; await d.press(row(2).querySelector('[data-testid="con-remove"]')); one(d, 'Remove'); await d.pass(); assert.deepEqual(d.posts().slice(was), [{ method: 'POST', path: '/api/connectors/remove', body: { id: 'c_000000000002', passcode: PASS } }], 'Remove: one POST, no test');
});
test('WLK-T9 s3 a person who is not the owner has no opener', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: ROWS(), owner: false, checklist: [{ id: 'github', kind: 'github', done: false }] }); const ids = ['mod-connect', 'con-add-github', 'con-first-github', 'con-add-repo'];
  for (const x of ids) assert.equal(d.root.querySelector(`[data-testid="${x}"]`), null, x); assert.deepEqual(d.sent.filter((c) => c.method !== 'GET' || c.path !== '/api/connectors'), [], 'no more than main sends: at most the one read of the Connectors list, which the desk refuses'); assert.ok(d.sent.length <= 1); assert.equal(d.root.querySelectorAll('dialog').length, 0);
});
