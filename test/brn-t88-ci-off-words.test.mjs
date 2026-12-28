// BRN-T88 [sev:med] Dev Desk T-0276: what the Branches page says and draws when the CI of a project cannot run (public/branch-progress.js, branch-dial.js, branch-legend.js, branch-detail.js).
// Owner words (2026-12-25, verbatim): "pull request issue ... multiple feature branches ... PR has no CI run"
// BRN-T88 s1 the sentence: "<pull>: CI is off, <reason>", the fix under it, in "Being built"; never "start one" or "run them again" (A3, A4).
// BRN-T88 s2 the local check of this commit beside it: passed = green, none = grey. Failed (lead ruling 25 Dec): its own sentence wins, in "Needs action", with "CI is off" as the note behind it.
// BRN-T88 s3 the dial: the CI ring of such a branch is "off", the branch does not stand on it; a row without ciOff is as before (ahead, norun).
// BRN-T88 s4 the mark "CI off": its word in the legend, a ring with a level bar and not the diagonal of "no run found", the tip says the reason.
// BRN-T88 s5 the window: the fact "CI tests" and the box of the runs say the reason; an earlier run keeps its link (A4).
// BRN-T88 s6 A7 no date is written in the code for these words: the day comes from GitHub, the remark from the config.
// BRN-T88 s7 (browser run, BRN-T89 s5) a project that never had a run and whose CI is off HAS a CI step: ciOff wins over noCi in ciLess, the ring and the dial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dialOf as drawnDial, H, NOW, SHAPES, STAGES } from './brn-shapes.mjs';
import { marksOf } from './brn-turned.mjs';
import { makeDocument } from './fake-dom.mjs';
import * as P from '../public/branch-progress.js';
import { runMark, SHAPE_WORDS } from '../public/branch-legend.js';
import { drawDetail } from '../public/branch-detail.js';

const plain = (n) => n.textContent.replace(/[\s​]+/g, ' ').trim(); const RUN = 'https://github.com/acme/loans/actions/runs/7';
// row.ciOff as the desk sends it (BRN-T87): why, reason, fix, note, local.
const WORKFLOW = { why: 'workflow', reason: 'test disabled by hand since 25 Dec', fix: 'turn CI on', note: 'CI off: test disabled by hand since 25 Dec', local: null };
const NO_RUNNER = { why: 'no-runner', reason: 'no runner', fix: 'connect a runner', note: 'CI off: no runner (hosted disabled 12-25)', local: null };
const OFFLINE = { why: 'runner-offline', reason: 'runner offline', fix: 'start a runner', note: 'CI off: runner offline', local: null };
const cell = (s, tone, word = s, more = {}) => ({ s, tone, word, at: NOW - 3 * H, note: '', ...more });
const proofOf = { passed: cell('passed', 'good'), failed: cell('failed', 'bad', 'failed A7a'), null: undefined };
// An open pull request #320 of the made-up project "library", pushed, no run. ci: the cell of GitHub CI; local: the result of the local check.
function offRow(off, { ci = null, local = null, more = {} } = {}) {
  const r = SHAPES().prOpen; const ciOff = off && { ...off, local }; const tail = local ? `; local check ${local}` : '';
  r.cells.ci = ci ? { ...ci, note: `${ci.note}${off ? `; ${off.note}` : ''}${tail}` } : off ? { s: 'off', word: 'CI off', tone: 'none', at: null, note: `${off.note}${tail}` } : { s: 'none', word: 'no run', tone: 'none', at: null, note: 'no CI run for this sha' };
  if (proofOf[local]) r.cells.proof = structuredClone(proofOf[local]); return { ...r, ...(ciOff ? { ciOff } : {}), ...more };
}
const CANCELLED = () => cell('cancelled', 'info', 'cancelled', { note: 'test run 7 cancelled', url: RUN });
const NEVER = /start one|run them again|run them\b|no CI run|No CI run/;

test('BRN-T88 s1 the sentence names the pull request, says that CI is off and why, and the fix stands under it', () => {
  for (const [off, id] of [[WORKFLOW, 'ci-off'], [NO_RUNNER, 'ci-off-runner'], [OFFLINE, 'ci-off-runner']]) {
    const s = P.sentenceOf(offRow(off), NOW); assert.equal(s.id, id, off.why); assert.equal(s.state, `Pull request #320: CI is off, ${off.reason}`, off.why); assert.equal(s.do, off.fix, off.why); assert.ok(s.do.length <= 17, s.do);
    assert.deepEqual([s.group, s.tone], ['building', 'none'], off.why); assert.ok(s.text.startsWith(s.state), s.text); assert.doesNotMatch(s.text, NEVER); assert.notEqual(s.id, 'pr-no-run');
    assert.equal(P.shortOf(offRow(off), NOW).text, 'CI off', off.why); const k = P.markerOf(offRow(off), NOW); assert.notEqual(k.sign, 'stuck', 'no triangle: nobody is asked'); assert.equal(k.word, null);
  }
  const draft = offRow(WORKFLOW); draft.cells.pr = cell('draft', 'info', '#320 draft'); assert.equal(P.sentenceOf(draft, NOW).id, 'ci-off', 'a draft too');
});
test('BRN-T88 s1 A3 it is never "Needs action", also when the desk counted the branch as waiting before', () => {
  for (const off of [WORKFLOW, NO_RUNNER, OFFLINE]) for (const state of ['open', 'stuck']) { const r = offRow(off, { more: { state, stuck: state === 'stuck' ? { stage: 'pr', since: NOW - 5 * H, word: 'no CI 5 h' } : null } }); assert.equal(P.sentenceOf(r, NOW).group, 'building', `${off.why} ${state}`); assert.notEqual(P.milestonesOf(r, NOW).sign, 'stuck', `${off.why} ${state}`); }
});
test('BRN-T88 s1 A4 an earlier cancelled or skipped run: not "run them again", the same sentence', () => {
  for (const ci of [CANCELLED(), cell('skipped', 'info', 'skipped', { note: 'test run 7 skipped' })]) { const s = P.sentenceOf(offRow(WORKFLOW, { ci }), NOW); assert.equal(s.id, 'ci-off', ci.s); assert.equal(s.do, 'turn CI on', ci.s); assert.doesNotMatch(s.text, NEVER, ci.s); assert.equal(s.group, 'building', ci.s); }
});
test('BRN-T88 s1 a row without ciOff says what it said: "start one" where a run can start, "run them again" after a cancelled one', () => {
  const none = P.sentenceOf(offRow(null), NOW); assert.deepEqual([none.id, none.next, none.do, none.group], ['pr-no-run', 'start one', 'start tests', 'action']);
  const cut = P.sentenceOf(offRow(null, { ci: CANCELLED() }), NOW); assert.deepEqual([cut.id, cut.next, cut.do], ['ci-cancelled', 'run them again', 'run again']);
  for (const [name, r] of Object.entries(SHAPES())) { const s = P.sentenceOf(r, NOW); assert.doesNotMatch(s.id, /^ci-off/, name); assert.doesNotMatch(s.text, /CI is off/, name); }
  const noPr = { ...SHAPES().pushedOnly, ciOff: { ...WORKFLOW } }; assert.equal(P.sentenceOf(noPr, NOW).id, P.sentenceOf(SHAPES().pushedOnly, NOW).id, 'no pull request: its own sentence');
});
test('BRN-T88 s1 C7 a complete branch that jumped over CI says "no run" as before: missedOf takes no row (rework r1)', () => {
  // Rework r1: no view hands the row to missedOf, so it takes none: a complete branch says "no run" as before.
  const item = { stage: 'ci', real: 'skipped' }; assert.equal(P.missedOf(item), 'no run'); assert.equal(P.missedOf.length, 1); assert.equal(P.missedOf(item, offRow(WORKFLOW)), 'no run');
  assert.equal(P.missedOf({ stage: 'pr', real: 'skipped' }), 'no pull request'); assert.equal(P.missedOf({ stage: 'ci', real: 'unread' }), 'not read'); assert.equal(P.missedOf({ stage: 'ci', real: 'reached' }), null);
});

test('BRN-T88 s2 the local check of this commit passed: green, and the sentence says it', () => {
  for (const off of [WORKFLOW, NO_RUNNER]) { const s = P.sentenceOf(offRow(off, { local: 'passed' }), NOW); assert.equal(s.tone, 'good', off.why); assert.equal(s.state, `Pull request #320: CI is off, ${off.reason}. Local check passed`, off.why); assert.deepEqual([s.group, s.do], ['building', off.fix]); assert.equal(P.signOf(s), 'good'); }
  const none = P.sentenceOf(offRow(NO_RUNNER), NOW); assert.equal(none.tone, 'none'); assert.doesNotMatch(none.text, /Local check/);
});
test('BRN-T88 s2 the local check failed: red, and the sentence says it', () => {
  const said = offRow(NO_RUNNER, { local: 'failed' }); said.cells.proof = cell('older', 'info', 'older sha'); // the words of the sentence of CI itself
  const s = P.sentenceOf(said, NOW); assert.equal(s.id, 'ci-off-runner'); assert.equal(s.tone, 'bad'); assert.equal(s.state, 'Pull request #320: CI is off, no runner. Local check failed'); assert.equal(s.group, 'building');
});
test('BRN-T88 s2 lead ruling 25 Dec: a failed local check of this commit wins: its own sentence in "Needs action", and "CI is off" stands behind it as the note', () => {
  const row = offRow(NO_RUNNER, { local: 'failed' }); const real = P.sentenceOf(row, NOW); assert.deepEqual([real.id, real.tone, real.group, real.next, real.do], ['local-failed', 'bad', 'action', 'fix, run again', 'fix, run again']); assert.equal(real.state, 'Local check failed at step A7a');
  assert.equal(real.cannot, NO_RUNNER.note, 'the reason CI is off is the note behind it'); assert.doesNotMatch(real.text, NEVER); assert.equal(P.milestonesOf(row, NOW).sign, 'bad');
  const { ciOff, ...before } = row; assert.equal(P.sentenceOf(before, NOW).cannot, null, 'without ciOff: as before'); assert.deepEqual({ ...P.sentenceOf(before, NOW), cannot: real.cannot }, real, 'only the note is new');
});

const EMPTY_RUNS = () => ({ proof: [], ci: [], more: { proof: 0, ci: 0 }, moreBad: { proof: 0, ci: 0 }, known: { proof: 'files', ci: 'kept' } });
test('BRN-T88 s3 the CI ring is "off", the branch stands before it, and CI is not reached', () => {
  for (const [name, r, ring] of [['no local check', offRow(WORKFLOW), 'branch'], ['local check passed', offRow(NO_RUNNER, { local: 'passed' }), 'proof'], ['with runs in the row', offRow(OFFLINE, { more: { runs: EMPTY_RUNS() } }), 'branch']]) {
    const d = P.dialOf(r, NOW); assert.equal(d.rings.ci.state, 'off', name); assert.equal(d.ring, ring, name); assert.notEqual(d.ring, 'ci', name);
    const m = P.milestonesOf(r, NOW); const ci = m.list.find((x) => x.id === 'ci'); assert.ok(ci, name); assert.notEqual(ci.real, 'reached', name); assert.equal(ci.state, 'ahead', name); assert.notEqual(m.id, 'ci', name); assert.equal(m.truth.ci, 'ahead', name);
  }
  const cut = P.dialOf(offRow(WORKFLOW, { ci: CANCELLED() }), NOW); assert.deepEqual([cut.ring, cut.rings.ci.state], ['ci', 'here'], 'A4: the cancelled run was there, the branch stands on it');
});
test('BRN-T88 s3 a row without ciOff keeps its ring state: ahead, no run found, and no shape of before is "off"', () => {
  assert.equal(P.dialOf(offRow(null), NOW).rings.ci.state, 'ahead'); assert.equal(P.dialOf(offRow(null, { local: 'passed' }), NOW).rings.ci.state, 'ahead');
  const merged = { ...SHAPES().mergedNotLive, runs: EMPTY_RUNS() }; assert.equal(P.dialOf(merged, NOW).rings.ci.state, 'norun'); assert.equal(P.dialOf({ ...merged, ciOff: { ...WORKFLOW } }, NOW).rings.proof.state, P.dialOf(merged, NOW).rings.proof.state, 'only the ring of CI');
  for (const [name, r] of Object.entries(SHAPES())) for (const id of ['proof', 'ci']) assert.notEqual(P.dialOf(r, NOW).rings[id].state, 'off', `${name} ${id}`);
  assert.notEqual(P.dialOf(offRow(WORKFLOW), NOW).rings.proof.state, 'off', 'the local check is never "off"');
});

const drawn = (n) => n.querySelectorAll('path').map((p) => p.getAttribute('d')); const LEVEL = /^M(-?[\d.]+) 0L(-?[\d.]+) 0$/;
test('BRN-T88 s4 the legend: "CI off", a mark of its own: a ring and a level bar, not the diagonal of "no run found"', () => {
  assert.equal(SHAPE_WORDS.off, 'CI off'); assert.equal(SHAPE_WORDS.norun, 'no run found'); const document = makeDocument(); const off = runMark(document, 'off'); const norun = runMark(document, 'norun');
  assert.equal(off.dataset.mark, 'off', 'not the "?" of an unknown shape'); assert.equal(off.querySelectorAll('circle').length, 1); assert.equal(drawn(off).length, 1); assert.match(drawn(off)[0], LEVEL); assert.doesNotMatch(drawn(norun)[0], LEVEL); assert.notDeepEqual(drawn(off), drawn(norun));
  assert.equal(off.querySelectorAll('text').length, 0);
});
test('BRN-T88 s4 on the dial: the mark stands on the ring of GitHub CI, has its shape, and its tip says the reason and the local check', async () => {
  for (const [off, local] of [[WORKFLOW, null], [NO_RUNNER, 'passed'], [OFFLINE, 'failed']]) {
    const r = offRow(off, { local }); if (local === 'failed') r.cells.proof = cell('older', 'info', 'older sha'); const box = await drawnDial([r]); const marks = marksOf(box, r.id).filter((p) => p.shape === 'off'); assert.equal(marks.length, 1, off.why); const [m] = marks;
    assert.equal(m.band, 'ci', off.why); assert.equal(m.title, `GitHub CI: ${off.note}${local ? `; local check ${local}` : ''}`, off.why); assert.doesNotMatch(m.title, /no run found|\?/);
    assert.match(drawn(m.n).find((d) => LEVEL.test(d)) ?? '', LEVEL, 'a level bar'); assert.equal(m.n.querySelectorAll('circle').length >= 1, true); assert.equal(m.n.querySelectorAll('text').length, 0, 'no "?"');
  }
  const none = offRow(null); assert.equal(marksOf(await drawnDial([none]), none.id).filter((p) => p.shape === 'off').length, 0, 'a row without ciOff has no such mark');
  const cut = offRow(WORKFLOW, { ci: CANCELLED() }); const tips = marksOf(await drawnDial([cut]), cut.id).map((p) => p.title).join(' | '); assert.match(tips, /CI is off, test disabled by hand since 25 Dec/, 'A4: the branch stands at its cancelled run, and the marker says the reason'); assert.doesNotMatch(tips, /run them again|no run found: CI|GitHub CI: no run found/);
});

function windowOf(t, row, opts = {}) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; });
  const d = drawDetail(row, { document, win: { setTimeout, clearTimeout }, repo: row.repo, stages: STAGES, now: NOW, shots: false, ...opts }); document.body.append(d.el); t.after(() => d.destroy());
  const fact = (name) => d.el.querySelectorAll('.bdfact').find((f) => plain(f.querySelector('.bdkey')) === name); return { d, fact, runs: () => d.el.querySelector('.bdruns') };
}
test('BRN-T88 s5 the window: the fact "CI tests" says the reason and the local check, not "No CI run"', (t) => {
  for (const [off, local] of [[WORKFLOW, null], [NO_RUNNER, 'passed'], [OFFLINE, null]]) { const f = windowOf(t, offRow(off, { local })).fact('CI tests'); assert.ok(f, 'the fact is there'); assert.equal(plain(f), `CI tests${off.note}${local ? `; local check ${local}` : ''}`, off.why); assert.equal(f.querySelectorAll('a').length, 0); }
  assert.equal(plain(windowOf(t, offRow(null)).fact('CI tests')), 'CI testsNo CI run', 'a row without ciOff: as before');
});
test('BRN-T88 s5 A4 an earlier run keeps its link, and the reason follows it', (t) => {
  const f = windowOf(t, offRow(WORKFLOW, { ci: CANCELLED() })).fact('CI tests'); const links = f.querySelectorAll('a'); assert.equal(links.length, 1); assert.equal(links[0].getAttribute('href'), RUN); assert.match(plain(links[0]), /^cancelled, open the run$/);
  const text = plain(f); assert.ok(text.indexOf('open the run') < text.indexOf(WORKFLOW.note) && text.includes(WORKFLOW.note), text);
  const plainRow = windowOf(t, offRow(null, { ci: CANCELLED() })).fact('CI tests'); assert.equal(plain(plainRow), 'CI testscancelled, open the run', 'without ciOff: the link alone');
});
test('BRN-T88 s5 the box of the runs of GitHub CI says the reason in place of "no run found"; the box of the local check keeps its words', (t) => {
  const row = offRow(NO_RUNNER, { local: 'passed', more: { runs: EMPTY_RUNS() } }); const ci = windowOf(t, row, { run: { band: 'ci', key: null } }).runs(); assert.equal(ci.hidden, false); assert.ok(plain(ci).includes(`${NO_RUNNER.note}; local check passed`), plain(ci)); assert.doesNotMatch(plain(ci), /no run found/);
  const proof = windowOf(t, row, { run: { band: 'proof', key: null } }).runs(); assert.match(plain(proof), /no run found/); assert.doesNotMatch(plain(proof), /CI off/);
  const before = windowOf(t, offRow(null, { more: { runs: EMPTY_RUNS() } }), { run: { band: 'ci', key: null } }).runs(); assert.match(plain(before), /no run found/, 'a row without ciOff: as before');
});

// The code without its comments: a change note carries its date, the words on the screen must not.
const codeOf = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1'));
const DATED = /12-25|2026-|hosted disabled/; const OURS = /CI off|CI is off|ciOff|ci-off|ciOffNote|ciOffWords|no runner|disabled by hand|disabled for inactivity/;
test('BRN-T88 s6 A7 no date and no remark of the config is written in the code that says "CI off"', () => {
  let seen = 0; for (const l of codeOf('src/branch-ci-state.mjs')) { assert.doesNotMatch(l, DATED, 'src/branch-ci-state.mjs'); seen += 1; } assert.ok(seen > 20, 'the file is there');
  for (const file of ['src/branch-stages.mjs', 'src/branches.mjs', 'public/branch-progress.js', 'public/branch-dial.js', 'public/branch-legend.js', 'public/branch-detail.js']) {
    const mine = codeOf(file).filter((l) => OURS.test(l)); assert.ok(mine.length > 0, `${file} has the words`); for (const l of mine) assert.doesNotMatch(l, DATED, `${file}: ${l.trim().slice(0, 120)}`);
  }
  assert.match('note: `CI off: no runner (hosted disabled 12-25)`', DATED, 'the search finds such a line');
});
test('BRN-T88 s7 no run ever and CI off: the project is not "without CI", the ring is "off" and the dial draws the mark with its reason', async () => {
  const bare = { ...NO_RUNNER, note: 'CI off: no runner' }; const r = offRow(bare); assert.equal(P.ciLess([r]), false, 'a project whose CI is off has CI'); assert.equal(P.ciLess([offRow(null)]), true, 'without ciOff as before');
  const handed = { ...r, noCi: true }; /* an older page, or another row list: ciOff still wins */ assert.equal(P.dialOf(handed, NOW).rings.ci.state, 'off'); assert.equal(P.dialOf({ ...offRow(null), noCi: true }, NOW).rings.ci.state, 'na', 'noCi alone as before');
  for (const row of [r, handed]) { const marks = marksOf(await drawnDial([row]), row.id).filter((p) => p.shape === 'off'); assert.equal(marks.length, 1); assert.equal(marks[0].title, 'GitHub CI: CI off: no runner'); }
});
