// Seam: public/dual.js, two cards side by side in one window (Board and Activity), and its pure helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CSS = readFileSync(join(PUBLIC, 'dual.css'), 'utf8');

// Just enough of a page: nodes in a tree, attributes, classes, style variables, and events with capture and bubble.
function makeDocument() {
  const doc = { listeners: [] };
  const on = (owner) => ({
    addEventListener(type, fn, opt) { owner.listeners.push({ type, fn, capture: opt === true || Boolean(opt?.capture) }); },
    removeEventListener(type, fn) { owner.listeners = owner.listeners.filter((l) => !(l.type === type && l.fn === fn)); },
  });
  Object.assign(doc, on(doc));
  doc.createElement = (tag) => {
    const attrs = new Map(); const cls = new Set(); const vars = new Map();
    const n = {
      tagName: tag.toUpperCase(), ownerDocument: doc, parentNode: null, children: [], listeners: [], dataset: {}, textContent: '', title: '',
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) cls.add(c); },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => ((on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c), cls.has(c)) },
      style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: (k) => vars.get(k) ?? '' },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null, removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
      append(...kids) { for (const k of kids) { k.remove?.(); k.parentNode = n; n.children.push(k); } },
      replaceChildren(...kids) { n.children = []; n.append(...kids); },
      remove() { if (n.parentNode) n.parentNode.children = n.parentNode.children.filter((k) => k !== n); n.parentNode = null; },
      contains(x) { for (let y = x; y; y = y.parentNode) if (y === n) return true; return false; },
      focus() { doc.activeElement = n; },
    };
    Object.assign(n, on(n));
    return n;
  };
  doc.body = doc.createElement('body'); doc.body.parentNode = doc;
  // Capture from the document down to the target, then bubble back up; stopPropagation ends it.
  doc.fire = async (target, type, init = {}) => {
    let stopped = false; const ev = { type, target, ...init, stopPropagation: () => { stopped = true; }, preventDefault: () => { ev.defaultPrevented = true; } };
    const path = []; for (let x = target; x; x = x.parentNode) path.push(x);
    const waits = [];
    for (const x of [...path].reverse()) { for (const l of x.listeners.filter((l) => l.type === type && (l.capture || x === target))) { if (!stopped) waits.push(l.fn(ev)); } if (stopped) break; }
    if (!stopped) for (const x of path.slice(1)) { for (const l of x.listeners.filter((l) => l.type === type && !l.capture)) { if (!stopped) waits.push(l.fn(ev)); } if (stopped) break; }
    await Promise.all(waits); await new Promise((r) => setTimeout(r, 0));
    return ev;
  };
  return doc;
}

// One page for the whole file, as overlay.js binds to the document it finds when dual.js loads it.
const doc = makeDocument();
globalThis.document = doc;
const D = await import('../public/dual.js');

function setup({ config = {}, storage = null, viewer = 'owner', busy } = {}) {
  const root = doc.createElement('div'); doc.body.append(root);
  const calls = []; const ticks = [];
  const card = (id, title) => ({ id, title,
    render: (el, o) => { calls.push(['render', id, o.narrow]); const btn = doc.createElement('button'); btn.addEventListener('click', () => calls.push(['inner', id])); el.replaceChildren(btn); },
    mini: () => calls.push(['mini', id]) });
  const dual = D.mountDual({ root, cards: [card('board', 'Board'), card('activity', 'Activity')], config, storage, viewer, busy, document: doc,
    schedule: (fn, ms) => { ticks.push({ fn, ms }); return () => { ticks.length = 0; }; } });
  const cardEl = (id) => root.children.find((c) => c.dataset.card === id);
  const bodyOf = (id) => cardEl(id).children.find((c) => c.className === 'dbody');
  const share = (id) => Number(cardEl(id).style.getPropertyValue('--share'));
  return { root, dual, calls, ticks, cardEl, bodyOf, share, done: () => { dual.destroy(); root.remove(); } };
}
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

test('the split comes from config: focused share and the rest for the other card', () => {
  assert.deepEqual(D.splitFor({ focused: 0.9 }), { focused: 0.9, narrow: 0.1 });
  assert.deepEqual(D.splitFor({ focused: 0.8 }), { focused: 0.8, narrow: 0.2 });
  assert.deepEqual(D.splitFor({}), { focused: 0.9, narrow: 0.1 });
});

test('nextFocus picks the card that is not focused', () => {
  assert.equal(D.nextFocus({ focused: 'board', ids: ['board', 'activity'] }), 'activity');
  assert.equal(D.nextFocus({ focused: 'activity', ids: ['board', 'activity'] }), 'board');
});

test('the cards take their widths from config: 0.9 by default, 0.8 when config says so', () => {
  let p = setup(); assert.deepEqual([p.share('board'), p.share('activity')], [0.9, 0.1]); p.done();
  p = setup({ config: { focused: 0.8 } }); assert.deepEqual([p.share('board'), p.share('activity')], [0.8, 0.2]); p.done();
});

test('a click on the narrow card swaps focus, and a click on the focused card does not', async () => {
  const p = setup(); assert.equal(p.dual.focused(), 'board');
  await doc.fire(p.cardEl('board'), 'click'); assert.equal(p.dual.focused(), 'board');
  await doc.fire(p.cardEl('activity'), 'click');
  assert.equal(p.dual.focused(), 'activity');
  assert.deepEqual([p.share('board'), p.share('activity')], [0.1, 0.9]);
  assert.ok(p.cardEl('board').classList.contains('narrow')); assert.ok(!p.cardEl('activity').classList.contains('narrow'));
  assert.deepEqual(p.calls.slice(-2), [['render', 'activity', false], ['mini', 'board']]); // render again on a swap
  p.done();
});

test('a click on the narrow card never reaches a ticket or button inside it', async () => {
  const p = setup(); await doc.fire(p.cardEl('activity'), 'click'); // board goes narrow, its last render stays inside
  await doc.fire(p.bodyOf('board').children[0], 'click');
  assert.equal(p.calls.filter((c) => c[0] === 'inner').length, 0);
  assert.equal(p.dual.focused(), 'board');
  await doc.fire(p.bodyOf('board').children[0], 'click');
  assert.equal(p.calls.filter((c) => c[0] === 'inner').length, 1, 'inside the focused card the button works as usual');
  assert.ok(p.bodyOf('activity').hasAttribute('inert'), 'the narrow card body takes no focus or clicks');
  p.done();
});

test('the last focused card is remembered per viewer, and works without storage or with storage that throws', async () => {
  const store = memory();
  let p = setup({ storage: store, viewer: 'owner' }); await doc.fire(p.cardEl('activity'), 'click'); p.done();
  p = setup({ storage: store, viewer: 'owner' }); assert.equal(p.dual.focused(), 'activity'); p.done();
  p = setup({ storage: store, viewer: 'manager' }); assert.equal(p.dual.focused(), 'board'); p.done();
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  p = setup({ storage: broken }); assert.equal(p.dual.focused(), 'board'); await doc.fire(p.cardEl('activity'), 'click'); assert.equal(p.dual.focused(), 'activity'); p.done();
  p = setup({ storage: null }); await doc.fire(p.cardEl('activity'), 'click'); assert.equal(p.dual.focused(), 'activity'); p.done();
});

test('the narrow card is a button for screen readers, the focused card is not', async () => {
  const p = setup(); const a = p.cardEl('activity'); const b = p.cardEl('board');
  assert.deepEqual([a.getAttribute('role'), a.getAttribute('aria-label'), a.getAttribute('tabindex')], ['button', 'Show Activity', '0']);
  assert.deepEqual([b.getAttribute('role'), b.getAttribute('aria-label'), b.getAttribute('tabindex')], [null, null, '-1']);
  await doc.fire(a, 'click');
  assert.deepEqual([b.getAttribute('role'), b.getAttribute('aria-label')], ['button', 'Show Board']); assert.equal(a.getAttribute('role'), null);
  p.done();
});

test('Enter and Space on the narrow card swap; [ and ] swap from anywhere except while typing', async () => {
  const p = setup();
  await doc.fire(p.cardEl('activity'), 'keydown', { key: 'Enter' }); assert.equal(p.dual.focused(), 'activity');
  await doc.fire(p.cardEl('board'), 'keydown', { key: ' ' }); assert.equal(p.dual.focused(), 'board');
  await doc.fire(p.cardEl('board'), 'keydown', { key: 'Enter' }); assert.equal(p.dual.focused(), 'board', 'Enter on the focused card is its own');
  await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'activity');
  await doc.fire(doc.body, 'keydown', { key: '[' }); assert.equal(p.dual.focused(), 'board');
  const input = doc.createElement('input'); doc.body.append(input);
  await doc.fire(input, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'board');
  const area = doc.createElement('textarea'); doc.body.append(area);
  await doc.fire(area, 'keydown', { key: '[' }); assert.equal(p.dual.focused(), 'board');
  input.remove(); area.remove(); p.done();
});

test('[ and ] do not swap while the page says one of its own panels or dialogs is open', async () => {
  let open = true; const p = setup({ busy: () => open });
  await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'board');
  open = false; await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'activity');
  p.done();
});

test('the mini view refreshes every 30 s by default, only for the card that is narrow', async () => {
  const p = setup(); assert.equal(p.ticks[0].ms, 30000);
  p.calls.length = 0; p.ticks[0].fn(); assert.deepEqual(p.calls, [['mini', 'activity']]);
  await doc.fire(p.cardEl('activity'), 'click'); p.calls.length = 0;
  p.ticks[0].fn(); assert.deepEqual(p.calls, [['mini', 'board']], 'the focused activity card is not drawn as a mini view');
  p.done(); assert.equal(p.ticks.length, 0, 'destroy stops the timer');
  const q = setup({ config: { refreshMs: 5000 } }); assert.equal(q.ticks[0].ms, 5000); q.done();
});

test('a panel inside the focused card closes on an outside click and on Esc, and [ ] do not swap while it is open', async () => {
  const p = setup(); const panel = doc.createElement('aside'); let closed = 0;
  await p.dual.openPanel('board', panel, { close: () => closed++ });
  assert.ok(p.cardEl('board').contains(panel), 'the panel lives inside its card');
  await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'board');
  await doc.fire(panel, 'mousedown'); assert.equal(closed, 0);
  await doc.fire(doc.body, 'mousedown'); assert.equal(closed, 1);
  await p.dual.openPanel('board', panel, { close: () => closed++ });
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); assert.equal(closed, 2);
  await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(p.dual.focused(), 'activity');
  p.done();
});

test('a panel is closed when its card goes narrow', async () => {
  const p = setup(); const panel = doc.createElement('aside'); let closed = 0;
  await p.dual.openPanel('board', panel, { close: () => closed++ });
  await p.dual.swap(); await tick();
  assert.equal(closed, 1); assert.equal(globalThis.DeskOverlay.isOpen(panel), false); p.done();
});

test('miniBoard gives every column in order with its count and a blocked flag', () => {
  const cols = [['inbox', 'Inbox'], ['building', 'Building'], ['done', 'Done']];
  const tickets = [{ status: 'inbox', fields: {} }, { status: 'building', fields: { blocker: { what: 'x' } } }, { status: 'building', fields: {} }, { status: 'gone' }];
  assert.deepEqual(D.miniBoard(tickets, cols), [
    { status: 'inbox', label: 'Inbox', count: 1, blocked: false },
    { status: 'building', label: 'Building', count: 2, blocked: true },
    { status: 'done', label: 'Done', count: 0, blocked: false }]);
});

test('miniActivity colours each running agent with the class name passed in, and counts the blocked', () => {
  const agents = [{ name: 'a', model: 'claude-fable-1', state: 'running' }, { name: 'b', model: 'Opus 5.5', state: 'running', blocked: true },
    { name: 'c', model: 'sonnet', state: 'running' }, { name: 'd', model: 'opus', state: 'ended' }];
  assert.deepEqual(D.miniActivity(agents, { classes: { fable: 'x-orange', opus: 'x-green' }, fallback: 'x-blue' }), {
    dots: [{ colour: 'x-orange', name: 'a' }, { colour: 'x-green', name: 'b' }, { colour: 'x-blue', name: 'c' }], blocked: 1 });
  assert.deepEqual(D.miniActivity(agents.slice(0, 1), { classes: { fable: 'zz' } }).dots, [{ colour: 'zz', name: 'a' }]);
});

test('the mini drawers put text in with textContent and mark blocked columns', () => {
  const el = doc.createElement('div');
  D.drawMiniBoard(el, [{ status: 'inbox', label: '<b>Inbox</b>', count: 2, blocked: true }]);
  assert.equal(el.children[0].className, 'dmrow blocked'); assert.equal(el.children[0].children[0].textContent, '<b>Inbox</b>');
  D.drawMiniActivity(el, { dots: [{ colour: 'x-green', name: 'b' }], blocked: 2 });
  assert.equal(el.children[1].children[0].className, 'dmdot x-green'); assert.match(el.children[2].textContent, /2 blocked/);
});

test('the swap animates width about 400 ms, and reduced motion removes the animation', () => {
  assert.match(CSS, /\.dcard\{[^}]*transition:flex-basis var\(--dual-ms/);
  assert.match(CSS, /@media \(prefers-reduced-motion:reduce\)\{[^@]*\.dcard\{transition:none\}/);
  const p = setup(); assert.equal(p.root.style.getPropertyValue('--dual-ms'), '400ms'); p.done();
});

test('the split lives only in the variable the script sets, and panels stay inside their card', () => {
  assert.match(CSS, /flex:0 0 calc\(var\(--share,[^)]*\) \*/);
  assert.doesNotMatch(CSS.replace(/var\(--share,[^)]*\)/g, ''), /\b(90|10)%/);
  assert.match(CSS, /\.dcard\{[^}]*position:relative/); assert.match(CSS, /\.dcard\{[^}]*contain:layout paint/);
});

test('every text size in dual.css and dual.js is driven by --fs-bump, and no arrow is typed as text', () => {
  for (const src of [CSS, readFileSync(join(PUBLIC, 'dual.js'), 'utf8')]) {
    const raw = [...src.matchAll(/font(?:-size)?\s*:\s*([^;}'"]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b/.test(v));
    assert.deepEqual(raw, []);
    assert.doesNotMatch(src, /[←-⇿▲-◅‹›«»]|\\2[15][0-9A-F]{2}/i);
  }
});

test('review: a panel that refuses to close keeps its card focused, and the swap waits for it', async () => {
  const p = setup(); const panel = doc.createElement('aside'); let answer = false; let closed = 0;
  await p.dual.openPanel('board', panel, { close: () => closed++, beforeClose: async () => answer });
  await doc.fire(p.cardEl('activity'), 'click'); await tick();
  assert.equal(p.dual.focused(), 'board'); assert.equal(closed, 0);
  answer = true; await doc.fire(p.cardEl('activity'), 'click'); await tick();
  assert.equal(p.dual.focused(), 'activity'); assert.equal(closed, 1); p.done();
});

test('review: destroy takes its open panels off the overlay stack', async () => {
  const p = setup(); const panel = doc.createElement('aside'); let closed = 0;
  await p.dual.openPanel('board', panel, { close: () => closed++ });
  p.done(); assert.equal(globalThis.DeskOverlay.isOpen(panel), false);
  await doc.fire(doc.body, 'keydown', { key: 'Escape' }); assert.equal(closed, 0, 'a dead panel is not closed again');
});

test('review: a panel opened for the narrow card focuses that card first, and a panel built elsewhere is moved into its card', async () => {
  const p = setup(); const panel = doc.createElement('aside'); doc.body.append(panel);
  await p.dual.openPanel('activity', panel, { close: () => panel.remove() });
  assert.equal(p.dual.focused(), 'activity'); assert.ok(p.cardEl('activity').contains(panel));
  await globalThis.DeskOverlay.close(panel); p.done();
});

test('review: openPanel without the overlay helper says so plainly', async () => {
  const root = doc.createElement('div'); doc.body.append(root);
  const card = (id) => ({ id, title: id, render() {}, mini() {} });
  const d = D.mountDual({ root, cards: [card('board'), card('activity')], overlay: null, document: doc, schedule: () => () => {} });
  await assert.rejects(d.openPanel('board', doc.createElement('aside'), {}), /overlay\.js/);
  d.destroy(); root.remove();
});

test('review: a panel closed by its own code is not closed again on a later swap', async () => {
  const p = setup(); const panel = doc.createElement('aside'); let closed = 0;
  await p.dual.openPanel('board', panel, { close: () => closed++ });
  globalThis.DeskOverlay.forget(panel);
  await p.dual.swap(); await p.dual.swap(); await p.dual.swap();
  assert.equal(closed, 0); p.done();
});

test('review: Enter on the narrow card keeps keyboard focus on the card it opened', async () => {
  const p = setup(); await doc.fire(p.cardEl('activity'), 'keydown', { key: 'Enter' });
  assert.equal(doc.activeElement, p.cardEl('activity')); p.done();
});

test('review: ended agents do not count as blocked; a blank animateMs keeps the 400 ms default', () => {
  assert.equal(D.miniActivity([{ name: 'x', model: 'opus', state: 'ended', blocked: true }]).blocked, 0);
  const p = setup({ config: { animateMs: null } }); assert.equal(p.root.style.getPropertyValue('--dual-ms'), '400ms'); p.done();
  const q = setup({ config: { animateMs: 0 } }); assert.equal(q.root.style.getPropertyValue('--dual-ms'), '0ms'); q.done();
});
