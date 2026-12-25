// DOC-T13 [sev:high] Dev Desk T-0241: using the Docs page: pick, neighbours, search, chips, the panel, the keys, and fresh data while it is open.
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T13 s1 the homes; a click opens one; the breadcrumb goes back. s2 a click picks at once and moves nothing; the reveal waits 300 ms; a second click drops it.
// DOC-T13 s3 a double click and N open the neighbours; Backspace goes up. s4 Esc undoes one layer for each press, four in all.
// DOC-T13 s5 a click on the empty stage closes the panel, a drag does not. s6 chips: off and on again, "n of all".
// DOC-T13 s7 search over closed packages; list keys; a pick opens the way. s8 the search text is never in the address, in storage or in a request.
// DOC-T13 s9 the panel: Out and In, a row picks, four words for what did not resolve; the lists are open at first, a folded one is hidden, a closed panel forgets its file. s10 text is text. s11 400 lines, then all; cut and hidden columns are said.
// DOC-T13 s12 changed on disk: said, not swapped, Reload. s13 the file is gone. s14 a new stamp keeps the view. s15 it asks only while shown and watched.
// DOC-T13 s16 a slow answer for a file that is no longer picked is dropped. s17 what was left out is a count that opens its reasons. s18 the page files: text only, no search text kept.
// Delta 2026-12-25 (T-0251): s9 and s11 follow the new panel: Out and In are open at first (they were folded), and the text with its notes stands on the tab Text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BURIED, data, docsMap, docsWorld, F, fileOf, HUB, PKG, TOTAL, walk } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..');
const M = await import('../public/docs.js').catch((e) => ({ missing: e.message }));
const world = async (t, o = {}, tail = '') => { assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); const w = await docsWorld(t, M, o); await w.open(tail); return w; };
const skills = `map/${PKG.skills}`; const bg = (w) => w.root.querySelector('.brzbox') ?? w.one('docs-stage');

test('DOC-T13 s1 the homes, one open package, and the way back', async (t) => {
  const w = await world(t); assert.equal(w.view(), 'homes'); assert.deepEqual(w.all('docs-home').map((h) => data(h, 'home')), ['rules', 'skills', 'notes', 'alpha']); assert.equal(w.all('docs-file').length, 0, 'no class box at first');
  await w.pack('skills'); assert.equal(w.view(), 'package'); assert.equal(w.all('docs-file').length, 20); assert.equal(w.all('docs-home').length, 0); assert.equal(w.panel(), null); assert.match(w.one('docs-live').textContent, /Skills.*20 files/);
  const back = walk(w.one('docs-crumb')).find((n) => data(n, 'to') === 'homes'); assert.ok(back, 'a step of the breadcrumb'); await w.press(back); assert.equal(w.view(), 'homes');
});

test('DOC-T13 s1 more than 12 pairs of linked homes: 12 lines and a button for the rest', async (t) => {
  const map = docsMap(); for (const id of ['beta', 'gamma', 'delta']) { map.homes.push({ ...map.homes[0], id, label: id, files: 1 }); map.packages.push({ ...map.packages[0], id: `p_${String(map.packages.length + 1).padStart(12, '0')}`, home: map.homes.length - 1, label: id, files: 1 }); map.files.push([F(map.files.length + 1), map.packages.length - 1, `${id}.md`, `${id}.md`, id, 3, 9, 'r_00000001', 0, 0, 0, 0, 0, 0, 0]); }
  const one = map.homes.map((_, h) => map.files.findIndex((f) => map.packages[f[1]].home === h)); map.links = one.flatMap((a, i) => one.slice(i + 1).map((b, k) => [a, b, 2, 1 + i + k, 1])); assert.equal(map.links.length, 21);
  const w = await world(t, { map }); assert.equal(w.all('docs-arrow').length, 12); const more = w.seen('docs-status-more')[0]; assert.ok(more, 'the button'); assert.match(more.textContent, /9 more home links/); await w.press(more); assert.equal(w.all('docs-arrow').length, 21);
});

test('DOC-T13 s2 a click picks at once and moves nothing; a box under the panel is revealed after 300 ms', async (t) => {
  const w = await world(t, {}, skills); const boxes = w.all('docs-file'); const under = boxes.find((b) => w.rect(b).right > 1872 - 560 + 24 && w.rect(b).width > 0); assert.ok(under, 'a box where the panel will stand'); const id = data(under, 'id'); const place = w.place();
  await w.press(under); assert.deepEqual(w.pressed(), [id]); assert.equal(data(w.panel(), 'id'), id); assert.equal(w.file(id), under, 'the same node: a class change, no new drawing'); assert.equal(w.place(), place, 'nothing moved');
  await w.tick(200); assert.equal(w.place(), place, 'not before 300 ms'); await w.tick(150); assert.notEqual(w.place(), place, 'then it comes out from under the panel');
});
test('DOC-T13 s2 the boxes linked with the picked one are marked once the 300 ms are over, and no longer after it is closed', async (t) => {
  const w = await world(t, {}, skills); const marks = () => w.all('docs-file').filter((b) => data(b, 'mark')).map((b) => [data(b, 'id'), data(b, 'mark')]).sort(); await w.press(w.file(HUB)); await w.tick(400);
  assert.deepEqual(marks(), [[F(6), 'out'], [F(7), 'out'], [F(8), 'in']]); await w.press(w.one('docs-panel-close')); assert.deepEqual(marks(), []);
});
test('DOC-T13 s2 the reveal of the first click is dropped by a second one', async (t) => {
  const w = await world(t, {}, skills); const boxes = w.all('docs-file'); const under = boxes.find((b) => w.rect(b).right > 1872 - 560 + 24); const free = boxes.find((b) => w.rect(b).right < 1000); const place = w.place();
  await w.press(under); await w.tick(150); await w.press(free); await w.tick(800); assert.equal(w.place(), place, 'the box of the second click is in sight, so nothing moves'); assert.deepEqual(w.pressed(), [data(free, 'id')]);
});

test('DOC-T13 s3 a double click and N open the neighbours; Backspace goes up', async (t) => {
  await t.test('double click', async (s) => { const w = await world(s, {}, skills); await w.double(w.file(HUB)); assert.equal(w.view(), 'near'); const out = w.all('docs-near-row').filter((r) => data(r, 'side') === 'out').map((r) => data(r, 'id') ?? data(r, 'why')); for (const x of [F(6), F(7), F(1)]) assert.ok(out.includes(x) || w.all('docs-near-group').length, `${x} on the right`); await w.tick(1000); assert.equal(w.view(), 'near', 'no late reveal takes it away'); assert.equal(w.location.hash, `#docs=near/${HUB}`); });
  await t.test('N, Backspace', async (s) => { const w = await world(s, {}, skills); await w.press(w.file(HUB)); w.file(HUB).focus(); await w.key('n'); assert.equal(w.view(), 'near'); await w.key('Backspace'); assert.equal(w.view(), 'package'); await w.key('Backspace'); assert.equal(w.view(), 'homes'); });
  await t.test('Backspace in the search box is typing', async (s) => { const w = await world(s, {}, skills); w.one('docs-search').focus(); await w.key('Backspace'); assert.equal(w.view(), 'package'); w.one('docs-search').focus(); await w.key('n'); assert.equal(w.view(), 'package'); });
  await t.test('/ goes to the search box', async (s) => { const w = await world(s, {}, skills); w.file(HUB).focus(); await w.key('/'); assert.equal(w.document.activeElement, w.one('docs-search')); });
});

test('DOC-T13 s3 the neighbours show what did not resolve: one missing, one ambiguous, never outside or not found here', async (t) => {
  const w = await world(t, {}, `near/${HUB}`); const why = w.all('docs-near-row').map((r) => data(r, 'why')).filter(Boolean).sort(); assert.deepEqual(why, ['ambiguous', 'missing']); assert.ok(w.all('docs-near-row').some((r) => r.textContent.includes('gone.md')), 'the missing one has its name');
});

test('DOC-T13 s4 Esc undoes one layer for each press: list, panel, neighbours, package', async (t) => {
  const w = await world(t, {}, skills); await w.double(w.file(HUB)); if (!w.panel()) await w.press(w.file(HUB)); await w.type('skill'); const now = () => [w.seen('docs-search-row').length > 0, w.panel() !== null, w.view()]; assert.deepEqual(now(), [true, true, 'near'], 'all four layers are open');
  await w.key('Escape'); assert.deepEqual(now(), [false, true, 'near']); await w.key('Escape'); assert.deepEqual(now(), [false, false, 'near']); await w.key('Escape'); assert.deepEqual(now(), [false, false, 'package']); await w.key('Escape'); assert.deepEqual(now(), [false, false, 'homes']); await w.key('Escape'); assert.equal(w.view(), 'homes', 'one more does nothing');
});

test('DOC-T13 s5 a click on the empty stage closes the panel, a drag does not', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); assert.ok(w.panel()); await w.press(bg(w), { to: [160, 340] }); assert.ok(w.panel(), 'a drag moves the picture and closes nothing'); assert.equal(w.view(), 'package'); await w.tick(400);
  await w.press(bg(w)); assert.equal(w.panel(), null); assert.deepEqual(w.pressed(), [], 'nothing is picked any more'); assert.equal(w.view(), 'package', 'the package stays open');
  await w.press(w.file(HUB)); await w.press(w.one('docs-panel-out')); assert.ok(w.panel(), 'a click in the panel'); await w.press(w.one('docs-panel-close')); assert.equal(w.panel(), null);
});

test('DOC-T13 s6 chips: one per home; off and on again; the counts read "n of all"', async (t) => {
  const w = await world(t); assert.deepEqual(w.all('docs-chip').map((c) => [data(c, 'home'), c.getAttribute('aria-pressed')]), [['rules', 'true'], ['skills', 'true'], ['notes', 'true'], ['alpha', 'true']]); assert.match(w.chip('skills').textContent, /Skills\s*20/); assert.ok(!/ of /.test(w.all('docs-chip').map((c) => c.textContent).join('|')));
  await w.press(w.chip('alpha')); assert.equal(w.chip('alpha').getAttribute('aria-pressed'), 'false'); assert.equal(w.home('alpha'), null); assert.equal(w.all('docs-home').length, 3); assert.match(w.root.textContent, new RegExp(`\\b64 of ${TOTAL}\\b`));
  await w.press(w.chip('alpha')); assert.equal(w.all('docs-home').length, 4); assert.ok(!w.root.textContent.includes(` of ${TOTAL}`));
});

test('DOC-T13 s7 search finds a file of a closed package, and a pick opens the way to it', async (t) => {
  const w = await world(t); assert.equal(w.one('docs-search-list')?.getAttribute('role') ?? 'listbox', 'listbox'); await w.type('STONES counting'); const rows = () => w.seen('docs-search-row'); assert.deepEqual(rows().map((r) => data(r, 'id')), [BURIED], 'all words, any case, in the purpose'); assert.match(w.one('docs-match').textContent, new RegExp(`1 of ${TOTAL}`));
  await w.key('Enter'); assert.equal(w.view(), 'package'); assert.ok(w.file(BURIED), 'its band is open, though it is in the archive'); assert.deepEqual(w.pressed(), [BURIED]); assert.equal(data(w.panel(), 'id'), BURIED); assert.equal(rows().length, 0, 'the list is closed');
});
test('DOC-T13 s7 the list: 8 rows and "n more", arrows, Enter, Tab', async (t) => {
  const w = await world(t); await w.type('skill'); const rows = () => w.seen('docs-search-row'); assert.equal(rows().length, 8); assert.match(w.one('docs-search-list').textContent, /12 more/); await w.key('ArrowDown'); await w.key('ArrowDown'); await w.key('ArrowUp'); const on = rows().filter((r) => r.getAttribute('aria-selected') === 'true'); assert.equal(on.length, 1); const id = data(on[0], 'id');
  await w.key('Enter'); assert.deepEqual(w.pressed(), [id]); await w.type('note'); await w.key('Tab'); assert.equal(rows().length, 0, 'Tab leaves the list'); await w.type('no such words'); assert.equal(rows().length, 0); assert.match(w.one('docs-match').textContent, new RegExp(`0 of ${TOTAL}`));
});
test('DOC-T13 s7 in an open package the matches are marked', async (t) => {
  const w = await world(t, {}, skills); await w.type('task 7'); const hit = w.all('docs-file').filter((b) => data(b, 'match') !== undefined && data(b, 'match') !== 'false' && data(b, 'match') !== '0'); assert.deepEqual(hit.map((b) => data(b, 'id')), [F(12)]); await w.type(''); assert.equal(w.one('docs-match').textContent.trim(), '');
});

test('DOC-T13 s8 the search text stays in the box: not in the address, storage or a request', async (t) => {
  const w = await world(t); await w.type('stones'); const all = () => JSON.stringify([w.location.hash, [...w.kept], w.calls]); assert.ok(!all().includes('stones')); await w.key('Enter'); assert.ok(!all().includes('stones')); assert.equal(w.location.hash, `#docs=file/${BURIED}`);
});

const textTab = async (w) => { const b = w.all('docs-panel-tab').find((n) => data(n, 'tab') === 'text'); assert.ok(b, 'the tab Text'); await w.press(b); };
test('DOC-T13 s9 the panel: Out and In, a row picks its file, four words for what did not resolve', async (t) => {
  const w = await world(t, {}, skills); await w.press(w.file(HUB)); const p = w.panel(); assert.match(w.one('docs-panel-head').textContent, /skill-00\.md/); const [out, into] = ['docs-panel-out', 'docs-panel-in'].map((x) => w.one(x)); assert.match(out.textContent, /Out\s*3/); assert.match(into.textContent, /In\s*2/);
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
  assert.equal(w.view(), 'package'); assert.deepEqual(w.pressed(), [HUB]); assert.equal(w.chip('notes').getAttribute('aria-pressed'), 'false'); assert.equal(w.one('docs-search').value, 'task'); assert.match(w.file(F(7)).textContent, /fresh purpose/); assert.equal(data(w.panel(), 'id'), HUB); assert.ok(!/Changed on disk/.test(w.panel().textContent)); assert.ok(w.calls.some((c) => c.includes('have=s_00000001')), 'it names the map it has');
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
  const names = readdirSync(join(ROOT, 'public')).filter((n) => /^docs.*\.js$/.test(n)); for (const n of ['docs.js', 'docs-panel.js', 'docs-map.js', 'docs-flow.js']) assert.ok(names.includes(n), n);
  for (const n of names) { const s = readFileSync(join(ROOT, 'public', n), 'utf8').replace(/^\s*\/\/.*$/gm, ''); assert.doesNotMatch(s, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser|\beval\(/, n); for (const l of s.split('\n')) if (/(?:setItem|storage\??\.set)\s*\??\.?\(/.test(l)) assert.doesNotMatch(l, /\.q\b|\bq\b|search|\.text\b|\.path\b|\.name\b/, `${n}: ${l.trim().slice(0, 160)}`); assert.doesNotMatch(s, /console\.(?:log|info|warn|error)\([^)]*(?:text|path|name)/, n); }
});
