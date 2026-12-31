// BRN-T46 [sev:med] Dev Desk T-0208 clarity round 2: muted grounds, the category in words and the marker between two rings (public/branch-dial.css, branch-dial.js, branch-lanes.css, branch-lanes.js).
// Owner words (2026-12-22 16:20, verbatim): "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context and tehn ask him to share its understanding and easy of use , then you improvide on it 2 tmes"
// Owner words (2026-12-22 17:27, verbatim): "use more meuted color for backround"   (15:05): "documents, if it is yellow, it should show yellow. If the features are red, it should show red."
// BRN-T46 s1 the twelve colours of the wedges. s2 painted over the page: muted but still a hue, no alarm, done and ahead differ, lines and words can be read. s3 the hue of the sign on the tag.
// BRN-T46 s4 the Stages rows have one plain ground and no category colour. s5 a sector says its category in a word that has room and lies over no point. s6 a branch that waits after CI: the passed run in the band GitHub CI, the marker at its inner edge.
// Changed 12-24 (T-0235), owner: "the representation seems the other way around ... we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS": s6 the marker of a branch that waits after CI
//   stands at the inner edge of the band GitHub CI, further in than the run that passed, and not half way to the next ring; measured with the bands of the plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { crowdOf, dialOf, NOW, SHAPES, spokeOf } from './brn-shapes.mjs';
import { bandOf } from './brn-turned.mjs';
const D = await import('../public/branch-dial.js');

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const DIAL = read('branch-dial.css'); const KINDS = ['feature', 'docs', 'fix', 'ci', 'design', 'other']; const THEMES = ['day', 'night'];
const WEDGES = { // kind: done day, done night, ahead day, ahead night
  feature: ['.60 .21 29 / .19', '.65 .21 21 / .25', '.60 .21 29 / .05', '.65 .21 21 / .08'],
  docs: ['.83 .17 96 / .22', '.71 .16 97 / .26', '.83 .17 96 / .06', '.71 .16 97 / .08'],
  fix: ['.55 .19 300 / .19', '.68 .17 300 / .26', '.55 .19 300 / .05', '.68 .17 300 / .08'],
  ci: ['.56 .17 255 / .19', '.68 .17 252 / .26', '.56 .17 255 / .05', '.68 .17 252 / .08'],
  design: ['.63 .12 188 / .23', '.72 .12 188 / .23', '.63 .12 188 / .06', '.72 .12 188 / .07'],
  other: ['.56 .01 260 / .18', '.66 .01 260 / .22', '.56 .01 260 / .05', '.66 .01 260 / .07'],
};
// ---- colour: oklch to sRGB (CSS Color 4), mixed over the page in sRGB as a browser paints, then back to OKLab ----
const ok = (t) => { const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: ?\/ ?([\d.]+))?\)/.exec(t); assert.ok(m, `a colour: ${t}`); const [l, c, h, a] = m.slice(1).map((x) => (x === undefined ? 1 : Number(x))); return { l, c, h, a }; };
const srgb = ({ l, c, h }) => { const x = c * Math.cos(h * Math.PI / 180); const y = c * Math.sin(h * Math.PI / 180); const L = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3; const M = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3; const S = (l - 0.0894841775 * x - 1.291485548 * y) ** 3; return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S].map((v) => { const u = Math.min(1, Math.max(0, v)); return u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055; }); };
const line = (rgb) => rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255); const over = ({ a, ...top }, ground) => srgb(top).map((v, i) => v * a + ground[i] * (1 - a));
const lab = (rgb) => { const [r, g, b] = line(rgb); const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b); const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b); const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S, 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S, 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S]; };
const lum = (rgb) => { const [r, g, b] = line(rgb); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const chroma = (rgb) => Math.hypot(...lab(rgb).slice(1)); const apart = (a, b) => { const q = lab(b); return 100 * Math.hypot(...lab(a).map((v, i) => v - q[i])); };
const pair = (css, name) => { const m = new RegExp(`${name}:light-dark\\(((?:[^()]|\\([^()]*\\))*),((?:[^()]|\\([^()]*\\))*)\\)`).exec(css); assert.ok(m, `${name} has a day and a night value`); return [m[1], m[2]]; };
// The colours of the theme, day first: read from the sheets, so a change there is measured again.
const sheet = (f, name) => { const all = [...read(f).matchAll(new RegExp(`${name}:\\s*(#[\\da-f]{6})`, 'gi'))].map((m) => hex(m[1])); return [all[1], all[0]]; };
const PAGE = sheet('grid.css', '--g-pg'); const [RED, AMBER, GREEN, TEXT, PALE] = ['--status-critical', '--status-warn', '--status-good', '--text', '--text-muted'].map((k) => sheet('theme.css', k));
const each = (f) => { for (const k of KINDS) for (const i of [0, 1]) { const [done, ahead] = ['done', 'ahead'].map((p) => over(ok(pair(DIAL, `--bc-${k}-${p}`)[i]), PAGE[i])); f(`${k} ${THEMES[i]}`, i, done, ahead, k); } };

test('BRN-T46 s1 the twelve colours of the wedges, day and night', () => { for (const k of KINDS) { const [a, b] = ['done', 'ahead'].map((p) => pair(DIAL, `--bc-${k}-${p}`).map(ok)); assert.deepEqual([...a, ...b], WEDGES[k].map((t) => ok(`oklch(${t.replace(/(^|\s)\./g, '$10.')})`)), k); } });
test('BRN-T46 s2 painted: at most .055 of colour by day and .07 by night, at least .03 of it where a branch is done', () => each((what, i, done, ahead, k) => { const c = chroma(done); assert.ok(c <= [0.055, 0.07][i], `${what}: ${c.toFixed(3)} is loud`); if (k !== 'other') assert.ok(chroma(ahead) < c && c >= 0.03, `${what}: ${c.toFixed(3)} is no colour`); }));
test('BRN-T46 s2 done and ahead are two grounds, and neither is near an alarm', () => each((what, i, done, ahead) => { const d = apart(done, ahead); assert.ok(d >= 4, `${what}: done against ahead ${d.toFixed(1)}`); for (const [name, alarm] of [['red', RED], ['amber', AMBER]]) for (const g of [done, ahead]) assert.ok(apart(g, alarm[i]) >= 35, `${what}: ${apart(g, alarm[i]).toFixed(1)} from ${name}`); }));
test('BRN-T46 s2 on every wedge the line, the points and the words can be read', () => {
  const way = pair(DIAL, '--bc-line').map((t) => srgb(ok(t))); each((what, i, done, ahead) => { for (const g of [done, ahead]) for (const [name, c, least] of [['line', way, 6], ['red point', RED, 4], ['amber point', AMBER, 4.5], ['green point', GREEN, 4.5], ['word', TEXT, 10], ['pale word', PALE, 4.5]]) assert.ok(ratio(c[i], g) >= least, `${what}: ${name} ${ratio(c[i], g).toFixed(2)}`); });
});
test('BRN-T46 s3 a wedge has the hue of the sign on the tag', () => { for (const k of KINDS) for (const p of ['done', 'ahead']) { const sign = pair(DIAL, `--bc-${k}`).map(ok); pair(DIAL, `--bc-${k}-${p}`).map(ok).forEach((q, i) => assert.ok(Math.abs(q.h - sign[i].h) <= 12, `${k} ${p} ${THEMES[i]}: ${q.h} and ${sign[i].h}`)); } });
test('BRN-T46 s3 the glow under the pointer is thin', () => { assert.match(DIAL, /\.brglow\{[^}]*color-mix\(in srgb,var\(--t\) 14%,transparent\)/); });
test('BRN-T46 s4 the Stages rows: one plain ground for what is done, no category colour on a row', () => {
  const css = read('branch-lanes.css'); for (const q of pair(css, '--bl-done').map(ok)) assert.ok(q.c < 0.02, JSON.stringify(q)); assert.doesNotMatch(css, /--(part|fill|trace)\b/); assert.doesNotMatch(read('branch-lanes.js'), /--bc-[^`]*-(done|ahead)/);
});

// ---- the word of a sector ----
const wordsOf = (box) => box.querySelectorAll('.brcatword').map((t) => ({ text: t.textContent, part: t.dataset.word, sector: t.dataset.of, deg: Number(t.dataset.deg), r: Number(t.dataset.r) }));
const hits = (w, box, ids) => { const { cx, cy } = { cx: Number(box.dataset.cx), cy: Number(box.dataset.cy) }; const half = w.text.length * 6.1 / 2; return ids.flatMap((id) => spokeOf(box, id).querySelectorAll('[data-kind]')).filter((n) => { const [x, y] = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(n.getAttribute('transform')).slice(1).map(Number); const r = Math.hypot(x - cx, y - cy); const a = (Math.atan2(x - cx, cy - y) * 180 / Math.PI + 360) % 360; return Math.abs(r - w.r) < 16 && Math.abs(a - w.deg) * Math.PI / 180 * w.r < half; }); };
test('BRN-T46 s5 partWord: the whole word, the short one, none', () => {
  assert.deepEqual([D.partWord('docs', 91), D.partWord('docs', 90)], ['Docs or prune', 'Docs'], 'a part of a pixel is no reason for the short word');
  assert.deepEqual([D.partWord('feature', 690), D.partWord('docs', 480), D.partWord('docs', 92), D.partWord('docs', 60), D.partWord('docs', 30), D.partWord('ci', 38), D.partWord('ci', 20), D.partWord('fix', 55), D.partWord('fix', 45), D.partWord('other', 59), D.partWord('other', 38)], ['Feature', 'Docs or prune', 'Docs or prune', 'Docs', '', 'CI', '', 'Bug fix', 'Fix', 'Other', '']);
  assert.deepEqual(Object.keys(D.KIND_WORDS).sort(), [...KINDS].sort()); assert.deepEqual(Object.keys(D.KIND_SHORT).sort(), [...KINDS].sort());
});
const some = (n, kind = 'feature', shape = 'red', more = {}) => Array.from({ length: n }, (_, i) => ({ ...structuredClone(SHAPES()[shape]), id: `${kind}${shape}${i}`.padEnd(16, '0'), branch: `work/made-up-${kind}-${i}`, kind, ...more }));
test('BRN-T46 s5 at 1920 each category part with room says its word, never a raw id, never over a point', async () => {
  const rows = [...some(5), ...some(3, 'ci'), ...some(4, 'docs')]; const box = await dialOf(rows, { width: 1888, height: 930 }); const got = wordsOf(box); assert.deepEqual(got.map((w) => w.text).sort(), ['CI or tests', 'Docs or prune', 'Feature']);
  for (const w of got) assert.equal(hits(w, box, rows.map((r) => r.id)).length, 0, `${w.text} lies over a point`); assert.ok(got.every((w) => w.r === Number(box.dataset.r) - 22 - 12), 'near the rim when it is free there');
});
test('BRN-T46 s5 a check at the rim, where the word would stand: the word goes beside it or further in', async () => {
  const one = SHAPES().mergedLive; const rows = [one, ...some(7, 'ci')]; const box = await dialOf(rows, { width: 1888, height: 930 }); const R = Number(box.dataset.r) - 22; const lay = D.dialLayout(rows, { width: 1888, height: 930, now: NOW }); const s = lay.spokes.find((x) => x.id === one.id);
  assert.ok(hits({ text: 'Done', deg: s.angle, r: R - 12 }, box, [one.id]).length > 0, 'in the middle of the part it would lie over the check'); const mine = wordsOf(box).filter((w) => w.part === 'done'); /* T-0402, D21: its one done branch stands in the part Done */ assert.equal(mine.length, 1); assert.ok(mine[0].r < R - 40 || mine[0].deg !== s.angle, JSON.stringify(mine)); assert.equal(hits(mine[0], box, [one.id]).length, 0);
  const thin = Array.from({ length: 60 }, (_, i) => ({ ...structuredClone(SHAPES().local), id: `thin${i}`.padEnd(16, '0'), kind: i ? 'ci' : 'feature' })); assert.equal(wordsOf(await dialOf(thin, { width: 1888, height: 930 })).filter((w) => w.part === 'feature').length, 0, 'no room: no word'); /* T-0402, D21: an open row; the done row of the first lines stands in the part Done now */
});
test('BRN-T46 s5 whatever the width and the number: a word stays in its part and off the points and the ring names', async () => {
  for (const [w, h] of [[1888, 930], [1334, 620], [860, 965], [550, 654]]) for (const n of [5, 17, 49]) { const rows = crowdOf(n); const box = await dialOf(rows, { width: w, height: h }); const lay = D.dialLayout(rows, { width: w, height: h, now: NOW }); for (const q of wordsOf(box)) {
    const part = lay.sectors.find((s) => s.key === q.sector).parts.find((p) => p.kind === q.part); const half = q.text.length * 6.1 / 2 / q.r * 180 / Math.PI; assert.ok(q.deg - half >= part.from && q.deg + half <= part.to, `${w} ${n} ${q.text} leaves its part`); assert.equal(hits(q, box, lay.spokes.filter((s) => s.sector === q.sector && s.kind === q.part).map((s) => s.id)).length, 0, `${w} ${n} ${q.text}`);
    for (const t of box.querySelectorAll('.brringname')) for (const k of [-1, 0, 1]) { const a = (q.deg + k * half) * Math.PI / 180; const [x, y] = [lay.cx + Math.sin(a) * q.r, lay.cy - Math.cos(a) * q.r]; assert.ok(Math.abs(x - Number(t.getAttribute('x'))) > t.textContent.length * 3 || Math.abs(y + 4 - Number(t.getAttribute('y'))) > 9, `${q.text} over ${t.textContent}`); }
  } }
});
test('BRN-T46 s5 one project chosen: the band says the category in words, no word inside', async () => { const box = await dialOf([...some(5), ...some(5, 'docs')], { zoom: 'library' }); assert.equal(wordsOf(box).length, 0); assert.deepEqual(box.querySelectorAll('.brbandname').map((t) => t.textContent).sort(), ['Docs or prune', 'Feature']); });

// ---- the marker between two rings ----
const place = (box, n) => { const [x, y] = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(n.getAttribute('transform')).slice(1).map(Number); return Math.hypot(x - Number(box.dataset.cx), y - Number(box.dataset.cy)); };
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T46 s6 CI passed and a review is waited for: the passed run in the band GitHub CI, the triangle at its inner edge, line and ground up to it', async () => {
  const r = SHAPES().green; const box = await dialOf([r]); const R = Number(box.dataset.r) - 22; const s = spokeOf(box, r.id); const edge = 0.36 * R; /* where GitHub CI ends and Merged begins */ const now = s.querySelectorAll('[data-now]'); assert.equal(now.length, 1); assert.equal(now[0].dataset.g, 'stuck'); const at = place(box, now[0]); assert.equal(bandOf(at, R), 'ci'); assert.ok(at > edge && at - edge <= 10, `${at.toFixed(1)}, the inner edge is ${edge.toFixed(1)}`);
  const ci = s.querySelectorAll('[data-kind]').filter((n) => n.dataset.kind === 'ci' && n.dataset.lane === 'git' && !n.dataset.now); assert.equal(ci.length, 1, 'a point the pointer and the keys can reach'); assert.equal(bandOf(place(box, ci[0]), R), 'ci'); assert.ok(place(box, ci[0]) > at + 7, 'the run stands further out, clear of the marker'); assert.equal(ci[0].dataset.shape, 'passed'); assert.notEqual(ci[0].dataset.g, 'stuck');
  const lay = D.dialLayout([r], { width: 1888, height: 960, now: NOW }); assert.ok(Math.abs(lay.spokes[0].end - at) < 1.5); assert.equal(now[0].dataset.i, undefined, 'the marker is no second CI point'); assert.equal(now[0].dataset.kind, 'gate'); assert.ok(now[0].querySelector('title').textContent.length > 0, 'it says why'); assert.equal(now[0].getAttribute('role'), 'img'); assert.equal(now[0].getAttribute('aria-label'), `review: ${now[0].querySelector('title').textContent}`);
});
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T46 s6 failed, running or no CI: the marker stands in its band', async () => { const all = SHAPES(); const rows = [all.red, all.running, all.pushedOnly]; const box = await dialOf(rows); const R = Number(box.dataset.r) - 22; for (const [r, id] of [[all.red, 'ci'], [all.running, 'ci'], [all.pushedOnly, 'branch']]) assert.equal(bandOf(place(box, spokeOf(box, r.id).querySelector('[data-now]')), R), id, r.branch); });
test('BRN-T46 s6 a branch that moved: the dot travels to the marker', async () => { const r = SHAPES().green; const box = await dialOf([r], { moved: new Set([r.id]) }); const dot = box.querySelector('.brmove'); const at = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(spokeOf(box, r.id).querySelector('[data-now]').getAttribute('transform')); assert.deepEqual([dot.getAttribute('cx'), dot.getAttribute('cy')], [at[1], at[2]]); });
// Until 12-23 this asked for fixed distances (13.5 and 7.5 px), true for marks of one size. Now the marks get smaller with the circle (T-0223), so it measures from edge to edge.
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T46 s6 on a small circle the triangle does not lie over the passed run, nor on the edge of the band Merged', async () => {
  const r = SHAPES().green; for (const [w, h, more] of [[1334, 618, 0], [860, 965, 0], [768, 700, 0], [531, 665, 29]]) { // 29 more beside both windows: the smallest circle there is
    const rows = [r, ...some(more)]; const box = await dialOf(rows, { width: w, height: h }); const s = spokeOf(box, r.id); const at = place(box, s.querySelector('[data-now]')); const R = Number(box.dataset.r) - 22; const points = D.dialLayout(rows, { width: w, height: h, now: NOW }).spokes.find((x) => x.id === r.id).points; const mark = points.find((p) => p.now).size; assert.ok(mark >= 3, `${w}: a triangle of ${mark} px`);
    const ci = s.querySelectorAll('[data-kind]').find((n) => n.dataset.kind === 'ci'); assert.ok(ci, `${w}: the passed check`); const own = points.find((p) => p.kind === 'ci').size; assert.equal(bandOf(place(box, ci), R), 'ci', `${w}: the run in its band`); assert.ok(place(box, ci) - at >= own + mark, `${w}: ${place(box, ci) - at} px between marks of ${own} and ${mark}`); assert.ok(at - 0.36 * R >= mark, `${w}: ${at - 0.36 * R} px to the edge, a triangle of ${mark}`);
  }
});
