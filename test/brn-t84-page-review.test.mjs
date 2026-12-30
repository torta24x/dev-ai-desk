// BRN-T84 [sev:high] Dev Desk T-0235: what the review of the page found on the turned circle (public/branch-dial.js, branch-rings.js, branch-detail.js, branches.js, branches.css).
// Owner words (2026-12-24, verbatim): "whatever iteration happened, we should show it in detail there. As of now, it is not clear." and "I should be able to toggle see and unsee them"
// BRN-T84 s1 an older commit passed CI and the new one has a local proof: the words follow that proof, beside the name, in its label and in the window. A failure comes first; a passed one is never "not proven".
// BRN-T84 s2 a run that has the keyboard focus, or that the arrows are on, has a ring of its own part, outside the mark, in the focus colour of each theme.
// BRN-T84 s3 the bar of a push parts the commits, not the times: a later attempt of an older commit never stands on the side of the new one.
// BRN-T84 s4 a dense band is red when a failed run is only in the count of those the answer left out.
// BRN-T84 s6 the middle of a ring name never leaves its band, however many branches; up to 30 branches the five ring names are words, also when the line beside 12 o'clock is a thin one; a name lies over no line, no mark and no other name, and stands in its band.
// BRN-T84 s7 a mark that stands for many runs names its stage, in its title and in its card: two bands of one line can each have one.
// BRN-T84 s8 the focus comes back to the mark that opened the window, also when the circle beside the open window had no such mark; and a refresh does not lose it.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the chip Done (48 h) is gone and its store key done48 is not read (BWN-T8 s1, s5); the rigs of this file no longer set it, the Dial draws the complete ones at once (BWN-T9 s2). No assertion of the file changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticksOf } from '../public/branch-rings.js';
import { crowdOf, dialOf, H, NOW } from './brn-shapes.mjs';
import { attempts, bandOf, barsOf, cellOf, cellsWith, ci, cssText, geo, isTick, marksOf, pageWith, proof, SHA, withRuns } from './brn-turned.mjs';

const old = { sha8: SHA.old }; const flat = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
// Commit A passed CI; then B was pushed, with these results of its local proof.
const fell = (results, cell, more = {}) => cellsWith(withRuns('prOpen', { proof: results.map((r, i) => proof(i + 1, r)), ci: [ci(1, 'passed', { ...old, ago: 40 })] }, more), { ci: cellOf('none', 'none', 'no run'), proof: cell });
const FAILED = cellOf('failed', 'bad', 'failed A3'); const GREEN = cellOf('green', 'good'); const NONE = cellOf('older', 'info', 'older sha');
const nameOf = async (row) => { const box = await dialOf([row]); const b = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === row.id); return { say: flat(b.querySelector('.brsay')), alarm: b.querySelectorAll('.bralarm').map((x) => x.dataset.tone), label: b.getAttribute('aria-label'), now: marksOf(box, row.id).find((p) => p.now) }; };
const windowOf = async (row) => { const g = await pageWith([row]); await g.press(`b:${row.id}`); return flat(g.panel()); };

for (const [what, results, n] of [['one red run', ['failed'], 1], ['two red runs and one that goes on', ['failed', 'failed', 'running'], 2]]) test(`BRN-T84 s1 the new commit failed its local proof, ${what}: the words name it`, async () => {
  const row = fell(results, FAILED); const q = await nameOf(row); assert.equal(q.say, `Local proof: ${n} failed`); assert.deepEqual(q.alarm, ['bad']); assert.ok(q.label.includes(`Local proof: ${n} failed`), q.label); assert.doesNotMatch(q.label, /not proven/);
  const t = await windowOf(row); assert.match(t, new RegExp(`new commit ${SHA.head}: local proof failed; ${SHA.old} passed CI`)); assert.doesNotMatch(t, /not proven/);
});
test('BRN-T84 s1 the failure is known by the cell alone (its run is not in the answer): still no "not proven"', async () => { const q = await nameOf(fell([], FAILED)); assert.match(q.say, /^Local check failed/); assert.deepEqual(q.alarm, ['bad']); });
test('BRN-T84 s1 the new commit passed its local proof: beside a green mark the words say so', async () => {
  for (const results of [['passed'], ['failed', 'passed'], ['passed', 'running']]) { const row = fell(results, GREEN); const q = await nameOf(row); assert.equal(q.say, 'new commit, local proof passed', results.join()); assert.doesNotMatch(q.label, /not proven/); const t = await windowOf(row); assert.match(t, new RegExp(`new commit ${SHA.head} passed local proof; ${SHA.old} passed CI`)); assert.doesNotMatch(t, /not proven/); }
});
test('BRN-T84 s1 nothing is known of the new commit, or its proof has no end: "not proven" stays', async () => { for (const [results, cell] of [[[], NONE], [['running'], cellOf('running', 'run')], [['partial'], NONE], [['passed', 'stopped'], NONE]]) { const row = fell(results, cell); assert.equal((await nameOf(row)).say, 'new commit, not proven', results.join()); assert.match(await windowOf(row), new RegExp(`new commit ${SHA.head}, not proven; ${SHA.old} passed CI`)); } });

test('BRN-T84 s2 the ring of the focus is drawn by a part that has no stroke of its own, larger than the mark, in the focus colour', async () => {
  const css = cssText('branches.css') + cssText('branch-dial.css'); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]); const ring = rules.filter(([s]) => /\.brtickhit\b/.test(s)); const by = (re) => ring.filter(([s]) => re.test(s)).map(([, b]) => b).join(';');
  for (const re of [/:focus-visible\s*>\s*\.brtickhit/, /\[data-picked\]\s*>\s*\.brtickhit/]) { const b = by(re); assert.match(b, /stroke:var\(--focus-ring\)/, `${re}`); assert.ok(Number(/stroke-width:([\d.]+)/.exec(b)?.[1]) >= 1.5, b); const scale = Number(/transform:scale\(([\d.]+)\)/.exec(b)?.[1]); assert.ok(scale >= 1.42, `outside the corners of a square: ${scale}`); }
  const theme = cssText('theme.css'); assert.equal([...theme.matchAll(/--focus-ring:\s*#[\da-f]{6}/gi)].length, 3, 'a colour in each of the three themes');
  const row = withRuns('red', { ci: attempts(['failed', 'passed', 'failed']) }); for (const p of marksOf(await dialOf([row]), row.id).filter(isTick)) { const hit = [...p.n.children].filter((x) => /\bbrtickhit\b/.test(x.getAttribute('class') ?? '')); assert.equal(hit.length, 1); assert.ok(Number(hit[0].getAttribute('r')) >= p.half - 0.01, 'not smaller than its mark'); }
});

test('BRN-T84 s3 attempt 2 of the older commit ended after the run of the new one: the new one stands on the inner side of the bar, and is the marker', async () => {
  const runs = [ci(1, 'failed', { ...old, id: 70000000000, of: 2, ago: 12 }), ci(1, 'failed', { ago: 10 }), ci(2, 'passed', { ...old, id: 70000000000, ago: 9.5 })]; const row = cellsWith(withRuns('red', { ci: runs }), { proof: GREEN, ci: cellOf('red', 'bad') }); const box = await dialOf([row]); const own = marksOf(box, row.id).filter((p) => p.node === 'ci' && isTick(p)); assert.equal(own.length, 3); const [bar] = barsOf(box, row.id); assert.ok(bar, 'a bar');
  for (const p of own) assert.equal(p.r < bar, p.run === runs[1].key, `${p.run} at ${p.r.toFixed(0)}, the bar at ${bar.toFixed(0)}`); assert.equal(own.find((p) => p.now)?.run, runs[1].key, 'the run of the commit is where the branch stands'); assert.deepEqual(own.filter((p) => p.r > bar).sort((a, b) => a.r - b.r).map((p) => p.run), [runs[2].key, runs[0].key], 'the older ones keep their order');
});
test('BRN-T84 s3 however the runs lie in time, none of this commit is outside one of an older commit', () => { for (let bits = 1; bits < 63; bits++) { const runs = Array.from({ length: 6 }, (_, i) => ({ key: `${i}`, head: Boolean(bits >> i & 1), result: 'passed' })); const { marks, bar } = ticksOf('ci', runs, { R: 424, span: 1 }); for (const m of marks) assert.equal(m.r > bar, m.old, `${bits}: ${m.r} and the bar ${bar}`); } });

const dense = (runs, more) => ticksOf('ci', runs, { R: 424, span: 0.02, more }); const ok = Array.from({ length: 12 }, (_, i) => ({ key: `${i}`, head: true, result: 'passed' }));
test('BRN-T84 s4 a dense band: the failed run stands only in the count of the ones left out', () => { const d = dense(ok, { n: 1, bad: 1 }); assert.equal(d.dense, true); assert.deepEqual(d.marks.map((m) => [m.shape, Boolean(m.fold)]), [['passed', true], ['failed', true]], 'the newest, and a red square that opens the list too'); assert.ok(d.marks[1].r > d.marks[0].r); assert.equal(dense(ok, { n: 3, bad: 0 }).marks.length, 1, 'nothing failed, no red'); assert.equal(dense([{ ...ok[0], result: 'failed' }, ...ok.slice(1)], { n: 1, bad: 1 }).marks.length, 2, 'never more than two'); });
test('BRN-T84 s4 in a drawing of 90 branches the red square says how many', async () => {
  const rows = Array.from({ length: 90 }, (_, i) => withRuns(i % 5 ? 'red' : 'mergedNotLive', { ci: attempts(Array(12).fill('passed')), more: { ci: 1 }, moreBad: { ci: 1 } }, { branch: `work/slice-${i}`, kind: 'feature' })); const box = await dialOf(rows); const own = marksOf(box, rows[0].id).filter((p) => p.node === 'ci' && isTick(p)); assert.equal(own.length, 2, 'the band is dense'); const red = own.find((p) => p.shape === 'failed'); assert.ok(red, own.map((p) => p.shape).join()); assert.equal(red.fold, 'ci'); assert.equal(red.title, 'GitHub CI: 13 runs, 1 failed. Open the list.');
});


// ---- the ring names ----
const NAMES = ['1 Feature branch', '2 Local proof', '3 GitHub CI', '4 Merged', '5 Deployed']; const waits = (i, more = {}) => withRuns('mergedNotLive', { ci: [ci(1, 'passed')] }, { branch: `feature/2026-12-23-bell-rope-length-${i}`, kind: 'feature', ...more });
// The first line, and in the second form the last one too, is thin; the others are busy, so the thin one stands close to 12 o'clock.
const close = (n, both) => { const rows = Array.from({ length: n - (both ? 2 : 1) }, (_, i) => withRuns('red', { proof: [proof(1, 'passed')], ci: attempts(['failed', 'failed']) }, { branch: `work/slice-${i}`, kind: 'feature', movedAt: NOW - (i + 2) * H })); return [waits(0, { doneAt: NOW - 1000 }), ...rows, ...(both ? [waits(1, { doneAt: NOW - 90 * 24 * H })] : [])]; };
const names = (box) => box.querySelectorAll('.brringname').map((t) => { const text = t.textContent.trim(); const half = text.length * 6.1 / 2; const x = Number(t.getAttribute('x')); const y = Number(t.getAttribute('y')) - 4; return { text, ring: t.dataset.ring, x, y, l: x - half, r: x + half, t: y - 5.5, b: y + 5.5 }; });
for (const [w, h] of [[1888, 944], [1888, 960], [1334, 648]]) for (const both of [false, true]) test(`BRN-T84 s6 ${w} x ${h}, ${both ? 'a thin line on both sides' : 'a thin first line'}: 5 to 30 branches show five words, over nothing`, async () => {
  for (const n of [5, 12, 20, 24, 26, 28, 30]) {
    const rows = close(n, both); const box = await dialOf(rows, { width: w, height: h }); const { cx, cy, R } = geo(box); const list = names(box); assert.deepEqual(list.map((q) => q.text), NAMES, `${n} branches`); const marks = marksOf(box);
    for (const [i, q] of list.entries()) { if (q.ring === 'live') continue; assert.equal(bandOf(cy - q.y, R), q.ring, `${n}: ${q.text} stands in its band`); for (const p of marks) assert.ok(p.x + p.half <= q.l || p.x - p.half >= q.r || p.y + p.half <= q.t || p.y - p.half >= q.b, `${n}: ${q.text} over a mark`); for (const r of rows) for (const f of ['.brway', '.brahead']) for (const l of box.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === r.id).querySelectorAll(f)) { const [x0, y0, x1, y1] = l.getAttribute('d').match(/-?[\d.]+/g).map(Number); if (/C/.test(l.getAttribute('d'))) continue; for (let t = 0; t <= 1; t += 0.005) { const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; assert.ok(!(x > q.l && x < q.r && y > q.t && y < q.b), `${n}: ${q.text} over a line`); } } for (const o of list.slice(i + 1)) assert.ok(q.r <= o.l || o.r <= q.l || q.b <= o.t || o.b <= q.t, `${n}: ${q.text} over ${o.text}`); }
    assert.ok(Math.abs(list[0].x - cx) < 1, 'the first word stands at 12 o\'clock');
  }
});
test('BRN-T84 s7 the title of a clubbed mark says its stage', async () => {
  const many = (f, n) => Array.from({ length: n }, (_, i) => f(i + 1, i % 4 ? 'passed' : 'failed')); const row = cellsWith(withRuns('red', { proof: many(proof, 9), ci: many((n, r) => ci(n, r, { of: 12 }), 12) }), { proof: GREEN }); const box = await dialOf([row]); const fold = (k) => marksOf(box, row.id).find((p) => p.fold === k); assert.equal(fold('ci').title, 'GitHub CI: 12 runs, 3 failed. Open the list.'); assert.equal(fold('proof').title, 'Local proof: 9 runs, 3 failed. Open the list.');
  const g = await pageWith([row]); for (const [k, want] of [['ci', 'GitHub CI: 12 runs, 3 failed. Open the list.'], ['proof', 'Local proof: 9 runs, 3 failed. Open the list.']]) assert.equal(g.root.querySelectorAll('[data-fold]').find((x) => x.dataset.fold === k).getAttribute('aria-label'), want);
});

for (const [w, h] of [[1888, 944], [1888, 960], [1334, 648]]) test(`BRN-T84 s6 ${w} x ${h}: with 31 to 50 branches a name or its number, always in its own band`, async () => {
  let words = 0; for (const rowsOf of [(n) => close(n, false), (n) => close(n, true), crowdOf]) for (let n = 31; n <= 50; n++) { const box = await dialOf(rowsOf(n), { width: w, height: h }); const { cx, cy, R } = geo(box); for (const [i, q] of names(box).entries()) { assert.ok([NAMES[i], String(i + 1)].includes(q.text), q.text); if (q.ring === 'live') continue; const [r, half] = [cy - q.y, 6]; const [out, inn] = { branch: [1, 0.86], proof: [0.86, 0.62], ci: [0.62, 0.36], merged: [0.36, 0.2] }[q.ring].map((k) => k * R); assert.ok(r <= out - half + 0.1 && r >= inn + half - 0.1, `${n}: ${q.text} at ${(r / R).toFixed(3)} R, its band is ${(out / R).toFixed(2)} to ${(inn / R).toFixed(2)}`); assert.ok(Math.abs(q.x - cx) <= (q.text.length > 1 ? 30 : 48), `${n}: ${q.text} is ${(q.x - cx).toFixed(0)} px aside`); if (q.text.length > 1) words++; } }
  assert.ok(words > 80, `${words} words`);
});

// 90 branches; the first is done. At 1888 px its CI band is dense and has one mark for all nine runs; beside the open window, at 1440 px, the drawing is larger and has each run.
const NINE = ['failed', 'failed', 'passed', 'failed', 'passed', 'failed', 'passed', 'failed', 'passed']; const ninety = () => Array.from({ length: 90 }, (_, i) => withRuns(i % 6 ? 'red' : 'mergedLive', { ci: attempts(NINE) }, { branch: `work/slice-${i}-of-a-longer-piece-of-work`, kind: 'feature' }));
const beside = (n) => { if (n.dataset?.testid !== 'scrollport') return null; const width = n.ownerDocument.querySelectorAll('[role="dialog"]').length ? 1442 : 1890; return { left: 0, top: 0, right: width, bottom: 945, width, height: 945 }; };
const mark = (g, id, k) => g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id)?.querySelectorAll('[data-fold]').find((x) => x.dataset.fold === k) ?? null; const key = async (g, n, k) => { await g.document.fire(n, 'keydown', { key: k }); await g.wait(40); };
test('BRN-T84 s8 Enter on a clubbed mark, Esc: the focus is back on it, though the circle beside the window had none', async () => {
  const rows = ninety(); const g = await pageWith(rows, { rects: beside }); const n = mark(g, rows[0].id, 'ci'); assert.ok(n, 'the mark that stands for all runs'); n.focus(); await key(g, n, 'Enter'); assert.ok(g.panel(), 'open'); assert.equal(mark(g, rows[0].id, 'ci'), null, 'beside the window each run has its mark'); await key(g, g.document.activeElement, 'Escape'); await g.gone(); await g.wait(60);
  assert.ok(mark(g, rows[0].id, 'ci')); assert.ok(g.document.activeElement === mark(g, rows[0].id, 'ci'), `the focus is on ${g.document.activeElement?.dataset?.key}`);
});
test('BRN-T84 s8 who moved on to another name while the window closed keeps it', async () => {
  const rows = ninety(); const g = await pageWith(rows, { rects: beside }); const n = mark(g, rows[0].id, 'ci'); n.focus(); await key(g, n, 'Enter'); const shut = g.document.fire(g.document.activeElement, 'keydown', { key: 'Escape' }); g.name(rows[4].id).focus(); await shut; await g.gone(); await g.wait(60); assert.equal(g.document.activeElement?.dataset.row, rows[4].id);
});
test('BRN-T84 s8 a refresh takes the mark away that has the focus: it goes to the name of its branch, not to nothing', async () => {
  const row = withRuns('red', { ci: attempts(Array(12).fill('failed')) }); const g = await pageWith([row]); const n = mark(g, row.id, 'ci'); assert.ok(n); n.focus(); g.view = structuredClone(g.view); for (const r of g.view.repos.flatMap((p) => p.rows)) r.runs.ci = r.runs.ci.slice(-2); await g.tick(); assert.equal(mark(g, row.id, 'ci'), null); assert.equal(g.document.activeElement?.dataset.row, row.id);
});
