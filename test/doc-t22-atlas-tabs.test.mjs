// DOC-T22 [sev:mid] Dev Desk D26 (T-0407): the Atlas pages as Preview and File, and a persona page as cards.
// Owner words: none (ticket T-0407, lead brief).
// DOC-T22 s1 Side by side is first (D27, T-0408: the owner asked for it on 31 Dec; before it was Preview); the tab stays while another file is picked. s2 cards in the order of the sections; "Not written yet"; an intro and a heading no section takes are shown; manage.md stays flat.
// DOC-T22 s3 a heading is taken by whole words: "Rules (7)" yes, "Rulesets" no. s4 Rename, a #heading link and the team cards of ATLAS work with the cards.
// DOC-T22 s5 File: the text as sent, no markup made from it, Copy writes the text with no line number. s6 a broken persona-sections.json: the note is said above the cards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { data, walk } from './fixtures/docs/page.mjs';

const T = await import('../public/docs-tree.js').catch((e) => ({ missing: e.message }));
const P = await import('../public/docs-persona.js').catch((e) => ({ missing: e.message }));
const TEXT = {
  a: '# Atlas — the manager\n\nIntro words.\nAgents: Dax, Tess\n\n## Persona\nShe plans.\n\n## Rules (7)\n- one\n\n## Teams (6) and names\n| Team | File |\n|---|---|\n| Dev | [team-dev.md](team-dev.md) |\n\n## Rulesets\nOld sets.\n',
  m: '# How Atlas manages\n\n## Rules\nflat words\n\n## Report\n- To the owner\n',
  d: '# Dev team: Dax\n\nBuilds.\n\n## Must do\n- build <img src=x onerror=alert(1)>\n\n## Done when\nGreen.\n',
};
const rows = [['a', 'ATLAS.md'], ['m', 'manage.md'], ['d', 'team-dev.md']].map(([id, name]) => ({ id, name, rev: 'r1' }));
const rest = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setImmediate(r)); };
async function world(more = {}) {
  assert.equal(T.missing, undefined); const document = makeDocument(), host = document.createElement('div'); document.body.append(host); const copied = []; const picked = [];
  const tree = T.mountTree({ document, host, ask: async (id) => ({ text: TEXT[id] }), names: async () => ({ names: { atlas: 'Atlas', dev: 'Dax' }, ...more }), rename: async () => {}, copy: async (t) => { copied.push(t); return true; }, onAddress: (n) => picked.push(n) });
  const one = (id) => walk(host).find((n) => data(n, 'testid') === id && !n.hidden) ?? null, all = (id) => walk(host).filter((n) => data(n, 'testid') === id);
  const show = async (name) => { tree.show(rows, name); await rest(); };
  return { document, host, tree, copied, one, all, show, press: async (n) => { document.fire(n, 'click'); await rest(); }, tab: (k) => all('docs-tree-tab').find((n) => data(n, 'tab') === k), titles: () => all('docs-persona-card').map((n) => data(n, 'section')) };
}

test('DOC-T22 s1 Side by side first; the tab stays over files', async () => {
  const w = await world(); await w.show('atlas'); assert.deepEqual(w.all('docs-tree-tab').map((n) => [data(n, 'tab'), n.textContent, n.getAttribute('aria-selected')]), [['both', 'Side by side', 'true'], ['view', 'Preview', 'false'], ['file', 'File', 'false']]); assert.ok(w.one('docs-md') && w.one('docs-file-text'));
  await w.press(w.tab('file')); assert.equal(w.one('docs-edit').dataset.as, 'file'); await w.press(w.all('docs-tree-node').find((n) => data(n, 'name') === 'team-dev')); assert.equal(w.one('docs-edit').dataset.as, 'file', 'the choice goes to the next file');
  assert.equal(w.tab('file').getAttribute('aria-selected'), 'true'); await w.press(w.tab('view')); assert.equal(w.one('docs-edit').dataset.as, 'view');
});
test('DOC-T22 s2 cards in order; Not written yet; the intro and an untaken heading are shown; manage.md is flat', async () => {
  const w = await world(); await w.show('team-dev'); assert.deepEqual(w.titles(), ['Who', 'Jobs', 'Rules', 'Done when', 'Names']);
  const card = (t) => w.all('docs-persona-card').find((n) => data(n, 'section') === t);
  assert.match(card('Who').textContent, /Not written yet/); assert.match(card('Jobs').textContent, /build/); assert.match(card('Done when').textContent, /Green/); assert.match(card('Rules').textContent, /Not written yet/); assert.match(card('Names').textContent, /Name: Dax/);
  const md = w.one('docs-md'); const kids = [...md.children].map((n) => n.tagName); assert.equal(kids[0], 'H1'); assert.match([...md.children][2].textContent, /Builds\./, 'the text before the first heading stays above the cards');
  assert.ok(walk(card('Jobs')).some((n) => n.tagName === 'H2' && n.dataset.slug), 'the heading stays in its card, with its slug');
  await w.show('atlas'); assert.deepEqual(w.titles(), ['Who', 'Jobs', 'Rules', 'Done when', 'Names', 'Teams (6) and names', 'Rulesets']); assert.match(card('Names').textContent, /Agents: Dax, Tess/, 'the Agents line is taken from the raw text'); assert.match(w.one('docs-md').textContent, /Intro words\./);
  await w.show('manage'); assert.deepEqual(w.titles(), [], 'manage.md is flat'); assert.match(w.one('docs-md').textContent, /flat words/);
});
test('DOC-T22 s3 a heading is taken by whole words', async () => {
  const w = await world(); await w.show('atlas'); const card = (t) => w.all('docs-persona-card').find((n) => data(n, 'section') === t);
  assert.match(card('Rules').textContent, /one/, '"Rules (7)" is the Rules card'); assert.doesNotMatch(card('Rules').textContent, /Old sets/, '"Rulesets" is not taken by Rules'); assert.match(card('Rulesets').textContent, /Old sets/);
  const S = [{ title: 'Rules', from: ['Rules'] }]; assert.equal(P.takerOf(S, 'Rules Atlas never breaks (7)'), S[0]); assert.equal(P.takerOf(S, 'rules'), S[0]); assert.equal(P.takerOf(S, 'Rulesets'), null);
  assert.equal(P.takerOf([{ title: 'A', from: ['Rules'] }, { title: 'B', from: ['Rules'] }], 'Rules').title, 'A', 'the first section wins');
});
test('DOC-T22 s4 Rename, a heading link and the team cards work with the cards', async () => {
  const w = await world(); await w.show('team-dev'); await w.press(w.one('docs-tree-rename')); assert.equal(w.one('docs-tree-name').value, 'Dax'); const md = w.one('docs-md'); assert.equal([...md.children][1], w.one('docs-tree-form'), 'the form stays under the name');
  await w.show('atlas'); const cards = w.one('docs-tree-cards'), first = w.all('docs-persona-card')[0]; assert.ok(cards && first); const all = walk(w.one('docs-md')); assert.ok(all.indexOf(cards) < all.indexOf(first), 'the team cards of ATLAS stay before the first card');
  await w.press(w.all('docs-tree-card')[0]); assert.ok(['manage', 'team-dev'].includes(w.tree.name()));
  await w.show('atlas'); const link = walk(w.one('docs-md')).find((n) => n.tagName === 'BUTTON' && n.textContent === 'team-dev.md'); assert.ok(link); await w.press(link); assert.equal(w.tree.name(), 'team-dev');
});
test('DOC-T22 s5 File: the text as sent, nothing made from it, Copy has no numbers', async () => {
  const w = await world(); await w.show('team-dev'); await w.press(w.tab('file')); const text = w.one('docs-file-text'); assert.equal(text.textContent, `${TEXT.d}\n`); assert.equal(w.one('docs-edit-area').value, TEXT.d); assert.equal(walk(text).filter((n) => n.tagName === 'IMG').length, 0, 'markup in a file is text');
  const lines = walk(text).filter((n) => n.className === 'docs-line' || n.className?.includes?.('docs-line')); assert.ok(lines.length >= 9); assert.deepEqual(lines.slice(0, 1).map((n) => n.dataset.kind), ['head']);
  await w.press(w.one('docs-file-copy')); assert.deepEqual(w.copied, [TEXT.d]); assert.equal(w.one('docs-file-copy').textContent, 'Copied');
});
test('DOC-T22 s6 a note about the sections file is said above the cards', async () => {
  const w = await world({ sections: [{ title: 'Rules', from: ['Rules'] }], sectionsNote: 'persona-sections.json cannot be read, so the usual sections are shown' }); await w.show('atlas'); await w.show('team-dev');
  assert.deepEqual(w.titles(), ['Rules', 'Must do', 'Done when'], 'a heading no section takes keeps its own name'); const md = w.one('docs-md'), all = walk(md); assert.match(w.one('docs-persona-note').textContent, /cannot be read/); assert.ok(all.indexOf(w.one('docs-persona-note')) < all.indexOf(w.all('docs-persona-card')[0]));
});

// DOC-T22 s7 (lead, 31 Dec) a card does not say its name twice; in the File tab the marks, the code and the bold words are parts of their own, and the text stays whole.
test('DOC-T22 s7 no name twice, and parts to colour', async () => {
  const { groupMd, DEFAULT_SECTIONS } = await import('../public/docs-persona.js'), { drawMd } = await import('../public/docs-md.js'), { lineEls } = await import('../public/docs-file.js'); const { makeDocument } = await import('./fake-dom.mjs'); const document = makeDocument();
  const md = groupMd(drawMd(document, '# T\n\n## Persona\n- a\n\n## Rules (2)\n- b\n\n## Done when\n- c\n'), DEFAULT_SECTIONS, { document }); const same = [...md.querySelectorAll('h2')].map((h) => [h.textContent, h.dataset.same ?? null]); assert.deepEqual(same, [['Persona', null], ['Rules (2)', '1'], ['Done when', '1']]);
  const [li, head, plain] = lineEls(document, ['- use `x` and **y** [z](z.md)', '## Head', 'a_b * c'], { md: true }); const parts = (n) => [...n.children].filter((c) => c.tagName === 'SPAN').map((c) => [c.className, c.textContent]);
  assert.deepEqual(parts(li), [['docs-line-mark', '- '], ['docs-line-code', '`x`'], ['docs-line-bold', '**y**'], ['docs-line-link', '[z](z.md)']]); assert.equal(li.textContent, '- use `x` and **y** [z](z.md)\n'); assert.deepEqual(parts(head), [['docs-line-mark', '## ']]); assert.deepEqual(parts(plain), []);
});
