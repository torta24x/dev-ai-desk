// DOC-T1 [sev:high] Dev Desk T-0241: which files the Docs scan takes, and what it leaves out by count and reason.
// Owner words (verbatim): "all of the MD files, how they are interconnected ... in UML diagram"
// DOC-T1 s1 the includes: every file of the five homes and no other, with its place in the map.
// DOC-T1 s2 a skipped folder, and a folder no include reaches, is never entered; it is a count.
// DOC-T1 s3 a backup copy and a name that is not .md are no box.
// DOC-T1 s4 links: inside the home = a box; out of the home = a count and never opened; a loop ends; one real folder once.
// DOC-T1 s5 a pipe named x.md is counted and does not hold the scan.
// DOC-T1 s6 the limits: files, size, entries, depth; a file that cannot be read stays a box.
// DOC-T1 s7 a root that is missing, a file or a link = "folder not found"; an empty home = a package with 0.
// DOC-T1 s8 ids follow the plan and stand over scans; the stamp moves only with a change.
// DOC-T1 s9 groups are folder segments and stand in path order. s10 purpose, big and the columns.
// Changed 2026-12-25 (T-0251): s10 has one more link column, `at`: which heading holds the link and which one it goes to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, mkdirSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIMITS, fileId, homeOf, makeHomes, pkgId, scan, spied, write } from './fixtures/docs/homes.mjs';

const keys = (m) => m.files.map((f) => f.key).sort();
const WORDS = ['notIncluded', 'tooBig', 'unreadable', 'symlinkOut', 'backup', 'limit', 'skippedFolders', 'notFile', 'rootMissing', 'examples', 'memoryMarkOutside'];

test('DOC-T1 s1 every included file of five homes, and no other', async (t) => {
  const root = homeOf(t); const { docs, expect } = makeHomes(root); const m = await scan(root, docs.homes);
  assert.equal(m.count, expect.count); assert.equal(m.files.length, 511); assert.deepEqual(Object.fromEntries(m.map.homes.map((h) => [h.id, h.files])), expect.perHome);
  assert.deepEqual(m.files.filter((f) => f.home === 'rules').map((f) => f.path).sort(), ['agents/tester.md', 'looks.md', 'main-rules.md', 'pages.md']);
  for (const k of ['alpha/CLAUDE.md', 'alpha/apps/part-07/CLAUDE.md', 'alpha/.claude/skills/review/SKILL.md', 'alpha/docs/README.md', 'alpha/docs/03-archive/calls/old-50.md', 'notes/site plan.md']) assert.ok(m.file(k), k);
  assert.ok(!m.mapText.includes('SKIPPED-TEXT') && !m.mapText.includes('OUTSIDE-TEXT')); assert.equal(m.partial, false);
  for (const h of m.map.homes) assert.deepEqual(Object.keys(h.leftOut).sort(), [...WORDS].sort(), `every left-out word of ${h.id}`);
  const hub = m.file('notes/index.md'); assert.deepEqual([hub.id, hub.out, hub.in], [expect.hub.id, 105, 66]);
  assert.equal(m.files.reduce((a, f) => a + f.missing, 0), 3); assert.equal(m.files.reduce((a, f) => a + f.notHere, 0), 2); assert.equal(m.map.homes.reduce((a, h) => a + h.leftOut.symlinkOut, 0), 1);
});
test('DOC-T1 s2 folders that are never entered', async (t) => {
  const root = homeOf(t); const { docs } = makeHomes(root); const { value: m, seen } = await spied(() => scan(root, docs.homes));
  assert.ok(seen.some(([, p]) => p.startsWith(join(root, 'alpha'))), 'the spy sees the scan');
  for (const part of ['alpha/node_modules', 'alpha/.git/', 'alpha/worktrees', 'alpha/scratch', 'rules/drafts']) assert.deepEqual(seen.filter(([, p]) => p.startsWith(join(root, part))), [], part);
  assert.deepEqual(seen.filter(([n, p]) => p === join(root, 'alpha/.git') && /dir|open|read/i.test(n)), []);
  assert.equal(m.home('alpha').leftOut.skippedFolders, 4); assert.equal(m.home('rules').leftOut.skippedFolders, 0);
  const one = homeOf(t, { 'h/a.md': '# A', 'h/own/b.md': '# B' }); const k = await scan(one, [['h', 'repo', ['**/*.md']]], { limits: { skipFolders: ['own'] } }); assert.deepEqual(keys(k), ['h/a.md'], 'the list comes from the config');
});
test('DOC-T1 s3 backup copies and other names', async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A', 'h/B.MD': '# B', 'h/a.bak.md': 'x', 'h/a.md.bak-1': 'x', 'h/a.mdx': 'x', 'h/amd': 'x', 'h/deep/c.md': '# C' });
  const m = await scan(root, [['h', 'rule', ['*.md']]]); assert.ok(m.file('h/a.md')); for (const k of ['h/a.bak.md', 'h/a.md.bak-1', 'h/a.mdx', 'h/amd', 'h/deep/c.md']) assert.equal(m.file(k), undefined, k);
  assert.ok(m.home('h').leftOut.backup >= 1, 'a.bak.md is counted as a backup');
  const n = await scan(root, [['h', 'rule', ['a.md']]]); assert.deepEqual(keys(n), ['h/a.md']); assert.ok(n.home('h').leftOut.notIncluded >= 1, 'an .md file no include names is counted');
  assert.ok((await scan(root, [['h', 'rule', ['*.md']]], { limits: { skipFiles: [] } })).file('h/a.bak.md'), 'the list comes from the config');
});
test('DOC-T1 s4 links in and out of a home', async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A', 'h/real/b.md': '# B', 'out/c.md': '# PRIVATE-OUT', 'out/deep/d.md': '# PRIVATE-DEEP', 'h2evil/e.md': '# PRIVATE-NEAR' });
  symlinkSync(join(root, 'h/real'), join(root, 'h/again')); symlinkSync(join(root, 'h'), join(root, 'h/real/loop')); symlinkSync('../out', join(root, 'h/away')); symlinkSync(join(root, 'out/c.md'), join(root, 'h/c.md'));
  symlinkSync(join(root, 'h2evil'), join(root, 'h/near')); symlinkSync(join(root, 'h/a.md'), join(root, 'h/same.md')); symlinkSync(join(root, 'nowhere.md'), join(root, 'h/dead.md'));
  const { value: m, seen } = await spied(() => scan(root, [['h', 'repo', ['**/*.md']]]));
  assert.ok(m.file('h/a.md')); assert.ok(m.file('h/same.md') || m.file('h/a.md')); assert.equal(m.files.filter((f) => f.name === 'b.md').length, 1, 'one real folder is walked once');
  for (const k of ['h/away/c.md', 'h/c.md', 'h/near/e.md', 'h/dead.md']) assert.equal(m.file(k), undefined, k); assert.ok(m.home('h').leftOut.symlinkOut >= 3, String(m.home('h').leftOut.symlinkOut)); assert.ok(!m.mapText.includes('PRIVATE'));
  const opened = seen.filter(([n, p]) => /^(readdir|opendir|readFile|open)Sync$/.test(n) && /\/(out|away|near|h2evil)(\/|$)|\/h\/c\.md$/.test(p)); assert.deepEqual(opened, [], 'what leaves the home is never opened');
  const two = homeOf(t); makeHomes(two); const k = await scan(two, [['skills', 'skill', ['*/SKILL.md']]]); assert.equal(k.files.length, 20); assert.equal(k.file('skills/linked/SKILL.md')?.id, fileId('skills', 'linked/SKILL.md')); assert.equal(k.home('skills').leftOut.symlinkOut, 1);
});
test('DOC-T1 s5 a pipe named x.md', { timeout: 20000 }, async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A' }); execFileSync('mkfifo', [join(root, 'h/x.md')]); mkdirSync(join(root, 'h/folder.md'));
  const m = await scan(root, [['h', 'rule', ['*.md']]]); assert.deepEqual(keys(m), ['h/a.md']); assert.ok(m.home('h').leftOut.notFile >= 1);
});
test('DOC-T1 s6 limits', async (t) => {
  const root = homeOf(t, Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`h/f${i}.md`, '# F'])));
  const m = await scan(root, [['h', 'rule', ['*.md']]], { limits: { maxFiles: 10 } }); assert.equal(m.files.length, 10); assert.equal(m.count, 10); assert.equal(m.home('h').leftOut.limit, 2); assert.equal(m.partial, true); assert.equal(m.map.partial, true);
  const big = write(root, 'b/big.md', '# Big\n[f](f.md)\n'); write(root, 'b/f.md'); truncateSync(big, 8388609); const edge = write(root, 'b/edge.md', '# Edge\n[f](f.md)\n'); truncateSync(edge, 8388608);
  const { value: b, seen } = await spied(() => scan(root, [['b', 'rule', ['*.md']]])); assert.equal(b.file('b/big.md').bytes, 8388609); assert.deepEqual(b.from('b/big.md'), []); assert.equal(b.home('b').leftOut.tooBig, 1); assert.ok(!seen.some(([n, p]) => /open|readFile/.test(n) && p === big), 'never opened'); assert.deepEqual(b.from('b/edge.md'), ['link b/f.md 1 2'], 'at the limit it is read');
  if (process.getuid() !== 0) { chmodSync(write(root, 'u/no.md', '# No'), 0); const u = await scan(root, [['u', 'rule', ['*.md']]]); assert.ok(u.file('u/no.md'), 'still a box'); assert.equal(u.home('u').leftOut.unreadable, 1); assert.ok(!u.file('u/no.md').purpose); }
  write(root, 'd/1/2/3/ok.md'); write(root, 'd/1/2/3/4/5/6/7/8/9/10/11/deep.md'); const d = await scan(root, [['d', 'repo', ['**/*.md']]]); assert.deepEqual(keys(d), ['d/1/2/3/ok.md'], 'depth ends at 8');
});
test('DOC-T1 s6b over 20000 entries the home is partial', { timeout: 120000 }, async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A', 'k/z.md': '# Z' }); for (let i = 0; i < 20010; i++) writeFileSync(join(root, 'h', `n${i}.txt`), '');
  const m = await scan(root, [['h', 'repo', ['*.md']], ['k', 'rule', ['*.md']]]); assert.equal(m.partial, true); assert.ok(m.home('h').leftOut.limit >= 1); assert.equal(m.home('k').leftOut.limit, 0, 'the limit is per home'); assert.ok(m.file('k/z.md'));
});
test('DOC-T1 s7 roots that are no folder, and an empty home', async (t) => {
  const root = homeOf(t, { 'real/a.md': '# A', file: 'x' }); symlinkSync(join(root, 'real'), join(root, 'link')); mkdirSync(join(root, 'empty'));
  const m = await scan(root, ['gone', 'file', 'link', 'empty', 'real'].map((id) => [id, 'rule', ['*.md']]));
  assert.deepEqual(m.map.homes.map((h) => [h.id, h.found, h.files, h.leftOut.rootMissing]), [['gone', false, 0, 1], ['file', false, 0, 1], ['link', false, 0, 1], ['empty', true, 0, 0], ['real', true, 1, 0]]);
  for (const id of ['gone', 'file', 'link', 'empty']) assert.equal(m.packages.find((p) => p.homeId === id && p.path === '')?.id, pkgId(id), `${id} has its package`);
});
test('DOC-T1 s8 ids, revs and the stamp', async (t) => {
  const root = homeOf(t, { 'h/sub/a.md': '# A', 'h/b.md': '# B' }); const homes = [['h', 'repo', ['**/*.md']]]; const one = await scan(root, homes); const again = await scan(root, homes);
  assert.equal(one.file('h/sub/a.md').id, fileId('h', 'sub/a.md')); assert.match(one.file('h/b.md').rev, /^r_[0-9a-f]{8}$/); assert.match(one.stamp, /^s_[0-9a-f]{8}$/); assert.equal(one.map.stamp, one.stamp); assert.equal(again.stamp, one.stamp);
  assert.deepEqual([...one.ids.keys()].sort(), one.files.map((f) => f.id).sort());
  appendFileSync(join(root, 'h/b.md'), '\nmore\n'); write(root, 'h/aa.md'); const next = await scan(root, homes); assert.notEqual(next.stamp, one.stamp); assert.equal(next.file('h/b.md').id, one.file('h/b.md').id); assert.notEqual(next.file('h/b.md').rev, one.file('h/b.md').rev); assert.equal(next.file('h/sub/a.md').rev, one.file('h/sub/a.md').rev);
  const label = await scan(root, [['h', 'repo', ['**/*.md'], { label: 'Other' }]]); assert.equal(label.file('h/b.md').id, one.file('h/b.md').id, 'the id is of the home id, not the label');
});
test('DOC-T1 s9 groups by folder, in path order', async (t) => {
  const root = homeOf(t); const { docs } = makeHomes(root); const m = await scan(root, docs.homes); const a = m.packages.filter((p) => p.homeId === 'alpha' && p.files);
  assert.deepEqual(a.map((p) => [p.path, p.files]), [['', 1], ['.claude', 2], ['apps', 23], ['docs', 3], ['docs/01-built', 29], ['docs/02-next', 132], ['docs/03-archive', 150]]);
  assert.deepEqual(a.map((p) => p.archive), [false, false, false, false, false, false, true]); for (const p of a) assert.equal(p.id, pkgId('alpha', p.path)); assert.deepEqual(m.map.homes.map((h) => h.id), ['rules', 'skills', 'notes', 'kit', 'alpha']);
});
test('DOC-T1 s10 purpose, big and size', async (t) => {
  const root = homeOf(t, { 'h/a.md': '---\nname: x\ndescription: From the front\n---\n# Head\n', 'h/b.md': '\nfirst line\n\n# The head\n', 'h/c.md': '\n\nonly text\nmore\n', 'h/d.md': `# ${'long '.repeat(60)}`, 'h/e.md': '', 'h/f.md': `# F\n${'x'.repeat(5000)}` });
  const m = await scan(root, [['h', 'rule', ['*.md']]], { limits: { maxFileBytes: 4096 } }); const p = (k) => m.file(`h/${k}.md`);
  assert.deepEqual([p('a').purpose, p('b').purpose, p('c').purpose], ['From the front', 'The head', 'only text']); assert.ok(p('d').purpose.length <= 120 && p('d').purpose.length > 100); assert.ok(!p('e').purpose);
  assert.equal(p('f').big, 1); assert.equal(p('a').big, 0); assert.equal(p('f').bytes, 5004); assert.deepEqual(m.map.kinds, ['import', 'memory', 'link', 'skill', 'path']); assert.equal(LIMITS.maxFileBytes, 262144);
  assert.deepEqual(m.map.fileCols, ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere']); assert.deepEqual(m.map.linkCols, ['from', 'to', 'kind', 'n', 'line', 'at']);
});
