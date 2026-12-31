// DOC-T23 [sev:mid] Dev Desk D26 (T-0407): the tabs of the side panel follow the kind of file.
// Owner words: none (ticket T-0407, lead brief).
// DOC-T23 s1 an MD file has Preview, File, Relations; another file has Relations, File. s2 the first MD file opens on Preview; the tab that was pressed goes from file to file; a tab the file lacks falls to Relations.
// DOC-T23 s3 the arrows walk all tabs. s4 the key of the File tab is `text` and its label File; a jump to a line opens File and does not change the choice. s5 Preview draws the file; Copy writes the whole text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailOf, F, sideMap, sidePage } from './fixtures/docs/side.mjs';

const M = await import('../public/docs-panel.js').catch((e) => ({ missing: e.message }));
function world(t) {
  assert.equal(M.missing, undefined); const p = sidePage(t); const copied = []; const panel = M.mountPanel({ document: p.document, host: p.host, overlay: p.overlay, onPick: () => {}, copy: async (x) => { copied.push(x); return true; } });
  return { ...p, panel, copied, tab: (id) => p.all('docs-panel-tab').find((n) => n.dataset.tab === id), tabs: () => p.seen('docs-panel-tab').map((n) => n.dataset.tab), on: () => p.all('docs-panel-tab').filter((n) => n.getAttribute('aria-selected') === 'true').map((n) => n.dataset.tab) };
}
const asNotMd = () => { const map = sideMap(); map.files[1][2] = 'tide.txt'; return map; };

test('DOC-T23 s1 three tabs for MD, two for others', (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap()); assert.deepEqual(w.tabs(), ['view', 'text', 'links']); w.panel.open(F(2), detailOf(), asNotMd()); assert.deepEqual(w.tabs(), ['links', 'text']);
});
test('DOC-T23 s2 start tab, tab kept from file to file, a missing tab falls to Relations', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap()); assert.deepEqual(w.on(), ['view'], 'the first MD file opens on Preview'); w.panel.open(F(3), detailOf(), sideMap()); assert.deepEqual(w.on(), ['view']);
  await w.press(w.tab('text')); w.panel.open(F(3), detailOf(), sideMap()); assert.deepEqual(w.on(), ['text'], 'the pressed tab is kept'); w.panel.open(F(2), detailOf(), asNotMd()); assert.deepEqual(w.on(), ['text']);
  await w.press(w.tab('view') ?? w.tab('links')); const w2 = world(t); w2.panel.open(F(1), detailOf(), sideMap()); await w2.press(w2.tab('view')); w2.panel.open(F(2), detailOf(), asNotMd()); assert.deepEqual(w2.on(), ['links'], 'Preview is not there: Relations');
});
test('DOC-T23 s3 the arrows walk all tabs', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap()); const seen = []; for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft']) { await w.document.fire(w.tab(w.on()[0]), 'keydown', { key }); seen.push(w.on()[0]); } assert.deepEqual(seen, ['text', 'links', 'view', 'links']);
  w.panel.open(F(2), detailOf(), asNotMd()); assert.deepEqual(w.on(), ['links'], 'a tab that was reached by an arrow is kept'); await w.document.fire(w.tab('links'), 'keydown', { key: 'ArrowRight' }); assert.deepEqual(w.on(), ['text']);
});
test('DOC-T23 s4 the key text, the label File; a jump does not change the choice', async (t) => {
  const w = world(t); w.panel.open(F(1), detailOf(), sideMap()); assert.equal(w.tab('text').textContent.trim(), 'File'); assert.equal(w.tab('text').dataset.tab, 'text');
  w.panel.open(F(1), detailOf(), sideMap(), { tab: 'text', head: 2 }); assert.deepEqual(w.on(), ['text']); w.panel.open(F(4), detailOf(), sideMap()); assert.deepEqual(w.on(), ['view'], 'the jump did not become the choice');
});
test('DOC-T23 s5 Preview draws the file and Copy writes all of the text', async (t) => {
  const w = world(t); const d = detailOf({ text: '# Harbour\n\nSome words.\n' }); w.panel.open(F(1), d, sideMap()); assert.ok(w.seen('docs-panel-view')[0].textContent.includes('Some words.')); assert.equal(w.seen('docs-panel-view')[0].children[0].children[0].tagName, 'H1', 'drawn as a page, not as text');
  await w.press(w.tab('text')); await w.press(w.seen('docs-file-copy')[0]); assert.deepEqual(w.copied, ['# Harbour\n\nSome words.\n']); assert.equal(w.seen('docs-file-copy')[0].textContent, 'Copied');
});
