// BRN-T37 [sev:high] Dev Desk T-0208 clarity 1: one true sentence for each branch (public/branch-progress.js, sentenceOf).
// Owner words (2026-12-22 15:05, verbatim): "it just is not comprehensible in terms of where we are for that particular branch ... still the clarity is missing"
// BRN-T37 s1 every case: its words, its next step, its group and its tone. s2 which rule wins when two fit. s3 at most 60 characters with the longest values.
// BRN-T37 s4 the tooltips say what the desk cannot know. s5 the rare rows are made by the real stage rules, so no case is dead. s6 the exports of the contract. s7 the short state beside a name on the circle.
// Changed 12-22 (review of clarity 1): in use without a pull request says "compare it with main"; the word for unpushed commits is taken from the desk's own rules.
// Changed 12-22 (clarity round 2, plan section 7): a base branch names its project when the row has it (BRN-T45); "Differs from GitHub"; the short word says the step that is needed; the fourth sign "waits for a person".
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": a merged branch names the branch it went into;
//   one that waits for the deploy has a group of its own and no next step; the sentences that asked for a merge of dev into main, or for a deploy, are gone; in a project with dev, dev is the end.
// Changed 12-23 (check r2 rule 2): "changes asked for" waits for a person, nothing failed: its tone is stuck, like its marker. (That round was of the third view, which the owner deleted on 12-25, T-0277: 'Simply delete the 3D version of branches'; the rule stays.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowOf } from '../src/branch-stages.mjs';
import { NOT_FINISHED, NOW as SHAPES_NOW, shapes } from './brn-shapes.mjs';

const P = await import('../public/branch-progress.js'); const { sentenceOf } = P;
const H = 3600_000; const NOW = new Date(2026, 11, 22, 17, 0).getTime(); const at = (h) => NOW - h * H;
const none = { s: 'none', word: 'none', tone: 'none', at: null, note: '' }; const na = { s: 'na', word: '-', tone: 'na', at: null, note: '' };
const c = (s, tone, word = s, h = 12, note = '') => ({ s, tone, word, at: at(h), note });
const unread = c('unread', 'unknown', 'unread', 1, 'GitHub not read since 16:02');
const row = (cells = {}, more = {}) => ({ id: '1'.repeat(16), branch: 'work/x', state: 'open', ahead: 5, pr: null, stuck: null, movedAt: at(3), ...more,
  cells: { local: c('commits', 'good', '5 commits'), proof: none, pushed: none, pr: none, ci: none, review: none, dev: none, deployed: none, main: none, ...cells } });
const PR = { pr: { number: 330 } }; const pushed = c('pushed', 'good'); const open = c('open', 'good', '#330'); const draft = c('draft', 'info', '#330 draft');
const ci = { red: c('red', 'bad'), green: c('green', 'good'), running: c('running', 'run'), queued: c('queued', 'run'), cancelled: c('cancelled', 'info', 'cancelled', 15), skipped: c('skipped', 'info') };
const behindBy = (n) => c('behind', 'run', rowOf({ branch: 'work/x', local: true, tip: 'a'.repeat(40), tipAt: at(3), ahead: n, onBaseLine: false, inBase: { main: false }, remoteSha: 'b'.repeat(40), remoteAhead: n, pr: null, proof: null, live: false, named: [] }, { name: 'shelf', remote: 'gh', github: 'o/shelf', main: 'gh/main' }, { now: NOW, stuckMs: 2 * H, tickets: [], read: {}, seen: (b, s, k, first) => first }).cells.pushed.word); /* the word the desk really sends */ const behind = behindBy(3); const failed = c('failed', 'bad', 'failed A3'); const live = c('live', 'good'); const merged = c('merged', 'good');
const hub = (cells, more = {}) => row({ pushed, pr: open, ...cells }, { ...PR, ...more }); const stuck = (word) => ({ state: 'stuck', stuck: { stage: 'ci', since: 1, word } });
const APPROVED = c('approved', 'good'); const DONE = { state: 'merged', doneAt: new Date(2026, 11, 22, 9, 59).getTime() }; const noDev = { dev: na, proof: na };
const RED = 'The desk knows that a run failed, not why. Open the run.';

// name, row, text, group, tone, a piece of the tooltip (null = none)
const CASES = [
  ['base', row({ local: c('trunk', 'info'), main: c('trunk', 'info'), pushed: na }), 'Base branch. Nothing to do here', 'base', 'none', null],
  ['base-behind', row({ local: c('trunk', 'info'), main: c('trunk', 'info'), pushed: behindBy(27) }), 'Base branch. 27 commits not pushed. Next: push', 'action', 'stuck', null],
  ['base-behind', row({ local: c('trunk', 'info'), main: c('trunk', 'info'), pushed: behindBy(1200) }), 'Base branch. Newer commits not pushed. Next: push', 'action', 'stuck', null],
  ['base-differs', row({ dev: c('trunk', 'info'), pushed: c('differs', 'info') }), 'Base branch. Differs from GitHub. Next: compare them', 'base', 'none', /cannot tell which/],
  ['base-unread', row({ dev: c('trunk', 'info'), pushed: unread }), 'Base branch. GitHub was not read', 'base', 'unknown', /since 16:02/],
  ['merged-used', row({ ...noDev, main: merged, deployed: live }, DONE), 'Merged into main 22 Dec 09:59 and in use', 'finished', 'good', null],
  ['merged-used', row({ dev: merged, main: na, deployed: live }, { ...DONE, doneIn: 'dev' }), 'Merged into dev 22 Dec 09:59 and in use', 'finished', 'good', null],
  ['merged-used', row({ dev: merged, main: na, deployed: live }, { ...DONE, doneIn: 'dev', complete: true, usedAt: new Date(2026, 11, 22, 11, 5).getTime() }), 'Merged into dev 22 Dec 09:59, in use since 22 Dec 11:05', 'finished', 'good', null],
  ['merged-used', row({ dev: merged, main: na, deployed: live }, { state: 'merged' }), 'Merged into dev and in use', 'finished', 'good', null], // no date was read: none is made up
  ['merged-used', row({ ...noDev, main: { ...merged, at: DONE.doneAt, note: 'PR #19 merged by head sha' }, deployed: live }, { state: 'merged' }), 'Merged into main 22 Dec 09:59 and in use', 'finished', 'good', null], // the time of its pull request
  ['merged-used', row({ ...noDev, main: { ...merged, note: 'the tip is in gh/main' }, deployed: live }, { state: 'merged' }), 'Merged into main and in use', 'finished', 'good', null], // that is only when the desk first saw it
  ['merged-waits', row({ ...noDev, main: merged }, { ...DONE, complete: false }), 'Merged into main 22 Dec. Goes live with the next deploy', 'landed', 'none', /another branch name.*next deploy/],
  ['merged-waits', row({ dev: merged, main: na }, { ...DONE, doneIn: 'dev', complete: false }), 'Merged into dev 22 Dec 09:59. Goes live with the next deploy', 'landed', 'none', /another branch name.*next deploy/],
  ['merged-use-unread', row({ dev: merged, main: na, deployed: unread }, { ...DONE, doneIn: 'dev', complete: false }), 'Merged into dev 22 Dec 09:59. Not known if it is in use', 'landed', 'unknown', /since 16:02/],
  ['merged', row({ ...noDev, main: merged, deployed: na }, DONE), 'Merged into main 22 Dec 09:59. Nothing left to do', 'finished', 'good', null],
  ['merged', row({ dev: merged, main: na, deployed: na }, { ...DONE, doneIn: 'dev' }), 'Merged into dev 22 Dec 09:59. Nothing left to do', 'finished', 'good', null],
  ['closed', hub({ pr: c('closed', 'info') }, { state: 'closed' }), 'Pull request #330 was closed without a merge', 'finished', 'none', null],
  ['empty', row({}, { state: 'nocommits' }), 'No commits of its own yet', 'building', 'none', null],
  ['ci-and-local', hub({ ci: ci.red, proof: failed, pushed: behind }, { state: 'red' }), 'CI tests and the local check failed. Next: fix, then push', 'action', 'bad', RED],
  ['ci-red-behind', hub({ ci: ci.red, pushed: behind }, { state: 'red' }), 'CI tests failed 12 h ago. Next: push 3 newer commits', 'action', 'bad', /The newer commits were not tested/],
  ['ci-red-behind', hub({ ci: ci.red, pushed: behindBy(1) }, { state: 'red' }), 'CI tests failed 12 h ago. Next: push 1 newer commit', 'action', 'bad', /not tested/],
  ['ci-red-behind', hub({ ci: ci.red, pushed: behindBy(1200) }, { state: 'red' }), 'CI tests failed 12 h ago. Next: push the newer commits', 'action', 'bad', /not tested/],
  ['ci-red', hub({ ci: ci.red }, { state: 'red' }), 'CI tests failed 12 h ago. Next: open the run and fix it', 'action', 'bad', RED],
  ['changes', hub({ ci: ci.running, review: c('changes', 'bad') }), 'A reviewer asked for changes. Next: make them, then push', 'action', 'stuck', null],
  ['local-failed', row({ proof: failed }), 'Local check failed at step A3. Next: fix, run again', 'action', 'bad', null],
  ['local-failed', row({ proof: c('failed', 'bad', 'failed') }), 'Local check failed. Next: fix, run again', 'action', 'bad', null],
  ['unread', row({ pushed: unread, pr: unread, ci: unread }), 'GitHub was not read. The state is not known', 'building', 'unknown', /since 16:02/],
  ['ci-unread', hub({ ci: unread }), 'The result of the CI tests could not be read', 'building', 'unknown', /since 16:02/],
  ['ci-long', hub({ ci: ci.running }, stuck('CI running 3 h')), 'CI tests running for 3 h. Next: look at the run', 'action', 'stuck', null],
  ['ci-running', hub({ ci: ci.running }), 'CI tests are running. Wait for the result', 'building', 'run', /whole run has ended/],
  ['ci-queued-long', hub({ ci: ci.queued }, stuck('CI queued 3 h')), 'CI tests queued for 3 h. Next: check the runners', 'action', 'stuck', null],
  ['ci-queued', hub({ ci: ci.queued }), 'CI tests wait for a free runner. Nothing to do yet', 'building', 'run', null],
  ['ci-cancelled', hub({ ci: ci.cancelled }), 'CI tests were cancelled 15 h ago. Next: run them again', 'action', 'stuck', 'The desk cannot tell who cancelled it or why.'],
  ['ci-skipped', hub({ ci: ci.skipped }), 'CI tests were skipped. Next: run them', 'action', 'stuck', null],
  ['ready-behind', hub({ ci: ci.green, pushed: behind }), 'CI tests passed. Next: push 3 newer commits', 'action', 'stuck', 'The newer commits were not tested.'],
  ['ready-draft', hub({ ci: ci.green, pr: draft }), 'CI tests passed on draft #330. Next: mark it ready', 'action', 'stuck', null],
  ['ready-review', hub({ ci: ci.green, review: c('waiting', 'none') }), 'CI tests passed. Next: review pull request #330', 'action', 'stuck', /other checks/],
  ['ready-review', hub({ ci: ci.green }), 'CI tests passed. Next: review pull request #330', 'action', 'stuck', /other checks/], // no review yet: never "merge"
  ['ready-review', hub({ ci: ci.green, review: unread }), 'CI tests passed. Next: review pull request #330', 'action', 'stuck', /other checks/],
  ['changes', hub({ ci: ci.green, review: c('changes', 'bad') }), 'CI tests passed. Next: answer the review of #330', 'action', 'stuck', /other checks/],
  ['ready', hub({ ci: ci.green, review: APPROVED }), 'CI tests passed. Next: merge pull request #330', 'action', 'stuck', /other checks/],
  ['pr-no-run', hub(), 'Pull request #330 has no CI run yet. Next: start one', 'action', 'stuck', null],
  ['pr-plain', hub({ ci: na }), 'Pull request #330 is open. Next: review it', 'action', 'stuck', null],
  ['pr-plain', hub({}, { noCi: true }), 'Pull request #330 is open. Next: review it', 'action', 'stuck', null], // the page knows that this project never had a run
  ['pr-plain', hub({ ci: na, review: APPROVED }), 'Pull request #330 is approved. Next: merge it', 'action', 'stuck', /other checks/],
  ['pr-plain', hub({ ci: na, pr: draft }), 'Pull request #330 is a draft. Next: mark it ready', 'action', 'stuck', null],
  ['merge-unread', row({ dev: c('unread', 'unknown', 'unread', 1, 'gh/dev cannot be read'), deployed: live }), 'The desk could not read if this is merged', 'building', 'unknown', /gh\/dev/],
  ['used-unmerged', row({ ...noDev, deployed: live }), 'In use, not in main yet. Next: compare it with main', 'inuse', 'good', /another branch name/],
  ['used-unmerged', row({ deployed: live }), 'In use, not in dev yet. Next: compare it with dev', 'inuse', 'good', /deploy/],
  ['used-unmerged', row({ ...noDev, pr: na, ci: na, pushed: na, deployed: live }), 'In use, not in main yet. Next: compare it with main', 'inuse', 'good', /another branch name/],
  ['moved', row({ pushed, pr: c('merged', 'good', '#330'), ci: na, dev: c('moved', 'run', 'merged +2') }, PR), 'Merged without 2 newer commits. Next: open a pull request', 'building', 'none', null],
  ['moved', row({ pushed, pr: c('merged', 'good', '#330'), ci: na, dev: c('moved', 'run', 'merged +') }, PR), 'Merged without the newer commits. Next: open a pull request', 'building', 'none', null],
  ['main-only', row({ pushed, pr: c('merged', 'good', '#330'), ci: na, main: merged }, PR), 'Merged into main, not in dev yet. Next: merge it into dev', 'action', 'stuck', null],
  ['pr-merged', row({ pushed, pr: c('merged', 'good', '#330'), ci: na }, PR), 'Pull request #330 is merged, the last commit is not in dev', 'building', 'none', null],
  ['pr-elsewhere', row({ pushed, pr: c('stack', 'info', '#330 stack'), ci: na }, PR), 'Pull request #330 went into another branch, not dev', 'building', 'none', null],
  ['closed-newer', row({ pushed: behind, pr: c('closed', 'info', '#330 closed'), ci: na }, PR), 'Pull request #330 was closed, 3 newer commits not pushed', 'building', 'none', /given up/],
  ['closed-newer', row({ pushed, pr: c('closed', 'info', '#330 closed'), ci: na }, PR), 'Pull request #330 was closed, newer commits are not in it', 'building', 'none', /given up/],
  ['quiet', row({ local: c('quiet', 'info') }, { state: 'quiet', movedAt: at(80), ahead: 10 }), 'No change for 3 d. 10 commits, branch not pushed', 'quiet', 'none', /given up/],
  ['quiet', row({ local: c('quiet', 'info'), pushed: na, pr: na, ci: na }, { state: 'quiet', movedAt: at(5), ahead: 1 }), 'No change for 5 h. 1 commit', 'quiet', 'none', /given up/],
  ['unpushed', row({ pushed: behindBy(5) }, stuck('no PR 18 h')), '5 commits not pushed, no pull request. Next: push', 'action', 'stuck', null],
  ['unpushed', row({ pushed: behindBy(5) }), '5 commits not pushed, no pull request. Next: push', 'building', 'none', null],
  ['unpushed', row({ pushed: behindBy(1200), pr: na, ci: na }), 'Newer commits not pushed. Next: push', 'building', 'none', null],
  ['differs', row({ pushed: c('differs', 'info') }), 'Differs from GitHub. Next: compare them', 'building', 'none', /cannot tell which/],
  ['no-pr', row({ pushed }, stuck('no PR 18 h')), 'Pushed, no pull request yet. Next: open one', 'action', 'stuck', null],
  ['no-pr', row({ local: na, pushed }), 'Pushed, no pull request yet. Next: open one', 'building', 'none', null], // only on GitHub: the same sentence is true
  ['local-ok', row({ proof: c('green', 'good') }), 'Local checks passed, not pushed. Next: push', 'building', 'none', null],
  ['local-ok', row({ proof: c('passed', 'good') }, stuck('proved, not pushed 3 h')), 'Local checks passed, not pushed. Next: push', 'action', 'stuck', null],
  ['local-running', row({ proof: c('running', 'run', 'running A3') }), 'The local check is running, at step A3', 'building', 'run', null],
  ['local-stopped', row({ proof: c('unfinished', 'info', 'unfinished', 3, 'local proof stopped at A3 with no result: A1 ok') }), 'Local check stopped at A3, no result. Next: run again', 'building', 'none', null],
  ['building', row({}, { ahead: 67 }), 'Still being built: 67 commits, branch not pushed', 'building', 'none', null],
  ['building', row({}, { ahead: null }), 'Still being built, branch not pushed', 'building', 'none', null],
  ['building', row({ pushed, pr: na, ci: na }), 'Still being built: 5 commits, all pushed', 'building', 'none', null],
];
for (const [i, [id, r, text, group, tone, cannot]] of CASES.entries()) test(`BRN-T37 s1.${i + 1} ${id}: ${text}`, () => {
  const s = sentenceOf(r, NOW); assert.deepEqual({ id: s.id, text: s.text, group: s.group, tone: s.tone }, { id, text, group, tone });
  assert.equal(s.text, s.next ? `${s.state}. Next: ${s.next}` : s.state); assert.ok(s.next === null || s.next.length > 0);
  if (cannot === null) assert.equal(s.cannot, null); else if (typeof cannot === 'string') assert.equal(s.cannot, cannot); else assert.match(s.cannot, cannot);
});

// Beside the name on the circle: the same state, short. Each case of the list above has one.
const SHORT = {
  base: 'Base branch', 'base-behind': 'Base branch, not pushed', 'base-differs': 'Base branch', 'base-unread': 'Base branch', closed: 'Closed, not merged', empty: 'No commits yet', 'ci-and-local': 'CI tests failed 12 h', 'ci-red-behind': 'CI tests failed 12 h', 'ci-red': 'CI tests failed 12 h', changes: 'Changes asked for', 'local-failed': 'Local check failed',
  unread: 'GitHub not read', 'ci-unread': 'CI tests not read', 'ci-long': 'CI tests running 3 h', 'ci-running': 'CI tests running', 'ci-queued-long': 'CI tests queued 3 h', 'ci-queued': 'CI tests queued', 'ci-cancelled': 'CI tests cancelled 15 h', 'ci-skipped': 'CI tests skipped', 'ready-behind': 'Not pushed', 'ready-draft': 'Draft, mark ready', 'ready-review': 'Review needed', ready: 'Ready to merge', 'pr-no-run': 'No CI run yet',
  'merge-unread': 'Merge not read', 'used-unmerged': 'In use, not merged', moved: 'New commits, not merged', 'main-only': 'In main, not in dev', 'pr-merged': 'Pull request merged', 'pr-elsewhere': 'In another branch', 'closed-newer': 'Pull request closed',
  unpushed: 'Not pushed', differs: 'Differs from GitHub', 'no-pr': 'No pull request', 'local-ok': 'Not pushed', 'local-running': 'Local check running', 'local-stopped': 'Local check stopped', building: 'Being built' };
const VARIES = { 'pr-plain': /^Pull request (open|approved|draft)$/, quiet: /^Quiet [35] [hd]$/ };
test('BRN-T37 s7 the short state beside the name: one for each case, at most 24 characters, never another state than the sentence', () => {
  for (const [id, r] of CASES) {
    const s = sentenceOf(r, NOW); const q = P.shortOf(r, NOW); assert.equal(q.id, id); assert.equal(q.tone, s.tone); assert.equal(q.group, s.group);
    if (id.startsWith('merged')) assert.equal(q.text, id === 'merged-use-unread' ? 'Merged, use not known' : s.group === 'landed' ? 'Merged, not deployed' : /22 Dec/.test(s.text) ? 'Merged 22 Dec' : 'Merged', s.text); else if (VARIES[id]) assert.match(q.text, VARIES[id]); else assert.equal(q.text, SHORT[id], id);
    const big = structuredClone(r); if (big.doneAt) big.doneAt = new Date(2025, 11, 22, 9, 59).getTime(); if (big.stuck) big.stuck.word = big.stuck.word.replace(/\d+ [hd]$/, '365 d'); big.movedAt = NOW - 365 * 24 * H; for (const c2 of Object.values(big.cells)) if (c2.at) c2.at = NOW - 365 * 24 * H;
    const long = P.shortOf(big, NOW).text; assert.ok(long.length <= 24, `${id}: ${long.length} ${long}`); assert.doesNotMatch(long, /undefined|null|NaN|Next/);
  }
  const red = (h) => P.shortOf(hub({ ci: { ...ci.red, at: h == null ? null : at(h) } }), NOW).text; assert.deepEqual([red(0), red(0.5), red(49), red(null)], ['CI tests failed', 'CI tests failed 30 m', 'CI tests failed 2 d', 'CI tests failed']);
  const other = P.shortOf(row({ ...noDev, main: merged, deployed: live }, { state: 'merged', doneAt: new Date(2025, 10, 3, 7, 5).getTime() }), NOW); assert.equal(other.text, 'Merged 3 Nov 2025');
  for (const strange of [{}, { cells: null }, { cells: {}, state: 'open' }]) assert.ok(P.shortOf(strange, NOW).text.length > 3);
});

test('BRN-T37 s2 the first rule that fits wins', () => {
  const id = (r) => sentenceOf(r, NOW).id;
  assert.equal(id(hub({ ci: ci.running, deployed: live, dev: na })), 'ci-running', 'in use with a run going: the run comes first');
  assert.equal(id(hub({ ci: ci.green, deployed: live, dev: na })), 'ready-review', 'in use with a green pull request: that one comes first');
  assert.equal(id(hub({ ci: ci.red, deployed: live })), 'ci-red'); assert.equal(id(hub({ ci: ci.red, pushed: behind, review: c('changes', 'bad') })), 'ci-red-behind');
  assert.equal(id(row({ proof: failed, pushed: unread, pr: unread, ci: unread })), 'local-failed', 'known here, also when GitHub is not');
  assert.equal(id(row({ pushed: behind, deployed: live })), 'used-unmerged'); assert.equal(id(hub({ ci: ci.green, dev: merged })), 'ready-review');
  assert.equal(id(row({ local: c('trunk', 'info'), main: c('trunk', 'info'), deployed: live }, { state: 'stuck' })), 'base');
});

test('BRN-T37 s3 no sentence is over 60 characters with the longest values', () => {
  let longest = 0; for (const [id, r] of CASES) {
    const big = structuredClone(r); if (big.pr) big.pr.number = 9999; if (big.ahead != null) big.ahead = 9999; if (big.doneAt) big.doneAt = new Date(2025, 11, 22, 9, 59).getTime(); if (big.stuck) big.stuck.word = big.stuck.word.replace(/\d+ [hd]$/, '365 d'); big.movedAt = NOW - 365 * 24 * H;
    for (const q of Object.values(big.cells)) { q.word = q.word.replace(/^\d+ (unpushed|not pushed)/, '999 $1').replace(/\+\d+$/, '+999').replace(/A3$/, 'A10.b'); q.note = q.note.replace('at A3 ', 'at A10.b '); if (q.at) q.at = NOW - 365 * 24 * H; }
    const { text } = sentenceOf(big, NOW); longest = Math.max(longest, text.length); assert.ok(text.length <= 60, `${id}: ${text.length} ${text}`); assert.doesNotMatch(text, /undefined|null|NaN|\bsha\b|\btip\b/, id); assert.match(text, /^[\x20-\x7e]+$/, id);
  }
  assert.ok(longest > 50, 'the longest values were used');
});

test('BRN-T37 s4 the span: minutes, hours, days, as the page writes it; a time that was not read is left out', () => {
  const say = (h) => { const r = hub({ ci: { ...ci.red, at: h == null ? null : at(h) } }); return sentenceOf(r, NOW).state; };
  assert.deepEqual([say(0), say(0.5), say(47), say(49), say(null)], ['CI tests failed just now', 'CI tests failed 30 m ago', 'CI tests failed 47 h ago', 'CI tests failed 2 d ago', 'CI tests failed']);
});

test('BRN-T37 s5 the rare rows come out of the real stage rules', () => {
  const SHA = 'a'.repeat(40); const repo = { name: 'library', remote: 'gh', github: 'o/library', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], proof: true, deploy: { kind: 'head', from: 'dev' }, concludeAt: 'main' };
  const real = (facts, r = repo) => sentenceOf(rowOf({ branch: 'work/x', local: true, trunk: false, tip: SHA, tipAt: at(9), subject: 's', ahead: 5, onBaseLine: false, inBase: { dev: false, main: false }, fresh: false, remoteSha: SHA, remoteAhead: 0, pr: null, proof: null, live: false, named: [], ...facts }, r, { now: NOW, stuckMs: 2 * H, tickets: [], read: {}, seen: (b, s, k, first) => first }), NOW).id;
  const pr = (state, base, head = SHA) => ({ number: 330, url: 'https://github.com/o/library/pull/330', state, base, head, createdAt: at(9), mergedAt: at(5), closedAt: at(5), updatedAt: at(5), suites: [] }); const dev = { ...repo, concludeAt: null };
  const ends = (facts) => { const x = { branch: 'work/x', local: true, trunk: false, tip: SHA, tipAt: at(9), subject: 's', ahead: 5, onBaseLine: false, inBase: { dev: true, main: false }, remoteSha: SHA, remoteAhead: 0, pr: null, proof: null, named: [], ...facts }; const r = rowOf(x, repo, { now: NOW, stuckMs: 2 * H, tickets: [], read: {}, seen: (b, st, k, first) => first }); assert.equal(r.state, 'merged', 'dev is the end, also with an old concludeAt'); assert.equal(r.stuck, null); return sentenceOf({ ...r, complete: facts.live === true }, NOW).id; }; assert.equal(ends({ live: false }), 'merged-waits'); assert.equal(ends({ live: true }), 'merged-used');
  assert.equal(real({ inBase: { dev: null, main: false } }, dev), 'merge-unread'); assert.equal(real({ pr: pr('merged', 'dev', 'b'.repeat(40)), prAhead: 2 }, dev), 'moved'); assert.equal(real({ pr: pr('merged', 'dev', 'b'.repeat(40)), prAhead: null }, dev), 'pr-merged');
  assert.equal(real({ pr: pr('merged', 'main') }, dev), 'main-only'); assert.equal(real({ pr: pr('merged', 'work/other') }, dev), 'pr-elsewhere'); assert.equal(real({ pr: pr('closed', 'dev', 'b'.repeat(40)) }, dev), 'closed-newer');
  assert.equal(real({ local: false }, dev), 'no-pr'); assert.equal(real({ proof: { kind: 'unfinished', at: at(1), step: 'A3', steps: [] }, remoteSha: null }, dev), 'local-stopped'); assert.equal(real({ inBase: { dev: true, main: false }, live: true }, dev), 'merged-used');
});

test('BRN-T37 s5 a strange row breaks nothing and shows no "undefined"', () => {
  for (const r of [{}, { cells: null }, { cells: {}, state: 'open' }, row({ ci: { s: 'red', tone: 'bad' } }, { state: 'red' }), row({ pushed: { s: 'behind', tone: 'run', word: null } }), row({ pr: { s: 'open', tone: 'good' }, ci: { s: 'green', tone: 'good' } }), row({}, { state: 'merged', doneAt: null }), row({}, { state: 'quiet', movedAt: null, ahead: null })]) { const s = sentenceOf(r, NOW); assert.ok(s.text.length > 5); assert.doesNotMatch(`${s.text} ${s.cannot}`, /undefined|NaN|null \w/); }
});

test('BRN-T37 s6 the contract: groups, steps, stage names, signs; each made-up shape has a sentence in a known group', () => {
  assert.deepEqual(P.GROUPS.map((g) => [g.id, g.label]), [['action', 'Needs action'], ['building', 'Being built'], ['landed', 'Merged, waiting for the deploy'], ['inuse', 'In use, merge still to do'], ['finished', 'Finished'], ['archived', 'Archived only'], ['quiet', 'Quiet'], ['base', 'Base branches']]); /* 2026-12-30 (T-0397, R25): the archive-tag rows have their own closed line */ assert.ok(P.GROUPS.every((g) => g.tip.length > 10)); assert.equal(P.GROUPS[4].tip, 'Merged and in use, or closed'); for (const g of [...P.GROUPS, ...Object.values(P.STEPS)]) assert.doesNotMatch(g.tip, /\bmain\b/);
  assert.deepEqual(P.MILESTONES.map((m) => P.STEPS[m.id].name), ['Build', 'Pull request', 'CI tests', 'Merged', 'In use']); assert.deepEqual(Object.values(P.STAGE_NAMES), ['Commits', 'Local checks', 'Pushed', 'Pull request', 'CI tests', 'Review', 'In dev', 'In use', 'In main']);
  assert.deepEqual(P.KEY_SIGNS.map((k) => k[1]), ['here now', 'passed or finished', 'failed', 'waits for a person']); assert.match(P.KEY_LINES.dial, /One line = one branch/);
  const groups = new Set(P.GROUPS.map((g) => g.id)); for (const [name, r] of [...shapes(), ...Object.entries(NOT_FINISHED())]) { const s = sentenceOf(r, SHAPES_NOW); assert.ok(groups.has(s.group), name); assert.ok(s.text.length <= 60, `${name}: ${s.text}`); assert.equal(s.group === 'finished', Boolean(r.want.done || r.want.closed), `${name}: ${s.text}`); }
});
