// DOC-T18 [sev:mid] Dev Desk D23: the Atlas tree of the Docs tab, and an MD file drawn as a page.
// Owner words (2026-12-31, verbatim): "complete the entirety. And then push the code get it deployed"
// DOC-T18 s1 the home "atlas" gives the view: three levels in order, names from the first heading of each file; no such home = no button.
// DOC-T18 s2 a click on a node opens its file as a page and names it in the address; the address opens it again; an unknown name says so.
// DOC-T18 s3 the MD parts: headings, nested lists, tables, code, bold, and text stays text. s4 links: a file of the tree, a heading of it, the web; all else is plain text.
// DOC-T18 s5 a flowchart is drawn: its boxes, its lines, a way back and the words on it; one that cannot be read stays as its text.
// DOC-T18 s6 a file that changed on disk is asked for again. s7 one that cannot be read says so and the tree stays. s8 the address list knows the places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { data, docsMap, docsWorld, F, fileOf, P, walk } from './fixtures/docs/page.mjs';
import { read } from '../public/address.js';

const load = (f) => import(`../public/${f}`).catch((e) => ({ missing: e.message }));
const M = await load('docs.js'), MD = await load('docs-md.js'), CH = await load('docs-chart.js');

const TEXT = {
  'ATLAS.md': '# Atlas — the manager\n\nAtlas runs the work.\n\n## Jobs\n1. Brief. → [manage.md](manage.md)\n2. Report. → [report](manage.md#report)\n\n## Teams (6) and names\n| Team | File |\n|---|---|\n| Dev | [team-dev.md](team-dev.md) |\n',
  'manage.md': '# How Atlas manages\n\nBack to [ATLAS.md](ATLAS.md).\n\n## The loop\n\n```mermaid\nflowchart LR\n  O[Owner words] --> B[Brief] --> C{Ready?}\n  C -- no --> B\n  C -- yes --> D[Dax] & T[Tess]\n```\n\n## Report\n- To the owner\n',
  'team-dev.md': '# Dev team: Dax\n\nBuilds.\n', 'team-ci.md': '# CI team: Cyrus\n\nShips.\n',
};
function withAtlas(more = {}) {
  const map = docsMap(); map.homes.push({ ...map.homes[0], id: 'atlas', label: 'Atlas', files: 4 }); map.packages.push({ ...map.packages[0], id: P(9), home: map.homes.length - 1, path: '', label: 'Atlas', files: 4 });
  const files = {}; for (const name of Object.keys(TEXT).sort()) { const id = F(map.files.length + 1); map.files.push([id, map.packages.length - 1, name, name, '', 9, 90, 'r_00000001', 0, 0, 0, 0, 0, 0, 0]); map.heads?.push([0]); files[id] = fileOf(id, { text: TEXT[name] }); }
  return { map, files, idOf: (name) => map.files.find((f) => f[2] === name)[0], ...more };
}
const world = async (t, given, tail = 'atlas') => { assert.equal(M.missing, undefined); const w = await docsWorld(t, M, given); await w.open(tail); await w.settle(); return w; };
const nodes = (w) => w.all('docs-tree-node'); const node = (w, name) => nodes(w).find((n) => data(n, 'name') === name); const page = (w) => w.one('docs-md');

test('DOC-T18 s1 three levels, in order, with the names of the files themselves', async (t) => {
  const w = await world(t, withAtlas()); assert.equal(w.view(), 'atlas'); assert.equal(w.one('docs-seg-atlas').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(nodes(w).map((n) => [data(n, 'level'), data(n, 'name')]), [['1', 'atlas'], ['2', 'manage'], ['3', 'team-ci'], ['3', 'team-dev']]);
  assert.match(node(w, 'atlas').textContent, /Atlas.*the manager/); assert.match(node(w, 'team-dev').textContent, /Dax.*Dev team/); assert.match(node(w, 'manage').textContent, /How Atlas manages/);
  assert.equal(node(w, 'atlas').getAttribute('aria-current'), 'page'); assert.match(page(w).textContent, /Atlas runs the work/);
});
test('DOC-T18 s1 no Atlas home: no button, and the old views as they were', async (t) => { const w = await world(t, {}, 'map'); assert.equal(w.one('docs-seg-atlas').hidden, true); assert.equal(w.view(), 'homes'); });

test('DOC-T18 s2 a click opens the page and the address names it', async (t) => {
  const w = await world(t, withAtlas()); await w.press(node(w, 'team-dev')); await w.settle(); assert.match(page(w).textContent, /Builds\./); assert.equal(node(w, 'team-dev').getAttribute('aria-current'), 'page'); assert.equal(node(w, 'atlas').getAttribute('aria-current'), null);
  assert.equal(w.location.hash, '#docs=atlas/team-dev');
});
test('DOC-T18 s2 the address opens the page; an unknown name goes to the first page and says so', async (t) => {
  await t.test('known', async (s) => { const w = await world(s, withAtlas(), 'atlas/manage'); assert.equal(node(w, 'manage').getAttribute('aria-current'), 'page'); });
  await t.test('unknown', async (s) => { const w = await world(s, withAtlas(), 'atlas/nobody'); assert.equal(node(w, 'atlas').getAttribute('aria-current'), 'page'); assert.match(w.root.textContent, /no longer there/); });
  await t.test('no such home', async (s) => { const w = await world(s, {}, 'atlas'); assert.equal(w.view(), 'homes'); assert.match(w.root.textContent, /no longer there/); });
});

const md = (text, o) => { assert.equal(MD.missing, undefined); const document = makeDocument(); return MD.drawMd(document, text, o); };
const tags = (n, tag) => walk(n).filter((x) => x.tagName === tag.toUpperCase());
test('DOC-T18 s3 headings, nested lists, tables, code and bold; markup in the text stays text', () => {
  const n = md('# One\ntext **bold** and `a|b`\nsame line\n\n## Two\n- a\n  - a1\n  - a2\n- b\n\n3. x\n4. y\n\n| A | B |\n|---|:-:|\n| 1 | `x\\|y` |\n\n```js\nif (a < b) {}\n```\n\n> said\n\n---\n<img src=x onerror=1>');
  assert.deepEqual([tags(n, 'h1').length, tags(n, 'h2').length], [1, 1]); assert.equal(tags(n, 'strong')[0].textContent, 'bold'); assert.equal(tags(n, 'p')[0].textContent, 'text bold and a|b same line');
  const [ul] = tags(n, 'ul'); assert.equal([...ul.children].filter((c) => c.tagName === 'LI').length, 2); assert.equal(tags(ul, 'ul')[0].children.length, 2, 'the inner list stands in its own item');
  assert.equal(tags(n, 'ol')[0].getAttribute('start'), '3'); assert.deepEqual(tags(n, 'th').map((c) => c.textContent), ['A', 'B']); assert.deepEqual(tags(n, 'td').map((c) => c.textContent), ['1', 'x|y']);
  assert.equal(tags(n, 'pre')[0].textContent, 'if (a < b) {}'); assert.equal(tags(n, 'blockquote')[0].textContent, 'said'); assert.equal(tags(n, 'hr').length, 1); assert.equal(tags(n, 'img').length, 0); assert.match(n.textContent, /<img src=x onerror=1>/);
});
test('DOC-T18 s4 links: only a page of the tree and the web can be pressed', async (t) => {
  const seen = []; const n = md('[a](manage.md) [b](https://example.com/x) [c](javascript:alert(1)) [d](/etc/passwd) [e](other.md)', { onLink: (href) => (href === 'manage.md' ? () => seen.push(href) : null) });
  assert.deepEqual(tags(n, 'a').map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('rel')]), [['b', 'https://example.com/x', 'noopener noreferrer']]); assert.deepEqual(tags(n, 'button').map((b) => b.textContent), ['a']); assert.match(n.textContent, /c.*d e/);
  const w = await world(t, withAtlas()); const link = tags(page(w), 'button').find((b) => b.textContent === 'report'); await w.press(link); await w.settle(); assert.equal(node(w, 'manage').getAttribute('aria-current'), 'page'); assert.equal(w.document.activeElement?.textContent, 'Report', 'the heading has the focus');
});

test('DOC-T18 s5 a flowchart as a drawing', async (t) => {
  assert.equal(CH.missing, undefined); const g = CH.readChart('flowchart LR\n O[Owner words] --> B[Brief] --> C{Ready?}\n C -- no --> B\n C -->|yes| D[Dax] & T[Tess]\n D & T --> R');
  assert.deepEqual(g.nodes.map((n) => [n.id, n.text, n.shape]), [['O', 'Owner words', 'box'], ['B', 'Brief', 'box'], ['C', 'Ready?', 'ask'], ['D', 'Dax', 'box'], ['T', 'Tess', 'box'], ['R', 'R', 'box']]);
  assert.deepEqual(g.edges.map((e) => [e.from, e.to, e.text]), [['O', 'B', ''], ['B', 'C', ''], ['C', 'B', 'no'], ['C', 'D', 'yes'], ['C', 'T', 'yes'], ['D', 'R', ''], ['T', 'R', '']]);
  const l = CH.layoutChart(g); const at = Object.fromEntries(l.nodes.map((n) => [n.id, n])); assert.ok(at.O.x < at.B.x && at.B.x < at.C.x && at.C.x < at.D.x && at.D.x < at.R.x); assert.equal(at.D.x + at.D.w / 2, at.T.x + at.T.w / 2, 'two in one step share a column'); assert.ok(at.D.y + at.D.h < at.T.y);
  assert.deepEqual(l.edges.filter((e) => e.back).map((e) => [e.from, e.to]), [['C', 'B']]); for (const n of l.nodes) assert.ok(n.x >= 0 && n.y >= 0 && n.x + n.w <= l.w && n.y + n.h <= l.h);
  const up = CH.layoutChart(CH.readChart('flowchart LR\n A --> D & T\n D & T --> R\n R -- red --> D')), q = Object.fromEntries(up.nodes.map((n) => [n.id, n])); const [red] = up.edges.filter((e) => e.back); assert.match(red.d, new RegExp(`V${q.D.y}$`), 'over the boxes, not through Tess'); assert.ok(Number(/V([\d.]+)H/.exec(red.d)[1]) < q.D.y && Number(/V([\d.]+)H/.exec(red.d)[1]) >= 0);
  for (const bad of ['sequenceDiagram\nA->>B: x', 'flowchart LR\nsubgraph one\nA-->B\nend', 'flowchart LR\nA ~~nope~~ B', '']) assert.equal(CH.readChart(bad), null, bad);
  const w = await world(t, withAtlas(), 'atlas/manage'); const svg = w.one('docs-chart'); assert.ok(svg); assert.match(svg.getAttribute('aria-label'), /Owner words.*Brief/); assert.match(svg.textContent, /no/);
  const n = md('```mermaid\npie title x\n```'); assert.equal(tags(n, 'pre')[0].textContent, 'pie title x');
});

test('DOC-T18 s6 a changed file is read again; s7 one that cannot be read says so', async (t) => {
  await t.test('changed', async (s) => { const g = withAtlas(); const w = await world(s, g); const id = g.idOf('ATLAS.md'); const map = structuredClone(g.map); map.stamp = 's_00000002'; map.files.find((f) => f[0] === id)[7] = 'r_00000002';
    w.state.files[id] = fileOf(id, { rev: 'r_00000002', text: '# Atlas — the boss\n\nNew words.' }); w.state.map = map; w.state.peek = { ...w.state.peek, stamp: map.stamp }; await w.tick(61_000); await w.settle(); assert.match(page(w).textContent, /New words/); assert.match(node(w, 'atlas').textContent, /the boss/); });
  await t.test('unreadable', async (s) => { const g = withAtlas(); g.files[g.idOf('team-dev.md')] = Object.assign(new Error('x'), { code: 'docs_slow' }); const w = await world(s, g, 'atlas/team-dev'); assert.match(w.root.textContent, /could not be read/); assert.equal(nodes(w).length, 4); });
});
test('DOC-T18 s8 the address list knows the places of the tree', () => { for (const p of ['/docs/atlas', '/docs/atlas/team-dev']) assert.equal(read(p)?.view, 'docs', p); assert.notEqual(read('/docs/atlas/../x')?.view, 'docs'); });
