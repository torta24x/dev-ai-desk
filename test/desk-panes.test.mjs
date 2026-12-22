// T-0120 addendum: resizable panes (public/panes.js). DSK-T11 pure core, DSK-T12 storage, DSK-T13 DOM on the fake page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { clamp, keyDelta, stepValue, dragValue, loadPanes, savePane, PANES, mountPanes } from '../public/panes.js';

const W = 1920, H = 1080;
const win = { innerWidth: W, innerHeight: H };
const resolve = (v) => (typeof v === 'function' ? v(W, H) : v);

// ---------- DSK-T11 pure core ----------
test('DSK-T11 clamp keeps a value inside min and max', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

test('DSK-T11 keyDelta: vertical line takes Left/Right, horizontal takes Up/Down, wrong axis is null', () => {
  assert.equal(keyDelta('vertical', 'ArrowLeft'), -1);
  assert.equal(keyDelta('vertical', 'ArrowRight'), 1);
  assert.equal(keyDelta('vertical', 'ArrowUp'), null);
  assert.equal(keyDelta('vertical', 'ArrowDown'), null);
  assert.equal(keyDelta('horizontal', 'ArrowUp'), -1);
  assert.equal(keyDelta('horizontal', 'ArrowDown'), 1);
  assert.equal(keyDelta('horizontal', 'ArrowLeft'), null);
  assert.equal(keyDelta('horizontal', 'ArrowRight'), null);
  assert.equal(keyDelta('vertical', 'Home'), 'min');
  assert.equal(keyDelta('horizontal', 'End'), 'max');
  assert.equal(keyDelta('vertical', 'a'), null);
});

test('DSK-T11 stepValue moves 16 px per arrow in px, % and fraction units', () => {
  const px = { orientation: 'vertical', min: 100, max: 900, unitPx: 1 };
  assert.equal(stepValue(300, 'ArrowRight', px), 316);
  assert.equal(stepValue(300, 'ArrowLeft', px), 284);
  const pct = { orientation: 'vertical', min: 20, max: 80, unitPx: 10 }; // container 1000 px -> 10 px per percent
  assert.ok(Math.abs(stepValue(50, 'ArrowRight', pct) - 51.6) < 1e-9);
  const frac = { orientation: 'vertical', min: 0.75, max: 0.95, unitPx: 1800 };
  assert.ok(Math.abs(stepValue(0.9, 'ArrowRight', frac) - (0.9 + 16 / 1800)) < 1e-9);
});

test('DSK-T11 stepValue honours sign -1, Home, End, clamps and ignores other keys', () => {
  const spec = { orientation: 'horizontal', min: 240, max: 920, unitPx: 1 };
  assert.equal(stepValue(500, 'ArrowDown', { ...spec, sign: -1 }), 484);
  assert.equal(stepValue(500, 'ArrowUp', { ...spec, sign: -1 }), 516);
  assert.equal(stepValue(500, 'Home', spec), 240);
  assert.equal(stepValue(500, 'End', spec), 920);
  assert.equal(stepValue(245, 'ArrowUp', spec), 240);
  assert.equal(stepValue(915, 'ArrowDown', spec), 920);
  assert.equal(stepValue(500, 'a', spec), null);
  assert.equal(stepValue(500, 'ArrowLeft', spec), null);
});

test('DSK-T11 dragValue applies sign and scale and clamps', () => {
  const spec = { orientation: 'vertical', min: 100, max: 900, unitPx: 1 };
  assert.equal(dragValue(300, 40, spec), 340);
  assert.equal(dragValue(300, 40, { ...spec, sign: -1 }), 260);
  assert.equal(dragValue(300, 40, { ...spec, scale: 2 }), 380);
  assert.equal(dragValue(300, 5000, spec), 900);
  assert.equal(dragValue(300, -5000, spec), 100);
  assert.ok(Math.abs(dragValue(50, 30, { orientation: 'vertical', min: 20, max: 80, unitPx: 10 }) - 53) < 1e-9);
});

test('DSK-T11 PANES holds the 9 panes with the plan tab, orientation, unit, limits and vars', () => {
  const by = Object.fromEntries(PANES.map((p) => [p.id, p]));
  assert.deepEqual(Object.keys(by).sort(), ['agents', 'dlg-accounts', 'dlg-threads', 'drawer', 'dual', 'filters', 'stage', 'threads', 'ucard']);
  assert.equal(PANES.length, 9);
  const want = {
    dual: ['desk', 'vertical', 'fraction', 0.75, 0.95, ['--pane-dual', '--pane-dual-narrow']],
    filters: ['desk', 'horizontal', 'px', 160, 0.8 * H, ['--pane-filters']],
    stage: ['desk', 'horizontal', 'px', 240, H - 160, ['--pane-stage']],
    agents: ['desk', 'vertical', '%', 20, 80, ['--pane-agents']],
    drawer: ['desk', 'vertical', 'px', 400, Math.min(900, 0.9 * W), ['--pane-drawer']],
    threads: ['threads', 'horizontal', 'px', 160, 0.7 * H, ['--pane-threads']],
    'dlg-threads': ['threads', 'vertical', 'px', 560, 0.94 * W, ['--pane-dlg-threads']],
    'dlg-accounts': ['accounts', 'vertical', 'px', 560, 0.94 * W, ['--pane-dlg-accounts']],
    ucard: ['usage', 'vertical', 'px', 320, 960, ['--pane-ucard']],
  };
  for (const [id, [tab, orientation, unit, min, max, vars]] of Object.entries(want)) {
    const p = by[id];
    assert.equal(p.tab, tab, `${id} tab`);
    assert.equal(p.orientation, orientation, `${id} orientation`);
    assert.equal(p.unit, unit, `${id} unit`);
    assert.ok(Math.abs(resolve(p.min) - min) < 1e-9, `${id} min`);
    assert.ok(Math.abs(resolve(p.max) - max) < 1e-9, `${id} max`);
    assert.deepEqual([].concat(p.vars), vars, `${id} vars`);
    assert.ok(p.label && typeof p.label === 'string', `${id} label`);
  }
  assert.equal(by['dlg-threads'].scale, 2);
  assert.equal(by['dlg-accounts'].scale, 2);
  assert.equal(by.dual.label, 'Board and Activity split');
  assert.equal(by.ucard.label, 'Card width');
});

// ---------- DSK-T12 storage ----------
const mapStorage = (seed = {}) => {
  const m = new Map(Object.entries(seed));
  return { m, sets: [], getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { this.sets.push([k, v]); m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
};
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };

test('DSK-T12 loadPanes returns {} for missing, junk and throwing storage', () => {
  assert.deepEqual(loadPanes(mapStorage(), 'desk'), {});
  assert.deepEqual(loadPanes(mapStorage({ 'desk-panes:desk': '{not json' }), 'desk'), {});
  assert.deepEqual(loadPanes(mapStorage({ 'desk-panes:desk': '[1,2]' }), 'desk'), {});
  assert.deepEqual(loadPanes(throwing, 'desk'), {});
  assert.deepEqual(loadPanes(null, 'desk'), {});
});

test('DSK-T12 loadPanes drops values that are not finite numbers', () => {
  const s = mapStorage({ 'desk-panes:desk': JSON.stringify({ stage: 500, filters: 'wide', agents: null, dual: 0.9, bad: { a: 1 } }) });
  assert.deepEqual(loadPanes(s, 'desk'), { stage: 500, dual: 0.9 });
});

test('DSK-T12 savePane writes desk-panes:<tab>, merges ids and deletes with null', () => {
  const s = mapStorage();
  savePane(s, 'desk', 'stage', 500);
  assert.deepEqual(JSON.parse(s.m.get('desk-panes:desk')), { stage: 500 });
  savePane(s, 'desk', 'filters', 300);
  assert.deepEqual(JSON.parse(s.m.get('desk-panes:desk')), { stage: 500, filters: 300 });
  savePane(s, 'threads', 'threads', 200);
  assert.deepEqual(JSON.parse(s.m.get('desk-panes:threads')), { threads: 200 });
  savePane(s, 'desk', 'stage', null);
  assert.deepEqual(JSON.parse(s.m.get('desk-panes:desk')), { filters: 300 });
  savePane(s, 'desk', 'filters', null);
  assert.equal(s.m.has('desk-panes:desk'), false);
  assert.ok(s.m.has('desk-panes:threads'));
});

test('DSK-T12 savePane never throws', () => {
  assert.doesNotThrow(() => savePane(throwing, 'desk', 'stage', 500));
  assert.doesNotThrow(() => savePane(throwing, 'desk', 'stage', null));
  assert.doesNotThrow(() => savePane(null, 'desk', 'stage', 500));
  assert.doesNotThrow(() => savePane(mapStorage({ 'desk-panes:desk': 'junk' }), 'desk', 'stage', 500));
});

// ---------- DSK-T13 DOM ----------
const el = (doc, tag, { id, cls, attrs = {}, rect } = {}) => {
  const n = doc.createElement(tag);
  if (id) n.setAttribute('id', id);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (rect) n.getBoundingClientRect = () => ({ left: 0, top: 0, right: rect.width ?? 0, bottom: rect.height ?? 0, width: 0, height: 0, ...rect });
  return n;
};
const put = (parent, ...kids) => { parent.append(...kids); return parent; };
const kids = (n) => [...n.children].filter((c) => c.tagName !== '#TEXT');

function page({ focusedFirst = true } = {}) {
  const doc = makeDocument();
  const cardRect = (focused) => ({ width: focused ? 1620 : 180 });
  const c1 = el(doc, 'section', { cls: focusedFirst ? 'dcard' : 'dcard narrow', rect: cardRect(focusedFirst) });
  const c2 = el(doc, 'section', { cls: focusedFirst ? 'dcard narrow' : 'dcard', rect: cardRect(!focusedFirst) });
  const cards = put(el(doc, 'div', { id: 'cards', rect: { width: 1812 } }), c1, c2);
  const fstage = el(doc, 'div', { cls: 'fstage', rect: { height: 500 } });
  const fagents = el(doc, 'div', { cls: 'fagents', rect: { width: 500 } });
  const ftasks = el(doc, 'div', { cls: 'ftasks', rect: { width: 500 } });
  const fgrid2 = put(el(doc, 'div', { cls: 'fgrid2', rect: { width: 1000 } }), fagents, ftasks);
  const act = put(el(doc, 'div', { cls: 'act' }), fstage, fgrid2);
  put(c2, act);
  const filters = el(doc, 'div', { id: 'filters', cls: 'filters', rect: { height: 300 } });
  put(filters, el(doc, 'span', { cls: 'chip' }));
  const panel = el(doc, 'aside', { cls: 'panel', rect: { width: 560 } });
  const holder = el(doc, 'div', { cls: 'threadsholder', rect: { height: 400 } });
  const acc = el(doc, 'b', { id: 'accLive' });
  const dlgBody = put(el(doc, 'div', { id: 'dlgBody' }), holder, acc);
  const dlg = put(el(doc, 'dialog', { id: 'dlg', rect: { width: 1100 } }), dlgBody);
  const u1 = el(doc, 'div', { cls: 'ucard', rect: { width: 420 } });
  const u2 = el(doc, 'div', { cls: 'ucard', rect: { width: 420 } });
  const usage = put(el(doc, 'div', { id: 'usageMain' }), u1, u2);
  put(doc.body, cards, filters, panel, dlg, usage);
  return { doc, cards, c1, c2, act, fstage, fgrid2, fagents, ftasks, filters, panel, dlg, dlgBody, holder, acc, usage, u1, u2 };
}
const handles = (doc, id) => doc.querySelectorAll('.pane-handle').filter((h) => !id || h.dataset.pane === id);
const panes9 = (doc) => handles(doc).filter((h) => !h.dataset.edge); // Δ 2026-12-22 (T-0218): the nine of T-0120; the edges of the declared windows carry data-edge (WIN-T11)
const one = (doc, id) => { const h = handles(doc, id); assert.equal(h.length, 1, `exactly one ${id} handle`); return h[0]; };
const mount = (p, storage = mapStorage()) => ({ storage, api: mountPanes({ document: p.doc, storage, win, observe: null }) });
const key = (doc, h, k) => doc.fire(h, 'keydown', { key: k });
const saved = (storage, tab) => JSON.parse(storage.m.get(`desk-panes:${tab}`) ?? '{}');
const near = (a, b, msg, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${msg ?? ''} ${a} vs ${b}`);

test('DSK-T13 ensure inserts exactly one handle per target in the right place', () => {
  const p = page();
  mount(p);
  assert.equal(handles(p.doc, 'stage').length, 1);
  for (const id of ['dual', 'filters', 'stage', 'agents', 'threads', 'dlg-threads', 'dlg-accounts', 'ucard', 'drawer']) one(p.doc, id);
  assert.equal(panes9(p.doc).length, 9);
  const stage = one(p.doc, 'stage');
  const act = kids(p.act);
  assert.equal(act[act.indexOf(p.fstage) + 1], stage, 'stage handle is the next sibling of .fstage');
  const cards = kids(p.cards).filter((k) => !k.dataset.edge);
  assert.equal(cards.length, 3);
  assert.equal(cards[1], one(p.doc, 'dual'), 'dual handle sits between the cards');
  const grid = kids(p.fgrid2);
  assert.equal(grid[grid.indexOf(p.ftasks) - 1], one(p.doc, 'agents'), 'agents handle sits before .ftasks');
  const f = kids(p.filters);
  assert.equal(f[f.length - 1], one(p.doc, 'filters'), 'filters handle is last child of #filters');
  const pn = kids(p.panel);
  assert.equal(pn[pn.length - 1], one(p.doc, 'drawer'), 'drawer handle is last child of .panel');
  const body = kids(p.dlgBody);
  assert.equal(body[body.indexOf(p.holder) + 1], one(p.doc, 'threads'), 'threads handle follows .threadsholder');
  assert.equal(one(p.doc, 'dlg-threads').parentNode, p.dlg);
  assert.equal(one(p.doc, 'dlg-accounts').parentNode, p.dlg);
  const u = kids(p.u1);
  assert.equal(u[u.length - 1], one(p.doc, 'ucard'), 'ucard handle is last child of the first .ucard');
  assert.equal(handles(p.doc).filter((h) => p.u2.contains(h)).length, 0);
});

test('DSK-T13 every handle has role, tabindex, orientation and aria values; identity is dataset.pane', () => {
  const p = page();
  mount(p);
  for (const spec of PANES) {
    const h = one(p.doc, spec.id);
    assert.equal(h.dataset.pane, spec.id);
    assert.equal(h.getAttribute('role'), 'separator');
    assert.equal(h.getAttribute('tabindex'), '0');
    assert.equal(h.getAttribute('aria-orientation'), spec.orientation);
    assert.equal(h.getAttribute('aria-label'), `Resize ${spec.label}`);
    near(Number(h.getAttribute('aria-valuemin')), resolve(spec.min), `${spec.id} valuemin`);
    assert.ok(Math.abs(Number(h.getAttribute('aria-valuemax')) - resolve(spec.max)) <= 1, `${spec.id} valuemax`);
    assert.ok(Number.isFinite(Number(h.getAttribute('aria-valuenow'))), `${spec.id} valuenow`);
  }
  assert.equal(Number(one(p.doc, 'stage').getAttribute('aria-valuenow')), 500);
});

test('DSK-T13 a second ensure adds nothing and calls no append or insertBefore', () => {
  const p = page();
  const { api } = mount(p);
  let calls = 0;
  const containers = [p.doc.body, p.cards, p.act, p.fgrid2, p.filters, p.panel, p.dlg, p.dlgBody, p.usage, p.u1, p.u2, p.c1, p.c2];
  for (const c of containers) for (const m of ['append', 'insertBefore', 'appendChild', 'prepend', 'replaceChildren']) {
    const orig = c[m];
    c[m] = (...a) => { calls += 1; return orig(...a); };
  }
  api.ensure();
  api.ensure();
  assert.equal(calls, 0);
  assert.equal(panes9(p.doc).length, 9);
});

test('DSK-T13 after #filters.replaceChildren the next ensure re-adds its handle', () => {
  const p = page();
  const { api } = mount(p);
  p.filters.replaceChildren(el(p.doc, 'span', { cls: 'chip' }));
  assert.equal(handles(p.doc, 'filters').length, 0);
  api.ensure();
  const f = kids(p.filters);
  assert.equal(f[f.length - 1], one(p.doc, 'filters'));
});

test('DSK-T13 ArrowDown on the stage handle sets start+16 px on body and saves desk-panes:desk', async () => {
  const p = page();
  const { storage } = mount(p);
  const ev = await key(p.doc, one(p.doc, 'stage'), 'ArrowDown');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '516px');
  assert.equal(saved(storage, 'desk').stage, 516);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(one(p.doc, 'stage').getAttribute('aria-valuenow'), '516');
});

test('DSK-T13 keys on the wrong axis do nothing; Home and End hit min and max', async () => {
  const p = page();
  const { storage } = mount(p);
  const stage = one(p.doc, 'stage');
  await key(p.doc, stage, 'ArrowRight');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '');
  assert.equal(storage.sets.length, 0);
  await key(p.doc, stage, 'Home');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '240px');
  await key(p.doc, stage, 'End');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), `${H - 160}px`);
  assert.equal(saved(storage, 'desk').stage, H - 160);
});

test('DSK-T13 dblclick removes the var and the stored id', async () => {
  const p = page();
  const { storage } = mount(p);
  const stage = one(p.doc, 'stage');
  await key(p.doc, stage, 'ArrowDown');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '516px');
  await p.doc.fire(stage, 'dblclick', {});
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '');
  assert.equal(storage.m.has('desk-panes:desk'), false);
});

test('DSK-T13 pointer drag: +40 px, live on move, saved once at pointerup (C2, C14)', async () => {
  const p = page();
  const { storage } = mount(p);
  const stage = one(p.doc, 'stage');
  const down = await p.doc.fire(stage, 'pointerdown', { button: 0, clientX: 0, clientY: 100, pointerId: 1 });
  assert.equal(down.defaultPrevented, true, 'pointerdown prevents the compat mousedown');
  assert.equal(p.doc.body.classList.contains('resizing'), true);
  await p.doc.fire(p.doc, 'pointermove', { clientX: 0, clientY: 140, pointerId: 1 });
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '540px');
  assert.equal(storage.sets.length, 0, 'no save on move');
  await p.doc.fire(p.doc, 'pointerup', { clientX: 0, clientY: 140, pointerId: 1 });
  assert.equal(storage.sets.length, 1, 'one save at pointerup');
  assert.equal(saved(storage, 'desk').stage, 540);
  assert.equal(p.doc.body.classList.contains('resizing'), false);
  await p.doc.fire(p.doc, 'pointermove', { clientX: 0, clientY: 300, pointerId: 1 });
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '540px', 'move after up is ignored');
});

test('DSK-T13 drag survives the handle being replaced by a redraw (listeners live on document)', async () => {
  const p = page();
  const { storage, api } = mount(p);
  const stage = one(p.doc, 'stage');
  await p.doc.fire(stage, 'pointerdown', { button: 0, clientX: 0, clientY: 100, pointerId: 1 });
  stage.remove();
  api.ensure();
  await p.doc.fire(p.doc, 'pointermove', { clientX: 0, clientY: 120, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointerup', { clientX: 0, clientY: 120, pointerId: 1 });
  assert.equal(saved(storage, 'desk').stage, 520);
  assert.equal(storage.sets.length, 1);
});

test('DSK-T13 pointercancel saves once and clears resizing; non-primary button does nothing', async () => {
  const p = page();
  const { storage } = mount(p);
  const stage = one(p.doc, 'stage');
  await p.doc.fire(stage, 'pointerdown', { button: 2, clientX: 0, clientY: 100, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointermove', { clientX: 0, clientY: 150, pointerId: 1 });
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '');
  await p.doc.fire(stage, 'pointerdown', { button: 0, clientX: 0, clientY: 100, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointermove', { clientX: 0, clientY: 130, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointercancel', { clientX: 0, clientY: 130, pointerId: 1 });
  assert.equal(storage.sets.length, 1);
  assert.equal(p.doc.body.classList.contains('resizing'), false);
});

test('DSK-T13 dual: ArrowRight with the first card focused raises --pane-dual and sets narrow = 1 - v', async () => {
  const p = page({ focusedFirst: true });
  const { storage } = mount(p);
  await key(p.doc, one(p.doc, 'dual'), 'ArrowRight');
  const v = Number(p.doc.body.style.getPropertyValue('--pane-dual'));
  near(v, 0.9 + 16 / 1800, 'dual', 1e-4);
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual-narrow')), 1 - v);
  near(saved(storage, 'desk').dual, v, 'saved', 1e-4);
});

test('DSK-T13 dual: with the second card focused the sign flips', async () => {
  const p = page({ focusedFirst: false });
  mount(p);
  await key(p.doc, one(p.doc, 'dual'), 'ArrowRight');
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual')), 0.9 - 16 / 1800, 'dual', 1e-4);
});

test('DSK-T13 dual values are clamped to 0.75 - 0.95', async () => {
  const p = page();
  mount(p);
  const h = one(p.doc, 'dual');
  await key(p.doc, h, 'End');
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual')), 0.95);
  await key(p.doc, h, 'ArrowRight');
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual')), 0.95);
  await key(p.doc, h, 'Home');
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual')), 0.75);
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual-narrow')), 0.25);
});

test('DSK-T13 agents: ArrowRight with .fgrid2 width 1000 adds 1.6 percent', async () => {
  const p = page();
  const { storage } = mount(p);
  await key(p.doc, one(p.doc, 'agents'), 'ArrowRight');
  const raw = p.doc.body.style.getPropertyValue('--pane-agents');
  assert.ok(raw.endsWith('%'), raw);
  near(parseFloat(raw), 51.6);
  near(saved(storage, 'desk').agents, 51.6);
});

test('DSK-T13 dlg-threads: keys move 16 px, a drag of +80 moves 160 (scale 2)', async () => {
  const p = page();
  const { storage } = mount(p, mapStorage({ 'desk-panes:threads': JSON.stringify({ 'dlg-threads': 1000 }) }));
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-threads'), '1000px', 'saved value applied on mount');
  const h = one(p.doc, 'dlg-threads');
  await key(p.doc, h, 'ArrowRight');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-threads'), '1016px');
  await p.doc.fire(h, 'pointerdown', { button: 0, clientX: 500, clientY: 0, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointermove', { clientX: 580, clientY: 0, pointerId: 1 });
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-threads'), '1176px');
  await p.doc.fire(p.doc, 'pointerup', { clientX: 580, clientY: 0, pointerId: 1 });
  assert.equal(saved(storage, 'threads')['dlg-threads'], 1176);
});

test('DSK-T13 dlg-threads does nothing while .threadsholder is gone', async () => {
  const p = page();
  const { storage } = mount(p, mapStorage({ 'desk-panes:threads': JSON.stringify({ 'dlg-threads': 1000 }) }));
  const h = one(p.doc, 'dlg-threads');
  p.holder.remove();
  storage.sets.length = 0;
  await key(p.doc, h, 'ArrowRight');
  await p.doc.fire(h, 'pointerdown', { button: 0, clientX: 500, clientY: 0, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointermove', { clientX: 580, clientY: 0, pointerId: 1 });
  await p.doc.fire(p.doc, 'pointerup', { clientX: 580, clientY: 0, pointerId: 1 });
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-threads'), '1000px');
  assert.equal(storage.sets.length, 0);
  assert.equal(saved(storage, 'threads')['dlg-threads'], 1000);
});

test('DSK-T13 dlg-accounts acts only while #accLive is present', async () => {
  const p = page();
  mount(p, mapStorage({ 'desk-panes:accounts': JSON.stringify({ 'dlg-accounts': 700 }) }));
  const h = one(p.doc, 'dlg-accounts');
  await key(p.doc, h, 'ArrowRight');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-accounts'), '716px');
  p.acc.remove();
  await key(p.doc, h, 'ArrowRight');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-dlg-accounts'), '716px');
});

test('DSK-T13 saved values of every tab are applied on mount and clamped', () => {
  const p = page();
  mount(p, mapStorage({
    'desk-panes:desk': JSON.stringify({ stage: 99999, dual: 0.8, agents: 35, drawer: 650, filters: 300 }),
    'desk-panes:threads': JSON.stringify({ threads: 250 }),
    'desk-panes:usage': JSON.stringify({ ucard: 500 }),
  }));
  const v = (n) => p.doc.body.style.getPropertyValue(n);
  assert.ok(parseFloat(v('--pane-stage')) <= H - 160, v('--pane-stage'));
  near(Number(v('--pane-dual')), 0.8);
  near(Number(v('--pane-dual-narrow')), 0.2);
  near(parseFloat(v('--pane-agents')), 35);
  assert.equal(v('--pane-drawer'), '650px');
  assert.equal(v('--pane-filters'), '300px');
  assert.equal(v('--pane-threads'), '250px');
  assert.equal(v('--pane-ucard'), '500px');
});

test('DSK-T13 a throwing storage still mounts and resizes without throwing', async () => {
  const p = page();
  const api = mountPanes({ document: p.doc, storage: throwing, win, observe: null });
  assert.ok(api && typeof api.ensure === 'function');
  await key(p.doc, one(p.doc, 'stage'), 'ArrowDown');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '516px');
});

test('DSK-T13 destroy removes the handles and listeners, keeps the vars', async () => {
  const p = page();
  const { api } = mount(p);
  const stage = one(p.doc, 'stage');
  await key(p.doc, stage, 'ArrowDown');
  api.destroy();
  assert.equal(handles(p.doc).length, 0);
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '516px');
  await key(p.doc, stage, 'ArrowDown');
  assert.equal(p.doc.body.style.getPropertyValue('--pane-stage'), '516px', 'stale handle is inert');
  assert.equal(p.doc.listeners.filter((l) => ['pointermove', 'pointerup', 'pointercancel'].includes(l.type)).length, 0);
});

test('DSK-T13 dual: one arrow step is 16 px of card width, the unit is content width minus padding and gap', async () => {
  const p = page({ focusedFirst: true });
  const w = { ...win, getComputedStyle: () => ({ paddingLeft: '12px', paddingRight: '12px', columnGap: '12px' }) };
  mountPanes({ document: p.doc, storage: mapStorage(), win: w, observe: null });
  await key(p.doc, one(p.doc, 'dual'), 'ArrowRight');
  const space = 1812 - 36;
  near(Number(p.doc.body.style.getPropertyValue('--pane-dual')), 1620 / space + 16 / space, 'dual', 1e-4);
});
