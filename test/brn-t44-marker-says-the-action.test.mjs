// BRN-T44 [sev:med] Dev Desk T-0208 clarity 2: a point says a result, the marker says where the branch is and what a person does next (public/branch-progress.js, markerOf).
// Owner words (2026-12-22, verbatim): 15:05 "the completed branch and incompleted branch seems to be same ... it just is not comprehensible in terms of where we are for that particular branch"
// 16:20 "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context ... then you improvide on it 2 tmes"  17:27 "use more meuted color for backround"
// BRN-T44 s1 where the marker stands, its sign and its word, for each case of the plan. s2 the next step in at most 17 characters, or nothing where no person is asked.
// Changed 12-23 (lead; that round was of the third view, deleted by the owner on 12-25, T-0277: 'Simply delete the 3D version of branches'; the rule stays): a failed local check has the red sign at its marker too, with the same word; CI that runs or waits for a runner has the ring also after an approval.
// BRN-T44 s3 half way only after CI passed and only for a review, a merge or a draft; never for a cancelled, failed, running or merged one, nor in a project without CI. s4 the tooltip is the sentence.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": nobody merges dev into main or deploys by hand here, so those two words are gone; the rows that asked for them wait or are complete, with nothing to do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOT_FINISHED, NOW as SHAPES_NOW, shapes } from './brn-shapes.mjs';

const P = await import('../public/branch-progress.js'); const { markerOf, sentenceOf } = P;
const H = 3600_000; const NOW = new Date(2026, 11, 22, 17, 0).getTime(); const at = (h) => NOW - h * H;
const none = { s: 'none', word: 'none', tone: 'none', at: null, note: '' }; const na = { s: 'na', word: '-', tone: 'na', at: null, note: '' };
const c = (s, tone, word = s, h = 12, note = '') => ({ s, tone, word, at: at(h), note });
const row = (cells = {}, more = {}) => ({ id: '1'.repeat(16), branch: 'work/x', state: 'open', ahead: 5, pr: null, stuck: null, movedAt: at(3), ...more,
  cells: { local: c('commits', 'good', '5 commits'), proof: none, pushed: none, pr: none, ci: none, review: none, dev: none, deployed: none, main: none, ...cells } });
const wait = (stage, word) => ({ state: 'stuck', stuck: { stage, since: 1, word } }); const PR = { pr: { number: 330 } }; const pushed = c('pushed', 'good'); const behind = c('behind', 'run', '3 unpushed'); const approved = c('approved', 'good');
const hub = (ci, cells = {}, more = wait('ci', 'waits 3 h')) => row({ pushed, pr: c('open', 'good', '#330'), ci, ...cells }, { ...PR, ...more });
const green = c('green', 'good'); const draft = c('draft', 'info', '#330 draft'); const cancelled = c('cancelled', 'info', 'cancelled', 15); const RED = { state: 'red' };
const noCi = { ci: na, review: na, noCi: true };

test('BRN-T44 s1 where it stands, its sign and its word', () => {
  const is = (name, r, want) => { const { at: a, between, next, sign, word } = markerOf(r, NOW); assert.deepEqual([a, between, next, sign, word], want, name); };
  is('waits for a review', hub(green), ['ci', true, 'merged', 'stuck', 'review']);
  is('approved', hub(green, { review: approved }), ['ci', true, 'merged', 'stuck', 'merge']);
  is('a draft', hub(green, { pr: draft }), ['ci', true, 'merged', 'stuck', 'mark ready']);
  is('newer commits: the next push runs CI again', hub(green, { pushed: behind }), ['ci', false, null, 'stuck', 'push 3 commits']);
  is('cancelled', hub(cancelled), ['ci', false, null, 'stuck', 'run again']);
  is('failed', hub(c('red', 'bad'), {}, RED), ['ci', false, null, 'bad', null]);
  is('newer commits, no pull request', row({ pushed: c('behind', 'run', '5 unpushed') }, wait('pushed', 'no PR 18 h')), ['pr', false, null, 'stuck', 'push 5 commits']);
  is('never pushed, new', row({}, { ahead: 18 }), ['build', false, null, 'dot', null]);
  is('never pushed, waits', row({}, wait('local', 'not pushed 3 h')), ['build', false, null, 'stuck', 'push']);
  is('in use, differs', row({ pushed: c('differs', 'info'), deployed: c('live', 'good') }), ['pr', false, null, 'dot', null]);
  // From the first minute: what stands in "Needs action" never has a plain ring.
  is('passed a minute ago', hub(green, {}, {}), ['ci', true, 'merged', 'stuck', 'review']); is('approved a minute ago', hub(green, { review: approved }, {}), ['ci', true, 'merged', 'stuck', 'merge']); is('a draft that passed a minute ago', hub(green, { pr: draft }, {}), ['ci', true, 'merged', 'stuck', 'mark ready']);
  is('passed a minute ago, newer commits', hub(green, { pushed: behind }, {}), ['ci', false, null, 'stuck', 'push 3 commits']); is('cancelled a minute ago', hub(cancelled, {}, {}), ['ci', false, null, 'stuck', 'run again']); is('a local check that failed a minute ago', row({ proof: c('failed', 'bad', 'failed A3') }), ['build', false, null, 'bad', 'fix, run again']);
  is('all pushed, a project without pull requests: nobody is asked', row({ pushed, ci: na, review: na, pr: na }, wait('pushed', 'no PR 3 h')), ['pr', false, null, 'dot', null]); assert.equal(sentenceOf(row({ pushed, ci: na, pr: na }, wait('pushed', 'no PR 3 h')), NOW).group, 'building');
  is('GitHub was not read: nobody is asked, so no triangle', row({ pushed: c('unread', 'unknown'), pr: c('unread', 'unknown'), ci: green }, wait('ci', 'waits 3 h')), ['build', false, null, 'dot', null]);
  is('CI waits for a runner', hub(c('queued', 'run'), {}, {}), ['ci', false, null, 'run', null]); is('the same, and a reviewer approved it before', hub(c('queued', 'run'), { review: approved }, {}), ['ci', false, null, 'run', null]); is('CI runs, approved before', hub(c('running', 'run'), { review: approved }, {}), ['ci', false, null, 'run', null]);
  const changes = { review: c('changes', 'bad') }; is('changes asked for, CI runs, a minute old', hub(c('running', 'run'), changes, {}), ['ci', false, null, 'stuck', 'answer review']);
  is('changes asked for, CI passed', hub(green, changes, {}), ['ci', false, null, 'stuck', 'answer review']);
  is('a base branch', row({ local: c('trunk', 'info'), main: c('trunk', 'info') }), [null, false, null, null, null]);
});

test('BRN-T44 s2 the next step, short', () => {
  const say = (r) => sentenceOf(r, NOW).do; const long = wait('ci', 'CI running 3 h');
  const all = [
    [hub(cancelled), 'run again'], [row({ proof: c('unfinished', 'info') }), 'run again'], [row({ proof: c('failed', 'bad', 'failed A3') }), 'fix, run again'], [hub(c('skipped', 'info')), 'run tests'], [hub(none), 'start tests'], [hub(green), 'review'], [hub(green, { review: approved }), 'merge'], [hub(green, { pr: draft }), 'mark ready'],
    [hub(na, noCi), 'review'], [hub(na, { ...noCi, review: approved }), 'merge'], [hub(na, { ...noCi, pr: draft }), 'mark ready'], [hub(green, { pushed: behind }), 'push 3 commits'], [hub(green, { pushed: c('behind', 'run', 'some') }), 'push'],
    [row({ pushed: c('behind', 'run', '1 unpushed') }), 'push 1 commit'], [row({ pushed: c('behind', 'run', '9999 unpushed') }), 'push 9999 commits'], [row({ proof: green }), 'push'], [row({ pushed }), 'open pull request'], [row({ dev: c('moved', 'info', 'merged +3') }), 'open pull request'], [row({ pushed: c('differs', 'info') }), 'compare'],
    [hub(c('running', 'run'), {}, long), 'look at run'], [hub(c('queued', 'run'), {}, wait('ci', 'CI queued 3 h')), 'check runners'], [row({ dev: c('merged', 'good'), main: na }, { state: 'merged', complete: false, doneIn: 'dev' }), null], [row({ dev: c('merged', 'good'), main: na, deployed: c('live', 'good') }, { state: 'merged', complete: true, doneIn: 'dev' }), null], [row({ main: c('merged', 'good') }), 'merge to dev'],
    [hub(c('red', 'bad'), {}, RED), null], [hub(c('running', 'run'), {}, {}), null], [row({}), null], [row({ deployed: c('live', 'good') }), null], [row({ main: c('merged', 'good') }, { state: 'merged' }), null], [row({ local: c('trunk', 'info') }), null], [row({}, { state: 'quiet' }), null],
  ];
  for (const [r, want] of all) { const got = say(r); assert.equal(got, want, sentenceOf(r, NOW).text); assert.ok(got === null || got.length <= 17, got); }
  assert.match(sentenceOf(row({}, wait('local', 'not pushed 3 h')), NOW).text, /Next: push$/, 'the sentence names the step that the marker names');
  const old = sentenceOf(row({}, { ...wait('local', 'not pushed 3 h'), ahead: 9999 }), NOW).text; assert.equal(old, 'Still being built: 9999 commits. Next: push'); assert.ok(old.length <= 60);
});

test('BRN-T44 s3 half way only when CI passed and a person decides', () => {
  const merged = row({ pushed, pr: c('merged', 'good'), ci: green, dev: c('merged', 'good') }, { state: 'merged' });
  for (const r of [hub(cancelled), hub(c('red', 'bad'), {}, RED), hub(c('running', 'run')), hub(c('running', 'run'), {}, {}), merged, hub(na, { ci: na, review: na }), { ...hub(none), noCi: true }, hub(green, { dev: na, main: na, deployed: na })]) assert.equal(markerOf(r, NOW).between, false);
  for (const [name, r] of [...shapes(), ...Object.entries(NOT_FINISHED())]) { const m = markerOf(r, SHAPES_NOW); if (!m.between) { assert.equal(m.next, null, name); continue; } assert.equal(r.cells.ci.tone, 'good', name); assert.equal(m.next, 'merged', name); assert.equal(m.sign, 'stuck', name); }
});

test('BRN-T44 s4 the tooltip is the whole sentence, and a strange row breaks nothing', () => {
  for (const [name, r] of [...shapes(), ...Object.entries(NOT_FINISHED())]) assert.equal(markerOf(r, SHAPES_NOW).tip, sentenceOf(r, SHAPES_NOW).text, name);
  for (const r of [{}, { cells: null }, { cells: {}, state: 'open' }]) assert.ok(markerOf(r, NOW).tip.length > 5);
});
