// BRN-T57 [sev:med] Dev Desk T-0208: a box that is read like a page (data-top, data-wheel="pan"): the wheel scrolls it, Ctrl and the wheel zoom it, and the keys go up and down in it (public/branch-zoom.js).
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): the view these rules were made for is deleted; the rules stay for the maps of the Docs tab, which give the zoom such a box. "Fit" says "Show the whole page" (s5, s7); top() went with the view, so s6 keeps reveal alone. These words of 25 December replace the earlier ones on the third view.
// Owner words (2026-12-22, verbatim): 17:25 "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"; 17:27 "use more meuted color for backround"
// BRN-T57 s1 the first look: 100% at the top left, also for a page that is far higher or wider than the view.
// BRN-T57 s2 the wheel: down, across, lines, Shift; it ends at the edges and is no "moving" picture. s3 Ctrl and the wheel zoom at the pointer.
// BRN-T57 s4 PageUp, PageDown, Home, End. s5 a new drawing and another space keep the place at the top left; Fit. s6 reveal after a wheel; a refresh keeps the place.
// BRN-T57 s7 the dial keeps its wheel, its keys and its titles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachZoom } from '../public/branch-zoom.js';
import { makeDocument } from './fake-dom.mjs';

const L = 40; const T = 120; const FOOT = 48; const near = (a, b, what, tol = 0.6) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, wanted ${b}`);
function rig({ w = 1000, h = 600 } = {}) {
  const document = makeDocument(); const view = document.createElement('div'); document.body.append(view); const g = { w, h, view, moves: [], still: [] };
  view.getBoundingClientRect = () => ({ left: L, top: T, right: L + g.w, bottom: T + g.h, width: g.w, height: g.h }); Object.defineProperties(view, { clientWidth: { get: () => g.w }, clientHeight: { get: () => g.h } });
  g.z = attachZoom(view, { document, win: { setTimeout, clearTimeout }, onMove: (why) => { g.moves.push(why); g.still.push(view.dataset.moving !== '1'); } }); g.z.controls.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  g.t = () => { const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(g.box.style.getPropertyValue('transform')); return { x: Number(m[1]), y: Number(m[2]), k: Number(m[3]) }; };
  g.put = (bw, bh, data = { top: '1', wheel: 'pan' }, key = 'page') => { const b = document.createElement('div'); b.style.setProperty('width', `${bw}px`); b.style.setProperty('height', `${bh}px`); Object.assign(b.dataset, data); g.box = b; g.z.place(b, { key }); return b; };
  g.part = (x, y, pw = 160, ph = 40) => { const n = document.createElement('button'); n.getBoundingClientRect = () => { const m = g.t(); return { left: L + m.x + x * m.k, top: T + m.y + y * m.k, width: pw * m.k, height: ph * m.k }; }; g.box.append(n); return n; };
  g.wheel = (more, n = view) => document.fire(n, 'wheel', { clientX: L + 500, clientY: T + 300, deltaX: 0, deltaY: 0, deltaMode: 0, ...more }); g.key = (key, more = {}) => document.fire(view, 'keydown', { key, ...more }); g.title = (does) => g.z.controls.querySelectorAll('button').find((b) => b.dataset.zoom === does).title; return g;
}
const is = (g, x, y, what, k = 1) => { const t = g.t(); near(t.x, x, `${what}, x`); near(t.y, y, `${what}, y`); near(t.k, k, `${what}, zoom`, 0.001); };

test('BRN-T57 s1 a page starts at 100% with its top left corner in the corner', () => { const g = rig(); for (const [w, h] of [[998, 300], [998, 4800], [1840, 4800], [600, 100]]) { g.put(w, h, undefined, `${w}x${h}`); is(g, 0, 0, `${w}x${h}`); } });

test('BRN-T57 s2 the wheel scrolls down and across, in px and in lines, with Shift across', async () => {
  const g = rig(); g.put(1840, 4800); const ev = await g.wheel({ deltaY: 120 }); assert.equal(ev.defaultPrevented, true, 'the page stays'); is(g, 0, -120, 'down'); await g.wheel({ deltaX: 50, deltaY: 30 }); is(g, -50, -150, 'both'); await g.wheel({ deltaX: 25 }); is(g, -75, -150, 'across alone'); await g.wheel({ deltaY: 3, deltaMode: 1 }); is(g, -75, -249, 'three lines'); await g.wheel({ deltaY: 100, shiftKey: true }); is(g, -175, -249, 'Shift'); await g.wheel({ deltaX: 40, shiftKey: true }); is(g, -215, -249, 'Shift where the browser turned it already');
  assert.equal(g.moves[0], 'pan'); assert.ok(g.still.every(Boolean), 'what moves inside goes on: the picture is not marked as moving'); await new Promise((r) => setTimeout(r, 260)); assert.equal(g.moves.at(-1), 'end', 'and the page hears that it stands');
});
test('BRN-T57 s2 it ends at the edges; the last row stands above the zoom buttons; at an edge nothing is told', async () => {
  const g = rig(); g.put(1840, 4800); await g.wheel({ deltaY: -500 }); is(g, 0, 0, 'the top'); assert.deepEqual(g.moves, []); await g.wheel({ deltaX: 9000, deltaY: 99000 }); is(g, 1000 - 1840, 600 - 4800 - FOOT, 'the end'); const n = g.moves.length; await g.wheel({ deltaY: 100 }); assert.equal(g.moves.length, n);
  const low = rig(); low.put(998, 300); await low.wheel({ deltaY: 200 }); await low.wheel({ deltaY: -200 }); is(low, 0, 0, 'all of it is in view');
});
test('BRN-T57 s3 Ctrl and the wheel, or a pinch, zoom, and what is under the pointer stays', async () => {
  const g = rig(); g.put(1840, 4800); await g.wheel({ deltaX: 300, deltaY: 1000 }); const a = g.t(); const own = [(500 - a.x) / a.k, (300 - a.y) / a.k]; await g.wheel({ deltaY: -20, ctrlKey: true }); const b = g.t(); assert.ok(b.k > 1.1, `${b.k}`); near(b.x + own[0] * b.k, 500, 'x'); near(b.y + own[1] * b.k, 300, 'y'); assert.equal(g.moves.at(-1), 'zoom'); await g.wheel({ deltaY: 60 }); assert.equal(g.t().k, b.k, 'the wheel alone scrolls on'); near(g.t().y, b.y - 60, 'on the screen as much as at 100%');
});
test('BRN-T57 s4 PageDown and PageUp go nine tenths of the view, Home and End to the edges; with Ctrl they are the browser\'s', async () => {
  const g = rig(); g.put(998, 4800); const ev = await g.key('PageDown'); assert.equal(ev.defaultPrevented, true); is(g, 0, -540, 'PageDown'); await g.key('PageDown'); await g.key('PageUp'); is(g, 0, -540, 'PageUp'); await g.key('End'); is(g, 0, 600 - 4800 - FOOT, 'End'); await g.key('Home'); is(g, 0, 0, 'Home'); assert.equal((await g.key('End', { ctrlKey: true })).defaultPrevented, false); is(g, 0, 0, 'Ctrl+End'); assert.ok(g.still.every(Boolean));
});
test('BRN-T57 s5 a refresh, a longer page and an open window keep the place; another key starts at the top', async () => {
  const g = rig(); g.put(1840, 4800); await g.wheel({ deltaX: 200, deltaY: 1500 }); g.put(1840, 4840); is(g, -200, -1500, 'a row more'); g.w = 700; g.h = 500; g.put(1840, 4840); is(g, -200, -1500, 'a smaller space'); g.put(1840, 900); is(g, -200, 500 - 900 - FOOT, 'a part folded: never below the end'); g.put(1840, 4840, undefined, 'other'); is(g, 0, 0, 'another choice');
});
test('BRN-T57 s5 Fit shows the whole page from the top, and again in another space; its title says page', async () => {
  const g = rig(); g.put(998, 2000); assert.equal(g.title('fit'), 'Show the whole page'); assert.match(g.title('in'), /Ctrl/); await g.key('0'); is(g, (1000 - 998 * 0.3) / 2, 0, 'fit', 0.3); g.h = 1000; g.put(998, 2000); is(g, (1000 - 499) / 2, 0, 'fit in a higher view', 0.5);
});
test('BRN-T57 s6 reveal brings a label into view after the wheel, and a refresh does not jump', async () => {
  const g = rig(); g.put(998, 4800); const [first, far] = [g.part(12, 60), g.part(12, 4000)]; await g.wheel({ deltaY: 3000 }); assert.equal(g.z.reveal(first), true); is(g, 0, -44, 'the first label, 16 px under the edge'); assert.equal(g.z.reveal(far), true); is(g, 0, 600 - FOOT - 4040, 'above the buttons'); assert.equal(g.z.reveal(far), false, 'it is in view');
  g.put(998, 4800); is(g, 0, 600 - FOOT - 4040, 'a refresh does not jump, also when the page moved it');
});
test('BRN-T57 s7 the dial: the wheel zooms, the page keys do nothing, the middle stays, the titles are its own', async () => {
  const g = rig(); g.put(1000, 600, { cx: '500', cy: '300', r: '250' }); await g.wheel({ deltaY: -120 }); assert.ok(g.t().k > 1.1); const a = g.t(); for (const key of ['PageDown', 'PageUp', 'Home', 'End']) assert.equal((await g.key(key)).defaultPrevented, false, key); await g.wheel({ deltaX: 80 }); assert.deepEqual(g.t(), a); assert.equal(g.title('fit'), 'Show the whole circle'); assert.equal(g.title('in'), 'Zoom in'); assert.equal(g.still[0], false); g.put(998, 900); assert.equal(g.title('fit'), 'Show the whole page'); g.put(1000, 600, {}, 'd'); assert.equal(g.title('fit'), 'Show the whole circle', 'and back');
});
