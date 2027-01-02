// WIN-T16 [sev:high] Dev Desk T-0218: what the review of the windows found: an edge that a person takes does what the hand does.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable"
// §1 the quick look stays open when its edge is let go outside it · §2 a lowered window can be made higher where every change of size takes a moment (reduced motion)
// §3 least heights: the stacked Agents cards and the chat · §4 at 1024 the chat over the graph never covers the width edge of the details
// §5 a log made lower at the end of a page keeps the room of the page until the button is let go
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WINDOWS } from '../public/panes.js';
import { branchPage, openDesk } from './fixtures/desk-windows.mjs';
const text = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('WIN-T16 §1 the quick look: let go outside after a drag of its edge, it stays; in and out again, it closes', () => {
  const own = text('index.html').split('\n').filter((l) => /^let lookFor|^lookBox\.on/.test(l)).join('\n'); const box = {}; let shut = 0;
  new Function('lookBox', 'DeskOverlay', 'document', own)(box, { close: () => { shut += 1; } }, { body: { classList: { contains: () => false } } }); // eslint-disable-line no-new-func
  const on = (edge, buttons = 0) => ({ buttons, target: { closest: (s) => (edge && s.includes('pane-handle') ? {} : null) } }); const fire = (type, ev = on(false)) => box[`on${type}`]?.(ev);
  fire('mouseenter'); fire('mouseleave'); assert.equal(shut, 1, 'it closes when the mouse goes away');
  fire('mouseenter'); fire('pointerdown', on(true, 1)); fire('pointermove', on(true, 1)); fire('mouseleave'); assert.equal(shut, 1, 'let go outside: open'); fire('mouseenter'); fire('mouseleave'); assert.equal(shut, 2, 'back in, then out: closed');
  fire('mouseenter'); fire('pointerdown', on(true, 1)); fire('pointermove', on(false, 0)); fire('mouseleave'); assert.equal(shut, 3, 'let go inside, then out: closed');
  fire('mouseenter'); fire('pointerdown', on(false, 1)); fire('mouseleave'); assert.equal(shut, 4, 'a press on its text is no drag');
});

test('WIN-T16 §1b while it stays open after a drag, a card under the mouse does not take its place; closed by Esc, the next card opens again', async () => {
  const src = text('index.html'); const i = src.indexOf('let lookFor = null;'); const own = src.slice(i, src.indexOf('// The one dialog', i)); let close = null; const asked = []; const box = { hidden: true, style: {}, replaceChildren() {} };
  const look = new Function('lookBox', 'DeskOverlay', 'DeskPanel', 'document', 'window', 'api', 'clearTimeout', 'isGuest', 'decisionOf', `${own}; return quickLook;`)(box, { open: (_b, o) => { close = o.close; }, close: () => close() }, { quickLook: () => ({}) }, {}, { innerWidth: 1920, innerHeight: 1080 }, async (_m, path) => { asked.push(path); return {}; }, () => {}, () => false /* isGuest of the page, T-0324 */, () => null /* decisionOf of the page, T-0450 */); // eslint-disable-line no-new-func
  await look('T-1', {}, true); box.onmouseenter(); box.onpointerdown({ buttons: 1, target: { closest: () => ({}) } }); box.onmouseleave(); await look('T-2', {}, true); assert.equal(asked.length, 1, 'the second card waits'); assert.equal(box.hidden, false);
  close(); await look('T-2', {}, true); assert.equal(asked.length, 2); assert.equal(box.hidden, false);
});

test('WIN-T16 §2 a height that changes with a transition: 968, up 300, down 120 is 788, and End is the full height', async (t) => {
  const p = await openDesk(t, {}, branchPage); const el = p.details; const was = el.getBoundingClientRect; let seen = was().height; const settle = () => { seen = was().height; };
  // as a browser does it: a changed height is seen only when some time went by, or at once when the window has no transition
  el.getBoundingClientRect = () => { if (el.style.getPropertyValue('transition') === 'none') settle(); return { ...was(), height: seen }; };
  const full = was().height; await p.drag(p.edge('bdwin-h'), 0, -300); assert.equal(p.size('bdwin-h'), full - 300); settle(); await p.drag(p.edge('bdwin-h'), 0, 120); assert.equal(p.size('bdwin-h'), full - 180); settle();
  await p.key(p.edge('bdwin-h'), 'End'); assert.equal(p.cssVar('bdwin-h'), ''); assert.equal(el.style.getPropertyValue('transition'), '', 'nothing stays on the window');
});

test('WIN-T16 §3 least heights: the Agents cards 320 px where they stack (under 1500) and 160 beside each other; the chat 320', () => {
  const min = (id, W) => { const v = WINDOWS.find((d) => d.id === id).h.min; return typeof v === 'function' ? v(W, 1080) : v; };
  assert.deepEqual([min('agents', 1499), min('agents', 1500), min('chat', 1920)], [320, 160, 320]);
});

test('WIN-T16 §4 at 1024 the width edge of the details is free of the chat, whichever of the two was dragged, saved or not', async (t) => {
  const free = (p, what) => { const a = p.details.getBoundingClientRect(); const b = p.side.getBoundingClientRect(); assert.ok(b.left - a.right >= 20, `${what}: details end at ${a.right}, chat begins at ${b.left}`); assert.ok(b.width >= 280 && a.width >= 280, what); };
  const p = await openDesk(t, { W: 1024, H: 768 }, branchPage); await p.drag(p.edge('bdwin-w'), 3000, 0); free(p, 'details dragged, chat at its first size');
  await p.drag(p.edge('chat-w'), -3000, 0); free(p, 'chat dragged'); await p.drag(p.edge('bdwin-w'), 3000, 0); free(p, 'details again');
  const q = await openDesk(t, { W: 1024, H: 768, saved: { branches: { 'bdwin-w': 900, 'chat-w': 900 } } }, branchPage); free(q, 'both saved wide');
});

test('WIN-T16 §5 the log: while its edge is dragged the page knows the height it began with; after it, not', async (t) => {
  const p = await openDesk(t, {}, (q) => [q.el('div.cilogwin[data-win=cilog]', { l: 310, t: 400, w: 1500, h: 500, H: 'cilog-h' }, q.el('div.cilogbox', { l: 310, t: 400, w: 1500, h: 500, H: 'cilog-h' }))]);
  const hold = () => p.doc.body.style.getPropertyValue('--pane-hold'); await p.press(p.edge('cilog-h'), 500, 500); await p.move(0, -200); assert.equal(hold(), '500px'); assert.equal(p.cssVar('cilog-h'), '300px'); await p.lift(); assert.equal(hold(), '');
  await p.press(p.edge('cilog-h'), 500, 500); await p.move(0, -50); assert.equal(hold(), '300px'); await p.key(p.edge('cilog-h'), 'Escape'); assert.equal(hold(), '');
  assert.match(text('ci.css'), /body\.resizing \.cilog\{padding-bottom:max\(0px,\s*calc\(var\(--pane-hold, 0px\) - var\(--pane-cilog-h, var\(--pane-hold, 0px\)\)\)\)\}/);
});
