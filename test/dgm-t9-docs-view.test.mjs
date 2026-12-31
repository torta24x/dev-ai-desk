// DGM-T9 [sev:high] Dev Desk T-0252: Diagrams is the third view of the Docs tab; the Map and the Flows are as they were.
// Owner words (2026-12-24, verbatim): "Alsot the Graph that we made to follow the process og developmet tot test and deployim is not visblae here , it hsould be"
// DGM-T9 s1 the segment: third, with the count of the server; not there when the desk has no diagrams. s2 the address opens a diagram and follows it.
// DGM-T9 s3 an unknown id: the first diagram and a note. s4 only the parts of the view stand on the page; Map and Flows come back as they were.
// DGM-T9 s5 the keys of the map do nothing here; Esc never leaves the view. s6 the diagrams are asked for at each poll, also when the map did not change.
// DGM-T9 s7 on the Map a closed panel, the search and Backspace are as before. s8 index.html and the list of the server hold each new file.
// DGM-T9 s9 a server of before, or one that fails: Map and Flows work.
// Delta 2026-12-25 (T-0251, the map): the map is drawn with uml-box too: s1, s4, s5 and s9 tell its boxes from those of a diagram by their ids; s8: docs-map.css is gone.
// Delta 2026-12-29 (T-0330): the levels must be found at once (owner 12-29 "we have the advanced L1, L2, L3 versions of things that is not reflected anywhere ... Think it from a customer user perspective, it is very difficult").
// s1: so Agent levels is the first segment and Map the second; still held: Diagrams is third with its count, and each segment is one press away. s2: so bare #docs is the levels and the Map writes #docs=map; still held: each view has its address, and a kept address opens the same view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { data, docsWorld, HUB, PKG, walk } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..'); const load = (p) => import(p).catch((e) => ({ missing: e.message })); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } };
const [D, S] = await Promise.all([load('../public/docs.js'), load('./fixtures/docsgraphs/box-stand-in.mjs')]);
const box = (id, title, rows = []) => ({ id, title, kind: 'step', mark: null, rows, file: null }); const row = (id, words) => ({ id, text: words, mark: null, t: null, file: null });
const graph = (id, title, kind, boxes) => ({ on: true, id, title, kind, at: 1000, notes: [], heads: [], place: [boxes.map((b) => [b.id])], boxes, edges: boxes.slice(1).map((b, i) => ({ from: boxes[i].id, fromRow: null, to: b.id, toRow: null, label: null, back: false, mark: null })) });
const graphs = () => { const all = [graph('process', 'Prompt to handoff', 'process', [box('ask', 'Owner prompt'), box('build', 'Build'), box('ship', 'Ship')]), graph('loops', 'Loops', 'loops', [box('sweep', 'Night sweep', [row('when', 'daily 02:00')]), box('fix', 'Fixer')]), graph('harness', 'Harness', 'harness', [box('mac', 'Mac')])];
  return { list: { on: true, at: 1000, list: all.map((g) => ({ id: g.id, title: g.title, kind: g.kind, boxes: g.boxes.length, marks: 0 })) }, ...Object.fromEntries(all.map((g) => [g.id, g])) }; };
const LIST = /\/api\/docs\/graphs$/, ONE = /\/api\/docs\/graph\?/;
// The page of the Docs with an api that knows the diagrams; g = what it answers, an Error is thrown.
async function world(t, { g = graphs(), ...more } = {}) {
  assert.equal(D.missing, undefined); assert.equal(S.missing, undefined); const asked = [];
  const mountDocs = (o) => D.mountDocs({ ...o, box: S, api: async (m, p) => { const u = new URL(p, 'http://desk'), say = (x) => { asked.push(`${m} ${p}`); if (x instanceof Error) throw x; if (!x) throw Object.assign(new Error('not_found'), { code: 'not_found', status: 404 }); return structuredClone(x); }; return u.pathname === '/api/docs/graphs' ? say(g.list) : u.pathname === '/api/docs/graph' ? say(g[u.searchParams.get('id')]) : o.api(m, p); } });
  const w = await docsWorld(t, { mountDocs }, more); const n = (re) => asked.filter((x) => re.test(x)).length;
  return { ...w, g, asked, n, seg: () => w.seen('docs-seg-graphs')[0] ?? null, item: (id) => w.seen('graphs-item').find((x) => data(x, 'id') === id), boxes: () => w.seen('uml-box').map((x) => data(x, 'id')), chosen: () => w.seen('graphs-item').filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => data(x, 'id')) };
}
const pressed = (w) => ['map', 'flows', 'graphs'].filter((k) => w.one(`docs-seg-${k}`)?.getAttribute('aria-pressed') === 'true');

test('DGM-T9 s1 the segment: third, with its count; not there without diagrams', async (t) => {
  await t.test('three', async (s) => { const w = await world(s); await w.open(); await w.settle(); const seg = w.seg(); assert.ok(seg, 'the button'); assert.equal(seg.textContent.replace(/\s+/g, ' ').trim(), 'Diagrams 3'); assert.deepEqual([...seg.parentNode.children].map((b) => data(b, 'testid')), ['docs-seg-flows', 'docs-seg-map', 'docs-seg-graphs', 'docs-seg-atlas'], 'D23 (T-0404): Atlas is the last one, hidden without its home'); assert.equal(w.view(), 'homes'); assert.deepEqual(pressed(w), ['map']); assert.equal(w.n(ONE), 0, 'no diagram is read before it is opened');
    await w.press(seg); assert.equal(w.view(), 'graphs'); assert.deepEqual(pressed(w), ['graphs']); assert.deepEqual(w.boxes(), ['ask', 'build', 'ship']); assert.equal(w.location.hash, '#docs=graphs/process');
    for (const [id, view] of [['docs-seg-flows', 'flows'], ['docs-seg-map', 'homes'], ['docs-seg-graphs', 'graphs']]) { await w.press(w.one(id)); assert.equal(w.view(), view, 'each segment is one press away'); } });
  await t.test('off', async (s) => { const g = graphs(); g.list = { on: false }; const w = await world(s, { g }); await w.open(); await w.settle(); assert.equal(w.seg(), null); assert.equal(w.seen('docs-seg-flows').length, 1); });
  await t.test('off, and the address names one', async (s) => { const g = { list: { on: false } }; const w = await world(s, { g }); await w.open('graphs/loops'); await w.settle(); assert.equal(w.seg(), null); assert.equal(w.view(), 'homes', 'not an empty view'); assert.ok(w.boxes().includes(PKG.skills)); });
});

test('DGM-T9 s2 the address opens a diagram, and follows it', async (t) => {
  const A = await import('../public/address.js'); assert.deepEqual(A.fromHash('#docs=graphs/loops'), A.read('/docs/graphs/loops'), 'an old # link is the new address'); assert.ok(A.isPage('/docs/graphs/loops')); // Delta 2026-12-29 (T-0326): address.js holds the rule that DOCS_HASH held
  for (const [tail, id] of [['graphs', 'process'], ['graphs/process', 'process'], ['graphs/loops', 'loops'], ['graphs/harness', 'harness']]) await t.test(tail, async (s) => { const w = await world(s); await w.open(tail); await w.settle(); assert.equal(w.view(), 'graphs'); assert.deepEqual(w.chosen(), [id]); assert.equal(w.location.hash, `#docs=graphs/${id}`); assert.deepEqual(w.boxes(), w.g[id].boxes.map((b) => b.id)); });
  await t.test('it follows', async (s) => { const w = await world(s); await w.open('graphs'); await w.press(w.item('harness')); assert.equal(w.location.hash, '#docs=graphs/harness'); assert.deepEqual(w.boxes(), ['mac']); w.page.shown('docs'); assert.equal(w.location.hash, '#docs=graphs/harness', 'a tail is kept'); await w.press(w.one('docs-seg-map')); assert.equal(w.location.hash, '#docs=map'); await w.press(w.seg()); assert.equal(w.location.hash, '#docs=graphs/harness', 'the view comes back to the last one'); });
});

test('DGM-T9 s3 an unknown id: the first one, and a note', async (t) => {
  for (const tail of ['graphs/none', 'graphs/../../x', 'graphs/%', 'graphs/Loops']) await t.test(tail, async (s) => { const w = await world(s); await w.open(tail); await w.settle(); assert.match(w.root.textContent, /What the address names is no longer there/); assert.ok(!w.asked.some((x) => ONE.test(x) && !/id=process$/.test(x) && !/id=none$/.test(x)), w.asked.join()); if (tail === 'graphs/none') { assert.equal(w.view(), 'graphs'); assert.deepEqual(w.chosen(), ['process']); } });
});

test('DGM-T9 s4 one view at a time; the Map and the Flows come back as they were', async (t) => {
  const w = await world(t); await w.open(`map/${PKG.skills}`); await w.settle(); const files = () => w.boxes().filter((id) => id.startsWith('f_')).length; assert.equal(files(), 20); await w.press(w.seg()); assert.deepEqual([w.seen('docs-chip').length, w.seen('docs-crumb').length, w.seen('docs-search').length, files(), w.seen('docs-step').length], [0, 0, 0, 0, 0], 'nothing of the map is in sight'); assert.equal(w.seen('graphs-stage').length, 1);
  await w.press(w.one('docs-seg-map')); assert.equal(w.view(), 'package', 'the package that was open'); assert.equal(files(), 20); assert.equal(w.seen('graphs-item').length, 0); assert.ok(!w.boxes().includes('ask'), 'no box of the diagram'); assert.ok(w.seen('docs-search').length && w.seen('docs-chip').length);
  await w.press(w.one('docs-seg-flows')); assert.equal(w.view(), 'flows'); assert.equal(w.location.hash, '#docs=flows'); assert.ok(w.seen('docs-step').length > 0); assert.equal(w.seen('graphs-item').length, 0); await w.press(w.seg()); assert.equal(w.seen('docs-step').length, 0); assert.deepEqual(w.boxes(), ['ask', 'build', 'ship']); await w.press(w.one('docs-seg-flows')); assert.ok(w.seen('docs-step').length > 0);
});

test('DGM-T9 s5 the keys of the map do nothing here, and Esc never leaves the view', async (t) => {
  const w = await world(t); await w.open(`map/${PKG.skills}`); await w.open('graphs/loops'); const at = () => [w.view(), w.location.hash, w.boxes().join()]; const was = at(); for (const key of ['/', 'n', 'N', 'Backspace', 'Escape', 'Escape']) { const ev = await w.key(key); assert.deepEqual(at(), was, key); if (key === '/') { assert.ok(!ev.defaultPrevented, 'the key is not taken'); assert.notEqual(data(w.document.activeElement ?? w.root, 'testid'), 'docs-search'); } }
  const head = walk(w.seen('uml-box')[0]).find((n) => n.classList.contains('uml-head')); await w.press(head); assert.ok(w.panel(), 'the panel'); await w.key('Escape'); assert.equal(w.panel(), null, 'Esc closes the panel first'); assert.ok(walk(w.root).filter((n) => n.classList.contains('uml-head')).every((n) => n.getAttribute('aria-pressed') === 'false'), 'no box is picked any more'); assert.deepEqual(at(), was); assert.ok(!w.boxes().some((id) => id.startsWith('f_')), 'closing the panel does not draw the map');
  await w.press(head); assert.ok(w.panel()); await w.press(w.one('docs-seg-map')); assert.equal(w.panel(), null, 'another view closes the panel');
});

test('DGM-T9 s6 a poll asks for the diagrams although the map has the same stamp', async (t) => {
  const w = await world(t, { peek: { on: true, count: 264, stamp: 's_00000001', reading: false, partial: false, refreshMs: 60000 } }); await w.open('graphs/loops'); await w.settle(); const n = w.n(ONE), l = w.n(LIST), maps = w.asked.filter((x) => /docs\/map/.test(x)).length; w.g.loops.boxes[1].title = 'Fixer two'; w.g.loops.at = 2000; await w.tick(60_000); await w.settle();
  assert.ok(w.n(ONE) > n && w.n(LIST) > l, 'asked again'); assert.equal(w.asked.filter((x) => /docs\/map/.test(x)).length, maps); assert.match(w.seen('uml-box')[1].textContent, /Fixer two/); await w.press(w.one('docs-seg-map')); const m = w.n(ONE); w.g.list.list.pop(); await w.tick(60_000); await w.settle(); assert.equal(w.n(ONE), m, 'on the Map no diagram is read'); assert.equal(w.seg().textContent.replace(/\s+/g, ' ').trim(), 'Diagrams 2', 'but the count is of now');
  w.state.watching = false; const k = w.asked.length; await w.tick(60_000); assert.equal(w.asked.length, k, 'a page nobody looks at asks nothing');
});

test('DGM-T9 s7 on the Map everything is as before', async (t) => {
  const w = await world(t); await w.open('graphs/loops'); await w.press(w.one('docs-seg-map')); await w.pack('skills'); assert.equal(w.view(), 'package'); await w.press(w.file(HUB)); assert.equal(data(w.panel(), 'id'), HUB); assert.equal(w.location.hash, `#docs=file/${HUB}`); await w.key('Escape'); assert.equal(w.panel(), null); assert.equal(w.view(), 'package'); assert.equal(w.location.hash, `#docs=map/${PKG.skills}`);
  await w.key('/'); assert.equal(data(w.document.activeElement, 'testid'), 'docs-search'); w.document.activeElement.blur?.(); await w.press(w.file(HUB)); await w.key('n'); assert.equal(w.view(), 'near'); await w.key('Escape'); await w.key('Escape'); assert.equal(w.view(), 'package'); await w.key('Backspace'); assert.equal(w.view(), 'homes');
});

test('DGM-T9 s8 index.html and the server hold each file of the view', () => {
  const html = text('public/index.html'), server = text('src/server.mjs'); const css = ['/docs.css', '/docs-box.css', '/docs-flow.css', '/docs-graphs.css'].map((f) => html.indexOf(`<link rel="stylesheet" href="${f}">`)); assert.ok(css.every((x) => x > 0), `the style lines: ${css}`); assert.ok(css[3] > css[0], 'after docs.css'); assert.match(text('public/docs.js'), /from '\.\/docs-graphs\.js'/);
  for (const [f, type] of [['/docs-graphs.js', 'javascript'], ['/docs-graphs-layout.js', 'javascript'], ['/docs-graphs.css', 'css'], ['/docs-box.js', 'javascript'], ['/docs-box.css', 'css']]) { assert.ok(existsSync(join(ROOT, 'public', f)), `public${f}`); assert.ok(server.includes(`'${f}': 'text/${type}'`), `${f} is served`); }
});

test('DGM-T9 s9 a server without the routes, or one that fails: the Map and the Flows work', async (t) => {
  for (const bad of [Object.assign(new Error('not_found'), { code: 'not_found', status: 404 }), Object.assign(new Error('secret words of the server'), { code: 'docs_slow', status: 503 })]) await t.test(bad.code, async (s) => { const w = await world(s, { g: { list: bad } }); await w.open(); await w.settle(); assert.equal(w.view(), 'homes'); assert.equal(data(w.root, 'state'), 'ready'); assert.equal(w.boxes().length, 6); await w.press(w.one('docs-seg-flows')); assert.ok(w.seen('docs-step').length > 0); assert.ok(!w.root.textContent.includes('secret words')); });
});
