// BRN-T70 [sev:high] Dev Desk T-0235: where a branch stands on the turned dial, worked out in one place (dialOf, public/branch-progress.js).
// Owner words (2026-12-24, verbatim): "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev, and then there will be like multiple stages in between in terms of CI, local CI, whatever, right? And whatever iteration happened, we should show it in detail there."
// Owner words (same ask): "once the branch is completed, it should be green" and "forget about 3D. Let's only focus on the radial part for now".
// BRN-T70 s1 every shape of the real rows: its ring, its sign, done or not. s2 the ring agrees with milestonesOf for every branch the desk can make.
// BRN-T70 s3 the place follows the current commit: red CI = the CI band; a push after a green run falls back and says from where; the words beside a name say what is true now, "n failed" only while the newest finished run failed.
// BRN-T70 s4 a band with no run, one that was not read, one that the project has not; a row without runs (an old server) never throws.
// BRN-T70 s5 what the Stages view reads did not change by one character. No git here: the prints are literals, taken from cbcd13b.
// Changed 12-25 (T-0276, lead ruling; owner: "pull request issue ... multiple feature branches ... PR has no CI run"): s5 was there to show that T-0235 left the sentence alone. T-0276 changes sentenceOf ("CI is off" and why, in place of
//   "start one") on purpose: its print is of the source after it; missedOf is back at its print of cbcd13b (rework r1: the row it took had no caller). milestonesOf, shortOf, markerOf and the others keep the prints of cbcd13b. What the two say now: BRN-T88.
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s5 no longer prints the shape words of the third view and has two key lines; these words of 25 December replace the earlier ones on the third view (the owner's line above on it is of 12-24).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as P from '../public/branch-progress.js';
import { everyBranch, NOW as EVERY_NOW, rowFor } from './brn-every.mjs';
import { dialOf as draw, NOT_FINISHED, NOW, SHAPES, spokeOf } from './brn-shapes.mjs';
import { attempts, cellOf, cellsWith, ci, proof, SHA, withRuns } from './brn-turned.mjs';

const at = (row, now = NOW) => { assert.equal(typeof P.dialOf, 'function', 'branch-progress.js has no dialOf'); return P.dialOf(row, now); };
const words = (box, id) => { const n = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === id); return { all: n.querySelectorAll('.brsay').map((x) => x.textContent).join(' ').replace(/\s+/g, ' ').trim(), alarm: n.querySelectorAll('.bralarm').map((x) => ({ text: x.textContent.replace(/\s+/g, ' ').trim(), tone: x.dataset.tone })) }; };
const said = async (row) => words(await draw([row]), row.id);

const WANT = { // shape: ring, sign, done
  local: ['branch', 'dot'], quiet: ['branch', 'dot'], pushedOnly: ['branch', 'stuck'], prOpen: ['branch', 'stuck'], running: ['ci', 'run'], green: ['ci', 'stuck'], red: ['ci', 'bad'], mergedLive: ['live', 'check', true], mergedNoPr: ['live', 'check', true], mergedNotLive: ['merged', 'dot'], redAfter: ['live', 'check', true],
  liveNotMerged: ['branch', 'dot'], livePrOpen: ['ci', 'stuck'], shelfMerged: ['live', 'check', true], lampMerged: ['live', 'check', true], unread: ['branch', 'dot'], mergeInto: ['branch', 'dot'], bare: ['branch', 'dot'],
};
for (const [name, [ring, sign, done = false]] of Object.entries(WANT)) test(`BRN-T70 s1 ${name}: ring ${ring}, sign ${sign}${done ? ', done' : ''}`, () => { const d = at(SHAPES()[name]); assert.deepEqual([d.ring, d.sign, Boolean(d.done), d.fellBack ?? null], [ring, sign, done, null]); });
test('BRN-T70 s1 commits after a merge, or in use before the merge: not at Merged and not in the centre', () => { for (const [name, r] of Object.entries(NOT_FINISHED())) { const d = at(r); assert.equal(d.ring, 'branch', name); assert.ok(!d.done, name); } });
test('BRN-T70 s1 merged and not deployed waits on the ring before the centre and is not done, whatever its runs say', () => { const d = at(withRuns('mergedNotLive', { proof: [proof(1, 'passed')], ci: attempts(['failed', 'passed']) })); assert.deepEqual([d.ring, Boolean(d.done)], ['merged', false]); });
test('BRN-T70 s1 the gate mark: a pull request, else pushed, else nothing', () => { const s = SHAPES(); assert.equal(at(s.prOpen).gate, 'pr'); assert.equal(at(s.red).gate, 'pr'); assert.equal(at(s.pushedOnly).gate, 'pushed'); assert.equal(at(s.local).gate, null); });

test('BRN-T70 s2 every branch the desk can make: build and pull request = branch or proof, CI = ci, merged = merged, complete = the centre', () => {
  const RING = { build: ['branch', 'proof'], pr: ['branch', 'proof'], ci: ['ci'], merged: ['merged'], live: ['live'] }; const REACHED = ['good', 'run', 'bad', 'info']; const faults = new Map(); let n = 0; const met = new Set();
  for (const [project, facts, repo, read] of everyBranch()) {
    const row = { ...rowFor(facts, repo, read), repo: project }; if (project === 'NO_CI' || project === 'LAMP') row.noCi = true; const m = P.milestonesOf(row, EVERY_NOW); if (m.trunk || m.closed) continue; n++;
    // A review that is there while no CI run is: the plan names two rules that do not agree, so nothing is asked of it here (reported to the lead).
    if (m.id === 'ci' && !REACHED.includes(row.cells.ci?.tone)) continue;
    const d = at(row, EVERY_NOW); met.add(`${m.id} ${d.ring}`); const want = m.done ? ['live'] : RING[m.id]; if (!want.includes(d.ring) || Boolean(d.done) !== m.done || (m.done && d.sign !== 'check')) { const key = `${m.id} at ${d.ring}, ${d.sign}`; if (!faults.has(key)) faults.set(key, `${key}: ${Object.entries(row.cells).map(([k, c]) => `${k} ${c.s}`).join(', ')}`); }
  }
  assert.ok(n > 50_000, `${n} branches`); assert.deepEqual([...faults.values()].slice(0, 8), []); for (const k of ['build branch', 'build proof', 'pr branch', 'pr proof', 'ci ci', 'merged merged', 'live live']) assert.ok(met.has(k), `${k} was never met`);
});

const CELL = { green: cellOf('green', 'good'), red: cellOf('red', 'bad'), running: cellOf('running', 'run'), none: cellOf('none', 'info', 'no run') };
const inCi = (results, cell, more) => cellsWith(withRuns('red', { proof: [proof(1, 'passed')], ci: attempts(results) }, { ...more }), { proof: cellOf('green', 'good'), pushed: cellOf('pushed', 'good'), ci: cell });
test('BRN-T70 s3 a red run on the current commit stands in the CI band with the red sign, and is counted', () => {
  const d = at(inCi(['failed', 'failed'], CELL.red)); assert.deepEqual([d.ring, d.sign, d.failed, d.total], ['ci', 'bad', { proof: 0, ci: 2 }, { proof: 1, ci: 2 }]); assert.equal(d.rings.ci.state, 'here'); assert.equal(d.rings.proof.state, 'passed'); assert.deepEqual(d.rings.ci.ticks.map((t) => t.key), ['ci:70000000001:1', 'ci:70000000001:2'], 'the oldest first'); assert.equal(d.fellBack, null);
});
test('BRN-T70 s3 the sign is that of the newest run of the commit, not of the worst', () => {
  assert.equal(at(inCi(['failed', 'failed', 'running'], CELL.running)).sign, 'run'); assert.notEqual(at(inCi(['failed', 'passed'], CELL.green)).sign, 'bad'); const p = (...r) => at(withRuns('local', { proof: r.map((x, i) => proof(i + 1, x)) }));
  assert.deepEqual([p('failed').ring, p('failed').sign], ['proof', 'bad']); assert.deepEqual([p('failed', 'passed').ring, p('failed', 'passed').sign], ['proof', 'check']); assert.deepEqual([p('passed', 'running').ring, p('passed', 'running').sign], ['proof', 'run']); assert.equal(p('passed').rings.ci.state, 'ahead');
});
// Lead ruling (12-24): the circle and Stages agree. A run that takes too long asks a person to look at it, so its sign is amber, not that of a run that goes on.
test('BRN-T70 s3 a CI run that takes too long, or waits too long for a runner, has the amber sign, as its sentence asks for a person; a young one the sign of a run', async () => {
  const long = (cell, word) => ({ ...inCi(['failed', 'running'], cell), state: 'stuck', stuck: { stage: 'ci', since: NOW - 5 * 3600_000, word } }); for (const [row, id] of [[long(CELL.running, 'CI running 5 h'), 'ci-long'], [long(cellOf('queued', 'run'), 'CI queued 5 h'), 'ci-queued-long']]) {
    const s = P.sentenceOf(row, NOW); assert.deepEqual([s.id, s.group, s.tone], [id, 'action', 'stuck'], 'the case is what it says'); const d = at(row); assert.deepEqual([d.ring, d.sign], ['ci', 'stuck'], id); assert.equal(P.milestonesOf(row, NOW).sign, 'stuck', 'as in Stages'); const box = await draw([row]); assert.equal(spokeOf(box, row.id).querySelectorAll('[data-now]')[0].dataset.g, 'stuck', `${id}: the marker`);
  }
  const young = inCi(['failed', 'running'], CELL.running); assert.equal(P.sentenceOf(young, NOW).group, 'building'); assert.equal(at(young).sign, 'run');
});
test('BRN-T70 s3 a proof run alone puts the branch on Local proof, a CI run of the commit puts it on CI, also when the cells were not read yet', () => {
  assert.equal(at(withRuns('local', { proof: [proof(1, 'partial')] })).ring, 'proof'); assert.equal(at(withRuns('prOpen', { ci: [ci(1, 'running')] })).ring, 'ci'); assert.equal(at(withRuns('prOpen', {})).ring, 'branch');
});
const pushed = (old, more = {}) => cellsWith(withRuns('prOpen', { proof: old.filter((r) => r.kind === 'proof'), ci: old.filter((r) => r.kind === 'ci') }, more), { ci: cellOf('none', 'none', 'no run'), proof: cellOf('older', 'info', 'older sha') });
const older = { sha8: SHA.old };
test('BRN-T70 s3 a push after a green CI run: the place is that of the new commit, and it says where it fell back from', () => {
  const d = at(pushed([ci(1, 'passed', older)])); assert.equal(d.ring, 'branch'); assert.deepEqual(d.fellBack, { from: 'ci', sha8: SHA.old }); assert.deepEqual([d.failed.ci, d.total.ci], [0, 0], 'runs of the commit before do not count'); assert.equal(d.rings.ci.ticks.length, 1, 'its old tick is still there');
  const both = at(pushed([proof(1, 'passed', older), ci(1, 'passed', older)])); assert.deepEqual(both.fellBack, { from: 'ci', sha8: SHA.old }, 'the band furthest in'); const p = at(pushed([proof(1, 'passed', older), ci(1, 'failed', older)])); assert.deepEqual(p.fellBack, { from: 'proof', sha8: SHA.old }, 'a failed run is nothing to fall back from');
});
test('BRN-T70 s3 no fall back: only failed runs before; the new commit is as far; the branch is merged', () => {
  assert.equal(at(pushed([ci(1, 'failed', older)])).fellBack, null); const far = cellsWith(withRuns('red', { ci: [ci(1, 'passed', { ...older, id: 70000000000 }), ci(1, 'failed')] }), { ci: CELL.red }); assert.deepEqual([at(far).ring, at(far).fellBack], ['ci', null]); assert.equal(at(withRuns('mergedNotLive', { ci: [ci(1, 'passed', older)] })).fellBack, null);
  const some = at(cellsWith(withRuns('prOpen', { proof: [proof(1, 'passed')], ci: [ci(1, 'passed', older)] }), { ci: cellOf('none', 'none', 'no run'), proof: cellOf('green', 'good') })); assert.deepEqual([some.ring, some.fellBack], ['proof', { from: 'ci', sha8: SHA.old }]);
});
test('BRN-T70 s3 the fixed words beside a name: "new commit, not proven", and only when it fell back', async () => {
  assert.match((await said(pushed([ci(1, 'passed', older)]))).all, /new commit, not proven/); assert.doesNotMatch((await said(pushed([ci(1, 'failed', older)]))).all, /not proven/); assert.doesNotMatch((await said(inCi(['passed'], CELL.green))).all, /not proven/);
});
test('BRN-T70 s3 beside the name "2 failed" as an alarm while the newest finished run of this commit failed', async () => {
  for (const [what, results, cell] of [['two red ones', ['failed', 'failed'], CELL.red], ['two red ones and one that runs', ['failed', 'failed', 'running'], CELL.running]]) { const w = await said(inCi(results, cell)); assert.ok(w.alarm.some((q) => /\b2 failed\b/.test(q.text) && q.tone === 'bad'), `${what}: ${JSON.stringify(w)}`); }
  const p = await said(withRuns('local', { proof: [proof(1, 'failed')] })); assert.ok(p.alarm.some((q) => /\b1 failed\b/.test(q.text)), JSON.stringify(p));
});
test('BRN-T70 s3 after a green run on the same commit the words are those of a passed run; the red ones are still counted for the card and the list', async () => {
  const mixed = inCi(['failed', 'failed', 'passed'], CELL.green); const clean = inCi(['passed'], CELL.green); const [a, b] = [await said(mixed), await said(clean)]; assert.deepEqual(a, b); assert.doesNotMatch(a.all, /failed/); assert.deepEqual([at(mixed).failed.ci, at(mixed).total.ci], [2, 3]);
  const p = (...r) => cellsWith(withRuns('local', { proof: r.map((x, i) => proof(i + 1, x)) }), { proof: cellOf('green', 'good') }); assert.deepEqual(await said(p('failed', 'passed')), await said(p('passed')));
});
test('BRN-T70 s3 runs of another ring or of an older commit say nothing beside the name', async () => {
  const row = cellsWith(withRuns('red', { proof: [proof(1, 'failed')], ci: [ci(1, 'passed')] }), { ci: CELL.green, pushed: cellOf('pushed', 'good') }); assert.doesNotMatch((await said(row)).all, /failed/, 'the proof failed, CI passed, it stands at CI'); assert.doesNotMatch((await said(pushed([ci(1, 'failed', older), ci(2, 'failed', older)]))).all, /\d failed/, 'the runs of the commit before');
});

test('BRN-T70 s4 a passed band without a run, one that was not read, one that is not there', () => {
  const base = withRuns('red', { ci: attempts(['failed']) }); const d = (own, more = {}) => at({ ...cellsWith(base, own), ...more }).rings; assert.equal(d({ proof: cellOf('none', 'none') }).proof.state, 'norun'); assert.equal(d({ proof: cellOf('unread', 'unknown') }).proof.state, 'unread'); assert.equal(d({ proof: { s: 'na', word: '-', tone: 'na', at: null, note: '' } }).proof.state, 'na');
  assert.equal(at({ ...SHAPES().local, noCi: true }).rings.ci.state, 'na'); assert.equal(at(SHAPES().local).rings.ci.state, 'ahead'); assert.equal(at(SHAPES().unread).rings.ci.state, 'unread'); assert.equal(at(withRuns('mergedNotLive', {})).rings.proof.state, 'norun', 'merged without a proof that anybody found');
  const na = at(SHAPES().shelfMerged).rings; assert.equal(na.proof.state, 'na', 'shelf has no local proof'); for (const [, r] of Object.entries(SHAPES())) { const q = at(r); if (q.ring == null) continue; for (const k of ['proof', 'ci']) if (!q.rings[k].ticks.length && !['good', 'run', 'bad', 'info'].includes(r.cells[k].tone)) assert.notEqual(q.rings[k].state, 'passed', `${r.branch} ${k}: passed, but no run and no cell says so`); }
});
test('BRN-T70 s4 no runs, half of the runs, runs of nothing: rings with no ticks, never an error', () => {
  for (const runs of [undefined, null, {}, { proof: [] }, { ci: null, proof: null }, { proof: [], ci: [], more: null, moreBad: null, known: null }]) for (const [name, r] of Object.entries(SHAPES())) { const d = at({ ...r, runs }); if (d.ring == null) continue; assert.deepEqual([d.rings.proof.ticks, d.rings.ci.ticks], [[], []], name); assert.deepEqual([d.failed, d.total], [{ proof: 0, ci: 0 }, { proof: 0, ci: 0 }], name); assert.equal(d.ring, at(r).ring, name); }
  assert.doesNotThrow(() => at(SHAPES().local, undefined)); const row = withRuns('red', { ci: attempts(['failed', 'passed']) }); const before = JSON.stringify(row); at(row); assert.equal(JSON.stringify(row), before, 'the row is only read');
});

// ---- what Stages reads ----
const print = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16);
// Delta 2026-12-30 (T-0397, D19 "see the last 7 days branches"): new prints for sentenceOf, shortOf, GROUPS only (GROUPS again 2026-12-31, T-0402, D21: Finished and Archived only stand last): a deleted or archived branch has its own words and group (R17, R18, R25)
const CODE = { milestonesOf: '7f69d8ecf04ac6f6', clubbed: 'dbdb9052808c8f3b', sentenceOf: '353b6f4fc5e4d048', shortOf: '45ec6b194dc94904', markerOf: '7fcd116a7621427b', pointsOf: 'f90ebb18bf07581a', missedOf: '4cfa5205981db0c6', isComplete: '2fb769727a9285b3', stagesOf: '0cb0740b54aa2d0e', signOf: '01df1a09047a0c35' };
const LISTS = { STEPS: '03aca7beb9fd2c3a', STAGE_NAMES: 'cf0e0a7004988abf', KEY_SIGNS: 'b07c80bdb076a61e', GROUPS: 'c6bbf1c549b0252d', MILESTONES: 'cce8933315a70517' };
test('BRN-T70 s5 the sentence, the milestones, the marker and the names of the steps are the same text as before', () => { for (const [k, v] of Object.entries(CODE)) assert.equal(print(P[k].toString()), v, k); for (const [k, v] of Object.entries(LISTS)) assert.equal(print(JSON.stringify(P[k])), v, k); });
test('BRN-T70 s5 the key lines: only that of the dial is new', () => assert.deepEqual({ ...P.KEY_LINES }, { dial: 'One line = one branch. It starts at the rim and moves in. The centre = deployed.', stages: 'One row = one branch. Further right = further along.' }));
test('BRN-T70 s5 runs in a row change no word, no step and no marker of the Stages view', () => { for (const [name, r] of Object.entries(SHAPES())) { const q = { ...r, runs: withRuns('local', { proof: [proof(1, 'failed')], ci: attempts(['failed', 'passed']) }).runs }; for (const f of ['milestonesOf', 'sentenceOf', 'markerOf', 'shortOf']) assert.deepEqual(P[f](q, NOW), P[f](r, NOW), `${name} ${f}`); } });
