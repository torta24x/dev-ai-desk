// WIN-T7 [sev:critical] Dev Desk T-0218: the browser's own copy, the desk's record, and what happens when one of them is old, broken or away.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable"
// §1 the first draw comes from the copy, then the desk's record wins · §2 every call names the person and is JSON
// §3 a failed write is kept, laid over the next read and sent again on focus · §4 old desk-panes sizes are sent once
// §5 another person in #me: the other layout, none of the first; a late answer for the first changes nothing · §6 a broken saved value never breaks the page and is not deleted
// §7 no storage and no desk: sizes work for the visit · §8 closing the page sends the last change · §9 two pages open on different windows
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, winPage, fakeDesk, mapStorage, copyOf, wait, until } from './fixtures/win-page.mjs';

const CELLS = { 'm:alpha': { x: 0, y: 0, w: 6, h: 8 }, 'm:beta': { x: 6, y: 0, w: 6, h: 8 }, usage: { x: 0, y: 8, w: 6, h: 4 }, tokens: { x: 6, y: 8, w: 6, h: 4 } };
const kept = (pages, who = 'p1', more = {}) => mapStorage({ [`desk-layout:${who}`]: JSON.stringify({ rev: 3, pages, pending: {} }), 'desk-layout-who': who, ...more });
const widen = async (p, n = 1) => { for (let i = 0; i < n; i++) await p.key(p.handles('[data-pane="drawer"]')[0], 'ArrowRight'); };

test('WIN-T7 §1 the saved layout is there at the first draw, before the desk answers; then the desk\'s record wins', async (t) => {
  let go; const desk = fakeDesk({ p1: { rev: 8, pages: { desk: { drawer: 620 }, system: { ...CELLS, usage: { x: 0, y: 30, w: 6, h: 4 } } } } }); desk.hold = new Promise((r) => { go = r; });
  const p = winPage({ desk, storage: kept({ desk: { drawer: 700, stage: 500 }, system: CELLS }) }); t.after(p.destroy); assert.equal(p.pane('drawer'), '700px'); assert.deepEqual(p.cells(), CELLS);
  go(); await until(() => p.pane('drawer') === '620px', 'the record of the desk'); assert.equal(p.cell('usage').y, 30); assert.equal(p.pane('stage'), '', 'reset elsewhere: gone here too'); assert.equal(copyOf(p.storage).rev, 8); assert.equal(desk.posts().length, 0);
});

test('WIN-T7 §2 every read and write names the person and is JSON; on the public address the name in the answer is used', async (t) => {
  const p = await openPage(t); await widen(p); await until(() => p.desk.posts().length, 'a write');
  for (const c of p.desk.calls) { assert.equal(c.path, '/api/layout'); assert.equal(c.headers['x-desk-user'], 'p1'); assert.match(c.headers['content-type'], /^application\/json/); } assert.deepEqual(p.desk.posts()[0], { tab: 'desk', set: { drawer: 576 } });
  const desk = fakeDesk({ p9: { pages: { desk: { drawer: 777 } } } }); desk.is = 'p9'; const q = winPage({ desk, user: '' }); t.after(q.destroy); await until(() => q.pane('drawer') === '777px', 'the session person\'s layout'); assert.equal(copyOf(q.storage, 'p9').pages.desk.drawer, 777); assert.equal(q.storage.m.get('desk-layout-who'), 'p9');
});

test('WIN-T7 §2b five steps in a row are one write', async (t) => { const p = await openPage(t); await widen(p, 5); await until(() => p.desk.posts().length, 'a write'); await wait(500); assert.deepEqual(p.desk.posts(), [{ tab: 'desk', set: { drawer: 640 } }]); });

test('WIN-T7 §3 a write that fails is kept, survives a reload and is sent on the next focus', async (t) => {
  const p = await openPage(t, { desk: fakeDesk({ p1: { pages: { desk: { drawer: 600, stage: 500 } } } }) }); p.desk.fail = true; await widen(p); await until(() => p.desk.posts().length, 'the try'); await wait(30); assert.equal(p.pane('drawer'), '616px'); assert.equal(p.desk.pages('p1').desk.drawer, 600);
  p.desk.fail = false; p.desk.rows.get('p1').pages.desk.stage = 640; p.win.dispatchEvent({ type: 'focus' }); await until(() => p.desk.pages('p1').desk.drawer === 616, 'sent again on focus'); await until(() => p.pane('stage') === '640px', 'and the change of another page is read');
  p.desk.fail = true; await widen(p); const n = p.desk.posts().length; await until(() => p.desk.posts().length > n, 'the try'); await wait(30); p.destroy(); p.desk.fail = false;
  const q = await openPage(t, { desk: p.desk, storage: p.storage }); assert.equal(q.pane('drawer'), '632px', 'the unsent change lies over the record'); await until(() => p.desk.pages('p1').desk.drawer === 632, 'and is sent after the reload');
});

test('WIN-T7 §4 sizes saved by the old page are sent once, when the desk has none; they are never read again', async (t) => {
  const old = { 'desk-panes:desk': '{"drawer":720,"stage":500}', 'desk-panes:usage': '{"ucard":500}', 'desk-panes:threads': 'broken' }; const storage = mapStorage(old); const p = await openPage(t, { storage });
  await until(() => p.desk.pages('p1').usage && p.desk.pages('p1').desk, 'the old sizes are sent'); assert.deepEqual(p.desk.pages('p1'), { desk: { drawer: 720, stage: 500 }, usage: { ucard: 500 } }); await until(() => p.pane('drawer') === '720px', 'and shown'); for (const [k, v] of Object.entries(old)) assert.equal(storage.m.get(k), v, 'left in place');
  p.desk.rows.set('p1', { rev: 9, pages: {} }); const n = p.desk.posts().length; p.destroy(); const q = await openPage(t, { desk: p.desk, storage }); await wait(500); assert.equal(q.pane('drawer'), ''); assert.equal(p.desk.posts().length, n, 'not sent a second time');
  const s = await openPage(t, { desk: p.desk, storage, user: 'p2' }); await wait(500); assert.equal(s.pane('drawer'), '', 'the next person on this browser does not get them'); assert.equal(p.desk.rows.has('p2'), false);
  const r = await openPage(t, { storage: mapStorage(old), desk: fakeDesk({ p1: { rev: 4, pages: { desk: { drawer: 450 } } } }) }); await wait(500); assert.equal(r.desk.posts().length, 0, 'the desk has a record: the old sizes stay out'); assert.equal(r.pane('drawer'), '450px');
});

test('WIN-T7 §5 another person: that layout and nothing of the first, also when the first one\'s answer comes late', async (t) => {
  const desk = fakeDesk({ p1: { pages: { desk: { drawer: 700, stage: 500 }, system: CELLS } }, p2: { pages: { desk: { drawer: 480 } } } }); const p = await openPage(t, { desk }); assert.equal(p.on(), true);
  const change = async (u) => { p.me.value = u; await p.doc.fire(p.me, 'change'); };
  await change('p2'); await until(() => p.pane('drawer') === '480px', 'the second person\'s drawer'); assert.equal(p.pane('stage'), ''); assert.equal(p.on(), false); await widen(p); await until(() => desk.pages('p2').desk.drawer === 496, 'saved for the second'); assert.equal(desk.pages('p1').desk.drawer, 700);
  await widen(p); await change('p3'); await wait(600); assert.equal(p.pane('drawer'), ''); assert.equal(desk.pages('p3').desk, undefined, 'the unsent change of p2 does not become p3\'s');
  let go; desk.hold = new Promise((r) => { go = r; }); const n = desk.gets(); await change('p1'); await until(() => desk.gets() > n, 'the read for p1'); const slow = desk.hold; desk.hold = null; await change('p3'); await wait(30); go(); await slow; await wait(50); assert.equal(p.pane('drawer'), '', 'the late answer for p1 is dropped'); assert.equal(p.on(), false);
  // the public address: the page still remembers p1, the session is p2, and p1 left an unsent change in this browser
  const left = { ...copyOf(kept({ desk: { drawer: 700 } })), pending: { desk: { stage: 444 } } }; const storage = kept({}, 'p1', { 'desk-layout:p1': JSON.stringify(left) }); const pub = fakeDesk({ p2: { pages: { desk: { drawer: 480 } } } }); pub.is = 'p2'; const q = await openPage(t, { desk: pub, storage }); await until(() => q.pane('drawer') === '480px', 'the layout of the session'); q.win.dispatchEvent({ type: 'focus' }); await wait(500);
  assert.equal(q.pane('stage'), ''); assert.deepEqual(pub.pages('p2'), { desk: { drawer: 480 } }, 'the change of p1 is not written for p2'); assert.deepEqual(copyOf(storage).pending, left.pending, 'and still waits for p1');
});

test('WIN-T7 §6 a broken copy or record never throws, shows the rest, and is neither deleted nor sent back changed', async (t) => {
  for (const raw of ['{broken', 'null', '[]', '7', '"x"', '{"pages":7}', '{"rev":1,"pages":{"desk":null,"system":[1]},"pending":"x"}', '{"rev":1,"pages":{"desk":{"drawer":"wide"},"system":{"m:alpha":5}},"pending":{"desk":7}}']) {
    const q = await openPage(t, { storage: mapStorage({ 'desk-layout:p1': raw, 'desk-layout-who': 'p1' }) }); assert.equal(q.pane('drawer'), '', raw); assert.equal(q.handles('[data-pane="drawer"]').length, 1, raw); await widen(q); assert.equal(q.pane('drawer'), '576px', raw);
  }
  const odd = { desk: { drawer: { x: 1, y: 1, w: 3, h: 3 }, stage: 500, 'some-later-window': 321, dual: null, filters: 'tall' }, system: { ...CELLS, 'm:alpha': 700, usage: { x: 9, y: 8, w: 9, h: 4 }, tokens: { x: 6, y: 8, w: 6 }, 'm:old': { x: 0, y: 40, w: 6, h: 6 } }, later: { a: 5 } };
  const p = await openPage(t, { desk: fakeDesk({ p1: { pages: odd } }) }); assert.equal(p.pane('drawer'), ''); assert.equal(p.pane('stage'), '500px'); assert.equal(p.pane('filters'), '');
  const c = Object.entries(p.cells()); for (const [k, v] of c) assert.ok(v && ['x', 'y', 'w', 'h'].every((i) => Number.isInteger(v[i])) && v.x + v.w <= 12, `${k} ${JSON.stringify(v)}`); assert.equal(c.some(([, a], i) => c.slice(i + 1).some(([, b]) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)), false);
  await p.key(p.handles('[data-pane="dlg-threads"]')[0], 'ArrowRight'); await until(() => p.desk.posts().length, 'a write'); assert.deepEqual(Object.keys(p.desk.posts()[0].set), ['dlg-threads'], 'only the new change is sent'); assert.deepEqual(p.desk.pages('p1').desk, odd.desk); assert.deepEqual(p.desk.pages('p1').system, odd.system); assert.equal(p.desk.pages('p1').later.a, 5);
});

test('WIN-T7 §7 storage blocked and the desk away, or an answer that is no layout: sizes work for this visit', async (t) => {
  const no = () => { throw new Error('denied'); }; const desk = fakeDesk(); desk.fail = true; const p = winPage({ desk, storage: { getItem: no, setItem: no, removeItem: no, key: no, length: 0 } }); t.after(p.destroy); await wait(30); await widen(p, 2); await p.drag(p.head('usage'), 0, 640); await wait(500); assert.equal(p.pane('drawer'), '592px'); assert.equal(p.on(), true);
  for (const body of ['<html>', 'null', '{}', '{"who":"p1","rev":1,"pages":[1]}', '{"error":"server_error"}']) { const d = fakeDesk(); d.fetch = async () => ({ ok: !body.includes('error'), status: body.includes('error') ? 500 : 200, json: async () => JSON.parse(body), text: async () => body }); const q = winPage({ desk: d, storage: kept({ desk: { drawer: 700 } }) }); t.after(q.destroy); await wait(30); await widen(q); assert.match(q.pane('drawer'), /^\d+px$/, body); }
});

test('WIN-T7 §8 the page is closed right after a change: it is sent at once, in a way that outlives the page', async (t) => {
  const p = await openPage(t); await widen(p); p.win.dispatchEvent({ type: 'pagehide' }); await wait(20); assert.deepEqual(p.desk.posts(), [{ tab: 'desk', set: { drawer: 576 } }]); assert.equal(p.desk.calls.at(-1).keepalive, true);
});

test('WIN-T7 §9 two open pages change different windows: both stay, and each shows the other\'s after focus', async (t) => {
  const desk = fakeDesk({ p1: { pages: { system: CELLS } } }); const a = await openPage(t, { desk }), b = await openPage(t, { desk }); await Promise.all([widen(a), b.drag(b.head('usage'), 0, 640)]);
  await until(() => desk.pages('p1').desk?.drawer === 576 && desk.pages('p1').system.usage.y === 18, 'both are saved'); a.win.dispatchEvent({ type: 'focus' }); b.win.dispatchEvent({ type: 'focus' }); await until(() => a.cell('usage').y === 18 && b.pane('drawer') === '576px', 'each shows both');
  // both put a different card on the same free cells, each without knowing of the other: both writes stay, and no card lies on another
  await Promise.all([a.drag(a.head('m:beta'), 0, 64 * 40), b.drag(b.head('tokens'), 0, 64 * 33)]); await until(() => desk.pages('p1').system['m:beta'].y === 40 && desk.pages('p1').system.tokens.y === 41, 'both are saved'); a.win.dispatchEvent({ type: 'focus' }); b.win.dispatchEvent({ type: 'focus' }); await wait(60);
  for (const p of [a, b]) { const c = Object.values(p.cells()); assert.equal(c.some((x, i) => c.slice(i + 1).some((y) => x.x < y.x + y.w && y.x < x.x + x.w && x.y < y.y + y.h && y.y < x.y + x.h)), false, JSON.stringify(p.cells())); } assert.deepEqual(a.cells(), b.cells(), 'both pages show the same');
});
