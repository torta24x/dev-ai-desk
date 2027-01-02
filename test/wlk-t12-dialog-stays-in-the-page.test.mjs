// WLK-T12 [sev:high] Dev Desk T-0448: a redraw of the Connectors list does not take the open window out of the page.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 the window is open at fields; the screen draws again (show(), a Test press on a row, a list read): con-dlg is the same node, it was never removed (count of takes-out = 0), still open, what was typed is still in its box
// s2 the same while a chain runs: a call that answers after the list was drawn again leaves the same node
// Red first: main takes the window out and puts it back at connectors.js:110 (root.replaceChildren(...parts, d)): the count of takes-out is above 0 (s1 fails at "never removed").
// Mutant for the run agent: "replaceChildren with the dialog in the list" (s1 sees the count rise). The top layer itself (dialog:modal) is held by WLK-T13 in a real browser: the fake page has no showModal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, restoreConsole } from './helpers/walk-kit.mjs';

const ROWS = () => [{ id: 'c_000000000002', kind: 'repo', name: 'app', path: '/srv/made-up/app', secrets: {}, test: null, fromConfig: [], live: true }];
test('WLK-T12 s1 the same node, never taken out, through three draws', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [mod('repos', 'Repos', 'off', { instances: 'many' })], list: ROWS(), start: 'connectors' }); await d.press(d.tid('con-add-repo')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-app' }); const node = d.dlg(); assert.ok(node); assert.equal(d.removals.length, 0, 'before: none');
  await d.c.show(); assert.equal(d.dlg(), node, 'after show()'); assert.equal(d.removals.length, 0, 'show(): never taken out');
  await d.press(d.root.querySelector('[data-testid="con-test"]')); assert.equal(d.dlg(), node, 'after a Test press on a row'); assert.equal(d.removals.length, 0, 'Test press: never taken out');
  await d.m.refresh(); await d.c.show(); assert.equal(d.dlg(), node); assert.equal(d.removals.length, 0); assert.ok(node.hasAttribute('open'), 'still open'); assert.ok(d.root.contains?.(node) ?? true); assert.equal(d.tid('con-f-name').value, 'my-app', 'what was typed is still in its box'); assert.equal(d.step(), 'fields');
});
test('WLK-T12 s2 a late answer of a call leaves the same node', async (t) => {
  t.after(restoreConsole); let release; const hold = new Promise((r) => { release = r; }); const d = await walkDesk({ modules: [mod('repos', 'Repos', 'off', { instances: 'many' })], start: 'connectors', replies: { 'POST /api/connectors/test': () => hold.then(() => ({ test: { ok: true } })) } });
  await d.press(d.tid('con-add-repo')); await d.press(d.tid('walk-next')); d.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await d.press(d.tid('walk-next')); await d.pass(); const node = d.dlg(); await d.c.show(); assert.equal(d.dlg(), node); release(); await d.later1(); assert.equal(d.dlg(), node); assert.equal(d.removals.length, 0); assert.equal(d.result(), 'works');
});
