// DCI-T89 [sev:high] Dev Desk T-0329: the filters of the runs list, all of them inside the tab.
// Owner words (29 Dec, verbatim): "Filter need to be part inside the tabs."
// s1 the workflows on the left and the menus come from what the server found, each workflow with its number. s2 every choice goes to the server in one address; a change starts again at the first page. s3 the page starts at "All but skipped".
// s4 Load more: 200 more of each source, only while there are more of the chosen source. s5 the newest answer is drawn, whatever comes late. s6 the choice is kept for this browser; text that is not ours is left out. s7 arrow keys walk the workflows, Enter picks. s8 nothing found says so. s9 Clear.
// Mutant: a click on a workflow drops `workflow=`, or does not go back to the first page -> s2 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doc, memory, page, queryOf, settle, until } from './ci-page-rig.mjs';
import { LIST, LIST_MORE } from './fixtures/ci-shape/shape.mjs';

const last = (s) => queryOf(s.lists().at(-1)); const flows = (s) => s.all('nav').find((n) => /workflow/i.test(n.getAttribute('aria-label') ?? '')); const texts = (s, label) => [...s.all('select').find((x) => x.getAttribute('aria-label') === label).children].map((o) => o.textContent);
const rich = () => ({ ...LIST_MORE, fixed: LIST_MORE.counts });
test('DCI-T89 s1 the values to choose from', async () => {
  const s = await page().list(); const rail = s.all('button', flows(s)).map((b) => b.textContent.replace(/\s+/g, ' ').trim()); assert.match(rail[0], /^All workflows/); assert.deepEqual(rail.slice(1).map((x) => x.replace(/\s*(\d+)$/, ' $1')), LIST.facets.workflows.map((f) => `${f.value} ${f.n}`)); for (const [label, key] of [['Repo', 'repos'], ['Event', 'events'], ['Branch', 'branches'], ['Actor', 'actors']]) assert.deepEqual(texts(s, label), ['All', ...LIST.facets[key].map((f) => f.value)], label);
  assert.deepEqual(texts(s, 'Status').slice(0, 8), ['All but skipped', 'All', 'Running', 'Queued', 'Failed', 'Passed', 'Cancelled', 'Skipped']); assert.ok(!s.all('select').some((x) => /kind/i.test(x.getAttribute('aria-label') ?? '')), 'the kinds are workflows now'); s.done();
});
test('DCI-T89 s2 s3 one address with every filter', async () => {
  const s = await page({ list: rich }).list(); assert.equal(last(s).state, 'noskip'); assert.ok(!s.rows().some((r) => r.dataset.state === 'skipped')); await s.button('Load more').click(); await settle(); assert.equal(last(s).limit, '400'); await s.button(/^ci/, flows(s)).click(); await settle(); assert.deepEqual([last(s).workflow, last(s).limit ?? '200'], ['ci', '200']); assert.equal(s.button(/^ci/, flows(s)).getAttribute('aria-current'), 'true');
  await s.pick('Repo', 'harbour'); await s.pick('Event', 'pull_request'); await s.pick('Status', 'failed'); await s.pick('Branch', 'feature/2026-12-28-berth-ledger-shows-the-late-fee'); await s.pick('Actor', 'harbour-master'); await s.button(/^GitHub/).click(); await settle(); const box = s.all('input').find((i) => i.getAttribute('type') === 'search'); box.value = ' late fee '; await doc.fire(box, 'input'); await until(() => last(s).q === 'late fee', 'the search', );
  const { limit, ...q } = last(s); assert.deepEqual(q, { source: 'github', workflow: 'ci', repo: 'harbour', event: 'pull_request', state: 'failed', branch: 'feature/2026-12-28-berth-ledger-shows-the-late-fee', actor: 'harbour-master', q: 'late fee' }); assert.ok(limit === undefined || limit === '200'); await until(() => s.rows().length === 1); assert.equal(s.rows()[0].dataset.run, 'gh-harbour-7001-2'); await s.button(/^All workflows/, flows(s)).click(); await settle(); assert.ok(!last(s).workflow); s.done();
});
test('DCI-T89 s4 Load more', async () => {
  const s = await page({ list: rich }).list(); await s.button('Load more').click(); await settle(); assert.equal(last(s).limit, '400'); await s.button('Load more').click(); await settle(); assert.ok(Number(last(s).limit) > 400 && Number(last(s).limit) <= 500, `the server takes 500 at most: ${last(s).limit}`); s.done();
  const l = await page({ list: rich }).list(); await l.button(/^Local/).click(); await settle(); assert.ok(!l.all('button').some((b) => b.textContent.trim() === 'Load more'), 'no more local runs'); l.done(); const n = await page().list(); assert.ok(!n.all('button').some((b) => b.textContent.trim() === 'Load more')); n.done();
});
test('DCI-T89 s5 the newest answer wins', async () => {
  const s = await page({ slow: async (p) => { if (queryOf(p).source === 'local') await new Promise((r) => { setTimeout(r, 60); }); } }).list(); s.button(/^Local/).click(); s.button(/^GitHub/).click(); await until(() => s.rows().every((r) => r.dataset.run.startsWith('gh-'))); await new Promise((r) => { setTimeout(r, 120); }); assert.ok(s.rows().length > 0 && s.rows().every((r) => r.dataset.run.startsWith('gh-'))); s.done();
});
test('DCI-T89 s6 the choice is kept', async () => {
  const storage = memory(); const s = await page({ storage }).list(); await s.button(/^Local/).click(); await settle(); await s.pick('Status', 'failed'); s.done(); assert.ok(storage.getItem('desk-ci-filter')); const t = await page({ storage }).list(); assert.deepEqual([last(t).source, last(t).state], ['local', 'failed']); assert.equal(t.button(/^Local/).getAttribute('aria-pressed'), 'true'); t.done();
  for (const bad of ['{ nope', 'null', '[]', '7', JSON.stringify({ source: 'moon', state: 'exploded', workflow: 7, evil: 'x' })]) { const b = await page({ storage: memory({ 'desk-ci-filter': bad }) }).list(); assert.deepEqual([last(b).source ?? 'all', last(b).state, last(b).workflow, last(b).evil], ['all', 'noskip', undefined, undefined], bad); b.done(); }
  const shut = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }; const c = await page({ storage: shut }).list(); await c.button(/^Local/).click(); await settle(); assert.equal(last(c).source, 'local'); c.done();
});
test('DCI-T89 s7 the keys in the workflow list', async () => {
  const s = await page().list(); const all = s.all('button', flows(s)); all[0].focus(); await doc.fire(all[0], 'keydown', { key: 'ArrowDown' }); assert.equal(doc.activeElement, all[1]); await doc.fire(all[1], 'keydown', { key: 'ArrowDown' }); assert.equal(doc.activeElement, all[2]); await doc.fire(all[2], 'keydown', { key: 'ArrowUp' }); assert.equal(doc.activeElement, all[1]); await doc.fire(all[1], 'keydown', { key: 'Home' }); await doc.fire(all[0], 'keydown', { key: 'ArrowUp' }); assert.equal(doc.activeElement, all[0]); s.done(); // Enter on a button is a click of the browser
});
test('DCI-T89 s8 nothing found', async () => {
  const s = page({ list: () => ({ ...LIST, runs: [], facets: { workflows: [], repos: [], events: [], branches: [], actors: [] } }) }); s.ci.show({}); await until(() => /No CI run\b.* in the last 14 days\./.test(s.el.textContent)); await s.pick('Status', 'failed'); await until(() => /No run matches these filters\./.test(s.el.textContent)); s.done();
});
test('DCI-T89 s9 Clear goes back to the start', async () => { const s = await page().list(); await s.button(/^Local/).click(); await settle(); await s.pick('Status', 'failed'); await s.button('Clear').click(); await settle(); assert.deepEqual([last(s).source ?? 'all', last(s).state], ['all', 'noskip']); s.done(); });
