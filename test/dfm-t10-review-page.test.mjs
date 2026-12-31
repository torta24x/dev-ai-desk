// DFM-T10 [sev:high] Dev Desk T-0251, rework 1: what the review of the Docs page found.
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T10 s2 the middle file goes while Flows or the neighbours are on show: back to its folder, with the note.
// DFM-T10 s3 new data: the same places keep the picture; other places keep the picked box in sight; an open menu stays while its box is there.
// DFM-T10 s6 "Only this folder" on a subfolder is only it, also in the neighbours; going up out of it ends it.
// DFM-T10 s7 the names of what the middle file does not find stay when another file is opened in the panel.
// DFM-T10 s8 a drag and typing in the search drop the 500 ms step. s9 the keyboard: Enter on a folder, a box out of sight, Show all.
// DFM-T10 s10 a double click while the file is still read asks for it once. s11 the words of the status line are whole in their title.
// DFM-T10 s12 a file asked for while the files are still read: said, asked again each second for the same pick only, 30 times at most, then a way to try again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, docsMap, docsWorld, F, FAR, FARTHEST, HUB, PKG } from './fixtures/docs/page.mjs';

const M = await import('../public/docs.js').catch((e) => ({ missing: e.message }));
const world = async (t, o = {}, tail = '', load = M) => { assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); const w = await docsWorld(t, load, o); await w.open(tail); return w; };
const skills = `map/${PKG.skills}`, logs = `map/${PKG.logs}`; const far = () => ({ map: docsMap({ far: true }), height: 360 });
const fresh = async (w, o, change = () => {}) => { const map = docsMap({ ...o, stamp: 's_00000002' }); change(map); w.state.map = map; w.state.peek = { on: true, count: map.files.length, stamp: 's_00000002', reading: false, partial: false }; await w.tick(60_000); await w.settle(); };
const gone = (map) => { map.files[4][0] = F(0xbeef); }; const active = (w) => data(w.document.activeElement?.closest?.('[data-testid="uml-box"]') ?? w.root, 'id');
const addLog = (map) => { const f = [...map.files[94]]; f[0] = F(0xcafe); f[2] = 'log-0a.md'; f[3] = 'docs/logs/log-0a.md'; map.files.push(f); map.heads.push([0]); map.packages[5].files++; map.homes[3].files++; };

test('DFM-T10 s2 the middle file goes while Flows are on show: Map leads to its folder and says so', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); await w.press(w.one('docs-seg-flows')); await fresh(w, {}, gone); await w.press(w.one('docs-seg-map')); assert.equal(w.view(), 'package'); assert.equal(w.boxes('file').length, 20); assert.match(w.status(), /no longer there/); assert.equal(w.location.hash, `#docs=${skills}`);
});
test('DFM-T10 s2 it goes while its neighbours are on show', async (t) => { const w = await world(t, {}, `near/${HUB}`); await fresh(w, {}, gone); assert.equal(w.view(), 'package'); assert.match(w.status(), /no longer there/); assert.equal(w.location.hash, `#docs=${skills}`); });
test('DFM-T10 s2 its folder is gone too: the start', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); await w.press(w.one('docs-seg-flows')); await fresh(w, {}, (m) => { gone(m); m.packages[1].id = 'p_00000000dead'; }); await w.press(w.one('docs-seg-map')); assert.equal(w.view(), 'homes'); assert.match(w.status(), /no longer there/);
});

const revealed = async (t) => { const w = await world(t, far(), logs); const was = w.place(); const id = w.ids('file').at(-2); await w.press(w.one('docs-search')); await w.type('log 97'); await w.key('Enter'); await w.tick(700); assert.ok(w.free(F(192)), `the picked box is in sight, ${id}`); assert.notEqual(w.place(), was); return w; };
test('DFM-T10 s3 new data in the same places: the same nodes, the picture stays', async (t) => {
  const w = await revealed(t); const place = w.place(), node = w.box(F(192)); await fresh(w, { far: true }, (m) => { m.files[191][11] = 3; }); assert.ok(w.calls.some((c) => c.includes('have=s_00000001'))); assert.match(w.box(F(192)).textContent, /3 missing/, 'the new data is shown'); assert.equal(w.place(), place); assert.equal(w.box(F(192)), node);
});
test('DFM-T10 s3 the places change: the picked box is in sight again', async (t) => { const w = await revealed(t); await fresh(w, { far: true }, addLog); assert.equal(w.boxes('file').length, 101); assert.ok(w.free(F(192))); assert.deepEqual(w.pressed(), [F(192)]); });
test('DFM-T10 s3 an open menu stays while its box is there', async (t) => {
  await t.test('same places', async (s) => { const w = await world(s, {}, logs); await w.right(w.box(FAR)); await fresh(w, {}, (m) => { m.files[191][5] = 999; }); assert.equal(w.entries().length, 3); });
  await t.test('other places', async (s) => { const w = await world(s, {}, logs); await w.right(w.box(FAR)); await fresh(w, {}, addLog); assert.equal(w.entries().length, 3); await w.press(w.entry('Copy path')); assert.deepEqual(w.copied, ['docs/logs/log-0.md']); });
  await t.test('the box is gone', async (s) => { const w = await world(s, {}, skills); await w.right(w.box(HUB)); await fresh(w, {}, gone); assert.equal(w.menu(), null); });
});

test('DFM-T10 s6 only a subfolder: its files, also in the neighbours; one step up ends it', async (t) => {
  const link = [265, 355, 2, 1, 4, [[0, 0, 1, 4]]]; const w = await world(t, { map: docsMap({ deep: true, extra: [link, [265, 266, 2, 1, 5, [[0, 0, 1, 5]]]] }) }, `map/${PKG.deep}`); const all = w.state.map.files.length; const calls = w.box(`${PKG.deep}/calls`); await w.right(calls); await w.press(w.entry('Only this folder'));
  assert.equal(w.boxes('file').length, 90); assert.match(w.seen('docs-only')[0].textContent, /Only: calls/); assert.match(w.status(), new RegExp(`\\b90 of ${all} files`)); assert.equal(w.boxes('folder').length, 0);
  w.all('uml-head', w.box(F(266)))[0].focus(); await w.key('n'); assert.equal(w.view(), 'near'); assert.deepEqual(w.ids('file').sort(), [F(266), F(267)]); assert.match(w.seen('docs-only')[0].textContent, /Only: calls/, 'the chip still names it'); assert.match(w.status(), new RegExp(`\\b90 of ${all} files`));
  await w.key('Escape'); assert.equal(w.boxes('file').length, 90); await w.key('Escape'); assert.equal(w.view(), 'package'); assert.equal(w.seen('docs-only').length, 0); assert.equal(w.boxes('file').length, 2); assert.equal(w.boxes('folder').length, 2);
});

const onlyCalls = async (t) => { const w = await world(t, { map: docsMap({ deep: true }) }, `map/${PKG.deep}`); await w.right(w.box(`${PKG.deep}/calls`)); await w.press(w.entry('Only this folder')); assert.equal(w.boxes('file').length, 90); return w; };
test('DFM-T10 s6 a file outside the subfolder ends "Only", a file in it does not', async (t) => {
  const w = await onlyCalls(t); await w.type('call 7'); await w.key('Enter'); assert.equal(w.seen('docs-only').length, 1); await w.type('whales'); await w.key('Enter'); assert.equal(w.seen('docs-only').length, 0); assert.equal(w.boxes('file').length, 75); assert.ok(!/ of \d+ files/.test(w.status()));
});
test('DFM-T10 s6 another folder by the address ends it; after a view of Flows it is still there', async (t) => {
  const w = await onlyCalls(t); await w.press(w.one('docs-seg-flows')); await w.press(w.one('docs-seg-map')); assert.equal(w.boxes('file').length, 90); assert.match(w.seen('docs-only')[0].textContent, /Only: calls/); const p = w.page.open(`map/${PKG.deep}`); await w.settle(); await p; assert.equal(w.seen('docs-only').length, 0); assert.equal(w.boxes('folder').length, 2);
});
test('DFM-T10 s6 the subfolder is gone after new data: the group is shown, not an empty picture', async (t) => {
  const w = await onlyCalls(t); await fresh(w, { deep: true }, (m) => { for (const f of m.files) f[3] = f[3].replace('docs/deep/calls/', 'docs/deep/rings/'); }); assert.equal(w.seen('docs-only').length, 0); assert.ok(w.box(`${PKG.deep}/rings`)); assert.equal(w.boxes('file').length, 2); assert.equal(w.view(), 'package');
});

test('DFM-T10 s7 another file in the panel does not take the names from the middle file', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); const lost = () => w.boxes('lost')[0].textContent; assert.match(lost(), /gone\.md/); await w.press(w.file(F(6))); await w.tick(700); assert.equal(w.location.hash, `#docs=near/${HUB}`); assert.equal(data(w.panel(), 'id'), F(6)); assert.match(lost(), /gone\.md/); await w.key('Escape'); assert.match(lost(), /gone\.md/);
});

test('DFM-T10 s8 a drag within the 500 ms drops the step', async (t) => { const w = await world(t, far(), logs); await w.press(w.file(FAR)); await w.press(w.root.querySelector('.brzbox'), { to: [160, 340] }); await w.tick(1000); assert.equal(w.view(), 'package'); assert.deepEqual(w.pressed(), [FAR]); });
test('DFM-T10 s8 typing in the search within the 500 ms drops the step', async (t) => { const w = await world(t, far(), logs); await w.press(w.file(FAR)); await w.type('log'); await w.tick(1000); assert.equal(w.view(), 'package'); assert.ok(w.seen('docs-search-row').length > 0, 'the list stays open'); });

test('DFM-T10 s9 Enter on a folder: the focus is on its first box', async (t) => {
  await t.test('group', async (s) => { const w = await world(s); await w.enter(PKG.skills); assert.equal(w.view(), 'package'); assert.equal(active(w), w.ids('file')[0]); });
  await t.test('subfolder', async (s) => { const w = await world(s, { map: docsMap({ deep: true }) }, `map/${PKG.deep}`); await w.enter(`${PKG.deep}/calls`); assert.equal(active(w), w.ids('file')[0]); });
});
test('DFM-T10 s9 the keyboard brings a box into sight, a press of the pointer moves nothing', async (t) => {
  const w = await world(t, far(), logs); const head = (id) => w.all('uml-head', w.box(id))[0]; const go = async (id) => { head(id).focus(); await w.fire(head(id), 'focusin'); await w.settle(); }; await w.key('Tab'); assert.ok(!w.free(FARTHEST)); await go(FARTHEST); assert.ok(w.free(FARTHEST));
  const place = w.place(); await w.fire(w.box(FAR), 'pointerdown', { button: 0, pointerId: 1 }); await go(FAR); assert.equal(w.place(), place);
});
test('DFM-T10 s9 Show all gives the focus back to the box of the menu', async (t) => {
  const w = await world(t, {}, skills); await w.right(w.box(F(7))); await w.press(w.entry('Only this folder')); assert.equal(active(w), F(7)); await w.press(w.seen('docs-only-all')[0]); assert.equal(w.seen('docs-only').length, 0); assert.equal(active(w), F(7));
});
test('DFM-T10 s9 only a folder from the start: the focus goes to its first box, and Show all keeps it there', async (t) => { const w = await world(t); await w.right(w.box(PKG.skills)); await w.press(w.entry('Only this folder')); assert.equal(active(w), w.ids('file')[0]); await w.press(w.seen('docs-only-all')[0]); assert.equal(active(w), w.ids('file')[0]); });

test('DFM-T10 s10 a double click while the file is still read asks for it once', async (t) => {
  let go; const held = new Promise((r) => { go = r; }); const slow = { mountDocs: (o) => M.mountDocs({ ...o, api: async (m, p) => { const out = await o.api(m, p); if (p.includes(HUB)) await held; return out; } }) };
  const w = await world(t, {}, skills, slow); await w.double(w.file(HUB)); assert.equal(w.tabNow(), 'text'); go(); await w.settle(); assert.equal(w.asked(/docs\/file/), 1); assert.match(w.one('docs-panel-text').textContent, new RegExp(HUB)); assert.equal(w.tabNow(), 'text');
});
test('DFM-T10 s11 the names in the status line can be cut: each has its words whole in the title', async (t) => {
  const w = await world(t); const same = (id) => { const n = w.one(id); assert.ok(n.textContent); assert.equal(n.title, n.textContent); }; same('docs-status-lines'); const near = w.page.open(`near/${HUB}`); await w.settle(); await near; same('docs-status-way'); await w.press(w.one('docs-crumb').querySelectorAll('button')[0]); same('docs-status-lines'); assert.equal(w.one('docs-status-way').title, '', 'it goes with its text');
});

const READING = { on: true, reading: true }; const askedFor = (w, id) => w.calls.filter((c) => c.includes(`docs/file?id=${id}`)).length; const textOf = (w) => w.one('docs-panel-text').textContent;
const slowWorld = (t, tail = skills, answer = READING) => world(t, { files: { [HUB]: answer } }, tail);
test('DFM-T10 s12 still reading, then the text', async (t) => {
  const w = await slowWorld(t); await w.double(w.file(HUB)); assert.match(w.status(), /Still reading the files/); assert.doesNotMatch(textOf(w), /undefined|could not/); assert.equal(askedFor(w, HUB), 1); await w.tick(1000); await w.settle(); assert.equal(askedFor(w, HUB), 2); delete w.state.files[HUB]; await w.tick(1000); await w.settle();
  assert.match(textOf(w), new RegExp(`File ${HUB}`)); assert.equal(w.tabNow(), 'text'); assert.doesNotMatch(w.status(), /Still reading/); const n = w.calls.length; await w.tick(5000); assert.equal(w.calls.length, n, 'it stops with the text');
});
test('DFM-T10 s12 another pick, Esc, another tab: it asks no more and the old answer does not land', async (t) => {
  await t.test('another pick', async (s) => { const w = await slowWorld(s); await w.press(w.file(HUB)); await w.press(w.file(F(6))); delete w.state.files[HUB]; await w.tick(1000); await w.tick(5000); assert.equal(askedFor(w, HUB), 1); assert.match(textOf(w), new RegExp(F(6))); assert.doesNotMatch(w.status(), /Still reading/); });
  await t.test('Esc', async (s) => { const w = await slowWorld(s); await w.press(w.file(HUB)); await w.key('Escape'); await w.tick(5000); assert.equal(askedFor(w, HUB), 1); assert.equal(w.panel(), null); assert.doesNotMatch(w.status(), /Still reading/); });
  await t.test('another tab', async (s) => { const w = await slowWorld(s); await w.press(w.file(HUB)); w.page.hide(); await w.tick(5000); assert.equal(askedFor(w, HUB), 1); });
  await t.test('a second click on it adds no second timer', async (s) => { const w = await slowWorld(s); await w.press(w.file(HUB)); await w.press(w.file(HUB)); await w.tick(1000); await w.settle(); assert.equal(askedFor(w, HUB), 2); });
});
const triedAgain = async (w) => { const b = w.seen('docs-status-again')[0]; assert.ok(b, 'the button'); assert.match(textOf(w), /could not be read/); assert.match(w.status(), /could not be read/); assert.doesNotMatch(w.status(), /Still reading/); const n = askedFor(w, HUB); await w.tick(5000); assert.equal(askedFor(w, HUB), n, 'it asks no more'); delete w.state.files[HUB]; await w.press(b); assert.match(textOf(w), new RegExp(`File ${HUB}`)); assert.equal(w.seen('docs-status-again').length, 0); assert.doesNotMatch(w.status(), /could not/); };
test('DFM-T10 s12 a scan that failed: said at once, with Try again', async (t) => { const w = await slowWorld(t, skills, { ...READING, failed: 'scan_timeout' }); await w.press(w.file(HUB)); assert.equal(askedFor(w, HUB), 1); await triedAgain(w); });
test('DFM-T10 s12 after 30 tries it stops', async (t) => { const w = await slowWorld(t); await w.press(w.file(HUB)); for (let i = 0; i < 40; i++) await w.tick(1000); assert.equal(askedFor(w, HUB), 30); await triedAgain(w); });
test('DFM-T10 s12 the middle file without a panel: its names come when the files are read; the start drops it', async (t) => {
  await t.test('names', async (s) => { const w = await slowWorld(s, `near/${HUB}`); assert.equal(w.panel(), null); assert.match(w.status(), /Still reading the files/); delete w.state.files[HUB]; await w.tick(1000); await w.settle(); assert.match(w.boxes('lost')[0].textContent, /gone\.md/); assert.doesNotMatch(w.status(), /Still reading/); });
  await t.test('left', async (s) => { const w = await slowWorld(s, `near/${HUB}`); await w.key('Escape'); await w.key('Escape'); assert.equal(w.view(), 'homes'); await w.tick(5000); assert.equal(askedFor(w, HUB), 1); assert.doesNotMatch(w.status(), /Still reading/); });
  await t.test('a neighbour is picked meanwhile', async (s) => { const w = await slowWorld(s, `near/${HUB}`); await w.press(w.file(F(6))); delete w.state.files[HUB]; await w.tick(1000); await w.settle(); assert.match(textOf(w), new RegExp(F(6))); assert.match(w.boxes('lost')[0].textContent, /gone\.md/); });
});
test('DFM-T10 s12 the way to try again stays when the file moves to the middle, and beside the middle file', async (t) => {
  const failed = { ...READING, failed: 'scan_timeout' };
  await t.test('gathered', async (s) => { const w = await world(s, { ...far(), files: { [FAR]: failed } }, logs); await w.press(w.file(FAR)); await w.tick(700); assert.equal(w.view(), 'near'); assert.equal(w.seen('docs-status-again').length, 1); assert.equal(askedFor(w, FAR), 1); });
  await t.test('a neighbour', async (s) => { const w = await world(s, { files: { [HUB]: READING, [F(6)]: failed } }, `near/${HUB}`); await w.press(w.file(F(6))); await w.tick(700); assert.equal(w.seen('docs-status-again').length, 1); });
});
test('DFM-T10 s12 the server holds the answer up to 15 s: "still reading" for a file that is no longer picked says nothing and asks nothing', async (t) => {
  let go; const held = new Promise((r) => { go = r; }); const slow = { mountDocs: (o) => M.mountDocs({ ...o, api: async (m, p) => { const out = await o.api(m, p); if (p.includes(HUB)) await held; return out; } }) };
  const w = await world(t, { files: { [HUB]: READING } }, skills, slow); await w.press(w.file(HUB)); await w.press(w.file(F(6))); go(); await w.settle(); assert.doesNotMatch(w.status(), /Still reading/); await w.tick(5000); assert.equal(askedFor(w, HUB), 1); assert.match(textOf(w), new RegExp(F(6)));
});
// DFM-T10 rework 2: s13 the live region says that the middle file is gone. s14 "[hidden]" has a row in the Key. s15 with "Only this folder" the panel and the status say how many relations go outside.
test('DFM-T10 s13 the middle file goes while it is on show, or while Flows are: the live region says so', async (t) => {
  await t.test('on show', async (s) => { const w = await world(s, {}, `near/${HUB}`); await fresh(w, {}, gone); assert.match(w.one('docs-live').textContent, /no longer there/); });
  await t.test('with a search in the box', async (s) => { const w = await world(s, {}, `near/${HUB}`); await w.type('task'); await fresh(w, {}, gone); assert.match(w.one('docs-live').textContent, /no longer there/); });
  await t.test('Flows', async (s) => { const w = await world(s, {}, `near/${HUB}`); await w.press(w.one('docs-seg-flows')); await fresh(w, {}, gone); await w.press(w.one('docs-seg-map')); assert.match(w.one('docs-live').textContent, /no longer there/); });
});
test('DFM-T10 s14 the Key says what [hidden] is, once', async (t) => { const w = await world(t); const rows = [...w.one('docs-key-list').children].map((r) => r.textContent).filter((x) => x.includes('[hidden]')); assert.equal(rows.length, 1); assert.match(rows[0], /may hold a secret/); });
test('DFM-T10 s15 only one folder: the panel and the status say how many relations go outside, and stop with Show all', async (t) => {
  const w = await world(t, {}, skills); const out = () => w.seen('docs-panel-outside').map((n) => n.textContent); await w.press(w.file(HUB)); await w.links(); assert.deepEqual(out(), []); assert.doesNotMatch(w.status(), /outside/); await w.key('Escape');
  await w.right(w.file(HUB)); await w.press(w.entry('Only this folder')); await w.press(w.file(HUB)); assert.deepEqual(out(), ['2 outside this folder']); assert.match(w.panel().textContent, /Relations 5/, 'one goes out, one comes in, of these'); assert.match(w.status(), /1 hop 3, 2 hops \d+, 2 outside this folder/);
  await w.press(w.file(F(6))); assert.deepEqual(out(), [], 'none for a file whose links stay inside'); assert.doesNotMatch(w.status(), /outside/); await w.press(w.file(HUB)); await w.press(w.seen('docs-only-all')[0]); assert.deepEqual(out(), []); assert.doesNotMatch(w.status(), /outside/); assert.equal(data(w.panel(), 'id'), HUB);
});
test('DFM-T10 s15 a subfolder, and the neighbours without a panel', async (t) => {
  const at = [[0, 0, 1, 4]]; const w = await world(t, { map: docsMap({ deep: true, extra: [[264, 354, 2, 1, 4, at], [264, 265, 2, 1, 5, at]] }) }, `map/${PKG.deep}`); await w.right(w.box(`${PKG.deep}/calls`)); await w.press(w.entry('Only this folder')); w.all('uml-head', w.box(F(265)))[0].focus(); await w.key('n');
  assert.equal(w.view(), 'near'); assert.equal(w.panel(), null); assert.match(w.status(), /1 outside this folder/); await w.enter(F(265)); await w.links(); assert.deepEqual(w.seen('docs-panel-outside').map((n) => n.textContent), ['1 outside this folder']);
});
