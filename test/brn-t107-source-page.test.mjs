// BRN-T107 [sev:high] Dev Desk T-0392 (D16): what the page says about the source band: the name tooltip, the legend, the light on hover and keys, and what a guest reads (public/branch-origin.js, branches.js, branch-legend.js).
// Owner words (2026-12-29, verbatim): "what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted".
// Plan dial-plan-r1.md 5 and 6 with the rulings of dial-check-r1.md C2 (hit layer, lead line), C9 (the legend redraws when a source changes), C15 (hover and click on a lead).
// BRN-T107 s1 the tooltip of a name: the whole name, a new line, "from dev" / "probably from <name>" / "origin not known" (five cases; tipWords is pure). s2 a trunk row and an older server: the name alone; the aria-label ends as before.
// BRN-T107 s3 the legend: the sources on the circle once each in the order of the plan, "from <label>", the full name in the title, a swatch that is a segment, 8 and "+n more", none for an older server, a new line when a source changes.
// BRN-T107 s4 hover and arrows on a child: its arc is hot and its parent kin, nothing else; Tab reaches no more than without origins; a lead line still lights and opens its branch.
// BRN-T107 s5 a guest's answer (the parent is not in it): the name of the parent stands in no text, title, aria, data or style of the page.
process.env.TZ = 'Asia/Kolkata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './brn-shapes.mjs';
import { PARENT, base, far, kid, pageLive, rowOf, unknownOf, trunkOf, walk, segsOf } from './brn-band.mjs';
import { bare, arcOf, arcsOf, fromBase, fromRow, fromAway, branchRow, projectOf } from './brn-origin.mjs';
import * as O from '../public/branch-origin.js';

const nameOf = (g, id) => g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === id);
const lineOf = (g, id) => g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id);
const keys = (g) => g.root.querySelectorAll('.brkey').map((k) => [...k.children].at(-1).textContent);
const keyEls = (g) => g.root.querySelectorAll('.brkey');
const lib = (n = 2) => Array.from({ length: n }, () => base(rowOf('library')));

const CASES = [['exact base', (r) => base(r), () => 'from dev'], ['guessed base', (r) => base(r, 'dev', 'guessed'), () => 'probably from dev'], ['exact branch', (r, p) => kid(r, p), (p) => `from ${p.branch}`], ['guessed branch', (r, p) => kid(r, p, 'guessed'), (p) => `probably from ${p.branch}`], ['not known', (r) => unknownOf(r), () => 'origin not known']];
test('BRN-T107 s1 tipWords says the source of a row in three forms', () => {
  const p = base(rowOf('library')); for (const [what, make, want] of CASES) assert.equal(O.tipWords(make(rowOf('library'), p)), want(p), what);
  assert.equal(O.tipWords(base(rowOf('library'), 'main')), 'from main');
});
test('BRN-T107 s1 the tooltip of a name is the whole name, a new line, and where it was pulled from (5 cases)', async () => {
  const p = base(rowOf('library')); const made = CASES.map(([what, make, want]) => { const r = make(rowOf('library'), p); return { what, r, want: want(p) }; }); const g = await pageOf([p, ...made.map((m) => m.r)]);
  for (const { what, r, want } of made) { const t = nameOf(g, r.id).title; assert.equal(t, `${r.branch}\n${want}`, what); assert.equal(t.split('\n')[0], r.branch, `${what}: line 1 is the whole name`); }
  assert.equal(nameOf(g, p.id).title, `${p.branch}\nfrom dev`);
});
test('BRN-T107 s2 a trunk row and an older server: the title is the name and nothing else; the aria-label ends as before', async () => {
  const one = base(rowOf('library')); const trunk = trunkOf('library', 'dev'); const g = await pageOf([trunk, one, ...lib(2)]);
  assert.equal(nameOf(g, trunk.id).title, trunk.branch, 'a trunk: the name alone'); assert.doesNotMatch(nameOf(g, trunk.id).getAttribute('aria-label'), /ulled from|Origin not known/); assert.match(nameOf(g, one.id).getAttribute('aria-label'), /Pulled from dev$/);
  const old = await pageOf(bare([one, ...lib(2)])); for (const n of old.root.querySelectorAll('[data-row]')) { assert.ok(!n.title.includes('\n'), 'an older server: no second line'); assert.doesNotMatch(n.getAttribute('aria-label'), /ulled from|Origin not known/); }
  const keyless = { ...rowOf('library') }; const mixed = await pageOf([one, keyless, ...lib(1)]); assert.equal(nameOf(mixed, keyless.id).title, `${keyless.branch}\norigin not known`, 'a row with no key in an answer that has origins is not known');
});

const sources = (g) => keys(g).filter((w) => /^(from |probably|origin not known|\+\d+ more)/.test(w));
test('BRN-T107 s3 the legend lists the sources of the circle once each, in order: main, dev, branches by name, probably, not known', async () => {
  const one = await pageOf([...lib(3)]); assert.deepEqual(sources(one), ['from dev']);
  const both = await pageOf([...lib(2), ...Array.from({ length: 2 }, () => base(rowOf('shelf'), 'main'))]); assert.deepEqual(sources(both), ['from main', 'from dev']);
  const rows = [far(rowOf('library', 'feature'), PARENT.W), far(rowOf('library', 'fix'), PARENT.F), far(rowOf('library', 'docs'), PARENT.J), base(rowOf('library', 'ci'), 'dev', 'guessed'), unknownOf(rowOf('library', 'other')), base(rowOf('library', 'design'), 'dev')];
  const g = await pageOf(rows); assert.deepEqual(sources(g), ['from dev', 'from fixes-unique-codes', 'from junior-user-issue', 'from purchase', 'probably', 'origin not known'], 'the sources are in the order of their full names');
  const old = await pageOf(bare(rows)); assert.deepEqual(sources(old), [], 'an older server: nothing of the band');
});
test('BRN-T107 s3 each key has the words of its segment with the full name in its title, and a swatch that is a segment', async () => {
  const rows = [far(rowOf('library', 'feature'), PARENT.F), base(rowOf('library', 'fix'), 'dev', 'guessed'), unknownOf(rowOf('library', 'docs')), base(rowOf('library', 'ci'), 'dev'), far(rowOf('library', 'design'), PARENT.W), far(rowOf('library', 'other'), PARENT.J)]; const g = await pageOf(rows);
  const by = Object.fromEntries(keyEls(g).map((k) => [[...k.children].at(-1).textContent, k]));
  for (const w of ['from fixes-unique-codes', 'from dev', 'probably', 'origin not known']) assert.ok(by[w], `a line "${w}" in the legend`); const title = (k) => k.title ?? k.getAttribute('title'); assert.equal(title(by['from fixes-unique-codes']), `Pulled from ${PARENT.F}`); assert.equal(title(by['from dev']), 'Pulled from dev'); assert.match(title(by.probably), /guess|probabl/i, 'the guess key says what a guess is'); assert.equal(title(by['origin not known']), 'Origin not known');
  for (const [word, src] of [['from fixes-unique-codes', 'branch'], ['from dev', 'dev'], ['origin not known', 'none']]) { const seg = walk(by[word]).find((n) => n.classList?.contains('brorgseg')); assert.ok(seg, `${word}: a rect.brorgseg in its swatch`); assert.equal(seg.tagName.toLowerCase(), 'rect'); assert.equal(seg.dataset.src, src); }
  const guess = walk(by.probably).find((n) => n.classList?.contains('brorgseg')); assert.equal(guess.dataset.sure, 'guessed'); const named = walk(by['from fixes-unique-codes']).find((n) => n.classList?.contains('brorgseg')); assert.equal(named.dataset.name, PARENT.F); assert.ok(named.getAttribute('style') ?? '', 'the tint is a style of the swatch');
});
test('BRN-T107 s3 twenty sources show 8 lines and "+12 more"; the legend has no other', async () => {
  const names = Array.from({ length: 20 }, (_, i) => `feature/2026-12-2${i % 10}-source-${String.fromCharCode(97 + i)}-unique${i}-made-up`); const rows = names.map((n, i) => far(rowOf('library', ['feature', 'fix', 'docs', 'ci', 'design', 'other'][i % 6]), n)); const g = await pageOf(rows);
  const list = sources(g); assert.equal(list.filter((w) => /^from /.test(w)).length, 8, `8 of 20: ${list}`); assert.equal(list.at(-1), '+12 more'); assert.equal(list.length, 9);
});
test('BRN-T107 s3 a repo whose dev source is only guessed has the line "from dev" (and "probably")', async () => {
  const g = await pageOf([...Array.from({ length: 3 }, () => base(rowOf('library'), 'dev', 'guessed'))]); assert.deepEqual(sources(g), ['from dev', 'probably']);
  const m = await pageOf([...Array.from({ length: 2 }, () => base(rowOf('shelf'), 'main', 'guessed')), base(rowOf('library'), 'dev')]); assert.deepEqual(sources(m), ['from main', 'from dev', 'probably']);
});
test('BRN-T107 s3 a row {branch: "main", base: false} gives one legend line "from main", before "from dev"', async () => {
  const rows = [...Array.from({ length: 2 }, () => ({ ...rowOf('library', 'feature'), origin: { branch: 'main', sure: 'exact', base: false, row: null } })), base(rowOf('library', 'fix'), 'dev')]; const g = await pageOf(rows);
  assert.deepEqual(sources(g), ['from main', 'from dev']);
});
test('BRN-T107 s3 feature/purchase-orders and fix/purchase-orders have two lines that differ', async () => {
  const g = await pageOf([far(rowOf('library', 'feature'), 'feature/purchase-orders'), far(rowOf('library', 'fix'), 'fix/purchase-orders'), unknownOf(rowOf('library', 'docs'))]); const l = sources(g).filter((w) => /^from /.test(w));
  assert.equal(l.length, 2); assert.notEqual(l[0], l[1], `the two lines read "${l}"`); assert.ok(l.every((w) => w.length <= 24 + 5), 'a line fits the room of the key'); assert.ok(sources(g).includes('origin not known'));
});
test('BRN-T107 s3 a source that changes changes its line: the same circle with another parent says the new one', async () => {
  const A = 'feature/2026-12-20-alpha-made-up-one'; const B = 'feature/2026-12-20-bravo-made-up-two'; const mk = (name) => [far(rowOf('library', 'feature'), name), base(rowOf('library', 'fix'), 'dev'), base(rowOf('library', 'docs'), 'dev')];
  const g = await pageLive(mk(A)); const text = () => keys({ root: g.root }).filter((w) => /^from /.test(w)); assert.ok(text().includes('from alpha-made-up-one'), text().join());
  await g.set(mk(B)); assert.ok(text().includes('from bravo-made-up-two'), `the legend still says: ${text().join()}`); assert.ok(!text().includes('from alpha-made-up-one'));
});

// ---- hover, keys, lead ----
const scene = () => { const P = fromBase(branchRow(400)); const C = fromRow(branchRow(401), P); const F = fromRow(branchRow(402), P, 'guessed'); const D = fromBase(branchRow(403)); const E = unknownOf(branchRow(404)); const G = fromAway(branchRow(405), 'work/not-here'); return { P, C, F, D, E, G, rows: [...projectOf(2), P, C, F, D, E, G, ...projectOf(2)] }; };
const hotArcs = (g) => g.root.querySelectorAll('.brorgarc').filter((n) => n.classList.contains('hot')); const hotAny = (g) => g.root.querySelectorAll('[data-origin]').filter((n) => n.classList.contains('hot')); const kinned = (g) => g.root.querySelectorAll('.kin');
test('BRN-T107 s4 pointer and focus on a child: its arc is hot, the name and line of its parent are kin, nothing else; leaving clears', async () => {
  const s = scene(); const g = await pageOf(s.rows);
  for (const [on, off] of [['pointerover', 'pointerout'], ['focusin', 'focusout']]) {
    await g.document.fire(nameOf(g, s.C.id), on); assert.deepEqual(hotArcs(g).map((n) => [n.dataset.origin, n.dataset.from]), [[s.C.id, s.P.id]], `${on}: the arc to the parent, no other`); assert.deepEqual(hotAny(g).map((n) => n.dataset.origin), [s.C.id], 'nothing else of the band is hot');
    assert.deepEqual(kinned(g).map((n) => n.dataset.spoke ?? n.dataset.row).sort(), [s.P.id, s.P.id], 'the name and the line of the parent'); assert.ok(!arcOf(g.root.querySelector('.brdial'), s.F.id).classList.contains('hot'), 'a sister is not lit');
    await g.document.fire(nameOf(g, s.C.id), off); assert.deepEqual([hotAny(g).length, kinned(g).length], [0, 0], `${off} clears`);
  }
});
test('BRN-T107 s4 a branch from the base, one whose parent is not drawn and a not-known one light no arc and have no kin', async () => {
  const s = scene(); const g = await pageOf(s.rows);
  for (const r of [s.D, s.G, s.E]) { await g.document.fire(nameOf(g, r.id), 'pointerover'); assert.deepEqual(hotArcs(g), [], r.branch); assert.equal(kinned(g).length, 0); await g.document.fire(nameOf(g, r.id), 'pointerout'); }
  assert.equal(arcsOf(g.root.querySelector('.brdial')).length, 2, 'two children have an arc to a parent that is drawn');
});
const stops = (g) => g.root.querySelectorAll('button, a, input, [tabindex]').filter((n) => !n.hidden && n.getAttribute('tabindex') !== '-1').length;
test('BRN-T107 s4 the arrows do the same; Tab reaches no more than without origins; the band has no stop', async () => {
  const s = scene(); const g = await pageOf(s.rows); const plain = await pageOf(bare(s.rows)); for (const n of g.root.querySelectorAll('[data-row]')) { const real = n.focus; n.focus = (...a) => { real.apply(n, a); g.document.fire(n, 'focusin'); }; }
  nameOf(g, s.C.id).focus(); assert.deepEqual(hotArcs(g).map((n) => n.dataset.origin), [s.C.id]); await g.document.fire(nameOf(g, s.C.id), 'keydown', { key: 'ArrowRight' }); assert.ok(g.document.activeElement === nameOf(g, s.F.id)); assert.deepEqual(hotArcs(g).map((n) => n.dataset.origin), [s.F.id]); assert.deepEqual(kinned(g).map((n) => n.dataset.spoke ?? n.dataset.row).sort(), [s.P.id, s.P.id]);
  assert.equal(stops(g), stops(plain), 'the same count of things a Tab reaches'); assert.equal(walk(g.root.querySelector('.brorigins')).filter((n) => n.getAttribute('tabindex') !== null || n.getAttribute('role') === 'button').length, 0);
});
test('BRN-T107 s4 a lead line lights and opens its branch (C15): the hit path of the lead is still the lead of its spoke', async () => {
  const s = scene(); const g = await pageOf(s.rows); const lead = lineOf(g, s.D.id).querySelectorAll('[data-hit]').find((n) => n.dataset.hit === 'lead'); assert.ok(lead, 'a lead hit'); await g.document.fire(lead, 'pointerover'); assert.ok(lineOf(g, s.D.id).classList.contains('hot'), 'the line lights');
  const seg = g.root.querySelector('.brorghit'); assert.ok(seg, 'the hit layer is there'); assert.equal(seg.closest('[data-spoke]'), null, 'a band hit is no part of a line'); assert.equal(seg.closest('.brspoke'), null);
  await g.document.fire(lead, 'pointerout'); await g.document.fire(lead, 'click', { detail: 1, button: 0 }); assert.ok(g.panel(), 'it opens its branch');
});

// ---- guests ----
const SECRET = 'work/2026-12-27-secret-hidden-parent-of-a-guest';
function scan(g) {
  const out = []; for (const n of [g.root, ...walk(g.root)]) { out.push(n.textContent ?? ''); for (const k of ['aria-label', 'title', 'style', 'href', 'd', 'id', 'class']) out.push(n.getAttribute?.(k) ?? ''); out.push(String(n.title ?? '')); for (const v of Object.values(n.dataset ?? {})) out.push(String(v)); } return out.join('\n');
}
test('BRN-T107 s5 a guest: the parent is not in the answer; its name is in no text, title, aria, data or style of the page', async () => {
  const rows = [...lib(3), { ...rowOf('library', 'fix'), origin: { branch: null, sure: 'unknown', base: false, row: null, was: SECRET, hint: SECRET } }, { ...rowOf('library', 'docs'), origin: { branch: null, sure: 'unknown', base: false, row: 'f'.repeat(16), parent: SECRET } }];
  const g = await pageOf(rows); assert.doesNotMatch(scan(g), /secret-hidden-parent/, 'a name that the answer does not give is on no page'); const guest = rows.at(-1); assert.equal(nameOf(g, guest.id).title, `${guest.branch}\norigin not known`);
  const box = g.root.querySelector('.brdial'); const seg = segsOf(box).filter((s) => s.src === 'none'); assert.ok(seg.length >= 1, 'a segment that says not known'); for (const s of seg) assert.equal(s.name, undefined, 'no name on it');
  const hits = [...box.querySelectorAll('.brorghit')]; assert.ok(hits.length >= 2); const old = await pageOf(bare(rows)); assert.doesNotMatch(scan(old), /secret-hidden-parent/);
});
