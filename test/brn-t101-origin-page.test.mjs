// BRN-T101 [sev:high] Dev Desk T-0297: the page of the dial and the ring: light, keys, the card, the legend (public/branches.js, public/branch-dial.js).
// Owner words (2026-12-26, verbatim): "Just have one outer circle up on the radial part, which shows which branch from where it has been pulled".
// Changed 12-29 (T-0392), owner: "Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
//   The T-0297 ask is still held (hover or focus on a child lights what it was pulled from; the card and the aria-label say it). The marks of the lead's design are gone, so s1 and s2 read the arc alone ([C, C] is [C], [F, F] is [F],
//   a branch from the base, away or not known lights nothing); s4 is the legend of the sources on the circle (dial-plan-r1.md section 5, one line each); s5 is every dial: the arc shows when lit and is hidden after (rulings C12). BRN-T107 pins the new words in full.
// BRN-T101 s1 pointer and focus on a child light its arc and its mark; the name and the line of the parent get `kin`; nothing else; leaving clears all.
// BRN-T101 s2 the arrows do the same, and the count of things a Tab reaches is the same as for an answer without origins; the ring itself has no tabindex.
// BRN-T101 s3 the card has exactly one .brcardo with the words of the plan for the five cases, right after the project line; the aria-label of the name ends with them; a trunk and an older server get none.
// BRN-T101 s4 the legend names the sources that are on the circle now and no other, after the other items, one line each ("from dev" and "from main" are two lines); none when the answer has no origins.
// BRN-T101 s5 every dial: the arc of the lit branch shows (on its lane, outer + 21.5, or outer + 11 on a thin dial) and is hidden again after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf, SHAPES } from './brn-shapes.mjs';
import { armOf, arcOf, arcsOf, bare, branchRow, fromAway, fromBase, fromRow, geoOf, projectOf, unknownOf, walk } from './brn-origin.mjs';

const nameOf = (g, id) => g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === id);
const lineOf = (g, id) => g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id);
const hotOrigins = (g) => g.root.querySelectorAll('[data-origin]').filter((n) => n.classList.contains('hot')); // only an arc carries data-origin now
const kinned = (g) => g.root.querySelectorAll('.kin');
const scene = () => { const P = fromBase(branchRow(200)); const C = fromRow(branchRow(201), P); const F = fromRow(branchRow(202), P, 'guessed'); const D = fromBase(branchRow(203)); const E = unknownOf(branchRow(204)); const G = fromAway(branchRow(205), 'work/not-here'); return { P, C, F, D, E, G, rows: [...projectOf(2), P, C, F, D, E, G, ...projectOf(2)] }; };

test('BRN-T101 s1 pointer and focus on a child: its arc and mark are hot, the parent\'s name and line are kin, nothing else; leaving clears', async () => {
  const s = scene(); const g = await pageOf(s.rows);
  for (const [on, off] of [['pointerover', 'pointerout'], ['focusin', 'focusout']]) {
    await g.document.fire(nameOf(g, s.C.id), on);
    assert.deepEqual(hotOrigins(g).map((n) => n.dataset.origin), [s.C.id], `${on}: the arc of the child, no other`); assert.ok(hotOrigins(g).some((n) => n.dataset.from === s.P.id), 'the arc');
    assert.deepEqual(kinned(g).map((n) => n.dataset.spoke ?? n.dataset.row).sort(), [s.P.id, s.P.id], 'the name and the line of the parent'); assert.ok(nameOf(g, s.P.id).classList.contains('kin')); assert.ok(lineOf(g, s.P.id).classList.contains('kin'));
    assert.ok(!arcOf(g.root.querySelector('.brdial'), s.F.id).classList.contains('hot'), 'a sister is not lit'); assert.ok(!lineOf(g, s.C.id).classList.contains('kin'));
    await g.document.fire(nameOf(g, s.C.id), off); assert.deepEqual([hotOrigins(g).length, kinned(g).length, g.root.querySelectorAll('.hv').length], [0, 0, 0], `${off} clears`);
  }
});
test('BRN-T101 s1 a branch from the base lights its mark and has no kin; one with a parent that is not drawn has no kin either', async () => {
  const s = scene(); const g = await pageOf(s.rows);
  for (const r of [s.D, s.G, s.E]) { await g.document.fire(nameOf(g, r.id), 'pointerover'); assert.deepEqual(hotOrigins(g).map((n) => n.dataset.origin), [], r.branch); assert.equal(kinned(g).length, 0, `${r.branch}: nothing is kin`); await g.document.fire(nameOf(g, r.id), 'pointerout'); assert.equal(hotOrigins(g).length, 0); }
});

const stops = (g) => g.root.querySelectorAll('button, a, input, [tabindex]').filter((n) => !n.hidden && n.getAttribute('tabindex') !== '-1').length;
test('BRN-T101 s2 the arrows do the same as the pointer; Tab reaches no more than before and the ring has no tabindex', async () => {
  const s = scene(); const g = await pageOf(s.rows); const plain = await pageOf(bare(s.rows));
  for (const n of g.root.querySelectorAll('[data-row]')) { const real = n.focus; n.focus = (...a) => { real.apply(n, a); g.document.fire(n, 'focusin'); }; } /* as a browser does */
  nameOf(g, s.C.id).focus(); assert.deepEqual(hotOrigins(g).map((n) => n.dataset.origin), [s.C.id]);
  await g.document.fire(nameOf(g, s.C.id), 'keydown', { key: 'ArrowRight' }); assert.ok(g.document.activeElement === nameOf(g, s.F.id), 'the next name'); assert.deepEqual(hotOrigins(g).map((n) => n.dataset.origin), [s.F.id]); assert.deepEqual(kinned(g).map((n) => n.dataset.spoke ?? n.dataset.row).sort(), [s.P.id, s.P.id]);
  await g.document.fire(nameOf(g, s.F.id), 'keydown', { key: 'ArrowLeft' }); assert.ok(g.document.activeElement === nameOf(g, s.C.id), 'and back'); assert.deepEqual(hotOrigins(g).map((n) => n.dataset.origin), [s.C.id]);
  assert.equal(stops(g), stops(plain), 'the same count of things a Tab reaches'); assert.equal(g.root.querySelectorAll('[data-row]').length, plain.root.querySelectorAll('[data-row]').length);
  assert.equal(walk(g.root.querySelector('.brorigins')).filter((n) => n.getAttribute('tabindex') !== null || n.getAttribute('role') === 'button').length, 0, 'no new Tab stop, no new button');
});

const WORDS = [['base exact', (r) => fromBase(r), 'Pulled from dev'], ['base main', (r) => fromBase(r, 'exact', 'main'), 'Pulled from main'], ['branch exact', (r, p) => fromRow(r, p), (p) => `Pulled from ${p.branch}`], ['branch guessed', (r, p) => fromRow(r, p, 'guessed'), (p) => `Probably pulled from ${p.branch}`], ['base guessed', (r) => fromBase(r, 'guessed'), 'Probably pulled from dev'], ['not known', (r) => unknownOf(r), 'Origin not known']];
test('BRN-T101 s3 the card has one line with the words, right after the project line, and the name says the same at its end', async () => {
  const P = fromBase(branchRow(210)); const made = WORDS.map(([what, make, want], i) => { const r = make(branchRow(211 + i), P); return { what, r, words: typeof want === 'function' ? want(P) : want }; }); const g = await pageOf([...projectOf(2), P, ...made.map((m) => m.r)]);
  for (const { what, r, words } of made) {
    await g.document.fire(nameOf(g, r.id), 'pointerover'); const card = g.root.querySelector('.brcard'); assert.equal(card.hidden, false); const lines = card.querySelectorAll('.brcardo'); assert.equal(lines.length, 1, `${what}: one line`); assert.equal(lines[0].textContent, words, what);
    const kids = [...card.children]; const at = kids.indexOf(lines[0]); assert.ok(at > 0 && /^library,/.test(kids[at - 1].textContent), `${what}: right after the project line`);
    assert.ok(nameOf(g, r.id).getAttribute('aria-label').endsWith(words), `${what}: the name ends with "${words}": ${nameOf(g, r.id).getAttribute('aria-label')}`); await g.document.fire(nameOf(g, r.id), 'pointerout');
  }
});
test('BRN-T101 s3 a trunk row and an older server have no line', async () => {
  const trunk = { ...structuredClone(SHAPES().trunk), id: branchRow(230).id, branch: 'dev', repo: 'library' }; const one = fromBase(branchRow(231)); const g = await pageOf([trunk, one]);
  await g.document.fire(nameOf(g, trunk.id), 'pointerover'); assert.equal(g.root.querySelectorAll('.brcardo').length, 0, 'a trunk'); await g.document.fire(nameOf(g, trunk.id), 'pointerout'); await g.document.fire(nameOf(g, one.id), 'pointerover'); assert.equal(g.root.querySelectorAll('.brcardo').length, 1);
  const old = await pageOf(bare([one, ...projectOf(2)])); await old.document.fire(nameOf(old, one.id), 'pointerover'); assert.equal(old.root.querySelectorAll('.brcardo').length, 0); assert.doesNotMatch(nameOf(old, one.id).getAttribute('aria-label'), /ulled from|Origin not known/); assert.equal(old.root.querySelectorAll('.brorigins').length, 0);
});

const keys = (g) => g.root.querySelectorAll('.brkey').map((k) => [...k.children].at(-1).textContent);
const P0 = 'feature/2026-12-24-pier-parent-kid';
test('BRN-T101 s4 the legend has the sources that are on the circle and no other, after the others; none for an older server', async () => {
  const P = fromBase(branchRow(240)); const origins = (g, n) => keys(g).slice(-n);
  const one = await pageOf([P, ...projectOf(3)]); const base = keys(one).length; assert.deepEqual(origins(one, 1), ['from dev']); assert.ok(!keys(one).some((w) => /^(from a branch|probably|origin not known|from main)/.test(w)));
  const two = await pageOf([P, { ...fromAway(branchRow(241), P0) }, ...projectOf(2)]); assert.deepEqual(origins(two, 2), ['from dev', 'from pier-parent-kid'], 'a branch is named, not "a branch"');
  const four = await pageOf([P, fromAway(branchRow(242), P0), fromBase(branchRow(243), 'guessed'), unknownOf(branchRow(244)), ...projectOf(1)]); assert.deepEqual(origins(four, 4), ['from dev', 'from pier-parent-kid', 'probably', 'origin not known']);
  const main = await pageOf(projectOf(3, 'shelf').map((r) => ({ ...r, origin: { ...r.origin, branch: 'main' } }))); assert.deepEqual(origins(main, 1), ['from main']);
  const both = await pageOf([...projectOf(2, 'library'), ...projectOf(2, 'shelf').map((r) => ({ ...r, origin: { ...r.origin, branch: 'main' } }))]); assert.deepEqual(origins(both, 2), ['from main', 'from dev'], 'two lines, not "from dev or main"');
  const old = await pageOf(bare([P, ...projectOf(3)])); assert.ok(!keys(old).some((w) => /^(from |probably|origin not known)/.test(w)), 'nothing of the band'); assert.equal(keys(old).length, base - 1, 'only the band items are missing');
});

test('BRN-T101 s5 every dial: the arc of the lit branch shows on its lane and is hidden again after', async () => {
  const rows = Array.from({ length: 60 }, (_, i) => (i % 3 === 2 ? null : fromBase(branchRow(300 + i)))); rows.forEach((r, i) => { if (!r) rows[i] = fromRow(branchRow(300 + i), rows[i - 1]); });
  const par = fromBase(branchRow(510)); for (const [what, useRows] of [['a thin dial (60 rows)', rows], ['a full dial', [par, fromRow(branchRow(511), par), ...projectOf(4)]]]) {
    const g = await pageOf(useRows); const dial = g.root.querySelector('.brdial'); const geo = geoOf(dial); const arcs = arcsOf(dial); assert.ok(arcs.length >= 1, what); assert.ok(arcs.every((n) => n.dataset.rest === '0'), `${what}: no arc at rest`); assert.deepEqual(hotOrigins(g), []);
    const kid = useRows.find((r) => r.origin?.row); await g.document.fire(nameOf(g, kid.id), 'pointerover'); const lit = hotOrigins(g).filter((n) => n.dataset.from !== undefined); assert.equal(lit.length, 1, `${what}: one arc, the lit branch`); assert.equal(lit[0].dataset.origin, kid.id);
    const r = armOf(dial, lit[0]).rLane; const want = [geo.outer + 11, geo.outer + 21.5]; assert.ok(want.some((v) => Math.abs(r - v) < 0.8), `${what}: drawn on its lane ${r.toFixed(1)} of outer ${geo.outer}`);
    await g.document.fire(nameOf(g, kid.id), 'pointerout'); assert.equal(hotOrigins(g).length, 0, 'hidden again'); assert.equal(arcOf(dial, kid.id).dataset.rest, '0');
  }
});
