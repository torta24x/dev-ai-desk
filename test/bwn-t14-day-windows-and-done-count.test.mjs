// BWN-T14 [sev:high] Dev Desk T-0402 (D20): the day windows 1, 2, 3, 7, 14, 30 and counts.window.done.
// Owner words (2026-12-31, verbatim): "rather having today 7 day, 30 days, let's have a drop down to select from past 1 day, 2 days, 7 days"
// BWN-T14 s1 windowStart for the six numbers, today and all; n days less 1 h is inside, n days plus 1 h is outside.
// BWN-T14 s2 ?window=1 and ?window=today answer 200 with that id; ?window=4 answers 400.
// BWN-T14 s3 counts.window.done equals the sent rows that the page's own rule calls done (endedOf, not archivedOnly).
// BWN-T14 s4 over 1,000 rows: total and done still count the rows that were cut.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { WINDOW_IDS, windowStart } from '../src/branch-when.mjs';
import { archivedOnly, endedOf } from '../public/branch-progress.js';
import { DAY, H, MIN, NOW, box, desk, repoOf, repoRow } from './helpers/bwn-box.mjs';

const cleanups = []; after(() => { for (const f of cleanups.reverse()) f(); });
const memo = {};
function world(vault) {
  memo[vault] ??= (async () => {
    const t = { after: (f) => cleanups.push(f) };
    const x = box(t, 'bwn-t14-'); x.init('alpha'); x.remote('alpha'); x.push('alpha', ['main'], NOW - 8 * DAY);
    x.cut('alpha', 'work/open-one', 'main', NOW - 2 * DAY); x.commit('alpha', 'T-0912 open', NOW - DAY); x.leave('alpha', NOW - DAY); x.push('alpha', ['work/open-one'], NOW - DAY);
    x.tagged('alpha', 'archive/work/tag-only', NOW - 3 * DAY);
    const head = (n) => x.git('alpha', ['commit-tree', x.git('alpha', ['rev-parse', 'main^{tree}']), '-p', 'main', '-m', n], NOW - 4 * DAY);
    const prs = { alpha: [
      { number: 51, branch: 'work/merged-gone', head: head('mg'), base: 'main', state: 'merged', mergedAt: NOW - 2 * DAY },
      { number: 52, branch: 'work/closed-gone', head: head('cg'), base: 'main', state: 'closed', closedAt: NOW - 2 * DAY },
    ] };
    const repos = [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha', private: false })];
    if (vault) { x.init('vault'); x.bulk('vault', { heads: Array.from({ length: 1100 }, (_, i) => [`secret/b${i}`, NOW - H - i * MIN]), tags: [] }); repos.push(repoRow(x, 'vault')); }
    const d = desk(t, x, repos, { prs }); await d.read(); await d.read();
    return { d };
  })();
  return memo[vault];
}
const rowsOf = (p) => [...p.rows, ...p.done];

test('BWN-T14 s1 the day windows by hand', () => {
  assert.deepEqual(WINDOW_IDS, ['1', '2', '3', '7', '14', '30', 'all', 'today']);
  for (const n of [1, 2, 3, 7, 14, 30]) {
    const s = windowStart(String(n), NOW); assert.equal(s, NOW - n * DAY, `${n}`);
    assert.ok(NOW - n * DAY + 60 * MIN >= s, `${n}: inside`); assert.ok(NOW - n * DAY - 60 * MIN < s, `${n}: outside`);
  }
  assert.equal(windowStart('all', NOW), null);
  assert.ok(Number.isFinite(windowStart('today', NOW)) && windowStart('today', NOW) <= NOW);
});

test('BWN-T14 s2 the route knows 1 and today, not 4', async () => {
  const { d } = await world(false);
  for (const id of ['1', '2', '3', '14', 'today']) { const r = await d.route(`window=${id}&peek=1`); assert.equal(r.status, 200, id); assert.deepEqual(r.body.window, { id }, id); }
  const bad = await d.route('window=4&peek=1'); assert.equal(bad.status, 400); assert.equal(bad.body.error, 'bad_query');
});

test('BWN-T14 s3 done is what the page calls done', async () => {
  const { d } = await world(false);
  const r = await d.route('window=30&peek=1'); assert.equal(r.status, 200);
  const p = repoOf(r.body), want = rowsOf(p).filter((x) => endedOf(x) != null && !archivedOnly(x)).length;
  assert.ok(want > 0, 'the fixture has done rows'); assert.equal(p.counts.window.done, want);
});

test('BWN-T14 s4 cut rows are still counted', async () => {
  const { d } = await world(true);
  const r = await d.route('window=30&peek=1'); assert.equal(r.status, 200);
  const p = r.body.repos.find((x) => x.name === 'alpha'), c = p.counts.window, sentDone = rowsOf(p).filter((x) => endedOf(x) != null && !archivedOnly(x)).length;
  assert.ok(c.more > 0 || r.body.repos.some((q) => q.counts.window.more > 0), 'something was cut');
  assert.ok(c.done > sentDone, `done ${c.done} counts the ${c.done - sentDone} done rows that were cut`); assert.equal(c.total, rowsOf(p).filter((x) => !archivedOnly(x)).length + c.more);
});
