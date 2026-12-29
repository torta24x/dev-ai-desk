// BRN-T105 [sev:high] Dev Desk T-0392 (D16): one thick band outside the repo band says what each branch was pulled from: main, dev, a named branch, a guess, not known (public/branch-origin.js, branch-dial.js, branch-dial.css).
// Owner words (2026-12-29, verbatim): "Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
// Plan dial-plan-r1.md 3, 3.2 with the rulings of dial-check-r1.md C1 (a word by its own room, from 43 px), C2 (hit layer), C13 (thin form), C15, C16 (tints).
// BRN-T105 s1 geometry: the band lies from outer + 2 to outer + 18, 4 px or more inside the names; .brorigins after the last .brspoke, .brorghits before the first; cx, cy, r and every name box equal with and without origins.
// BRN-T105 s2 segments: neighbours of one source and one certainty are one segment, over the gaps between parts; a guess, a trunk and not known break a run; every row lies under exactly one.
// BRN-T105 s3 words: main, dev, the short names; a word from 43 px (branch), 36 (main), 29 (dev); repeats on a long segment; no two sources with one word; fitLabel and shortNames.
// BRN-T105 s4 a guess is hollow and dashed 4 3 and its word ends " ?"; not known is hollow, dotted, says "not known" at 76 px, "?" at 20, nothing under.
// BRN-T105 s5 tints: by the sorted names of the sources, the same after another row order; neighbours never equal; seven sources make six tints.
// BRN-T105 s6 60 rows with 20 parents and 122 rows: no throw, no word over a word; an arc to the parent for every child, none at rest; chains, loops and a row that is its own parent do not hang.
// BRN-T105 s7 a thin form (550 x 654, 420 x 420): 6 px wide, no word, every row still covered. s8 only g, path, text, textpath in the band; no tabindex; the hit layer has the words; no origin in the answer, no group.
process.env.TZ = 'Asia/Kolkata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameBoxes } from './brn-round.mjs';
import { crowdOf } from './brn-shapes.mjs';
import { CSS, PARENT, answer, bandWords, base, dial, expectSegs, far, geoOf, groupOf, harbour, hitsOf, kid, layOf, quietOf, rowOf, segsOf, trunkOf, unknownOf, walk } from './brn-band.mjs';
import { bare, dashOf, lookOf, sixty, arcsOf } from './brn-origin.mjs';
import * as O from '../public/branch-origin.js';

const W = 1886; const H = 944; const TOL = 0.5; // degrees: a segment is cut 0.75 px (0.1 degree at 448, 0.26 on the smallest dial) where it touches the next one
const quiet = (lay) => Boolean(lay.small) || (lay.fit != null && lay.fit < 1) || lay.nameR - lay.outer < 20;
const roomOf = (px) => Math.min(24, Math.floor((px - 8) / 6.9));
// A run of n rows of one source: kind keeps them in one part, the order of creation is the order on the circle (newest first).
const run = (n, make, kind = 'feature', repo = 'library') => Array.from({ length: n }, () => make(rowOf(repo, kind)));
const rowsOfPlan = () => [...harbour('library'), ...run(3, (r) => base(r, 'dev', 'exact'), 'docs')];
// every segment of the answer is found among the segments of the drawing: the same source, the same certainty, the same place
function matchAll(box, rows, o = {}) {
  const lay = layOf(rows, o); const want = expectSegs(lay, rows); const got = segsOf(box); assert.equal(got.length, want.length, `segments: ${got.map((s) => `${s.src}${s.sure === 'guessed' ? '?' : ''}`)} against ${want.map((s) => `${s.src}${s.sure === 'guessed' ? '?' : ''}`)}`);
  want.forEach((w, i) => { const s = got[i]; assert.equal(s.src, w.src, `segment ${i}: source`); assert.equal(s.sure === 'guessed', w.sure === 'guessed', `segment ${i}: certainty`); assert.equal(s.name ?? null, w.name, `segment ${i}: the full name of its source`); assert.ok(Math.abs(s.from - w.from) <= TOL && Math.abs(s.to - w.to) <= TOL, `segment ${i}: [${s.from.toFixed(2)}, ${s.to.toFixed(2)}] against [${w.from.toFixed(2)}, ${w.to.toFixed(2)}]`); });
  return { lay, want, got };
}

test('BRN-T105 s1 the band lies from outer + 2 to outer + 18, 4 px or more inside the names; the layers stand in their order', async () => {
  const rows = answer(); const box = await dial(rows, { width: W, height: H }); const lay = layOf(rows, { width: W, height: H }); const g = geoOf(box); assert.equal(g.outer, lay.outer); assert.ok(!quiet(lay), 'the full form at this size');
  const segs = segsOf(box); assert.ok(segs.length > 0);
  for (const s of segs) { assert.ok(s.inner >= lay.outer + 2 - 0.05 && s.outer <= lay.outer + 18 + 0.05, `a band from ${(s.inner - lay.outer).toFixed(2)} to ${(s.outer - lay.outer).toFixed(2)} outside the rim`); assert.ok(s.width >= 14 && s.width <= 17, `${s.width.toFixed(1)} px wide`); assert.ok(lay.nameR - s.outer >= 4, `${(lay.nameR - s.outer).toFixed(1)} px to the names`); }
  const kids = [...box.querySelector('.brorigins').parentNode.children]; const first = kids.findIndex((n) => n.classList?.contains('brspoke')); const last = kids.findLastIndex((n) => n.classList?.contains('brspoke')); const hits = kids.findIndex((n) => n.classList?.contains('brorghits')); const origins = kids.findIndex((n) => n.classList?.contains('brorigins'));
  assert.ok(first >= 0 && hits >= 0 && origins >= 0); assert.ok(hits < first, 'the hit layer is before the first line: a lead line is hit first'); assert.ok(origins > last, 'the band is drawn after the last line, over the lead lines');
});
test('BRN-T105 s1 with and without origins the middle, the rim and every name box are equal', async () => {
  for (const [width, height] of [[W, H], [1334, 620]]) {
    const rows = answer(); const a = await dial(rows, { width, height }); const b = await dial(bare(rows), { width, height });
    for (const k of ['cx', 'cy', 'r', 'fs', 'fit', 'small']) assert.equal(a.dataset[k], b.dataset[k], `${width}: ${k}`); assert.deepEqual(nameBoxes(a), nameBoxes(b), `${width}: every name box`); assert.equal(groupOf(b), null); assert.equal(hitsOf(b), null);
  }
});

test('BRN-T105 s2 the 8 segments of the plan: F, dev?, F, W, F, dev, J, F', async () => {
  const rows = rowsOfPlan(); const box = await dial(rows, { width: W, height: H }); const { got } = matchAll(box, rows, { width: W, height: H });
  assert.deepEqual(got.slice(0, 8).map((s) => [s.src, s.sure === 'guessed']), [['branch', false], ['dev', true], ['branch', false], ['branch', false], ['branch', false], ['dev', false], ['branch', false], ['branch', false]]);
  assert.deepEqual(got.slice(0, 8).map((s) => s.name), [PARENT.F, 'dev', PARENT.F, PARENT.W, PARENT.F, 'dev', PARENT.J, PARENT.F]);
  assert.equal(got.length, 9, 'the three rows of docs after them from dev: one more');
});
test('BRN-T105 s2 two neighbours from dev are one segment; an exact one and a guess are two; a gap between parts does not break a run', async () => {
  const same = [...run(2, (r) => base(r, 'dev'), 'feature'), ...run(2, (r) => base(r, 'dev'), 'fix')]; const a = await dial(same, { width: W, height: H }); assert.equal(segsOf(a).length, 1, 'two parts, one source: one segment over the gap'); matchAll(a, same, { width: W, height: H });
  const split = [base(rowOf('library'), 'dev'), base(rowOf('library'), 'dev', 'guessed'), base(rowOf('library'), 'dev')]; const b = await dial(split, { width: W, height: H }); assert.deepEqual(segsOf(b).map((s) => s.sure === 'guessed'), [false, true, false], 'exact, guess, exact'); matchAll(b, split, { width: W, height: H });
  const names = [far(rowOf('library'), PARENT.F), far(rowOf('library'), PARENT.W), far(rowOf('library'), PARENT.W)]; const c = await dial(names, { width: W, height: H }); assert.equal(segsOf(c).length, 2, 'two branches are two sources'); matchAll(c, names, { width: W, height: H });
});
test('BRN-T105 s2 a trunk row ends a run and has no segment; not known is one source for everything that has no name', async () => {
  const first = base(rowOf('library'), 'dev'); const trunk = { ...trunkOf('library', 'dev'), movedAt: first.movedAt - 1000 }; /* newest first: the trunk stands right after the first row */ const rows = [first, trunk, base(rowOf('library'), 'dev'), unknownOf(rowOf('library')), rowOf('library'), { ...rowOf('library'), origin: { branch: null, sure: 'exact', base: false, row: null } }];
  const box = await dial(rows, { width: W, height: H }); const { lay, got } = matchAll(box, rows, { width: W, height: H }); const t = lay.spokes.find((s) => s.id === rows[1].id); assert.ok(t.m?.trunk, 'a trunk row'); assert.equal(lay.spokes.findIndex((s) => s.id === rows[1].id), 1, 'it stands between the two rows from dev'); assert.ok(!got.some((s) => s.from < t.angle - 0.01 && s.to > t.angle + 0.01), 'nothing lies over the trunk');
  assert.ok(got.filter((s) => s.src === 'dev').length >= 2, 'the trunk row splits the dev run'); assert.equal(got.filter((s) => s.src === 'none').length, 1, 'three rows with no name, one segment'); assert.equal(got.find((s) => s.src === 'none').name, undefined, 'no name on not known');
});
test('BRN-T105 s2 every row that is no trunk lies under exactly one segment', async () => {
  const { rows } = sixty(); const box = await dial(rows, { width: W, height: H }); const lay = layOf(rows, { width: W, height: H }); const got = segsOf(box);
  for (const s of lay.spokes) { const trunk = s.m?.trunk; const under = got.filter((q) => s.from >= q.from - TOL && s.to <= q.to + TOL); assert.equal(under.length, trunk ? 0 : 1, `${s.id} (${trunk ? 'trunk' : 'row'}) lies under ${under.length}`); }
});

const STEM = { [PARENT.F]: 'fixes-unique-codes', [PARENT.W]: 'purchase', [PARENT.J]: 'junior-user-issue' };
const stemsOf = (res, names) => names.map((n, i) => (res instanceof Map ? res.get(n) : Array.isArray(res) ? (typeof res[i] === 'string' ? res[i] : res[i]?.stem) : res[n]));
test('BRN-T105 s3 shortNames and fitLabel: the stems, the cuts, the room (C1 examples)', () => {
  const names = [PARENT.F, PARENT.W, PARENT.J]; assert.deepEqual(stemsOf(O.shortNames(names), names), ['fixes-unique-codes', 'purchase', 'junior-user-issue'], 'type, date and every shared start dropped');
  for (const [room, want] of [[24, ['fixes-unique-codes', 'purchase', 'junior-user-issue']], [7, ['fixes…', 'purcha…', 'junior…']], [5, ['fixe…', 'purc…', 'juni…']]]) assert.deepEqual(['fixes-unique-codes', 'purchase', 'junior-user-issue'].map((s) => O.fitLabel(s, room)), want, `room ${room}`);
  assert.equal(O.fitLabel('purchase', 8), 'purchase', 'fits whole'); assert.doesNotMatch(O.fitLabel('fixes-unique-codes', 12), /-…$/, 'no dash before the dots');
  assert.equal(O.shortNames(['feature/2026-12-20-solo-branch-of-one']) instanceof Object, true);
});
test('BRN-T105 s3 the words on a circle: main, dev and the short names; a word from 43 px; its length is the room of its segment', async () => {
  const rows = [...harbour('library'), ...run(2, (r) => base(r, 'dev'), 'docs'), ...run(3, (r) => base(r, 'main'), 'fix'), ...Array.from({ length: 5 }, () => base(quietOf('library', 'ci'), 'dev')), ...Array.from({ length: 3 }, () => far(quietOf('library', 'other'), PARENT.W))];
  const box = await dial(rows, { width: W, height: H }); const segs = segsOf(box); const words = bandWords(box); const at = (s) => words.filter((w) => w.mid >= s.from - 0.05 && w.mid <= s.to + 0.05); const seen = new Set();
  for (const s of segs) {
    const mine = at(s); const chars = s.src === 'main' ? 4 : s.src === 'dev' ? 3 : null; const guess = s.sure === 'guessed'; const need = chars != null ? (chars + (guess ? 2 : 0)) * 6.9 + 8 : 43;
    if (Math.abs(s.len - need) < 2.5) continue; seen.add(s.src); if (s.len < need) { assert.equal(mine.length, 0, `${s.src} of ${s.len.toFixed(0)} px has no word (it needs ${need.toFixed(0)})`); continue; }
    assert.ok(mine.length >= 1, `${s.src} of ${s.len.toFixed(0)} px has a word`); for (const w of mine) { assert.equal(w.text, s.label, 'the word is the label of its segment'); if (s.src === 'main' || s.src === 'dev') assert.equal(w.text, s.src + (guess ? ' ?' : '')); else assert.ok(w.px <= roomOf(s.len) * 6.9 + 6.9 + 2 + (guess ? 14 : 0), `${w.text}: ${w.px.toFixed(0)} px in ${s.len.toFixed(0)}`); }
  }
  assert.ok(seen.has('main') && seen.has('dev') && seen.has('branch'), `all three kinds were measured: ${[...seen]}`);
  const long = segs.filter((s) => s.src === 'branch' && s.len > 120 && s.sure !== 'guessed'); assert.ok(long.length >= 2, 'long segments of branches exist');
  for (const s of long) { const stem = STEM[s.name]; const want = O.fitLabel(stem, roomOf(s.len)); assert.equal(s.label, want, `${stem} in ${s.len.toFixed(0)} px`); }
  assert.deepEqual(['fixes', 'purch', 'junio'].map((p) => words.some((w) => w.text.startsWith(p))), [true, true, true], 'E8: the words start with fixes, purch, junio');
});
test('BRN-T105 s3 a long and a short segment of one source have a long and a short label', async () => {
  const rows = [...run(7, (r) => far(r, PARENT.F), 'feature'), base(rowOf('library', 'fix'), 'dev'), far(quietOf('library', 'docs'), PARENT.F), far(quietOf('library', 'design'), PARENT.W), far(quietOf('library', 'other'), PARENT.J)]; /* three sources: the stems lose what they share */
  const box = await dial(rows, { width: W, height: H }); const mine = segsOf(box).filter((s) => s.src === 'branch' && s.name === PARENT.F); assert.ok(mine.length >= 2); const [a, b] = [...mine].sort((x, y) => y.len - x.len);
  assert.ok(a.len > b.len + 30, 'two lengths'); assert.ok((a.label ?? '').length >= (b.label ?? '').length, 'the longer segment has the longer word'); assert.equal(a.label, O.fitLabel('fixes-unique-codes', roomOf(a.len)));
});
test('BRN-T105 s3 a long segment repeats its word, one for each 320 px, 6 at most, and none runs over another word or out of its segment', async () => {
  const rows = [...run(10, (r) => base(r, 'dev'), 'feature'), ...run(3, (r) => far(r, PARENT.W), 'docs')]; const box = await dial(rows, { width: W, height: H }); const segs = segsOf(box); const words = bandWords(box);
  assert.ok(segs.some((s) => s.len >= 560), `a long one is on the circle: ${segs.map((s) => s.len.toFixed(0))}`);
  for (const s of segs) { const mine = words.filter((w) => w.mid >= s.from - 0.05 && w.mid <= s.to + 0.05); if (!s.label) continue; const frac = s.len / 320; if (Math.abs(frac - Math.round(frac) - 0.5) < 0.02) continue; assert.equal(mine.length, Math.min(6, Math.max(1, Math.round(frac))), `${s.src} ${s.len.toFixed(0)} px`); for (const w of mine) assert.ok(w.lo >= s.from - 0.1 && w.hi <= s.to + 0.1, `${w.text} stays inside its segment`); }
  for (const a of words) for (const b of words) if (a !== b) assert.ok(a.hi <= b.lo + 0.01 || b.hi <= a.lo + 0.01, `${a.text} over ${b.text}`);
  for (const w of words) { if (w.mid > 91 && w.mid < 269) assert.equal(w.up, false, `${w.text} at ${w.mid.toFixed(0)} is not upside down`); if (w.mid < 89 || w.mid > 271) assert.equal(w.up, true); }
});
test('BRN-T105 s3 never one label for two sources, also when the stems start alike: the 2nd and the 3rd get " 2" and " 3"', async () => {
  const A = 'work/orders-over-budget'; const B = 'work/orderly-fixes'; const C = 'feature/2026-12-23-ordering-of-lines';
  const rows = [...run(2, (r) => far(r, A), 'feature'), ...run(2, (r) => far(r, B), 'fix'), ...run(2, (r) => far(r, C), 'docs'), ...run(2, (r) => far(r, PARENT.W), 'ci')]; const box = await dial(rows, { width: W, height: H });
  const by = new Map(); for (const s of segsOf(box).filter((q) => q.src === 'branch')) { if (!s.label) continue; by.set(s.label, new Set([...(by.get(s.label) ?? []), s.name])); } for (const [label, set] of by) assert.equal(set.size, 1, `"${label}" is the word of ${[...set]}`);
  const labels = new Map(); for (const s of segsOf(box)) if (s.src === 'branch' && s.label) labels.set(s.name, s.label); assert.equal(labels.size, 4, 'four sources have a word'); assert.equal(new Set(labels.values()).size, 4, 'four sources, four words');
  const sorted = [C, B, A]; assert.ok(!/ \d$/.test(labels.get(sorted[0])), 'the first of three alike has no number'); assert.match(labels.get(sorted[1]), / 2$/); assert.match(labels.get(sorted[2]), / 3$/); for (const l of labels.values()) assert.ok(l.length <= 24 + 2, l);
});
test('BRN-T105 s3 a branch segment under 43 px has no word and one of 43 px or more has (70 and 56 thin rows from three sources)', async () => {
  const thin = (n) => Array.from({ length: n }, (_, i) => far(quietOf('library', 'ci'), [PARENT.F, PARENT.W, PARENT.J][i % 3])); const a = await dial(thin(70), { width: W, height: H }); const b = await dial(thin(56), { width: W, height: H });
  const sa = segsOf(a).filter((s) => s.src === 'branch'); assert.ok(sa.length > 20 && sa.every((s) => s.len < 40), `the pieces of 70 rows are under 43 px: ${sa.slice(0, 3).map((s) => s.len.toFixed(0))}`); assert.equal(bandWords(a).length, 0, 'no word on a piece under 43 px'); assert.ok(sa.every((s) => !s.label));
  const sb = segsOf(b).filter((s) => s.src === 'branch'); assert.ok(sb.length > 20 && sb.every((s) => s.len >= 44), `the pieces of 56 rows are 44 px or more: ${sb.slice(0, 3).map((s) => s.len.toFixed(0))}`); assert.equal(bandWords(b).length, sb.length, 'a word on each piece of 43 px or more');
});
// Rework 12-29: pieces of 43 to 56 px with guesses among them. Over many seeded circles, two different sources never read the same, guessed or sure ("fixe… ?" is "fixe…" with a mark).
const POOL = ['work/2026-12-22-purchase-orders-over-budget', 'work/orderly-fixes', 'feature/2026-12-23-ordering-of-lines', PARENT.F, PARENT.W, PARENT.J, 'fix/purchase-orders', 'feature/purchase-orders', 'work/2026-12-21-fixes-unique-codes-again', 'feature/2026-12-20-fixes-unique-types', 'work/fixtures-for-loans', 'feature/purge-old-rows', 'work/purple-theme-pass', 'feature/2026-12-24-junior-sort-order'];
const seeded = (seed) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
test('BRN-T105 s3 over 40 random circles of short pieces (43 to 56 px) with guesses: no two sources read the same, guessed or sure', async () => {
  let words = 0; let guesses = 0;
  for (let c = 0; c < 40; c++) {
    const rnd = seeded(1000 + c); const n = 50 + Math.floor(rnd() * 7); const k = 3 + Math.floor(rnd() * 6); const pick = [...POOL].sort(() => rnd() - 0.5).slice(0, k);
    const rows = Array.from({ length: n }, (_, i) => { const r = quietOf('library', 'ci'); const q = Math.floor(rnd() * (k + 2)); const sure = rnd() < 0.4 ? 'guessed' : 'exact'; return q >= k ? base(r, q === k ? 'dev' : 'main', sure) : far(r, pick[q], sure); });
    const box = await dial(rows, { width: W, height: H }); const segs = segsOf(box); const ws = bandWords(box); const owner = new Map();
    for (const s of segs) for (const w of ws.filter((x) => x.mid >= s.from - 0.05 && x.mid <= s.to + 0.05)) { words++; if (s.sure === 'guessed') guesses++; const text = w.text.replace(/ \?$/, ''); const who = `${s.src}|${s.name}`; if (owner.has(text) && owner.get(text) !== who) assert.fail(`circle ${c}: "${text}" is the word of ${owner.get(text)} and of ${who}`); owner.set(text, who); }
  }
  assert.ok(words > 400 && guesses > 50, `measured ${words} words, ${guesses} of guesses`);
});
test('BRN-T105 s2 a row {branch: "main", base: false} is drawn as main, also in a repo that has dev; one segment kind, one legend line', async () => {
  for (const word of ['main', 'master']) {
    const rows = [...run(3, (r) => ({ ...r, origin: { branch: word, sure: 'exact', base: false, row: null } }), 'feature'), ...run(3, (r) => base(r, 'dev'), 'fix')]; const box = await dial(rows, { width: W, height: H }); const segs = segsOf(box);
    assert.deepEqual(segs.map((s) => [s.src, s.name]), [['main', word], ['dev', 'dev']], `${word} is main, not a branch`); assert.ok(bandWords(box).some((w) => w.text === 'main'), 'it says main');
  }
});
test('BRN-T105 s3 the words of main and dev are 12 px, 700, page colour; the source word is a path text of the band', () => {
  const css = CSS(); const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.brorgword/.test(m[1])).map((m) => m[2]).join(';'); assert.match(body, /font-size:\s*12px/); assert.match(body, /font-weight:\s*700/); assert.match(body, /var\(--g-pg\)/, 'the page colour on a solid fill');
});

test('BRN-T105 s4 a guess is hollow and dashed 4 3 and says "?"; a sure one is solid', async () => {
  const rows = [...run(3, (r) => base(r, 'dev', 'guessed'), 'feature'), ...run(3, (r) => base(r, 'dev'), 'docs'), ...run(2, (r) => far(r, PARENT.W, 'guessed'), 'fix'), ...run(2, (r) => far(r, PARENT.J), 'ci')]; const box = await dial(rows, { width: W, height: H }); const css = CSS(); const segs = segsOf(box);
  const g = segs.filter((s) => s.sure === 'guessed'); const e = segs.filter((s) => s.sure !== 'guessed'); assert.ok(g.length >= 2 && e.length >= 2);
  for (const s of g) { assert.equal(dashOf(s.n, css), '4 3', `${s.src} guess: dashed 4 3`); assert.match(lookOf(s.n, css), /var\(--g-pg\)/, 'page colour inside'); }
  for (const s of e) assert.equal(dashOf(s.n, css), '', `${s.src} sure: solid`); assert.notEqual(lookOf(g[0].n, css), lookOf(e[0].n, css));
  const words = bandWords(box); for (const s of g) for (const w of words.filter((q) => q.mid >= s.from && q.mid <= s.to)) assert.match(w.text, / \?$/, `${s.src}: the word of a guess ends " ?"`); for (const s of e) for (const w of words.filter((q) => q.mid >= s.from && q.mid <= s.to)) assert.doesNotMatch(w.text, /\?/);
  assert.ok(g.some((s) => words.some((w) => w.mid >= s.from && w.mid <= s.to)), 'a guess says its word somewhere');
});
test('BRN-T105 s4 not known is hollow, dotted 1 3, says "not known" from 76 px, "?" from 20, nothing under', async () => {
  const thin = Array.from({ length: 30 }, (_, i) => (i % 2 ? base(quietOf('library', 'ci')) : unknownOf(quietOf('library', 'ci')))); const rows = [...run(6, (r) => unknownOf(r), 'feature'), ...thin]; /* a long one (about 840 px) and thin ones of about 62 px */
  const box = await dial(rows, { width: W, height: H }); const css = CSS(); const none = segsOf(box).filter((s) => s.src === 'none'); const words = bandWords(box); assert.ok(none.length >= 2); const seen = new Set();
  for (const s of none) { assert.equal(dashOf(s.n, css), '1 3', 'dotted'); assert.equal(s.name, undefined); const mine = words.filter((w) => w.mid >= s.from && w.mid <= s.to); if (Math.abs(s.len - 76) < 2.5 || Math.abs(s.len - 20) < 2.5) continue;
    if (s.len >= 76) { seen.add('long'); assert.deepEqual(mine.map((w) => w.text), Array(mine.length).fill('not known')); assert.ok(mine.length >= 1, `${s.len.toFixed(0)} px says "not known"`); } else if (s.len >= 20) { seen.add('mid'); assert.deepEqual(mine.map((w) => w.text), ['?'], `${s.len.toFixed(0)} px says "?"`); } else { seen.add('short'); assert.equal(mine.length, 0, 'no word in a piece under 20 px'); } }
  assert.ok(seen.has('long'), 'a not-known segment of 76 px or more was measured'); assert.ok(seen.has('mid') || seen.has('short'), 'a short one was measured');
  assert.match([...CSS().matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /data-src="none"/.test(m[1])).map((m) => m[2]).join(';'), /stroke:\s*var\(--border-strong\)/);
});

test('BRN-T105 s5 the tint of a source follows the sorted names, not the order of the rows; neighbours never share a tint', async () => {
  const names = [PARENT.F, PARENT.W, PARENT.J, 'work/2026-12-21-atlas-extra-one', 'feature/2026-12-22-zeta-last-one']; const make = (order) => order.flatMap((n, i) => run(2, (r) => far(r, n), ['feature', 'fix', 'docs', 'ci', 'design'][i % 5]));
  const tintOf = (box) => { const out = new Map(); for (const s of segsOf(box)) if (s.src === 'branch') out.set(s.name, /--bo-t:\s*var\(--bo-t([1-6])\)/.exec(s.style)?.[1]); return out; };
  const a = tintOf(await dial(make(names), { width: W, height: H })); const b = tintOf(await dial(make([...names].reverse()), { width: W, height: H })); assert.equal(a.size, 5);
  const sorted = [...names].sort(); sorted.forEach((n, i) => assert.equal(a.get(n), String((i % 6) + 1), `${n} is source ${i}`)); assert.deepEqual([...a].sort(), [...b].sort(), 'the same sources, the same tints after another order');
});
test('BRN-T105 s5 seven sources make six tints; two neighbours never have the same one (also from the 7th); the first and the last are no neighbours', async () => {
  const seven = Array.from({ length: 7 }, (_, i) => `work/2026-12-2${i}-source-${'abcdefg'[i]}-made-up`); const order = [seven[0], seven[6], seven[1], seven[2], seven[3], seven[4], seven[5]];
  const rows = order.flatMap((n) => run(1, (r) => far(r, n), 'feature')); const box = await dial(rows, { width: W, height: H }); const segs = segsOf(box); const tints = segs.map((s) => /--bo-t:\s*var\(--bo-t([1-6])\)/.exec(s.style)?.[1]);
  assert.ok(tints.every(Boolean), `every branch source has a tint: ${tints}`); assert.ok(new Set(tints).size <= 6); assert.ok(new Set(tints).size >= 6, `six tints: ${tints}`);
  for (let i = 1; i < segs.length; i++) assert.notEqual(tints[i], tints[i - 1], `segments ${i - 1} and ${i} are neighbours`);
  const again = segsOf(await dial(rows, { width: W, height: H })).map((s) => /--bo-t:\s*var\(--bo-t([1-6])\)/.exec(s.style)?.[1]); assert.deepEqual(again, tints, 'a refresh keeps them');
});

test('BRN-T105 s6 60 rows with 20 parents: no throw, no word over a word, one arc to the parent for each child, all at rest hidden', async () => {
  const { rows, children } = sixty(); const box = await dial(rows, { width: W, height: H }); const group = groupOf(box); const arcs = arcsOf(box);
  assert.equal(arcs.length, 20); assert.deepEqual(arcs.map((n) => n.dataset.origin).sort(), [...children].sort()); assert.ok(arcs.every((n) => n.dataset.rest === '0' && n.dataset.from), 'none at rest, each with its parent');
  assert.equal(group.dataset.crossings, '0'); assert.equal(group.dataset.rest, '0'); assert.equal(group.dataset.folded, '20');
  const words = bandWords(box); for (const a of words) for (const b of words) if (a !== b) assert.ok(a.hi <= b.lo + 0.01 || b.hi <= a.lo + 0.01 || Math.abs(a.r - b.r) > 6, `${a.text} over ${b.text}`);
  matchAll(box, rows, { width: W, height: H });
});
test('BRN-T105 s6 the hot arc runs on its own lane, outer + 21.5, from stubs at outer + 19', async () => {
  const p = base(rowOf('library', 'feature')); const c = kid(rowOf('library', 'fix'), p); const rows = [p, c, ...run(3, (r) => base(r), 'docs')]; const box = await dial(rows, { width: W, height: H }); const lay = layOf(rows, { width: W, height: H }); const [arc] = arcsOf(box); assert.equal(arc.dataset.from, p.id);
  const g = geoOf(box);
  const tops = [...arc.getAttribute('d').matchAll(/A\s*(\d*\.?\d+)/g)].map((m) => Number(m[1])); assert.ok(tops.length > 0 && tops.every((r) => Math.abs(r - (lay.outer + 21.5)) < 0.7), `the lane is ${tops}`); assert.equal(g.outer, lay.outer);
});
test('BRN-T105 s6 122 rows: no throw, a word for each segment that has room, no word over a word', async () => {
  const all = crowdOf(122).map((r) => structuredClone(r)); const rows = all.map((r, i) => (i % 7 === 0 ? unknownOf(r) : i % 5 === 0 && i > 5 ? { ...r, origin: { branch: all[i - 3].branch, sure: 'exact', base: false, row: all[i - 3].id } } : { ...r, origin: { branch: r.repo === 'shelf' ? 'main' : 'dev', sure: i % 11 === 0 ? 'guessed' : 'exact', base: true, row: null } }));
  const box = await dial(rows, { width: W, height: H }); assert.ok(segsOf(box).length > 5); const words = bandWords(box); for (const a of words) for (const b of words) if (a !== b) assert.ok(a.hi <= b.lo + 0.01 || b.hi <= a.lo + 0.01 || Math.abs(a.r - b.r) > 6, `${a.text} over ${b.text}`);
  for (const s of segsOf(box)) if (s.src === 'dev' && s.sure !== 'guessed' && s.len > 60) assert.ok(words.some((w) => w.mid >= s.from && w.mid <= s.to), `dev of ${s.len.toFixed(0)} px has its word`);
});
test('BRN-T105 s6 a chain, a loop of two and three, a row that is its own parent: no hang, one arc for each child with a parent on the dial', async () => {
  const a = base(rowOf('library')); const b = kid(rowOf('library'), a); const c = kid(rowOf('library'), b); const t0 = performance.now(); const box = await dial([a, b, c, ...run(2, (r) => base(r), 'docs')], { width: W, height: H });
  assert.deepEqual(arcsOf(box).map((n) => [n.dataset.origin, n.dataset.from]).sort(), [[b.id, a.id], [c.id, b.id]].sort());
  for (const n of [2, 3]) { const ids = Array.from({ length: n }, () => rowOf('library')); const loop = ids.map((r, i) => ({ ...r, origin: { branch: ids[(i + 1) % n].branch, sure: 'exact', base: false, row: ids[(i + 1) % n].id } })); const x = await dial([...loop, ...run(2, (r) => base(r), 'docs')], { width: W, height: H }); assert.equal(arcsOf(x).length, n, `a loop of ${n}`); }
  const me = rowOf('library'); const self = { ...me, origin: { branch: me.branch, sure: 'exact', base: false, row: me.id } }; const y = await dial([self, ...run(2, (r) => base(r), 'docs')], { width: W, height: H }); assert.equal(arcsOf(y).length, 0, 'its own parent: no arc'); assert.ok(segsOf(y).length > 0, 'segments are drawn'); assert.equal(segsOf(y)[0].src, 'none', 'its own parent is not known');
  const me2 = rowOf('library'); const self2 = { ...me2, origin: { branch: 'work/2026-12-24-some-other-name-made-up', sure: 'exact', base: false, row: me2.id } }; const z = await dial([self2, ...run(2, (r) => base(r), 'docs')], { width: W, height: H }); assert.equal(arcsOf(z).length, 0, 'a row that names itself as the row of its parent has no arc to itself'); assert.equal(segsOf(z)[0].src, 'branch', 'its source is still the branch it names');
  assert.ok(performance.now() - t0 < 3000, 'no hang');
});

test('BRN-T105 s7 a thin form: 6 px wide, from outer + 2 to outer + 8, no word, every row still covered', async () => {
  let thin = 0;
  for (const [width, height, n] of [[550, 654, 12], [420, 420, 10]]) {
    const rows = [...Array.from({ length: n - 2 }, (_, i) => base(rowOf('library', ['feature', 'fix', 'docs'][i % 3]))), far(rowOf('library', 'ci'), PARENT.W), unknownOf(rowOf('library', 'other'))]; const lay = layOf(rows, { width, height });
    assert.ok(quiet(lay), `${width} x ${height} is a thin one: small ${lay.small}, fit ${lay.fit}, away ${(lay.nameR - lay.outer).toFixed(1)}`); thin++; const box = await dial(rows, { width, height }); const segs = segsOf(box); assert.ok(segs.length > 0);
    for (const s of segs) { assert.ok(s.inner >= lay.outer + 2 - 0.1 && s.outer <= lay.outer + 8 + 0.1, `from ${(s.inner - lay.outer).toFixed(1)} to ${(s.outer - lay.outer).toFixed(1)}`); assert.ok(s.width >= 5 && s.width <= 7, `${s.width.toFixed(1)} px wide`); }
    assert.equal(bandWords(box).length, 0, 'no source word'); for (const s of lay.spokes) assert.equal(segs.filter((q) => s.from >= q.from - TOL && s.to <= q.to + TOL).length, 1, 'every row is covered'); matchAll(box, rows, { width, height });
  }
  assert.equal(thin, 2);
});
test('BRN-T105 s7 with room the form is the full one: 16 px and words', async () => {
  const rows = answer(); const lay = layOf(rows, { width: W, height: H }); assert.ok(!quiet(lay)); const box = await dial(rows, { width: W, height: H }); assert.ok(segsOf(box).length > 0, 'segments'); assert.ok(segsOf(box).every((s) => s.width > 13)); assert.ok(bandWords(box).length > 0);
});

test('BRN-T105 s8 inside the band only g, path, text, textpath; no tab stop; the hit layer carries the words and no key of a row', async () => {
  const rows = [...answer(), ...run(2, (r) => unknownOf(r), 'docs')]; const box = await dial(rows, { width: W, height: H }); const group = groupOf(box);
  for (const n of walk(group)) { const tag = n.tagName.toLowerCase(); assert.ok(['path', 'g', 'text', 'textpath'].includes(tag), `${tag} in the band`); assert.equal(n.getAttribute('tabindex'), null); assert.notEqual(n.getAttribute('role'), 'button'); }
  const hits = hitsOf(box); assert.ok(hits, 'a hit layer'); const hp = walk(hits).filter((n) => n.tagName.toLowerCase() === 'path'); const segs = segsOf(box); assert.equal(hp.length, segs.length, 'one hit path for each segment');
  for (const n of [...walk(hits), hits]) { assert.equal(n.getAttribute('tabindex'), null); for (const k of ['spoke', 'row', 'origin']) assert.equal(n.dataset?.[k], undefined, `no data-${k} on a hit`); }
  const want = expectSegs(layOf(rows, { width: W, height: H }), rows); segs.forEach((s, i) => { const t = walk(hp[i]).find((n) => n.tagName.toLowerCase() === 'title')?.textContent; const n = want[i].ids.length; const count = `${n} ${n === 1 ? 'branch' : 'branches'}`; const words = s.src === 'none' ? 'Origin not known' : `${s.sure === 'guessed' ? 'Probably pulled' : 'Pulled'} from ${s.name}`; assert.equal(t, `${words}: ${count}`); });
  assert.equal(walk(group).filter((n) => n.tagName.toLowerCase() === 'title').length, 0, 'the visible band has no title: the hit layer has it');
  const css = CSS(); const rule = (re) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => re.test(m[1])).map((m) => m[2]).join(';'); assert.match(rule(/(^|,)\s*\.brorigins\s*$/), /pointer-events:\s*none/); assert.match(rule(/\.brorghit/), /pointer-events:\s*fill/); assert.match(rule(/\.brorghit/), /fill:\s*transparent/);
});
test('BRN-T105 s8 an answer without origin has no band, no hit layer and no data-origins; no animation', async () => {
  const box = await dial(bare(answer()), { width: W, height: H }); assert.equal(groupOf(box), null); assert.equal(hitsOf(box), null); assert.equal(box.dataset.origins, undefined);
  const css = CSS(); for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/brorg/.test(m[1])) { assert.doesNotMatch(m[2], /animation/, m[1]); assert.doesNotMatch(m[2], /#[0-9a-fA-F]{3,8}\b/, `${m[1]}: a colour literal`); }
});

test('BRN-T105 s3 two names of the same words keep their words, a number tells them apart', async () => { // found by BRN-T108 6b: "orders" and "orders 2" said nothing of purchase
  const { shortNames } = await import('../public/branch-origin.js');
  assert.deepEqual([...shortNames(['feature/2026-12-01-purchase-orders', 'fix/2026-12-02-purchase-orders']).values()], ['purchase-orders', 'purchase-orders']);
  assert.deepEqual([...shortNames(['feature/round-2-purchase', 'fix/round-2-purchase', 'feature/round-2-search']).values()], ['purchase', 'purchase', 'search'], 'words shared with another name still go');
});
