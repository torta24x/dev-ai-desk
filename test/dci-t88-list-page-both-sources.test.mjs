// DCI-T88 [sev:high] Dev Desk T-0329: the runs list on the page: a Source column and a Source filter, and one row design for both sources.
// Owner words (29 Dec, D4, verbatim): "there need to be dedicated column and a filter for local CI and for GitHub CI ... local CI need to be in the fashion as the Git CI. It need to have the same design pattern, the same information pattern as well."
// s1 the word Local or GitHub on every row, under the head Source; the column heads. s2 the Source control: All, Local, GitHub with their counts; it asks the server; the count follows. s3 a local and a GitHub row have the same parts in the same places.
// s4 the two lines of a row, in the words of the plan and of R8. s5 what is not known is left out or `-`: no "null", no made-up number. s6 markup stays text; the branch keeps its hover marks. s7 a row opens its run by click and by Enter.
// Mutant: the Source chip is drawn only for GitHub -> s1 and s3 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doc, page, queryOf, settle, until, walk } from './ci-page-rig.mjs';
import { LIST, LIST_MORE, SHA } from './fixtures/ci-shape/shape.mjs';

const RED = ['replay-20261228-084000', 'gh-harbour-7001-2']; const cells = (r) => [...r.children].filter((c) => c.tagName === 'TD');
test('DCI-T88 s1 a Source column with a word on every row', async () => {
  const s = await page().list(); await s.pick('Status', ''); const heads = s.all('th').map((n) => n.textContent.trim()); assert.deepEqual(heads, ['Status', 'Run', 'Source', 'Branch', 'Started']); assert.deepEqual(s.rows().map((r) => r.dataset.run), LIST.runs.map((r) => r.id));
  for (const r of s.rows()) { const want = LIST.runs.find((x) => x.id === r.dataset.run).origin === 'github' ? 'GitHub' : 'Local'; assert.equal(cells(r)[2].textContent.trim(), want, r.dataset.run); assert.equal(cells(r).length, 5); } s.done();
});
test('DCI-T88 s2 the Source control', async () => {
  const s = await page({ list: () => ({ ...LIST_MORE, fixed: LIST_MORE.counts }) }).list(); const group = s.all('[role="group"]').find((n) => n.getAttribute('aria-label') === 'Source'); assert.ok(group, 'a group named Source'); const btns = () => s.all('button', group).map((b) => [b.textContent.trim(), b.getAttribute('aria-pressed')]);
  assert.deepEqual(btns(), [['All 724', 'true'], ['Local 181', 'false'], ['GitHub 543', 'false']]); assert.match(s.el.textContent, /724 workflow runs/); await s.button(/^Local/, group).click(); await settle(); assert.equal(queryOf(s.lists().at(-1)).source, 'local'); assert.deepEqual(btns().map((b) => b[1]), ['false', 'true', 'false']); await until(() => s.rows().every((r) => cells(r)[2].textContent.trim() === 'Local')); assert.match(s.el.textContent, /181 workflow runs/);
  await s.button(/^GitHub/, group).click(); await settle(); assert.equal(queryOf(s.lists().at(-1)).source, 'github'); await until(() => s.rows().every((r) => cells(r)[2].textContent.trim() === 'GitHub')); assert.match(s.el.textContent, /543 workflow runs/); await s.button(/^All/, group).click(); await settle(); assert.ok(['all', undefined].includes(queryOf(s.lists().at(-1)).source)); s.done();
});
test('DCI-T88 s3 the same parts in the same places', async () => {
  const s = await page().list(); const bones = (r) => walk(r).filter((n) => n.tagName !== 'CODE').map((n) => `${n.tagName}.${[...n.className.split(/\s+/)].sort().join('.')}`); const [a, b] = RED.map((id) => s.row(id)); assert.deepEqual(bones(a), bones(b)); assert.ok(bones(a).length >= 12); assert.equal(a.getAttribute('tabindex'), b.getAttribute('tabindex')); s.done();
});
test('DCI-T88 s4 the words of a row', async () => {
  const was = process.env.TZ; process.env.TZ = 'UTC'; try {
    const s = await page().list(); const text = (id) => cells(s.row(id))[1].textContent.replace(/\s+/g, ' '); const seven = SHA.red.slice(0, 7); await s.pick('Status', '');
    assert.match(text(RED[1]), /^Late fee: count whole days\s*harbour ci #501: Pull request #41 by harbour-master$/); assert.match(text(RED[0]), new RegExp(`^Late fee: count whole days\\s*harbour ci 28 Dec 08:40: Commit ${seven} replayed \\(push\\) by T-0008$`), 'a replay is not a push of a person (R8)');
    assert.match(text('gh-harbour-7005-1'), new RegExp(`harbour ci #505: Commit ${SHA.live.slice(0, 7)} pushed by harbour-master$`)); assert.match(text('gh-harbour-7002-1'), /harbour nightly checks #77: Scheduled by harbour-master$/); assert.match(text('nightly-20261228-0100'), /harbour dev-nightly 28 Dec 01:00: Scheduled by cron$/); assert.match(text('gh-harbour-7003-1'), /#502: Manually run by deck-hand$/); assert.match(text('gh-harbour-7004-1'), /harbour auto merge #12: workflow_run$/, 'by is left out');
    const last = (id) => cells(s.row(id))[4].textContent.replace(/\s+/g, ' '); assert.match(last(RED[1]), /2h ago\s*~30m 00s/); assert.match(last(RED[0]), /3h ago\s*30m 00s/); assert.match(last('gh-harbour-7005-1'), /4 min ago\s*~4m 00s/); s.later(1000); await s.fire(1000); assert.match(last('gh-harbour-7005-1'), /~4m 01s/, 'it ticks'); assert.ok(walk(s.row(RED[1])).some((n) => (n.title || n.getAttribute('title')) === LIST.runs.find((r) => r.id === RED[1]).startedAt), 'the whole time in a title'); s.done();
  } finally { process.env.TZ = was; }
});
test('DCI-T88 s5 what is not known is not made up', async () => {
  const s = await page().list(); await s.pick('Status', ''); for (const r of s.rows()) assert.doesNotMatch(r.textContent, /null|undefined|NaN|#0\b|\[object/, r.dataset.run); const bare = s.row('gh-lantern-8001-1'); assert.match(cells(bare)[3].textContent.trim(), /^-?$/); assert.doesNotMatch(cells(bare)[1].textContent, / by |:\s*$|Commit/); assert.match(cells(bare)[0].textContent, /Unknown/); const gate = s.row('gate-20261227-101500-50020'); assert.doesNotMatch(gate.textContent, /#\d| by |Commit/); s.done();
});
test('DCI-T88 s6 markup stays text; the branch keeps its marks', async () => {
  const s = await page().list(); const r = s.row('gate-20261226-101500-50021'); assert.match(r.textContent, /<img src=x onerror=1>/); assert.match(r.textContent, /"><img src=x onerror=window\.__y=1>/); assert.equal(s.el.querySelectorAll('img').length, 0); const mark = s.all('[data-branch]', s.row(RED[1]))[0]; assert.deepEqual([mark.dataset.branch, mark.dataset.branchRepo], ['feature/2026-12-28-berth-ledger-shows-the-late-fee', 'harbour']); assert.ok([mark, ...walk(mark)].some((n) => (n.title || n.getAttribute('title')) === mark.dataset.branch)); s.done();
});
test('DCI-T88 s7 a row opens its run', async () => { for (const [id, act] of [[RED[0], (r) => r.click()], [RED[1], (r) => doc.fire(r, 'keydown', { key: 'Enter' })]]) { const s = await page().list(); assert.equal(s.row(id).getAttribute('tabindex'), '0'); await act(s.row(id)); await until(() => s.asked.includes(`/api/ci/runs/${id}`)); assert.equal(s.location.hash, `#ci/${id}`); s.done(); } });
