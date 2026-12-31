// DFM-T7 [sev:high] Dev Desk T-0251: the page of the Docs map: every gesture on its boxes, the way back, the chips and the search.
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T7 s1 the start: one box for each folder with files, no file; a click opens one folder, the breadcrumb goes back; a map of before draws without rows.
// DFM-T7 s2 a click on a file: at once picked, rings and the panel on Relations; the same nodes, nothing moves; one request, for that file. s3 the panel lets a click through for 500 ms, then takes it.
// DFM-T7 s4 after 500 ms: all neighbours in the window = only the reveal; one outside = the neighbours view, the file in the middle. Enter does it at once.
// DFM-T7 s5 a neighbour in that view: it goes to the middle when it has other links. s6 Esc goes back, the file in view, and does not gather again.
// DFM-T7 s7 a double click drops the 500 ms step and opens the text; on a heading row the text starts there; Enter on the picked file too.
// DFM-T7 s7 also: a double click while the file is still being read asks for it once.
// DFM-T7 s8 a double click on a folder only opens it: detail 2 picks no file; a dblclick on another box than the first click does nothing.
// DFM-T7 s9 the menu: its entries, copy and a refused copy, nothing kept; Esc shuts the menu and not the panel; a click outside shuts it; no menu of ours on the ground.
// DFM-T7 s10 only this folder, and Show all. s11 kind chips and home chips; a home without files has no chip; all off says so. s12 a search hit is marked; a pick opens the group and the subfolder; a panel row and the address follow the same rule.
// DFM-T7 s13 Esc: list, panel, subfolder, group, one for each press. s14 a new stamp keeps group, subfolder, pick and chips. s15 the status line: lines, hops, the way back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, docsMap, docsWorld, F, FAR, FARTHEST, fileOf, HUB, PKG, TOTAL } from './fixtures/docs/page.mjs';

const M = await import('../public/docs.js').catch((e) => ({ missing: e.message }));
const world = async (t, o = {}, tail = '') => { assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); const w = await docsWorld(t, M, o); await w.open(tail); return w; };
const skills = `map/${PKG.skills}`, logs = `map/${PKG.logs}`, deep = `map/${PKG.deep}`;
const far = () => ({ map: docsMap({ far: true }), height: 360 }); // a low window: log-99 stands under its edge
const deepWorld = (t, tail = deep) => world(t, { map: docsMap({ deep: true }) }, tail);
const ring = (w, which) => w.all('uml-box').filter((b) => data(b, 'hop') === which).map((b) => data(b, 'id')).sort();
const sub = (w, name) => { const b = w.boxes('folder').find((x) => data(x, 'id') === `${PKG.deep}/${name}`); assert.ok(b, `the subfolder ${name}`); return b; };
const TEXT = ['# Hub', '', '## Steps', 'one', '### Checks', 'two', '## See also', 'three'].join('\n');
const headed = () => ({ files: { [HUB]: fileOf(HUB, { text: TEXT, lines: 8, heads: [[1, 2, 3, 'Steps'], [2, 3, 5, 'Checks'], [3, 2, 7, 'See also']] }) } });
const marked = (w) => { const m = w.one('docs-panel-text')?.querySelector('mark'); return m ? m.textContent : null; };

test('DFM-T7 s1 the start shows folders only; a click opens one, the breadcrumb goes back', async (t) => {
  const w = await world(t); assert.equal(w.view(), 'homes'); assert.deepEqual(w.ids('folder').sort(), [PKG.rules, PKG.skills, PKG.notes, PKG.plans, PKG.logs, PKG.past].sort(), 'a folder without files has no box'); assert.equal(w.boxes('file').length, 0);
  assert.match(w.box(PKG.logs).textContent, /100 files/); await w.pack('logs'); assert.equal(w.view(), 'package'); assert.equal(w.location.hash, `#docs=${logs}`); assert.equal(w.boxes('file').length, 100, 'this folder, not its whole home'); assert.equal(w.panel(), null);
  const back = w.all('docs-crumb')[0].querySelectorAll('button').find((n) => data(n, 'to') === 'homes'); await w.press(back); assert.equal(w.view(), 'homes'); assert.equal(w.boxes('folder').length, 6);
});
test('DFM-T7 s1 headings are rows; a map of before T-0251 draws its boxes with none', async (t) => {
  await t.test('now', async (s) => { const w = await world(s, {}, skills); assert.match(w.row(HUB, 1).textContent, /Steps/); assert.match(w.row(HUB, 2).textContent, /Checks/); });
  await t.test('before', async (s) => { const w = await world(s, { map: docsMap({ old: true }) }, skills); assert.equal(w.boxes('file').length, 20); assert.equal(w.all('uml-row').length, 0); await w.press(w.file(HUB)); assert.deepEqual(ring(w, 'one'), [PKG.rules, F(6), F(7), F(8)].sort(), 'the links are there all the same'); });
});

test('DFM-T7 s2 a click picks at once: rings, panel on Relations, the same nodes, nothing moves, one request', async (t) => {
  const w = await world(t, {}, skills); const boxes = w.all('uml-box'); const place = w.place(); const calls = w.calls.length; await w.press(w.file(HUB));
  assert.deepEqual(w.pressed(), [HUB]); assert.equal(data(w.panel(), 'id'), HUB); assert.equal(w.tabNow(), 'view', 'D26: an MD file opens on Preview'); await w.links(); assert.equal(w.tabNow(), 'links'); assert.deepEqual(ring(w, 'one'), [PKG.rules, F(6), F(7), F(8)].sort(), 'the first ring, a closed folder among it');
  const now = w.all('uml-box'); assert.equal(now.length, boxes.length); assert.ok(now.every((b, i) => b === boxes[i]), 'no box is made again'); assert.equal(w.place(), place, 'nothing moved'); await w.tick(700); assert.ok(w.all('uml-box').every((b, i) => b === boxes[i]), 'nor by the step after it');
  assert.deepEqual(w.calls.slice(calls), [`GET /api/docs/file?id=${HUB}`]); assert.equal(w.location.hash, `#docs=file/${HUB}`);
});
test('DFM-T7 s2 a click on the ground or Close takes the panel and the rings away', async (t) => {
  for (const how of ['ground', 'close']) await t.test(how, async (s) => { const w = await world(s, {}, skills); await w.press(w.file(HUB)); await w.press(how === 'close' ? w.one('docs-panel-close') : w.root.querySelector('.brzbox')); assert.equal(w.panel(), null); assert.deepEqual(w.pressed(), []); assert.deepEqual(ring(w, 'one'), []); await w.tick(1000); assert.equal(w.view(), 'package'); assert.equal(w.panel(), null, 'no late step'); });
});

test('DFM-T7 s3 the panel lets clicks through for 500 ms, then it takes them', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); assert.equal(w.through(), true, 'at once'); await w.tick(400); assert.equal(w.through(), true, '420 ms after the click'); await w.tick(150); assert.equal(w.through(), false, 'over'); assert.ok(w.panel());
});
test('DFM-T7 s3 a panel that shuts within the 500 ms does not come back deaf', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); await w.key('Escape'); assert.equal(w.panel(), null); await w.tick(600); await w.enter(HUB); assert.ok(w.panel()); assert.equal(w.through(), false, 'Enter has no second click');
});

test('DFM-T7 s4 all neighbours in the window: it stays, and only a box under the panel is brought out', async (t) => {
  await t.test('it stays', async (s) => { const w = await world(s, {}, skills); const place = w.place(); await w.press(w.file(HUB)); await w.tick(1500); assert.equal(w.view(), 'package'); assert.equal(w.place(), place); assert.ok([HUB, F(6), F(7), F(8), PKG.rules].every(w.free), 'they are in sight indeed'); });
  await t.test('the reveal', async (s) => { const w = await world(s, {}, skills); const id = w.ids('file').find((x) => ![HUB, F(6), F(7), F(8)].includes(x) && w.rect(w.file(x)).right > 1872 - 560 + 60); assert.ok(id, 'a box where the panel will stand'); const place = w.place(); await w.press(w.file(id)); await w.tick(400); assert.equal(w.place(), place, 'not before 500 ms'); await w.tick(200); assert.notEqual(w.place(), place); assert.ok(w.free(id)); assert.equal(w.view(), 'package'); });
});
test('DFM-T7 s4 a neighbour outside the window: after 500 ms the file stands in the middle of its neighbours', async (t) => {
  const w = await world(t, far(), logs); assert.ok(w.free(FAR) && !w.free(FARTHEST), 'the made-up case'); await w.press(w.file(FAR)); await w.tick(400); assert.equal(w.view(), 'package', 'not before 500 ms'); await w.tick(150);
  assert.equal(w.view(), 'near'); assert.equal(w.location.hash, `#docs=near/${FAR}`); assert.deepEqual(w.ids('file').sort(), [FAR, F(96), FARTHEST].sort()); assert.deepEqual(w.pressed(), [FAR]); assert.equal(data(w.panel(), 'id'), FAR); assert.ok([FAR, F(96), FARTHEST].every(w.free), 'all in the free part'); const x = (id) => w.rect(w.file(id)).left; assert.ok(x(F(96)) > x(FAR), 'Out on the right');
});
test('DFM-T7 s4 Enter does it at once', async (t) => { const w = await world(t, far(), logs); await w.enter(FAR); assert.equal(w.view(), 'near'); assert.equal(data(w.panel(), 'id'), FAR); });

test('DFM-T7 s5 a neighbour goes to the middle when it has other links, else it stays', async (t) => {
  await t.test('other links', async (s) => { const w = await world(s, far(), `near/${FAR}`); await w.press(w.file(FARTHEST)); assert.equal(data(w.panel(), 'id'), FARTHEST, 'the panel at once'); assert.equal(w.location.hash, `#docs=near/${FAR}`); await w.tick(600); assert.equal(w.location.hash, `#docs=near/${FARTHEST}`); assert.deepEqual(w.ids('file').sort(), [FARTHEST, FAR, F(121)].sort()); });
  await t.test('none', async (s) => { const w = await world(s, far(), `near/${FAR}`); await w.press(w.file(F(96))); await w.tick(1000); assert.equal(w.location.hash, `#docs=near/${FAR}`); assert.equal(data(w.panel(), 'id'), F(96)); assert.deepEqual(w.pressed(), [F(96)]); });
});
test('DFM-T7 s5 also when the middle file is out of sight: a neighbour with no other link does not take its place', async (t) => {
  const extra = Array.from({ length: 98 }, (_, i) => [94, 95 + i, 2, 1, 9, [[0, 0, 1, 9]]]); const w = await world(t, { map: docsMap({ extra }), height: 240 }, `near/${FAR}`); const low = w.boxes('file').sort((a, b) => w.rect(b).bottom - w.rect(a).bottom)[0]; const id = data(low, 'id'); await w.press(low); await w.tick(1000);
  assert.ok(w.free(id)); assert.ok(!w.free(FAR), 'the made-up case: the middle file is out of sight'); assert.equal(w.location.hash, `#docs=near/${FAR}`); assert.deepEqual(w.pressed(), [id]);
});

test('DFM-T7 s6 Esc: the panel, then back to the group with the file in view, and it does not gather again', async (t) => {
  const w = await world(t, far(), logs); await w.press(w.file(FARTHEST)); await w.tick(600); assert.equal(w.view(), 'near'); await w.key('Escape'); assert.equal(w.panel(), null); assert.equal(w.view(), 'near'); await w.tick(1000); await w.key('Escape');
  assert.equal(w.view(), 'package'); assert.equal(w.boxes('file').length, 100); assert.ok(w.free(FARTHEST), 'the file is in view, though it stands in the last row'); await w.tick(2000); assert.equal(w.view(), 'package', 'it stays'); await w.key('Escape'); assert.equal(w.view(), 'homes');
});

test('DFM-T7 s7 a double click opens the text and drops the 500 ms step', async (t) => {
  for (const gap of [0, 120, 300, 420]) await t.test(`${gap} ms between the clicks`, async (s) => { const w = await world(s, far(), logs); await w.double(w.file(FAR), { gap }); assert.equal(data(w.panel(), 'id'), FAR); assert.equal(w.tabNow(), 'text'); await w.tick(2000); assert.equal(w.view(), 'package', 'no gather after it'); assert.equal(w.tabNow(), 'text'); });
});
test('DFM-T7 s7 on a heading row the text starts at that heading', async (t) => {
  const w = await world(t, headed(), skills); await w.double(w.row(HUB, 2)); assert.equal(w.tabNow(), 'text'); assert.equal(marked(w), '### Checks');
});
test('DFM-T7 s7 Enter on the picked file is a double click', async (t) => { const w = await world(t, headed(), skills); await w.enter(HUB); assert.equal(w.tabNow(), 'view', 'D26: Preview first'); await w.enter(HUB); assert.equal(w.tabNow(), 'text'); assert.equal(data(w.panel(), 'id'), HUB); });
test('DFM-T7 s7 a double click while the file is still being read asks for it once', async (t) => {
  assert.equal(M.missing, undefined); let go; const held = new Promise((ok) => { go = ok; }); const slow = { mountDocs: (o) => M.mountDocs({ ...o, api: async (m, p) => { const out = await o.api(m, p); if (p.includes(HUB)) await held; return out; } }) };
  const w = await docsWorld(t, slow); await w.open(skills); await w.double(w.file(HUB)); assert.equal(w.tabNow(), 'text'); go(); await w.settle(); assert.equal(w.asked(/docs\/file/), 1); assert.match(w.one('docs-panel-text').textContent, new RegExp(HUB)); assert.equal(w.tabNow(), 'text');
});

test('DFM-T7 s8 a double click on a folder only opens it', async (t) => {
  const w = await world(t); await w.press(w.box(PKG.skills)); assert.equal(w.view(), 'package'); const under = w.file(HUB); await w.press(under, { detail: 2 }); await w.fire(under, 'dblclick', { button: 0, detail: 2 }); await w.tick(1000);
  assert.equal(w.panel(), null, 'the file that came under the pointer is not picked'); assert.deepEqual(w.pressed(), []); assert.equal(w.location.hash, `#docs=${skills}`); assert.equal(w.asked(/docs\/file/), 0);
});
test('DFM-T7 s8 the second click of a double click opens no folder', async (t) => { const w = await deepWorld(t, ''); await w.press(w.box(PKG.deep)); await w.press(sub(w, 'calls'), { detail: 2 }); await w.fire(sub(w, 'calls'), 'dblclick', { button: 0, detail: 2 }); assert.equal(w.boxes('file').length, 2, 'still the group'); });
test('DFM-T7 s8 a dblclick counts only on the box of the first click', async (t) => { const w = await world(t, {}, skills); await w.press(w.file(HUB)); await w.links(); await w.press(w.file(F(6)), { detail: 2 }); await w.fire(w.file(F(6)), 'dblclick', { button: 0, detail: 2 }); await w.settle(); assert.deepEqual(w.pressed(), [HUB]); assert.equal(w.tabNow(), 'links'); });

test('DFM-T7 s9 the menu of a file and of a folder; Open opens', async (t) => {
  const texts = (w) => w.entries().map((e) => e.textContent.trim());
  await t.test('file', async (s) => { const w = await world(s, {}, skills); const ev = await w.right(w.file(HUB)); assert.equal(ev.defaultPrevented, true, 'not the one of the browser'); assert.deepEqual(texts(w), ['Open', 'Copy path', 'Only this folder']); await w.press(w.entry('Open')); assert.equal(w.menu(), null); assert.equal(data(w.panel(), 'id'), HUB); });
  await t.test('folder', async (s) => { const w = await world(s); await w.right(w.box(PKG.skills)); assert.deepEqual(texts(w), ['Open', 'Only this folder']); await w.press(w.entry('Open')); assert.equal(w.location.hash, `#docs=${skills}`); });
  await t.test('the ground', async (s) => { const w = await world(s, {}, skills); const ev = await w.right(w.root.querySelector('.brzbox')); assert.equal(ev.defaultPrevented, false); assert.equal(w.menu(), null); });
});
test('DFM-T7 s9 Copy path gives the path below the home and keeps it nowhere', async (t) => {
  const w = await world(t, {}, skills); await w.right(w.file(HUB)); const calls = w.calls.length; await w.press(w.entry('Copy path')); await w.settle(); assert.deepEqual(w.copied, ['skill-00/SKILL.md']); assert.match(w.status(), /Path copied/); assert.ok(!JSON.stringify([w.location.hash, [...w.kept]]).includes('skill-00')); assert.equal(w.calls.length, calls, 'no request');
});
test('DFM-T7 s9 a copy that the browser refuses is said', async (t) => { const w = await world(t, { clipboard: false }, skills); await w.right(w.file(HUB)); await w.press(w.entry('Copy path')); await w.settle(); assert.match(w.status(), /Copy was refused/); assert.ok(!/Path copied/.test(w.status())); });
test('DFM-T7 s9 Esc shuts the menu first, then the panel; a click outside shuts the menu', async (t) => {
  await t.test('Esc', async (s) => { const w = await world(s, {}, skills); await w.press(w.file(HUB)); await w.tick(600); await w.right(w.file(HUB)); assert.ok(w.menu()); assert.ok(w.panel(), 'a right click shuts no panel'); await w.key('Escape'); assert.equal(w.menu(), null); assert.ok(w.panel(), 'the panel stays'); assert.equal(w.view(), 'package'); await w.key('Escape'); assert.equal(w.panel(), null); });
  await t.test('outside', async (s) => { const w = await world(s, {}, skills); await w.right(w.file(HUB)); await w.press(w.root.querySelector('.brzbox')); assert.equal(w.menu(), null, 'a click on the page itself'); });
  await t.test('one at a time', async (s) => { const w = await world(s, {}, skills); await w.right(w.file(HUB)); await w.right(w.file(F(6))); assert.equal(w.entries().length, 3); });
});

test('DFM-T7 s10 only this folder: its files without the folders on top, until Show all', async (t) => {
  const w = await world(t, {}, skills); assert.deepEqual(w.ids('folder'), [PKG.rules], 'the linked folder stands on top'); await w.right(w.file(HUB)); await w.press(w.entry('Only this folder')); assert.equal(w.boxes('folder').length, 0); assert.equal(w.boxes('file').length, 20); assert.match(w.seen('docs-only')[0].textContent, /Only: .*Skills/); assert.match(w.status(), new RegExp(`20 of ${TOTAL}`));
  await w.press(w.seen('docs-only-all')[0]); assert.equal(w.seen('docs-only').length, 0); assert.deepEqual(w.ids('folder'), [PKG.rules]); assert.ok(!w.status().includes(` of ${TOTAL}`));
});
test('DFM-T7 s10 from the start it opens the folder', async (t) => { const w = await world(t); await w.right(w.box(PKG.logs)); await w.press(w.entry('Only this folder')); assert.equal(w.view(), 'package'); assert.equal(w.boxes('file').length, 100); assert.equal(w.seen('docs-only').length, 1); });

test('DFM-T7 s11 one chip for each kind that is there, with its sign and count; off takes its boxes away', async (t) => {
  const w = await world(t); assert.deepEqual(w.all('docs-kind').map((c) => data(c, 'kind')).sort(), ['doc', 'memory', 'rule', 'skill'], 'a kind with no file has no chip'); assert.match(w.kind('skill').textContent, /SK\s*skill\s*20/); assert.match(w.kind('doc').textContent, /MD\s*doc\s*200/); assert.equal(w.kind('skill').getAttribute('aria-pressed'), 'true');
  await w.press(w.kind('skill')); assert.equal(w.kind('skill').getAttribute('aria-pressed'), 'false'); assert.equal(w.box(PKG.skills), null, 'a folder with no file left goes'); assert.equal(w.boxes('folder').length, 5); assert.match(w.status(), new RegExp(`244 of ${TOTAL}`)); await w.press(w.kind('skill')); assert.ok(w.box(PKG.skills)); assert.ok(!w.status().includes(` of ${TOTAL}`));
});
test('DFM-T7 s11 every chip off: the page says so, and one chip brings its files back', async (t) => {
  const w = await world(t); for (const k of ['doc', 'memory', 'rule', 'skill']) await w.press(w.kind(k)); assert.equal(w.all('uml-box').length, 0); assert.match(w.root.textContent, /No file fits the chips/); await w.press(w.kind('rule')); assert.deepEqual(w.ids('folder'), [PKG.rules]); assert.ok(!w.seen('docs-stage')[0].textContent.includes('No file fits'));
});
// Changed 26 Dec (T-0246 point 10, lead ruling): a home without files has no chip (it was a chip with 0); still no box.
test('DFM-T7 s11 a home without files has no chip and no box', async (t) => { const map = docsMap(); map.homes.push({ ...map.homes[0], id: 'gone', label: 'Gone', files: 0, found: false }); const w = await world(t, { map }); assert.equal(w.chip('gone'), null); assert.equal(w.all('docs-chip').length, 4); assert.equal(w.boxes('folder').length, 6); });

test('DFM-T7 s12 while the search is typed its hits are marked and nothing is picked', async (t) => {
  const lit = (w) => w.all('uml-box').filter((b) => data(b, 'hop') === 'one').map((b) => data(b, 'id'));
  await t.test('files', async (s) => { const w = await world(s, {}, skills); await w.type('task 7'); assert.deepEqual(lit(w), [F(12)]); assert.deepEqual(w.pressed(), []); await w.type(''); assert.deepEqual(lit(w), []); });
  await t.test('the folders that hold one', async (s) => { const w = await world(s); await w.type('stones'); assert.deepEqual(lit(w), [PKG.past]); });
});
test('DFM-T7 s12 a pick in the search opens the group and the subfolder of the file', async (t) => {
  const w = await deepWorld(t, ''); await w.type('whales'); const id = data(w.seen('docs-search-row')[0], 'id'); await w.key('Enter'); assert.equal(w.view(), 'package'); assert.ok(w.file(id), 'its box stands'); assert.deepEqual(w.pressed(), [id]); assert.equal(data(w.panel(), 'id'), id); assert.equal(w.boxes('file').length, 75, 'the subfolder talks'); await w.tick(700); assert.ok(w.free(id)); assert.equal(w.view(), 'package', 'a file without links is not gathered'); assert.equal(w.location.hash, `#docs=file/${id}`);
});
test('DFM-T7 s12 search, address and a row of the panel follow the same rule', async (t) => {
  await t.test('search', async (s) => { const w = await world(s, far()); await w.type('log 99'); await w.key('Enter'); await w.tick(600); assert.equal(w.view(), 'near'); assert.equal(w.location.hash, `#docs=near/${FARTHEST}`); });
  await t.test('address', async (s) => { const w = await world(s, far(), `file/${FARTHEST}`); await w.tick(600); assert.equal(w.view(), 'near'); });
  await t.test('address, all in sight', async (s) => { const w = await world(s, {}, `file/${HUB}`); await w.tick(600); assert.equal(w.view(), 'package'); });
  await t.test('panel row', async (s) => { const w = await world(s, far(), logs); await w.press(w.file(F(96))); await w.links(); await w.tick(600); const row = w.seen('docs-panel-row').find((r) => data(r, 'id') === FAR); assert.ok(row); await w.press(row); await w.tick(600); assert.equal(w.location.hash, `#docs=near/${FAR}`); });
});

test('DFM-T7 s13 Esc undoes one layer for each press: list, panel, subfolder, group', async (t) => {
  const w = await deepWorld(t); assert.equal(w.boxes('file').length, 2); await w.press(sub(w, 'calls')); assert.equal(w.boxes('file').length, 90); assert.equal(w.location.hash, `#docs=${deep}`, 'a subfolder is not in the address'); await w.press(w.boxes('file')[0]); await w.tick(600); await w.type('call');
  const now = () => [w.seen('docs-search-row').length > 0, w.panel() !== null, w.view(), w.boxes('file').length]; assert.deepEqual(now(), [true, true, 'package', 90]); for (const want of [[false, true, 'package', 90], [false, false, 'package', 90], [false, false, 'package', 2], [false, false, 'homes', 0], [false, false, 'homes', 0]]) { await w.key('Escape'); assert.deepEqual(now(), want); }
});
test('DFM-T7 s13 N and the button of the panel open the neighbours; Backspace goes back', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); await w.press(w.one('docs-panel-near')); assert.equal(w.view(), 'near'); await w.key('Escape'); await w.key('Backspace'); assert.equal(w.view(), 'package'); w.all('uml-head', w.file(HUB))[0].focus(); await w.key('n'); assert.equal(w.view(), 'near'); assert.equal(w.location.hash, `#docs=near/${HUB}`); assert.equal(w.boxes('lost').length, 1, 'what was not found has one box');
});

test('DFM-T7 s14 a new stamp keeps the group, the subfolder, the pick and the chips', async (t) => {
  const w = await deepWorld(t); await w.press(w.kind('rule')); await w.press(sub(w, 'talks')); const id = w.ids('file')[3]; await w.press(w.file(id)); await w.tick(600); const map = docsMap({ deep: true, stamp: 's_00000002' }); map.files[70][4] = 'other words'; w.state.map = map; w.state.peek = { on: true, count: map.files.length, stamp: 's_00000002', reading: false, partial: false }; await w.tick(60_000); await w.settle();
  assert.ok(w.calls.some((c) => c.includes('have=s_00000001'))); assert.equal(w.boxes('file').length, 75); assert.deepEqual(w.pressed(), [id]); assert.equal(data(w.panel(), 'id'), id); assert.equal(w.kind('rule').getAttribute('aria-pressed'), 'false');
});

test('DFM-T7 s15 the status line counts the lines and the hops and names the way back', async (t) => {
  await t.test('start', async (s) => { const w = await world(s); assert.match(w.status(), /\b1 of 1 folder links?\b/); });
  await t.test('12 at most at rest', async (s) => { const one = [0, 4, 24, 64, 94, 194]; const extra = one.flatMap((a, i) => one.slice(i + 1).map((b) => [a, b, 2, 1, 5, [[0, 0, 1, 5]]])); /* a file of each of the six folders: 15 pairs */ const w = await world(s, { map: docsMap({ extra }) }); assert.equal(w.root.querySelectorAll('.uml-edge').length, 12); assert.match(w.status(), /\b12 of 15 folder links, point at a folder to see its own/); });
  await t.test('a folder under the pointer shows all its own lines, and they go again', async (s) => {
    const one = [0, 4, 24, 64, 94, 194]; const extra = one.flatMap((a, i) => one.slice(i + 1).map((b) => [a, b, 2, 1, 5, [[0, 0, 1, 5]]])); const w = await world(s, { map: docsMap({ extra }) }); const all = () => w.root.querySelectorAll('.uml-edge'); const own = (id) => all().filter((g) => [data(g, 'from'), data(g, 'to')].includes(id)).length; const id = w.ids('folder').find((x) => own(x) < 5); assert.ok(id, 'one whose lines are not all drawn at rest');
    await w.fire(w.box(id), 'pointerover'); await w.tick(200); assert.equal(own(id), 5); await w.fire(w.box(id), 'pointerout'); await w.tick(200); assert.equal(all().length, 12); });
  await t.test('hops', async (s) => { const w = await world(s, far(), logs); await w.press(w.file(F(96))); assert.match(w.status(), /1 hop 1, 2 hops 1/); });
  await t.test('near', async (s) => { const w = await world(s, {}, `near/${HUB}`); assert.match(w.status(), /Neighbours of skill-00\.md, Esc: back to Skills/); });
});
