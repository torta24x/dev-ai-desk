// BRN-T104 [sev:high] Dev Desk T-0392 (D16): every repo on the Branches circle says its name, big, on its colour, more than once on a long arc, level where it can (public/branch-dial.js, branch-dial.css).
// Owner words (2026-12-29, verbatim): "In DevDesk, it is very essential in the branches section to one highlight the name of the repo, even if it is a small space. So I think in current space AC ERP is not visible."
// Plan dial-plan-r1.md 3.1 with the rulings of dial-check-r1.md C3 (cost = max(30, tilt)), C4 (text lines), C6 (data-small), C7 (one repo chosen), C8 (the centre name), C10 (the chip).
// BRN-T104 s1 css: the name is 13 px, 700, page colour; the arc is the full repo colour (var(--p), no 46% mix) and is the one token of the square in the chip row; data-small keeps its own 14 px rule.
// BRN-T104 s2 12 + 1 + 7 rows at 1888 x 960: names for each arc by the rule (under 600 px one, else 2 to 6), a name tilted 45 degrees or less where a level place exists.
// BRN-T104 s3 every name lies inside ONE category part with 6 px each side, never upside down, never longer than its part.
// BRN-T104 s4 an arc too short for its name: no name on the arc, one chip with the whole name on the name of its nearest branch, and no name box over another.
// BRN-T104 s5 one repo chosen: the band keeps the category words, the repo name stands in the centre (last text of the hub, never the first), left out when too long for it.
// BRN-T104 s6 one repo alone gets up to 6 names; ten repos with two pairs of one hue: ten different names drawn.
process.env.TZ = 'Asia/Kolkata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameBoxes } from './brn-round.mjs';
import { CSS, RAD, base, chipsOf, dial, hueOf, layOf, pageLive, quietOf, repoNames, rowOf, tilt } from './brn-band.mjs';
import { KIND_WORDS } from '../public/branch-dial.js';

const rulesOf = (css, pick) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => pick(m[1].trim())).map((m) => m[2]).join(';');
const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
// 12 + 1 + 7 rows, from the base, several categories: library 12, shelf 1, atlas 7.
const mixed = () => [...Array.from({ length: 12 }, (_, i) => base(rowOf('library', KINDS[i % 4]))), base(rowOf('shelf'), 'main'), ...Array.from({ length: 7 }, (_, i) => base(rowOf('atlas', KINDS[i % 3]), 'main'))];
// The arc of a sector at the middle of its band, in px.
const arcPx = (lay, s) => (s.to - s.from) * RAD * (lay.R + 13);
const EDGE = 6;
// Is there a place in some part where a name of this length lies whole, EDGE px from both ends of the part, and tilts 45 degrees or less?
const levelPlace = (parts, px, r) => parts.some((p) => { const need = (px / 2 + EDGE) / (r * RAD); for (let a = p.from + need; a <= p.to - need; a += 0.25) if (tilt(a) <= 45) return true; return false; });

test('BRN-T104 s1 the css: 13 px, 700, page colour; the arc is the full repo colour; data-small keeps its own size', () => {
  const css = CSS(); const name = rulesOf(css, (s) => /\.brbandname/.test(s) && !/data-small/.test(s)); assert.match(name, /font-size:\s*13px/); assert.match(name, /font-weight:\s*700/); assert.match(name, /fill:\s*var\(--g-pg\)/, 'the page colour on the full colour');
  assert.doesNotMatch(name, /font-size:\s*11\.5px/, 'not the old size');
  const rim = rulesOf(css, (s) => /(^|,)\s*\.brrim\s*$/.test(s) || /^\.brrim\b/.test(s)); assert.match(rim, /stroke:\s*var\(--p\)\s*(;|$)/, 'the arc is the token of the band'); assert.doesNotMatch(rim, /color-mix/, 'no mix with the page any more');
  const small = rulesOf(css, (s) => /data-small/.test(s) && /\.brbandname/.test(s)); assert.match(small, /font-size:\s*14px/, 'under the scale the name is 14 px (reads 10.5 at 0.75)'); // C6: the 12 px list of BRN-T35 stays, this rule comes after it
  const list = rulesOf(css, (s) => /\[data-small\]\s*:is\(/.test(s) && /\.brbandname/.test(s)); assert.match(list, /font-size:\s*12px/, 'the list of BRN-T35 is untouched'); assert.ok(css.lastIndexOf('14px', css.search(/\.brbandname[^{]*\{[^}]*14px/)) >= 0);
  const at = (re) => css.search(re); assert.ok(at(/\[data-small\]\s*\.brdialsvg\s*\.brbandname\s*\{/) > at(/\[data-small\]\s*:is\(/), 'the 14 px rule is after the 12 px list');
  const chip = rulesOf(css, (s) => /\.brrepochip/.test(s)); assert.match(chip, /background:\s*var\(--p\)/); assert.match(chip, /color:\s*var\(--g-pg\)/); assert.match(chip, /font-size:\s*13px/); assert.match(chip, /font-weight:\s*700/);
});
test('BRN-T104 s1 the arc of a repo and the square of its chip in the row have the same token', async () => {
  const g = await pageLive([...Array.from({ length: 5 }, () => base(rowOf('library'))), ...Array.from({ length: 4 }, () => base(rowOf('shelf'), 'main')), ...Array.from({ length: 3 }, () => base(rowOf('atlas'), 'main'))]);
  const sq = (name) => /--t:\s*var\((--bh\d)\)/.exec(g.root.querySelectorAll('.brtagpick').find((p) => p.dataset.tag === name).querySelector('.brtaghue').getAttribute('style'))?.[1];
  const band = (name) => /--p:\s*var\((--bh\d)\)/.exec(g.root.querySelectorAll('.brband').find((b) => b.dataset.sector === name).getAttribute('style'))?.[1];
  for (const name of ['library', 'shelf', 'atlas']) { assert.ok(sq(name), `${name}: a square`); assert.equal(band(name), sq(name), `${name}: one token`); }
});

test('BRN-T104 s2 12 + 1 + 7 rows at 1888 x 960: a name for each arc by the rule; a level one where there is a level place', async () => {
  const rows = mixed(); const box = await dial(rows); const lay = layOf(rows); const names = repoNames(box); assert.ok(names.length > 0, 'names are drawn');
  for (const s of lay.sectors) {
    const mine = names.filter((n) => n.sector === s.key); const arc = arcPx(lay, s); const chips = chipsOf(box).filter((c) => c.textContent === s.key);
    if (arc < 600) assert.ok(mine.length <= 1, `${s.key}: ${arc.toFixed(0)} px is one name at most, got ${mine.length}`); else { const rule = Math.min(6, Math.max(2, Math.round(arc / 450))); assert.ok(mine.length >= 2 && mine.length <= rule, `${s.key}: ${arc.toFixed(0)} px is 2 to ${rule} names, got ${mine.length}`); }
    assert.ok(mine.length + chips.length >= 1, `${s.key} says its name somewhere`);
    const level = lay.sectors.find((x) => x.key === s.key).parts.filter((q) => (q.to - q.from) * RAD * (lay.R + 13) > 0);
    if (mine.length && levelPlace(level, mine[0].px, lay.R + 13)) assert.ok(Math.min(...mine.map((n) => n.tilt)) <= 45, `${s.key}: a name with a tilt of 45 or less; got ${mine.map((n) => n.tilt.toFixed(0))}`);
  }
  assert.ok(mine_of(names, 'library').length >= 2, 'the long arc of library has its name twice at least');
});
const mine_of = (names, key) => names.filter((n) => n.sector === key);

// The rule of C3, worked out here: the sector is cut in n equal slots; in each slot the seat has the least cost max(30, tilt) among the places where the box of the name (length * 7.8 + 12) lies inside ONE part, EDGE px from its ends and
// need / 2 + 24 px from an inner end of the slot; ties go to the place nearest the middle of the slot; a slot with no such place has no name.
function slotsOf(lay, s, text) {
  const px = (lay.R + 13) * RAD; const need = text.length * 7.8 + 12; const half = need / 2 / px; const edge = EDGE / px; const sep = (need / 2 + 24) / px; const arc = (s.to - s.from) * px; const n = arc < 600 ? 1 : Math.min(6, Math.max(2, Math.round(arc / 450))); const len = (s.to - s.from) / n; const out = [];
  for (let i = 0; i < n; i++) { const f = s.from + i * len; const t = f + len; const lo = f + (i ? sep : 0); const hi = t - (i < n - 1 ? sep : 0); let best = null; for (const p of s.parts) { const a = Math.max(lo, p.from + edge + half); const b = Math.min(hi, p.to - edge - half); for (let x = a; x <= b + 1e-9; x += 0.1) { const cost = Math.max(30, tilt(x)); if (best == null || cost < best) best = cost; } } out.push({ f, t, best }); }
  return out;
}
test('BRN-T104 s2 in each slot the seat has the least cost among the places that fit; a slot with no place has no name', async () => {
  for (const rows of [mixed(), [...Array.from({ length: 5 }, () => base(rowOf('library', 'feature'))), ...Array.from({ length: 3 }, () => base(rowOf('library', 'fix'))), ...Array.from({ length: 4 }, () => base(rowOf('library', 'docs'))), base(rowOf('atlas', 'fix'), 'main')]]) {
    const box = await dial(rows); const lay = layOf(rows); const names = repoNames(box); let checked = 0;
    for (const s of lay.sectors) { const mine = names.filter((n) => n.sector === s.key); for (const slot of slotsOf(lay, s, s.key)) { const here = mine.filter((n) => n.mid >= slot.f - 1e-6 && n.mid <= slot.t + 1e-6); if (slot.best == null) { assert.equal(here.length, 0, `${s.key}: no place in slot [${slot.f.toFixed(1)}, ${slot.t.toFixed(1)}], so no name`); continue; } assert.equal(here.length, 1, `${s.key}: a name in slot [${slot.f.toFixed(1)}, ${slot.t.toFixed(1)}]`); assert.ok(Math.max(30, here[0].tilt) <= slot.best + 0.01, `${s.key}: the seat at ${here[0].mid.toFixed(1)} costs ${Math.max(30, here[0].tilt).toFixed(1)}, a place of ${slot.best.toFixed(1)} exists in its slot`); checked++; } }
    assert.ok(checked >= 3, `${checked} slots were measured`);
  }
});

test('BRN-T104 s3 every name lies in one part with 6 px each side, is never upside down and is not longer than its part', async () => {
  for (const [w, h] of [[1888, 960], [1334, 620]]) {
    const rows = mixed(); const box = await dial(rows, { width: w, height: h }); const names = repoNames(box); assert.ok(names.length > 0);
    for (const n of names) {
      assert.ok(n.part, `${n.text} at ${n.mid.toFixed(1)} stands over a gap between parts`); const room = (n.part.to - n.part.from) * RAD * n.r; const need = ((n.px + 12) / 2 + EDGE) / (n.r * RAD); // the box of a name is its letters and 12 px (need = length * 7.8 + 12); EDGE px more to each end of the part
      assert.ok(n.mid - need >= n.part.from - 0.05 && n.mid + need <= n.part.to + 0.05, `${n.text}: [${(n.mid - need).toFixed(2)}, ${(n.mid + need).toFixed(2)}] inside the part [${n.part.from.toFixed(2)}, ${n.part.to.toFixed(2)}] with ${EDGE} px each side of its box`);
      assert.ok(n.px <= room - 8 + 0.5, `${n.text}: ${n.px.toFixed(0)} px in a part of ${room.toFixed(0)}`);
      if (n.mid < 89 || n.mid > 271) assert.equal(n.runsUp, true, `${n.text} at ${n.mid.toFixed(0)} runs the way of the clock`); if (n.mid > 91 && n.mid < 269) assert.equal(n.runsUp, false, `${n.text} at ${n.mid.toFixed(0)} is not upside down`);
    }
  }
});
test('BRN-T104 s3 two names of one arc never share a place', async () => {
  const rows = mixed(); const box = await dial(rows); const names = repoNames(box);
  for (const a of names) for (const b of names) if (a !== b && a.sector === b.sector) assert.ok(a.mid + a.half <= b.mid - b.half + 0.01 || b.mid + b.half <= a.mid - a.half + 0.01, `${a.text} and ${b.text} overlap`);
});

// 40 rows, 20 wide and 20 thin, 3 repos; "career-ops-shelf" has one thin row only.
const forty = () => [...Array.from({ length: 14 }, () => base(rowOf('library', 'feature'))), ...Array.from({ length: 10 }, () => ({ ...base(quietOf('library', 'fix')) })), ...Array.from({ length: 6 }, () => base(rowOf('atlas', 'fix'), 'main')), ...Array.from({ length: 9 }, () => base(quietOf('atlas', 'docs'), 'main')), base(quietOf('career-ops-shelf'), 'main')];
const boxesOf = (box, chips) => nameBoxes(box).map((b) => { const c = chips.get(b.id); const left = box.querySelectorAll('[data-row]').find((n) => n.dataset.row === b.id).dataset.left !== undefined; return c ? (left ? { ...b, x0: b.x0 - c } : { ...b, x1: b.x1 + c }) : b; });
test('BRN-T104 s4 an arc too short for its name has no name on it and one chip with the whole name on the name of its nearest branch; no name box over another', async () => {
  const rows = forty(); const box = await dial(rows, { width: 1334, height: 620 }); const lay = layOf(rows, { width: 1334, height: 620 }); const one = lay.sectors.find((s) => s.key === 'career-ops-shelf'); assert.ok(one, 'the repo is on the circle');
  assert.ok(arcPx(lay, one) < 16 * 7.8 + 12, `the arc of ${arcPx(lay, one).toFixed(0)} px is shorter than the name needs`);
  assert.equal(repoNames(box).filter((n) => n.sector === 'career-ops-shelf').length, 0, 'no name on the arc');
  const chips = chipsOf(box).filter((c) => c.textContent === 'career-ops-shelf'); assert.equal(chips.length, 1, 'one chip with the whole name'); const chip = chips[0]; assert.equal(chip.getAttribute('aria-hidden'), 'true'); assert.match(chip.getAttribute('style') ?? '', /--p:\s*var\(--bh\d\)/, 'the repo colour on the chip itself');
  const spoke = lay.spokes.find((s) => s.sector === 'career-ops-shelf'); const button = box.querySelectorAll('[data-row]').find((b) => b.dataset.row === spoke.id); assert.ok(button, 'the only row of the repo'); assert.equal(button.children[0], chip, 'first child of the name button');
  const extra = new Map(chipsOf(box).map((c) => [c.parentNode.dataset.row, c.textContent.length * 7.8 + 18])); const all = boxesOf(box, extra);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i]; const b = all[j]; assert.ok(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5, `the name boxes of ${a.text} and ${b.text} meet`); }
});
test('BRN-T104 s4 a repo whose arc has room has no chip; a chip is never the whole answer when the name fits', async () => {
  const rows = mixed(); const box = await dial(rows); assert.equal(chipsOf(box).filter((c) => ['library', 'atlas'].includes(c.textContent)).length, 0, 'library and atlas have names on their arcs');
});
test('BRN-T104 s4 a chip says the whole name of its repo, 13 px bold, never cut', async () => {
  const rows = forty(); const box = await dial(rows, { width: 1334, height: 620 }); for (const c of chipsOf(box)) assert.ok(['library', 'atlas', 'career-ops-shelf'].includes(c.textContent), c.textContent);
});

test('BRN-T104 s5 one repo chosen: the band keeps the category words; the repo name stands over "5 Deployed" in the centre', async () => {
  const rows = [...Array.from({ length: 4 }, () => base(rowOf('shelf', 'feature'), 'main')), ...Array.from({ length: 3 }, () => base(rowOf('shelf', 'docs'), 'main')), ...Array.from({ length: 2 }, () => base(rowOf('shelf', 'fix'), 'main'))];
  const box = await dial(rows, { zoom: 'shelf' }); const words = Object.values(KIND_WORDS); for (const n of box.querySelectorAll('.brbandname')) assert.ok(words.includes(n.textContent), `the band says "${n.textContent}", not the repo`);
  const hub = box.querySelector('[data-hub]'); const texts = hub.querySelectorAll('text'); assert.match(texts[0].textContent, /^5 /, 'the first text is the one the page reads'); const repo = hub.querySelectorAll('.brhubrepo'); assert.equal(repo.length, 1, 'one name in the centre'); assert.equal(repo[0].textContent, 'shelf');
  assert.equal(texts.at(-1), repo[0], 'last in the hub'); assert.ok(!repo[0].classList.contains('brringname') && repo[0].dataset.ring === undefined, 'it is not a ring name');
  assert.ok(Number(repo[0].getAttribute('y')) < Number(texts[0].getAttribute('y')), 'over the first line'); assert.equal(chipsOf(box).length, 0, 'no chip when one repo is chosen');
  assert.match(CSS(), /\.brdialsvg\s+\.brhubrepo\s*\{[^}]*font-size:\s*13px[^}]*font-weight:\s*700/);
});
test('BRN-T104 s5 a name too long for the centre is left out; the others keep their words', async () => {
  const rows = Array.from({ length: 6 }, () => base(rowOf('a-made-up-repo-name-that-is-far-too-long'), 'main')); const box = await dial(rows, { zoom: 'a-made-up-repo-name-that-is-far-too-long' });
  assert.equal(box.querySelectorAll('.brhubrepo').length, 0, 'too long for the circle in the middle'); assert.match(box.querySelector('[data-hub]').querySelector('text').textContent, /^5 /); for (const n of box.querySelectorAll('.brbandname')) assert.notEqual(n.textContent, 'a-made-up-repo-name-that-is-far-too-long');
});

test('BRN-T104 s6 one repo alone gets up to 6 names on its long arc', async () => {
  const rows = Array.from({ length: 36 }, (_, i) => base(rowOf('library', KINDS[i % 6]))); const box = await dial(rows); const lay = layOf(rows); const arc = arcPx(lay, lay.sectors[0]); assert.ok(arc > 2000, `the one arc is ${arc.toFixed(0)} px`);
  const names = repoNames(box).filter((n) => n.sector === 'library'); assert.ok(names.length > 3 && names.length <= 6, `${names.length} names, 6 at most`);
});
test('BRN-T104 s6 ten repos with two pairs of one hue: ten different names are drawn', async () => {
  const repos = Array.from({ length: 10 }, (_, i) => `repo-${i}`); assert.equal(hueOf('repo-0'), hueOf('repo-8')); assert.equal(hueOf('repo-1'), hueOf('repo-9'));
  const rows = repos.flatMap((r) => Array.from({ length: 4 }, (_, i) => base(rowOf(r, KINDS[i % 3])))); const box = await dial(rows, { width: 1888, height: 960 });
  const said = new Set([...repoNames(box).map((n) => n.text), ...chipsOf(box).map((c) => c.textContent)]); assert.deepEqual([...said].sort(), [...repos].sort(), 'each repo has its own name, whatever its hue');
  for (const n of repoNames(box)) assert.equal(n.text, n.sector, 'the name is the repo of its band');
});
