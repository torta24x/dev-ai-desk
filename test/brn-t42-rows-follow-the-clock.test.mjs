import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BRN-T42 [sev:med] Dev Desk T-0208 clarity round 1: "failed 12 h ago" stays true on a page that is open for long, and the Dial is not drawn again for it (public/branches.js).
// Owner words (2026-12-22 16:20, verbatim): "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context and tehn ask him to share its understanding and easy of use , then you improvide on it 2 tmes"
// BRN-T42 s1 no news, only a later time: the sentence in Stages follows; the same minute draws nothing.
// BRN-T42 s2 from Stages to the Dial: the next answer without news leaves the drawing and an open card alone (found in the browser: the card went away by itself).
// BRN-T42 s3 a branch that the desk still sends as open and also as completed stands there once, as the completed one.
// BRN-T42 s4 the category tags are parts of All: they add up in both views, and a press shows as many as the tag says.
// BRN-T42 s5 a window under 1500 px has one head row: the categories move into More, which names the chosen one; a wide one gets them back.
// BRN-T42 s6 project tags and category tags count the same rows, the ones the view shows now: both All are equal, the parts add up, a press shows what the tag says.
// BRN-T42 s7 a press opens the groups it asks for, for that press; the kept folds stay. s8 "Being built n" counts that group alone.
// BRN-T42 s9 a closed pull request is one of the last ten finished ones of Stages; the Dial never shows it (T-0235). s10 the card uses the words of the page.
// BRN-T42 s11 the legend of the Dial: plain words, no "PR", no "CI" before a result, and room for the longest one.
// Changed 12-22 (clarity round 2, plan section 6): the tags count the branches that are not finished; what is drawn is that number and the finished ones.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": "the last ten" are those that left after 24 hours, after a press in Stages too; the fixtures say when each was complete.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the chip Done (48 h), Finished n and Show quiet are gone (BWN-T8 s5). Every row of the window is drawn and counted, the finished ones too (BWN-T9 s2); a closed one stands on the Dial like the others (BWN-T10 s5). s4, s6, s7 and s9 follow; s3 and the others hold unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, NOW, SHAPES, viewOf } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';
import { mountBranches } from '../public/branches.js';

const older = (r, h) => ({ ...r, doneAt: NOW - h * H - H, completeAt: NOW - h * H, usedAt: NOW - h * H, movedAt: NOW - h * H, recent: h < 24 }); // complete so many hours ago, as the desk sends it
async function page(firstView, change = () => {}, wide = true) {
  const document = makeDocument(); globalThis.document = document; const make = document.createElement; document.createElement = (t) => Object.assign(make(t), { setPointerCapture() {}, releasePointerCapture() {} }); const root = document.createElement('main'); document.body.append(root); const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const timers = []; const sized = []; const g = { wide }; const s = SHAPES(); const view = viewOf([s.red, s.local, s.mergedLive]); change(view, s);
  const win = { setTimeout: (f, ms) => { if (ms < 5000) return setTimeout(f, ms); const x = { f, live: true }; timers.push(x); return x; }, clearTimeout: (x) => { if (x && 'live' in x) x.live = false; else clearTimeout(x); }, addEventListener: (type, f) => { if (type === 'resize') sized.push(f); }, removeEventListener() {}, matchMedia: () => ({ matches: !g.wide, addEventListener() {} }) };
  const p = mountBranches(DONE({ document, root, tab: null, count: null, win, storage: null, openTicket() {}, api: async () => structuredClone(view), shot: async () => new Response('{}', { status: 404 }), firstView })); await p.show(); await wait();
  return Object.assign(g, { resize: (w) => { g.wide = w; for (const f of sized) f(); }, key: (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k), document, root, view, s, wait, tick: async (ms) => { view.now += ms; for (const x of timers.filter((q) => q.live)) { x.live = false; x.f(); } await wait(); }, say: () => root.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === s.red.id).querySelector('.blsay') });
}
test('BRN-T42 s1 the sentence follows the clock without news', async () => { const g = await page('stages'); const was = g.say(); assert.match(was.textContent, /failed 3 h ago/); await g.tick(1000); assert.ok(g.say() === was, 'the same words: nothing is drawn'); await g.tick(2 * H); assert.match(g.say().textContent, /failed 5 h ago/); });
test('BRN-T42 s2 after the switch to the Dial an answer without news draws nothing', async () => {
  const g = await page('stages'); await g.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === 'v:dial').click(); await g.wait(); const dial = g.root.querySelector('.brdial'); const name = g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === g.s.red.id); await g.document.fire(name, 'pointerover', { clientX: 9, clientY: 9 }); const card = g.root.querySelector('.brcard'); assert.equal(card.hidden, false);
  await g.tick(2 * H); assert.ok(g.root.querySelector('.brdial') === dial, 'the same drawing'); assert.equal(card.hidden, false, 'the card stays');
});
test('BRN-T42 s3 open in one list and completed in the other: once, under Finished', async () => {
  const g = await page('stages', (view, s) => view.repos[0].rows.push({ ...structuredClone(s.red), id: s.mergedLive.id })); const mine = g.root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.laneRow === g.s.mergedLive.id); assert.deepEqual(mine.map((x) => x.dataset.group), ['finished']);
  assert.equal(g.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === 'c:action').textContent, 'Needs action 1');
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T42 s4 the parts add up to All, and a press shows what the tag says', async () => {
  const g = await page('stages', (view, s) => { const r = view.repos[0]; r.rows = r.rows.filter((x) => x.state !== 'merged'); const kinds = ['docs', 'ci', 'feature']; r.done = Array.from({ length: 30 }, (_, i) => ({ ...structuredClone(s.mergedLive), id: (0x800 + i).toString(16).padStart(16, '0'), branch: `work/done-${i}`, kind: kinds[Math.floor(i / 6) % 3], ...older({}, 25 + i) })); }); const n = (k) => Number(g.key(k)?.querySelector('.brcatcount').textContent ?? 0); const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
  const sum = () => KINDS.reduce((a, k) => a + n(`k:${k}`), 0); const seen = () => g.root.querySelectorAll('[data-lane-row]').length + g.root.querySelectorAll('[data-spoke]').length;
  for (const view of ['stages', 'dial']) { if (g.root.dataset.view !== view) await g.key(`v:${view}`).click(); await g.wait(); assert.equal(seen(), 32, `${view}: the two in work and the thirty finished ones, at once`); assert.equal(n('k'), 32, view); assert.equal(sum(), 32, view); for (const k of ['feature', 'docs', 'ci']) { const want = n(`k:${k}`); await g.key(`k:${k}`).click(); await g.wait(); assert.equal(seen(), want, `${view} ${k}`); assert.equal(sum(), 32, 'a choice changes no count'); await g.key('k').click(); await g.wait(); } }
});
test('BRN-T42 s5 under 1500 px the categories are in More', async () => {
  const g = await page('stages', undefined, false); const more = g.root.querySelector('.brmore'); const word = () => more.querySelector('summary').textContent; assert.ok(more.contains(g.key('k:feature'))); assert.equal(g.root.dataset.narrow, '1'); assert.equal(word(), 'More'); await g.key('k:feature').click(); await g.wait(); assert.equal(word(), 'More: Feature', 'a hidden filter is named');
  g.resize(true); assert.ok(!more.contains(g.key('k:feature'))); assert.ok(!('narrow' in g.root.dataset)); assert.equal(word(), 'More');
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T42 s6 both rows of tags count what the view shows, the finished ones too', async () => {
  const g = await page('stages', (view, s) => { // three projects; the last one has only finished branches; 4 + 4 + 2 of the last ten
    const done = (repo, from) => Array.from({ length: 8 }, (_, i) => ({ ...structuredClone(s.mergedLive), id: (0x900 + from + i * 3).toString(16).padStart(16, '0'), branch: `work/${repo}-${i}`, ...older({}, 25 + from + i * 3) })); const [one] = view.repos;
    one.rows = one.rows.filter((x) => x.state !== 'merged'); one.done = done('one', 0); view.repos.push({ ...structuredClone(one), name: 'two', hue: 1, rows: [{ ...structuredClone(s.red), id: 'b'.repeat(16) }], done: done('two', 1) }, { ...structuredClone(one), name: 'three', hue: 2, rows: [], done: done('three', 2) });
  });
  const tag = (name) => Number(g.key(name ? `t:${name}` : 't')?.querySelector('.brtagcount').textContent ?? 0); const all = () => Number(g.key('k').querySelector('.brcatcount').textContent); const seen = () => g.root.querySelectorAll('[data-lane-row]').length + g.root.querySelectorAll('[data-spoke]').length; const names = g.view.repos.map((r) => r.name);
  const check = async (want, what) => { assert.equal(tag(), want, what); assert.equal(all(), want, what); assert.equal(seen(), want, what); assert.equal(names.reduce((n, x) => n + tag(x), 0), want, `${what}: the parts`); for (const x of names.filter(tag)) { const n = tag(x); await g.key(`t:${x}`).click(); await g.wait(); assert.equal(seen(), n, `${what}: ${x}`); assert.equal(all(), n, `${what}: ${x}, its categories`); assert.equal(tag(), want, 'a choice changes no count'); await g.key('t').click(); await g.wait(); } };
  await check(27, 'Stages'); await g.key('c:action').click(); await g.wait(); await check(2, 'Needs action'); await g.key('v:dial').click(); await g.wait(); if (g.key('c:action').getAttribute('aria-pressed') === 'true') await g.key('c:action').click(); await g.wait(); await check(27, 'Dial');
});
const head = (g, id) => g.root.querySelectorAll('.blgroup').find((x) => x.dataset.group === id); const isOpen = (g, id) => head(g, id)?.getAttribute('aria-expanded') === 'true'; const press = async (g, k) => { const b = typeof k === 'string' ? g.key(k) : k; assert.ok(b, `the button ${k}`); await b.click(); await g.wait(); }; const rowsOf = (g) => g.root.querySelectorAll('[data-lane-row]').length;
const withQuiet = (view, s) => { view.repos[0].rows.push({ ...structuredClone(s.quiet), shots: { need: 1, have: 0, state: 'missing' } }, structuredClone(s.closed)); };
test('BRN-T42 s7 a press on a pick opens its groups, also folded ones; after it the kept folds are back', async () => {
  const g = await page('stages', withQuiet); await press(g, head(g, 'action')); assert.equal(isOpen(g, 'action'), false); await press(g, 'c:action'); assert.equal(isOpen(g, 'action'), true); assert.equal(rowsOf(g), 1); await press(g, 'c:action'); assert.equal(isOpen(g, 'action'), false, 'the kept fold');
  await press(g, 'c:missing'); assert.equal(isOpen(g, 'quiet'), true); assert.equal(rowsOf(g), 1, 'as many rows as the button says'); await press(g, 'c:missing'); assert.equal(isOpen(g, 'quiet'), true, 'Quiet stands open at first, no press needed'); await press(g, head(g, 'quiet')); assert.equal(isOpen(g, 'quiet'), false, 'the person may fold it'); await g.tick(2 * H); assert.equal(isOpen(g, 'quiet'), false, 'and it stays so over a refresh'); await press(g, 'c:missing'); assert.equal(isOpen(g, 'quiet'), true, 'a pick opens it'); await press(g, 'c:missing'); assert.equal(isOpen(g, 'quiet'), false, 'and it is folded again after');
});
test('BRN-T42 s8 "Being built" leaves out base branches and what needs action', async () => {
  const g = await page('stages', (view, s) => { view.repos[0].rows.push(structuredClone(s.plainTrunk)); }); assert.equal(g.key('c:open').textContent, 'Being built 1'); await press(g, 'c:open'); assert.deepEqual(g.root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow), [g.s.local.id]);
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
// Closed without a merge is not done: it stands in Stages alone.
test('BRN-T42 s9 closed ones are counted among the finished in Stages, and stand on the Dial too', async () => {
  const g = await page('stages', (view, s) => { const r = view.repos[0]; r.rows = r.rows.filter((x) => x.state !== 'merged'); r.rows.push({ ...structuredClone(s.closed), movedAt: NOW }); r.done = Array.from({ length: 12 }, (_, i) => ({ ...structuredClone(s.mergedLive), id: (0xa00 + i).toString(16).padStart(16, '0'), ...older({}, 25 + i) })); }); const drawn = () => g.root.querySelectorAll('[data-lane-row]').concat(g.root.querySelectorAll('[data-spoke]')).map((x) => x.dataset.laneRow ?? x.dataset.spoke);
  assert.equal(Number(head(g, 'finished').querySelector('.blcount').textContent), 13, 'the twelve and the closed one'); assert.ok(drawn().includes(g.s.closed.id)); await press(g, 'v:dial'); assert.ok(drawn().includes(g.s.closed.id), 'the closed one stands on the Dial too, since the window (R16)'); assert.equal(drawn().length, 15, 'the two in work, the closed one and the twelve that are complete');
});
test('BRN-T42 s10 the lines of the card: the five step names and plain words', async () => {
  const g = await page('dial'); await g.document.fire(g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === g.s.red.id), 'pointerover', { clientX: 9, clientY: 9 }); const lines = g.root.querySelector('.brcard').querySelectorAll('.brcardt').map((x) => x.textContent); assert.deepEqual(lines, ['Build: 3 commits', 'Pull request: #320', 'CI tests: failed', 'Merged: not yet', 'In use: not yet']);
});
test('BRN-T42 s11 the legend says it in plain words, and each word has room in its column', async () => {
  const at = (h) => Math.floor((NOW - h * H) / 1000); const g = await page('dial', (view, s) => { view.repos[0].rows.push(...['failure', 'success', 'cancelled'].map((result, i) => ({ ...structuredClone(s.green), id: `c${i}`.padEnd(16, '0'), trail: { git: [['cut', at(30)], ['commit', at(20)], ['pull', at(19)], ['push', at(10)], ['pr', at(9), 320], ['ci', at(3), result]], steps: [], more: { git: 0, steps: 0 } } }))); });
  const words = g.root.querySelector('.brlegendlist').querySelectorAll('.brkey').map((x) => x.textContent); for (const w of ['pull request', 'tests failed']) assert.ok(words.includes(w), `${w} in ${words}`); for (const w of words) { assert.doesNotMatch(w, /\bPR\b|\bCI (passed|failed|cancelled|running)|^(cut|pull)$/); }
  const { legendBox } = await import('../public/branch-legend.js'); const width = (legendBox({ width: 1900, height: 900, count: 20 }).width - 18 - 2 * 8) / 3 - 20; for (const w of [...words, 'tests cancelled', 'not reached yet']) assert.ok(w.length * 5.4 <= width, `${w}: ${w.length * 5.4} px in ${width}`); // 5.4 px: a character at 11 px, on the wide side
});
