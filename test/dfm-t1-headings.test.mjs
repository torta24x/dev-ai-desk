// DFM-T1 [sev:high] Dev Desk T-0251: the headings of an md file, and which heading holds which link.
// Owner words (verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T1 s1 H2 and H3 are read, with number, level and line; not in code, not in the front block; CRLF is the same.
// DFM-T1 s2 the slug is the one GitHub makes; twins count over H1 to H6.
// DFM-T1 s3 a link belongs to the nearest H1, H2 or H3 above it; an H1 or none = 0; H4 to H6 do not count.
// DFM-T1 s4 one target under three headings = one row with three entries, and their sum is n of the row.
// DFM-T1 s5 the anchor: found, wrong, %-written, to an H1, in another file. s6 two ways to write one target are added up.
// DFM-T1 s7 over MAX_ROWS the entries stop, the sum stays. s8 the headings of the map: carriers, targets, then up to 12.
// DFM-T1 s9 without headings the rows are those of before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileId, homeOf, load, scan } from './fixtures/docs/homes.mjs';

const F = '```', BOM = String.fromCharCode(0xfeff);
const heads = async (text) => (await load('docs-heads.mjs', 'headsOf')).headsOf(text).map((h) => [h.n, h.level, h.line, h.slug]);
const links = async (text, more = {}) => { const { headsOf } = await load('docs-heads.mjs', 'headsOf'), { linksOf } = await load('docs-links.mjs', 'linksOf'); return linksOf(text, { ...more, heads: headsOf(text) }); };
const sum = (at) => at.reduce((n, e) => n + e[2], 0);
const one = async (t, files, limits) => scan(homeOf(t, files), [['r', 'rule', ['**/*.md']]], { limits });
const at = (m, from, to) => m.links.find((l) => l.from === `r/${from}` && l.to === `r/${to}`)?.at;
const headsAt = (m, key) => m.map.heads[m.files.findIndex((f) => f.key === `r/${key}`)];

test('DFM-T1 s1 H2 and H3 with number, level and line', async () => {
  const text = ['---', 'name: x', '## not in front', '---', '# Top', '## One', 'text', '### Two', '#### Deep', `${F}md`, '## not in code', F, '~~~', '### nor here', '~~~', '##NoSpace', '    ## indented code', 'Under', '---', '   ## Three ##', '##### Five', '### Four'].join('\n');
  const want = [[1, 2, 6, 'one'], [2, 3, 8, 'two'], [3, 2, 20, 'three'], [4, 3, 22, 'four']];
  assert.deepEqual(await heads(text), want); assert.deepEqual(await heads(text.replaceAll('\n', '\r\n')), want, 'CRLF'); assert.deepEqual(await heads(BOM + text), want, 'a byte order mark');
  assert.deepEqual(await heads(''), []); assert.deepEqual(await heads('# Only\n\ntext\n'), []);
  assert.deepEqual(await heads(`## A\n${F}\n## never closed\n`), [[1, 2, 1, 'a']], 'an open fence runs to the end');
});
test('DFM-T1 s2 slugs as GitHub makes them', async () => {
  const slugs = async (...lines) => (await heads(lines.join('\n'))).map((h) => h[3]);
  assert.deepEqual(await slugs('## Hello World', '## What is it?', '## A & B', '## `code` of snake_case', '## Café au lait', '## v1.2 - done', '## Tab-by-tab'), ['hello-world', 'what-is-it', 'a--b', 'code-of-snake_case', 'café-au-lait', 'v12---done', 'tab-by-tab']);
  assert.deepEqual(await slugs('# Setup', '## Setup', '#### Setup', '### Setup', '## Other'), ['setup-1', 'setup-3', 'other'], 'H1 and H4 take their number too');
  assert.deepEqual(await slugs(F, '## Setup', F, '## Setup'), ['setup'], 'a line in code takes none');
});
test('DFM-T1 s3 the heading above a link', async () => {
  const text = ['[a](a.md)', '## One', '[b](b.md)', '### Two', '[c](c.md)', '#### Deep', '[d](d.md)', '## [e](e.md) in the heading', '# New top', '[f](f.md)', '## Last', '@g.md', 'docs/h.md', '`bake-bread` and the paint-fence skill', '[[note]]'].join('\n');
  const r = await links(text, { memory: true }); const by = Object.fromEntries([...r.hits.map((h) => [h.want, h.at]), ...r.mentions.map((m) => [m.word, m.at])]);
  assert.deepEqual(by, { 'a.md': [[0, null, 1, 1]], 'b.md': [[1, null, 1, 3]], 'c.md': [[2, null, 1, 5]], 'd.md': [[2, null, 1, 7]], 'e.md': [[3, null, 1, 8]], 'f.md': [[0, null, 1, 10]], 'g.md': [[4, null, 1, 12]], 'docs/h.md': [[4, null, 1, 13]], 'bake-bread': [[4, null, 1, 14]], 'paint-fence': [[4, null, 1, 14]], note: [[4, null, 1, 15]] });
});
test('DFM-T1 s4 one target under three headings', async (t) => {
  const text = '## A\n[x](x.md) [x](x.md)\n## B\n[x](x.md)\n## C\n[x](x.md) and\n[x](x.md)\n[x](x.md)\n';
  const { hits } = await links(text); assert.equal(hits.length, 1); assert.deepEqual([hits[0].n, hits[0].line], [6, 2]); assert.deepEqual(hits[0].at, [[1, null, 2, 2], [2, null, 1, 4], [3, null, 3, 6]]);
  const m = await one(t, { 'r/a.md': text, 'r/x.md': '# X\n' }); assert.deepEqual(m.map.linkCols, ['from', 'to', 'kind', 'n', 'line', 'at']); assert.equal(m.links.length, 1); assert.deepEqual(at(m, 'a.md', 'x.md'), [[1, 0, 2, 2], [2, 0, 1, 4], [3, 0, 3, 6]]); assert.equal(m.links[0].n, 6);
});
test('DFM-T1 s5 where an anchor goes', async (t) => {
  const m = await one(t, { 'r/x.md': '# Top\n## First step\n### Café\n## Twin\n## Twin\n#### Small\n',
    'r/a.md': ['## Here', '[1](x.md#first-step)', '[2](x.md#gone)', '[3](x.md#caf%C3%A9)', '[4](x.md#top)', '[5](x.md#twin-1)', '[6](x.md#small)', '[7](x.md)', '[8](x.md#%zz)', '[9](x.md#first-step "a title")'].join('\n'), 'r/b.md': '[x](x.md#twin)\n' });
  assert.deepEqual(at(m, 'a.md', 'x.md'), [[1, 0, 5, 3], [1, 1, 2, 2], [1, 2, 1, 4], [1, 4, 1, 6]], 'gone, an H1, an H4, no anchor and a bad escape = the title row'); assert.deepEqual(at(m, 'b.md', 'x.md'), [[0, 3, 1, 1]]);
  for (const l of m.links) assert.equal(sum(l.at), l.n); const s = m.mapText; for (const raw of ['gone', 'twin-1', 'first-step']) assert.ok(!s.includes(raw), `the text of an anchor is not sent: ${raw}`);
});
test('DFM-T1 s6 two ways to write one target', async (t) => {
  const m = await one(t, { 'r/x.md': '## X1\n', 'r/a.md': '[1](./x.md)\n## A\n[2](x.md#x1)\n[3](./x.md#x1)\n[4](x.md)\n[5](./x.md)\n' });
  assert.equal(m.links.length, 1); assert.deepEqual(at(m, 'a.md', 'x.md'), [[0, 0, 1, 1], [1, 0, 2, 5], [1, 1, 2, 3]]); assert.equal(m.links[0].n, 5);
});
test('DFM-T1 s7 over the limit of rows the sum stays', { timeout: 60000 }, async (t) => {
  const { MAX_ROWS } = await import('../src/docs-links.mjs'); const text = Array.from({ length: MAX_ROWS + 500 }, (_, i) => `## H${i}\n[x](x.md)\n`).join('');
  const { hits } = await links(text); assert.equal(hits.length, 1); assert.equal(hits[0].n, MAX_ROWS + 500); assert.equal(sum(hits[0].at), MAX_ROWS + 500, 'no link is lost'); assert.ok(hits[0].at.length <= MAX_ROWS, String(hits[0].at.length)); assert.ok(hits[0].at[0][2] > 500, 'the rest goes to the first entry');
  const m = await one(t, { 'r/a.md': text, 'r/x.md': '# X\n' }); assert.equal(m.links[0].n, MAX_ROWS + 500); assert.equal(sum(m.links[0].at), MAX_ROWS + 500);
});
test('DFM-T1 s8 the headings that go with the map', async (t) => {
  const many = (n, more = {}) => Array.from({ length: n }, (_, i) => `## Part ${i + 1}\n${more[i + 1] ?? 'text'}\n`).join('');
  const m = await one(t, { 'r/none.md': '# N\n', 'r/few.md': '## A `b` *c*\n### [D](none.md) e\n', 'r/much.md': many(20, { 15: '[x](none.md)', 18: '[gone](gone.md)' }), 'r/to.md': many(20), 'r/hub.md': many(16, Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, '[x](none.md)']))), 'r/from.md': '[y](to.md#part-19)\n', 'r/long.md': `## ${'long '.repeat(40)}\n` });
  assert.equal(m.map.heads.length, m.files.length, 'beside the files'); assert.deepEqual(headsAt(m, 'none.md'), [0]); assert.deepEqual(headsAt(m, 'few.md'), [2, [1, 2, 'A b c'], [2, 3, 'D e']]);
  const n = (key) => headsAt(m, key).slice(1).map((h) => h[0]); assert.equal(headsAt(m, 'much.md')[0], 20); assert.deepEqual(n('much.md'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15], 'what holds a link that resolves, then the first others, 12 in all');
  assert.deepEqual(n('to.md'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 19], 'the target of an anchor'); assert.equal(n('hub.md').length, 16, 'all that hold a link'); const long = headsAt(m, 'long.md')[1][2]; assert.ok(long.length <= 80 && long.length > 70, long);
  const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const d = JSON.parse(readDoc([...m.ids.values()].find((e) => e.id === fileId('r', 'much.md')), { maxFileBytes: 262144, home: '/srv/people/marlowe' })); assert.equal(d.heads.length, 20); assert.deepEqual(d.heads[14], [15, 2, 29, 'Part 15']);
});
test('DFM-T1 s9 without headings nothing moves', async () => {
  const { linksOf } = await load('docs-links.mjs', 'linksOf'); const text = '## A\n[x](x.md#a)\n[x](x.md)\n`tea`\n'; const row = ({ kind, want, n, line }) => [kind, want, n, line];
  assert.deepEqual(linksOf(text).hits.map(row), [['link', 'x.md', 2, 2]]); assert.deepEqual((await links(text)).hits.map(row), [['link', 'x.md', 2, 2]], 'an anchor makes no second row'); assert.deepEqual((await links(text)).mentions.map((m) => [m.word, m.tick, m.n, m.line]), [['tea', true, 1, 4]]);
});
