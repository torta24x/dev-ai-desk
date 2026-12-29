// TSL-T7 [sev:high] Dev Desk T-0391: a ticket stuck in its test loop asks the owner (Needs you, tile, quick look); no other state changes any of them.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected as an output,
// we close saying the testing has been successful. If not, then we continue iterating until the expected output has been matched in that case."
// TSL-T7 s1 (mutant: stuck ignored by needsItems) round 4 with an n: Needs you is the first section, label Testing, "Round 4, 2 of 3 match", the failed line, no "Say".
// TSL-T7 s2 (mutant: the tile marks every mismatch) the tile: blocked mark, title "Testing: round 4, 2 of 3 match", who You; quick look says it once.
// TSL-T7 s3 a hand blocker goes first, on the tile too. s4 (R6) at most 3 failed lines, then "and 12 more". s5 a full match after round 4 takes it all away.
// TSL-T7 s6 matched, mismatch below round 4, open: needsOf, tileView, the tile and the quick look equal what the ticket without the 3 fields gives.
// TSL-T7 s7 a closed ticket and a guest: nothing. s8 a reworded sheet while stuck: the item stays and says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, all, byClass, cls, only, panelJs, plain, up } from './helpers/crd-fixture.mjs';
import { L2, SHEET } from './helpers/tsl-fixture.mjs';
import { STUCK, full, made, miss, shown, sheetOf } from './helpers/tsl-page.mjs';

const { P, document } = panelJs();
const STUCK_WORDS = 'Testing: round 4, 2 of 3 match';
const bare = (t) => { const x = plain(t); for (const k of ['expectedSheet', 'testRuns', 'testVerdict']) delete x.fields[k]; return x; };
const tile = (t, o = {}) => P.tile(document, plain(t), { now: NOW, guest: false, ...o });
const part = (n, c) => byClass(n, c)[0];
const itemOf = (t, guest = false) => P.needsOf(plain(t), guest)?.items.find((x) => x.k === 'testVerdict');

test('TSL-T7 s1 round 4 with an n: Needs you first, label Testing, the stuck line, the failed line, no word to say', async (t) => {
  const m = made(t, { rounds: STUCK }); const x = m.now(); const n = P.needsOf(x);
  assert.ok(n, 'the ticket needs the owner'); assert.equal(n.tone, 'critical'); const it = n.items.find((i) => i.k === 'testVerdict'); assert.ok(it, `an item of the test loop: ${JSON.stringify(n.items.map((i) => i.k))}`);
  assert.equal(it.label, 'Testing'); assert.equal(it.what, 'Round 4, 2 of 3 match'); assert.deepEqual(plain(it.lines), [L2]); assert.equal(it.word, ''); assert.equal(it.solution, ''); assert.equal(it.fix, '');
  const d = await shown(x); assert.equal(d.cats()[0].dataset.cat, 'needs', 'the first section'); const s = d.sec('needs'); const box = all(s, (b) => b.dataset?.k === 'f.testVerdict')[0]; assert.ok(box, 'a node of its own'); assert.equal(s.dataset.tone, 'critical');
  const words = box.textContent; assert.ok(words.includes('Testing') && words.includes('Round 4, 2 of 3 match') && words.includes(L2), words); assert.ok(!/\bSay\b/.test(words), 'no word to say'); assert.equal(all(box, (b) => cls(b, 'word')).length, 0);
  assert.ok(!words.includes('Line 1'), 'only the failed line'); assert.equal(all(d.fold('other') ?? d.el, (n) => /^f\.(expectedSheet|testRuns|testVerdict)/.test(String(n.dataset?.k ?? '')) && up(n, (x) => x.dataset?.fold === 'other')).length, 0, 'not under Other fields');
});

test('TSL-T7 s2 (mutant: the tile marks every mismatch) tile and quick look of a stuck ticket, and of one that is not', async (t) => {
  const x = made(t, { rounds: STUCK }).now(); const v = P.tileView(x, NOW);
  assert.equal(v.blocked, true); assert.equal(v.blockTitle, STUCK_WORDS); assert.equal(v.who, 'You'); assert.equal(v.whoTitle, 'testing needs you'); assert.ok(v.label.includes(`, testing: round 4, 2 of 3 match`), v.label);
  const c = tile(x); const mark = part(c, 'cmark'); assert.ok(mark, 'the blocked icon'); assert.equal(mark.dataset.mark, 'blocked'); assert.equal(mark.title, STUCK_WORDS); assert.equal(mark.textContent, '', 'an icon, no word'); assert.ok(cls(c, 'blocked'), 'the red edge');
  const who = part(c, 'cwho'); assert.equal(who.textContent, 'You'); assert.equal(who.title, 'testing needs you'); assert.ok(cls(who, 'you'));
  assert.deepEqual(c.children.map((k) => String(k.className)), ['cline c1', 'cline c2', 'cline c3'], 'three lines still'); assert.ok(c.getAttribute('aria-label').includes('testing: round 4, 2 of 3 match'));
  assert.ok(!c.textContent.includes('Testing'), 'no new text, chip or class on the tile'); assert.equal(byClass(c, 'chip').length, 0);
  const look = P.quickLook(document, plain(x)); const text = look.textContent; assert.equal(text.split(STUCK_WORDS).length - 1, 1, `once: ${text}`); assert.ok(!text.includes('Blocked: Testing'), 'not "Blocked: Testing:"');
  const q = only(look, 'qblock'); assert.equal(q.textContent, STUCK_WORDS); assert.equal(q.dataset.tone, 'critical');
  const mis = made(t, { rounds: [miss(3, 2), miss(3, 2), miss(3, 2)] }).now(); assert.equal(P.tileView(mis, NOW).blocked, false, 'round 3 with an n does not ask');
  assert.equal(part(tile(mis), 'cmark'), undefined);
});

test('TSL-T7 s3 a hand blocker goes first, in Needs you and on the tile; the stuck line follows', async (t) => {
  const x = made(t, { rounds: STUCK, extra: {} }).now(); x.fields.blocker = { what: 'needs a lamp sample', solution: 'send one lamp', word: 'lamp sent' };
  assert.deepEqual(plain(P.needsOf(x).items.map((i) => i.k)), ['blocker', 'testVerdict']); const v = P.tileView(x, NOW); assert.equal(v.blockTitle, 'Blocked: needs a lamp sample', 'the blocker words first'); assert.equal(v.blocked, true);
  assert.equal(part(tile(x), 'cmark').title, 'Blocked: needs a lamp sample'); const d = await shown(x); const box = d.sec('needs').children.filter((c) => c.dataset?.k); assert.deepEqual(box.map((b) => b.dataset.k), ['f.blocker', 'f.testVerdict']);
  const q = P.quickLook(document, plain(x)).textContent; assert.ok(q.includes('Blocked: needs a lamp sample'), q); assert.ok(!q.includes(`Blocked: ${STUCK_WORDS}`));
});

test('TSL-T7 s4 (R6) at most 3 failed lines, then "and 12 more" as plain text', async (t) => {
  const big = sheetOf(15); const x = made(t, { sheet: big, rounds: [full(15), full(15), full(15), full(15, 'n')] }).now();
  const it = itemOf(x); assert.ok(it, 'the item'); assert.equal(it.what, 'Round 4, 0 of 15 match'); assert.equal(it.lines.length, 4); assert.deepEqual(plain(it.lines.slice(0, 3)), big.slice(0, 3).map((l) => l.expected)); assert.equal(it.lines[3], 'and 12 more');
  const d = await shown(x); const s = d.sec('needs').textContent; assert.ok(s.includes('and 12 more')); assert.ok(!s.includes(big[3].expected), 'the fourth failed line is not listed'); assert.equal(only(d.sec('needs'), 'need').children.filter((c) => c.tagName === 'A' || c.tagName === 'BUTTON').length, 0);
  const few = made(t, { rounds: STUCK }).now(); assert.ok(!itemOf(few).lines.some((l) => /and \d+ more/.test(l)), 'two lines or fewer: no "and n more"');
});

test('TSL-T7 s5 a full match after round 4 takes the item, the mark and the stuck words away', async (t) => {
  const m = made(t, { rounds: STUCK }); assert.ok(itemOf(m.now())); m.round(5, full(3)); const x = m.now();
  assert.equal(P.needsOf(x), null); assert.deepEqual(plain(P.tileView(x, NOW)), plain(P.tileView(bare(x), NOW))); assert.equal(part(tile(x), 'cmark'), undefined); const d = await shown(x); assert.equal(d.cat('needs'), undefined);
  assert.ok(!P.quickLook(document, plain(x)).textContent.includes('Testing: round'));
  m.reword([SHEET[0], { n: 2, expected: 'Add with a name puts one more row and the count reads 4' }, SHEET[2]]); const after = m.now(); assert.equal(P.needsOf(after), null, 'a reword after the match does not bring it back'); assert.equal(P.tileView(after, NOW).blocked, false);
  m.round(6, miss(3, 2)); assert.equal(P.tileView(m.now(), NOW).blocked, true, 'an n in round 6, after the clear at round 5, is a new stop'); assert.ok(itemOf(m.now()));
});

test('TSL-T7 s6 matched, mismatch below round 4, open: every place gives what it gives for the same ticket without the 3 fields', async (t) => {
  const cases = { 'no run': [], 'half a round': 'half', 'mismatch round 1': [miss(3, 2)], 'mismatch round 3': [miss(3, 2), miss(3, 2), miss(3, 2)], 'matched': [miss(3, 2), full(3)] };
  for (const [name, rounds] of Object.entries(cases)) {
    const m = made(t, { rounds: rounds === 'half' ? [] : rounds }); if (rounds === 'half') m.round(1, { 1: 'y' }); const x = m.now(); const b = bare(x);
    assert.deepEqual(plain(P.tileView(x, NOW)), plain(P.tileView(b, NOW)), `${name}: tileView`); assert.deepEqual(plain(P.needsOf(x)), plain(P.needsOf(b)), `${name}: needsOf`);
    const strip = (n) => (n.tagName ? [n.tagName, n.className, n.title, n['aria-label'] ?? '', n.children.map(strip)] : n.textContent); assert.deepEqual(strip(tile(x)), strip(tile(b)), `${name}: the tile`);
    assert.equal(P.quickLook(document, x).textContent, P.quickLook(document, b).textContent, `${name}: the quick look`);
    const d = await shown(x); assert.equal(d.cat('needs'), undefined, `${name}: no Needs you`);
  }
});

test('TSL-T7 s7 a closed ticket and a guest: no item, no mark, no words', async (t) => {
  const x = made(t, { rounds: STUCK }).now();
  for (const status of ['done', 'duplicate']) { const c = { ...x, status }; assert.equal(P.needsOf(c), null, status); assert.equal(P.tileView(c, NOW).blocked, false, status); assert.equal(part(tile(c), 'cmark'), undefined); assert.equal((await shown(c)).cat('needs'), undefined, `${status}: no section`); }
  assert.equal(itemOf(x, true), undefined, 'needsOf for a guest'); assert.equal(P.tileView(x, NOW, true).blocked, false, 'the tile of a guest'); assert.equal(part(tile(x, { guest: true }), 'cmark'), undefined);
  assert.ok(!P.quickLook(document, x, { guest: true }).textContent.includes('Testing: round')); const g = await shown(x, { guest: true, owner: false }); assert.equal(g.cat('needs'), undefined); assert.ok(!g.el.textContent.includes('Round 4, 2 of 3'));
  assert.deepEqual(plain(P.tileView(x, NOW, true)), plain(P.tileView(bare(x), NOW, true)), 'a guest gets the tile of the ticket without the keys');
});

test('TSL-T7 s8 a sheet reworded while stuck: the item stays and says so; a round that matches takes the note away', async (t) => {
  const m = made(t, { rounds: STUCK }); m.reword([SHEET[0], SHEET[1], { n: 3, expected: 'Add with no name shows "Name is needed" and adds no new row' }]); const it = itemOf(m.now());
  assert.ok(it, 'the stop stays after a reword'); assert.ok(it.what.startsWith('Round 4,'), it.what); assert.ok(plain(it.lines).includes('Sheet changed after round 4'), JSON.stringify(it.lines)); assert.equal(P.tileView(m.now(), NOW).blocked, true);
  const d = await shown(m.now()); assert.ok(d.sec('needs').textContent.includes('Sheet changed after round 4')); m.round(5, full(3)); assert.equal(P.needsOf(m.now()), null);
});

// ---- REWORK (T-0391 review, test writer B) ----
// TSL-T7 s9 (mutants: dual.js miniBoard ignores stuck; filters.js ticketRow ignores stuck) a stuck ticket in Building: the blocked dot of its column in the small board, and its row in the Activity thread, say blocked
//   (state stuck, owner's move); a ticket that is matched, below round 4, has no sheet or is closed reads as it did without the 3 fields.
import vm from 'node:vm';
import * as D from '../public/dual.js';
import { pub } from './helpers/crd-fixture.mjs';

const filters = (() => { const box = {}; vm.runInNewContext(pub('filters.js'), box); return box.DeskFilters; })(); globalThis.DeskFilters = filters; // as on the page: filters.js is a plain script before the modules
const COLS = [['inbox', 'Inbox'], ['building', 'Building'], ['review', 'Testing, review'], ['done', 'Done']];
const rowOf = (tk) => plain(filters.threads([plain(tk)]).open.concat(plain(filters.threads([plain(tk)]).done))[0].rows[0]);

test('TSL-T7 s9 a stuck ticket in Building is blocked in the small board and stuck in the Activity thread; nothing else changes', async (t) => {
  const stuck = { ...made(t, { rounds: STUCK }).now(), status: 'building' };
  assert.equal(plain(D.miniBoard([stuck], COLS)).find((c) => c.status === 'building').blocked, true, 'the dot of the Building column');
  const r = rowOf(stuck); assert.equal(r.state, 'stuck', 'the row'); assert.equal(r.who, 'owner', 'the owner holds the next move');
  for (const [name, mk] of Object.entries({
    matched: () => made(t, { rounds: [miss(3, 2), full(3)] }).now(), 'below round 4': () => made(t, { rounds: [miss(3, 2), miss(3, 2), miss(3, 2)] }).now(), 'no run': () => made(t).now(),
    'stuck cleared by a full match': () => { const m = made(t, { rounds: STUCK }); m.round(5, full(3)); return m.now(); },
    'a stuck verdict with no sheet': () => { const x = made(t, { rounds: STUCK }).now(); delete x.fields.expectedSheet; return x; },
  })) {
    const x = { ...mk(), status: 'building' }; const b = bare(x);
    assert.deepEqual(plain(D.miniBoard([x], COLS)), plain(D.miniBoard([b], COLS)), `${name}: the small board`); assert.deepEqual(rowOf(x), rowOf(b), `${name}: the thread row`);
  }
  const closed = { ...stuck, status: 'done' }; assert.equal(plain(D.miniBoard([closed], COLS)).find((c) => c.status === 'done').blocked, false, 'a closed ticket'); assert.equal(rowOf(closed).state, 'done');
  const hand = { ...bare(stuck), fields: { ...bare(stuck).fields, blocker: { what: 'x' } } }; assert.equal(rowOf(hand).state, 'stuck', 'a hand blocker still counts');
});

// TSL-T7 s10 (mutant: the rule of filters.js and the one of the panel differ) the stuck rule stands in DeskPanel.testingOf and in DeskFilters.stuckTest, which ticketRow and the small board (dual.js) use.
//   One table of tickets is fed to all three; they must give one answer, and the clear cases the answer the table names.
test('TSL-T7 s10 one table of tickets for the tile, the small board and the thread row: the stuck rule cannot part', async (t) => {
  const stuckOf = () => made(t, { rounds: STUCK }).now(); const set = (fn) => { const x = stuckOf(); fn(x); return x; };
  const TABLE = [
    ['stuck, Building', { ...stuckOf(), status: 'building' }, true], ['stuck, Testing', { ...stuckOf(), status: 'review' }, true], ['stuck, Ready', { ...stuckOf(), status: 'ready' }, true],
    ['stuck, Done', { ...stuckOf(), status: 'done' }, false], ['stuck, Repeat', { ...stuckOf(), status: 'duplicate' }, false],
    ['below round 4', { ...made(t, { rounds: [miss(3, 2), miss(3, 2), miss(3, 2)] }).now(), status: 'building' }, false], ['matched', { ...made(t, { rounds: [miss(3, 2), full(3)] }).now(), status: 'building' }, false],
    ['cleared by a full match', { ...(() => { const m = made(t, { rounds: STUCK }); m.round(5, full(3)); return m.now(); })(), status: 'building' }, false],
    ['no sheet', { ...set((x) => { delete x.fields.expectedSheet; }), status: 'building' }, false], ['no verdict', { ...set((x) => { delete x.fields.testVerdict; }), status: 'building' }, false],
    ['verdict says matched but stuck', { ...set((x) => { x.fields.testVerdict.state = 'matched'; }), status: 'building' }, false], ['stuck is a word, not true', { ...set((x) => { x.fields.testVerdict.stuck = 'true'; }), status: 'building' }, false],
    ['sheet is not a list', { ...set((x) => { x.fields.expectedSheet = 'text'; }), status: 'building' }, false], ['verdict is not an object', { ...set((x) => { x.fields.testVerdict = 'stuck'; }), status: 'building' }, false],
    ['runs are not a list', { ...set((x) => { x.fields.testRuns = 'text'; }), status: 'building' }, null], ['runs missing', { ...set((x) => { delete x.fields.testRuns; }), status: 'building' }, null],
  ];
  const gaps = [];
  for (const [name, tk, want] of TABLE) {
    const a = P.tileView(plain(tk), NOW).blocked, b = plain(D.miniBoard([tk], [[tk.status, tk.status]]))[0].blocked, c = rowOf(tk).state === 'stuck';
    if (!(a === b && b === c)) gaps.push(`${name}: panel ${a}, dual ${b}, filters ${c}`); else if (want !== null && a !== want) gaps.push(`${name}: all three say ${a}, want ${want}`);
  }
  assert.deepEqual(gaps, [], 'the three copies of the stuck rule');
});
