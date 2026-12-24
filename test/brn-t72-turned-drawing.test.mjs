// BRN-T72 [sev:high] Dev Desk T-0235: what the turned dial looks like and says (public/branch-dial.js, branch-dial.css, branch-rings.js, branch-progress.js).
// Owner words (2026-12-24, verbatim): "the representation seems the other way around. ... And whatever iteration happened, we should show it in detail there. As of now, it is not clear. ... once the branch is completed, it should be green"
// BRN-T72 s1 the nine marks of the plan (the fold in its two forms, the bar of a push for an older commit): every mark has its name (data-shape), every pair differs in what is drawn with every ink made black, so never by colour alone; the colours; the titles.
// BRN-T72 s2 the agreed colours did not move: every colour of branch-dial.css and the status colours of the theme are literals, taken once from cbcd13b (no git here).
// BRN-T72 s3 the ring names, the key line, nothing says "further out"; the centre says Deployed, never AWS. s4 whole names, no HTML from text.
// BRN-T72 s5 a complete branch is green from the rim to the centre, and only a complete one. s6 all five ring words at 1888 x 960 with 30 branches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/branch-progress.js';
import { crowdOf, dialOf, SHAPES, spokeOf } from './brn-shapes.mjs';
import { attempts, cellOf, cellsWith, ci, colourOf, cssText, differ, discOf, geo, isTick, marksOf, paint, pictureOf, proof, SHA, spanOf, when, withRuns } from './brn-turned.mjs';

const green = cellOf('green', 'good'); const RESULTS = ['passed', 'failed', 'running', 'partial', 'stopped', 'unread'];
// The nine marks: { name: mark }. Each stands behind a newer run, so it is a plain tick and not the marker. small: in a full band, where a tick has its least size; else with much room.
// Lead ruling after the first look (12-24, 18:10): marks grow with the room, so every pair is compared in both sizes.
const kept = new Map(); async function marks(small = false) {
  if (kept.has(small)) return kept.get(small); const out = {}; const later = (kind) => Array.from({ length: !small ? 1 : kind === 'ci' ? 9 : 6 }, (_, i) => (kind === 'ci' ? ci(i + 2, 'passed') : proof(i + 2, 'passed'))); for (const kind of ['ci', 'proof']) for (const result of RESULTS) { if (result === 'partial' && kind === 'ci') continue; const mine = kind === 'ci' ? ci(1, result, { of: 2 }) : proof(1, result); const r = withRuns(kind === 'ci' ? 'red' : 'local', { [kind]: [mine, ...later(kind)] }); const m = marksOf(await dialOf([r]), r.id).find((p) => p.run === mine.key); assert.ok(m, `a tick for ${mine.key}, ${result}`); if (kind === 'ci' || !(result in out)) out[result] = m; }
  const bare = withRuns('red', { ci: [ci(1, 'failed')] }); const none = cellsWith(bare, { proof: cellOf('none', 'none') }); out.norun = marksOf(await dialOf([none]), none.id).find((p) => p.node === 'proof'); assert.ok(out.norun, 'a mark for "no run found"');
  for (const [name, first] of [['fold', 'passed'], ['foldBad', 'failed']]) { const r = withRuns('red', { ci: attempts([first, ...Array(11).fill('passed')]) }); out[name] = marksOf(await dialOf([r]), r.id).find((p) => p.fold === 'ci'); assert.ok(out[name], `the ${name}`); }
  kept.set(small, out); return out;
}
test('BRN-T72 s1 nine marks, each with its own name', async () => { const all = await marks(); const { foldBad, ...one } = all; const r = withRuns('red', { ci: [ci(1, 'failed', { id: 70000000000, sha8: SHA.old, ago: 9 }), ci(1, 'failed')] }); const box = await dialOf([r]); const ticks = marksOf(box, r.id).map((p) => p.n); const bar = spokeOf(box, r.id).querySelectorAll('[data-shape]').find((n) => !ticks.some((t) => t.contains(n)));
  assert.ok(bar, 'the bar of the push has a name'); assert.equal(foldBad.shape, one.fold.shape, 'one mark in two forms'); for (const [k, m] of Object.entries(all)) assert.ok(m.shape, `${k}: no data-shape`); const names = [...Object.values(one).map((m) => m.shape), bar.dataset.shape]; assert.equal(new Set(names).size, 9, names.join()); });
for (const small of [false, true]) test(`BRN-T72 s1 every pair of the nine is told apart with every colour made black, ${small ? 'in a full band' : 'with room'}`, async () => {
  const all = Object.entries(await marks(small)).map(([k, m]) => [k, pictureOf(m.n), m]); const bad = []; for (const [k, , m] of all) assert.ok(m.half > 1.5, `${k}: half of it is ${m.half}`); for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) { const d = differ(all[i][1], all[j][1]); if (d < 0.02) bad.push(`${all[i][0]} and ${all[j][0]}: ${(d * 100).toFixed(0)}% of the ink differs`); } assert.deepEqual(bad, []);
});
test('BRN-T72 s1 with room every mark is large enough to be read: also "no run found" and "partial" are no dots', async () => {
  const all = await marks(); for (const k of [...RESULTS, 'norun']) assert.ok(all[k].half >= 5 && all[k].half <= 5.7, `${k}: half of it is ${all[k].half.toFixed(1)}`); const tight = await marks(true); for (const k of RESULTS) assert.ok(tight[k].half >= 2.9 && tight[k].half <= 4, `${k} in a full band: ${tight[k].half.toFixed(1)}`);
});
test('BRN-T72 s1 the marks are drawn as nodes of their own, no shared part that a style rule cannot reach', async () => { for (const [k, m] of Object.entries(await marks())) { assert.equal(m.n.querySelectorAll('use').length, 0, k); assert.ok(['circle', 'rect', 'path'].some((t) => m.n.querySelectorAll(t).length || m.n.tagName === t), `${k}: nothing is drawn`); } });
test('BRN-T72 s1 the colours: green, red and the brand; what is no result has none of them', async () => {
  const all = await marks(); const of = (k) => colourOf(all[k].n); assert.deepEqual([of('passed'), of('failed'), of('running'), of('foldBad')].map((c) => c.filter((x) => /status|brand/.test(x))), [['--status-good'], ['--status-critical'], ['--brand'], ['--status-critical']]); for (const k of ['partial', 'stopped', 'unread', 'norun', 'fold']) assert.ok(!of(k).some((c) => /--status-|--brand/.test(c)), `${k} is ${of(k)}`);
});
test('BRN-T72 s1 the marker of a run keeps the shape of its result', async () => { const all = await marks(); for (const [result, shape] of [['failed', 'red'], ['running', 'running']]) { const r = withRuns(shape, { ci: [ci(1, result)] }); const m = marksOf(await dialOf([r]), r.id).find((p) => p.now); assert.equal(m.shape, all[result].shape, result); assert.equal(m.run, r.runs.ci[0].key); } });
test('BRN-T72 s1 a run of an older commit has the mark of its result, smaller', async () => { const all = await marks(); for (const result of ['passed', 'failed']) { const old = ci(1, result, { id: 70000000000, sha8: SHA.old, ago: 9 }); const r = withRuns('red', { ci: [old, ci(1, 'failed')] }); const m = marksOf(await dialOf([r]), r.id).find((p) => p.run === old.key); assert.equal(m.shape, all[result].shape); assert.ok(m.half < all[result].half - 0.4, `${m.half} beside ${all[result].half}`); } });
const WORD = { passed: 'passed', failed: 'failed', running: 'running', stopped: 'stopped', partial: 'partial', unread: 'not read' };
const titled = async (r, key) => { const m = marksOf(await dialOf([r]), r.id).find((p) => p.run === key); assert.ok(m, key); return m.title; };
for (const result of ['passed', 'failed', 'running', 'stopped']) test(`BRN-T72 s1 the title of a CI run that is ${result}`, async () => { const mine = ci(2, result, { of: 3 }); const r = withRuns('red', { ci: [ci(1, 'failed', { of: 3 }), mine, ci(3, 'passed')] }); assert.equal(await titled(r, mine.key), `CI attempt 2 of 3: ${WORD[result]}, ${when(mine.at)}`); });
test('BRN-T72 s1 the title of an attempt that was not read has no made-up time', async () => { const mine = ci(1, 'unread', { of: 2 }); const r = withRuns('red', { ci: [mine, ci(2, 'failed')] }); assert.equal(await titled(r, mine.key), 'CI attempt 1 of 2: not read'); });
for (const result of ['passed', 'failed', 'stopped', 'partial']) test(`BRN-T72 s1 the title of a local proof that is ${result}`, async () => { const mine = proof(1, result); const r = withRuns('local', { proof: [mine, proof(2, 'passed')] }); const t = await titled(r, mine.key); const start = `Local proof: ${WORD[result]}, ${when(mine.at)}`; if (result === 'partial') assert.match(t, new RegExp(`^${start}(, missing \\d+ parts)?$`)); else assert.equal(t, start); });
test('BRN-T72 s1 the title of an older commit, of a band without a run and of a fold', async () => {
  const old = ci(1, 'passed', { id: 70000000000, sha8: SHA.old, ago: 9 }); const r = cellsWith(withRuns('red', { ci: [old, ci(1, 'failed')] }), { proof: cellOf('none', 'none') }); assert.equal(await titled(r, old.key), `CI attempt 1 of 1: passed, ${when(old.at)}, older commit ${SHA.old}`); const p = proof(1, 'failed', { sha8: SHA.old, ago: 30 }); const q = withRuns('local', { proof: [p, proof(1, 'passed')] }); assert.equal(await titled(q, p.key), `Local proof: failed, ${when(p.at)}, older commit ${SHA.old}`);
  const all = await marks(); assert.equal(all.norun.title, 'Local proof: no run found'); assert.equal(all.fold.title, 'GitHub CI: 12 runs, 0 failed. Open the list.'); assert.equal(all.foldBad.title, 'GitHub CI: 12 runs, 1 failed. Open the list.'); /* 12-24, before the go-live: the title names its stage, a line can have a clubbed mark in two bands */
});

const COLOURS = {
  '--bc-feature': 'light-dark(oklch(.56 .22 22),oklch(.70 .20 18))',
  '--bc-docs': 'light-dark(oklch(.80 .17 98),oklch(.86 .16 100))',
  '--bc-fix': 'light-dark(oklch(.52 .20 300),oklch(.72 .16 300))',
  '--bc-ci': 'light-dark(oklch(.55 .17 255),oklch(.74 .13 250))',
  '--bc-design': 'light-dark(oklch(.60 .11 190),oklch(.80 .11 185))',
  '--bc-other': 'light-dark(oklch(.58 .01 260),oklch(.70 .01 260))',
  '--bc-docs-ink': 'light-dark(oklch(.56 .12 92),transparent)',
  '--bc-line': 'light-dark(oklch(.42 .01 260),oklch(.86 .01 260))',
  '--bc-ring': 'light-dark(oklch(.42 .01 260 / .28),oklch(.86 .01 260 / .24))',
  '--bc-mesh': 'light-dark(oklch(.25 .01 260 / .1),transparent)',
  '--bc-feature-done': 'light-dark(oklch(.60 .21 29 / .19),oklch(.65 .21 21 / .25))',
  '--bc-feature-ahead': 'light-dark(oklch(.60 .21 29 / .05),oklch(.65 .21 21 / .08))',
  '--bc-docs-done': 'light-dark(oklch(.83 .17 96 / .22),oklch(.71 .16 97 / .26))',
  '--bc-docs-ahead': 'light-dark(oklch(.83 .17 96 / .06),oklch(.71 .16 97 / .08))',
  '--bc-fix-done': 'light-dark(oklch(.55 .19 300 / .19),oklch(.68 .17 300 / .26))',
  '--bc-fix-ahead': 'light-dark(oklch(.55 .19 300 / .05),oklch(.68 .17 300 / .08))',
  '--bc-ci-done': 'light-dark(oklch(.56 .17 255 / .19),oklch(.68 .17 252 / .26))',
  '--bc-ci-ahead': 'light-dark(oklch(.56 .17 255 / .05),oklch(.68 .17 252 / .08))',
  '--bc-design-done': 'light-dark(oklch(.63 .12 188 / .23),oklch(.72 .12 188 / .23))',
  '--bc-design-ahead': 'light-dark(oklch(.63 .12 188 / .06),oklch(.72 .12 188 / .07))',
  '--bc-other-done': 'light-dark(oklch(.56 .01 260 / .18),oklch(.66 .01 260 / .22))',
  '--bc-other-ahead': 'light-dark(oklch(.56 .01 260 / .05),oklch(.66 .01 260 / .07))',
  '--bh0': 'light-dark(oklch(.52 0.19 256),oklch(.74 0.14 256))',
  '--bh1': 'light-dark(oklch(.52 0.19 300),oklch(.74 0.14 300))',
  '--bh2': 'light-dark(oklch(.52 0.09 192),oklch(.74 0.1 192))',
  '--bh3': 'light-dark(oklch(.52 0.19 345),oklch(.74 0.14 345))',
  '--bh4': 'light-dark(oklch(.52 0.12 225),oklch(.74 0.11 225))',
  '--bh5': 'light-dark(oklch(.52 0.17 275),oklch(.74 0.13 275))',
  '--bh6': 'light-dark(oklch(.52 0.09 50),oklch(.74 0.08 50))',
  '--bh7': 'light-dark(oklch(.52 0.17 322),oklch(.74 0.13 322))',
};
const THEME = { '--status-good': ['#34c072', '#00713a', '#0b6b38'], '--status-warn': ['#f0a72e', '#8f5200', '#8a4e00'], '--status-critical': ['#ff6b5e', '#c02a2a', '#b02020'] };
test('BRN-T72 s2 every colour of the dial is as it was agreed, none is new', () => { const css = cssText('branch-dial.css'); const now = Object.fromEntries([...css.matchAll(/(--b[ch][\w-]+|--status-[\w-]+)\s*:((?:[^;()}]|\((?:[^()]|\([^()]*\))*\))*)/g)].map((m) => [m[1], m[2].trim()])); assert.deepEqual(now, COLOURS); });
test('BRN-T72 s2 the status colours of the theme are as they were', () => { const css = cssText('theme.css'); for (const [k, want] of Object.entries(THEME)) assert.deepEqual([...css.matchAll(new RegExp(`${k}\\s*:\\s*([^;}]+)`, 'g'))].map((m) => m[1].trim()), want, k); });
test('BRN-T72 s2 a new part of the dial takes its colour from the theme or the agreed ones: no colour is written into a rule', () => { const css = cssText('branch-dial.css').replace(/\.branches\{[^}]*\}/, ''); for (const f of [css]) assert.deepEqual([...f.matchAll(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/gi)].map((m) => m[0]), []); });

const words = (box) => box.querySelectorAll('.brringname').map((t) => t.textContent.trim()); const FOUR = ['1 Feature branch', '2 Local proof', '3 GitHub CI']; const shown = (box) => ['text', 'textPath'].flatMap((t) => box.querySelectorAll(t)).map((t) => t.textContent.trim());
const hubOf = (box) => box.querySelector('[data-hub]').querySelectorAll('text').map((t) => t.textContent.trim());
test('BRN-T72 s3 the rings are numbered from the rim: feature branch, local proof, GitHub CI, merged, deployed', async () => {
  const box = await dialOf([SHAPES().local, SHAPES().red]); const all = shown(box); for (const w of [...FOUR, '4 Merged']) assert.equal(all.filter((x) => x === w).length, 1, `${w} in ${all}`); assert.ok(hubOf(box).concat(words(box)).some((t) => /^(5 )?Deployed$/.test(t)), `the centre: ${hubOf(box)}`); const y = [...FOUR, '4 Merged'].map((w) => Number(box.querySelectorAll('.brringname').find((t) => t.textContent.trim() === w).getAttribute('y'))); for (let i = 1; i < 4; i++) assert.ok(y[i] > y[i - 1], `from the top to the centre: ${y}`); const { cy, R } = geo(box); [0.93, 0.74, 0.49, 0.33].forEach((k, i) => assert.ok(Math.abs(cy - k * R - (y[i] - 4)) <= 0.05 * R, `${i + 1} stands in the middle of its band`));
  for (const old of ['1 Build', '2 Pull request', '3 CI tests', '5 In use', 'Base']) assert.ok(!all.includes(old), old);
});
test('BRN-T72 s3 one project chosen: the ring says into what it is merged; the centre keeps the way back', async () => { const s = SHAPES(); for (const [repo, rows, want] of [['library', [s.local, s.red], '4 Merged into dev'], ['shelf', [s.liveNotMerged, s.livePrOpen], '4 Merged into main']]) { const box = await dialOf(rows, { zoom: repo }); assert.ok(shown(box).includes(want), `${shown(box)}`); assert.ok(shown(box).includes('Show all')); } });
test('BRN-T72 s3 the key line, and nothing on the dial that says "further out"', async () => { assert.equal(P.KEY_LINES.dial, 'One line = one branch. It starts at the rim and moves in. The centre = deployed.'); const box = await dialOf(crowdOf(20)); assert.doesNotMatch(box.textContent, /further out|outer ring|outward/i); for (const f of ['branch-dial.js', 'branch-rings.js', 'branch-progress.js', 'branches.js']) assert.doesNotMatch(cssText(f).replace(/^\s*\/\/.*$/gm, '').match(/(['"`])(?:(?!\1).)*further out(?:(?!\1).)*\1/i)?.[0] ?? '', /./, f); });
test('BRN-T72 s3 the words never say AWS; a project without a server says so in the title of its sector', async () => { const s = SHAPES(); const box = await dialOf([s.local, s.lampMerged, s.liveNotMerged].sort((a, b) => a.repo.localeCompare(b.repo))); assert.doesNotMatch(shown(box).join(' '), /AWS/); const titles = box.querySelectorAll('title').map((t) => t.textContent); assert.ok(titles.some((t) => /no server: merged is done/.test(t)), 'lamp has no deploy source'); const without = await dialOf([s.local]); assert.ok(!without.querySelectorAll('title').some((t) => /no server/.test(t.textContent)), 'library has one'); });
test('BRN-T72 s3 with complete branches in sight the centre counts them, without them it does not', async () => { const s = SHAPES(); const box = await dialOf([s.local, s.mergedLive, s.mergedNoPr]); assert.ok(hubOf(box).some((t) => /\b2 done\b/.test(t)), `${hubOf(box)}`); assert.ok(!hubOf(await dialOf([s.local, s.mergedNotLive])).some((t) => /done/.test(t))); });

test('BRN-T72 s4 names whole, and text is only text', async () => {
  const bad = '<img src=x onerror=alert(1)>'; const r = withRuns('red', { ci: [ci(1, 'failed', { name: bad }), ci(2, 'passed', { name: '"><script>x</script>' })] }, { branch: `work/${bad}`, title: bad }); const long = withRuns('local', null, { branch: 'feature/2026-12-20-t0903-a-long-made-up-name-for-a-page-of-shelves-that-goes-on-and-on-to-the-end' }); const box = await dialOf([r, long]); const name = (id) => box.querySelectorAll('[data-row]').find((x) => x.dataset.row === id).querySelector('.brname').textContent.replace(/\s+/g, ' '); assert.equal(name(r.id).replace(/\s/g, ''), r.branch.replace(/\s/g, '')); assert.equal(name(long.id), long.branch); for (const t of ['img', 'script']) assert.equal(box.querySelectorAll(t).length, 0);
  for (const f of ['branch-dial.js', 'branch-rings.js', 'branch-progress.js', 'branches.js', 'branch-detail.js']) assert.doesNotMatch(cssText(f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, f);
});

const ways = (box, id) => ['.brway', '.brfork', '.brahead'].flatMap((c) => spokeOf(box, id).querySelectorAll(c)); const isGreen = (n) => /--status-good/.test(paint(n, 'stroke') ?? '');
test('BRN-T72 s5 a complete branch is one green line, solid, from the rim to the centre; its passed runs are green and its failed ones stay red squares', async () => {
  const r = withRuns('mergedLive', { proof: [proof(1, 'passed')], ci: attempts(['failed', 'passed']) }); const box = await dialOf([r, SHAPES().local]); const { R } = geo(box); const own = ways(box, r.id); assert.ok(own.length > 0); for (const n of own) { assert.ok(isGreen(n), `${n.getAttribute('class')}: ${paint(n, 'stroke')}`); assert.ok(!paint(n, 'stroke-dasharray') || paint(n, 'stroke-dasharray') === 'none', 'without dashes'); } const [a, b] = spanOf(box, r.id, '.brway', '.brfork'); assert.ok(b >= R - 1.5 && a <= discOf(R) + 1.5, `${a.toFixed(0)} to ${b.toFixed(0)}`); const reds = marksOf(box, r.id).filter((p) => isTick(p) && colourOf(p.n).includes('--status-critical')); assert.deepEqual(reds.map((p) => p.run), ['ci:70000000001:1'], 'the run that failed is not hidden');
});
test('BRN-T72 s5 no branch that is not complete has a green line, however green its runs are', async () => {
  const rows = [withRuns('mergedNotLive', { proof: [proof(1, 'passed')], ci: attempts(['passed']) }), cellsWith(withRuns('green', { proof: [proof(1, 'passed')], ci: attempts(['passed']) }), { proof: green }), ...Object.entries(SHAPES()).filter(([, r]) => r.want?.done === false && !r.want.trunk).map(([, r]) => r)]; const box = await dialOf(rows.sort((a, b) => a.repo.localeCompare(b.repo))); for (const r of rows) for (const n of ways(box, r.id)) assert.ok(!isGreen(n), `${r.branch}: ${n.getAttribute('class')}`);
});
test('BRN-T72 s5 the line that is left is dashed and thin, the way so far solid', async () => { const r = SHAPES().red; const box = await dialOf([r]); const [way] = spokeOf(box, r.id).querySelectorAll('.brway'); const [ahead] = spokeOf(box, r.id).querySelectorAll('.brahead'); assert.equal(paint(way, 'stroke-dasharray'), null); assert.match(paint(ahead, 'stroke-dasharray') ?? '', /\d/); assert.ok(parseFloat(paint(ahead, 'stroke-width')) < parseFloat(paint(way, 'stroke-width'))); });

const busy = (n) => crowdOf(n).filter((r) => r.state !== 'closed').map((r, i) => ({ ...r, runs: withRuns('red', { proof: [proof(1, 'failed'), proof(2, 'passed')], ci: attempts(['failed', 'passed', 'failed']) }).runs, shots: i % 5 ? null : r.shots }));
for (const n of [5, 30]) test(`BRN-T72 s6 at 1888 x 960 with ${n} branches all five words stand`, async () => { const box = await dialOf(busy(n)); const all = shown(box); for (const w of [...FOUR, '4 Merged']) assert.ok(all.includes(w), `${w} in ${words(box)}`); assert.ok(all.some((t) => /^(5 )?Deployed$/.test(t))); });
