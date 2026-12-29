// CRD-T9 [sev:high] Dev Desk T-0324: one door that opens a ticket by its key, with four answers, and a word when a ticket opens and closes.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T9 s1 open. s2 unknown and failed. s2b two calls that cross. s3 kept. s4 onClose, once for each real close. s5 open by hand and a swap. s6 the key on screen with an open edit.
// CRD-T9 s7 the page opens every ticket through this door. s8 a failure is said to the person, a take-over is not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, cls, drawer, field, flatText, iso, mk, need, one, plain, refused, runPage, tick, walk } from './helpers/crd-fixture.mjs';
import { openStore } from '../src/store.mjs';

const A = mk(), B = mk({ key: 'T-0902', name: 'Second lamp' }); const GET = (k) => `GET /api/tickets/${k}`; const PATCH = 'PATCH /api/tickets/T-0901';
const desk = (answers = {}, o = {}) => { const d = drawer({ ...o, answers: { [GET('T-0901')]: A, [GET('T-0902')]: B, ...answers } }); assert.equal(typeof d.p.openKey, 'function', 'no export: openKey() on the drawer'); return d; };
const name = (d) => field(d.el, 'name').textContent; const badEdit = async (d) => { const i = await d.edit('agent', ' x'); await d.fire(i, 'keydown', { key: 'Enter' }); return i; };

test('CRD-T9 s1 a key that is there: one question, the ticket on screen, one word to the page', async () => {
  const d = desk(); const asked = d.p.openKey('T-0901'); assert.deepEqual(d.opened, [], 'nothing is said before the desk answers'); assert.equal(await asked, 'open'); assert.deepEqual(d.gets(), ['/api/tickets/T-0901']); assert.ok(d.isOpen()); assert.equal(d.p.ticket.key, 'T-0901'); assert.deepEqual(d.opened, ['T-0901']); assert.deepEqual(d.closed, []);
});
test('CRD-T9 s2 unknown and failed: nothing opens, nothing is thrown, what was open stays', async () => {
  const d = desk({ [GET('T-0999')]: refused('no ticket T-0999', 'not_found'), [GET('T-0998')]: refused('the desk is away', 'server_error') });
  assert.equal(await d.p.openKey('T-0999'), 'unknown'); assert.equal(await d.p.openKey('T-0998'), 'failed'); assert.ok(!d.isOpen()); assert.deepEqual(d.opened, []);
  await d.p.openKey('T-0901'); assert.equal(await d.p.openKey('T-0999'), 'unknown'); assert.equal(await d.p.openKey('T-0998'), 'failed'); assert.equal(name(d), A.name); assert.ok(d.isOpen()); assert.deepEqual([d.opened, d.closed], [['T-0901'], []]);
});
test('CRD-T9 s2b of two calls that cross, the later one wins, and the late answer of the first draws nothing', async () => {
  let go; const slow = new Promise((r) => (go = r)); const d = desk({ [GET('T-0901')]: () => slow.then(() => A) }); const one1 = d.p.openKey('T-0901'); assert.equal(await d.p.openKey('T-0902'), 'open'); go(); assert.equal(await one1, 'failed'); await tick(5); assert.equal(name(d), B.name); assert.equal(d.p.ticket.key, 'T-0902'); assert.deepEqual(d.opened, ['T-0902']);
});
test('CRD-T9 s3 a refused edit that the person keeps: "kept", and the ticket stays', async () => {
  const d = desk({ [PATCH]: refused('agent must be some text') }); await d.p.openKey('T-0901'); const i = await badEdit(d); assert.equal(await d.p.openKey('T-0902'), 'kept'); assert.equal(d.p.ticket.key, 'T-0901'); assert.ok(d.el.contains(i)); assert.equal(i.value, ' x'); assert.deepEqual([d.opened, d.closed], [['T-0901'], []]);
  const yes = desk({ [PATCH]: refused('no') }, { confirm: () => true }); await yes.p.openKey('T-0901'); await badEdit(yes); assert.equal(await yes.p.openKey('T-0902'), 'open'); assert.equal(name(yes), B.name);
});
test('CRD-T9 s4 one word for each real close: Esc, Close, a press outside, close() and the pipeline link; none when it stays open', async () => {
  const ways = { Esc: (d) => d.fire(d.document.body, 'keydown', { key: 'Escape' }), Close: (d) => d.fire(one(d.el, (n) => n.tagName === 'BUTTON' && n.textContent === 'Close'), 'click'), outside: (d) => d.fire(d.document.body, 'mousedown'), close: async (d) => assert.equal(await d.p.close(), true), pipeline: (d) => d.fire(one(d.el, (n) => n.dataset?.role === 'pipeline'), 'click') };
  for (const [way, act] of Object.entries(ways)) { const d = desk({}, { showInGraph: true }); await d.p.openKey('T-0901'); await act(d); await tick(5); assert.ok(!d.isOpen(), way); assert.deepEqual(d.closed, [1], way); assert.equal(d.p.ticket?.key, undefined, way); assert.deepEqual(d.shown, way === 'pipeline' ? ['T-0901'] : [], way); await d.p.close(); assert.deepEqual(d.closed, [1], `${way}: closing again says nothing`); }
  const k = desk({ [PATCH]: refused('agent must be some text') }); await k.p.openKey('T-0901'); await badEdit(k); assert.equal(await k.p.close(), false); assert.ok(k.isOpen()); assert.deepEqual(k.closed, []);
});
test('CRD-T9 s5 open() by hand says so too; a swap to another ticket is an open and no close', async () => {
  const d = desk(); assert.equal(await d.open(A), true); assert.deepEqual(d.opened, ['T-0901']); assert.equal(await d.open(B), true); assert.deepEqual([d.opened, d.closed], [['T-0901', 'T-0902'], []]); await d.p.close(); await d.p.openKey('T-0901'); assert.deepEqual([d.opened, d.closed], [['T-0901', 'T-0902', 'T-0901'], [1]], 'opened again after a close');
});
test('CRD-T9 s6 the key that is on screen: the open edit stays, nothing is said twice, the fresh ticket comes after', async () => {
  const fresh = { ...A, name: 'Fresh name', updatedAt: iso(1) }; const d = desk({ [GET('T-0901')]: () => (d.gets().length > 1 ? fresh : A) }); await d.p.openKey('T-0901'); const i = await d.edit('agent', 'half');
  assert.equal(await d.p.openKey('T-0901'), 'open'); assert.ok(d.el.contains(i)); assert.equal(i.value, 'half'); assert.equal(await d.p.open(plain(fresh)), true); assert.ok(d.el.contains(i)); assert.equal(i.value, 'half'); assert.deepEqual([d.opened, d.closed], [['T-0901'], []]); assert.ok(!d.calls.some(([m]) => m === 'PATCH'), 'the edit was not sent');
  await d.fire(i, 'keydown', { key: 'Escape' }); assert.equal(name(d), 'Fresh name'); const q = desk(); await q.p.openKey('T-0901'); assert.equal(await q.p.openKey('T-0901'), 'open', 'no change in the ticket is not a failure (check r2, B4)');
});
test('CRD-T9 s7 the page: a tile opens through the door, and a key nobody has is said in the count', async (t) => {
  need(drawer().P, 'tile'); const store = openStore(':memory:', CONFIG); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Lamp at the door', repo: 'lamp-repo' }, 'owner1'); const p = await runPage(t, store); const panel = () => walk(p.page.document.body, (n) => cls(n, 'panel'))[0];
  await p.page.openTicket('T-9999'); assert.equal(p.byId.get('count').textContent, 'No ticket T-9999'); assert.ok(!cls(panel(), 'open')); await p.page.openTicket('T-0001'); assert.ok(cls(panel(), 'open')); assert.match(flatText(panel()), /Lamp at the door/);
});
test('CRD-T9 s8 the page says why a ticket did not open, on a fault of the desk and on a dropped network; a later call that took over says nothing', async (t) => {
  need(drawer().P, 'tile'); const said = (p) => [p.byId.get('count').textContent, ...walk(p.page.document.body, (n) => cls(n, 'toast') && !n.hidden).map(flatText)].join(' | ');
  const desk2 = async (answer) => { const store = openStore(':memory:', CONFIG); for (const n of ['Lamp one', 'Lamp two']) store.createTicket({ version: 'V', category: 'C', feature: 'F', name: n, repo: 'lamp-repo' }, 'owner1'); return runPage(t, store, { answer }); }; const panel = (p) => walk(p.page.document.body, (n) => cls(n, 'panel'))[0];
  const one1 = (path) => path === '/api/tickets/T-0001'; const faults = { 'a 500': async (m, path) => (one1(path) ? new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json' } }) : undefined), 'no network': async (m, path) => { if (one1(path)) throw new TypeError('fetch failed'); } };
  for (const [what, answer] of Object.entries(faults)) { const p = await desk2(answer); const before = said(p); await p.page.openTicket('T-0001'); await tick(20); const after = said(p); assert.notEqual(after, before, `${what}: the person reads a reason`); assert.ok(!/undefined|\[object/.test(after), after); assert.ok(!cls(panel(p), 'open')); }
  let go; const slow = new Promise((r) => (go = r)); const p = await desk2(async (m, path) => { if (one1(path)) { await slow; throw new TypeError('fetch failed'); } }); const before = said(p); const first = p.page.openTicket('T-0001'); await tick(5); await p.page.openTicket('T-0002'); go(); await first; await tick(20); assert.equal(said(p), before, 'nothing is said of the first'); assert.match(flatText(panel(p)), /Lamp two/);
});
