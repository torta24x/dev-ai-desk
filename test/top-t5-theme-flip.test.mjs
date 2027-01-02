// TOP-T5 [sev:high] Dev Desk T-0449 slice 1: one theme button, public/shell.js "1. theme".
// Owner words (2027-01-02, verbatim): "the thing of modes should be on the same button. So one button press will make it from day to light, and then another one to day to night."
// Contract C4: "`#themeSw` stays (role group, label "Theme") with one `button#themeFlip[data-testid="top-theme"][type="button"]`, inserted before `#newBtn`. No `aria-pressed`."
// Contract C4: "`data-theme` light: moon icon, `aria-label` = `title` = "Night". dark: sun, "Day". warm: sun, "Day"."
// Contract C4: "Press: light to dark, dark to light, warm to light; written to `desk-theme` as today. `readTheme`, `#themeBoot`, theme.css, grid.css do not change: a kept `warm` opens Warm with no flash until the first press."
// Acceptance 5: "One theme press: day to night; the next: back; a reload keeps it; kept warm stays warm until one press, then day."
// TOP-T5 s1 one button, its place, its attributes. s2 the label and the icon follow the theme. s3 the presses. s4 warm at boot. s5 kept over a remount and written. s6 the three old buttons are gone.
// Mutant: warm read as day at boot (s4 red: the label would say Night).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bar, mapStorage, $ } from './helpers/top-shell.mjs';

const flip = (b) => b.doc.querySelector('[data-testid="top-theme"]');
const kindOf = (btn) => { const svg = btn.querySelector('svg'); assert.ok(svg, 'an svg in the button'); return svg.querySelector('circle') ? 'sun' : 'moon'; };
const look = (b) => { const f = flip(b); return [b.root.dataset.theme, f.getAttribute('aria-label'), f.getAttribute('title') ?? f.title, kindOf(f)]; };

test('TOP-T5 s1 #themeSw holds one button#themeFlip[top-theme], type button, no aria-pressed, right before #newBtn', () => {
  const b = bar(); b.mount(); const sw = $(b, 'themeSw'); assert.ok(sw, '#themeSw'); assert.equal(sw.getAttribute('role'), 'group'); assert.equal(sw.getAttribute('aria-label'), 'Theme');
  assert.equal(sw.children.length, 1, 'one button'); const f = sw.children[0]; assert.equal(f.tagName.toUpperCase(), 'BUTTON'); assert.equal(f.getAttribute('id'), 'themeFlip'); assert.equal(f.getAttribute('data-testid'), 'top-theme'); assert.equal(f.getAttribute('type'), 'button');
  assert.equal(f.hasAttribute('aria-pressed'), false, 'no aria-pressed'); assert.equal(b.doc.querySelectorAll('[data-testid="top-theme"]').length, 1);
  const kids = b.hright.kids.map((k) => k.getAttribute('id')); assert.equal(kids.indexOf('themeSw'), kids.indexOf('newBtn') - 1, `themeSw right before newBtn: ${kids}`); assert.ok(kids.indexOf('themeSw') > kids.indexOf('accBtn'), 'after Accounts');
});

test('TOP-T5 s2 light: moon, Night; dark: sun, Day; warm: sun, Day (aria-label and title alike)', () => {
  for (const [kept, want] of [['light', ['light', 'Night', 'Night', 'moon']], ['dark', ['dark', 'Day', 'Day', 'sun']], ['warm', ['warm', 'Day', 'Day', 'sun']], [undefined, ['dark', 'Day', 'Day', 'sun']]]) {
    const b = bar({ storage: mapStorage(kept ? { 'desk-theme': kept } : {}) }); b.mount(); assert.deepEqual(look(b), want, `kept ${kept}`);
  }
});

test('TOP-T5 s3 presses: light to dark, dark to light, and the label, icon, data-theme and desk-theme follow', async () => {
  const b = bar({ storage: mapStorage({ 'desk-theme': 'light' }) }); b.mount();
  await flip(b).click(); assert.deepEqual(look(b), ['dark', 'Day', 'Day', 'sun']); assert.equal(b.storage.m.get('desk-theme'), 'dark');
  await flip(b).click(); assert.deepEqual(look(b), ['light', 'Night', 'Night', 'moon']); assert.equal(b.storage.m.get('desk-theme'), 'light');
  await flip(b).click(); await flip(b).click(); assert.equal(b.root.dataset.theme, 'light', 'two presses are back'); assert.equal(flip(b).hasAttribute('aria-pressed'), false);
});

test('TOP-T5 s4 kept warm: opens warm, nothing is written, one press gives light (not dark), the next dark', async () => {
  const b = bar({ storage: mapStorage({ 'desk-theme': 'warm' }) }); b.mount();
  assert.equal(b.root.dataset.theme, 'warm', 'no flash to another look'); assert.equal(b.storage.m.get('desk-theme'), 'warm', 'nothing written at boot'); assert.equal(flip(b).getAttribute('aria-label'), 'Day');
  await flip(b).click(); assert.deepEqual(look(b), ['light', 'Night', 'Night', 'moon']); assert.equal(b.storage.m.get('desk-theme'), 'light');
  await flip(b).click(); assert.equal(b.root.dataset.theme, 'dark');
});

test('TOP-T5 s5 a remount keeps the theme and leaves one button', async () => {
  const b = bar({ storage: mapStorage({ 'desk-theme': 'light' }) }); const s = b.mount(); await flip(b).click(); s.destroy(); assert.equal(b.doc.querySelectorAll('[id="themeSw"]').length, 0, 'destroy takes it away');
  b.mount(); assert.equal(b.doc.querySelectorAll('[data-testid="top-theme"]').length, 1); assert.deepEqual(look(b), ['dark', 'Day', 'Day', 'sun']);
  b.mount(); assert.equal(b.doc.querySelectorAll('[id="themeSw"]').length, 1, 'a second mount without destroy still leaves one group');
});

test('TOP-T5 s6 the old Day, Night, Warm buttons and the round reset arrow are not made', () => {
  const b = bar(); b.mount(); for (const id of ['themeDay', 'themeNight', 'themeWarm', 'layoutReset', 'layoutMenu', 'themeBtn']) assert.equal($(b, id), null, id);
});
