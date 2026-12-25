// BRN-T78 [sev:medium] Dev Desk T-0235: what a branch is about, in words, on hover: in the circle and in the rows of Stages; and the sign for a branch that has no such words.
// Owner words (2026-12-24, verbatim): "every feature branch need to have a slightly long form name where it describes what exactly the feature is. It can be 50 character, it can be 100 character also at max. And every feature branch should have a description ... available even when hover on the feature branch"
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s1 and s6 check the circle and Stages; these words of 25 December replace the earlier ones on the third view.
// BRN-T78 s1 the hover card of the circle: the description is the first line under the name. s2 the top of the branch window.
// BRN-T78 s3 a row of Stages: the same card by the pointer on the name and by the keys, never over its row, gone on Esc, scroll and press; the description for a screen reader; no title of the browser.
// BRN-T78 s4 "name or description missing": in the card and the window, quiet, never beside the names of the circle; the desk decides it, the page does not count letters. s5 the pick under More with its count.
// BRN-T78 s6 a row with no about (an old server): nothing extra, no error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dump, pageWith, paint, withRuns } from './brn-turned.mjs';

const TEXT = 'Shows the harbour ledger with one line for each ship and the day it left'; const SIGNS = /name or description missing/i;
const about = (text, missing = null) => ({ about: { text, missing } }); const row = (more = {}, shape = 'red') => withRuns(shape, null, more);
const all = (n) => [n, ...[...(n.children ?? [])].flatMap(all)]; const holds = (box, re) => all(box).filter((n) => re.test(n.textContent) && ![...n.children].some((c) => re.test(c.textContent))); // the innermost nodes with these words
const hover = async (g, n) => { await g.document.fire(n, 'pointerover', { clientX: 31, clientY: 32 }); await g.document.fire(n, 'pointermove', { clientX: 32, clientY: 32 }); return g.until(() => g.card(), 1200); };
const lines = (g, card) => [...card.children].map((c) => g.text(c)); const nameOf = (g, id) => g.lane(id).querySelector('.blbranch'); const button = (g, id) => g.lane(id).querySelector('.blname');

for (const view of ['dial']) test(`BRN-T78 s1 ${view}: the card starts with the name and then the description, once`, async () => {
  const r = row(about(TEXT)); const other = row(about('Another text')); const g = await pageWith([r, other], { stored: { view } }); const card = await hover(g, g.name(r.id)); assert.ok(card, 'the card'); assert.deepEqual(lines(g, card).slice(0, 2), [r.branch, TEXT]); assert.equal(g.text(card).split(TEXT).length, 2, 'once'); assert.ok(!g.text(card).includes('Another text')); assert.ok(g.text(card).includes('library'), 'what the card said before is still there');
});
test('BRN-T78 s1 the card on the wedge of a branch says it too', async () => { const r = row(about(TEXT)); const g = await pageWith([r]); const spoke = g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === r.id); const card = await hover(g, spoke.querySelectorAll('[data-hit]').find((x) => x.dataset.hit === 'wedge')); assert.equal(lines(g, card)[1], TEXT); });
test('BRN-T78 s2 the window: the description before the picture and the progress; another branch brings its own; a new text comes in with the next answer', async () => {
  const a = row(about(TEXT)); const b = row(about('The second one')); const g = await pageWith([a, b]); await g.press(`b:${a.id}`); const box = g.panel(); const found = holds(box, new RegExp(TEXT)); assert.equal(found.length, 1); const order = all(box); const at = (n) => order.indexOf(n); assert.ok(at(found[0]) < at(box.querySelector('.bdshot')) && at(found[0]) < at(box.querySelector('.bdinfo')), 'at the top'); assert.ok(at(found[0]) > at(box.querySelector('.bdtitle')), 'under the name'); assert.ok(g.seen(found[0]));
  await g.press(`b:${b.id}`); assert.ok(!g.text(g.panel()).includes(TEXT)); assert.ok(g.text(g.panel()).includes('The second one')); g.view = structuredClone(g.view); for (const r of g.view.repos[0].rows) if (r.id === b.id) r.about.text = 'Said in another way'; await g.tick(); assert.ok(g.text(g.panel()).includes('Said in another way')); assert.ok(!g.text(g.panel()).includes('The second one'));
});

// ---- s3: a screen of 1900 x 1000 with the rows from top 120; the circle is hidden and has no size, as in the browser ----
const CARD = { w: 420, h: 220 }; const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const screen = (tops) => (n) => { if (n.classList.contains('brscroll')) return box(0, 0, 0, 0); if (n.classList.contains('brcard')) return box(0, 0, CARD.w, CARD.h); if (n.classList.contains('brrows') || n.classList.contains('brbody') || n.classList.contains('bl')) return box(0, 120, 1900, 880); const lane = n.closest('[data-lane-row]'); const top = lane && tops[lane.dataset.laneRow]; if (top != null) return n === lane ? box(10, top, 1880, 48) : box(20, top + 6, 360, 24); return null; };
const stages = (rows, more = {}) => pageWith(rows, { stored: { view: 'stages' }, ...more });
test('BRN-T78 s3 the pointer on the name of a row opens the card of the circle, with the description first; off the name it goes', async () => {
  const r = row(about(TEXT)); const other = row(about('Another text')); const g = await stages([r, other]); const card = await hover(g, nameOf(g, r.id)); assert.ok(card, 'the card'); assert.deepEqual(lines(g, card).slice(0, 2), [r.branch, TEXT]); await g.document.fire(nameOf(g, r.id), 'pointerout', { relatedTarget: g.root, clientX: 900, clientY: 900 }); await g.until(() => !g.card(), 800); assert.equal(g.card(), null, 'gone');
  const next = await hover(g, nameOf(g, other.id)); assert.equal(lines(g, next)[1], 'Another text');
});
test('BRN-T78 s3 a stage of the row has its own words: no card there', async () => { const r = row(about(TEXT)); const g = await stages([r]); const cell = g.lane(r.id).querySelector('[data-stage]'); assert.ok(cell); await hover(g, cell); assert.equal(g.card(), null); assert.ok(await hover(g, nameOf(g, r.id)), 'on the name there is one'); });
test('BRN-T78 s3 the keys: the focus on the row opens it, the focus away closes it', async () => {
  const r = row(about(TEXT)); const g = await stages([r]); const b = button(g, r.id); b.matches = (s) => s === ':focus-visible'; b.focus(); await g.document.fire(b, 'focusin'); const card = await g.until(() => g.card(), 1200); assert.ok(card, 'the card'); assert.equal(lines(g, card)[1], TEXT); await g.document.fire(b, 'focusout', { relatedTarget: null }); await g.until(() => !g.card(), 800); assert.equal(g.card(), null);
});
for (const [name, go] of [['Esc', (g, r) => g.document.fire(button(g, r.id), 'keydown', { key: 'Escape' })], ['a scroll of the rows', (g) => g.document.fire(g.root.querySelector('.brrows').children[0], 'scroll')], ['a press', (g, r) => g.document.fire(nameOf(g, r.id), 'pointerdown', { button: 0, clientX: 32, clientY: 32 })]]) test(`BRN-T78 s3 ${name} takes the card away`, async () => { const r = row(about(TEXT)); const g = await stages([r]); assert.ok(await hover(g, nameOf(g, r.id))); await go(g, r); await g.wait(); assert.equal(g.card(), null); assert.equal(g.panel(), null, 'and nothing opens or closes'); });
test('BRN-T78 s3 the card stands inside the rows and never over the row it belongs to: at the top, in the middle, at the bottom', async () => {
  for (const top of [130, 520, 945]) { const r = row(about(TEXT)); const g = await stages([r], { rects: screen({ [r.id]: top }) }); const card = await hover(g, nameOf(g, r.id)); assert.ok(card, `row at ${top}`); const [x, y] = ['left', 'top'].map((k) => parseFloat(card.style.getPropertyValue(k))); const over = y < top + 48 && y + CARD.h > top && x < 1890 && x + CARD.w > 10; assert.ok(!over, `the row at ${top}, the card at ${x}, ${y}`); assert.ok(x >= 0 && x + CARD.w <= 1900 && y >= 0 && y + CARD.h <= 1000, `on the screen: ${x}, ${y}`); assert.ok(Math.min(Math.abs(y - top - 48), Math.abs(top - y - CARD.h)) <= 80, `near its row: ${y} for ${top}`); }
});
test('BRN-T78 s3 each row says it to a screen reader, also after a new drawing, and has no title of the browser', async () => {
  const r = row(about(TEXT)); const other = row(about('Another text')); const g = await stages([r, other]); const check = (when) => { for (const [x, t] of [[r, TEXT], [other, 'Another text']]) { const n = g.lane(x.id); assert.equal(n.getAttribute('aria-description'), t, when); assert.ok(!n.title && !n.getAttribute('title'), `${when}: no title`); for (const c of all(n)) assert.ok(!String(c.title ?? '').includes(t) && !String(c.getAttribute('title') ?? '').includes(t), `${when}: in no title`); } };
  check('at first'); assert.equal(g.lane(r.id).querySelector('.blopen').title, 'Open', 'the titles of its parts stay'); await g.press('x:by'); check('grouped by project'); g.view = structuredClone(g.view); g.view.now += 60_000; await g.tick(); check('after a round');
});

// ---- s4 ----
for (const missing of ['name', 'description', 'both']) test(`BRN-T78 s4 missing ${missing}: the sign in the card of the circle, the card of the row and the window; not red; a text that is there stays`, async () => {
  const text = missing === 'name' ? TEXT : null; const r = row(about(text, missing)); const fine = row(about('Another text')); const calm = (n) => { const c = paint(n, 'color') ?? ''; assert.doesNotMatch(c, /bad|crit|danger|alarm|red\b|#[c-f][0-4]/i, `the tone: ${c}`); };
  for (const view of ['dial', 'stages']) {
    const g = await pageWith([r, fine], { stored: { view } }); const at = (x) => (view === 'dial' ? g.name(x.id) : nameOf(g, x.id)); const card = await hover(g, at(r)); assert.ok(card); const found = holds(card, SIGNS); assert.equal(found.length, 1, `${view}: once in the card`); calm(found[0]); if (text) assert.equal(lines(g, card)[1], TEXT);
    await g.document.fire(at(r), 'pointerout', { relatedTarget: g.root }); assert.doesNotMatch(g.text(await hover(g, at(fine))), SIGNS, 'the other branch owes nothing'); await g.press(view === 'dial' ? `b:${r.id}` : `w:${r.id}`); const mine = holds(g.panel(), SIGNS); assert.equal(mine.length, 1, `${view}: once in the window`); calm(mine[0]); if (text) assert.ok(g.text(g.panel()).includes(TEXT));
  }
});
test('BRN-T78 s4 the circle itself is drawn the same with a description, with the sign and with neither', async () => {
  const base = row(); const pics = []; for (const more of [{}, about(TEXT), about(null, 'both')]) { const g = await pageWith([{ ...structuredClone(base), ...more }]); assert.doesNotMatch(g.text(g.box()), SIGNS); pics.push(dump(g.box())); } assert.ok(pics[0] === pics[1] && pics[0] === pics[2]);
});
test('BRN-T78 s4 the desk decides: a short name that owes nothing has no sign, a long one that owes has it', async () => {
  const short = row({ branch: 'work/x', ...about(null, null) }); const long = row({ branch: `feature/2026-12-20-${'a-long-made-up-name-'.repeat(3)}end`, ...about(TEXT, 'name') }); const g = await pageWith([short, long]); assert.doesNotMatch(g.text(await hover(g, g.name(short.id))), SIGNS); await g.document.fire(g.name(short.id), 'pointerout', { relatedTarget: g.root }); assert.match(g.text(await hover(g, g.name(long.id))), SIGNS);
});

// ---- s5 ----
const pick = (g) => g.root.querySelector('.brmorebox').querySelectorAll('button').find((b) => SIGNS.test(b.textContent) && g.seen(b)) ?? null;
for (const view of ['dial', 'stages']) test(`BRN-T78 s5 ${view}: "Name or description missing 2" under More shows these two, a second press all`, async () => {
  const [a, b] = [row(about(null, 'both')), row(about(TEXT, 'name'))]; const c = row(about(TEXT)); const d = row(); const g = await pageWith([a, b, c, d], { stored: { view } }); const shown = () => (view === 'dial' ? g.dial() : g.lanes()); const ids = (...x) => x.map((r) => r.id).sort();
  assert.ok(pick(g), 'the pick'); assert.equal(g.text(pick(g)), 'Name or description missing 2'); assert.equal(pick(g).getAttribute('aria-pressed'), 'false'); await g.press(pick(g)); assert.deepEqual(shown(), ids(a, b)); assert.equal(pick(g).getAttribute('aria-pressed'), 'true'); await g.press(pick(g)); assert.deepEqual(shown(), ids(a, b, c, d));
});
test('BRN-T78 s5 nobody owes one: no such pick', async () => { const g = await pageWith([row(about(TEXT)), row()]); assert.equal(pick(g), null); const some = await pageWith([row(about(null, 'both'))]); assert.ok(pick(some), 'with one that owes it is there'); });

// ---- s6 ----
test('BRN-T78 s6 an old server: a card, a row and a window as before, with nothing extra and no error', async () => {
  for (const more of [{}, about(null, null)]) for (const view of ['dial', 'stages']) {
    const r = row(more); const g = await pageWith([r], { stored: { view } }); const card = await hover(g, view === 'stages' ? nameOf(g, r.id) : g.name(r.id)); assert.ok(card, `${view}: the card opens`); assert.equal(lines(g, card)[0], r.branch); assert.match(lines(g, card)[1], /^library, /, `${view}: the next line is the project, no empty line`); assert.doesNotMatch(g.text(card), /undefined|null|name or description/i);
    if (view === 'stages') assert.equal(g.lane(r.id).getAttribute('aria-description'), null); await g.press(view === 'stages' ? `w:${r.id}` : `b:${r.id}`); assert.ok(g.panel()); assert.doesNotMatch(g.text(g.panel()), /undefined|name or description/i);
  }
});
