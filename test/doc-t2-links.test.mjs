// DOC-T2 [sev:high] Dev Desk T-0241: the links of the Docs map: five kinds, no false hit, and four words for what does not resolve.
// Owner words (verbatim): "all of the MD files, how they are interconnected ... in UML diagram"
// DOC-T2 s1 the five kinds, each with its place, its count and its first line.
// DOC-T2 s2 text that looks like a link and is none gives no row and no count.
// DOC-T2 s3 %-escapes are decoded; a bad escape is kept as written; an anchor and a query are dropped.
// DOC-T2 s4 one mark is one link: no pattern takes what another took.
// DOC-T2 s5 missing, outside and "not found here" are told apart, on the map and in the file.
// DOC-T2 s6 skill names: same home first, copies never, two = ambiguous with its candidates.
// DOC-T2 s7 outside every home the disk is not touched.
// DOC-T2 s8 the wanted text of an unresolved mark is masked too. s9 the made-up homes as a whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { LIMITS, fileId, homeOf, load, makeHomes, scan, spied } from './fixtures/docs/homes.mjs';

const F = '```';
const skill = (name, body = '') => `---\nname: ${name}\n---\n# S\n${body}`;
const detail = async (m, root, home, path, limits = LIMITS) => { const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const v = readDoc(m.ids.get(fileId(home, path)), { maxFileBytes: limits.maxFileBytes, home: root }); return typeof v === 'string' ? JSON.parse(v) : v; };
const counts = (m, key) => { const f = m.file(key); return [f.missing, f.ambiguous, f.outside, f.notHere]; };

test('DOC-T2 s1 five kinds', async (t) => {
  const root = homeOf(t, {
    'r/top.md': '# Top\n@part.md\n@./part.md\n@~/n/one.md\n\n[p](sub/deep.md) and [again](./sub/deep.md#part "x")\n[q](sub/deep.md)\nuse `bake-bread` then `bake-bread`\nsee ~/n/two.md and docs/own.md\n', 'r/part.md': '# P\n', 'r/sub/deep.md': '# D\n[up](../part.md)\n', 'r/docs/own.md': '# O\n',
    'n/one.md': 'x\n[[two]] and [[two|a name]] and [[two#head]]\n[[one]]\n', 'n/two.md': '# T\n', 's/bake-bread/SKILL.md': skill('bake-bread'), 's/no-front/SKILL.md': '# N\n' });
  const m = await scan(root, [['r', 'rule', ['**/*.md']], ['n', 'memory', ['*.md']], ['s', 'skill', ['*/SKILL.md']]]);
  const top = m.from('r/top.md'); for (const want of ['import r/part.md 2 2', 'import n/one.md 1 4', 'skill s/bake-bread/SKILL.md 2 8', 'path n/two.md 1 9', 'path r/docs/own.md 1 9']) assert.ok(top.includes(want), `${want} in ${top.join(' | ')}`);
  const link = m.links.find((l) => l.from === 'r/top.md' && l.kind === 'link'); assert.deepEqual([link.to, link.line], ['r/sub/deep.md', 6]); assert.ok(link.n >= 2); assert.equal(top.length, 6, top.join(' | '));
  assert.deepEqual(m.from('r/sub/deep.md'), ['link r/part.md 1 2']); assert.equal(m.from('n/one.md').length, 1, 'no link to itself'); assert.match(m.from('n/one.md')[0], /^memory n\/two\.md [23] 2$/);
  assert.equal(m.file('r/top.md').out, 6); assert.equal(m.file('r/part.md').in, 2); assert.equal(m.file('r/top.md').missing, 0);
});
test('DOC-T2 s2 no false hit', async (t) => {
  const lines = ['@types/node', '@someone', 'mail @part.md in a line', '[w](https://example.test/part.md)', '[w](mailto:x@example.test)', '[[part]]', `${F}js`, '@part.md', '[p](part.md)', '`bake-bread`', '~/r/part.md', F, 'https://example.test/docs/part.md', '/srv/r/part.md', '~/r/*.md', '~/r/<name>.md', 'sub/{a,b}/part.md', 'docs/*/part.md', '`pack:nobody-knows`', 'to bake-bread is fun', 'a skill called fun', '`fun` stays'];
  const root = homeOf(t, { 'r/top.md': lines.join('\n'), 'r/part.md': '# P\n', 'r/sub/part.md': '# P\n', 'r/docs/x/part.md': '# P\n', 's/bake-bread/SKILL.md': skill('bake-bread'), 's/tea/SKILL.md': skill('tea') });
  const m = await scan(root, [['r', 'rule', ['**/*.md']], ['s', 'skill', ['*/SKILL.md']]]); assert.deepEqual(m.from('r/top.md'), []); const [missing, ambiguous, outside] = counts(m, 'r/top.md'); assert.deepEqual([missing, ambiguous], [0, 0]); assert.equal(outside, 0, 'no web address, no example, no unknown pack name');
  assert.equal(m.home('r').leftOut.memoryMarkOutside, 1); assert.ok(m.home('r').leftOut.examples >= 2, String(m.home('r').leftOut.examples));
  const d = await detail(m, root, 'r', 'top.md'); assert.ok(!JSON.stringify(d.unresolved).includes('nobody-knows'));
});
test('DOC-T2 s2b a skill name in words: beside the word "skill" from five letters, else in backticks only', async (t) => {
  const root = homeOf(t, { 'r/a.md': 'the bake-bread skill\n', 'r/b.md': 'skill bake-bread\n', 'r/c.md': 'the tea skill\n', 'r/d.md': '`tea`\n', 'r/e.md': 'run `pack:bake-bread` now\n', 'r/f.md': 'my-bake-bread-two skill\n', 's/bake-bread/SKILL.md': skill('bake-bread'), 's/tea/SKILL.md': skill('tea') });
  const m = await scan(root, [['r', 'rule', ['*.md']], ['s', 'skill', ['*/SKILL.md']]]); const got = Object.fromEntries('abcdef'.split('').map((k) => [k, m.from(`r/${k}.md`).map((x) => x.split(' ').slice(0, 2).join(' ')).join()]));
  assert.deepEqual(got, { a: 'skill s/bake-bread/SKILL.md', b: 'skill s/bake-bread/SKILL.md', c: '', d: 'skill s/tea/SKILL.md', e: 'skill s/bake-bread/SKILL.md', f: '' });
});
test('DOC-T2 s3 escapes, anchors and queries', async (t) => {
  const root = homeOf(t, { 'r/top.md': '[a](a%20b.md)\n[b](%E2%82%ACx.md#top)\n[c](100%zz.md)\n[d](d.md#x)\n[e](up%2Fe.md)\n[f](no%20one.md)\n', 'r/a b.md': '#', 'r/€x.md': '#', 'r/100%zz.md': '#', 'r/d.md': '#', 'r/up/e.md': '#' });
  const m = await scan(root, [['r', 'rule', ['**/*.md']]]); assert.deepEqual(m.links.map((l) => `${l.kind} ${l.to} ${l.line}`).sort(), ['link r/100%zz.md 3', 'link r/a b.md 1', 'link r/d.md 4', 'link r/up/e.md 5', 'link r/€x.md 2'].sort()); assert.deepEqual(counts(m, 'r/top.md'), [1, 0, 0, 0]);
});
test('DOC-T2 s4 one mark, one link', async (t) => {
  const root = homeOf(t, { 'r/imp.md': '@~/r/docs/x.md\n', 'r/link.md': '[docs/x.md](docs/x.md)\n', 'r/tilde.md': '~/r/docs/x.md\n', 'r/abs.md': '[x](docs/x.md) [y](~/r/docs/x.md)\n', 'r/docs/x.md': '# X\n' });
  const m = await scan(root, [['r', 'rule', ['**/*.md']]]); assert.deepEqual(m.from('r/imp.md'), ['import r/docs/x.md 1 1']); assert.deepEqual(m.from('r/link.md'), ['link r/docs/x.md 1 1']); assert.deepEqual(m.from('r/tilde.md'), ['path r/docs/x.md 1 1']); assert.deepEqual(m.from('r/abs.md'), ['link r/docs/x.md 2 1']);
});
test('DOC-T2 s5 four words for what does not resolve', async (t) => {
  const root = homeOf(t, { 'r/top.md': ['# T', '[gone](gone.md)', '[gone](gone.md)', '@lost.md', 'docs/old/plan.md', '~/tools/run.sh', '~/tools/other.md', '[left](left-out/a.md)', '~/r/never.md', '[far](../../../etc/x.md)'].join('\n'), 'r/left-out/a.md': '# A', 'tools/other.md': '# O', 'n/a.md': '[[ghost]]\n' });
  const m = await scan(root, [['r', 'rule', ['*.md']], ['n', 'memory', ['*.md']]]); assert.deepEqual(m.links, []); assert.deepEqual(counts(m, 'n/a.md').slice(0, 1), [1]);
  const d = await detail(m, root, 'r', 'top.md'); const by = (want) => { const u = d.unresolved.find((x) => x.want.includes(want)); return u && [u.kind, u.why, u.n, u.line]; };
  assert.deepEqual(by('gone.md'), ['link', 'missing', 2, 2]); assert.deepEqual(by('lost.md'), ['import', 'missing', 1, 4]); assert.deepEqual(by('docs/old/plan.md'), ['path', 'notHere', 1, 5]);
  assert.deepEqual(by('run.sh'), ['path', 'outside', 1, 6]); assert.match(d.unresolved.find((x) => x.want.includes('run.sh')).note, /not an md file/); assert.deepEqual(by('other.md'), ['path', 'outside', 1, 7]); assert.deepEqual(by('left-out'), ['link', 'outside', 1, 8], 'there, but not in the set'); assert.deepEqual(by('never.md'), ['path', 'notHere', 1, 9]); assert.equal(by('etc/x.md')?.[1], 'outside');
  const f = m.file('r/top.md'); assert.ok(f.missing > 0 && f.outside > 0 && f.notHere > 0); assert.equal(f.ambiguous, 0); assert.equal(m.packages.find((p) => p.homeId === 'r' && p.path === '').missing, f.missing);
});
test('DOC-T2 s6 skill names', async (t) => {
  const files = { 'a/fold-paper/SKILL.md': skill('fold-paper'), 'a/other/SKILL.md': skill('own-name', '`fold-paper`\n'), 'b/fold-paper/SKILL.md': skill('fold-paper'), 'b/use/SKILL.md': skill('use-it', '`fold-paper`\n'), 'k/fold-paper/SKILL.md': skill('fold-paper'), 'k/only-kit/SKILL.md': skill('only-kit'), 'k/x/SKILL.md': skill('x-kit', '`fold-paper` `only-kit`\n'), 'n/a.md': '`fold-paper`\n`own-name`\n`only-kit`\n' };
  const root = homeOf(t, files); const homes = [['a', 'skill', ['*/SKILL.md']], ['b', 'skill', ['*/SKILL.md']], ['k', 'kit', ['*/SKILL.md'], { copies: true }], ['n', 'rule', ['*.md']]];
  const m = await scan(root, homes); assert.deepEqual(m.from('a/other/SKILL.md').map((x) => x.split(' ')[1]), ['a/fold-paper/SKILL.md']); assert.deepEqual(m.from('b/use/SKILL.md').map((x) => x.split(' ')[1]), ['b/fold-paper/SKILL.md'], 'the same home wins');
  assert.deepEqual(m.from('k/x/SKILL.md').map((x) => x.split(' ')[1]).sort(), ['k/fold-paper/SKILL.md', 'k/only-kit/SKILL.md'], 'a copy serves its own home'); assert.deepEqual(m.from('n/a.md'), ['skill a/other/SKILL.md 1 2']); assert.equal(m.file('n/a.md').ambiguous, 1);
  const u = (await detail(m, root, 'n', 'a.md')).unresolved.find((x) => x.why === 'ambiguous'); assert.deepEqual([u.kind, u.want, u.line, u.n], ['skill', 'fold-paper', 1, 1]); assert.deepEqual([...u.candidates].sort(), [fileId('a', 'fold-paper/SKILL.md'), fileId('b', 'fold-paper/SKILL.md')].sort(), 'never the copy');
  const one = await scan(root, [homes[0], homes[2], homes[3]]); assert.ok(one.from('n/a.md').includes('skill a/fold-paper/SKILL.md 1 1'), 'one real one and a copy is no doubt');
});
test('DOC-T2 s7 outside every home no disk call', async (t) => {
  const root = homeOf(t, { 'r/top.md': '~/far/away.md\n[x](../far/away.md)\n~/far/run.sh\n[y](/far-root/z.md)\n@/far-root/z.md\n', 'far/away.md': '# PRIVATE\n', 'rest/a.md': '# near name' });
  const { value: m, seen } = await spied(() => scan(root, [['r', 'rule', ['*.md']]])); assert.ok(seen.length > 0); assert.deepEqual(seen.filter(([, p]) => p.startsWith(join(root, 'far')) || p.startsWith('/far-root')), []); assert.equal(m.file('r/top.md').missing, 0); assert.ok(m.file('r/top.md').outside >= 3);
});
test('DOC-T2 s7b a target that is a link out of the home is not read and gives no box', async (t) => {
  const root = homeOf(t, { 'r/top.md': '[x](door.md)\n', 'far/away.md': '# PRIVATE-FAR\n' }); symlinkSync(join(root, 'far/away.md'), join(root, 'r/door.md'));
  const { value: m, seen } = await spied(() => scan(root, [['r', 'rule', ['*.md']]])); assert.deepEqual(m.links, []); assert.ok(!m.mapText.includes('PRIVATE-FAR')); assert.ok(!seen.some(([n, p]) => /open|readFile/.test(n) && /door|away/.test(p)));
});
test('DOC-T2 s8 the wanted text is masked', async (t) => {
  const token = `${'gh' + 'p_'}${'a1B2'.repeat(9)}`; const root = homeOf(t, {}); const { write } = await import('./fixtures/docs/homes.mjs'); write(root, 'r/top.md', `[x](/home/marlowe/${token}.md)\n[y](-home-marlowe-code/z.md)\n`);
  const m = await scan(root, [['r', 'rule', ['*.md']]]); const d = await detail(m, root, 'r', 'top.md'); assert.ok(d.unresolved.length >= 2); const s = JSON.stringify(d); assert.ok(!s.includes(token) && !/marlowe/i.test(s), s.slice(0, 400));
});
test('DOC-T2 s9 the made-up homes', async (t) => {
  const root = homeOf(t); const { docs, expect } = makeHomes(root); const m = await scan(root, docs.homes); const key = (id) => m.files.find((f) => f.id === id).key;
  assert.deepEqual(m.from(key(expect.percentLink.from)), ['link notes/site plan.md 1 4']); assert.equal(m.file('notes/open-items.md').missing, expect.deadMemory); assert.equal(m.files.find((f) => f.id === expect.ambiguousFile).ambiguous, 1);
  const u = (await detail(m, root, 'notes', 'topic-002.md')).unresolved[0]; assert.deepEqual([u.want, u.candidates.length], [expect.ambiguous, 2]);
  assert.deepEqual(m.from('rules/main-rules.md').map((x) => x.split(' ').slice(0, 2).join(' ')).sort(), ['import rules/looks.md', 'import rules/pages.md', 'link rules/agents/tester.md', 'path alpha/CLAUDE.md', 'skill skills/bake-bread/SKILL.md', 'skill skills/chain/SKILL.md']);
  assert.equal(new Set(m.links.map((l) => `${l.from} ${l.to} ${l.kind}`)).size, m.links.length, 'one row for each pair and kind'); assert.ok(m.links.every((l) => l.from !== l.to));
});
