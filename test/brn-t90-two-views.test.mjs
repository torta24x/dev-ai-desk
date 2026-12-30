// BRN-T90 [sev:med] Dev Desk T-0277: the Branches page has two views, Stages and Dial; the third view is deleted, not hidden (public/branches.js, branch-zoom.js, branch-progress.js, index.html, src/server.mjs, docs).
// Owner words (2026-12-25, verbatim): "Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible."
// Supersedes T-0208 (owner 12-22 'more 3d') and T-0235 ('forget about 3D'): the tests of the 3D view go with it.
// BRN-T90 s1 two switches: the radios read Stages, Dial; no third key; the arrows go round the two; the page never shows another view.
// BRN-T90 s2 a kept choice of the deleted view opens the Dial and is written back at once, with nothing else changed; every other kept choice opens as it did and is not rewritten.
// BRN-T90 s3 the seven addresses of the deleted view answer 404 and their files are gone; the files of the two views are still served.
// BRN-T90 s4 no word of the deleted view is left in public/, src/, docs/*.md and README.md, but for the one rule that sends a kept choice to the Dial; the zoom still reads a box as a page for the Docs maps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { mountBranches, readStore } from '../public/branches.js';
import { attachZoom } from '../public/branch-zoom.js';
import { shapes, viewOf } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)); const KEY = 'desk-branches'; const OLD = 'yard'; // the name the deleted view had in the store
const all = () => shapes().map(([, r]) => r); const clean = (n) => n.textContent.replace(/[\s​]+/g, ' ').trim();
// The page of brn-t40-head-row.test.mjs: the desk page opens on Stages.
async function page({ stored = {}, firstView = 'stages', rows = all() } = {}) {
  const document = makeDocument(); globalThis.document = document; const create = document.createElement; document.createElement = (t) => Object.assign(create(t), { setPointerCapture() {}, releasePointerCapture() {} }); const root = document.createElement('main'); document.body.append(root); const kept = { ...stored }; const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const view = viewOf(rows); const writes = [];
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener() {}, removeEventListener() {} };
  const p = mountBranches({ document, root, tab: document.createElement('button'), count: document.createElement('span'), win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { writes.push(v); kept[k] = v; } }, openTicket() {}, api: async () => structuredClone(view), shot: async () => new Response('{}', { status: 404 }), ...(firstView ? { firstView } : {}) }); await p.show(); await wait();
  const visible = (n) => { for (let x = n; x && x !== document; x = x.parentNode) if (x.hidden) return false; return true; }; const g = { document, root, kept, wait, writes };
  g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k && visible(x)) ?? null; g.press = async (k) => { const b = g.key(k); assert.ok(b, `the button ${k}`); b.focus(); await b.click(); await wait(); };
  g.radios = () => root.querySelectorAll('[role="radio"]').filter((b) => /^v:/.test(b.dataset.key ?? '') /* Delta 2026-12-30 (T-0397): the window switch (w:) is a radiogroup too; this file is about the views (v:) */); g.checked = () => g.radios().filter((b) => b.getAttribute('aria-checked') === 'true').map(clean); g.seen = () => root.dataset.view; g.store = () => JSON.parse(kept[KEY] ?? '{}'); return g;
}
const text = (s) => ({ [KEY]: JSON.stringify(s) });

test('BRN-T90 s1 the switch says Stages, Dial and no more; the arrows go round the two; the page shows no other view', async () => {
  const g = await page(); assert.deepEqual(g.radios().map(clean), ['Stages', 'Dial']); assert.deepEqual(g.radios().map((b) => b.dataset.key), ['v:stages', 'v:dial']); assert.equal(g.key(`v:${OLD}`), null, 'no third key'); assert.deepEqual(g.checked(), ['Stages']);
  const seen = [g.seen()]; const at = async (key) => { await g.document.fire(g.document.activeElement, 'keydown', { key }); await g.wait(); seen.push(g.seen()); return g.seen(); }; g.key('v:stages').focus();
  assert.deepEqual([await at('ArrowRight'), await at('ArrowRight'), await at('ArrowLeft'), await at('ArrowLeft')], ['dial', 'stages', 'dial', 'stages']);
  await g.press('v:dial'); seen.push(g.seen()); assert.equal(g.root.querySelectorAll('.brdial').length, 1); await g.press('v:stages'); seen.push(g.seen()); assert.ok(g.root.querySelectorAll('[data-lane-row]').length > 5);
  for (const v of seen) assert.ok(['stages', 'dial'].includes(v), `the page showed "${v}"`);
});

const KEPT = { v: 1, fav: ['x'], view: OLD, viewPicked: true, folds: { finished: true }, done: true }; // what a reader who chose the deleted view has in the browser
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s", R22): done and done48 are gone from the store, win (the window) is new. Replaces: 'done', 'done48' (the switches of the finished ones, BWN-T8 s1) by 'win'. Nothing else of this file changes.
const KEYS = ['by', 'cat', 'fav', 'fold', 'folds', 'tag', 'v', 'view', 'viewPicked', 'win']; // the keys the page writes, and no other
test('BRN-T90 s2 a kept choice of the deleted view opens the Dial, and the store says so before any press', async () => {
  const g = await page({ stored: text(KEPT) }); assert.deepEqual(g.checked(), ['Dial']); assert.equal(g.seen(), 'dial'); assert.equal(g.root.querySelectorAll('.brdial').length, 1, 'the circle is drawn'); assert.equal(g.root.querySelectorAll('[data-lane-row]').length, 0, 'and no rows of Stages');
  assert.ok(g.writes.length >= 1, 'written at once, with no press'); const s = g.store(); assert.equal(s.view, 'dial'); assert.equal(s.viewPicked, true); assert.deepEqual(s.fav, ['x']); assert.deepEqual(s.folds, { finished: true }); assert.equal('done' in s, false, 'the key of the removed switch is not written back'); // Delta 2026-12-30 (T-0397): was assert.equal(s.done, true)
  assert.deepEqual(Object.keys(s).sort(), KEYS, 'no key beyond those of before'); assert.doesNotMatch(g.kept[KEY], new RegExp(OLD), 'the old name is out of the browser');
  const again = await page({ stored: g.kept }); assert.deepEqual(again.checked(), ['Dial']); assert.equal(again.writes.length, 0, 'the next visit writes nothing');
});
test('BRN-T90 s2 a kept Stages and a chosen Dial open as they are and are not written again; the deleted view that nobody chose opens Stages', async () => {
  for (const [name, s, want] of [['a kept Stages', { v: 1, fav: ['x'], view: 'stages', viewPicked: true }, 'stages'], ['a chosen Dial', { v: 1, fav: ['x'], view: 'dial', viewPicked: true, done48: true }, 'dial'], ['not chosen', { v: 1, fav: ['x'], view: OLD }, 'stages'], ['a Dial nobody chose', { v: 1, fav: [], view: 'dial' }, 'stages']]) {
    const stored = text(s); const g = await page({ stored }); assert.equal(g.seen(), want, name); assert.equal(g.kept[KEY], stored[KEY], `${name}: the stored text`); assert.equal(g.writes.length, 0, `${name}: no write`);
  }
});
test('BRN-T90 s2 reading the store writes nothing; a view that never was opens the first one', () => {
  let wrote = 0; const of = (s, first = 'stages') => readStore({ getItem: () => JSON.stringify({ v: 1, ...s }), setItem: () => { wrote += 1; } }, first);
  const moved = of({ view: OLD, viewPicked: true }); assert.equal(moved.view, 'dial'); assert.equal(moved.viewPicked, true); assert.deepEqual(Object.keys(moved).sort(), KEYS);
  assert.equal(of({ view: OLD }).view, 'stages'); assert.equal(of({ view: OLD }, 'dial').viewPicked, false); const odd = of({ view: 'cube', viewPicked: true }); assert.equal(odd.view, 'stages'); assert.equal(odd.viewPicked, false); assert.equal(wrote, 0);
});

const GONE_FILES = ['branch-yard.js', 'branch-yard-plan.js', 'branch-yard-solids.js', 'branch-yard.css', 'anatomy-iso-kit.mjs', 'anatomy-iso.css', 'ANATOMY-LICENSE.txt'];
test('BRN-T90 s3 the seven addresses answer 404 and their files are gone; the two views are served', async (t) => {
  const server = createDeskServer(openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} })); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const get = async (f) => { const res = await fetch(`http://127.0.0.1:${server.address().port}/${f}`, { headers: { 'x-desk-user': 'owner1' } }); await res.arrayBuffer(); return res.status; };
  for (const f of ['branches.js', 'branch-dial.js', 'branch-lanes.js', 'branch-zoom.js']) assert.equal(await get(f), 200, `${f} (the control)`);
  const served = []; for (const f of GONE_FILES) if (await get(f) !== 404) served.push(f); assert.deepEqual(served, [], 'still served');
  assert.deepEqual(GONE_FILES.filter((f) => existsSync(join(ROOT, 'public', f))), [], 'still in public/');
});

const WORDS = /\b(yard|byard|anatomy|KEY_SHAPES)\b|(?<![%\w])3D(?![%\w])/i; // "%3D" in a data address of login.html is no hit
const TEXT = /\.(js|mjs|cjs|css|html|md|txt|json|svg|sh)$/;
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const hitsOf = (files) => files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((line, i) => [`${relative(ROOT, f)}:${i + 1}`, line]).filter(([, line]) => WORDS.test(line)));
test('BRN-T90 s4 no word of the deleted view in public/, src/, docs/*.md and README.md, but for the one rule of the store', () => {
  const files = [...walk(join(ROOT, 'public')), ...walk(join(ROOT, 'src'))].filter((f) => TEXT.test(f)); assert.ok(files.length > 60, `${files.length} files read`);
  files.push(...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => join(ROOT, 'docs', f)), join(ROOT, 'README.md')); // not docs/before-after: the folder of this branch has the word in its name
  const rule = ([at, line]) => at.startsWith('public/branches.js:') && /\byard\b/.test(line) && /\bdial\b/.test(line) && !/3D|byard|anatomy|KEY_SHAPES/i.test(line); const hits = hitsOf(files);
  assert.deepEqual(hits.filter((h) => !rule(h)).map(([at]) => at), [], 'lines that still name it'); assert.equal(hits.filter(rule).length, 1, 'the one rule that sends a kept choice to the Dial');
});
test('BRN-T90 s4 the page links no style of the deleted view and imports none of its files', () => {
  const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8'); const links = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((m) => m[1]); assert.ok(links.includes('branch-dial.css') && links.includes('branch-lanes.css'), 'the control'); assert.deepEqual(links.filter((f) => GONE_FILES.includes(f)), []);
  const js = readFileSync(join(ROOT, 'public/branches.js'), 'utf8'); const from = [...js.matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1]); assert.ok(from.includes('branch-dial.js') && from.includes('branch-lanes.js')); assert.deepEqual(from.filter((f) => GONE_FILES.includes(f)), []); assert.match(js, /VIEWS = \[\['stages', 'Stages'\], \['dial', 'Dial'\]\]/);
});
// The open Docs branches give the zoom a box with data-top and data-wheel="pan" (docs.js, docs-graphs.js): that stays.
test('BRN-T90 s4 the zoom still reads a box as a page and lets the wheel scroll it; it no longer has top() and sees()', async () => {
  const src = readFileSync(join(ROOT, 'public/branch-zoom.js'), 'utf8'); assert.match(src, /dataset\.top === '1'/); assert.match(src, /dataset\.wheel === 'pan'/);
  const document = makeDocument(); const view = document.createElement('div'); document.body.append(view); view.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 }); Object.defineProperties(view, { clientWidth: { get: () => 1000 }, clientHeight: { get: () => 600 } });
  const z = attachZoom(view, { document, win: { setTimeout, clearTimeout } }); assert.deepEqual(['top', 'sees'].filter((k) => k in z), [], 'read by no page'); for (const k of ['controls', 'place', 'reveal', 'reset', 'by', 'scale', 'first', 'destroy']) assert.ok(k in z, k);
  const box = document.createElement('div'); box.style.setProperty('width', '1840px'); box.style.setProperty('height', '4800px'); Object.assign(box.dataset, { top: '1', wheel: 'pan' }); z.place(box, { key: 'map' }); const at = () => box.style.getPropertyValue('transform');
  assert.equal(at(), 'translate(0px, 0px) scale(1)', 'a page starts at its top left corner'); await document.fire(view, 'wheel', { clientX: 500, clientY: 300, deltaX: 0, deltaY: 120, deltaMode: 0 }); assert.equal(at(), 'translate(0px, -120px) scale(1)', 'the wheel scrolls it'); await document.fire(view, 'keydown', { key: 'PageDown' }); assert.equal(at(), 'translate(0px, -660px) scale(1)', 'PageDown');
  assert.equal(z.controls.querySelectorAll('button').find((b) => b.dataset.zoom === 'fit').title, 'Show the whole page'); z.destroy();
});
