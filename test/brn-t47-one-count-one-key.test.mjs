import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BRN-T47 [sev:med] Dev Desk T-0208 clarity 2: one rule for every count, one line that explains the signs, and a filter that looks like one (public/branches.js, branches.css, branch-cats.js).
// Owner words (2026-12-22, verbatim): 16:20 "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context ... then you improvide on it 2 tmes"
// 17:27 "use more meuted color for backround"
// BRN-T47 s1 a tag counts the branches that are not finished: the same numbers in Stages and on the Dial, with Finished shown or hidden, with the quiet ones and with the filter on; All is both sums.
//   A project or a category that has only finished branches keeps its tag while they are drawn. The titles say what a count holds.
// BRN-T47 s2 "Finished n" stands in both views in the scope of All: in Stages by action a press opens that group and keeps no fold; with the filter on it is off and says why.
// BRN-T47 s3 the key line stands in both views, signs first, then the sentence of the view; the categories only when their tags are in More. s4 "Needs action" is a filter with a funnel, no triangle.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": a branch that waits for the deploy is not finished and counts in the tags; the complete ones of the last day are always in sight, so "Finished n" shows and hides the older ones, in Stages as on the Dial.
// Changed 12-24 (T-0235), owner: "the representation seems the other way around ... As of now, it is not clear" and "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them":
//   the key line of the Dial says the new direction (s3); its switch is the chip "Done (48 h) n" with a choice of its own, "Finished n" stays in Stages (s1, s2). The rule of the counts is the same.
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s2 presses Stages and the Dial only, s3 has two key lines; these words of 25 December replace the earlier ones on the third view.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the rule of the counts changes. A tag counts every branch of the window, the finished ones too (BWN-T9 s2); "Finished n", the chip "Done (48 h)" and "Show quiet" are gone (BWN-T8 s5). s1 and s2 follow; s3 and s4 hold unchanged.
//   s1 same numbers in both views -> same, over all the rows, with no switch; the titles read "n branches" (was "n branches, not finished"); a project or a category with only finished branches always has its tag (was: while they were drawn)
//   s2 "Finished n" / "Done (48 h) n" in the scope of All -> the group Finished of Stages carries the count; no switch in either view (BWN-T8 s5, BWN-T11 s3 for its 30 rows and the line "n more finished"); the fold of the person stays kept; with the filter on, no switch is there to disable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEY_LINES, KEY_SIGNS, sentenceOf } from '../public/branch-progress.js';
import { KIND_WORDS } from '../public/branch-cats.js';
import { mountBranches } from '../public/branches.js';
import { NOW, shapes, viewOf } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';

const over = (r) => (r.state === 'merged' && r.complete !== false) || r.state === 'closed'; const clean = (n) => n.textContent.replace(/\s+/g, ' ').trim();
const only = (repo, kind, n) => { const [, r] = shapes().find(([, x]) => x.state === 'merged'); return { ...structuredClone(r), id: (0xee0 + n).toString(16).padStart(16, '0'), repo, kind, branch: `work/only-${n}`, doneAt: NOW - 60_000 * (n + 1) }; }; // the newest finished ones
const all = () => [...shapes().map(([, r]) => r), only('attic', 'design', 1)];
async function page(rows, { wide = true, stored = {} } = {}) {
  const document = makeDocument(); globalThis.document = document; const make = document.createElement; document.createElement = (t) => Object.assign(make(t), { setPointerCapture() {}, releasePointerCapture() {} }); const root = document.createElement('main'); document.body.append(root); const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const g = { wide }; const sized = [];
  const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], ...stored }) }; const view = viewOf(rows); for (const r of view.repos) r.rows = r.rows ?? [];
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener: (type, f) => { if (type === 'resize') sized.push(f); }, removeEventListener() {}, matchMedia: () => ({ matches: !g.wide, addEventListener() {} }) };
  await mountBranches(DONE({ document, root, tab: null, count: null, win, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api: async () => structuredClone(view), shot: async () => new Response('{}', { status: 404 }), firstView: 'stages' })).show(); await wait();
  g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k) ?? null; g.press = async (k) => { const b = typeof k === 'string' ? g.key(k) : k; assert.ok(b, `the button ${k}`); await b.click(); await wait(); };
  const n = (b, cls) => Number(b.querySelector(cls).textContent); const parts = (sel, id, cls) => root.querySelectorAll(sel).filter((b) => b.dataset[id]).map((b) => [b.dataset[id], n(b, cls)]);
  g.tags = () => ({ all: n(g.key('t'), '.brtagcount'), cats: n(g.key('k'), '.brcatcount'), projects: parts('.brtagpick', 'tag', '.brtagcount').filter(([, c]) => c), kinds: parts('.brcat', 'cat', '.brcatcount').filter(([, c]) => c) });
  g.drawn = () => [...root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow), ...root.querySelectorAll('[data-spoke]').map((x) => x.dataset.spoke)]; g.head = (id) => root.querySelectorAll('.blgroup').find((x) => x.dataset.group === id); g.open = (id) => g.head(id).getAttribute('aria-expanded'); g.store = () => JSON.parse(kept['desk-branches']);
  const seen = (x) => { for (let y = x; y && y !== document; y = y.parentNode) if (y.hidden) return false; return true; }; g.how = () => root.querySelectorAll('.brhow').find(seen) ?? null; g.seen = seen; return Object.assign(g, { root, document, wait, resize: (w) => { g.wide = w; for (const f of sized) f(); } });
}
const sum = (list) => list.reduce((a, [, n]) => a + n, 0); const holds = (t, what) => { assert.equal(sum(t.projects), t.all, `${what}: the projects`); assert.equal(sum(t.kinds), t.all, `${what}: the categories`); assert.equal(t.cats, t.all, `${what}: both All`); };

test('BRN-T47 s1 the same numbers in both views, by action and by project; no switch to change them', async () => {
  const rows = all(); const g = await page(rows, { stored: { folds: { base: false } } }); const first = g.tags(); holds(first, 'Stages'); assert.equal(first.all, rows.length, 'every branch of the window'); assert.equal(g.drawn().length, first.all, 'and all of them drawn'); for (const k of ['x:done', 'x:done48', 'x:quiet']) assert.equal(g.key(k), null, k);
  await g.press('v:dial'); assert.deepEqual(g.tags(), first, 'Dial'); assert.equal(g.drawn().length, first.all, 'the Dial draws what is counted'); await g.press('v:stages'); await g.press('x:by'); assert.deepEqual(g.tags(), first, 'by project');
});
test('BRN-T47 s1 the filter: the parts still make All, and the titles say what is counted', async () => {
  const rows = all(); const g = await page(rows); const n = g.tags().all; for (const k of ['t', 'k']) assert.equal(g.key(k).title, `${n} branches`);
  await g.press('c:action'); const need = g.tags(); holds(need, 'the filter'); assert.equal(need.all, rows.filter((r) => sentenceOf(r, NOW).group === 'action').length); for (const k of ['t', 'k']) assert.equal(g.key(k).title, `${need.all} shown`); await g.press('v:dial'); assert.deepEqual(g.tags(), need); assert.equal(g.drawn().length, need.all);
  const one = await page([shapes().find(([, r]) => r.state === 'red')[1]]); assert.equal(one.key('t').title, '1 branch');
});
test('BRN-T47 s1 a project and a category with only finished branches have their tag, with their count', async () => {
  const g = await page(all().filter((r) => r.kind !== 'design' || r.repo === 'attic')); const there = () => [g.key('t:attic'), g.key('k:design')].map((b) => (b ? clean(b) : null)); assert.deepEqual(there(), ['attic 1', 'Design or UI 1'], 'Stages'); await g.press('t:attic'); assert.equal(g.drawn().length, 1); await g.press('t');
  await g.press('v:dial'); assert.deepEqual(there(), ['attic 1', 'Design or UI 1'], 'Dial');
});

test('BRN-T47 s2 the group Finished says its count; no "Finished n" and no "Done (48 h) n" in either view, in the scope of All or of a project', async () => {
  const rows = all(); const g = await page(rows); assert.equal(g.key('x:done'), null); assert.equal(Number(g.head('finished').querySelector('.blcount').textContent), rows.filter((r) => r.state !== 'quiet' && sentenceOf(r, NOW).group === 'finished').length, 'the count of the group is the finished rows of the window');
  for (const v of ['v:dial', 'v:stages']) { await g.press(v); for (const k of ['x:done', 'x:done48']) assert.equal(g.key(k), null, `${v} ${k}`); await g.press('t:library'); assert.equal(g.key('x:done48'), null); await g.press('t'); }
});
test('BRN-T47 s2 Stages by action: the fold of the person stays kept, a press on the head opens it', async () => {
  const g = await page(all(), { stored: { folds: { finished: true } } }); assert.equal(g.open('finished'), 'false'); await g.press(g.head('finished')); assert.equal(g.open('finished'), 'true'); assert.equal(g.store().folds.finished, false); await g.press(g.head('finished')); assert.equal(g.open('finished'), 'false', 'the person may fold it'); assert.equal(g.store().folds.finished, true);
});
test('BRN-T47 s2 a Finished group that was folded by hand stays folded after a pick and its release', async () => {
  const g = await page(all()); await g.press(g.head('finished')); assert.equal(g.open('finished'), 'false'); await g.press('c:action'); await g.press('c:action'); assert.equal(g.open('finished'), 'false');
});
test('BRN-T47 s2 with the filter on there is no switch to disable in either view; the pick holds in both', async () => {
  const g = await page(all()); await g.press('c:action'); for (const v of ['v:stages', 'v:dial']) { await g.press(v); assert.equal(g.key('x:done'), null, v); assert.equal(g.key('x:done48'), null, v); assert.equal(g.key('c:action').getAttribute('aria-pressed'), 'true'); }
  await g.press('c:action'); assert.equal(g.key('c:action').getAttribute('aria-pressed'), 'false');
});

// T-0235 (12-24), owner: "the representation seems the other way around ... we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS ... As of now, it is not clear."
test('BRN-T47 s3 the key line of the Dial says that a branch starts at the rim and moves in; that of Stages is as it was', async () => {
  assert.deepEqual(KEY_LINES, { dial: 'One line = one branch. It starts at the rim and moves in. The centre = deployed.', stages: 'One row = one branch. Further right = further along.' }); const g = await page(all()); await g.press('v:dial'); assert.equal(clean(g.how().querySelector('.brhowline')), KEY_LINES.dial); assert.doesNotMatch(clean(g.how()), /further out|outer ring/i);
});
test('BRN-T47 s3 the key line stands in both views and its sentence follows the view', async () => {
  const g = await page(all()); for (const [v, id] of [['v:stages', 'stages'], ['v:dial', 'dial'], ['v:stages', 'stages']]) {
    await g.press(v); const how = g.how(); assert.ok(how, v); assert.equal(clean(how.querySelector('.brhowline')), KEY_LINES[id]); assert.deepEqual(how.querySelectorAll('.brhowkey').filter(g.seen).map(clean), KEY_SIGNS.map(([, w]) => w)); assert.deepEqual(how.querySelectorAll('.brg').filter(g.seen).map((x) => x.dataset.g), KEY_SIGNS.map(([s]) => s));
    assert.ok(clean(how).startsWith(clean(how.querySelector('.brhowkey'))), 'the signs stand first: they stay the longest');
  }
  assert.match(clean(g.how()), /waits for a person/);
});
test('BRN-T47 s3 the categories join it only when their tags are in More; what has no room is not cut in half', async () => {
  const rows = all(); const g = await page(rows); const cats = () => g.how().querySelectorAll('.brhowcat').filter(g.seen).map(clean); assert.deepEqual(cats(), []); g.resize(false); const want = Object.entries(KIND_WORDS).filter(([k]) => rows.some((r) => r.kind === k)).map(([, w]) => w); assert.deepEqual(cats(), want); assert.ok(want.length >= 4); g.resize(true); assert.deepEqual(cats(), []);
  const css = readFileSync(new URL('../public/branches.css', import.meta.url), 'utf8'); const rule = /\n\.brhow\{([^}]*)\}/.exec(css)[1]; for (const part of ['flex-wrap:wrap', 'height:22px', 'overflow:hidden']) assert.ok(rule.includes(part), part); assert.match(css, /\.brhow > \*[^{]*\{[^}]*height:22px/);
});

test('BRN-T47 s4 "Needs action" is a filter: a funnel, the count, and a cross while it is on', async () => {
  const g = await page(all()); const b = () => g.key('c:action'); const signs = () => b().querySelectorAll('.brg').map((x) => x.dataset.g); const paths = () => b().querySelectorAll('path').map((x) => x.getAttribute('d')); assert.match(clean(b()), /^Needs action \d+$/); assert.deepEqual(signs(), ['funnel']); assert.ok(paths().includes('M22 3H2l8 9.46V19l4 2v-8.54L22 3z')); assert.match(b().querySelector('.brpickn').textContent, /^\d+$/);
  assert.deepEqual([b().getAttribute('aria-pressed'), b().title], ['false', 'Show only these']); await g.press('c:action'); assert.deepEqual([b().getAttribute('aria-pressed'), b().title], ['true', 'Show all']); assert.deepEqual(signs(), ['funnel', 'clear']); assert.match(clean(b()), /^Needs action \d+$/); await g.press('c:action'); assert.deepEqual(signs(), ['funnel']);
});
test('BRN-T47 s4 the card of a branch in use that is not merged has no merge sign', async () => {
  const rows = all(); const g = await page(rows); await g.press('v:dial'); const r = rows.find((x) => sentenceOf(x, NOW).id === 'used-unmerged'); await g.document.fire(g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id), 'pointerover', { clientX: 5, clientY: 5 }); assert.equal(g.root.querySelector('.brcardh').querySelector('.brg').dataset.g, 'good');
});
test('BRN-T47 s4 the sentence of a base branch names its project in the row, the group and the card', async () => {
  const [, trunk] = shapes().find(([, r]) => r.want?.trunk); const g = await page(all(), { stored: { folds: { base: false } } }); const say = clean(g.root.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === trunk.id).querySelector('.blsay')); assert.ok(say.includes(`Base branch of ${trunk.repo}`), say);
  await g.press('v:dial'); await g.document.fire(g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === trunk.id), 'pointerover', { clientX: 5, clientY: 5 }); assert.equal(clean(g.root.querySelector('.brcardh')), sentenceOf(trunk, NOW).text); assert.ok(clean(g.root.querySelector('.brcardh')).includes(trunk.repo));
});
