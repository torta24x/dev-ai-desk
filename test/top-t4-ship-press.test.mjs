// TOP-T4 [sev:high] Dev Desk T-0449 slice 1: a press on Ship, and the old addresses that mark Ship and a sub-tab.
// Owner words (2027-01-02, verbatim): "deployment, uh, report, and doc can be merged into one with subtabs."
// Contract C3: "Press on Ship: open the last used sub-tab if it shows (`localStorage` key `desk-ship` = `deploy` | `reports` | `docs`, written at each show of one of the three), else the first that shows, by the same path as a press on that sub-tab (one address entry). When a Ship page is already open: nothing."
// Contract C3: "Untouched: `pages.add` of the three, `/deploy`, `/deploy/T-0072`, `/reports`, `/docs/...`, `#deploy=`, `#docs=`, `desk-tab`, `there()`, `asks`, ... No `/ship`."
// Acceptance 4: "Each old address and # link opens its page with Ship and the sub-tab marked; Back and Forward step through."
// check-r1 R2: "Last used sub-tab only when it shows. A press on Ship while a Ship page is open does nothing."
// TOP-T4 s1 the first press: Deploy when nothing was kept. s2 the kept sub-tab, when it shows; else the first that shows. s3 one entry per press, and the key is written at each show.
// TOP-T4 s4 a press while a Ship page is open: nothing, no entry. s5 the old addresses mark Ship and the sub-tab. s6 Back and Forward. s7 no /ship address.
// Mutant: Ship always opens Deploy (s2 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ship, SUB } from './helpers/top-desk.mjs';

const marked = (w) => ({ ship: w.$('shipTab').getAttribute('aria-selected'), sub: SUB.filter((id) => w.$(id).getAttribute('aria-selected') === 'true') });

test('TOP-T4 s1 with nothing kept, a press on Ship opens the first sub-tab that shows: Deploy; one new entry', async (t) => {
  const w = await ship(t, '/board'); const n = w.bar.urls.length; await w.press('shipTab');
  assert.equal(w.shown(), 'deploy'); assert.equal(w.bar.here, '/deploy'); assert.equal(w.bar.urls.length, n + 1, 'one entry'); assert.deepEqual(marked(w), { ship: 'true', sub: ['depTab'] });
  assert.equal(w.kept.get('desk-ship'), 'deploy', 'written at the show');
});

test('TOP-T4 s2 the kept sub-tab opens when it shows; when it does not, the first that shows does', async (t) => {
  for (const [kept, id, view] of [['reports', 'repTab', 'reports'], ['docs', 'docsTab', 'docs'], ['deploy', 'depTab', 'deploy']]) {
    const w = await ship(t, '/board', { storage: { 'desk-ship': kept } }); await w.press('shipTab'); assert.equal(w.shown(), view, `kept ${kept}`); assert.deepEqual(marked(w), { ship: 'true', sub: [id] });
  }
  let w = await ship(t, '/board', { storage: { 'desk-ship': 'docs' }, off: ['docs'] }); await w.press('shipTab'); assert.equal(w.shown(), 'deploy', 'Docs kept but off: Deploy');
  w = await ship(t, '/board', { storage: { 'desk-ship': 'docs' }, off: ['docs', 'deploy'] }); await w.press('shipTab'); assert.equal(w.shown(), 'reports', 'Docs kept but off, Deploy off: Reports');
  w = await ship(t, '/board', { storage: { 'desk-ship': 'deploy' }, off: ['deploy'] }); await w.press('shipTab'); assert.equal(w.shown(), 'reports', 'Deploy kept but off: Reports');
  w = await ship(t, '/board', { storage: { 'desk-ship': 'docs' }, viewer: 'viewer1' }); await w.press('shipTab'); assert.equal(w.shown(), 'reports', 'view user, Docs kept: Reports');
  w = await ship(t, '/board', { storage: { 'desk-ship': 'made-up' } }); await w.press('shipTab'); assert.equal(w.shown(), 'deploy', 'a word that is no sub-tab is no choice');
});

test('TOP-T4 s3 a show of any of the three writes desk-ship; a press on a sub-tab is one entry and keeps Ship marked', async (t) => {
  const w = await ship(t, '/board'); let n = w.bar.urls.length;
  for (const [id, path, key] of [['repTab', '/reports', 'reports'], ['docsTab', '/docs', 'docs'], ['depTab', '/deploy', 'deploy']]) {
    await w.press(id); n += 1; assert.equal(w.bar.urls.length, n, `${id} one entry`); assert.equal(w.bar.here, path); assert.equal(w.kept.get('desk-ship'), key); assert.equal(marked(w).ship, 'true');
  }
  await w.press('deskTab'); assert.equal(w.kept.get('desk-ship'), 'deploy', 'leaving does not clear it'); await w.press('shipTab'); assert.equal(w.bar.here, '/deploy', 'the last one shown comes back');
});

test('TOP-T4 s4 a press on Ship while a Ship page is open does nothing: no entry, no reload of the page, the same page', async (t) => {
  for (const path of ['/reports', '/deploy', '/docs']) {
    const w = await ship(t, path); const urls = [...w.bar.urls], calls = w.calls.length, at = w.bar.here; await w.press('shipTab');
    assert.deepEqual(w.bar.urls, urls, `${path} no entry`); assert.equal(w.bar.here, at); assert.equal(w.calls.length, calls, `${path} no page call`); assert.equal(marked(w).ship, 'true');
  }
});

test('TOP-T4 s5 each old address and # link opens its page with Ship and the sub-tab marked', async (t) => {
  for (const [url, at, id, view, kept] of [['/deploy', '/deploy', 'depTab', 'deploy', 'deploy'], ['/deploy/T-0072', '/deploy/T-0072', 'depTab', 'deploy', 'deploy'], ['/reports', '/reports', 'repTab', 'reports', 'reports'],
    ['/docs', '/docs', 'docsTab', 'docs', 'docs'], ['/docs/flows', '/docs/flows', 'docsTab', 'docs', 'docs'], ['/#deploy=T-0072', '/deploy/T-0072', 'depTab', 'deploy', 'deploy'], ['/#docs=flows', '/docs/flows', 'docsTab', 'docs', 'docs']]) {
    const w = await ship(t, url); assert.equal(w.bar.here, at, url); assert.equal(w.shown(), view, url); assert.deepEqual(marked(w), { ship: 'true', sub: [id] }, url);
    assert.equal(w.visible('shipStrip'), true, `${url} strip`); assert.equal(w.kept.get('desk-ship'), kept, `${url} key`);
  }
  const w = await ship(t, '/board'); assert.deepEqual(marked(w), { ship: 'false', sub: [] });
});

test('TOP-T4 s6 Back and Forward step through Board, Ship pages and the sub-tab marks follow', async (t) => {
  const w = await ship(t, '/board'); await w.press('shipTab'); await w.press('repTab'); await w.press('docsTab');
  assert.deepEqual(w.bar.urls.slice(-3), ['/deploy', '/reports', '/docs']); assert.deepEqual(marked(w), { ship: 'true', sub: ['docsTab'] });
  const written = w.bar.urls.length; assert.equal(written, 4, 'the start at /board and three presses: four entries');
  await w.bar.back(); await w.settle(); assert.deepEqual([w.bar.here, w.shown(), marked(w)], ['/reports', 'reports', { ship: 'true', sub: ['repTab'] }]);
  await w.bar.back(); await w.settle(); assert.deepEqual([w.bar.here, w.shown(), marked(w)], ['/deploy', 'deploy', { ship: 'true', sub: ['depTab'] }]);
  await w.bar.back(); await w.settle(); assert.deepEqual([w.bar.here, w.shown(), marked(w)], ['/board', 'board', { ship: 'false', sub: [] }]); assert.equal(w.visible('shipStrip'), false, 'the strip goes with the page');
  await w.bar.forward(); await w.settle(); assert.deepEqual([w.bar.here, marked(w)], ['/deploy', { ship: 'true', sub: ['depTab'] }]);
  assert.equal(w.bar.urls.length, written, 'Back and Forward write nothing');
});

test('TOP-T4 s7 there is no /ship address', async (t) => {
  const w = await ship(t, '/ship'); assert.notEqual(w.bar.here, '/ship'); assert.equal(w.shown(), 'board', 'an address that is no page opens the Board as before');
  assert.ok(!/['"]\/ship['"]/.test((await import('node:fs')).readFileSync(new URL('../public/address.js', import.meta.url), 'utf8')), 'address.js names no /ship');
});
