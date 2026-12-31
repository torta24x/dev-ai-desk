// DOC-T13 [sev:high] Dev Desk T-0241: using the Docs page: pick, neighbours, search, chips, the panel, the keys, and fresh data while it is open.
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T13 s1 the folders; a click opens one; the breadcrumb goes back. s2 a second click drops the reveal of the first.
// DOC-T13 s3 N opens the neighbours, with one box for what was not found; Backspace goes up. s4 Esc undoes one layer for each press, four in all.
// DOC-T13 s5 a click on the empty stage closes the panel, a drag does not. s6 chips: off and on again, "n of all".
// DOC-T13 s7 search over closed packages; list keys; a pick opens the way. s8 the search text is never in the address, in storage or in a request.
// DOC-T13 s9 the panel: Out and In, a row picks, four words for what did not resolve; the lists are open at first, a folded one is hidden, a closed panel forgets its file. s10 text is text. s11 400 lines, then all; cut and hidden columns are said.
// DOC-T13 s12 changed on disk: said, not swapped, Reload. s13 the file is gone. s14 a new stamp keeps the view. s15 it asks only while shown and watched.
// DOC-T13 s16 a slow answer for a file that is no longer picked is dropped. s17 what was left out is a count that opens its reasons. s18 the page files: text only, no search text kept.
// Delta 2026-12-25 (T-0251, the map): boxes are uml-box and a folder opens by itself: s1 to s4, s6, s7, s14, s18 follow it. A double click opens the text and no longer the neighbours; it, the marks, the 500 ms and the search marks are held by DFM-T7.
// The 12 lines at the start and the button for the rest: DFM-T5 s2 and DFM-T7 s15 (point at a folder; no button). A purpose is not on the box any more.
// Delta 2026-12-25 (T-0251): s9 and s11 follow the new panel: Out and In are open at first (they were folded), and the text with its notes stands on the tab Text.
// Delta 2026-12-29 (T-0330): the Map starts with the folders; Docs starts with Agent levels (LVL-T3). Owner 12-29 "I think documentation needs an update ... I need it to be like a graph format ... Think it from a customer user perspective". The fixture opens the Map by its tail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BURIED, data, docsMap, docsWorld, F, fileOf, HUB, PKG, TOTAL, walk } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..');
const M = await import('../public/docs.js').catch((e) => ({ missing: e.message }));
const world = async (t, o = {}, tail = '') => { assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); const w = await docsWorld(t, M, o); await w.open(tail); return w; };
const skills = `map/${PKG.skills}`; const bg = (w) => w.root.querySelector('.brzbox') ?? w.one('docs-stage');

test('DOC-T13 s1 the folders, one open folder, and the way back', async (t) => {
  const w = await world(t); assert.equal(w.view(), 'homes'); assert.equal(w.boxes('folder').length, 6); assert.equal(w.boxes('file').length, 0, 'no file at first');
  await w.pack('skills'); assert.equal(w.view(), 'package'); assert.equal(w.boxes('file').length, 20); assert.equal(w.panel(), null); assert.match(w.one('docs-live').textContent, /Skills.*20 files/);
  const back = walk(w.one('docs-crumb')).find((n) => data(n, 'to') === 'homes'); assert.ok(back, 'a step of the breadcrumb'); await w.press(back); assert.equal(w.view(), 'homes');
});

test('DOC-T13 s2 the reveal of the first click is dropped by a second one', async (t) => {
  const w = await world(t, {}, skills); const lone = w.ids('file').filter((id) => ![HUB, F(6), F(7), F(8)].includes(id)); const under = lone.find((id) => w.rect(w.file(id)).right > 1872 - 560 + 60), free = lone.find((id) => w.rect(w.file(id)).right < 1000); assert.ok(under && free); const place = w.place();
  await w.press(w.file(under)); await w.tick(150); await w.press(w.file(free)); await w.tick(1000); assert.equal(w.place(), place, 'the box of the second click is in sight, so nothing moves'); assert.deepEqual(w.pressed(), [free]);
});

test('DOC-T13 s3 N opens the neighbours; Backspace goes up; the search box types', async (t) => {
  const on = (w) => w.all('uml-head', w.file(HUB))[0].focus();
  await t.test('N, Backspace', async (s) => { const w = await world(s, {}, skills); on(w); await w.key('n'); assert.equal(w.view(), 'near'); await w.key('Backspace'); assert.equal(w.view(), 'package'); await w.key('Backspace'); assert.equal(w.view(), 'homes'); });
  await t.test('Backspace in the search box is typing', async (s) => { const w = await world(s, {}, skills); w.one('docs-search').focus(); await w.key('Backspace'); assert.equal(w.view(), 'package'); w.one('docs-search').focus(); await w.key('n'); assert.equal(w.view(), 'package'); });
  await t.test('/ goes to the search box', async (s) => { const w = await world(s, {}, skills); on(w); await w.key('/'); assert.equal(w.document.activeElement, w.one('docs-search')); });
});

test('DOC-T13 s3 the neighbours show what did not resolve in one box: missing and ambiguous, never outside or not found here', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); await w.settle(); const lost = w.boxes('lost'); assert.equal(lost.length, 1); const words = lost[0].textContent; assert.match(words, /Not found 2/); assert.match(words, /gone\.md/); assert.match(words, /review/); assert.doesNotMatch(words, /run\.sh|docs\/x\/plan/);
});

test('DOC-T13 s4 Esc undoes one layer for each press: list, panel, neighbours, folder', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); await w.press(w.file(HUB)); await w.type('skill'); const now = () => [w.seen('docs-search-row').length > 0, w.panel() !== null, w.view()]; assert.deepEqual(now(), [true, true, 'near'], 'all four layers are open');
  for (const want of [[false, true, 'near'], [false, false, 'near'], [false, false, 'package'], [false, false, 'homes'], [false, false, 'homes']]) { await w.key('Escape'); assert.deepEqual(now(), want); }
});

test('DOC-T13 s5 a click on the empty stage closes the panel, a drag does not', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); assert.ok(w.panel()); await w.press(bg(w), { to: [160, 340] }); assert.ok(w.panel(), 'a drag moves the picture and closes nothing'); assert.equal(w.view(), 'package'); await w.tick(400);
  await w.press(bg(w)); assert.equal(w.panel(), null); assert.deepEqual(w.pressed(), [], 'nothing is picked any more'); assert.equal(w.view(), 'package', 'the package stays open');
  await w.press(w.file(HUB)); await w.press(w.one('docs-panel-out')); assert.ok(w.panel(), 'a click in the panel'); await w.press(w.one('docs-panel-close')); assert.equal(w.panel(), null);
});

// Delta 2026-12-25 (T-0246 point 10): one chip for each home WITH FILES (it was one for each home); a home with 0 files took room and did nothing. DOC-T15 holds the rest.
test('DOC-T13 s6 chips: one per home with files; off and on again; the counts read "n of all"', async (t) => {
  const map = docsMap(); map.homes.push({ ...map.homes[0], id: 'dock', label: 'Dock', files: 0 }); const w = await world(t, { map }); assert.deepEqual(w.all('docs-chip').map((c) => [data(c, 'home'), c.getAttribute('aria-pressed')]), [['rules', 'true'], ['skills', 'true'], ['notes', 'true'], ['alpha', 'true']]); assert.match(w.chip('skills').textContent, /Skills\s*20/); assert.ok(!/ of /.test(w.all('docs-chip').map((c) => c.textContent).join('|')));
  await w.press(w.chip('alpha')); assert.equal(w.chip('alpha').getAttribute('aria-pressed'), 'false'); assert.equal(w.box(PKG.logs), null); assert.equal(w.boxes('folder').length, 3); assert.match(w.root.textContent, new RegExp(`\\b64 of ${TOTAL}\\b`));
  await w.press(w.chip('alpha')); assert.equal(w.boxes('folder').length, 6); assert.ok(!w.root.textContent.includes(` of ${TOTAL}`));
});

test('DOC-T13 s7 search finds a file of a closed package, and a pick opens the way to it', async (t) => {
  const w = await world(t); assert.equal(w.one('docs-search-list')?.getAttribute('role') ?? 'listbox', 'listbox'); await w.type('STONES counting'); const rows = () => w.seen('docs-search-row'); assert.deepEqual(rows().map((r) => data(r, 'id')), [BURIED], 'all words, any case, in the purpose'); assert.match(w.one('docs-match').textContent, new RegExp(`1 of ${TOTAL}`));
  await w.key('Enter'); assert.equal(w.view(), 'package'); assert.ok(w.file(BURIED), 'its folder is open, though it is in the archive'); assert.deepEqual(w.pressed(), [BURIED]); assert.equal(data(w.panel(), 'id'), BURIED); assert.equal(rows().length, 0, 'the list is closed');
});
test('DOC-T13 s7 the list: 8 rows and "n more", arrows, Enter, Tab', async (t) => {
  const w = await world(t); await w.type('skill'); const rows = () => w.seen('docs-search-row'); assert.equal(rows().length, 8); assert.match(w.one('docs-search-list').textContent, /12 more/); await w.key('ArrowDown'); await w.key('ArrowDown'); await w.key('ArrowUp'); const on = rows().filter((r) => r.getAttribute('aria-selected') === 'true'); assert.equal(on.length, 1); const id = data(on[0], 'id');
  await w.key('Enter'); assert.deepEqual(w.pressed(), [id]); await w.type('note'); await w.key('Tab'); assert.equal(rows().length, 0, 'Tab leaves the list'); await w.type('no such words'); assert.equal(rows().length, 0); assert.match(w.one('docs-match').textContent, new RegExp(`0 of ${TOTAL}`));
});
test('DOC-T13 s8 the search text stays in the box: not in the address, storage or a request', async (t) => {
  const w = await world(t); await w.type('stones'); const all = () => JSON.stringify([w.location.hash, [...w.kept], w.calls]); assert.ok(!all().includes('stones')); await w.key('Enter'); assert.ok(!all().includes('stones')); assert.equal(w.location.hash, `#docs=file/${BURIED}`);
});

const textTab = async (w) => { const b = w.all('docs-panel-tab').find((n) => data(n, 'tab') === 'text'); assert.ok(b, 'the tab Text'); await w.press(b); };
test('DOC-T13 s9 the panel: Out and In, a row picks its file, four words for what did not resolve', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); await w.links(); const p = w.panel(); assert.match(w.one('docs-panel-head').textContent, /skill-00\.md/); const [out, into] = ['docs-panel-out', 'docs-panel-in'].map((x) => w.one(x)); assert.match(out.textContent, /Out\s*3/); assert.match(into.textContent, /In\s*2/);
  assert.equal(out.getAttribute('aria-expanded'), 'true', 'open at first'); const rows = w.seen('docs-panel-row').filter((r) => data(r, 'side') === 'out');
  for (const [why, word] of [['missing', /missing/], ['ambiguous', /ambiguous/], ['outside', /outside/], ['notHere', /not found here/]]) { const r = rows.find((x) => data(x, 'why') === why); assert.ok(r, why); assert.match(r.textContent, word); for (const other of [/missing/, /ambiguous/, /outside/, /not found here/]) if (String(other) !== String(word)) assert.ok(!other.test(r.textContent), `${why} says one word only`); }
  const to = rows.find((r) => data(r, 'id') === F(6)); assert.ok(to, 'a link that resolves'); assert.match(to.textContent, /skill-01\.md/); await w.press(to); assert.equal(data(w.panel(), 'id'), F(6)); assert.deepEqual(w.pressed(), [F(6)]); assert.ok(p);
  await w.press(w.one('docs-panel-near')); assert.equal(w.view(), 'near');
});

test('DOC-T13 s9 a folded list is not on the page, and a closed panel keeps nothing of its file', async (t) => {
  const lines = Array.from({ length: 900 }, (_, i) => `row ${i + 1};`).join('\n'); const w = await world(t, { files: { [HUB]: fileOf(HUB, { text: lines, lines: 900 }) } }, skills); await w.press(w.file(HUB)); const el = w.panel(); const lists = () => walk(el).filter((n) => n.classList.contains('docs-panel-rows')).map((n) => n.hidden);
  assert.deepEqual(lists(), [false, false], 'Out and In are open'); await w.press(w.one('docs-panel-out')); assert.deepEqual(lists(), [true, false]); await w.press(w.one('docs-panel-in')); assert.deepEqual(lists(), [true, true], 'both folded: no empty box'); assert.equal(w.all('docs-panel-row').length, 0);
  await textTab(w); await w.press(w.one('docs-panel-all')); await w.press(w.one('docs-panel-close')); assert.equal(w.panel(), null); assert.equal(data(el, 'id'), undefined, 'no id on a closed panel'); assert.equal(el.children.length, 0);
  await w.press(w.file(HUB)); assert.deepEqual(lists(), [false, false], 'opened again both are open'); await textTab(w); assert.equal(w.seen('docs-panel-all').length, 1, 'and at the first 400 lines');
});

test('DOC-T13 s10 markup in a name, a purpose or a file stays text', async (t) => {
  const evil = '<img src=x onerror=alert(1)><b>x</b>'; const map = docsMap(); map.files[4][2] = evil; map.files[4][4] = evil; const w = await world(t, { map, files: { [HUB]: fileOf(HUB, { text: evil }) } }, skills); await w.press(w.file(HUB));
  assert.ok(w.file(HUB).textContent.includes(evil)); assert.equal(w.one('docs-panel-text').textContent.trim(), evil); await w.type('onerror'); assert.equal(w.seen('docs-search-row').length, 1); assert.equal(walk(w.root).filter((n) => ['IMG', 'B', 'SCRIPT'].includes(String(n.tagName).toUpperCase())).length, 0);
});

test('DOC-T13 s11 the first 400 lines, then all; cut and hidden columns are said', async (t) => {
  const lines = Array.from({ length: 900 }, (_, i) => `row ${i + 1};`).join('\n'); const w = await world(t, { files: { [HUB]: fileOf(HUB, { text: lines, lines: 2140, bytes: 301220, shownBytes: 262144, cut: true, secretColumns: true }) } }, skills); await w.press(w.file(HUB)); await textTab(w);
  const body = () => w.one('docs-panel-text').textContent; assert.ok(body().includes('row 400;') && !body().includes('row 401;')); assert.match(w.seen('docs-panel-all')[0].textContent, /Show all/); assert.match(w.seen('docs-panel-cut')[0].textContent, /Cut at 256 KB/); assert.match(w.seen('docs-panel-secret')[0].textContent, /secret columns are hidden/i); await w.press(w.one('docs-panel-all')); assert.ok(body().includes('row 900;')); assert.equal(w.seen('docs-panel-all').length, 0);
  await w.press(w.file(F(6))); await textTab(w); assert.equal(w.seen('docs-panel-all').length + w.seen('docs-panel-cut').length + w.seen('docs-panel-secret').length, 0, 'a short whole file says nothing');
});

const later = (w, change) => { const map = docsMap({ stamp: 's_00000002' }); change(map); w.state.map = map; w.state.peek = { on: true, count: map.files.length, stamp: 's_00000002', reading: false, partial: false }; };
const poll = async (w) => { await w.tick(60_000); await w.settle(); };
test('DOC-T13 s11 a file whose links were not all read says so, another one does not', async (t) => {
  const w = await world(t, { files: { [HUB]: fileOf(HUB, { linksCut: true }) } }, skills); await w.press(w.file(HUB)); assert.match(w.panel().textContent, /Not all links read/); await w.press(w.file(F(6))); assert.ok(!/Not all links read/.test(w.panel().textContent));
});

test('DOC-T13 s12 a changed file is said, not swapped; Reload shows the new text', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); const old = w.one('docs-panel-text').textContent; later(w, (m) => { m.files[4][7] = 'r_00000002'; }); w.state.files[HUB] = fileOf(HUB, { rev: 'r_00000002', text: 'the new words' }); await poll(w);
  assert.notEqual(data(w.panel(), 'changed') ?? 'false', 'false', 'data-changed'); assert.match(w.panel().textContent, /Changed on disk/); assert.equal(w.one('docs-panel-text').textContent, old); await w.press(w.seen('docs-panel-reload')[0]); assert.match(w.one('docs-panel-text').textContent, /the new words/); assert.ok(!/Changed on disk/.test(w.panel().textContent));
});
test('DOC-T13 s13 a file that is gone is said', async (t) => {
  const w = await world(t, {}, skills); const last = F(24); await w.press(w.file(last)); later(w, (m) => { m.files[23][0] = F(0xbeef); }); w.state.files[last] = null; await poll(w); assert.match(w.panel().textContent, /no longer there/i); assert.equal(w.view(), 'package'); assert.equal(w.file(last), null);
});
test('DOC-T13 s14 a new stamp keeps the package, the pick, the chips and the search', async (t) => {
  const w = await world(t); await w.press(w.chip('notes')); await w.pack('skills'); await w.press(w.file(HUB)); await w.type('task'); await w.key('Escape'); later(w, (m) => { m.files[6][4] = 'A fresh purpose of task 2'; }); await poll(w);
  assert.equal(w.view(), 'package'); assert.deepEqual(w.pressed(), [HUB]); assert.equal(w.chip('notes').getAttribute('aria-pressed'), 'false'); assert.equal(w.one('docs-search').value, 'task'); assert.equal(data(w.panel(), 'id'), HUB); assert.ok(!/Changed on disk/.test(w.panel().textContent)); assert.ok(w.calls.some((c) => c.includes('have=s_00000001')), 'it names the map it has');
});

test('DOC-T13 s15 it asks again only while the page is shown and somebody watches', async (t) => {
  const w = await world(t); const n = () => w.asked(/peek=1/); let was = n(); await poll(w); assert.equal(n(), was + 1); const maps = w.asked(/docs\/map/); await poll(w); assert.equal(w.asked(/docs\/map/), maps, 'the same stamp: no new map'); w.state.watching = false; was = n(); await poll(w); await poll(w); assert.equal(n(), was, 'nobody watches');
  w.state.watching = true; w.page.hide(); await poll(w); await poll(w); assert.equal(n(), was, 'another tab is open'); const p = w.page.show(); await w.settle(); await p; was = n(); await poll(w); assert.equal(n(), was + 1, 'one timer after a second show');
});

test('DOC-T13 s16 the late answer of a file that is no longer picked is dropped', async (t) => {
  assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); let go; const held = new Promise((r) => { go = r; }); const real = M.mountDocs; const slow = { mountDocs: (o) => real({ ...o, api: async (m, p) => { const out = await o.api(m, p); if (p.includes(HUB)) await held; return out; } }) };
  const w = await docsWorld(t, slow); await w.open(skills); await w.press(w.file(HUB)); await w.press(w.file(F(6))); assert.match(w.one('docs-panel-text').textContent, new RegExp(F(6))); go(); await w.settle(); assert.equal(data(w.panel(), 'id'), F(6)); assert.match(w.one('docs-panel-text').textContent, new RegExp(F(6)));
});

test('DOC-T13 s17 what was left out is a count that opens its reasons', async (t) => {
  const w = await world(t); assert.match(w.one('docs-status-count').textContent, /264 files/); const left = w.one('docs-status-left'); assert.match(left.textContent, /\d/); await w.press(left); assert.ok(w.panel(), 'the reasons stand in the panel'); assert.ok(w.all('docs-panel-item').length >= 3); await w.key('Escape'); assert.equal(w.panel(), null); assert.equal(w.view(), 'homes');
});
test('DOC-T13 s17 the reasons say what was counted', async (t) => {
  const map = docsMap(); map.homes[0].leftOut.tooBig = 1; const w = await world(t, { map }); await w.press(w.one('docs-status-left')); const words = w.all('docs-panel-item').map((x) => x.textContent).join('|'); assert.match(words, /link that leaves its home, or a hard link/); assert.match(words, /too big, not all links read/);
});

test('DOC-T13 s18 the page files set text only and keep no search text', () => {
  const names = readdirSync(join(ROOT, 'public')).filter((n) => /^docs.*\.js$/.test(n)); for (const n of ['docs.js', 'docs-panel.js', 'docs-menu.js', 'docs-map-place.js', 'docs-box.js', 'docs-flow.js']) assert.ok(names.includes(n), n);
  for (const n of names) { const s = readFileSync(join(ROOT, 'public', n), 'utf8').replace(/^\s*\/\/.*$/gm, ''); assert.doesNotMatch(s, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser|\beval\(/, n); for (const l of s.split('\n')) if (/(?:setItem|storage\??\.set)\s*\??\.?\(/.test(l)) assert.doesNotMatch(l, /\.q\b|\bq\b|search|\.text\b|\.path\b|\.name\b/, `${n}: ${l.trim().slice(0, 160)}`); assert.doesNotMatch(s, /console\.(?:log|info|warn|error)\([^)]*(?:text|path|name)/, n); }
});
