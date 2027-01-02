// CRD-T5 [sev:high] Dev Desk T-0324: a guest and a view user see nothing more than before, on the tile, the quick look and the drawer.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T5 s1 the drawer of a guest holds none of the fields that had no place before; the owner has all of them. s2 the tile and the quick look of a guest.
// CRD-T5 s3 a view user changes nothing. s4 the page tells the card view who looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVERY, GUEST_NEW, NOW, SHAPES, TEXT_BLOCK, all, byClass, byK, drawer, every, mk, need, only, page, panelJs, plain, tick } from './helpers/crd-fixture.mjs';

const shown = async (t, o) => { const d = drawer(o); need(d.P, 'CATS'); await d.open(t); await tick(5); return d; };
const NEW = EVERY.filter(([where, key]) => where === 'fields' && GUEST_NEW.includes(key)); const pic = (n) => n.tagName === 'IMG' && /\/api\/tickets\//.test(String(n.src ?? ''));

test('CRD-T5 s1 the drawer: a guest gets no new field, no Other fields, no picture of the route and no question about one; the owner gets all', async () => {
  assert.equal(NEW.length, GUEST_NEW.length); const t = { ...every(), createdBy: 'zz-top-createdBy' }; t.fields.zzTest = 'zz-unknown'; t.fields.branch = 'zz-shadow-branch'; t.fields.liveShots = ['/made-up/zz-one.png'];
  const seen = ['zz-unknown', 'zz-shadow-branch', 'zz-one.png', 'zz-loop-old', 'zz-loop-new', 'zz-top-createdBy', ...NEW.filter(([, k]) => k !== 'liveShots').map((r) => r[4])];
  const g = await shown(t, { guest: true, owner: false, on: true }); const o = await shown(t, { on: true });
  assert.deepEqual(seen.filter((w) => g.el.textContent.includes(w)), [], 'read by a guest'); assert.deepEqual(seen.filter((w) => w !== 'zz-one.png' && !o.el.textContent.includes(w)), [], 'not to be read by the owner');
  for (const k of GUEST_NEW) assert.equal(all(g.el, (n) => String(n.dataset?.k ?? '').split('.').slice(0, 2).join('.') === `f.${k}`).length, 0, `f.${k}`);
  assert.equal(g.fold('other'), undefined); assert.ok(o.fold('other')); assert.equal(all(g.el, pic).length, 0); assert.equal(g.calls.length, 0, 'a guest asks for no picture and no probe'); assert.equal(all(o.el, pic).length, 1);
  assert.ok(g.el.textContent.includes('zz-f-blocker'), 'what an object blocker says was there before'); assert.equal(byK(g.el, 'updatedAt').length, 0);
  for (const w of ['zz-f-checks', 'zz-f-review', 'zz-f-testOutput', 'zz-f-commits', 'zz-f-machine', 'zz-f-artifact', 'zz-top-receivedFrom', 'zz-top-claims', 'zz-f-pr', 'zz-f-lastPauseFile']) assert.ok(g.el.textContent.includes(w), `a guest read it before: ${w}`);
});
test('CRD-T5 s1b a guest never reads a text blocker or the odd parts of an object blocker', async () => {
  const a = await shown(SHAPES.blockedText(), { guest: true }); assert.ok(!a.el.textContent.includes('zzTextBlocker')); assert.ok((await shown(SHAPES.blockedText())).el.textContent.includes('zzTextBlocker'));
  const b = await shown(SHAPES.blockedFix(), { guest: true }); assert.ok(b.el.textContent.includes('send one lamp')); assert.ok(!b.el.textContent.includes('buy a second lamp')); assert.ok(!b.el.textContent.includes('zz-sub-of-blocker'));
  const n = need(b.P, 'needsOf').needsOf(plain(SHAPES.ownerNeeds()), true); assert.equal(n?.items?.length ?? 0, 0); assert.equal(n?.waiting, true, 'that it waits is told by the column');
});
test('CRD-T5 s2 the tile and the quick look of a guest: the blocker without its text, the age as before', () => {
  const { P, document } = panelJs(); need(P, 'tile'); const tile = (t, guest) => P.tile(document, plain(t), { now: NOW, guest }); const flat = (n) => [n.textContent, ...all(n, (x) => x.tagName).flatMap((x) => [x.title, x.getAttribute('aria-label')])].join('\n');
  const g = tile(SHAPES.blockedText(), true); assert.ok(!flat(g).includes('zzTextBlocker'), 'not in a title, not in the spoken label'); assert.equal(only(g, 'cmark').title, 'Blocked'); assert.ok(flat(tile(SHAPES.blockedText(), false)).includes(TEXT_BLOCK));
  assert.equal(only(tile(SHAPES.blockedSolution(), true), 'cmark').title, 'Blocked: needs a lamp sample');
  const age = byClass(g, 'cage')[0]; assert.equal(age.textContent, '3 days old'); assert.ok(!age.title); assert.ok(!flat(g).includes('Last change')); assert.ok(byClass(tile(mk(), true), 'cbranch').length === 1, 'the branch was in the drawer before');
  const look = (t, guest) => P.quickLook(document, plain(t), { guest }); assert.equal(only(look(SHAPES.waitingNoWord(), true), 'qstat').textContent, 'Waiting on you | You'); assert.ok(!look(SHAPES.blockedText(), true).textContent.includes('zzTextBlocker')); assert.ok(!look(SHAPES.ownerNeeds(), true).textContent.includes('look at the lamp'));
});
test('CRD-T5 s3 a view user: nothing to edit, no + button, asks that cannot be typed in, a state without a menu', async () => {
  const t = mk({ agent: null, model: null }, { asks: [{ n: 1, item: 'one', who: 'agent', state: 'next', note: '' }] }); const v = await shown(t, { guest: true, readOnly: true, owner: false });
  assert.equal(all(v.el, (n) => n.dataset?.editable === 'yes').length, 0); assert.equal(byClass(v.el, 'addrow').length, 0); assert.ok(!/\+ [A-Z]/.test(v.el.textContent)); assert.ok(all(v.el, (n) => n.dataset?.ask).length === 4); assert.ok(all(v.el, (n) => n.dataset?.ask).every((n) => n.disabled === true));
  await v.fire(all(v.el, (n) => n.dataset?.role === 'status')[0], 'click'); assert.equal(all(v.el, (n) => n.dataset?.role === 'moves').length, 0); assert.equal(v.calls.length, 0);
  const o = await shown(t); assert.ok(byClass(o.el, 'addrow').length > 0); assert.ok(all(o.el, (n) => n.dataset?.editable === 'yes').length > 5);
});
test('CRD-T5 s4 the page hands the person to the tile, the drawer and the quick look', () => {
  const html = page(); assert.match(html, /DeskPanel\.tile\(document, t, \{ guest: isGuest\(\)/); assert.match(html, /DeskPanel\.create\(\{[^\n]*readOnly: viewOnly[^\n]*guest: isGuest,/); assert.match(html, /DeskPanel\.quickLook\(document, t, \{ guest: isGuest\(\), decide: [^\n]*\}\)/); assert.match(html, /const isGuest = \(\) =>/);
});
