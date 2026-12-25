// DOC-T15 [sev:mid] Dev Desk T-0246 point 10: a home without files takes no room in the row of home chips of the Docs page.
// Owner words: none. The point comes from the review of 24 December 2026 (lead).
// DOC-T15 s1 (C1) a home with 0 files has no chip, each home with files has one. s2 a home whose folder is missing stays in "left out" with its count.
// DOC-T15 s3 a home that gets its first file gets its chip at the next read, and one that loses its last file loses it. s4 a hidden home (off) with files keeps its chip.
// Pins (true before and after the change, held by a planted fault): s2, s4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, docsMap, docsWorld, F, LEFT, P } from './fixtures/docs/page.mjs';

const M = await import('../public/docs.js');
// Two homes more, as the scan writes them: Dock is an empty folder, the folder of Well is not there. Each has its one package without a file.
const wideMap = (stamp, change = () => {}) => {
  const map = docsMap({ stamp }); const add = (id, label, kind, more) => { map.homes.push({ id, label, kind, copies: false, files: 0, found: true, leftOut: Object.fromEntries(Object.keys(LEFT).map((k) => [k, 0])), ...more }); map.packages.push({ id: P(map.packages.length + 1), home: map.homes.length - 1, path: '', label, archive: false, files: 0, missing: 0, ambiguous: 0, outside: 0, notHere: 0 }); };
  add('dock', 'Dock', 'repo', {}); add('well', 'Well', 'memory', { found: false }); map.homes.at(-1).leftOut.rootMissing = 1; change(map); return map;
};
const dockFile = (map) => { const pkg = map.packages.length - 2; assert.equal(map.packages[pkg].label, 'Dock'); map.files.push([F(900), pkg, 'pier.md', 'pier.md', 'The first page of the dock', 3, 90, 'r_00000001', 0, 0, 0, 0, 0, 0, 0]); map.heads.push([0]); map.packages[pkg].files = 1; map.homes.find((h) => h.id === 'dock').files = 1; };
const world = async (t, map = wideMap('s_00000001')) => { const w = await docsWorld(t, M, { map }); await w.open(); return w; };
const next = async (w, map) => { w.state.map = map; w.state.peek = { on: true, count: map.files.length, stamp: map.stamp, reading: false, partial: false }; await w.tick(60_000); await w.settle(); };
const chips = (w) => w.seen('docs-chip').map((c) => c.textContent.replace(/\s+/g, ' ').trim());
const FULL = ['Rules 4', 'Skills 20', 'Notes 40', 'Alpha 200'];

test('DOC-T15 s1 a home with 0 files has no chip', async (t) => {
  const w = await world(t); assert.deepEqual(chips(w), FULL);
});

test('DOC-T15 s2 a home whose folder is missing stays in "left out" with its count', async (t) => {
  // each of the four homes with files leaves out 13 things (LEFT of the fixture); the missing folder is one more
  const w = await world(t); assert.equal(w.one('docs-status-left').textContent, '53 left out'); await w.press(w.one('docs-status-left'));
  const lost = w.all('docs-panel-item').map((n) => n.textContent.replace(/\s+/g, ' ')).filter((x) => /home folder not found/.test(x)); assert.equal(lost.length, 1); assert.match(lost[0], /Well/); assert.match(lost[0], /\b1\b/);
});

test('DOC-T15 s3 the first file of a home brings its chip at the next read, the last one takes it away', async (t) => {
  const w = await world(t); await next(w, wideMap('s_00000002', dockFile)); assert.deepEqual(chips(w), [...FULL, 'Dock 1']);
  await w.press(w.chip('dock')); assert.equal(w.chip('dock').getAttribute('aria-pressed'), 'false', 'the new chip works'); await w.press(w.chip('dock'));
  await next(w, wideMap('s_00000003')); assert.deepEqual(chips(w), FULL);
});

test('DOC-T15 s4 a hidden home with files keeps its chip, over a new read too', async (t) => {
  const w = await world(t); const all = () => FULL.map((x) => x.split(' ')[0].toLowerCase()).filter((id) => w.chip(id)); await w.press(w.chip('alpha')); assert.deepEqual(all(), ['rules', 'skills', 'notes', 'alpha']); assert.equal(w.chip('alpha').getAttribute('aria-pressed'), 'false');
  await next(w, wideMap('s_00000002', dockFile)); assert.deepEqual(all(), ['rules', 'skills', 'notes', 'alpha']); assert.equal(w.chip('alpha').getAttribute('aria-pressed'), 'false'); await w.press(w.chip('alpha')); assert.equal(data(w.chip('alpha'), 'home'), 'alpha'); assert.equal(w.chip('alpha').getAttribute('aria-pressed'), 'true');
});
