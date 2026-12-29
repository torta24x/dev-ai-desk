// CRD-T11 [sev:high] Dev Desk T-0324: the drawer reads a listed picture through the page's own reader, and gives its memory back.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T11 s1 asked only when on the screen, shown as a blob address, not asked again on a redraw. s2 given back: a picture off the list, another ticket, close, an answer that comes too late.
// CRD-T11 s3 a guest: no request. s4 a picture that fails is its name. s5 typed words, focus and an open edit stay when pictures arrive late. s6 the page's reader sends the person's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, byClass, field, iso, mk, one, page, panelJs, plain, tick } from './helpers/crd-fixture.mjs';

const PICS = [1, 2, 3].map((i) => `/made-up/lamp-${i}.png`); const ticket = (over = {}, fields = {}) => mk({ status: 'done', ...over }, { liveShots: PICS, ...fields });
// Seen by hand: scroll(name) puts the slot of a picture on the screen. The answers wait for release() while held.
function rig({ guest = false, answer = () => ({ ok: true, status: 200, blob: async () => ({}) }), held = false } = {}) {
  const asked = [], live = new Set(), given = []; let n = 0; let go = () => {}; const gate = held ? new Promise((r) => (go = r)) : null; const seen = new Map();
  class IntersectionObserver { constructor(fn) { this.fn = fn; } observe(x) { seen.set(x, () => this.fn([{ target: x, isIntersecting: true }])); } unobserve(x) { seen.delete(x); } disconnect() { seen.clear(); } }
  const URL = { createObjectURL: () => { const u = `blob:lamp-${++n}`; live.add(u); return u; }, revokeObjectURL: (u) => { live.delete(u); given.push(u); } };
  const { P, document, fire } = panelJs({ IntersectionObserver, URL }); const calls = [];
  const api = async (m, path, body) => { calls.push([m, path]); if (/\/shot$/.test(path)) return { on: true, total: 3 }; return { ...plain(p.ticket), ...plain(body ?? {}), fields: plain(p.ticket.fields) }; };
  const p = P.create({ document, api, moves: {}, isOwner: () => !guest, guest: () => guest, shot: async (key, i) => { asked.push(`${key}:${i}`); if (gate) await gate; return answer(i); } }); document.body.append(p.el);
  const imgs = () => all(p.el, (x) => x.tagName === 'IMG'); const show = async () => { for (const f of [...seen.values()]) f(); await tick(5); };
  const scroll = async (name) => { for (const [x, f] of [...seen]) if (x.textContent.includes(name)) f(); await tick(5); };
  return { p, fire, asked, live, given, calls, imgs, show, scroll, release: async () => { go(); await tick(5); }, open: async (t) => { await p.open(plain(t)); await tick(5); } };
}

test('CRD-T11 s1 a picture is asked for when it comes on the screen, once, and is a blob address', async () => {
  const d = rig(); await d.open(ticket()); assert.deepEqual(d.asked, [], 'nothing on the screen, nothing asked'); assert.ok(d.p.el.textContent.includes('lamp-1.png'), 'its name until it is there');
  await d.scroll('lamp-1.png'); assert.deepEqual(d.asked, ['T-0901:0']); assert.deepEqual(d.imgs().map((x) => [x.src, x.alt]), [['blob:lamp-1', 'T-0901 picture 1']]); await d.show(); assert.deepEqual([...d.asked].sort(), ['T-0901:0', 'T-0901:1', 'T-0901:2']); const was = d.imgs();
  for (const h of [2, 1]) { assert.equal(d.p.update(plain(ticket({ name: `new ${h}`, updatedAt: iso(h) }))), true); await d.show(); } assert.equal(d.asked.length, 3, 'a refresh asks nothing'); assert.deepEqual(d.imgs().map((x, i) => x === was[i]), [true, true, true]); assert.deepEqual(d.given, []); assert.ok(d.imgs().every((x) => d.live.has(x.src)));
});
test('CRD-T11 s2 every blob address is given back once', async () => {
  const d = rig(); await d.open(ticket()); await d.show(); assert.equal(d.live.size, 3);
  d.p.update(plain(ticket({ updatedAt: iso(2) }, { liveShots: PICS.slice(0, 2) }))); assert.equal(d.live.size, 2, 'a picture that left the list'); assert.ok(d.imgs().every((x) => d.live.has(x.src)));
  await d.open(ticket({ key: 'T-0902' })); assert.equal(d.live.size, 0, 'another ticket'); await d.show(); assert.equal(d.live.size, 3); await d.p.close(); assert.equal(d.live.size, 0, 'close'); assert.equal(new Set(d.given).size, d.given.length, 'once each');
  const late = rig({ held: true }); await late.open(ticket()); await late.show(); assert.ok(late.asked.length > 0); await late.p.close(); await late.release(); assert.equal(late.live.size, 0, 'an answer after the close makes none, or gives it back');
});
test('CRD-T11 s3 a guest asks for no picture and no question', async () => {
  const d = rig({ guest: true }); await d.open(ticket()); await d.show(); assert.deepEqual([d.asked, d.calls, d.imgs().length], [[], [], 0]); assert.ok(!d.p.el.textContent.includes('lamp-1.png'));
});
test('CRD-T11 s4 refused, gone, no answer, or not a picture: its name, and its full text under Not shown; not asked again', async () => {
  for (const [why, answer] of [['403', () => ({ ok: false, status: 403 })], ['404', () => ({ ok: false, status: 404 })], ['down', () => { throw new Error('down'); }]]) {
    const d = rig({ answer: (i) => (i === 0 ? answer() : { ok: true, blob: async () => ({}) }) }); await d.open(ticket()); await d.show(); assert.equal(d.imgs().length, 2, why); const not = one(d.p.el, (x) => x.dataset?.fold === 'notshown'); assert.ok(not?.textContent.includes(PICS[0]), why); assert.ok(byClass(d.p.el, 'shots')[0].textContent.includes('lamp-1.png'));
    const n = d.asked.length; d.p.update(plain(ticket({ updatedAt: iso(1) }))); await d.show(); assert.equal(d.asked.length, n, `${why}: not asked again`); }
  const d = rig(); await d.open(ticket()); await d.show(); await d.fire(d.imgs()[0], 'error'); assert.equal(d.imgs().length, 2); assert.equal(d.live.size, 2, 'a file that is no picture: its address is given back'); assert.ok(one(d.p.el, (x) => x.dataset?.fold === 'notshown').textContent.includes(PICS[0]));
});
test('CRD-T11 s5 pictures that arrive, or fail, late: an open edit, a cell and the new-ask box keep the same node and words', async () => {
  for (const ok of [true, false]) {
    const d = rig({ held: true, answer: () => ({ ok, status: 404, blob: async () => ({}) }) }); await d.open(ticket({}, { asks: [{ n: 1, item: 'made-up ask', who: 'agent', state: 'next', note: '' }] })); await d.show();
    await d.fire(one(field(d.p.el, 'agent'), (x) => x.dataset?.role === 'value'), 'click'); const edit = one(field(d.p.el, 'agent'), (x) => x.tagName === 'INPUT'); edit.value = 'half a wo';
    const cell = one(d.p.el, (x) => x.dataset?.part === 'item'), box = one(d.p.el, (x) => x.dataset?.part === 'new-item'); cell.value = 'half an ask'; box.value = 'half a new one'; await d.release();
    assert.equal(d.imgs().length, ok ? 3 : 0); assert.deepEqual([edit, cell, box].map((x) => d.p.el.contains(x)), [true, true, true], 'the same nodes'); assert.deepEqual([edit.value, cell.value, box.value], ['half a wo', 'half an ask', 'half a new one']); assert.equal(d.calls.filter(([m]) => m !== 'GET').length, 0, 'nothing is saved by it');
  }
});
test('CRD-T11 s6 the page hands over a reader that sends the name of the person', () => {
  const line = page().split('\n').find((x) => x.includes('guest: isGuest,')); assert.match(line, /shot: \(key, n\) => fetch\(`\/api\/tickets\/\$\{key\}\/shot\?n=\$\{n\}`, \{ headers: \{ 'x-desk-user': me\(\) \} \}\)/)
});
