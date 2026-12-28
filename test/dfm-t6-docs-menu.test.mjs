// DFM-T6 [sev:high] Dev Desk T-0251: the menu of a box on the Docs map, and the copy of a path. (The panel half: dfm-t6-docs-panel.test.mjs.)
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T6 m1 entries, roles, focus, Up and Down go round, Enter acts once and gives the focus back. m2 Esc shuts the menu before what lies under it; Tab and a click outside shut it, none of them acts.
// DFM-T6 m3 one menu at a time, onClose once. m4 held inside the window at each edge. m5 the text of an entry is text. m6 copy: done, refused, no clipboard; nothing is logged. m7 which entries a box has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sidePage, walk } from './fixtures/docs/side.mjs';

const M = await import('../public/docs-menu.js').catch((e) => ({ missing: e.message }));
const SIZE = { width: 180, height: 100 };
function world(t, o) {
  assert.equal(M.missing, undefined, 'public/docs-menu.js exists and loads'); const p = sidePage(t, o); const did = []; const box = p.document.createElement('button'); p.host.append(box); box.focus();
  for (const make of ['createElement']) { const old = p.document[make]; p.document[make] = (...a) => { const n = old(...a); Object.defineProperties(n, { getBoundingClientRect: { value: () => ({ left: 0, top: 0, right: SIZE.width, bottom: SIZE.height, x: 0, y: 0, ...SIZE }) }, offsetWidth: { value: SIZE.width }, offsetHeight: { value: SIZE.height } }); return n; }; }
  const items = (tag = '') => ['open', 'copy', 'only'].map((id, i) => ({ id, text: ['Open', 'Copy path', 'Only this folder'][i], act: () => did.push(tag + id) }));
  const open = (at = { x: 300, y: 200 }, tag = '') => M.openMenu({ document: p.document, host: p.host, at, items: items(tag), overlay: p.overlay, onClose: () => did.push(`${tag}closed`) });
  const menus = () => p.all('docs-menu').filter((n) => !n.hidden); const at = () => p.document.activeElement?.dataset?.id;
  return { ...p, did, box, open, menus, at, entries: () => p.seen('docs-menu-item') };
}

test('DFM-T6 m1 the entries; Up and Down go round; Enter acts once and the focus goes back to the box', async (t) => {
  const w = world(t); w.open(); assert.equal(w.menus().length, 1); assert.equal(w.menus()[0].getAttribute('role'), 'menu'); assert.deepEqual(w.entries().map((n) => [n.dataset.id, n.textContent.trim(), n.getAttribute('role')]), [['open', 'Open', 'menuitem'], ['copy', 'Copy path', 'menuitem'], ['only', 'Only this folder', 'menuitem']]);
  const seen = [w.at()]; for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp']) { const ev = await w.key(k); assert.ok(ev.defaultPrevented, `${k} does not scroll the page`); seen.push(w.at()); } assert.deepEqual(seen, ['open', 'copy', 'only', 'open', 'only', 'copy']);
  await w.key('Enter'); assert.deepEqual([...w.did].sort(), ['closed', 'copy'], 'the act once, the closing once'); assert.equal(w.menus().length, 0); assert.ok(w.document.activeElement === w.box, 'the focus is on the box');
});
test('DFM-T6 m1 a click on an entry acts once and shuts the menu', async (t) => { const w = world(t); w.open(); await w.press(w.entries()[2]); assert.deepEqual([...w.did].sort(), ['closed', 'only']); assert.equal(w.menus().length, 0); });

test('DFM-T6 m2 Esc shuts the menu first and the panel under it with the next press', async (t) => {
  const w = world(t); const under = w.document.createElement('aside'); w.host.append(under); w.overlay.open(under, { close: () => w.did.push('panel') }); w.open(); await w.key('Escape'); assert.deepEqual(w.did, ['closed'], 'the panel stays'); assert.ok(w.document.activeElement === w.box); await w.key('Escape'); assert.deepEqual(w.did, ['closed', 'panel']);
});
test('DFM-T6 m2 Esc shuts only the menu when the focus is elsewhere too, and no key of the menu reaches the page', async (t) => {
  const w = world(t); const under = w.document.createElement('aside'); w.host.append(under); w.overlay.open(under, { close: () => w.did.push('panel') }); const heard = []; w.document.addEventListener('keydown', (ev) => heard.push(ev.key)); w.open(); for (const k of ['n', '/', 'Backspace', 'ArrowDown']) await w.key(k); assert.deepEqual(heard, []); assert.equal(w.menus().length, 1);
  w.outside.focus(); await w.key('Escape'); assert.deepEqual(w.did, ['closed']);
});
test('DFM-T6 m2 Tab and a click outside shut it and act on nothing', async (t) => {
  const w = world(t); w.open(); await w.key('Tab'); assert.deepEqual(w.did, ['closed']); assert.equal(w.menus().length, 0); w.open(); await w.document.fire(w.outside, 'mousedown', { button: 0 }); assert.deepEqual(w.did, ['closed', 'closed']); assert.equal(w.menus().length, 0);
  w.open(); await w.document.fire(w.box, 'mousedown', { button: 0 }); assert.equal(w.menus().length, 0, 'the ground of the map is outside too'); w.open(); await w.document.fire(w.entries()[0], 'mousedown', { button: 0 }); assert.equal(w.menus().length, 1, 'a press inside keeps it');
});

test('DFM-T6 m3 one menu at a time; each says once that it is shut', async (t) => {
  const w = world(t); w.open(undefined, 'a '); w.open({ x: 500, y: 300 }, 'b '); await new Promise((r) => setTimeout(r, 5)); assert.equal(w.menus().length, 1); assert.deepEqual(w.did, ['a closed']); await w.key('Enter'); assert.deepEqual([...w.did].sort(), ['a closed', 'b closed', 'b open']);
  const last = w.open(); await last.close(); await last.close(); await w.key('Escape'); assert.deepEqual(w.did.filter((x) => x === 'closed'), ['closed']);
});

test('DFM-T6 m4 it opens at the pointer and is held inside the window', async (t) => {
  const w = world(t, { width: 1366, height: 768 }); const place = async (x, y) => { const m = w.open({ x, y }); const s = m.el.style; const got = ['left', 'top'].map((k) => parseFloat(s.getPropertyValue(k) || s[k])); await m.close(); return got; };
  assert.deepEqual(await place(300, 200), [300, 200]); for (const [x, y] of [[1360, 200], [300, 760], [1365, 767], [0, 0]]) { const [l, top] = await place(x, y); assert.ok(l >= 0 && l + SIZE.width <= 1366 && top >= 0 && top + SIZE.height <= 768, `${x},${y} gives ${l},${top}`); }
});

test('DFM-T6 m5 the text of an entry is text', (t) => { const w = world(t); const evil = '<img src=x onerror=alert(1)>'; const m = M.openMenu({ document: w.document, host: w.host, at: { x: 1, y: 1 }, items: [{ id: 'open', text: evil, act() {} }], overlay: w.overlay, onClose() {} }); assert.equal(w.entries()[0].textContent.trim(), evil); assert.equal(walk(m.el).filter((n) => n.tagName === 'IMG').length, 0); });

test('DFM-T6 m6 copy says what happened, and logs no path', async (t) => {
  assert.equal(M.missing, undefined, 'public/docs-menu.js exists and loads'); const said = []; for (const k of ['log', 'info', 'warn', 'error']) t.mock.method(console, k, (...a) => said.push(a)); const wrote = [];
  assert.equal(await M.copyPath({ writeText: async (s) => { wrote.push(s); } }, 'guides/tide.md'), 'Path copied'); assert.deepEqual(wrote, ['guides/tide.md'], 'the path as the map gives it');
  assert.equal(await M.copyPath({ writeText: async () => { throw new Error('guides/tide.md refused'); } }, 'guides/tide.md'), 'Copy was refused'); assert.equal(await M.copyPath({ writeText: () => { throw new Error('no'); } }, 'guides/tide.md'), 'Copy was refused'); assert.equal(await M.copyPath(undefined, 'guides/tide.md'), 'Copy was refused'); assert.deepEqual(said, []);
});

test('DFM-T6 m7 a file has three entries, a folder two, a box of the rest none and no menu', async (t) => {
  const w = world(t); const acts = Object.fromEntries(['open', 'copy', 'only'].map((k) => [k, () => w.did.push(k)])); const of = (type) => M.itemsFor(type, acts); assert.deepEqual(of('file').map((x) => [x.id, x.text]), [['open', 'Open'], ['copy', 'Copy path'], ['only', 'Only this folder']]); assert.deepEqual(of('folder').map((x) => [x.id, x.text]), [['open', 'Open'], ['only', 'Only this folder']]);
  for (const x of of('file')) x.act(); assert.deepEqual(w.did, ['open', 'copy', 'only'], 'each its own act'); assert.deepEqual([of('more'), of('lost')], [[], []]); assert.equal(M.openMenu({ document: w.document, host: w.host, at: { x: 1, y: 1 }, items: [], overlay: w.overlay }), null); assert.equal(w.menus().length, 0);
});
