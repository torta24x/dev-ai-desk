// OWM-T8 [sev:high] Dev Desk T-0447 slice 2 (R6, R7): the "+ n later" item in chainRows and layoutGrid (public/flowpick.js, pure).
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 no counts, or n 0: chainRows and layoutGrid are deep-equal to the same call without the option, at 1920, 1366, 1000, 390, at letter step 0 and 4; no `later` key at all. Mutant: `later: 0` written on every row (R6).
// §2 numbers by hand at w 1000, ticket T-0447 (wR 84, wP 220, xP 104, px11 6.2, ticket text 40 wide): "+ 3 helpers" and 6 later: helpers x 156 w 77, later "+ 6 later" x 239 w 64; "+ 12 helpers" running: helpers x 156 w 95, later "+6" x 257 w 21, title and aria with the full words; n 100: "+ 99+ later" or "+99+". Mutant: laterW not taken into account for the fit (the short form never chosen).
// §3 with helpers and later, at 1920, 1366, 1000 and letter step 0 and 4: no two items of a row overlap, all end at or before xP + wP, the ticket text is whole whenever the short form fits. Mutant: the fit test uses the prompt box, not the column.
// §4 narrow 390: later 44 x 44, short label, left of the helpers item with G.gap between; with "+ 12 helpers" running the prompt is 219 wide, with "+ 123 helpers" 213; no helpers: x = pad + wP - 44, prompt 322. Mutant: the 44 floor removed.
// §5 the later item is lit and dim with its prompt and is not in places. Mutant: kind later put in places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import { worked, chains, deepFreeze } from './helpers/grid.mjs';

const TICKET = 'T-0447';
const build = (helpers, { running = false, ticket = TICKET, id = 'K1' } = {}) => chains([{ id, ask: { repo: 'kit', ticket, label: 'make the box smaller' },
  agents: Array.from({ length: helpers }, (_, i) => [`${id}h${i}`, null, { kind: 'helper', state: running && i === 0 ? 'active' : 'ended' }]) }]);
const rows = (g, later) => F.chainRows(deepFreeze(g), g.detail, later === undefined ? {} : { later });
const lay = (data, w, bump = 0, extra = {}) => F.layoutGrid(data, { w, bump, ...extra });
const one = (helpers, n, w, o = {}, bump = 0) => { const g = build(helpers, o); const L = lay(rows(g, { [TICKET]: n }), w, bump); const r = L.rows[0]; return { L, r, prompt: r.prompt, extra: r.extra, later: r.later }; };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const WIDTHS = [1920, 1366, 1000, 390];

test('OWM-T8 §1 no counts, or n 0: the same as without the option; no later key anywhere', () => {
  const sources = [['worked', () => worked()], ['one helper', () => build(1)], ['many helpers running', () => build(12, { running: true })], ['none', () => build(0)]];
  const zeros = [undefined, {}, { [TICKET]: 0 }, { 'T-9999': 5 }, { 'T-0419': 0, [TICKET]: 0 }, null];
  for (const [name, make] of sources) for (const later of zeros) {
    const g = make(); const plain = F.chainRows(deepFreeze(make()), g.detail); const withOpt = F.chainRows(deepFreeze(make()), g.detail, { later });
    assert.deepEqual(withOpt, plain, `${name}: chainRows with ${JSON.stringify(later)}`);
    for (const r of withOpt.rows) assert.ok(!('later' in r), `${name}: row ${r.id} has a later key`);
    for (const w of WIDTHS) for (const bump of [0, 4]) {
      const a = lay(withOpt, w, bump), b = lay(plain, w, bump); assert.deepEqual(a, b, `${name}: layoutGrid at ${w}, bump ${bump}`);
      for (const r of a.rows) assert.ok(!('later' in r), `${name}: layout row ${r.id} has a later key`); assert.ok(!a.nodes.some((n) => n.kind === 'later'));
    }
  }
});

test('OWM-T8 §1b a count for one ticket puts `later` on the rows of that ticket only, as the number', () => {
  const g = deepFreeze(worked()); const d = F.chainRows(g, g.detail, { later: { 'T-0419': 3 } });
  const has = d.rows.filter((r) => 'later' in r); assert.ok(has.length >= 1); for (const r of has) { assert.equal(r.ticket, 'T-0419'); assert.equal(r.later, 3); }
  for (const r of d.rows.filter((x) => x.ticket !== 'T-0419')) assert.ok(!('later' in r), r.id);
  const L = lay(d, 1840); const items = L.nodes.filter((n) => n.kind === 'later'); assert.equal(items.length, has.length);
  for (const it of items) { assert.equal(it.n, 3); assert.equal(it.ticket, 'T-0419'); assert.equal(it.label, '+ 3 later'); }
});

test('OWM-T8 §2 numbers at w 1000 (wR 84, wP 220, xP 104)', () => {
  const a = one(3, 6, 1000);
  assert.equal(a.prompt.x, 104); assert.equal(a.prompt.w, 220); assert.equal(a.prompt.sub, TICKET);
  assert.deepEqual([a.extra.label, a.extra.x, a.extra.w], ['+ 3 helpers', 156, 77]);
  assert.deepEqual([a.later.kind, a.later.id, a.later.label, a.later.x, a.later.w, a.later.n, a.later.ticket], ['later', 'K1|later', '+ 6 later', 239, 64, 6, TICKET]);
  assert.equal(a.later.y, a.extra.y); assert.equal(a.later.h, 20); assert.equal(a.later.aria, '6 later messages of yours, T-0447, kit'); assert.ok(a.later.x + a.later.w <= 104 + 220 - 4);
  assert.ok(a.L.nodes.includes(a.later), 'the item is one of the nodes');
  const b = one(12, 6, 1000, { running: true });
  assert.deepEqual([b.extra.label, b.extra.x, b.extra.w], ['+ 12 helpers', 156, 95]);
  assert.deepEqual([b.later.label, b.later.x, b.later.w], ['+6', 257, 21]); assert.match(b.later.title, /6 later/); assert.match(b.later.aria, /^6 later messages of yours/);
  assert.equal(b.prompt.sub, TICKET, 'the ticket is placed first, whole');
  const c = one(3, 100, 1000); assert.ok(['+ 99+ later', '+99+'].includes(c.later.label), c.later.label); assert.equal(c.later.label, '+ 99+ later'); assert.equal(c.later.n, 100);
  assert.match(c.later.aria, /^100 later messages|^99\+ later messages/);
  const d = one(12, 100, 1000, { running: true }); assert.equal(d.later.label, '+99+'); assert.match(d.later.title, /99\+ later|100 later/);
  const none = one(0, 6, 1000); assert.equal(none.later.label, '+ 6 later'); assert.equal(none.extra, null); assert.ok(none.later.x + none.later.w <= 104 + 220 - 4);
});

test('OWM-T8 §3 helpers and later: no two items overlap, all end in the column, the ticket is whole when the short form fits', () => {
  for (const w of [1920, 1366, 1000]) for (const bump of [0, 4]) for (const [helpers, running] of [[3, false], [12, true], [123, true], [1, false]]) for (const n of [6, 100]) {
    const { L, r, prompt, extra, later } = one(helpers, n, w, { running }, bump); const end = prompt.x + prompt.w; const at = `w ${w}, bump ${bump}, ${helpers} helpers${running ? ' running' : ''}, ${n} later`;
    assert.ok(later, at); assert.ok(!hit(extra, later), `${at}: helpers item and later item overlap`);
    for (const it of [extra, later]) assert.ok(it.x + it.w <= end, `${at}: ${it.kind} ends at ${it.x + it.w}, the column at ${end}`);
    assert.ok(later.x >= extra.x + extra.w, `${at}: later is right of the helpers item`);
    const px11 = 6.2 * (11 + bump) / 11; const shortW = Math.ceil((n > 99 ? 4 : 2) * px11) + 8;
    const whole = prompt.x + 8 + Math.ceil(6.3 * px11) + 4; // where the helpers item stands when the ticket text is whole
    const fitsShort = whole + extra.w + 6 + shortW <= end - 4; const label = later.label;
    if (fitsShort) assert.equal(prompt.sub, TICKET, `${at}: the ticket text is cut though the short form fits`);
    assert.ok(label.startsWith('+'), at); assert.match(later.aria, /later messages of yours/, at); assert.ok(L.rows[0] === r);
  }
  for (const bump of [0, 4]) { // narrow: three targets of one row, none on another
    for (const [helpers, running] of [[0, false], [3, false], [12, true]]) {
      const { prompt, extra, later } = one(helpers, 6, 390, { running }, bump); const items = [prompt, extra, later].filter(Boolean);
      for (let i = 0; i < items.length; i++) { assert.ok(items[i].x >= 8 && items[i].x + items[i].w <= 8 + 374, `${items[i].kind} inside the width`); for (let j = i + 1; j < items.length; j++) assert.ok(!hit(items[i], items[j]), `${items[i].kind} and ${items[j].kind} overlap, bump ${bump}`); }
    }
  }
});

test('OWM-T8 §4 narrow 390: later 44 x 44, short label, left of the helpers item', () => {
  const a = one(12, 6, 390, { running: true }); const { prompt, extra, later } = a;
  assert.deepEqual([later.w, later.h], [44, 44]); assert.equal(later.label, '+6'); assert.equal(later.y, prompt.y); assert.equal(extra.x, 8 + 374 - extra.w);
  assert.equal(later.x + later.w + 8, extra.x, 'G.gap between'); assert.equal(prompt.w, 219); assert.match(later.title, /6 later/); assert.match(later.aria, /^6 later messages of yours/);
  const b = one(123, 6, 390, { running: true }); assert.equal(b.prompt.w, 213); assert.deepEqual([b.later.w, b.later.h], [44, 44]);
  const c = one(0, 6, 390); assert.equal(c.later.x, 8 + 374 - 44); assert.equal(c.later.w, 44); assert.equal(c.later.h, 44); assert.equal(c.prompt.w, 374 - 44 - 8); assert.equal(c.extra, null);
  const d = one(3, 100, 390); assert.equal(d.later.label, '+99+'); assert.deepEqual([d.later.w, d.later.h], [44, 44]);
  const e = one(3, 6, 390); assert.ok(e.later.w >= 44); assert.equal(e.later.x + e.later.w + 8, e.extra.x);
});

test('OWM-T8 §5 the later item is lit and dim with its prompt and is not a place of its own', () => {
  for (const w of [1000, 390]) {
    const g = build(3); const d = rows(g, { [TICKET]: 6 }); const helperId = g.nodes.find((n) => n.kind === 'helper').id;
    for (const ids of [['K1'], [helperId]]) {
      const L = lay(d, w, 0, { matches: new Set(ids) }); const r = L.rows[0];
      assert.equal(r.prompt.lit, true); assert.equal(r.later.lit, true, `w ${w}: lit with the prompt (${ids})`); assert.ok(!L.places.includes(r.later.id)); assert.ok(L.places.includes(r.prompt.id));
    }
    const off = lay(d, w, 0, { matches: new Set(['nothing-here']) }); assert.equal(off.rows[0].later.lit, false); assert.equal(off.rows[0].prompt.lit, false); assert.deepEqual(off.places, []);
    assert.equal(lay(d, w).rows[0].later.lit, false, 'no search: not lit');
  }
});
