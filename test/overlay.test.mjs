// Seam: public/overlay.js, the one outside-click and Esc rule every overlay on the board uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'overlay.js'), 'utf8');
// Just enough of a page: nodes with parents, and a document that delivers mousedown and keydown.
function page() {
  const listeners = {};
  const node = (name, parent = null) => ({ name, parent, contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; } });
  const body = node('body');
  const document = { body, addEventListener: (type, fn) => (listeners[type] ??= []).push(fn) };
  const box = { document }; vm.runInNewContext(SRC, box);
  const fire = async (type, ev) => { for (const fn of listeners[type] ?? []) await fn(ev); await new Promise((r) => setTimeout(r, 0)); };
  return { O: box.DeskOverlay, node: (n, p = body) => node(n, p), down: (target) => fire('mousedown', { target }), key: (key) => fire('keydown', { key, target: body }) };
}

test('a mousedown outside an open overlay closes it, and one inside does not', async () => {
  const p = page(); const panel = p.node('panel'); const field = p.node('field', panel); let closed = 0;
  p.O.open(panel, { close: () => closed++ });
  await p.down(field); assert.equal(closed, 0);
  await p.down(p.node('board'));
  assert.equal(closed, 1); assert.equal(p.O.isOpen(panel), false);
  await p.down(p.node('board')); assert.equal(closed, 1); // already closed
});

test('Esc closes only the top overlay; a click outside both closes both, a click in the panel only the menu', async () => {
  const p = page(); const panel = p.node('panel'); const menu = p.node('menu'); const shut = [];
  p.O.open(panel, { close: () => shut.push('panel') }); p.O.open(menu, { close: () => shut.push('menu') });
  await p.key('Escape'); assert.deepEqual(shut, ['menu']);
  p.O.open(menu, { close: () => shut.push('menu') });
  await p.down(p.node('inside', panel)); assert.deepEqual(shut, ['menu', 'menu']);
  p.O.open(menu, { close: () => shut.push('menu') });
  await p.down(p.node('board')); assert.deepEqual(shut, ['menu', 'menu', 'menu', 'panel']);
});

test('an overlay with unsaved edits is asked first, and stays open when it says no', async () => {
  const p = page(); const panel = p.node('panel'); let answer = false; let closed = 0;
  p.O.open(panel, { close: () => closed++, beforeClose: async () => answer });
  await p.down(p.node('board')); assert.deepEqual([closed, p.O.isOpen(panel)], [0, true]);
  await p.key('Escape'); assert.equal(closed, 0);
  answer = true; await p.key('Escape'); assert.deepEqual([closed, p.O.isOpen(panel)], [1, false]);
});

test('the element that opened a popup does not count as outside it', async () => {
  const p = page(); const chip = p.node('chip'); const pop = p.node('pop'); let closed = 0;
  p.O.open(pop, { close: () => closed++, anchor: chip });
  await p.down(chip); assert.equal(closed, 0); // the opener toggles it itself
  p.O.close(pop); assert.equal(closed, 1);
});
