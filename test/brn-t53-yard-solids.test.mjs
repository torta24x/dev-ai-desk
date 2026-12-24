// BRN-T53 [sev:med] Dev Desk T-0208, 3D view: the solids of the rail yard (public/branch-yard-solids.js).
// Owner words (2026-12-22 17:25, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"
// Owner words (2026-12-22 17:27, verbatim): "use more meuted color for backround"
// BRN-T53 s1 one camera: a box stands where the formula says, front = shade 2, right side = shade 0. s2 a solid has the parts of the kit in the order of the kit.
// BRN-T53 s3 the painter's order in a row. s4 30 rows: at most 1000 SVG elements (900 in the plan; the lead, 12-23), equal parts drawn once, rows alternate the two tops. s5 the lamp has its own shape and stands with its gate where the plan says.
// BRN-T53 s6 the base branch: two rails, end plates and the word "Base", nothing else. s7 early, skipped, unread, closed. s8 nothing reaches the step behind. s9 no innerHTML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { EVERY_NOW, NOW, yardKinds, yardRows } from './brn-yard-rows.mjs';
import * as k from '../public/anatomy-iso-kit.mjs';
import { yardLayout } from '../public/branch-yard-plan.js';
import { ob, yardParts } from '../public/branch-yard-solids.js';

const nums = (d) => [...String(d).matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]); const near = (a, b, why) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.06, `${why}: ${a} and ${b}`));
const say = (x, d, z) => [x + 0.40 * d, -0.342 * d - 0.940 * z];
const cls = (n) => n.getAttribute('class') ?? ''; const all = (n) => [n, ...n.kids.filter((q) => q.tagName !== '#TEXT' && q.tagName !== '#text').flatMap(all)];
const yard = (rows, now = NOW, width = 1886) => { const document = makeDocument(); const lay = yardLayout(rows, { width, height: 900, now }); const parts = yardParts(document, lay); return { document, lay, parts, tracks: lay.platforms.flatMap((p) => p.tracks.map((t) => [p, t])) }; };
const one = (find) => { const { rows } = yardKinds(); for (const r of rows) { const y = yard([r], EVERY_NOW); const hit = y.tracks.find(([, t]) => find(t.state)); if (hit) return { ...y, p: hit[0], t: hit[1] }; } throw new Error('no such row'); };
const ref = (parts, use) => { const g = parts.defs.kids.find((q) => q.getAttribute('id') === use.getAttribute('href').slice(1)); assert.ok(g, `${use.getAttribute('href')} is drawn`); return g; };
const uses = (g) => all(g).filter((q) => q.tagName === 'use'); const has = (parts, g, name) => uses(g).flatMap((u) => all(ref(parts, u))).concat(all(g)).filter((q) => cls(q).split(' ').includes(name));

test('BRN-T53 s1 a point stands where the formula of the camera says', () => { for (const p of [[0, 0, 0], [100, 64, 0], [30, 14, 25], [-8, 0, -19]]) near(ob.at(...p), say(...p), p.join()); });
test('BRN-T53 s1 a box has its corners there, the front in shade 2 and the right side in shade 0', () => {
  const s = ob.box(10, 70, 14, 46, 6, 18); assert.deepEqual(s.shades.map(Boolean), [true, false, true, false]);
  const corners = (d, list, why) => { const got = nums(d); assert.equal(got.length, 4, why); for (const c of list) { const w = say(...c); assert.ok(got.some((g) => Math.hypot(g[0] - w[0], g[1] - w[1]) < 0.12), `${why}: ${c}`); } };
  corners(s.shades[2], [[10, 14, 6], [70, 14, 6], [70, 14, 24], [10, 14, 24]], 'front'); corners(s.shades[0], [[70, 14, 6], [70, 46, 6], [70, 46, 24], [70, 14, 24]], 'right side'); corners(s.top, [[10, 14, 24], [70, 14, 24], [70, 46, 24], [10, 46, 24]], 'top');
});
test('BRN-T53 s1 rounded upright edges and posts show all four tones', () => { assert.ok(ob.box(0, 60, 14, 46, 6, 18, { r: 3 }).shades.every(Boolean)); assert.ok(ob.post(0, 4, 1.6, 0, 10, 16).shades.filter(Boolean).length >= 3); });
test('BRN-T53 s2 the parts of a solid stand in the order of the kit', () => {
  const { parts } = yard(yardRows(5)); const order = (t) => [...t.matchAll(/<path class="([^"]+)"/g)].map((m) => m[1]);
  for (const s of [ob.box(0, 60, 14, 46, 6, 18), ob.box(0, 60, 14, 46, 6, 18, { r: 3, bevel: 1 }), ob.post(0, 0, 3, 0, 5)]) { const g = parts.solid(s); assert.deepEqual(g.kids.map(cls), order(k.solidSvg(s))); assert.equal(cls(g), 'iso-solid'); assert.deepEqual(g.kids.filter((q) => cls(q) === 'iso-shade').map((q) => q.dataset.shade), s.shades.flatMap((d, i) => (d ? [String(i)] : []))); }
});
test('BRN-T53 s3 on a step: the step, the lines of the stations, the track; beam after sleepers, buffer stop last', () => {
  const { parts, tracks } = yard(yardRows(19)); const g = parts.step(...tracks[0]); assert.deepEqual(uses(g).slice(0, 3).map((u) => u.getAttribute('href').replace(/^#by-([a-z]+).*/, '$1')), ['step', 'lines', 'track']);
  const step = ref(parts, uses(g)[0]).kids; assert.equal(step[0].dataset.mat, 'step0'); assert.ok(step.findIndex((q) => cls(q) === 'byhall') > 0);
  const track = ref(parts, uses(g)[2]).kids; const at = (f) => track.findIndex(f); const sleep = at((q) => cls(q) === 'bysleep'); const beam = at((q) => q.dataset.mat === 'iron'); const stop = at((q) => q.dataset.mat === 'light'); assert.ok(sleep >= 0 && sleep < beam && beam < stop, `${sleep} ${beam} ${stop}`);
});
test('BRN-T53 s3 a carriage: wheels, underframe, body, roof; its number on it; at x 0', () => {
  const { parts, tracks } = yard(yardRows(19)); const [, t] = tracks[2]; const g = parts.carriage(t); assert.equal(g.getAttribute('transform'), null); const car = ref(parts, uses(g)[0]).kids;
  const i = ['bywheel', 'dark', 'car', 'roof'].map((w) => car.findIndex((q) => cls(q).split(' ')[0] === w || q.dataset.mat === w)); assert.ok(i.every((v, n) => v >= 0 && (!n || v > i[n - 1])), i.join()); assert.equal(g.querySelector('.byn').textContent, String(t.n));
});
test('BRN-T53 s4 30 rows take at most 1000 elements, and equal parts are drawn once', () => {
  const { parts, lay } = yard(yardRows(30)); const out = [parts.defs]; let rows = 0; for (const p of lay.platforms) p.tracks.forEach((t, i) => { rows++; out.push(parts.step(p, t), i ? null : parts.head(p), parts.carriage(t), parts.signal(t), parts.hit(t)); });
  const n = out.filter(Boolean).flatMap(all).length + rows; assert.equal(rows, 30); assert.ok(n <= 1000, `${n} elements`); const ids = parts.defs.kids.map((q) => q.getAttribute('id')); assert.equal(new Set(ids).size, ids.length); assert.equal(ids.filter((q) => q === 'by-car').length, 1);
});
test('BRN-T53 s4 odd and even rows have two tops', () => { const { parts, tracks } = yard(yardRows(5)); assert.deepEqual(tracks.slice(0, 3).map((t) => uses(parts.step(...t))[0].getAttribute('href')), ['#by-step0', '#by-step1', '#by-step0']); });
test('BRN-T53 s1 a board says how many stand there, from one on; at none it says its name alone', () => {
  const { parts, lay, tracks } = yard(yardRows(19)); let one = 0; let none = 0; for (const p of new Set(tracks.map(([q]) => q))) for (const b of [...parts.head(p).querySelectorAll('.byboard')]) { const n = p.here[b.dataset.station] ?? 0; const name = lay.stations.find((s) => s.id === b.dataset.station).name; assert.equal(b.querySelector('text').textContent.replace(/\s+/g, ' '), n ? `${name} ${n}` : name); assert.equal('here' in b.dataset, n > 0); if (n === 1) one++; if (!n) none++; } assert.ok(one > 0 && none > 0);
});
test('BRN-T53 s5 gate and lamp stand where the plan says; no gate, no gate drawn', () => {
  const { parts, tracks } = yard(yardRows(19)); let gates = 0; for (const [, t] of tracks) { const g = parts.signal(t); if (!t.state.gate && !t.state.lamp) { assert.ok(!g); continue; } const x = (name) => uses(g).find((u) => u.getAttribute('href').startsWith(`#by-${name}`))?.getAttribute('transform') ?? null; assert.equal(x('gate'), t.state.gate ? `translate(${t.px.gate} 0)` : null); assert.equal(x('lamp'), `translate(${t.px.lamp} 0)`); gates += t.state.gate ? 1 : 0; } assert.ok(gates > 10);
});
test('BRN-T53 s5 six lamps, six shapes', () => { const d = ['red', 'amber', 'green', 'ring', 'off', 'ask'].map((lamp) => { const { parts, t } = one((s) => s.lamp === lamp); const g = parts.signal(t); const lens = has(parts, g, 'bylens'); assert.equal(lens.length, 1); assert.equal(lens[0].dataset.lamp, lamp); return `${lens[0].getAttribute('d')} ${has(parts, g, 'byglyph')[0]?.getAttribute('d') ?? ''}`; }); assert.equal(new Set(d).size, 6); });
test('BRN-T53 s6 the base branch says Base: two rails from end to end, no beam, no sleeper, no carriage', () => {
  const { parts, p, t, lay } = one((s) => s.base); const g = parts.step(p, t); assert.ok(!parts.carriage(t)); assert.ok(!parts.signal(t)); // never assert.equal on a node: its message takes gigabytes
  assert.equal(has(parts, g, 'bysleep').length + has(parts, g, 'byahead').length, 0); assert.equal(uses(g).flatMap((u) => all(ref(parts, u))).filter((q) => q.dataset.mat === 'iron').length, 0);
  const rail = has(parts, g, 'byrail'); assert.equal(rail.length, 1); assert.equal(rail[0].dataset.tone, 'hi'); assert.equal(nums(rail[0].getAttribute('d')).length, 4); assert.ok(nums(rail[0].getAttribute('d')).some(([x]) => x > lay.L)); assert.equal(g.querySelector('.byplate').textContent, 'Base');
});
test('BRN-T53 s7 early has its piece of beam, unread its "?", skipped a gap, closed a second buffer stop and nothing after it', () => {
  const early = one((s) => s.marks.some((q) => q.kind === 'early')); const e = early.t.state.marks.find((q) => q.kind === 'early'); assert.ok(uses(early.parts.step(early.p, early.t)).some((u) => u.getAttribute('href') === '#by-early' && u.getAttribute('transform') === `translate(${Math.round(early.lay.L * e.x)} 0)`));
  const unread = one((s) => s.marks.some((q) => q.kind === 'unread')); assert.equal(has(unread.parts, unread.parts.step(unread.p, unread.t), 'byask')[0].textContent, '?');
  const beams = ({ parts, p, t }) => ref(parts, uses(parts.step(p, t))[2]).kids.filter((q) => q.dataset.mat === 'iron').length; const skipped = one((s) => s.marks.some((q) => q.kind === 'skipped' && q.x < s.laid)); assert.ok(beams(skipped) > 1);
  const closed = one((s) => s.ends); const track = ref(closed.parts, uses(closed.parts.step(closed.p, closed.t))[2]).kids; assert.equal(track.filter((q) => q.dataset.mat === 'light').length, 2); const ahead = closed.parts.step(closed.p, closed.t).querySelector('.byahead'); assert.ok(nums(ahead?.getAttribute('d')).every(([x]) => x <= closed.t.px.end + 0.4 * 44 + 0.1));
});
test('BRN-T53 s8 nothing on a step reaches the front edge of the step behind', () => {
  const { parts, lay, tracks } = yard(yardRows(30)); for (const [p, t] of tracks) for (const g of [parts.step(p, t), parts.carriage(t), parts.signal(t)].filter(Boolean)) for (const u of uses(g)) for (const q of all(ref(parts, u))) if (!['bylens', 'byglyph'].includes(cls(q)) && q.getAttribute('d')) for (const [, y] of nums(q.getAttribute('d'))) assert.ok(y > 0.4 - lay.step.pitch, `${u.getAttribute('href')} ${cls(q)}: ${y}`);
});
test('BRN-T53 s8 the band for the mouse is the band of the label', () => { const { parts, tracks } = yard(yardRows(19)); for (const [, t] of tracks) { const h = parts.hit(t); assert.ok(Math.abs(t.origin[1] + Number(h.getAttribute('y')) - t.label.top) < 0.02); assert.ok(Math.abs(Number(h.getAttribute('height')) - t.label.height) < 0.02); } });
test('BRN-T53 s8 the word is free of the ground marks', () => { const { parts, tracks } = yard(yardRows(19)); let n = 0; for (const [p, t] of tracks) { const w = parts.word(t); assert.equal(Boolean(w), Boolean(t.state.word)); if (!w) continue; n++; const d = has(parts, parts.step(p, t), 'byahead')[0].getAttribute('d'); const first = Math.min(...nums(d).map(([x]) => x)); assert.ok(first > w.left - t.origin[0] + t.state.word.length * 6, `${t.state.word}: ${first}`); } assert.ok(n > 5); });
test('BRN-T53 s9 text goes in as text', () => assert.doesNotMatch(readFileSync(new URL('../public/branch-yard-solids.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|outerHTML/));
