// WIN-T13 [sev:med] Dev Desk T-0218 part 1: the reset button in the header, its menu, its mark, and the look of the handles.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable"
// §1 one icon button right before the theme group; a click opens a menu with "This page" and "All pages"; each row calls reset with its scope.
// §2 keys: arrows go round, Enter picks, Esc and Tab close, focus goes back to the button; Shift+click is not a hidden second action.
// §3 the mark: on when the open page has a changed layout, off for another page, off after a reset.
// §5 the header gives back the room the button takes; Filters is not in it (T-0335).
// §4 ui.css: handle at least 8 px, corner 14 px, touch-action none, a visible focus, nothing under 800 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import * as shellModule from '../public/shell.js';
const { mountShell } = shellModule;

// A node is compared by identity only: assert.equal on two nodes prints the whole tree when it fails and eats the memory of the machine.
const same = (a, b, words = 'not the same node') => assert.ok(a === b, words);

function setup({ changed = () => false } = {}) {
  const doc = makeDocument(); const calls = []; let given = null; let look = null;
  const el = (tag, id, parent = doc.body) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); parent.append(e); return e; };
  const header = el('header'); const outBtn = el('button', 'outBtn', header); const me = el('select', 'me', header); me.value = 'owner1';
  const a = el('main', 'systemMain'), b = el('main', 'usageMain'); b.hidden = true;
  const handle = (parent, id, y) => { const h = el('div', null, parent); h.className = 'pane-handle'; h.dataset.pane = id; if (y) h.dataset.paneY = y; return h; };
  const open = [];
  const overlay = { open: (e, o) => open.push({ e, ...o }), forget: (e) => { const i = open.findIndex((x) => x.e === e); if (i >= 0) open.splice(i, 1); }, isOpen: (e) => open.some((x) => x.e === e) };
  const win = { innerWidth: 1920, innerHeight: 1080, fetch: async () => ({}), addEventListener() {}, removeEventListener() {} };
  const panes = (o) => { given = o; return { ensure() {}, destroy() {}, apply() {}, reset: (s) => calls.push(s), changed }; };
  const shell = mountShell({ document: doc, storage: null, root: { dataset: {} }, board: null, filters: null, overlay, observe: null, watch: (cb) => { look = cb; return null; }, win, panes, tables: null });
  const btn = doc.getElementById('layoutReset');
  return { doc, header, outBtn, a, b, handle, calls, open, shell, btn, given: () => given, look: () => look(), menu: () => doc.getElementById('layoutMenu'), rows: () => [...doc.getElementById('layoutMenu').querySelectorAll('button')], me };
}

test('WIN-T13 §1 the button stands right before the theme group, holds only an icon, and has a name', () => {
  const s = setup(); assert.ok(s.btn, '#layoutReset');
  const ids = [...s.header.children].map((c) => c.getAttribute('id'));
  assert.ok(ids.indexOf('layoutReset') + 1 === ids.indexOf('themeSw') && ids.indexOf('themeSw') + 1 === ids.indexOf('outBtn'), ids.join());
  assert.equal(s.btn.getAttribute('title'), 'Reset layout'); assert.equal(s.btn.getAttribute('aria-label'), 'Reset layout');
  assert.equal(s.btn.textContent, ''); assert.equal(s.btn.children.length, 1); assert.equal(s.btn.getAttribute('aria-haspopup'), 'menu');
  s.shell.destroy(); same(s.doc.getElementById('layoutReset'), null);
});

test('WIN-T13 §1 panes gets the window, its fetch and the name in #me', () => {
  const s = setup(); const g = s.given();
  assert.equal(g.win.innerWidth, 1920); assert.equal(typeof g.fetch, 'function'); assert.equal(g.user(), 'owner1'); s.me.value = 'owner2'; assert.equal(g.user(), 'owner2');
});

test('WIN-T13 §1 a click opens two rows; each row resets its own scope and closes the menu', async () => {
  for (const [i, scope] of [[0, 'page'], [1, 'all']]) {
    const s = setup(); same(s.menu(), null);
    await s.doc.fire(s.btn, 'click');
    assert.deepEqual(s.rows().map((r) => r.textContent), ['This page', 'All pages']); assert.deepEqual(s.calls, [], 'opening resets nothing');
    assert.equal(s.btn.getAttribute('aria-expanded'), 'true'); same(s.open[0].anchor, s.btn, 'the overlay rule owns outside clicks and Esc');
    await s.doc.fire(s.rows()[i], 'click');
    assert.deepEqual(s.calls, [scope]); same(s.menu(), null); assert.equal(s.btn.getAttribute('aria-expanded'), 'false'); same(s.doc.activeElement, s.btn);
  }
});

test('WIN-T13 §2 a second click closes; Shift+click only opens the menu', async () => {
  const s = setup(); await s.doc.fire(s.btn, 'click', { shiftKey: true }); assert.ok(s.menu()); assert.deepEqual(s.calls, []);
  await s.doc.fire(s.btn, 'click'); same(s.menu(), null); assert.equal(s.open.length, 0);
});

test('WIN-T13 §2 arrows go round, Home and End, Tab closes, Esc gives focus back', async () => {
  const s = setup(); await s.doc.fire(s.btn, 'click'); const [one, two] = s.rows(); const at = () => s.doc.activeElement;
  same(at(), one);
  for (const [key, want] of [['ArrowDown', two], ['ArrowDown', one], ['ArrowUp', two], ['Home', one], ['End', two]]) { const ev = await s.doc.fire(at(), 'keydown', { key }); same(at(), want, key); assert.equal(ev.defaultPrevented, true); }
  s.open[0].close(); same(s.menu(), null); same(at(), s.btn, 'Esc runs the close of the overlay rule');
  await s.doc.fire(s.btn, 'click'); await s.doc.fire(at(), 'keydown', { key: 'Tab' }); same(s.menu(), null);
  await s.doc.fire(s.btn, 'keydown', { key: 'ArrowDown' }); assert.ok(s.menu(), 'ArrowDown on the button opens'); assert.deepEqual(s.calls, []);
});

test('WIN-T13 §3 the mark is the answer of panes for the open page, and only that', () => {
  let v = false; const asked = []; const s = setup({ changed: (scope) => { asked.push(scope); return v; } });
  s.handle(s.a, 'aa'); s.doc.body.style.setProperty('--pane-aa', '300px'); s.look();
  assert.equal(s.btn.hasAttribute('data-changed'), false); v = true; s.look(); assert.equal(s.btn.hasAttribute('data-changed'), true); assert.ok(asked.length && asked.every((x) => x === 'page'));
  assert.match(s.btn.getAttribute('title'), /changed/); v = false; s.look(); assert.equal(s.btn.hasAttribute('data-changed'), false); assert.equal(s.btn.getAttribute('title'), 'Reset layout');
  assert.equal('pageChanged' in shellModule, false, 'one owner of the question: panes.js');
});

test('WIN-T13 §5 ui.css: the header gives room back for the button: title, spacer, tabs and Sign out; Filters stands in the Board', () => {
  const css = readFileSync(new URL('../public/ui.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const has = (sel, decl) => assert.ok([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((m) => m[1].split(',').some((x) => x.trim() === sel) && m[2].includes(decl)), `${sel} ${decl}`);
  has('body > header h1', 'margin:0;'); has('body > header .spacer', 'margin-left:calc(-1 * var(--sp-2))'); has('body > header .tabs button', 'padding:0 var(--sp-2)');
  has('body > header #outBtn', 'padding:0 var(--sp-2)');
  // Delta 2026-12-29 (T-0335, owner 12-29 "board need to have its own filter ... rather than filter as a top tab"): Filters left the header, so its room is given back whole. It stands in the first line of the Board.
  const all = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) => m[1].split(',').map((x) => [x.trim(), m[2]])); assert.deepEqual(all.filter(([sel]) => /header.*#filtBtn/.test(sel)).map(([sel]) => sel), [], 'a rule for Filters in the header is left');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); assert.match(html, /<div class="bbar"><button id="filtBtn"/); assert.ok(!/<header>[\s\S]*id="filtBtn"[\s\S]*<\/header>/.test(html));
  const pad = all.filter(([sel, body]) => ['button', '#filtBtn', '.bbar button', '.bbar #filtBtn', '.bbar > #filtBtn', '.bbar > button'].includes(sel) && /(^|;)\s*padding:/.test(body)).map(([, body]) => /(?:^|;)\s*padding:([^;]+)/.exec(body)[1].trim()); assert.ok(pad.length, 'Filters has a padding'); for (const v of pad) assert.match(v, /^0 var\(--sp-\d\)$/, `its padding ${v}`);
});

test('WIN-T13 §4 ui.css: sizes, touch, focus, small screens', () => {
  const css = readFileSync(new URL('../public/ui.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((x) => x.trim() === sel)).map((m) => m[2]).join(';');
  assert.match(body('.pane-handle[data-edge="e"]'), /width:8px/); assert.match(body('.pane-handle[data-edge="s"]'), /height:8px/);
  assert.match(body('.pane-handle[data-edge="se"]'), /width:14px;height:14px/);
  assert.match(body('.pane-handle'), /touch-action:none/); assert.match(body('.pane-handle'), /user-select:none/);
  for (const h of ['.syshead', '.sysu-head']) { const b = body(`[data-grid] [data-card] ${h}`); assert.match(b, /cursor:grab/); assert.match(b, /touch-action:none/); assert.match(b, /user-select:none/); }
  assert.match(body('.pane-handle:focus-visible'), /outline:2px solid var\(--focus-ring\)/);
  assert.match(css, /@media \(max-width:799px\)\{[^@]*#layoutReset[^{]*\{display:none!important\}/);
  assert.match(body('body.panes-off .pane-handle'), /display:none/);
});
