import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BRN-T63 [sev:high] Dev Desk T-0223: a project with dev ends at dev; main is not spoken of any more.
// Owner words (2026-12-23 09:0x, verbatim): "update branches tab when merege to dev and main is compketed"
// Owner words (2026-12-23 09:25, verbatim; it wins): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs"
// BRN-T63 s1 the desk's answer: no main cell, no main event, the project says it has no main stage; the branch main itself is still a base branch. s2 concludeAt in an old config changes nothing.
// BRN-T63 s3 the one exception: merged into main and not in dev. s4 no sentence of any branch the desk can make asks for a merge into main.
// BRN-T63 s5 the page itself: Stages, the opened row, Dial, card, window, legend and every tooltip without the word; the centre says "Deployed" (T-0235, 12-24). s6 a project without dev still ends at main.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the chip Done (48 h) is gone and its store key done48 is not read (BWN-T8 s1, s5); the rigs of this file no longer set it, the Dial draws the complete ones at once (BWN-T9 s2). No assertion of the file changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_KINDS } from '../public/branch-graph.js';
import * as P from '../public/branch-progress.js';
import { mountBranches } from '../public/branches.js';
import { everyBranch, H, mergedRig, NOW, rowFor } from './brn-every.mjs';
import { makeDocument } from './fake-dom.mjs';

const { milestonesOf, sentenceOf, shortOf } = P; const stagesOf = (r) => P.stagesOf(r); // a new name: without it only the tests that need it are red
const MIN = 60_000; const MAIN = /\bmains?\b/i; const settle = () => new Promise((r) => setTimeout(r, 15));
// alpha: one complete, one in dev and in main, one that waits, one in work, one in main only.
async function project(t, more) {
  const g = mergedRig(t, more); g.squash(1, 'work/complete', 9 * H); const both = g.work('work/both', 9 * H); g.land('Merge work/both', 8 * H, both); g.live = g.dev; g.squash(2, 'work/waits', 3 * H); g.put('work/building', g.commit('a step', [g.base], H)); g.put('work/no-pull', g.commit('one', [g.base], 9 * H)); g.land('Merge work/no-pull', 2 * H, g.heads.get('work/no-pull')); return g;
}
const released = (g) => g.setMain(g.commit('dev into main', [g.git(0, 'rev-parse', 'refs/heads/main'), g.dev], H));

test('BRN-T63 s1 a project with dev has no main stage: not in a cell, not in the trail, also after dev went into main', async (t) => {
  const g = await project(t); released(g); await g.read(); const p = g.p(true); assert.ok(p.na.includes('main'), 'the project says so'); assert.ok(!p.na.includes('dev')); const rows = [...p.rows, ...p.done].filter((r) => r.branch !== 'main' && r.branch !== 'dev'); assert.ok(rows.length >= 5);
  for (const r of rows) { assert.deepEqual([r.cells.main.s, r.cells.main.tone], ['na', 'na'], r.branch); assert.ok(!stagesOf(r).includes('main'), r.branch); assert.ok(!(r.trail?.git ?? []).some(([k]) => k === 'main'), `${r.branch}: ${JSON.stringify(r.trail?.git)}`); }
  assert.ok(rows.some((r) => (r.trail?.git ?? []).some(([k]) => k === 'merge')), 'the merge into dev is still told'); assert.ok(!Object.hasOwn(EVENT_KINDS, 'main'), 'the page has no sign for it'); assert.ok(p.done.every((r) => r.doneIn === 'dev'));
});
test('BRN-T63 s1 the branch main itself stays a base branch, also when only GitHub has it', async (t) => {
  const g = mergedRig(t); await g.read(); const is = (what) => { for (const n of ['main', 'dev']) { const r = g.row(n); assert.equal(milestonesOf(r, g.now).trunk, true, `${n}, ${what}`); assert.match(sentenceOf(r, g.now).text, /^Base branch/, `${n}, ${what}`); } }; is('here');
  g.git(0, 'symbolic-ref', 'HEAD', 'refs/heads/none'); g.git(0, 'update-ref', '-d', 'refs/heads/main'); await g.read(3 * MIN); assert.deepEqual(g.row('main').machines, ['github']); is('only on GitHub');
});
test('BRN-T63 s2 concludeAt is not read any more', async (t) => {
  const said = []; for (const concludeAt of [undefined, 'dev', 'main']) { const g = await project(t, concludeAt ? { repo: { concludeAt } } : {}); await g.read(); assert.equal(g.row('work/complete').complete, true, `concludeAt ${concludeAt}`); said.push(['complete', 'both', 'waits', 'building', 'no-pull'].map((n) => { const r = g.row(`work/${n}`); return [n, r.state, r.complete ?? null, r.doneIn ?? null, r.cells.main.s, sentenceOf(r, g.now).id].join(' '); })); }
  assert.deepEqual(said[1], said[0]); assert.deepEqual(said[2], said[0]); assert.deepEqual(said[0].map((x) => x.split(' ')[1]), ['merged', 'merged', 'merged', 'open', 'merged']);
});
test('BRN-T63 s3 merged into main and not in dev: the one time that main is named', async (t) => {
  const g = await project(t); const tip = g.work('work/hotfix', 6 * H); const oid = g.setMain(g.commit('hotfix (#9)', [g.git(0, 'rev-parse', 'refs/heads/main')], 5 * H)); g.pr(9, 'work/hotfix', tip, 5 * H, oid, { baseRefName: 'main' }); await g.read();
  const r = g.row('work/hotfix'); const s = sentenceOf(r, g.now); assert.equal(r.cells.main.s, 'merged'); assert.notEqual(r.state, 'merged'); assert.equal(s.id, 'main-only'); assert.equal(s.text, 'Merged into main, not in dev yet. Next: merge it into dev'); assert.equal(s.group, 'action');
  g.land('Merge work/hotfix', H, tip); await g.read(3 * MIN); const after = g.row('work/hotfix'); assert.equal(after.state, 'merged'); assert.equal(after.cells.main.s, 'na'); assert.doesNotMatch(sentenceOf(after, g.now).text, MAIN);
});
test('BRN-T63 s4 of all branches the desk can make: main is named only by the exception and by projects without dev', () => {
  const bad = new Map(); let n = 0; const ids = new Set(); for (const [project, facts, repo, read] of everyBranch()) {
    if (!repo.dev || facts.trunk) continue; const row = { ...rowFor(facts, repo, read), repo: project }; const s = sentenceOf(row, NOW); ids.add(s.id); n++;
    if (s.id !== 'main-only' && MAIN.test([s.text, s.do, s.cannot, shortOf(row, NOW).text].join(' '))) bad.set(s.id, s.text); if (['dev-only', 'dev-undeployed'].includes(s.id) || /merge dev|deploy dev/.test(s.text)) bad.set(s.id, s.text);
    if (row.cells.main.s !== 'na' && !(row.cells.main.s === 'merged' && row.cells.dev.s !== 'merged')) bad.set(`cell ${row.cells.main.s}`, s.text);
  }
  assert.ok(n > 20_000 && ids.has('main-only') && ids.has('merged-waits') && ids.has('merged-used'), `${n}: ${[...ids].join()}`); assert.deepEqual([...bad], []);
});

// ---- the page on the desk's own answer ----
const said = (root) => { const out = []; const walk = (n) => { for (const c of n.kids ?? []) walk(c); if (!n.kids?.length && n._text) out.push(n._text); for (const k of ['aria-label', 'title', 'alt', 'placeholder']) { const v = n.getAttribute?.(k); if (v) out.push(v); } if (n.title) out.push(String(n.title)); }; walk(root); return [...new Set(out)]; };
async function page(t, g, stored) {
  const view = structuredClone(g.b.view()); view.repos[0].rows = view.repos[0].rows.filter((r) => r.branch !== 'main'); // its own name
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const make = document.createElement; document.createElement = (tag) => Object.assign(make(tag), { setPointerCapture() {}, releasePointerCapture() {} }); const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; }; const root = add('main'); const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], viewPicked: true, done: true, folds: { quiet: false, base: false }, ...stored }) };
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener() {}, removeEventListener() {}, URL }; const p = mountBranches(DONE({ document, root, tab: add('button'), count: add('span'), win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api: async (_, path) => (/events/.test(path) ? { events: [] } : structuredClone(view)), shot: async () => new Response('{}', { status: 404 }) })); await p.show(); await settle(); return { root, document, view, page: p };
}
// T-0235 (12-24), owner: "So the center part would be, let's say, deployed."
test('BRN-T63 s5 on the page for a project with dev: the word is nowhere, and the centre says "Deployed"', async (t) => {
  const g = await project(t); released(g); await g.read(); const check = (root, what) => assert.deepEqual(said(root).filter((x) => MAIN.test(x)), [], what);
  const a = await page(t, g, { view: 'stages' }); const rows = a.root.querySelectorAll('[data-lane-row]'); assert.ok(rows.length >= 5); check(a.root, 'Stages'); for (const n of rows) { await n.querySelector('.blsay').click(); } await settle(); assert.ok(a.root.querySelectorAll('.blnine').length >= 5, 'the rows are open'); check(a.root, 'the opened rows');
  const names = a.view.repos[0].rows.map((r) => r.id); for (const id of names) { const open = a.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === `w:${id}`); if (!open) continue; await open.click(); await settle(); check(a.root, `the window of ${id}`); } assert.ok(a.root.querySelectorAll('[role="dialog"]').length >= 1, 'a window is open'); a.page.hide();
  const b = await page(t, g, { view: 'dial' }); assert.equal(b.root.querySelector('[data-hub]').querySelector('.brringname').textContent, '5 Deployed'); assert.match(b.root.querySelector('.brdialsvg').getAttribute('aria-label'), /^Branches as a git graph/); check(b.root, 'Dial and legend'); const buttons = b.root.querySelectorAll('[data-row]'); assert.ok(buttons.length >= 5);
  let x = 0; for (const n of buttons) { await b.document.fire(n, 'pointerover', { clientX: x += 5, clientY: 5 }); assert.equal(b.root.querySelector('.brcard').hidden, false); check(b.root.querySelector('.brcard'), 'the card'); assert.equal(b.root.querySelector('.brcardn').textContent, b.view.repos[0].rows.concat(b.view.repos[0].done).find((r) => r.id === n.dataset.row).branch, 'the card of this one'); }
});
// T-0235 (12-24), owner: "So the center part would be, let's say, deployed."
test('BRN-T63 s6 a project without dev ends at main, and its centre says "Deployed" too', async (t) => {
  const g = mergedRig(t, { repo: { dev: undefined, deploy: undefined } }); const tip = g.work('work/a', 6 * H); g.setMain(g.commit('Merge work/a', [g.git(0, 'rev-parse', 'refs/heads/main'), tip], 5 * H)); await g.read(); const r = g.row('work/a'); assert.equal(r.state, 'merged'); assert.equal(r.doneIn, 'main'); assert.equal(r.complete, true); assert.equal(r.cells.main.s, 'merged'); assert.ok(!g.p().na.includes('main') && g.p().na.includes('dev')); assert.equal(stagesOf(r).at(-1), 'main');
  assert.match(sentenceOf(r, g.now).text, /^Merged into main \d+ [A-Z][a-z]{2} \d\d:\d\d\. Nothing left to do$/); assert.equal(milestonesOf(r, g.now).list.at(-1).id, 'merged'); const b = await page(t, g, { view: 'dial' }); assert.equal(b.root.querySelector('[data-hub]').querySelector('.brringname').textContent, '5 Deployed'); assert.ok(b.root.querySelectorAll('[data-spoke]').some((x) => x.dataset.spoke === r.id && x.dataset.done === '1'), 'merged into main is complete there');
});
