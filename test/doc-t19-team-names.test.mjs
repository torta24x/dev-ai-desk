// DOC-T19 [sev:mid] Dev Desk D24: the names of the teams, one file, and Rename on the Atlas pages.
// Owner words (2026-12-31, verbatim): "I should be able to rename the agents from the document page in DevDesk for now."
// DOC-T19 s1 names come from names.json, and from the first heading of the MD file for a role that is not in it. s2 a rename writes names.json and the first heading of that file, and no other line.
// DOC-T19 s3 refused, with nothing written: a bad name, a name that is taken, a role without a file, a link in place of a file. s4 a broken names.json changes nothing and is never written over.
// DOC-T19 s5 the route: owners only, the page of this desk only, the local address only. s6 the page: Rename on a team page, not on "How Atlas manages"; the tree and the page show the new name; a refusal is said.
// DOC-T19 s7 the graph label of an agent has the name of its team; without a name it is as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeDocument } from './fake-dom.mjs';
import { data, walk } from './fixtures/docs/page.mjs';

const T = await import('../src/team-names.mjs').catch((e) => ({ missing: e.message }));
const FILES = { 'ATLAS.md': '# Atlas — the manager\n\n# Atlas again\n', 'manage.md': '# How Atlas manages\n', 'team-dev.md': '# Dev team: Dax\n\nDax builds.\n', 'team-test.md': '# Test team: Tess\n', 'team-users.md': '# Users\n' };
function box(t, more = {}) { assert.equal(T.missing, undefined); const dir = mkdtempSync(join(tmpdir(), 'doct19-')); t.after(() => rmSync(dir, { recursive: true, force: true })); for (const [k, v] of Object.entries({ ...FILES, ...more })) writeFileSync(join(dir, k), v); return dir; }
const text = (dir, f) => readFileSync(join(dir, f), 'utf8'); const refused = (code) => (e) => e.code === code;

test('DOC-T19 s1 the file first, then the heading', (t) => {
  const n = T.openTeamNames({ dir: box(t) }); assert.deepEqual(n.all(), { atlas: 'Atlas', dev: 'Dax', test: 'Tess', users: 'Users' });
  assert.deepEqual(T.openTeamNames({ dir: box(t, { 'names.json': '{"dev":"Dora","ghost":"Boo","test":"<b>"}' }) }).all(), { atlas: 'Atlas', dev: 'Dora', test: 'Tess', users: 'Users' });
  assert.deepEqual(T.openTeamNames({ dir: join(tmpdir(), 'doct19-none') }).all(), {});
});
test('DOC-T19 s2 a rename writes the file of names and one heading', (t) => {
  const dir = box(t), n = T.openTeamNames({ dir }); assert.deepEqual(n.rename('dev', '  Dora  '), { role: 'dev', name: 'Dora' });
  assert.equal(text(dir, 'team-dev.md'), '# Dev team: Dora\n\nDax builds.\n'); assert.deepEqual(JSON.parse(text(dir, 'names.json')), { atlas: 'Atlas', dev: 'Dora', test: 'Tess', users: 'Users' }); assert.equal(n.of('dev'), 'Dora');
  n.rename('atlas', 'Hercules'); assert.equal(text(dir, 'ATLAS.md'), '# Hercules — the manager\n\n# Atlas again\n'); n.rename('users', "Kevin O'Neil"); assert.equal(text(dir, 'team-users.md'), "# Kevin O'Neil\n");
  assert.equal(text(dir, 'manage.md'), FILES['manage.md']); assert.deepEqual(readdirSync(dir).sort(), [...Object.keys(FILES), 'names.json'].sort(), 'no half file stays');
});
test('DOC-T19 s3 a refusal writes nothing', (t) => {
  const dir = box(t), n = T.openTeamNames({ dir }); for (const bad of ['', ' ', 'a'.repeat(25), '<b>x</b>', 'a\nb', '# x', '9x', 'a:b', 'A — b', null, {}]) assert.throws(() => n.rename('dev', bad), refused('bad_name'), String(bad));
  assert.throws(() => n.rename('dev', 'tess'), refused('name_taken')); for (const role of ['manage', 'nobody', '../x', '__proto__', '']) assert.throws(() => n.rename(role, 'Zoe'), refused('not_found'), role);
  symlinkSync(join(dir, 'team-dev.md'), join(dir, 'team-ci.md')); assert.throws(() => n.rename('ci', 'Zoe'), refused('not_found')); assert.equal(text(dir, 'team-dev.md'), FILES['team-dev.md']); assert.ok(!readdirSync(dir).includes('names.json'));
  assert.deepEqual(n.rename('dev', 'Dax'), { role: 'dev', name: 'Dax' }, 'its own name again is no fault');
});
test('DOC-T19 s4 a broken file of names is left alone', (t) => { const dir = box(t, { 'names.json': '{oops' }), n = T.openTeamNames({ dir }); assert.equal(n.of('dev'), 'Dax'); assert.throws(() => n.rename('dev', 'Dora'), refused('names_broken')); assert.equal(text(dir, 'names.json'), '{oops'); assert.equal(text(dir, 'team-dev.md'), FILES['team-dev.md']); });

test('DOC-T19 s5 the route', async (t) => {
  const { openDocs } = await import('../src/docs-api.mjs'); const dir = box(t); const docs = openDocs({ config: { docs: { enabled: true, homes: [{ id: 'atlas', label: 'Atlas', kind: 'rule', root: dir, include: ['*.md'] }] } } }); t.after(() => docs.close());
  const ask = (o = {}) => docs.route({ method: 'POST', path: '/api/docs/names', query: new URLSearchParams(), isOwner: true, ownPage: true, readBody: async () => ({ role: 'dev', name: 'Dora' }), ...o });
  await assert.rejects(ask({ isOwner: false }), refused('docs_off')); await assert.rejects(ask({ publicMode: true }), refused('docs_off')); await assert.rejects(ask({ ownPage: false }), refused('bad_origin')); await assert.rejects(ask({ readBody: async () => null }), refused('bad_name')); assert.equal(text(dir, 'team-dev.md'), FILES['team-dev.md']);
  assert.deepEqual(JSON.parse((await ask()).text), { role: 'dev', name: 'Dora' }); assert.equal(JSON.parse((await ask({ method: 'GET' })).text).names.dev, 'Dora'); await assert.rejects(ask({ path: '/api/docs/map' }), refused('not_found'));
  const none = openDocs({ config: { docs: { enabled: true } } }); t.after(() => none.close()); assert.deepEqual(JSON.parse((await none.route({ method: 'GET', path: '/api/docs/names', query: new URLSearchParams(), isOwner: true })).text), { names: {} });
});

test('DOC-T19 s6 Rename on the page', async () => {
  const { mountTree } = await import('../public/docs-tree.js'); const document = makeDocument(), host = document.createElement('div'); document.body.append(host); const texts = { a: FILES['ATLAS.md'], m: FILES['manage.md'], d: FILES['team-dev.md'] }; let names = { atlas: 'Atlas', dev: 'Dax' }; const sent = [];
  const tree = mountTree({ document, host, ask: async (id) => ({ text: texts[id] }), names: async () => ({ names }), rename: async (role, name) => { sent.push([role, name]); if (name === 'Atlas') throw { code: 'name_taken', message: 'another team has this name' }; names = { ...names, [role]: name }; texts.d = `# Dev team: ${name}\n`; } });
  const rows = [['a', 'ATLAS.md'], ['m', 'manage.md'], ['d', 'team-dev.md']].map(([id, name]) => ({ id, name, rev: 'r1' })); const rest = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); }; const one = (id) => walk(host).find((n) => data(n, 'testid') === id && !n.hidden) ?? null;
  tree.show(rows, 'manage'); await rest(); assert.equal(one('docs-tree-rename'), null); tree.show(rows, 'team-dev'); await rest(); document.fire(one('docs-tree-rename'), 'click'); const field = one('docs-tree-name'); assert.equal(field.value, 'Dax'); assert.equal(document.activeElement, field);
  field.value = 'Atlas'; await document.fire(one('docs-tree-form'), 'submit'); await rest(); assert.match(one('docs-tree-fault').textContent, /another team has this name/); one('docs-tree-name').value = 'Dora'; await document.fire(one('docs-tree-form'), 'submit'); await rest();
  assert.deepEqual(sent, [['dev', 'Atlas'], ['dev', 'Dora']]); assert.equal(one('docs-tree-form'), null); assert.match(host.textContent, /Dev team: Dora/); assert.match(walk(host).find((n) => data(n, 'testid') === 'docs-tree-node' && data(n, 'name') === 'team-dev').textContent, /^Dora/);
});

test('DOC-T19 s7 the graph label', async () => {
  const { setTeamNames, whoOf } = await import('../src/flow-chain.mjs'); const who = (letter, words) => whoOf({ letter, n: 2, ticket: 'T-0404' }, { description: words }); const before = who('D', 'build T-0404: W1 x'); assert.equal(before.name, 'D2 Dev agent');
  setTeamNames((role) => ({ dev: 'Dax', planning: 'Piper', test: 'Tess' })[role] ?? null);
  try { assert.deepEqual([who('D', 'build T-0404: x').name, who('P', 'plan T-0404 r1: x').name, who('T', 'run T-0404 r1: x').long, who('R', 'review T-0404: x').name], ['Dax D2 Dev', 'Piper P2 Plan', 'Tess T2 Test, runner', 'R2 Review agent']); assert.equal(who('D', 'build T-0404: x').id, 'D2'); assert.deepEqual(who('D', 'build T-0404: x').fit, ['Dax D2 Dev', 'Dax D2', 'D2 Dev']); }
  finally { setTeamNames(null); } assert.deepEqual(who('D', 'build T-0404: W1 x'), before);
});
