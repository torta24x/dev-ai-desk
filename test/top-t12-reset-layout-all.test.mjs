// TOP-T12 [sev:high] Dev Desk T-0449 slice 1: the round arrow goes; "Reset layout of all pages" is a row in Settings.
// Owner words (2027-01-02, verbatim): "Do not need a refresh button. We can remove the refresh button as well." (the round arrow of the bar, T-0218)
// Contract C6: "In `#setMain`, before `#conBox`: `<section id="setMine" data-testid="set-mine">` with heading "Layout" and `<button type="button" data-testid="set-layout-reset">Reset layout of all pages</button>`. shell.js (it owns the panes handle) listens: one click = `ph.reset('all')` once. No "This page", no blue dot, no `watch` of changes."
// Contract C6: "panes.js untouched: double click and Delete on a handle still put one window back." Contract C1: "Gone from the page: `#layoutReset`, `#layoutMenu`".
// Old test that follows: WIN-T13 (menu part moves here, handle part stays in win-t13-reset-menu.test.mjs).
// TOP-T12 s1 the markup of the row in index.html. s2 one click = reset('all') once, never 'page'. s3 no layoutReset, no layoutMenu, no "This page", no data-changed anywhere.
// Mutant: the button wired to 'page' (s2 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HTML, byId, parse, all, textOf } from './helpers/top-html.mjs';
import { bar, $ } from './helpers/top-shell.mjs';

test('TOP-T12 s1 #setMine[set-mine] sits in #setMain before #conBox, heading "Layout", one button set-layout-reset', () => {
  const main = /<main[^>]*id="setMain"[^>]*>([\s\S]*?)<\/main>/.exec(HTML)?.[1]; assert.ok(main, '#setMain'); const tree = parse(main);
  const sec = byId(tree, 'setMine'); assert.ok(sec, '#setMine'); assert.equal(sec.tag, 'section'); assert.equal(sec.attrs['data-testid'], 'set-mine');
  assert.ok(main.indexOf('id="setMine"') < main.indexOf('id="conBox"'), 'before #conBox'); assert.equal(tree.kids[0].attrs.id ?? tree.kids[0].tag, 'setMine', 'the first thing in #setMain');
  const head = all(sec).find((n) => /^h[1-6]$/.test(n.tag)); assert.equal(textOf(head).trim(), 'Layout'); const btns = all(sec).filter((n) => n.tag === 'button'); assert.equal(btns.length, 1);
  assert.equal(btns[0].attrs['data-testid'], 'set-layout-reset'); assert.equal(btns[0].attrs.type, 'button'); assert.equal(textOf(btns[0]).trim(), 'Reset layout of all pages');
});

test('TOP-T12 s2 one click resets all pages once; no "page" scope; a second click is a second reset', async () => {
  const b = bar(); b.mount(); const btn = b.doc.querySelector('[data-testid="set-layout-reset"]'); assert.ok(btn);
  await btn.click(); assert.deepEqual(b.resets, ['all'], 'one click = reset("all") once');
  await btn.click(); assert.deepEqual(b.resets, ['all', 'all']); assert.ok(!b.resets.includes('page'));
  const doubled = bar(); doubled.mount(); const x = doubled.doc.querySelector('[data-testid="set-layout-reset"]'); await doubled.doc.fire(x, 'click', { button: 0, detail: 2 }); assert.deepEqual(doubled.resets, ['all'], 'a double click event is still one reset');
});

test('TOP-T12 s3 no round arrow, no menu, no "This page", no blue dot, no watch of changes: in the page, the shell and the css', async () => {
  const b = bar(); b.mount(); assert.equal($(b, 'layoutReset'), null); assert.equal($(b, 'layoutMenu'), null); assert.equal(b.doc.querySelectorAll('[data-changed]').length, 0); assert.equal(b.doc.querySelectorAll('[role="menu"]').length, 0);
  const files = ['shell.js', 'index.html', 'ui.css'].map((f) => [f, readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')]);
  for (const [f, text] of files) { for (const w of ['layoutReset', 'layoutMenu', 'This page', 'data-changed', 'changed (on this page)']) assert.ok(!text.includes(w), `${f} still has ${w}`); }
  assert.ok(!/ph\??\.changed\(|syncReset/.test(files[0][1]), 'shell.js does not watch for changes');
});
