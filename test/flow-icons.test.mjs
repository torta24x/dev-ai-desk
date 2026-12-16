// ICN-T1 ICN-T2 ICN-T3 ICN-T4 ICN-T5 ICN-T6 ICN-T7 ICN-T8 ICN-T9 ICN-T10 ICN-T11 [sev:high] Dev Desk T-0137: role icons, r14 look shapes and the look CSS (W1).
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more details in simple language."
// ICN-T1 ICONS has 13 keys (12 KINDS in order, then done); ICON_VIEW is 24.
// ICN-T2 each icon: 1 to 8 nodes (lucide wand-sparkles has 8; K8 copies exactly), allowed tags, no key attr, every number in 0..24.
// ICN-T3 the 13 icons are pairwise different and none is empty.
// ICN-T4 iconOf maps each role on an agent node and a stage node to its key; done, ask; null for ticket, next, bare lead and helper, null.
// ICN-T5 shapeOf: look off equals outline(); look r14 gives silhouette polygons; rings pass the left and right middle.
// ICN-T6 legendItemsFor(null) equals legendItems(); r14 gives 12 closed, finite, distinct items.
// ICN-T8 public/LUCIDE-LICENSE.txt holds the full ISC permission and warranty text (T-0137 r1 L1).
// ICN-T7 flowshapes.js source: lucide + ISC License comment, no import, no document word, no fetch.
// ICN-T8 flow.css: .ficon, .fstory, .fhover rules.
// ICN-T9 the T-0137 block of flow.css has no hex colour and no max-width media query.
// ICN-T10 the 10 r14 rings differ pairwise in at least 400 pixels at 256 x 76 (K3).
// Seams: public/flowshapes.js exports (ICONS, ICON_VIEW, iconOf, shapeOf, legendItemsFor, outline, silhouette, legendItems), public/flow.css text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as FS from '../public/flowshapes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const KINDS = ['input', 'rewrite', 'plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
const STEPS = KINDS.filter((k) => k !== 'input' && k !== 'rewrite');
const need = (name) => { assert.equal(typeof FS[name], 'function', `flowshapes.js exports ${name}()`); return FS[name]; };
const icons = () => { assert.ok(FS.ICONS && typeof FS.ICONS === 'object', 'flowshapes.js exports ICONS'); return FS.ICONS; };
const TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);

test('ICN-T1 ICONS has exactly 13 keys: the 12 KINDS in order, then done; ICON_VIEW is 24', () => {
  assert.deepEqual(Object.keys(icons()), [...KINDS, 'done']);
  assert.equal(FS.ICON_VIEW, 24);
});

test('ICN-T2 each icon has 1 to 8 nodes, allowed tags, no key attr, every number within 0..24', () => {
  for (const [k, nodes] of Object.entries(icons())) {
    assert.ok(Array.isArray(nodes) && nodes.length >= 1 && nodes.length <= 8, `${k} has 1 to 8 nodes, has ${nodes?.length}`);
    for (const n of nodes) {
      assert.ok(TAGS.has(n.tag), `${k} tag ${n.tag} is allowed`);
      assert.ok(n.attrs && typeof n.attrs === 'object', `${k} node has attrs`);
      assert.ok(!('key' in n.attrs), `${k} has no key attr`);
      for (const [a, v] of Object.entries(n.attrs)) {
        const nums = String(v).match(/-?\d*\.?\d+(?:e-?\d+)?/g) || [];
        // d may hold relative commands (a2 2 0 0 0-2 2), so its numbers are checked by size only; every other attr must sit in 0..24
        if (a === 'd') for (const s of nums) assert.ok(Math.abs(Number(s)) <= 24, `${k} d number ${s} within -24..24`);
        else if (a === 'points' || /^(x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height)$/.test(a))
          for (const s of nums) assert.ok(Number(s) >= 0 && Number(s) <= 24, `${k} ${a} number ${s} within 0..24`);
      }
    }
  }
});

test('ICN-T3 the 13 icon JSON strings are pairwise different and none is "[]"', () => {
  const js = Object.entries(icons()).map(([k, v]) => [k, JSON.stringify(v)]);
  assert.equal(js.length, 13);
  for (const [k, s] of js) assert.notEqual(s, '[]', `${k} is not empty`);
  assert.equal(new Set(js.map(([, s]) => s)).size, 13, 'all 13 differ');
});

test('ICN-T4 iconOf: roles on agent and stage nodes, done, ask, and the null cases', () => {
  const iconOf = need('iconOf');
  const ROLES = [['plan', 1, 'plan'], ['plan', 2, 'reprompt'], ['rewrite', 1, 'rewrite'], ['check', 1, 'check'], ['context', 1, 'context'], ['build', 1, 'build'],
    ['test', 1, 'testwrite'], ['run', 1, 'testrun'], ['review', 1, 'review'], ['final', 1, 'final'], ['rework', 1, 'rework']];
  for (const kind of ['helper', 'stage']) for (const [role, round, key] of ROLES) {
    const r = iconOf({ kind, loop: { role, round } });
    assert.ok(r, `${kind} ${role} r${round} has an icon`); assert.equal(r.key, key, `${kind} ${role} r${round}`);
    assert.deepEqual(r.nodes, icons()[key], `${kind} ${role} nodes come from ICONS.${key}`);
  }
  assert.equal(iconOf({ kind: 'stage', loop: { role: 'done' } })?.key, 'done');
  assert.equal(iconOf({ kind: 'ask' })?.key, 'input');
  for (const n of [{ kind: 'ticket' }, { kind: 'next' }, { kind: 'lead' }, { kind: 'helper' }, null]) assert.equal(iconOf(n), null, `null for ${JSON.stringify(n)}`);
});

// ---- geometry helpers (copied idea from flow-shapes-r14.test.mjs SHP-T5) ----
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const dSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const dRing = (r, p) => Math.min(...r.map((a, i) => dSeg(p, a, r[(i + 1) % r.length])));
const ptsOf = (o) => String(o.attrs.points).trim().split(/\s+/).map((s) => s.split(',').map(Number));
const noNegZero = (r) => r.map((p) => p.map((v) => v + 0)); // silhouette('context') holds -0

test('ICN-T5 shapeOf: look off equals outline(); r14 polygons equal silhouette(); rings touch the left and right middle', () => {
  const shapeOf = need('shapeOf'), outline = need('outline'), silhouette = need('silhouette');
  for (const [w, h] of [[256, 76], [120, 40]]) {
    for (const look of [undefined, null, 'x', 'R14']) for (const k of [...KINDS, null]) assert.deepEqual(shapeOf(k, w, h, look), outline(k, w, h), `look ${look} ${k} ${w}x${h}`);
    for (const k of STEPS) {
      const o = shapeOf(k, w, h, 'r14');
      assert.equal(o.tag, 'polygon', `${k} is a polygon`);
      assert.deepEqual(noNegZero(ptsOf(o)), noNegZero(silhouette(k, w, h)), `${k} points equal silhouette()`);
      assert.equal(Number(o.attrs.width), w); assert.equal(Number(o.attrs.height), h);
      const r = ptsOf(o);
      for (const p of [[0, h / 2], [w, h / 2]]) assert.ok(dRing(r, p) <= 1, `${k} ${w}x${h} misses ${p} by ${dRing(r, p).toFixed(2)}`);
    }
    for (const k of ['rewrite', 'input', null]) assert.deepEqual(shapeOf(k, w, h, 'r14'), outline(k, w, h), `r14 ${k} stays outline()`);
  }
});

test('ICN-T6 legendItemsFor: null equals legendItems(); r14 has 12 closed finite distinct items', () => {
  const lf = need('legendItemsFor'), li = need('legendItems');
  assert.deepEqual(lf(null), li());
  const items = lf('r14'), base = li();
  assert.equal(items.length, 12);
  assert.deepEqual(items.map((i) => i.kind), KINDS);
  assert.deepEqual(items.map((i) => i.label), base.map((i) => i.label));
  for (const i of items) { assert.match(i.d, /^M/, `${i.kind} d starts with M`); assert.match(i.d, /Z$/, `${i.kind} d ends with Z`); assert.doesNotMatch(i.d, /NaN/, `${i.kind} d has no NaN`); }
  assert.equal(new Set(items.map((i) => i.d)).size, 12, '12 distinct d strings');
});

test('ICN-T7 flowshapes.js names lucide and ISC License; no import, no document, no fetch', () => {
  const src = read('public/flowshapes.js');
  assert.match(src, /lucide/i, 'comment names lucide');
  assert.match(src, /ISC License/, 'comment names ISC License');
  assert.doesNotMatch(src, /^\s*import\b/m, 'no import'); assert.doesNotMatch(src, /\bimport\s*\(/, 'no dynamic import');
  assert.doesNotMatch(src, /\bdocument\b/, 'no document');
  assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|https?:\/\//, 'no fetch of any kind');
});

test('ICN-T8 flow.css holds the icon, story and hover card rules', () => {
  const css = read('public/flow.css');
  const rule = (sel) => { const m = css.match(new RegExp(`${sel.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); assert.ok(m, `rule ${sel} exists`); return m[1]; };
  const ficon = rule('.fnode .ficon'); assert.match(ficon, /fill:\s*none/); assert.match(ficon, /stroke-width:\s*1\.75/);
  assert.match(rule('.fnode .fstory'), /var\(--f\)/);
  const fh = rule('.fhover'); assert.match(fh, /position:\s*fixed/); assert.match(fh, /z-index:\s*4\b/);
  assert.match(rule('.fhover[hidden]'), /display:\s*none/);
});

test('ICN-T9 the T-0137 block of flow.css has no hex colour and no max-width media query', () => {
  const css = read('public/flow.css');
  const i = css.search(/Δ 2026-12-15 \(T-0137/); assert.ok(i >= 0, 'a T-0137 delta comment exists in flow.css');
  const tail = css.slice(i);
  assert.doesNotMatch(tail, /#[0-9a-fA-F]{3,8}\b/, 'no hex colour');
  assert.doesNotMatch(tail, /@media[^{]*max-width/, 'no max-width media query');
});

test('ICN-T10 (K3) the 10 r14 rings at 256 x 76 differ pairwise in at least 400 pixels', () => {
  const shapeOf = need('shapeOf'); const W = 256, H = 76;
  const grid = (k) => { const r = ptsOf(shapeOf(k, W, H, 'r14')); const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = inside(r, x + 0.5, y + 0.5) ? 1 : 0; return g; };
  const G = Object.fromEntries(STEPS.map((k) => [k, grid(k)]));
  let min = Infinity, pair = '';
  for (let a = 0; a < STEPS.length; a++) for (let b = a + 1; b < STEPS.length; b++) {
    let d = 0; const A = G[STEPS[a]], B = G[STEPS[b]]; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) d++;
    if (d < min) { min = d; pair = `${STEPS[a]} vs ${STEPS[b]}`; }
  }
  assert.ok(min >= 400, `closest pair ${pair} differs in ${min} px, needs >= 400`);
});

test('ICN-T8 the lucide ISC permission notice sits next to the icons (T-0137 r1 L1)', async () => {
  const { readFileSync } = await import('node:fs'); const { fileURLToPath } = await import('node:url');
  const txt = readFileSync(fileURLToPath(new URL('../public/LUCIDE-LICENSE.txt', import.meta.url)), 'utf8');
  assert.match(txt, /Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee is hereby granted/, 'permission text');
  assert.match(txt, /Copyright \(c\)/, 'copyright line'); assert.match(txt, /THE SOFTWARE IS PROVIDED "AS IS"/, 'warranty text');
});

test('ICN-T11 (T-0137 r2 N3) GET /LUCIDE-LICENSE.txt is served as text/plain and flowshapes.js points at it', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os');
  const { openStore } = await import('../src/store.mjs'); const { createDeskServer } = await import('../src/server.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'desk-lic-')); const store = openStore(join(dir, 'desk.db'), { users: ['manager'], owners: ['manager'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} });
  const server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); store.close(); rmSync(dir, { recursive: true, force: true }); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/LUCIDE-LICENSE.txt`);
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /^text\/plain/); assert.match(await res.text(), /Permission to use, copy, modify/);
  assert.match(readFileSync(fileURLToPath(new URL('../public/flowshapes.js', import.meta.url)), 'utf8'), /LUCIDE-LICENSE\.txt/, 'the served source names the licence file');
});
