// DCI-T78 [sev:high] Dev Desk T-0329: each word of GitHub has one state of the desk, and a word the desk does not know is never a pass.
// Owner words (29 Dec, D4, verbatim): "This CI view need to be exactly like GitHub view"
// s1 the table of plan 3.4, word by word. s2 an unknown word reads unknown: not passed, not running, not counted as live, not above the live runs.
// s3 (R11) a run that was still going a day ago and is no more in the newest page reads unknown, never running.
// Mutant: the default of stateOfGh answers `passed` -> s1 and s2 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateOfGh } from '../src/ci-view.mjs';
import { DAY, H, MIN, NOW, ciDesk, ghRun } from './ci-gh-rig.mjs';

const TABLE = [['completed', ['success'], 'passed'], ['completed', ['failure', 'timed_out', 'startup_failure', 'action_required'], 'failed'], ['completed', ['cancelled', 'stale'], 'cancelled'], ['completed', ['skipped', 'neutral'], 'skipped'],
  ...['queued', 'waiting', 'pending', 'requested'].map((s) => [s, [null, '', 'success'], 'queued']), ['in_progress', [null, '', 'failure'], 'running'], ['completed', ['a_new_word', null, undefined, '', 'constructor', '__proto__', 'SUCCESS '], 'unknown'], ...['a_new_word', null, undefined, '', 'constructor', 'toString'].map((s) => [s, [null, 'success'], 'unknown'])];
test('DCI-T78 s1 the table of states', () => { for (const [status, words, want] of TABLE) for (const w of words) assert.equal(stateOfGh(status, w), want, `${status} ${w}`); });

test('DCI-T78 s2 an unknown word is unknown in the list, and is not live', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 1, conclusion: 'a_new_word', from: NOW - H }), ghRun({ id: 2, status: 'a_new_status', conclusion: null, from: NOW - MIN }), ghRun({ id: 3, status: 'in_progress', from: NOW - 2 * H }), ghRun({ id: 4, from: NOW - 3 * H })]; await d.watch();
  const l = await d.list(); assert.deepEqual(l.runs.map((r) => [r.id, r.state]), [['gh-harbour-3-1', 'running'], ['gh-harbour-2-1', 'unknown'], ['gh-harbour-1-1', 'unknown'], ['gh-harbour-4-1', 'passed']]); assert.deepEqual([l.running, l.queued], [1, 0]);
  assert.deepEqual((await d.list('state=passed')).runs.map((r) => r.id), ['gh-harbour-4-1']); assert.deepEqual((await d.list('state=unknown')).runs.length, 2);
});
test('DCI-T78 s3 a run that nobody ended reads unknown after a day', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 1, status: 'in_progress', from: NOW - H })]; await d.watch(); assert.equal((await d.list()).runs[0].state, 'running');
  d.gh.runs['acme/harbour'] = [ghRun({ id: 9, from: NOW + 24 * H })]; d.clock.now = NOW + DAY + H; await d.watch(); const r = (await d.list()).runs.find((x) => x.id === 'gh-harbour-1-1'); assert.ok(r, 'the row stays'); assert.equal(r.state, 'unknown');
});
