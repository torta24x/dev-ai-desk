// CRD-T8 [sev:high] Dev Desk T-0324: new data on an open ticket never takes away what a person is doing.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T8 s1 equal data and s1b older data change nothing. s2 changed data: folds, More, the scroll place and the focus stay. s3 an open and a refused edit.
// CRD-T8 s4 each thing that holds the redraw back, and that it lands after. s5 another ticket. s6 a board ticket without a history. s7 nothing asks the desk by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, SHAPES, all, byClass, drawer, drawn, field, iso, mk, need, one, panelJs, plain, press, pub, refused, tick, up } from './helpers/crd-fixture.mjs';

const ASKS = [{ n: 1, item: 'made-up ask', who: 'agent', state: 'next', note: '' }];
const T = (over = {}, fields = {}) => mk({ status: 'building', ...over }, { asks: ASKS, asksRev: 1, ...fields });
const NEWER = (over = {}, fields = {}) => plain(T({ name: 'Newer name', updatedAt: iso(1), ...over }, fields));
const PATCH = 'PATCH /api/tickets/T-0901', MOVE = 'POST /api/tickets/T-0901/move';
const start = async (o = {}, t = T()) => { const d = drawer({ ...o }); await d.open(t); assert.equal(typeof d.p.update, 'function', 'no export: update() on the drawer'); return d; };
const name = (d) => field(d.el, 'name').textContent; const part = (d, p, n = '1') => one(d.el, (x) => x.dataset?.part === p && (p === 'new-item' || x.dataset?.ask === n));
const held = (d, what) => { assert.equal(d.p.update(NEWER()), false, `${what}: held`); assert.notEqual(name(d), 'Newer name', `${what}: not drawn`); };
const lands = (d, what) => assert.equal(name(d), 'Newer name', `${what}: the held data lands after`);

test('CRD-T8 s1 the same data again: no node is replaced', async () => {
  const live = { running: 1, tokensSpent: 10 }; const d = await start({ live: () => live }); const was = d.cats(), title = field(d.el, 'name');
  assert.equal(d.p.update(plain(T())), false); assert.deepEqual(d.cats().map((c, i) => c === was[i]), was.map(() => true)); assert.equal(field(d.el, 'name'), title);
  live.running = 3; assert.equal(d.p.update(plain(T())), true, 'the number of agents is new'); assert.match(d.sec('status').textContent, /3 running/); live.tokensSpent = 987; assert.equal(d.p.update(plain(T())), true); assert.ok(d.sec('work').textContent.includes('987'));
});
test('CRD-T8 s1b an older copy writes nothing back', async () => {
  const d = await start(); assert.equal(d.p.update(plain(T({ name: 'Old name', updatedAt: iso(9) }))), false); assert.equal(name(d), T().name); assert.equal(d.p.ticket.name, T().name);
});
test('CRD-T8 s2 changed data is drawn; an open fold, More, the scroll place and the focus stay', async () => {
  const long = 'made-up words of the owner '.repeat(12); const d = await start({}, T({ ownerWords: long })); const f = d.fold('history'); f.open = true; await d.fire(f, 'toggle'); await d.fire(byClass(d.sec('what'), 'more')[0], 'click');
  const body = d.body(); body.scrollTop = 240; const button = one(field(d.el, 'agent'), (n) => n.dataset?.role === 'value'); button.focus();
  assert.equal(d.p.update(NEWER({ ownerWords: long })), true); assert.equal(name(d), 'Newer name'); assert.equal(d.fold('history').open, true, 'the fold'); assert.equal(byClass(d.sec('what'), 'more')[0].textContent, 'Less', 'More'); assert.ok(!d.fold('prompt').open);
  assert.equal(d.body(), body, 'the same scroller'); assert.equal(body.scrollTop, 240, 'the scroll place'); const at = d.document.focused; assert.ok(at && d.el.contains(at), 'the focus is on a node of the page'); assert.equal(up(at, (n) => n.dataset?.field)?.dataset.field, 'agent', 'on the same control');
});
test('CRD-T8 s3 an open edit keeps its words; the new data shows after Esc or a good save', async () => {
  const d = await start(); const i = await d.edit('agent', 'half a na'); held(d, 'an open edit'); assert.ok(d.el.contains(i)); assert.equal(i.value, 'half a na'); await d.fire(i, 'keydown', { key: 'Escape' }); assert.ok(d.isOpen()); lands(d, 'Esc');
  const g = await start({ answers: { [PATCH]: (b) => ({ ...T({ updatedAt: iso(2) }), ...b }) } }); const j = await g.edit('agent', 'builder-7'); held(g, 'an open edit'); await g.fire(j, 'keydown', { key: 'Enter' }); lands(g, 'a good save');
});
test('CRD-T8 s3b a refused edit is still an open edit: its words and the refusal stay through every update', async () => {
  const d = await start({ answers: { [PATCH]: refused('agent must be some text') } }); const i = await d.edit('agent', ' x'); await d.fire(i, 'keydown', { key: 'Enter' }); const err = () => one(field(d.el, 'agent'), (n) => n.dataset?.role === 'error').textContent; assert.match(err(), /some text/);
  held(d, 'a refusal'); assert.equal(d.p.update(NEWER({ updatedAt: iso(0.5) })), false); assert.ok(d.el.contains(i)); assert.equal(i.value, ' x'); assert.match(err(), /some text/); await d.fire(i, 'keydown', { key: 'Escape' }); lands(d, 'Esc');
});
test('CRD-T8 s3c an edit on its way to the desk is not drawn over', async () => {
  let go; const gate = new Promise((r) => (go = r)); const d = await start({ answers: { [PATCH]: (b) => gate.then(() => ({ ...T({ updatedAt: iso(2) }), ...b })) } }); const i = await d.edit('agent', 'builder-7'); const saving = d.fire(i, 'keydown', { key: 'Enter' }); await tick(); held(d, 'saving'); go(); await saving; await tick(); lands(d, 'saved');
});
test('CRD-T8 s4 asks: a save on its way, a refused save, a cell with the focus, words in the new-ask box', async () => {
  let go; const gate = new Promise((r) => (go = r)); const saved = (b) => ({ ...T({ updatedAt: iso(2) }), fields: { ...T().fields, ...b.fields, asksRev: 2 } });
  const a = await start({ answers: { [PATCH]: (b) => gate.then(() => saved(b)) } }); const s = part(a, 'state'); s.value = 'done'; const run = a.fire(s, 'change'); await tick(); held(a, 'an asks save on its way'); assert.equal(part(a, 'state').value, 'done'); go(); await run; await tick(10); lands(a, 'asks saved');
  assert.equal(part(a, 'state').value, 'done', 'the asks just saved are newer than the asks of the held copy (asksRev 1)'); assert.equal(a.p.ticket.fields.asksRev, 2);
  const r = await start({ answers: { [PATCH]: refused('item must be some text') } }); const it = part(r, 'item'); it.value = ''; await r.fire(it, 'change'); await tick(5); held(r, 'a refused asks save'); assert.ok(r.el.contains(it)); assert.equal(it.value, ''); assert.match(one(r.el, (n) => n.dataset?.role === 'asks-error').textContent, /some text/);
  r.answers[PATCH] = saved; it.value = 'better words'; await r.fire(it, 'change'); await tick(10); lands(r, 'the asks saved at last');
  for (const p of ['item', 'state']) { const d = await start(); const c = part(d, p); await d.fire(c, 'focus'); held(d, `the focus in ${p}`); assert.ok(d.el.contains(c)); await d.fire(c, 'blur'); lands(d, `leaving ${p}`); }
  const n = await start(); const box = part(n, 'new-item'); await n.fire(box, 'focus'); box.value = 'a new as'; await n.fire(box, 'input'); await n.fire(box, 'blur'); held(n, 'words in the new-ask box'); assert.equal(part(n, 'new-item').value, 'a new as'); await n.fire(box, 'focus'); box.value = ''; await n.fire(box, 'input'); await n.fire(box, 'blur'); lands(n, 'an empty box');
});
test('CRD-T8 s4d words left in the new-ask box hold every newer copy back and are never lost: also after a redraw by another act, and Add ask sends them', async () => {
  const saved = (b) => ({ ...T({ updatedAt: iso(2) }), ...b, fields: { ...T().fields, ...b.fields, asksRev: b.fields ? 2 : 1 } }); const d = await start({ answers: { [PATCH]: saved } }); const box = part(d, 'new-item'); await d.fire(box, 'focus'); box.value = 'a long new ask'; await d.fire(box, 'input'); await d.fire(box, 'blur');
  held(d, 'words left in the box'); assert.equal(d.p.update(NEWER({ updatedAt: iso(0.5) })), false); await d.fire(d.sec('status'), 'keydown', { key: 'Tab' }); await press(d.fire, d.fold('prompt').children[0]); await tick(5); assert.notEqual(name(d), 'Newer name', 'other keys and presses do not let it land'); assert.equal(part(d, 'new-item').value, 'a long new ask');
  const i = await d.edit('agent', 'builder-7'); await d.fire(i, 'keydown', { key: 'Enter' }); await tick(5); assert.equal(field(d.el, 'agent').textContent, 'builder-7', 'another field is saved and drawn'); assert.equal(part(d, 'new-item').value, 'a long new ask', 'a redraw keeps the words');
  await d.fire(one(d.sec('what'), (n) => n.tagName === 'BUTTON' && n.textContent === 'Add ask'), 'click'); await tick(10); assert.equal(d.calls.at(-1)[2].fields.asks.at(-1).item, 'a long new ask', 'sent as it was typed'); assert.equal(part(d, 'new-item').value, ''); lands(d, 'the ask added');
});
test('CRD-T8 s4b the open move menu, a refused move until the next key or press, and the line of reloaded asks', async () => {
  const pill = (d) => one(d.el, (n) => n.dataset?.role === 'status'); const menu = (d) => one(d.el, (n) => n.dataset?.role === 'moves');
  const m = await start(); await m.fire(pill(m), 'click'); const open = menu(m); assert.ok(open); held(m, 'the menu'); assert.equal(menu(m), open, 'still open'); await m.fire(pill(m), 'click'); await tick(5); assert.equal(menu(m), undefined); lands(m, 'the menu closed');
  for (const act of [(d) => d.fire(d.cat('status'), 'keydown', { key: 'Tab' }), (d) => press(d.fire, d.fold('prompt').children[0])]) {
    const r = await start({ answers: { [MOVE]: refused('needs a review first') } }); await r.fire(pill(r), 'click'); await r.fire(menu(r).children[0], 'click'); const err = () => one(r.el, (n) => n.dataset?.role === 'error-status').textContent; assert.match(err(), /needs a review/);
    held(r, 'a refused move'); assert.match(err(), /needs a review/, 'the reason can be read'); await act(r); await tick(5); lands(r, 'the next key or press'); }
  const stale = Object.assign(new Error('changed'), { code: 'stale_asks', reason: 'Asks changed, reload' }); const a = await start({ answers: { [PATCH]: stale, 'GET /api/tickets/T-0901': T({ updatedAt: iso(2) }, { asksRev: 5 }) } }); const c = part(a, 'state'); c.value = 'stuck'; await a.fire(c, 'change'); await tick(10);
  const line = () => one(a.el, (n) => n.dataset?.role === 'asks-error').textContent; assert.match(line(), /reloaded/i); held(a, 'the line of reloaded asks (check r2, B1)'); assert.match(line(), /reloaded/i); await a.fire(a.cat('status'), 'keydown', { key: 'Tab' }); lands(a, 'the next key');
});
test('CRD-T8 s4c only the newest copy is held, older asks never come back, and closing drops what is held', async () => {
  const d = await start({}, T({}, { asksRev: 3, asks: [{ ...ASKS[0], state: 'done' }] })); assert.equal(d.p.update(NEWER({}, { asksRev: 2 })), true); assert.equal(d.p.ticket.fields.asksRev, 3); assert.equal(part(d, 'state').value, 'done'); assert.equal(name(d), 'Newer name');
  const h = await start(); const i = await h.edit('agent', 'x'); h.p.update(NEWER({ name: 'First', updatedAt: iso(2) })); h.p.update(NEWER({ name: 'Newest', updatedAt: iso(1) })); h.p.update(NEWER({ name: 'Late but older', updatedAt: iso(1.5) })); await h.fire(i, 'keydown', { key: 'Escape' }); assert.equal(name(h), 'Newest');
  const c = await start(); await c.fire(part(c, 'item'), 'focus'); held(c, 'the focus'); await c.p.close(); await c.open(mk({ key: 'T-0902', name: 'Other lamp' })); await c.fire(c.cat('status'), 'keydown', { key: 'Tab' }); assert.equal(name(c), 'Other lamp'); assert.equal(c.p.ticket.key, 'T-0902');
});
test('CRD-T8 s8 the line of reloaded asks outlives the press that caused it, also when the desk answers inside the press, and goes with the next act', async () => {
  const words = 'made-up words of the owner '.repeat(12); const stale = Object.assign(new Error('changed'), { code: 'stale_asks', reason: 'Asks changed, reload' });
  for (const [what, find] of [['a fold', (d) => d.fold('prompt').children[0]], ['More', (d) => byClass(d.sec('what'), 'more')[0]]]) for (const next of ['press', 'key']) {
    const d = await start({ answers: { [PATCH]: stale, 'GET /api/tickets/T-0901': T({ ownerWords: words, updatedAt: iso(2) }, { asksRev: 5 }) } }, T({ ownerWords: words })); const line = () => one(d.el, (n) => n.dataset?.role === 'asks-error').textContent; const cell = part(d, 'item'), button = find(d);
    await d.fire(cell, 'focus'); cell.value = 'my own words'; await d.fire(button, 'mousedown'); await d.fire(cell, 'change'); await d.fire(cell, 'blur'); await tick(20); assert.ok(d.calls.some(([m]) => m === 'GET'), 'the desk answered inside the press');
    await Promise.all([d.fire(button, 'mouseup'), d.fire(button, 'click')]); await tick(10); /* a browser sends the two with no timer between */ assert.match(line(), /Someone else changed these asks; reloaded/, `${what}: still there after the click`);
    if (next === 'press') await press(d.fire, d.fold('acceptance').children[0]); else await d.fire(d.sec('status'), 'keydown', { key: 'Tab' }); await tick(10); assert.equal(line(), '', `${what}: gone with the next ${next}`);
  }
});
test('CRD-T8 s5 no ticket open, or another key: nothing', async () => {
  const d = await start(); assert.equal(d.p.update(NEWER({ key: 'T-0999' })), false); assert.equal(name(d), T().name); await d.p.close(); assert.equal(d.p.update(NEWER()), false); assert.ok(!d.isOpen());
});
// Changed 2026-12-29 (review of T-0324): s6 pinned that the held history and claims stay as they are under a new state. Then Status said "Testing, review" while History ended in Building,
// and nothing told the reader. Kept: nothing readable is lost. New: the three parts tell one story, by the fresh ticket or by a word that these lines are older.
const OLD = /\b(old|older|earlier|as of|before|not up to date|may be behind|reload)\b/i;
const marked = (n) => all(n, (x) => x.tagName && x.children.every((c) => !c.tagName) && x.textContent !== 'Older note' && OLD.test(x.textContent)).length > 0; // a line of its own says it
const story = (d, fresh) => { const h = d.sec('history'), w = d.sec('work'); return { history: h.textContent.includes(fresh) || marked(h), claims: w.textContent.includes('made-up/claimed-later.js') || marked(w) }; };
test('CRD-T8 s6 a ticket of the board brings no history and no claims: the held ones can still be read, and they never pass for the newest', async () => {
  const d = await start({ answers: { 'GET /api/tickets/T-0901': new Error('the desk is away') } }, T({ claims: ['made-up/claimed.js'] })); const t = NEWER({ status: 'review' }); delete t.history; delete t.claims; assert.equal(d.p.update(t), true); await tick(10); assert.equal(name(d), 'Newer name');
  assert.match(d.sec('status').textContent, /Testing, review/); assert.ok(d.sec('history').textContent.includes('Building to Testing, review'), 'the held history'); assert.ok(d.sec('work').textContent.includes('made-up/claimed.js'), 'the held claims'); assert.equal(d.p.ticket.history.length, 1); assert.deepEqual(story(d, 'nothing fresh came'), { history: true, claims: true }, 'said to be older');
});
test('CRD-T8 s6b somebody moves the ticket while its drawer is open: Status, History and File claims tell the same story', async () => {
  const moved = NEWER({ status: 'waiting_owner', claims: ['made-up/claimed-later.js'], history: [...T().history, { at: iso(1), who: 'zz-mover', action: 'moved', detail: { from: 'building', to: 'waiting_owner' } }] }); const d = await start({ answers: { 'GET /api/tickets/T-0901': moved } }, T({ claims: ['made-up/claimed.js'] }));
  const t = plain(moved); delete t.history; delete t.claims; d.p.update(t); await tick(10); assert.match(d.sec('status').textContent, /Waiting on you/); assert.deepEqual(story(d, 'zz-mover'), { history: true, claims: true });
  const n = d.calls.length; d.p.update(plain(t)); await tick(10); assert.equal(d.calls.length, n, 'the same data again asks nothing');
});
test('CRD-T8 s7 the panel asks the desk nothing by itself, and a tile is a pure function of its ticket', async () => {
  const src = pub('panel.js').replace(/^\s*\/\/.*$/gm, ''); assert.ok(!/setInterval/.test(src)); for (const m of src.matchAll(/setTimeout\(([\s\S]{0,200})/g)) assert.ok(!/api\(/.test(m[1]), 'a timer that asks the desk'); assert.ok(!/\bfetch\(|\blocation\b|XMLHttpRequest|EventSource/.test(src), 'no address and no own call');
  const d = await start(); const n = d.calls.length; for (let i = 0; i < 5; i++) d.p.update(NEWER({ updatedAt: iso(1 - i / 10) })); await tick(30); assert.equal(d.calls.length, n, 'an update asks nothing');
  const { P, document } = panelJs(); need(P, 'tile'); for (const [k, make] of Object.entries(SHAPES)) { const t = plain(make()), before = JSON.stringify(t); assert.deepEqual(plain(drawn(P.tile(document, t, { now: NOW }))), plain(drawn(P.tile(document, t, { now: NOW }))), k); assert.equal(JSON.stringify(t), before, `${k}: the ticket is not changed`); }
});
