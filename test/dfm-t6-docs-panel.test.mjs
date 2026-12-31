// DFM-T6 [sev:high] Dev Desk T-0251: the side panel of the Docs page: two tabs, the heading that holds each link, the heading tree. (The menu half: dfm-t6-docs-menu.test.mjs.)
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T6 p1 two tabs at the very top, one pane at a time, the count of the relations. p2 which tab a file opens on, and what stays while its text is read.
// DFM-T6 p3 Out and In are open; a click on the count folds; a row goes to its file. p4 "under <heading>": each once, in order, of the file that holds the link; times. p5 a map without headings.
// DFM-T6 p6 a link that did not resolve goes to its line in the text. p7 the heading tree goes to its line, past line 400 too. p8 a heading is text, "[hidden]" too. p9 the bars and the notes stand where they are read.
// DFM-T6 p10 the panel on a real scan and a real file answer, not on made-up shapes. p11 while data-through is on, the panel takes no click.
// DFM-T6 p12 the key of the lines shows what the map draws: colour, dash and head of each kind, and the ring of a hit. p13 a long file name in the status line gives way before the chips of the kinds do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeOf, LIMITS, load, scan } from './fixtures/docs/homes.mjs';
import { detailOf, F, sideMap, sidePage, walk } from './fixtures/docs/side.mjs';

const M = await import('../public/docs-panel.js').catch((e) => ({ missing: e.message }));
function world(t) {
  assert.equal(M.missing, undefined, 'public/docs-panel.js loads'); const p = sidePage(t); const did = []; const panel = M.mountPanel({ document: p.document, host: p.host, overlay: p.overlay, onPick: (id) => did.push(['pick', id]), onNear: (id) => did.push(['near', id]), onReload: (id) => did.push(['reload', id]), onClose: () => did.push(['close']) });
  const w = { ...p, did, panel, tab: (id) => p.all('docs-panel-tab').find((n) => n.dataset.tab === id), on: () => p.all('docs-panel-tab').filter((n) => n.getAttribute('aria-selected') === 'true').map((n) => n.dataset.tab), panes: () => p.seen('docs-panel-pane').map((n) => n.dataset.pane),
    row: (side, id) => p.seen('docs-panel-row').find((n) => n.dataset.side === side && n.dataset.id === id), marked: () => walk(p.all('docs-panel-text')[0]).filter((n) => n.tagName === 'MARK').map((n) => n.textContent) };
  return w;
}
const under = (row) => walk(row).filter((n) => n.dataset.testid === 'docs-panel-under').map((n) => n.textContent.trim());

test('DFM-T6 p1 three tabs for an MD file at the very top, Preview first; one pane at a time; Relations carries its count', async (t) => { // D26 (T-0407): was two tabs, Relations first
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap()); const tabs = w.seen('docs-panel-tab'); assert.deepEqual(tabs.map((n) => [n.dataset.tab, n.textContent.trim(), n.getAttribute('role')]), [['view', 'Preview', 'tab'], ['text', 'File', 'tab'], ['links', 'Relations 4', 'tab']], '3 files out and 1 in; the missing one is not counted');
  assert.ok(tabs.every((n) => w.panel.el.children[0].contains(n)), 'the tabs are the first row'); assert.ok(!w.panel.el.children[0].textContent.includes('harbour.md'), 'the title comes below them');
  assert.deepEqual([w.on(), w.panes()], [['view'], ['view']]); await w.press(w.tab('text')); assert.deepEqual([w.on(), w.panes()], [['text'], ['text']]); assert.equal(w.all('docs-panel-pane').length, 3, 'all stand in the page'); await w.press(w.tab('links')); assert.deepEqual([w.on(), w.panes()], [['links'], ['links']]);
});

test('DFM-T6 p2 the tab asked for, the tab kept, and the heading kept while the text is read', async (t) => {
  await t.test('asked for', (s) => { const w = world(s); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'text' }); assert.deepEqual(w.panes(), ['text']); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'links' }); assert.deepEqual(w.panes(), ['links']); });
  await t.test('the same file keeps its tab, another one starts on the tab that was pressed', async (s) => { const w = world(s); w.panel.open(F(1), detailOf(), sideMap()); await w.press(w.tab('text')); w.panel.open(F(1), detailOf({ rev: 'r_00000002' }), sideMap()); assert.deepEqual(w.panes(), ['text']); w.panel.open(F(2), null, sideMap()); assert.deepEqual(w.panes(), ['text'], 'D26: the pressed tab goes from file to file'); });
  await t.test('a heading asked for before the text is there', (s) => { const w = world(s); w.panel.open(F(1), null, sideMap(), { tab: 'text', head: 2 }); assert.deepEqual(w.panes(), ['text']); w.panel.open(F(1), detailOf(), sideMap()); assert.deepEqual(w.panes(), ['text']); assert.deepEqual(w.marked(), ['row 40;'], 'the line of heading 2'); });
});

test('DFM-T6 p3 Out and In are open at first; a click on the count folds that list only; a row goes to its file', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'links' }); const [out, into] = ['docs-panel-out', 'docs-panel-in'].map((x) => w.seen(x)[0]); assert.match(out.textContent, /Out\s*3/); assert.match(into.textContent, /In\s*1/); const open = () => ['docs-panel-out', 'docs-panel-in'].map((x) => w.seen(x)[0].getAttribute('aria-expanded'));
  assert.deepEqual(open(), ['true', 'true']); const sides = () => w.seen('docs-panel-row').map((r) => r.dataset.side); assert.deepEqual(sides(), ['out', 'out', 'out', 'out', 'in'], '3 files, the missing one, then 1 in');
  await w.press(out); assert.deepEqual([open(), sides()], [['false', 'true'], ['in']]); await w.press(w.seen('docs-panel-out')[0]); assert.deepEqual(open(), ['true', 'true']); await w.press(w.row('out', F(3))); assert.deepEqual(w.did, [['pick', F(3)]]);
});

test('DFM-T6 p4 a row says under which heading the link stands, and how many times', (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'links' }); const tide = w.row('out', F(2));
  assert.deepEqual(under(tide), ['under Morning round, Knots'], 'each heading once, in the order of the file'); assert.match(tide.textContent, /\b4 times\b/, 'all kinds added up: 3 and 1');
  assert.deepEqual(under(w.row('out', F(3))), [], 'above the first heading: nothing is said'); assert.ok(!/times/.test(w.row('out', F(3)).textContent), 'once is not said'); assert.deepEqual(under(w.row('in', F(4))), ['under Wick'], 'In: the heading of the other file, not of this one');
});

test('DFM-T6 p5 a map of before, without headings, still opens', (t) => {
  const w = world(t); const map = sideMap(); delete map.heads; map.linkCols.pop(); for (const l of map.links) l.pop(); const { heads, ...detail } = detailOf(); assert.ok(heads);
  w.panel.open(F(1), detail, map, { tab: 'links' }); assert.equal(w.seen('docs-panel-row').length, 5); assert.equal(w.all('docs-panel-under').length, 0); assert.equal(w.all('docs-panel-heading').length, 0); assert.match(w.tab('links').textContent, /Relations\s*4/);
});

test('DFM-T6 p6 a link that did not resolve goes to its line on the tab Text', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'links' }); const row = w.seen('docs-panel-row').find((r) => r.dataset.why === 'missing'); assert.match(row.textContent, /gone\.md/); assert.match(row.textContent, /missing, line 20/);
  await w.press(row); assert.deepEqual([w.panes(), w.on()], [['text'], ['text']]); assert.deepEqual(w.marked(), ['row 20;']); assert.deepEqual(w.did, [], 'no file is picked');
});

test('DFM-T6 p7 the heading tree: every heading with its level; a click goes to its line, past line 400 too', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'text' }); const heads = w.seen('docs-panel-heading'); assert.deepEqual(heads.map((n) => [n.dataset.n, n.dataset.level, n.textContent.trim()]), [['1', '2', 'Morning round'], ['2', '3', 'Knots'], ['3', '2', '[hidden]']]);
  const all = walk(w.panel.el); assert.ok(all.indexOf(heads[2]) < all.indexOf(w.all('docs-panel-text')[0]), 'the tree stands before the text'); assert.deepEqual(w.marked(), []);
  await w.press(heads[0]); assert.deepEqual(w.marked(), ['row 10;']); assert.ok(!w.all('docs-panel-text')[0].textContent.includes('row 401;')); await w.press(w.seen('docs-panel-heading')[2]); assert.deepEqual(w.marked(), ['row 455;'], 'the rest of the text is shown for it');
});

test('DFM-T6 p7 a heading past the part that was read is listed but goes nowhere', async (t) => {
  const w = world(t); const detail = detailOf({ cut: true }); detail.heads.push([4, 2, 900, '[hidden]']); w.panel.open(F(1), detail, sideMap(), { tab: 'text' }); const last = w.seen('docs-panel-heading').at(-1); assert.equal(last.dataset.n, '4'); assert.ok(last.disabled === true || last.hasAttribute('disabled')); assert.ok(!w.seen('docs-panel-heading')[0].disabled && !w.seen('docs-panel-heading')[0].hasAttribute('disabled'));
});

test('DFM-T6 p8 a heading is text, and a hidden one says [hidden] and nothing else', (t) => {
  const evil = '<img src=x onerror=alert(1)>'; const w = world(t); const map = sideMap(); map.heads[0][1][2] = evil; const detail = detailOf(); detail.heads[0][3] = evil; w.panel.open(F(1), detail, map, { tab: 'links' });
  assert.ok(under(w.row('out', F(2)))[0].startsWith(`under ${evil}`)); assert.equal(w.all('docs-panel-heading')[0].textContent.trim(), evil); assert.equal(walk(w.panel.el).filter((n) => n.tagName === 'IMG').length, 0); assert.deepEqual(under(w.row('out', F(4))), ['under [hidden]']);
});

test('DFM-T6 p9 the bars are seen on both tabs, each note where it is read', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf({ cut: true, shownBytes: 262144, bytes: 301220, secretColumns: true, linksCut: true }), sideMap(), { tab: 'links' }); const notes = () => ['docs-panel-cut', 'docs-panel-secret', 'docs-panel-links'].map((x) => w.seen(x).length); assert.deepEqual(notes(), [0, 0, 1], 'links not all read: said beside the links');
  w.panel.changed(); assert.equal(w.seen('docs-panel-reload').length, 1, 'on Relations'); await w.press(w.tab('text')); assert.deepEqual(notes(), [1, 1, 0], 'cut and hidden columns: said beside the text'); assert.equal(w.seen('docs-panel-reload').length, 1, 'on Text'); await w.press(w.seen('docs-panel-reload')[0]); await w.press(w.seen('docs-panel-near')[0]); assert.deepEqual(w.did, [['reload', F(1)], ['near', F(1)]]);
  w.panel.gone(); assert.match(w.panel.el.textContent, /no longer there/); await w.press(w.seen('docs-panel-close')[0]); assert.equal(w.panel.el.hidden, true); assert.deepEqual(w.did.at(-1), ['close']); w.panel.open(F(1), detailOf(), sideMap(), { tab: 'links' }); assert.deepEqual(w.panes(), ['links'], 'opened again on Relations, as asked'); w.panel.close(); w.panel.open(F(1), detailOf(), sideMap()); assert.deepEqual(w.panes(), ['text'], 'D26: with no tab asked it starts on the tab that was pressed last');
});

test('DFM-T6 p10 the answers of the real scan and the real file reader, as the desk sends them', async (t) => {
  const w = world(t); const root = homeOf(t, { 'r/harbour.md': '# Harbour\n[lamp](lamp.md)\n## Morning round\n[tide](tide.md) and [tide](tide.md#high-water)\n### Knots\n[tide](tide.md)\n', 'r/tide.md': '# Tide\n## High water\ntext\n', 'r/lamp.md': '# Lamp\n## Wick\n[h](harbour.md)\n' });
  const got = await scan(root, [['r', 'rule', ['**/*.md']]]); const map = got.map; const id = (name) => map.files.find((f) => f[2] === name)[0];
  const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const detail = JSON.parse(readDoc(got.ids.get(id('harbour.md')), { maxFileBytes: LIMITS.maxFileBytes, home: root }));
  w.panel.open(id('harbour.md'), detail, map, { tab: 'links' }); assert.equal(w.tab('links').textContent.trim(), 'Relations 3'); const tide = w.row('out', id('tide.md')); assert.deepEqual(under(tide), ['under Morning round, Knots']); assert.match(tide.textContent, /\b3 times\b/); assert.deepEqual(under(w.row('out', id('lamp.md'))), [], 'under the H1 only'); assert.deepEqual(under(w.row('in', id('lamp.md'))), ['under Wick']);
  w.panel.open(id('harbour.md'), detail, map, { tab: 'text', head: 2 }); assert.deepEqual(w.marked(), ['### Knots']); assert.deepEqual(w.seen('docs-panel-heading').map((n) => [n.dataset.level, n.textContent.trim()]), [['2', 'Morning round'], ['3', 'Knots']]);
});

test('DFM-T6 p11 the style that lets the second click of a double click through the panel', () => {
  const css = readFileSync(new URL('../public/docs.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); assert.match(css, /\.docs-panel\[data-through\]\s*\{[^}]*pointer-events:\s*none/); assert.doesNotMatch(css, /\.docs-panel\s*\{[^}]*pointer-events/, 'only then');
});

// What a browser paints: a rule of docs.css beats the attribute of an svg part.
const rules = (file) => [...readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => sel.split(',').map((one) => [one.trim(), Object.fromEntries(body.split(';').filter((x) => x.includes(':')).map((x) => [x.slice(0, x.indexOf(':')).trim(), x.slice(x.indexOf(':') + 1).trim()]))]));
const ruled = (file, ...sels) => Object.assign({}, ...rules(file).filter(([sel]) => sels.includes(sel)).map(([, d]) => d));
test('DFM-T6 p12 the key shows each kind of line, and a hit, as the map draws it', async (t) => {
  const { lookOf, LINK_LOOK } = await import('../public/docs-map-place.js'); const { docsWorld } = await import('./fixtures/docs/page.mjs'); const w = await docsWorld(t, await import('../public/docs.js')); await w.open(); const rows = w.all('docs-key-list')[0].children;
  const paint = (n, k) => ruled('docs.css', ...n.getAttribute('class').split(' ').map((c) => `.${c}`))[k] ?? n.getAttribute(k); const seen = {};
  for (const r of [...rows].filter((x) => x.dataset.kind)) { const [line, tip] = [...r.children[0].children]; seen[r.dataset.kind] = [paint(line, 'stroke'), paint(line, 'stroke-dasharray'), paint(tip, 'stroke'), paint(tip, 'fill')]; }
  const map = Object.fromEntries(Object.keys(LINK_LOOK).map((kind) => { const l = lookOf({ kind }), ink = `var(--${l.tone})`; return [kind, [ink, l.dash, ink, l.head === 'filled' ? ink : 'none']]; })); assert.equal(Object.keys(map).length, 5);
  for (const k of Object.keys(map)) assert.deepEqual(seen[k].map((x) => (x === 'null' ? null : x)), map[k], k);
  const hit = ruled('docs-box.css', '.uml-drawing[data-search] .uml-boxes .uml-box[data-hop="one"]')['box-shadow'], one = ruled('docs-box.css', '.uml-drawing .uml-boxes .uml-box[data-hop="one"]')['box-shadow']; assert.match(hit, /--brand/);
  const box = (look) => ruled('docs.css', '.docskey-box', `.docskey-box[data-look="${look}"]`); assert.equal(box('match')['box-shadow'], hit, 'a hit: the ring of the map'); assert.equal(box('one')['box-shadow'], one, 'linked: the ring of the map'); assert.notEqual(box('match').background, 'none', 'a box, not an underline');
});

test('DFM-T6 p13 in the status line the names give way first, the chips of the kinds keep a third of it', () => {
  const chips = ruled('docs.css', '.docskinds'), names = ['way', 'lines'].map((x) => ruled('docs.css', `.docsstatus > [data-testid="docs-status-${x}"]`));
  for (const n of names) { assert.equal(n.overflow, 'hidden'); assert.equal(n['text-overflow'], 'ellipsis'); assert.ok(Number(n.flex?.split(' ')[1]) >= 100 * Number(chips.flex.split(' ')[1]), 'shrinks long before the chips do'); }
  assert.ok(parseFloat(chips['min-width']) >= 33 && chips['min-width'].endsWith('%'), `min-width ${chips['min-width']}`); assert.equal(chips['overflow-x'], 'auto', 'the rest is one swipe away');
});
