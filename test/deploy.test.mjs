// Seam: public/deploy.js, the Deployment architecture segment (T-0072): the two linked graphs, zoom and pan, the node
// side panel, the live markers from /api/pipeline, and the owner 11-20 click rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { GRAPHS, emptyState, setItem, pipelineView } from '../src/pipeline.mjs';
const doc = makeDocument();
globalThis.document = doc;
await import('../public/overlay.js');
await import('../public/deploy.js');
const D = globalThis.DeskDeploy;

const AT = '2026-12-02T10:00:00Z';
function stateWith(rows) { let s = emptyState(); for (const [i, r] of rows.entries()) s = setItem(s, r, `2026-12-02T0${i}:00:00Z`); return pipelineView(s); }
const SEED = stateWith([
  { item: '3D set', chunk: 'integrate', node: 'gate', state: 'running', branch: 'feature/2026-12-02-3d-set-on-dev', sha: '94dd27350', links: { log: '/home/x/gate.log' } },
  { item: 'H12a', chunk: 'cit-t08', node: 'ci', state: 'red', links: { pr: 'https://github.com/o/r/pull/290' } },
  { item: 'T-0072', chunk: 'ui', node: 'build', state: 'running', ticket: 'T-0072' },
]);
const settle = () => new Promise((r) => setTimeout(r, 5));
function mount({ view = SEED, opened = [] } = {}) {
  let answer = view; const asked = [];
  const api = async (method, path) => { asked.push(path); return answer; };
  const seg = D.mount({ document: doc, api, openTicket: (k) => opened.push(k), schedule: () => () => {} });
  doc.body.append(seg.el);
  return { seg, asked, opened, setView: (v) => { answer = v; }, done: () => { seg.destroy(); seg.el.remove(); } };
}
const nodeEl = (seg, id) => seg.el.querySelectorAll('[data-node]').find((n) => n.dataset.node === id);
const btn = (root, text) => root.querySelectorAll('button').find((b) => b.textContent === text);

test('DG-1 layout: Development above Deployment, no two boxes overlap, Feature ready links to the first Deployment node', () => {
  const L = D.layout(GRAPHS);
  const [dev, dep] = L.bands; assert.deepEqual([dev.id, dep.id], ['development', 'deployment']); assert.ok(dev.y + dev.h <= dep.y);
  const boxes = [...L.nodes.values()];
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} overlaps ${b.id}`);
  assert.deepEqual(L.links.map((l) => [l.from, l.to]), [['ready', 'gate']]);
});

test('DG-2 zoom keeps the point under the cursor still, stays within limits, and fit shows the whole box', () => {
  const v = D.zoomAt({ x: 0, y: 0, k: 1 }, 2, 100, 50);
  assert.deepEqual(v, { x: -100, y: -50, k: 2 }); // world point (100,50) stays at screen (100,50)
  assert.equal(D.zoomAt({ x: 0, y: 0, k: 3.9 }, 4, 0, 0).k, D.ZOOM_MAX);
  assert.equal(D.zoomAt({ x: 0, y: 0, k: 0.3 }, 0.1, 0, 0).k, D.ZOOM_MIN);
  const f = D.fitView({ x: 0, y: 0, w: 2000, h: 600 }, 1000, 600, 0);
  assert.equal(f.k, 0.5); assert.equal(f.x, 0); assert.equal(f.y, 150); // centred
});

test('DG-3 markers keep the order they were first seen in until reload', () => {
  const order = D.orderer();
  const a = [{ item: 'B', chunk: 'x', node: 'ci' }, { item: 'A', chunk: 'x', node: 'ci' }];
  assert.deepEqual(order(a).map((i) => i.item), ['B', 'A']);
  assert.deepEqual(order([...a].reverse()).map((i) => i.item), ['B', 'A']); // the file reordered; the screen does not
  assert.deepEqual(order([{ item: 'C', chunk: 'x', node: 'ci' }, ...a]).map((i) => i.item), ['B', 'A', 'C']); // new ones go last
});

test('DG-4 the segment draws both graphs with a marker per live item; the red path is red', async () => {
  const m = mount(); await m.seg.load();
  assert.deepEqual(m.asked, ['/api/pipeline']);
  assert.equal(m.seg.el.querySelectorAll('[data-node]').length, GRAPHS.reduce((n, g) => n + g.nodes.length, 0));
  const markers = m.seg.el.querySelectorAll('[data-item]');
  assert.deepEqual(markers.map((x) => [x.dataset.item, x.dataset.at]), [['3D set', 'gate'], ['H12a', 'ci'], ['T-0072', 'build']]);
  assert.ok(nodeEl(m.seg, 'ci').classList.contains('red')); assert.ok(!nodeEl(m.seg, 'gate').classList.contains('red'));
  const redEdges = m.seg.el.querySelectorAll('[data-edge]').filter((e) => e.classList.contains('redpath')).map((e) => e.dataset.edge);
  assert.deepEqual(redEdges, ['ci>redlogs', 'redlogs>build']);
  assert.match(m.seg.el.querySelectorAll('.dstatus')[0].textContent, /3 items/);
  m.done();
});

test('DG-5 a click on a node focuses it and opens its side panel; a click outside closes the panel', async () => {
  const m = mount(); await m.seg.load();
  await doc.fire(nodeEl(m.seg, 'ci'), 'click');
  assert.equal(m.seg.focused(), 'ci'); assert.ok(nodeEl(m.seg, 'ci').classList.contains('focus'));
  const panel = m.seg.el.querySelectorAll('.dpanel')[0];
  assert.equal(panel.hidden, false);
  for (const words of ['CI shards', 'What it does', 'Owner', 'github', 'Inputs', 'Outputs', 'Command or file', 'GitHub Actions', 'Now here', 'H12a', 'Last 5 runs', 'Links'])
    assert.ok(panel.textContent.includes(words), words);
  assert.equal(panel.querySelectorAll('a').find((a) => a.textContent === 'pr').getAttribute('href'), 'https://github.com/o/r/pull/290');
  await doc.fire(doc.body, 'mousedown');
  assert.equal(panel.hidden, true);
  m.done();
});

test('DG-6 double click zooms in at the point, right click zooms back out, wheel zooms, buttons zoom and fit', async () => {
  const m = mount(); await m.seg.load();
  const stage = m.seg.el.querySelectorAll('.dstage')[0];
  const k0 = m.seg.view().k;
  await doc.fire(stage, 'dblclick', { clientX: 200, clientY: 100 }); const k1 = m.seg.view().k; assert.ok(k1 > k0);
  const r = await doc.fire(stage, 'contextmenu', { clientX: 200, clientY: 100 }); assert.ok(r.defaultPrevented); assert.ok(Math.abs(m.seg.view().k - k0) < 1e-9);
  await doc.fire(stage, 'wheel', { deltaY: -100, clientX: 10, clientY: 10 }); assert.ok(m.seg.view().k > k0);
  await btn(m.seg.el, 'Fit').click(); assert.ok(Math.abs(m.seg.view().k - k0) < 1e-9);
  await btn(m.seg.el, '+').click(); assert.ok(m.seg.view().k > k0); await btn(m.seg.el, '−').click(); assert.ok(Math.abs(m.seg.view().k - k0) < 1e-9);
  assert.match(m.seg.el.querySelectorAll('.dworld')[0].getAttribute('transform'), /^translate\([-\d.]+ [-\d.]+\) scale\([\d.]+\)$/);
  m.done();
});

test('DG-7 pinch with two fingers zooms; a one finger drag pans', async () => {
  const m = mount(); await m.seg.load(); const stage = m.seg.el.querySelectorAll('.dstage')[0];
  const k0 = m.seg.view().k; const x0 = m.seg.view().x;
  await doc.fire(stage, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
  await doc.fire(stage, 'pointermove', { pointerId: 1, clientX: 160, clientY: 100 });
  assert.ok(Math.abs(m.seg.view().x - (x0 + 60)) < 1e-9);
  await doc.fire(stage, 'pointerdown', { pointerId: 2, clientX: 200, clientY: 100 });
  await doc.fire(stage, 'pointermove', { pointerId: 2, clientX: 260, clientY: 100 }); // fingers 40 apart, then 100
  assert.ok(m.seg.view().k > k0 * 2);
  await doc.fire(stage, 'pointerup', { pointerId: 1 }); await doc.fire(stage, 'pointerup', { pointerId: 2 });
  m.done();
});

test('DG-8 Feature ready jumps to the first Deployment node', async () => {
  const m = mount(); await m.seg.load();
  const jump = m.seg.el.querySelectorAll('[data-jump]')[0]; assert.equal(jump.dataset.jump, 'gate');
  await doc.fire(jump, 'click');
  assert.equal(m.seg.focused(), 'gate');
  assert.ok(m.seg.el.querySelectorAll('.dpanel')[0].textContent.includes('Local gate'));
  m.done();
});

test('DG-9 show(ticket) opens the graph on that item: its node focused, its marker picked out; unknown says so', async () => {
  const m = mount(); await m.seg.show('T-0072');
  assert.equal(m.seg.focused(), 'build');
  const mk = m.seg.el.querySelectorAll('[data-item]').find((x) => x.dataset.item === 'T-0072'); assert.ok(mk.classList.contains('hl'));
  await m.seg.show('feature/2026-12-02-3d-set-on-dev'); assert.equal(m.seg.focused(), 'gate'); // a branch finds it too
  await m.seg.show('T-0999');
  assert.match(m.seg.el.querySelectorAll('.dstatus')[0].textContent, /T-0999 is not in the pipeline now/);
  m.done();
});

test('DG-10 a ticket in the node panel opens the ticket; a refresh keeps the focus and redraws the markers', async () => {
  const m = mount(); await m.seg.load();
  await doc.fire(nodeEl(m.seg, 'build'), 'click');
  await btn(m.seg.el.querySelectorAll('.dpanel')[0], 'T-0072').click(); assert.deepEqual(m.opened, ['T-0072']);
  m.setView(stateWith([{ item: 'T-0072', chunk: 'ui', node: 'review', state: 'running', ticket: 'T-0072' }]));
  await m.seg.load();
  assert.equal(m.seg.focused(), 'build');
  assert.deepEqual(m.seg.el.querySelectorAll('[data-item]').map((x) => x.dataset.at), ['review']);
  m.done();
});

test('DG-11 a missing or broken state file shows an empty graph with the reason, never a crash', async () => {
  const m = mount({ view: { ...SEED, items: [], runs: {}, red: { nodes: [], edges: [] }, missing: true } }); await m.seg.load();
  assert.match(m.seg.el.querySelectorAll('.dstatus')[0].textContent, /No state file yet/);
  m.setView({ ...SEED, items: [], runs: {}, red: { nodes: [], edges: [] }, error: 'x is not JSON' }); await m.seg.load();
  assert.match(m.seg.el.querySelectorAll('.dstatus')[0].textContent, /x is not JSON/);
  m.done();
});

// Δ 2026-12-16 (T-0072 port onto r14): the segment is a tab in the top row (owner 12-12 "the tab has to be on top"),
// not a header icon button; its page is #deployMain under the tabs, like System and Trial usage.
test('DG-12 the board page carries the segment: its files, a Deploy tab in the top row, /deploy links, and the ticket panel link', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\/deploy\.css">/); assert.match(html, /<script src="\/deploy\.js"><\/script>/);
  const views = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
  // T-0449 C3: Deploy moved into the Ship strip under the header; Ship stands in the Views row where Deploy stood.
  const strip = /<nav id="shipStrip"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
  assert.match(strip, /<button id="depTab"[^>]*aria-selected="false"[^>]*>Deploy<\/button>/);
  assert.match(views, /<button id="shipTab"[^>]*>Ship<\/button>/); assert.ok(!views.includes('id="depTab"'), 'Deploy is no longer in the Views row');
  assert.ok(views.indexOf('id="sysTab"') < views.indexOf('id="shipTab"'), 'Ship (where Deploy stood) sits after System');
  assert.match(html, /<main class="g-page" id="deployMain" hidden data-testid="deploy-main"><\/main>/); // Δ 2026-12-16 (T-0072 on main 6b59776): GRID-T01 g-page
  assert.match(html, /showInGraph: \(key\) => globalThis\.DeskBoard\.deployOpen\?\.\(key\)/);
  assert.match(html, /pages\.add\('deploy', \{ tab: 'depTab', main: 'deployMain', page: deployPage \}\)/);
  // Delta 2026-12-29 (T-0326, owner 12-29 "almost every tab every card need to have its own URL"): /deploy and /deploy/T-0072 (an old #deploy= link: NAV-T1 s5, NAV-T5 s2); the ticket panel's way in is one move
  assert.match(html, /B\.deployOpen = \(key = null\) => nav\.move\(/); assert.match(html, /note\('deploy', key \? \[key\] : \[\]\)/); assert.match(html, /deploy: page\('deploy', 'depTab'/);
  assert.match(html, /pages\?\.current\(\) === 'deploy'/); // the CI tab row hears that Deploy took the page
  const css = readFileSync(new URL('../public/deploy.css', import.meta.url), 'utf8');
  for (const rule of ['.dedge.redpath', '.dnode.red', '.dmark.hl', '.dnode.focus', '.dpanel', '#deployMain[hidden]']) assert.ok(css.includes(rule), rule);
});

// DG-14: tabs.js mountTabs takes extra pages (add): Deploy shows #deployMain, hides the cards and the other pages,
// selects only its tab, is stored and restored, and hides again when another tab or the CI row takes the page.
test('DG-14 mountTabs.add("deploy") swaps the page like System: one tab selected, stored, restored, hidden on leave', async () => {
  const { mountTabs } = await import('../public/tabs.js');
  const { makeDocument: mk } = await import('./fake-dom.mjs');
  const world = (stored = null) => {
    const d = mk(); const make = (tag, id, hidden = false) => { const n = d.createElement(tag); n.setAttribute('id', id); n.hidden = hidden; d.body.append(n); return n; };
    const els = {}; for (const id of ['deskTab', 'flowTab', 'sysTab', 'depTab', 'usageTab']) els[id] = make('button', id);
    els.cards = make('div', 'cards'); for (const id of ['usageMain', 'systemMain', 'deployMain']) els[id] = make('main', id, true);
    const kept = new Map(stored ? [['desk-tab', stored]] : []); const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
    const log = []; let foc = 'board';
    const dual = { focus: async (v) => { foc = v; }, focused: () => foc };
    const page = (name) => ({ show: () => log.push(name + '.show'), hide: () => log.push(name + '.hide') });
    const t = mountTabs({ document: d, storage, dual, usage: page('usage'), system: page('system'), Observer: undefined });
    t.add('deploy', { tab: 'depTab', main: 'deployMain', page: page('deploy') });
    const selected = () => Object.keys(els).filter((id) => id.endsWith('Tab') && els[id].getAttribute('aria-selected') === 'true');
    return { els, kept, log, t, selected };
  };
  const w = world(); await w.t.show('system'); w.log.length = 0;
  await w.t.show('deploy');
  assert.equal(w.els.deployMain.hidden, false); assert.equal(w.els.cards.hidden, true); assert.equal(w.els.systemMain.hidden, true);
  assert.deepEqual(w.log, ['system.hide', 'deploy.show']); assert.deepEqual(w.selected(), ['depTab']);
  assert.equal(w.kept.get('desk-tab'), 'deploy'); assert.equal(w.t.current(), 'deploy');
  w.log.length = 0; await w.t.show('board');
  assert.deepEqual(w.log, ['deploy.hide']); assert.equal(w.els.deployMain.hidden, true); assert.equal(w.els.cards.hidden, false);
  await w.t.show('deploy'); w.log.length = 0; w.t.leave();
  assert.deepEqual(w.log, ['deploy.hide']); assert.equal(w.els.deployMain.hidden, true); assert.deepEqual(w.selected(), []);
  const r = world('deploy'); await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(r.els.deployMain.hidden, false); assert.deepEqual(r.selected(), ['depTab']); assert.ok(r.log.includes('deploy.show'));
  await r.t.show('board'); assert.equal(typeof r.els.depTab.onclick, 'function', 'the Deploy tab is wired'); await r.els.depTab.onclick(); assert.deepEqual(r.selected(), ['depTab']);
});

test('DG-13 a click keeps the same node element, so a double click on a node still reaches the stage and zooms', async () => {
  const m = mount(); await m.seg.load();
  const before = nodeEl(m.seg, 'pr'); await doc.fire(before, 'click');
  assert.equal(nodeEl(m.seg, 'pr'), before);
  const k0 = m.seg.view().k; await doc.fire(before, 'dblclick', { clientX: 300, clientY: 200 }); assert.ok(m.seg.view().k > k0);
  m.done();
});

// DG-15 (T-0072 on main 6b59776, T-0140 grid): the deploy stage shows the shared 40/8 px grid like the flow .fstage:
// it carries class g-page and deploy.css paints no flat background over it.
test('DG-15 the deploy stage carries the shared g-page grid and deploy.css paints no flat background over it', async () => {
  const m = mount(); await m.seg.load();
  const stage = m.seg.el.querySelectorAll('.dstage')[0];
  assert.match(stage.className, /\bg-page\b/);
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../public/deploy.css', import.meta.url), 'utf8');
  const rule = /\.dstage\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(!/background\s*:/.test(rule), '.dstage sets no background');
});
