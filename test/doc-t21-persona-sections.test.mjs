// DOC-T21 [sev:mid] Dev Desk D26 (T-0407): the sections of a persona page come from one file, persona-sections.json in the Atlas folder.
// Owner words: none (ticket T-0407, lead brief).
// DOC-T21 s1 no file = the usual sections and no note. s2 broken JSON, a link, a file over the size, a wrong shape = the usual sections and a note without a path.
// DOC-T21 s3 a good file = its order and its titles. s4 the route gives { names, sections } and a note only when broken; no Atlas home = { names: {} }. s5 the two default lists are equal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const T = await import('../src/team-names.mjs').catch((e) => ({ missing: e.message }));
const P = await import('../public/docs-persona.js').catch((e) => ({ missing: e.message }));
const FILES = { 'ATLAS.md': '# Atlas — the manager\n', 'team-dev.md': '# Dev team: Dax\n' };
function box(t, more = {}) { const dir = mkdtempSync(join(tmpdir(), 'doct21-')); t.after(() => rmSync(dir, { recursive: true, force: true })); for (const [k, v] of Object.entries({ ...FILES, ...more })) writeFileSync(join(dir, k), v); return dir; }
const seen = (dir) => { assert.equal(T.missing, undefined); return T.openTeamNames({ dir }).sections(); };
const NOTE = 'persona-sections.json cannot be read, so the usual sections are shown';

test('DOC-T21 s1 no file: the usual sections, no note', (t) => {
  const r = seen(box(t)); assert.deepEqual(r.sections.map((s) => s.title), ['Who', 'Jobs', 'Rules', 'Done when', 'Names']); assert.equal(r.note, undefined);
  assert.deepEqual(r.sections[0], { title: 'Who', from: ['Persona', 'Who Atlas is'] }); assert.deepEqual(r.sections[4].from, ['@agents', '@name']);
});
test('DOC-T21 s2 broken: the usual sections and a note with no path', async (t) => {
  const good = JSON.stringify([{ title: 'A', from: ['x'] }]); const cases = {
    json: '{oops', object: '{}', empty: '[]', 'no title': '[{"from":[]}]', 'long title': JSON.stringify([{ title: 'x'.repeat(41), from: [] }]), 'same title': JSON.stringify([{ title: 'A', from: [] }, { title: 'A', from: [] }]),
    '13 sections': JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ title: `T${i}`, from: [] }))), 'from not list': '[{"title":"A","from":"x"}]', '13 from': JSON.stringify([{ title: 'A', from: Array.from({ length: 13 }, () => 'x') }]),
    'long from': JSON.stringify([{ title: 'A', from: ['y'.repeat(61)] }]), 'empty from word': '[{"title":"A","from":[""]}]', 'over the size': ` ${'x'.repeat(300_000)}${good}`,
  };
  for (const [name, text] of Object.entries(cases)) await t.test(name, (s) => { const r = seen(box(s, { 'persona-sections.json': text })); assert.equal(r.sections.length, 5, name); assert.equal(r.note, NOTE); assert.doesNotMatch(JSON.stringify(r), /doct21|tmp/); });
  await t.test('a link', (s) => { const dir = box(s); writeFileSync(join(dir, 'real.json'), good); symlinkSync(join(dir, 'real.json'), join(dir, 'persona-sections.json')); const r = seen(dir); assert.equal(r.sections.length, 5); assert.equal(r.note, NOTE); });
});
test('DOC-T21 s3 a good file: its order and its titles', (t) => {
  const want = [{ title: 'Rules', from: ['Rules'] }, { title: 'Who', from: [] }, { title: 'Names', from: ['@name', '@agents'] }]; const r = seen(box(t, { 'persona-sections.json': JSON.stringify(want) })); assert.deepEqual(r.sections, want); assert.equal(r.note, undefined);
});
test('DOC-T21 s4 the route', async (t) => {
  const { openDocs } = await import('../src/docs-api.mjs'); const ask = (docs) => docs.route({ method: 'GET', path: '/api/docs/names', query: new URLSearchParams(), isOwner: true }).then((r) => JSON.parse(r.text));
  const mk = (dir) => { const d = openDocs({ config: { docs: { enabled: true, homes: [{ id: 'atlas', label: 'Atlas', kind: 'rule', root: dir, include: ['*.md'] }] } } }); t.after(() => d.close()); return d; };
  const ok = await ask(mk(box(t))); assert.deepEqual(Object.keys(ok).sort(), ['names', 'sections']); assert.equal(ok.names.dev, 'Dax'); assert.equal(ok.sections.length, 5);
  const bad = await ask(mk(box(t, { 'persona-sections.json': '{oops' }))); assert.equal(bad.sectionsNote, NOTE); assert.equal(bad.sections.length, 5);
  const none = openDocs({ config: { docs: { enabled: true } } }); t.after(() => none.close()); assert.deepEqual(await ask(none), { names: {} });
});
test('DOC-T21 s5 the two default lists are equal', () => { assert.equal(P.missing, undefined); assert.deepEqual(P.DEFAULT_SECTIONS, seen(mkdtempSync(join(tmpdir(), 'doct21-'))).sections); });
