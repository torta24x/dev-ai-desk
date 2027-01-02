// WLK-T8 [sev:high] Dev Desk T-0448: where the focus is at each step, what Enter and Esc do, and where the focus goes at close.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 focus: about = walk-next; fields = the first box; an empty required box = Next stays, "<Label> is missing" in con-fault (role alert), focus in that box; works or next = con-cancel; fails = walk-again
// s2 Enter in a box = the primary of that step only: at fields it goes to the next step and sends nothing; at pass it starts the chain
// s3 Esc = Cancel; focus goes back to the control with the same test id in the same row, else to mod-open of the row
// s4 walk-count has role status, con-fault has role alert
// Red first: on main the dialog has no walk-next, walk-step or walk-count; s1 fails at the first focus check, s3 at the missing step ids.
// Mutant for the run agent: "Enter at fields starts the chain" (s2 sees a POST).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, restoreConsole } from './helpers/walk-kit.mjs';

const MODS = () => [mod('deploy', 'Deploy', 'off', { fields: [{ key: 'stateFile', label: 'State file', type: 'path', required: true, value: null, from: 'fallback' }, { key: 'note', label: 'Note', type: 'text', required: false, value: '', from: 'page' }] }), mod('sessions', 'Sessions', 'off')];
test('WLK-T8 s1 s4 the focus of each step; an empty required box stays and says so', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS() }); await d.press(d.has('deploy', 'mod-connect')); assert.equal(d.step(), 'about'); assert.equal(d.active(), 'walk-next'); assert.equal(d.tid('walk-count').getAttribute('role'), 'status');
  await d.press(d.tid('walk-next')); assert.equal(d.step(), 'fields'); assert.equal(d.active(), 'con-f-stateFile', 'the first box'); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'fields', 'Next stays'); assert.match(d.fault(), /State file is missing/); assert.equal(d.tid('con-fault').getAttribute('role'), 'alert'); assert.equal(d.active(), 'con-f-stateFile'); assert.equal(d.posts().length, 0);
  d.type(d.tid('con-f-stateFile'), '/srv/made-up/state'); await d.press(d.tid('walk-next')); assert.equal(d.step(), 'pass'); await d.pass(); assert.equal(d.result(), 'works'); assert.equal(d.active(), 'con-cancel');
  const e = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off')], replies: { 'POST /api/modules/sessions/test': { ok: false, why: 'no answer', fix: 'look' } } }); await e.press(e.has('sessions', 'mod-connect')); await e.pass(); assert.equal(e.result(), 'fails'); assert.equal(e.active(), 'walk-again');
  const f = await walkDesk({ modules: [mod('public', 'Public address', 'off', { live: false })] }); await f.press(f.has('public', 'mod-connect')); await f.pass(); assert.equal(f.result(), 'next'); assert.equal(f.active(), 'con-cancel');
});
test('WLK-T8 s2 Enter is the primary of the step only', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS() }); await d.press(d.has('deploy', 'mod-connect')); await d.press(d.tid('walk-next')); d.type(d.tid('con-f-stateFile'), '/srv/made-up/state');
  await d.key(d.tid('con-f-stateFile'), 'Enter'); assert.equal(d.step(), 'pass', 'Enter at fields = Next'); assert.equal(d.posts().length, 0, 'and sends nothing');
  d.type(d.tid('con-pass'), 'made up words'); await d.key(d.tid('con-pass'), 'Enter'); assert.deepEqual(d.names(), ['modules/deploy/connect', 'modules/deploy/test'], 'Enter at pass = Connect');
});
test('WLK-T8 s3 Esc closes; the focus goes back to the row control, else to mod-open', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS() }); const b = d.has('sessions', 'mod-connect'); b.focus(); await d.press(b); assert.ok(d.dlg()); await d.key(d.dlg(), 'Escape'); assert.equal(d.dlg(), null); assert.equal(d.posts().length, 0);
  assert.equal(d.active(), 'mod-connect'); assert.equal(d.p.doc.activeElement.closest('.modrow').getAttribute('data-kind'), 'sessions', 'in the same row');
  await d.press(d.has('sessions', 'mod-connect')); await d.pass(); assert.equal(d.result(), 'works'); await d.press(d.tid('con-cancel')); assert.equal(d.dlg(), null); assert.equal(d.has('sessions', 'mod-connect'), null, 'the row says Disconnect now'); assert.equal(d.active(), 'mod-open'); assert.equal(d.p.doc.activeElement.closest('.modrow').getAttribute('data-kind'), 'sessions');
});
