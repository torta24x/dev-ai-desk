// DOC-T25 [sev:high] Dev Desk D27 (T-0408): the page part of Side by side: typing, saving, drafts, and a file that changed on disk.
// Owner words: "side by side view. Where preview is on the left and the file is on the right ... make the file editable and make it work two-way round".
// DOC-T25 s1 typing shows in Preview; Save sends id, version, text and words, and says where the commit went, or why there is none. s2 a refusal keeps what is typed. s3 the file changed on disk: both are shown, nothing else can be pressed, and each choice does what it says.
// DOC-T25 s4 no false alarm: the same text, or only another time. s5 one draft for two editors; it outlives another page; "Not saved" goes when nothing is left. s6 reading only. s7 only the changed lines are drawn again, and the result is the same as drawing all. s8 a long text is not broken on its way in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { data, walk } from './fixtures/docs/page.mjs';
const { mountEditor, saidOf } = await import('../public/docs-edit.js'), { mountTree } = await import('../public/docs-tree.js'), { drawMd } = await import('../public/docs-md.js'), { lineEls } = await import('../public/docs-file.js');
const F = { id: 'f1', rev: 'r_1', text: '# A\n\none\ntwo\n', edit: { locked: [] } }, rest = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setImmediate(r)); };
function world(file = F, o = {}) {
  const document = makeDocument(), sent = [], saved = [], copied = [], drafts = o.drafts ?? new Map(); let wait = null, next = o.answer ?? (async (b) => ({ saved: true, commit: null, file: { ...file, rev: 'r_2', text: b.text } }));
  const box = mountEditor({ document, file, drafts, draw: (t) => drawMd(document, t), save: async (b) => { sent.push(b); return next(b); }, copy: async (t) => { copied.push(t); return true; }, onSaved: (f) => saved.push(f), later: (f) => { wait = f; return 1; }, cancel: () => {} }); document.body.append(box.el);
  const one = (id) => walk(box.el).find((n) => data(n, 'testid') === id) ?? null, area = one('docs-edit-area');
  return { document, box, one, area, sent, saved, copied, drafts, answer: (f) => { next = f; }, tick: () => wait?.(), type: (t) => { area.value = t; document.fire(area, 'input'); }, press: async (id) => { document.fire(one(id), 'click'); await rest(); }, says: () => one('docs-edit-say').textContent, shows: () => one('docs-edit-view').textContent, lines: () => one('docs-file-text').textContent };
}
test('DOC-T25 s1 typing, Save, and what the page says', async () => {
  const w = world(); assert.equal(w.one('docs-edit-save').disabled, true); w.type('# A\n\nzwei <img src=x>\n'); assert.equal(w.lines(), '# A\n\nzwei <img src=x>\n\n'); w.tick(); assert.match(w.shows(), /zwei/); assert.ok(!walk(w.box.el).some((n) => n.tagName === 'IMG'));
  w.one('docs-edit-words').value = 'two is zwei'; w.document.fire(w.one('docs-edit-words'), 'input'); w.answer(async (b) => ({ saved: true, commit: { branch: 'work/x', sha: 'abc1234' }, file: { ...F, rev: 'r_2', text: b.text } })); await w.press('docs-edit-save');
  assert.deepEqual(w.sent, [{ id: 'f1', rev: 'r_1', text: '# A\n\nzwei <img src=x>\n', words: 'two is zwei' }]); assert.equal(w.says(), 'Saved. Commit abc1234 on work/x'); assert.equal(w.drafts.size, 0); assert.equal(w.one('docs-edit-save').disabled, true); assert.equal(w.saved[0].rev, 'r_2');
  w.type('again'); await w.press('docs-edit-save'); assert.equal(w.sent[1].rev, 'r_2', 'the next save starts from the version of this one');
  assert.equal(saidOf(null), 'Saved'); assert.match(saidOf({ why: 'too_far' }), /^Saved in the file, not committed: /); assert.equal(saidOf({ why: 'same' }), 'Saved'); w.answer(async () => ({ saved: true, commit: null, file: null })); w.type('gone'); await w.press('docs-edit-save'); assert.match(w.says(), /^Saved/, 'it was saved, so it does not say that nothing was'); assert.equal(w.drafts.size, 0);
});
test('DOC-T25 s2 a refusal keeps what is typed', async () => {
  const w = world(); w.type('mine'); for (const [a, say] of [[async () => ({ saved: false, why: 'locked', file: F }), /hidden part/], [async () => { throw new Error('No answer'); }, /No answer/]]) { w.answer(a); await w.press('docs-edit-save'); assert.match(w.says(), say); assert.equal(w.area.value, 'mine'); assert.equal(w.drafts.get('f1').text, 'mine'); assert.equal(w.one('docs-edit-save').disabled, false); }
});
const OTHER = { ...F, rev: 'r_9', text: '# A\n\none\nTWO\n' };
test('DOC-T25 s3 changed on disk: both shown, two choices', async () => {
  for (const pick of ['docs-edit-keep', 'docs-edit-take']) {
    const w = world(); w.type('# A\n\nmine\ntwo\n'); w.answer(async () => ({ saved: false, why: 'changed', file: OTHER })); await w.press('docs-edit-save'); assert.match(w.one('docs-edit-mine').textContent, /mine/); assert.match(w.one('docs-edit-disk').textContent, /TWO/); assert.deepEqual([w.one('docs-edit-save').disabled, w.one('docs-edit-undo').disabled], [true, true], 'the choice comes first');
    assert.deepEqual([...w.one('docs-edit-disk').children].flatMap((l, i) => (l.dataset.other ? [i] : [])), [2, 3]); await w.press(pick); assert.equal(w.one('docs-edit-clash').hidden, true); assert.equal(w.saved.at(-1).rev, 'r_9', 'the page round it learns the version that is there'); await w.press('docs-file-copy'); assert.equal(w.copied.at(-1), OTHER.text);
    if (pick === 'docs-edit-take') { assert.equal(w.area.value, OTHER.text); assert.equal(w.drafts.size, 0); continue; } assert.equal(w.area.value, '# A\n\nmine\ntwo\n'); assert.equal(w.drafts.get('f1').rev, 'r_9'); w.answer(async (b) => ({ saved: true, commit: null, file: { ...OTHER, rev: 'r_10', text: b.text } })); await w.press('docs-edit-save'); assert.deepEqual([w.sent[1].rev, w.sent[1].text], ['r_9', '# A\n\nmine\ntwo\n']);
  }
  const m = world(); m.type('# A\n\ntwo\none\n'); m.box.disk({ ...F, rev: 'r_9', text: '# A\n\none\ntwo\n\n' }); assert.ok([...m.one('docs-edit-mine').children].some((l) => l.dataset.other), 'lines that only moved are marked too');
  const c = world(); c.type('x'); c.box.disk({ ...OTHER, edit: null }); await c.press('docs-edit-keep'); assert.equal(c.one('docs-edit-save'), null, 'the version on disk cannot be changed here: no Save'); assert.equal(c.area.readOnly, true);
});
test('DOC-T25 s4 no false alarm', async () => {
  const w = world(); w.box.disk(OTHER); assert.equal(w.area.value, OTHER.text, 'nothing typed: it comes in by itself'); w.type('same now'); w.box.disk({ ...F, rev: 'r_10', text: 'same now' }); assert.equal(w.one('docs-edit-clash').hidden, true); assert.equal(w.drafts.size, 0);
  w.type('mine'); w.box.disk({ ...F, rev: 'r_11', text: 'same now' }); assert.equal(w.one('docs-edit-clash').hidden, true, 'only the time of the file is another one'); assert.equal(w.area.value, 'mine'); assert.equal(w.drafts.get('f1').rev, 'r_11'); await w.press('docs-edit-save'); assert.equal(w.sent[0].rev, 'r_11');
  const drafts = new Map([['f1', { text: F.text, rev: 'r_0', words: '' }]]); world(F, { drafts }); assert.equal(drafts.size, 0, 'a draft that says the same as the file is none');
});
test('DOC-T25 s5 one draft for two editors, and it outlives another page', async () => {
  const drafts = new Map(), a = world(F, { drafts }), b = world(F, { drafts }); a.type('typed in a'); b.box.sync(); assert.equal(b.area.value, 'typed in a'); await a.press('docs-edit-undo'); b.box.sync(); assert.equal(b.area.value, F.text);
  drafts.set('f1', { text: 'typed on an older version', rev: 'r_0', words: '' }); b.box.sync(); assert.equal(b.one('docs-edit-clash').hidden, false, 'never taken over without a word'); assert.equal(world(F, { drafts }).one('docs-edit-clash').hidden, false);
  const document = makeDocument(), host = document.createElement('div'); document.body.append(host); const texts = { a: '# Atlas\n\nx\n', d: '# Dev team: Dax\n\ny\n' }, rows = [['a', 'ATLAS.md'], ['d', 'team-dev.md']].map(([id, name]) => ({ id, name, rev: 'm1' })), D = new Map();
  const tree = mountTree({ document, host, drafts: D, ask: async (id) => ({ id, rev: 'r_1', text: texts[id], edit: { locked: [] } }), names: async () => ({ names: { dev: 'Dax' } }), rename: async () => {} }); const one = (id) => walk(host).find((n) => data(n, 'testid') === id) ?? null, node = (n) => walk(host).find((x) => data(x, 'testid') === 'docs-tree-node' && data(x, 'name') === n);
  tree.show(rows, 'team-dev'); await rest(); assert.ok(one('docs-tree-rename')); const area = one('docs-edit-area'); area.value = '# Dev team: Dax\n\nmore\n'; document.fire(area, 'input'); assert.match(node('team-dev').textContent, /Not saved/); document.fire(node('atlas'), 'click'); await rest(); assert.match(node('team-dev').textContent, /Not saved/); document.fire(node('team-dev'), 'click'); await rest(); assert.equal(one('docs-edit-area').value, '# Dev team: Dax\n\nmore\n'); assert.equal(one('docs-tree-rename'), null, 'no Rename while something is not saved: it would change the same file');
  D.set('d', { text: 'from the panel', rev: 'r_1', words: '' }); tree.show(rows, 'team-dev'); await rest(); assert.equal(one('docs-edit-area').value, 'from the panel'); D.delete('d'); tree.took({ id: 'd', rev: 'r_2', text: 'saved in the panel', edit: { locked: [] } }); await rest(); assert.equal(one('docs-edit-area').value, 'saved in the panel'); assert.doesNotMatch(node('team-dev').textContent, /Not saved/);
});
test('DOC-T25 s6 reading only', () => {
  const { edit, ...plain } = F; assert.ok(edit); for (const f of [plain, { ...F, edit: null }]) { const w = world(f); assert.equal(w.area.readOnly, true); assert.equal(w.one('docs-edit-save'), null); assert.ok(w.one('docs-file-copy')); }
});
test('DOC-T25 s7 the lines are the same as drawn whole; far fewer are made', () => {
  const start = Array.from({ length: 300 }, (_, i) => (i % 50 === 10 ? '```' : i % 7 ? `line ${i} **b**` : `## h ${i}`)), w = world({ ...F, text: start.join('\n'), edit: { locked: [4] } }), whole = (t) => { const d = makeDocument(), p = d.createElement('pre'); p.append(...lineEls(d, t.split('\n'), { md: true })); return [...p.children].map((n) => [n.dataset.kind ?? '', n.textContent.replace(/\n$/, '')]); };
  const pre = w.one('docs-file-text'), seen = () => [...pre.children].map((n) => [n.dataset.kind ?? '', n.textContent.replace(/\n$/, '')]); let t = start.join('\n'); const first = pre.children[0], last = pre.children[299]; w.type(t = t.replace('line 151 ', 'line 151 more ')); assert.ok(pre.children[0] === first && pre.children[299] === last, 'the other lines are not made again'); assert.deepEqual(seen(), whole(t));
  for (const f of [(x) => `${x}\nend`, (x) => x.replace('line 12 **b**\n', ''), (x) => x.replace('## h 21', '```\n## h 21'), (x) => `\n${x}`, (x) => x.slice(0, 900), () => '', () => '```\na\n```\n# b', (x) => x.replace('a', 'a\nb\nc')]) { w.type(t = f(t)); assert.deepEqual(seen(), whole(t)); assert.equal(pre.textContent, `${t}\n`); }
  const l = world({ ...F, text: 'a\nlocked\nb', edit: { locked: [2] } }), held = () => [...l.one('docs-file-text').children].map((n) => Boolean(n.dataset.locked)); assert.deepEqual(held(), [false, true, false]); l.type('a\nx\nlocked\nb'); assert.deepEqual(held(), [false, false, true, false]);
});
test('DOC-T25 s8 no letter is cut between two pieces of a request', () => {
  for (const f of ['server.mjs']) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /raw \+= chunk/);
});
