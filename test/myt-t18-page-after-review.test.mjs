// MYT-T18 [sev:high] Dev Desk T-0429: the fixes after the review, page side (public/my-time.js on the fake DOM).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T18 s1 a past day is only read: no control that edits shows, its limit is text, and back on today they are there. s2 what is sent is made from setup, never from the shown rows.
// MYT-T18 s3 no beat from a browser that a program drives, nor where no person was ever chosen. s4 the question of Delete my time data says what goes. s5 a closed bar comes back when the same stage speaks for another limit.
// Mutants: plain() from view.groups; one control left; webdriver not asked; chosen not asked; the closed bar known by its stage only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, all, byId, clone, mount, one, settle, txt } from './fixtures/my-time/page.mjs';

const A = 'g0000000a', B = 'g0000000b', P = '/api/my-time';
const seen = (n) => { for (let x = n; x; x = x.parentNode) if (x.hidden) return false; return true; };
const SETUP = { groups: VIEW.groups.map(({ id, name, limitMin, members }) => ({ id, name, limitMin, members })), settings: VIEW.settings };
const pastOf = () => { const v = clone(VIEW); v.day = '2026-12-26'; v.groups[0].limitMin = 90; v.groups[0].name = 'Old name'; v.groups[2].running = null; v.setup = clone(SETUP); return v; };
const EDITS = ['mt-limit', 'mt-start', 'mt-add', 'mt-put', 'mt-rename', 'mt-delete-group', 'mt-member-kind', 'mt-member-name', 'mt-member-x', 'mt-new-group', 'mt-settings-btn', 'mt-delete', 'mt-settings'];

test('MYT-T18 s1 a past day is only read: no editing control shows; its limit is text; today has them again', async () => {
  const p = await mount({ get: (path) => (path.includes('day=2026-12-26') ? pastOf() : null) }); await p.page.prime(); await p.page.show(); for (const n of ['Group A', 'Other']) await p.press(one(p.row(n), 'mt-open')); await p.press(one(p.root, 'mt-settings-btn')); await p.press(one(p.root, 'mt-week-btn'));
  for (const id of EDITS) assert.ok(byId(p.root, id).some(seen), `${id} shows today`); await p.press(byId(p.root, 'mt-week-day')[2]);
  assert.deepEqual(EDITS.filter((id) => byId(p.root, id).some(seen)), [], 'hidden on a past day'); assert.equal(all(p.root, (n) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(n.tagName) && seen(n)).length, 0, 'no field at all');
  const row = p.row('Old name'), text = one(row, 'mt-limit-text'); assert.ok(seen(text)); assert.equal(txt(text), '1:30', 'the limit of that day'); assert.ok(byId(row, 'mt-part').some(seen), 'the parts can be read'); assert.deepEqual(byId(row, 'mt-member').filter(seen).map(txt), ['alpha']);
  await p.press(one(p.root, 'mt-today')); await p.press(one(p.root, 'mt-settings-btn')); for (const id of EDITS) assert.ok(byId(p.root, id).some(seen), `${id} shows again`); assert.ok(!seen(one(p.row('Group A'), 'mt-limit-text'))); assert.equal(one(p.row('Group A'), 'mt-limit').value, '4:00'); assert.deepEqual(p.posts(), [], 'nothing was sent');
});
test('MYT-T18 s2 a change is made from the set-up of now, whatever the shown rows say: limit, name, parts, delete, settings, Put in a group', async () => {
  const v = clone(VIEW); v.groups[2].limitMin = 999; v.groups[2].name = 'Old name'; v.groups[2].members = []; v.settings = { ...v.settings, leadMin: 9 }; v.setup = clone(SETUP);
  const go = async (fn) => { const p = await mount({ view: v }); await p.page.prime(); await p.page.show(); for (const n of ['Group A', 'Other']) await p.press(one(p.row(n), 'mt-open')); await fn(p); await settle(); const sent = p.posts(`${P}/groups`); assert.equal(sent.length, 1); assert.deepEqual(sent[0].body.groups.at(-1), SETUP.groups[2], 'Group C as it is today'); return sent[0].body; };
  await go(async (p) => { const i = one(p.row('Group A'), 'mt-limit'); i.value = '5'; await p.key(i, 'Enter'); }); await go(async (p) => { const i = one(p.row('Group A'), 'mt-rename'); i.value = 'Group Z'; await p.key(i, 'Enter'); }); await go(async (p) => { const i = one(p.row('Group A'), 'mt-member-name'); i.value = 'delta'; await p.key(i, 'Enter'); });
  await go((p) => p.press(one(p.row('Group A'), 'mt-member-x'))); await go((p) => p.press(one(p.row('Group A'), 'mt-delete-group'))); await go(async (p) => { const s = one(p.row('Other'), 'mt-put'); s.value = B; await p.document.fire(s, 'change'); });
  const s = await go(async (p) => { await p.press(one(p.root, 'mt-settings-btn')); const i = all(one(p.root, 'mt-settings'), (n) => n.dataset?.key === 'gapMin')[0]; i.value = '15'; await p.key(i, 'Enter'); }); assert.deepEqual(s.settings, { ...SETUP.settings, gapMin: 15 });
});
test('MYT-T18 s3 no beat from a browser that a program drives, nor where no person was ever chosen', async () => {
  const beats = async (o, driven) => { const p = await mount(o); p.win.navigator = { webdriver: driven }; await p.page.prime(); p.win.fire('pointermove'); await p.run(30000); return p.posts(`${P}/beat`).length; };
  assert.equal(await beats({}, false), 1, 'a person'); assert.equal(await beats({ chosen: () => true }, undefined), 1); assert.equal(await beats({}, true), 0, 'a program'); assert.equal(await beats({ chosen: () => false }, false), 0, 'nobody was chosen');
});
test('MYT-T18 s4 the question before the delete says what goes and what stays', async () => {
  const asked = []; const p = await mount({ confirm: (q) => { asked.push(q); return false; } }); await p.page.prime(); await p.page.show(); await p.press(one(p.root, 'mt-settings-btn')); await p.press(one(p.root, 'mt-delete')); assert.deepEqual(asked, ['Delete all counted time? Groups and limits stay.']);
});
test('MYT-T18 s5 a closed bar comes back when the same stage speaks for another limit', async () => {
  const bar = (limitMin) => ({ bars: [{ group: A, name: 'Group A', stage: 'p80', usedMs: 6600000, limitMin }], usedMs: 6600000 }); const p = await mount({ bar: bar(120) }); await p.page.prime(); await p.press(one(p.bar, 'mt-bar-close')); await p.run(60000); assert.equal(byId(p.bar, 'mt-bar-item').length, 0);
  p.state.bar = bar(130); await p.run(60000); assert.equal(byId(p.bar, 'mt-bar-item').length, 1);
});
