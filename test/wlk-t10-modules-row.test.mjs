// WLK-T10 [sev:high] Dev Desk T-0448: the Modules row: name, state, buttons, then why; one word for the state, from the desk's answer only.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 the children of .modhead in order: mod-open, mod-state, .modacts, .modmid; the buttons in order Test, Connect or Disconnect, Open list; why and fix are in .modmid
// s2 mod-state: the text is the word; data-state is the raw state; data-tone as today; one svg[aria-hidden="true"] with data-icon; the six lines: first that fits
// s3 the word comes from the answer only: a Test that fails on the row leaves the word, the result stays in mod-why and mod-fix
// s4 a kept choice of a live:false module: "connects at the next start" / "disconnects at the next start", icon dots; mod-next only when nothing is kept
// Red first: on main mod-state holds the raw word (on, found, failed) and has no svg or data-icon; the order of the children is name, state, mid, acts (s1 fails).
// Mutants for the run agent: "word follows the row Test" (s3); "on back as the word" (s2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkDesk, mod, refuse, restoreConsole } from './helpers/walk-kit.mjs';

const MODS = () => [
  mod('sessions', 'Sessions', 'on'), mod('ci', 'CI', 'off', { found: true }), mod('chat', 'Chat', 'failed', { reason: 'the key cannot be read', fix: 'set the key again' }), mod('claude', 'Claude accounts', 'starting'), mod('system', 'Machines', 'on', { status: { ok: false, why: 'one machine does not answer', fix: 'look at its key' } }),
  mod('github', 'GitHub', 'on', { instances: 'many' }), mod('public', 'Public address', 'off', { live: false, instances: 'many', want: true }), mod('notify', 'Notify', 'on', { live: false, instances: 'many', want: false }), mod('repos', 'Repos', 'off', { live: false, instances: 'many' })];
const LIST = () => [{ id: 'c_000000000001', kind: 'github', name: 'one', login: 'one', secrets: { token: 'again' }, test: null, fromConfig: [], live: true }];
const look = (d, k) => { const s = d.has(k, 'mod-state'); return [d.text(s), s.getAttribute('data-state'), s.getAttribute('data-tone'), s.querySelectorAll('svg[aria-hidden="true"]').length, s.querySelector('svg')?.getAttribute('data-icon')]; };
test('WLK-T10 s1 the order of the row: name, state, buttons, why', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: LIST() }); const head = d.row('chat').querySelector('.modhead'); const kids = head.kids.filter((k) => k.tagName !== '#TEXT');
  assert.deepEqual(kids.map((k) => k.getAttribute('data-testid') ?? (k.classList.contains('modacts') ? 'acts' : k.classList.contains('modmid') ? 'mid' : k.className)), ['mod-open', 'mod-state', 'acts', 'mid'], 'name, state, buttons, then why, fix and notes');
  assert.ok(d.text(d.has('chat', 'mod-why')) && d.has('chat', 'mod-why').closest('.modmid'), 'why in .modmid'); assert.match(d.text(d.has('chat', 'mod-fix')), /Set the key again/); assert.ok(d.has('chat', 'mod-fix').closest('.modmid'));
  const order = (k) => d.row(k).querySelector('.modhead .modacts').querySelectorAll('button').map((b) => b.getAttribute('data-testid')); assert.deepEqual(order('chat'), ['mod-test', 'mod-connect', 'mod-disconnect']); assert.deepEqual(order('sessions'), ['mod-test', 'mod-disconnect']); assert.deepEqual(order('repos'), ['mod-test', 'mod-connect', 'mod-many']); assert.deepEqual(order('github'), ['mod-test', 'mod-disconnect', 'mod-many']);
});
test('WLK-T10 s2 one word for each line: the first that fits, with its icon, raw state and tone', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: LIST() });
  assert.deepEqual(look(d, 'chat'), ['fails', 'failed', 'bad', 1, 'cross']); assert.deepEqual(look(d, 'system'), ['fails', 'on', 'warn', 1, 'cross'], 'on with status.ok false');
  assert.deepEqual(look(d, 'claude'), ['connecting', 'starting', 'run', 1, 'dots']); assert.deepEqual(look(d, 'github'), ['must be entered again', 'on', 'ok', 1, 'key'], 'on, and a connector of its kind has a secret in state again');
  assert.deepEqual(look(d, 'sessions'), ['connected', 'on', 'ok', 1, 'check']); assert.deepEqual(look(d, 'ci'), ['not connected', 'found', 'found', 1, 'ring']);
  assert.deepEqual(look(d, 'public').slice(0, 1), ['connects at the next start']); assert.deepEqual(look(d, 'notify').slice(0, 1), ['disconnects at the next start']);
  for (const k of ['public', 'notify']) assert.equal(look(d, k)[4], 'dots', `${k}: icon dots`); assert.equal(d.has('sessions', 'mod-state').querySelector('.moddot, .dot'), null, 'the old dot is gone'); assert.equal(d.has('sessions', 'mod-state').kids.filter((k) => k.tagName !== '#TEXT').length, 1, 'C9: one svg, and the word as text (a text is no child element)');
});
test('WLK-T10 s3 a failed Test on the row leaves the word; the result stays in why and fix', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: LIST(), replies: { 'POST /api/modules/ci/test': { ok: false, why: 'the folder is not there', fix: 'make the folder' }, 'POST /api/modules/sessions/test': { ok: false, why: 'it does not answer', fix: 'look' } } });
  await d.press(d.has('ci', 'mod-test')); assert.equal(d.text(d.has('ci', 'mod-state')), 'not connected'); assert.equal(d.has('ci', 'mod-state').getAttribute('data-state'), 'found'); assert.match(d.text(d.has('ci', 'mod-why')), /the folder is not there/); assert.match(d.text(d.has('ci', 'mod-fix')), /Make the folder/);
  await d.press(d.has('sessions', 'mod-test')); assert.equal(d.text(d.has('sessions', 'mod-state')), 'connected', 'the word is the desk answer, not the row Test'); assert.equal(d.has('sessions', 'mod-state').getAttribute('data-tone'), 'ok'); assert.match(d.text(d.has('sessions', 'mod-why')), /it does not answer/);
  assert.ok(d.has('ci', 'mod-why').closest('.modmid')); await d.press(d.has('ci', 'mod-test')); const kids = d.row('ci').querySelector('.modhead').kids.filter((k) => k.tagName !== '#TEXT'); assert.equal(kids.at(-1).classList.contains('modmid'), true, 'why stays right after the buttons');
});
test('WLK-T10 s4 mod-next shows only when no choice is kept', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: MODS(), list: LIST() }); assert.ok(d.has('repos', 'mod-next'), 'nothing kept: the note'); assert.match(d.text(d.has('repos', 'mod-next')), /takes effect at the next start/i); assert.equal(d.has('public', 'mod-next'), null, 'kept: the word says it'); assert.equal(d.has('notify', 'mod-next'), null);
  await d.press(d.has('repos', 'mod-connect')); await d.key(d.dlg(), 'Escape'); assert.equal(d.text(d.has('repos', 'mod-state')), 'not connected');
});
