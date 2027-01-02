// DOC-T12 [sev:high] Dev Desk T-0241: the Docs tab: its place in index.html, when it shows, its count and its address.
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T12 s1 the button after Reports and before Threads: hidden, no number typed. s2 the pane, the files and the import.
// DOC-T12 s3 #docs and its tails; the page rule. s4 prime() before the first pages.add; the person switch asks again.
// DOC-T12 s5 the shared onShow line is not touched, the wrap stands after it. s6 every page file of the tab is on the list of the server.
// DOC-T12 s7 the tab shows only on on:true, with the count of the server. s8 while reading it asks each second, 30 times at most.
// DOC-T12 s9 a failed peek, no owner, docs off: hidden, no throw, no other call. s10 the public address: hidden, and #docs says one line.
// DOC-T12 s11 the tails open the package, the file, the neighbours and the flows; a gone id opens the homes and says so.
// DOC-T12 s12 the address holds ids only; shown() sets and drops it. s13 the segment reads the level in force.
// Delta 2026-12-25 (T-0251): s2 and s6 count one style more, docs-box.css between docs.css and docs-map.css, and the server gives docs-box.js: the box drawer ships before the page uses it.
// DOC-T12 s14 the tab row opens and closes the page. s15 no homes, a failed scan and a scan under way are told apart. s16 docs.css: tokens only.
// Delta 2026-12-25 (T-0252): s6 counts one style more, docs-graphs.css: the third view, Diagrams, has a style file of its own.
// Delta 2026-12-25 (T-0251, the map): the map is drawn by docs-box.js, so docs-map.css, docs-map.js and docs-map-layout.js are gone (s2, s6) and docs-map-place.js and docs-menu.js are there;
// s11, s14, s15: boxes are uml-box and map/p_.. opens one folder, not a whole home.
// Delta 2026-12-29 (T-0330): Docs opens on Agent levels. Owner 12-29 "I think documentation needs an update ... I need it to be like a graph format ... Think it from a customer user perspective". The Map is the second segment, with the tail map:
// s11 the case with no tail is now map (the bare address is held by LVL-T3 s1, s2). s12 the start of the Map writes #docs=map. s13 the segment says Agent levels; the level in use stands on the switch. s14 a restored tab shows the levels.
// Delta 2026-12-29 (T-0326, owner 12-29 "almost every tab every card need to have its own URL"): s3 the address is /docs and its tails /docs/<view>/<id>, read and written by address.js; old #docs= links: NAV-T1 s5, NAV-T5 s2. The ask of 12-24 "add doc section in dev desk" holds. s11 and s12 hold the hash form that Docs keeps when no onAddress is given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountTabs } from '../public/tabs.js';
import { BURIED, data, docsWorld, F, flowModel, HUB, PKG, TOTAL } from './fixtures/docs/page.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } }; const HTML = text('public/index.html');
const M = await import('../public/docs.js').catch((e) => ({ missing: e.message })); const world = (t, o) => { assert.equal(M.missing, undefined, 'public/docs.js exists and loads'); return docsWorld(t, M, o); };

// Δ 2027-01-02 (T-0449, C3): Docs stands in the Ship strip `<nav id="shipStrip" class="tabs" aria-label="Ship">` after Reports ("It holds #depTab, #repTab, #docsTab as they are today (ids, data-mod, test ids, titles, #repN, #docsN)"); it is no longer in the Views row, so "before Threads" is gone. Hidden, no number typed, its test id, its count span: unchanged.
test('DOC-T12 s1 index.html: the tab after Reports in the Ship strip, hidden, no number typed', () => {
  const nav = /<nav id="shipStrip"[^>]*>([\s\S]*?)<\/nav>/.exec(HTML)?.[1] ?? ''; const ids = [...nav.matchAll(/<button[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes('docsTab'), 'docsTab is in the Ship strip'); assert.equal(ids[ids.indexOf('docsTab') - 1], 'repTab'); assert.equal(ids.at(-1), 'docsTab');
  const [whole, label] = /<button[^>]*id="docsTab"[^>]*>([\s\S]*?)<\/button>/.exec(nav); assert.match(whole, /data-testid="docs-tab"/); assert.match(/^<button[^>]*>/.exec(whole)[0], /\shidden\b/); assert.match(whole, /aria-pressed="false"/); assert.match(whole, /aria-selected="false"/);
  assert.match(label, /^Docs\s*<span[^>]*id="docsN"[^>]*><\/span>$/); assert.ok(!/\d/.test(label)); assert.ok(!/\btitle=/.test(whole));
});

test('DOC-T12 s2 index.html: the pane, the styles, the import and the mount', () => {
  const main = /<main[^>]*id="docsMain"[^>]*>/.exec(HTML)?.[0] ?? ''; assert.match(main, /class="g-page"/); assert.match(main, /\shidden\b/); assert.match(main, /data-testid="docs-main"/); assert.ok(HTML.indexOf('id="reportsMain"') < HTML.indexOf('id="docsMain"'));
  const at = ['/reports.css', '/docs.css', '/docs-box.css', '/docs-flow.css', '/docs-graphs.css'].map((f) => HTML.indexOf(`<link rel="stylesheet" href="${f}">`)); assert.ok(at.every((x) => x > 0), `the style lines: ${at}`); assert.deepEqual([...at].sort((a, b) => a - b), at, 'after reports.css, in order'); assert.ok(!HTML.includes('docs-map.css'), 'the old look is out');
  assert.match(HTML, /^import \{ mountDocs \} from '\/docs\.js'/m); const call = /mountDocs\(\{([^\n]*)\}\)/.exec(HTML)?.[1] ?? '';
  for (const part of ["root: document.getElementById('docsMain')", "tab: document.getElementById('docsTab')", "count: document.getElementById('docsN')", 'api: deskApi', 'watching', 'storage', 'win: window']) assert.ok(call.includes(part), `mountDocs gets ${part}`);
});

test('DOC-T12 s3 index.html: the address with its tails, and the page rule', () => {
  assert.ok(!/DOCS_HASH/.test(HTML), 'no # rule of its own'); assert.match(HTML, /docs: \{[^\n]*docs\.open\(parts\.join\('\/'\)\)/, 'the address hands Docs its tail'); assert.match(HTML, /onAddress: \(tail, o\) =>/, 'and Docs says where it goes');
  assert.match(/^const onPage = .*/m.exec(HTML)?.[0] ?? '', /'docs'/);
});

test('DOC-T12 s4 index.html: prime before the first pages.add; the person switch primes again', () => {
  const prime = HTML.search(/^\s*asks\.start\(\); await asks\.first\(/m); const first = HTML.search(/^\s*pages\.add\(/m); assert.ok(prime > 0, 'T-0220: asks.start(); await asks.first('); assert.ok(prime < first, 'the peek is read first (at most 1 s); a later yes restores the kept tab by pages.restore'); assert.match(HTML, /asks\.add\('docs', \{ prime: \(\) => docs\.prime\(\)/);
  assert.match(HTML, /^\s*pages\.add\('docs', \{ tab: 'docsTab', main: 'docsMain', page: docs \}\)/m); assert.match(HTML, /getElementById\('me'\)\.addEventListener\('change', \(\) => (?:\{ )?asks\.again\(\)/); assert.match(HTML, /pages\?\.restore\('docs'\)/);
});

test('DOC-T12 s5 index.html: one shared onShow line for every tab, with no word of Docs in it', () => { // Delta 2026-12-29 (T-0326): the wrap that wrote #docs is gone, the address is written for all tabs by note()
  const start = HTML.indexOf('pages.onShow = (view) => {'); assert.ok(start > 0 && HTML.indexOf('pages.onShow =', start + 9) < 0, 'the one shared line'); const line = HTML.slice(start, HTML.indexOf('\n', start)); assert.ok(!/docs/i.test(line), 'no word of this tab in it'); assert.match(line, /tabs\.leave\(view\)/); assert.match(line, /note\(/); assert.ok(!/docs\.shown|shown0/.test(HTML), 'no wrap');
});

test('DOC-T12 s6 every file that the tab loads exists and is on the list of the server; a missing one leaves the whole desk empty', () => {
  const server = text('src/server.mjs'); const todo = ['/docs.js', ...[...HTML.matchAll(/href="(\/docs[^"]*\.css)"/g)].map((m) => m[1])]; const seen = new Set(); assert.equal(todo.length, 6); // D23 (T-0404): docs-tree.css
  while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); assert.ok(existsSync(join(ROOT, 'public', f)), `public${f} exists`); assert.ok(server.includes(`'${f}': 'text/${f.endsWith('.css') ? 'css' : 'javascript'}'`), `${f} is served`);
    if (f.endsWith('js')) for (const [, to] of text(`public${f}`).matchAll(/(?:from|import)\s*\(?\s*'(?:\.)?\/([\w.-]+)'/g)) todo.push(`/${to}`); }
  for (const f of ['/docs-panel.js', '/docs-menu.js', '/docs-map-place.js', '/docs-box.js', '/docs-flow.js', '/docs-flow-layout.js', '/docs-graphs.js']) assert.ok(seen.has(f), `the page reaches ${f}`);
  for (const f of ['docs-map.js', 'docs-map-layout.js', 'docs-map.css']) { assert.ok(!existsSync(join(ROOT, 'public', f)), `public/${f} is gone`); assert.ok(!server.includes(`'/${f}'`), `${f} is off the list`); }
});

test('DOC-T12 s7 the tab shows only on on:true, with the count of the server', async (t) => {
  const w = await world(t); assert.equal(w.tab.hidden, true, 'hidden before the peek'); await w.page.prime(); await w.settle();
  assert.equal(w.tab.hidden, false); assert.equal(w.count.textContent, String(TOTAL)); assert.deepEqual(w.calls, ['GET /api/docs?peek=1'], 'one small call, no map'); assert.equal(w.root.children.length, 0, 'nothing drawn');
  w.state.peek = { on: true, count: 7, stamp: 's_00000002', reading: false, partial: false }; await w.page.prime(); await w.settle(); assert.equal(w.count.textContent, '7'); w.state.peek = { on: false }; await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, true, 'another person: gone again'); assert.equal(w.count.textContent, '');
});

test('DOC-T12 s8 while the first scan runs the count is asked for each second, 30 times at most', async (t) => {
  const w = await world(t, { peek: { on: true, count: null, stamp: null, reading: true, partial: false } }); await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, false); assert.equal(w.count.textContent, '', 'no made-up number');
  const n = w.calls.length; await w.tick(1000); await w.tick(1000); assert.equal(w.calls.length, n + 2); w.state.peek = { on: true, count: 12, stamp: 's_00000003', reading: false, partial: false }; await w.tick(1000); await w.settle(); assert.equal(w.count.textContent, '12'); const m = w.calls.length; for (let i = 0; i < 5; i++) await w.tick(1000); assert.equal(w.calls.length, m, 'it stops once the count is there');
});
test('DOC-T12 s8 a scan that never ends is not asked for ever', async (t) => {
  const w = await world(t, { peek: { on: true, count: null, stamp: null, reading: true, partial: false } }); await w.page.prime(); await w.settle(); for (let i = 0; i < 45; i++) await w.tick(1000); const n = w.asked(/peek=1/); assert.ok(n >= 29 && n <= 32, `${n} peeks`);
});

test('DOC-T12 s9 a failed peek, no owner and docs off: hidden, no throw, no other call', async (t) => {
  for (const peek of [new Error('down'), { on: false }, { on: false, why: 'owner' }, {}]) { const name = peek instanceof Error ? 'failed' : JSON.stringify(peek); await t.test(name, async (s) => { const w = await world(s, { peek }); await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, true); assert.equal(w.count.textContent, ''); assert.deepEqual(w.calls, ['GET /api/docs?peek=1']); assert.ok(!w.root.textContent.includes('local address')); }); }
});

test('DOC-T12 s10 the public address: no button, no count, and #docs shows one line', async (t) => {
  const w = await world(t, { peek: { on: false, why: 'address' } }); await w.open(); await w.page.open(''); await w.settle(); assert.equal(w.tab.hidden, true); assert.equal(w.count.textContent, '');
  assert.equal(w.root.textContent, 'Docs is at the local address of this desk.'); assert.equal(w.all('docs-closed').length, 1); assert.equal(data(w.root, 'state'), 'off'); assert.equal(w.asked(/docs\/(map|file|flows)/), 0, 'no closed route is asked');
});

test('DOC-T12 s10 the public address on any view: the peek leaves the button hidden, also after it was shown', async (t) => {
  const w = await world(t, { peek: { on: false, why: 'address' } }); await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, true); assert.equal(w.count.textContent, '');
  w.state.peek = { on: true, count: TOTAL, stamp: 's_00000001', reading: false, partial: false }; await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, false); w.state.peek = { on: false, why: 'address' }; await w.page.prime(); await w.settle(); assert.equal(w.tab.hidden, true); assert.equal(w.count.textContent, ''); w.page.shown('docs'); assert.equal(w.tab.hidden, true);
  assert.deepEqual([...HTML.matchAll(/docsTab[^\n]{0,80}\.hidden\s*=/g)], [], 'nothing else in the page shows it');
});

test('DOC-T12 s11 the tails of the address open their view; a gone id opens the homes', async (t) => {
  const cases = [['map', 'homes'], [`map/${PKG.skills}`, 'package'], [`file/${HUB}`, 'package'], [`near/${HUB}`, 'near'], ['flows', 'flows'], ['flows/advanced', 'flows']];
  for (const [tail, view] of cases) await t.test(tail, async (s) => { const w = await world(s); await w.open(tail); assert.equal(w.view(), view); assert.equal(data(w.root, 'state'), 'ready');
    if (tail.startsWith('map/')) assert.equal(w.boxes('file').length, 20); if (tail.startsWith('file/')) { assert.deepEqual(w.pressed(), [HUB]); assert.equal(data(w.panel(), 'id'), HUB); }
    if (view === 'flows') { const on = w.all('docs-level').filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => data(x, 'flow')); assert.deepEqual(on, [tail === 'flows' ? 'advanced2' : 'advanced']); } });
  for (const tail of [`file/${F(0xdead)}`, 'map/p_00000000dead', 'near/../../x', '%', 'flows/none']) await t.test(tail, async (s) => { const w = await world(s); await w.open(tail); if (tail.startsWith('flows')) { assert.equal(w.view(), 'flows'); return; } assert.equal(w.view(), 'homes'); assert.match(w.root.textContent, /no longer there/); assert.equal(w.asked(/docs\/file/), 0, 'nothing asked for an unknown id'); });
});

test('DOC-T12 s12 the address holds ids only; shown() sets it and drops it, and leaves the others alone', async (t) => {
  const w = await world(t); await w.open(); w.page.shown('docs'); assert.equal(w.location.hash, '#docs=map'); await w.pack('skills'); assert.equal(w.location.hash, `#docs=map/${PKG.skills}`); await w.press(w.file(HUB)); assert.equal(w.location.hash, `#docs=file/${HUB}`);
  w.page.shown('docs'); assert.equal(w.location.hash, `#docs=file/${HUB}`, 'a tail is kept'); w.page.shown('desk'); assert.equal(w.location.hash, ''); w.location.hash = '#reports'; w.page.shown('reports'); assert.equal(w.location.hash, '#reports');
});

test('DOC-T12 s13 the segment says Agent levels; the switch says the level in use', async (t) => {
  for (const flow of ['advanced2', 'medium', null]) await t.test(String(flow), async (s) => { const w = await world(s, { flows: flowModel(flow) }); await w.open(); assert.equal(w.one('docs-seg-flows').textContent.trim(), 'Agent levels'); assert.equal(w.one('docs-seg-map').getAttribute('aria-pressed'), 'true'); await w.press(w.one('docs-seg-flows')); assert.equal(w.view(), 'flows'); assert.equal(w.one('docs-seg-flows').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(w.seen('docs-level').filter((x) => data(x, 'inuse') === '1').map((x) => data(x, 'flow')), flow ? [flow] : []); await w.press(w.one('docs-seg-map')); assert.equal(w.view(), 'homes'); });
});

test('DOC-T12 s14 the tab row opens the page and hides the others; a hidden tab is not restored', async (t) => {
  const row = async (s, peek) => { const w = await world(s, peek ? { peek } : {}); const els = { docsMain: w.root, docsTab: w.tab }; for (const [tag, id] of [['button', 'deskTab'], ['button', 'flowTab'], ['button', 'sysTab'], ['button', 'usageTab'], ['div', 'cards'], ['main', 'usageMain'], ['main', 'systemMain']]) { els[id] = w.document.createElement(tag); els[id].setAttribute('id', id); w.document.body.append(els[id]); }
    const kept = new Map([['desk-tab', 'docs']]); await w.page.prime(); await w.settle(); const none = { show() {}, hide() {} }; const tabs = mountTabs({ document: w.document, storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, dual: { focus: async () => {}, focused: () => 'board' }, usage: none, system: none, Observer: undefined }); const p = tabs.add('docs', { tab: 'docsTab', main: 'docsMain', page: w.page }); await w.settle(); await p; return { ...w, els, tabs }; };
  await t.test('kept', async (s) => { const w = await row(s); assert.equal(w.tabs.current(), 'docs'); assert.equal(w.root.hidden, false); assert.equal(w.els.cards.hidden, true); assert.equal(w.tab.getAttribute('aria-selected'), 'true'); assert.equal(w.view(), 'flows'); assert.equal(w.seen('docs-step').length, 11); const p = w.tabs.show('system'); await w.settle(); await p; assert.equal(w.root.hidden, true); });
  await t.test('hidden', async (s) => { const w = await row(s, { on: false }); assert.notEqual(w.tabs.current(), 'docs'); assert.equal(w.root.hidden, true); });
});

test('DOC-T12 s15 no homes, a failed scan and a scan under way are told apart', async (t) => {
  const empty = { ...(await import('./fixtures/docs/page.mjs')).docsMap(), homes: [], packages: [], files: [], links: [] };
  await t.test('no homes', async (s) => { const w = await world(s, { map: empty, peek: { on: true, count: 0, stamp: 's_00000001', reading: false, partial: false } }); await w.open(); assert.equal(data(w.root, 'state'), 'nohomes'); assert.match(w.root.textContent, /no homes configured/i); assert.match(w.root.textContent, /docs\.homes/); });
  await t.test('failed', async (s) => { const w = await world(s, { map: Object.assign(new Error('secret words of the server'), { code: 'docs_slow', status: 503 }) }); await w.open(); assert.equal(data(w.root, 'state'), 'failed'); assert.match(w.root.textContent, /docs_slow/); assert.ok(!w.root.textContent.includes('secret words'), 'the code only'); });
  await t.test('failed before the first result', async (s) => { const w = await world(s, { peek: { on: true, count: null, stamp: null, reading: true, partial: false, failed: 'scan_timeout' }, map: { on: true, reading: true, failed: 'scan_timeout' } }); await w.open(); assert.equal(data(w.root, 'state'), 'failed'); assert.match(w.root.textContent, /scan_timeout/); });
  await t.test('failed flows', async (s) => { const w = await world(s, { flows: { inForce: { flow: null, found: false }, on: true, at: 1, failed: 'TypeError' } }); await w.open('flows'); assert.equal(data(w.root, 'state'), 'failed'); assert.match(w.root.textContent, /TypeError/); });
  await t.test('reading', async (s) => { const w = await world(s, { map: { on: true, reading: true } }); await w.open(); assert.equal(data(w.root, 'state'), 'reading'); w.state.map = (await import('./fixtures/docs/page.mjs')).docsMap(); await w.tick(1000); await w.settle(); assert.equal(data(w.root, 'state'), 'ready'); assert.equal(w.boxes('folder').length, 6); });
  await t.test('partial', async (s) => { const map = (await import('./fixtures/docs/page.mjs')).docsMap(); map.partial = true; const w = await world(s, { map }); await w.open(); assert.match(w.one('docs-status').textContent, /partial/i); });
});

test('DOC-T12 s16 docs.css uses the desk tokens only', () => {
  const css = text('public/docs.css').replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(css.trim(), 'public/docs.css exists'); assert.ok(!/#[0-9a-f]{3,8}\b(?![^{}]*\{)|rgba?\(|hsla?\(/i.test(css), 'no colour of its own'); assert.ok(BURIED);
});
