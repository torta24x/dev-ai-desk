// BRN-T64 [sev:high] Dev Desk T-0223: a merged branch that waits for the deploy asks for nothing; one that is deployed is all green, and says in words what never happened.
// Owner words (2026-12-23 09:0x, verbatim): "update branches tab when merege to dev and main is compketed"
// Owner words (2026-12-23 09:25, verbatim): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs"
// BRN-T64 s1 the sentences of a merged row, their group and tone, at most 60 characters. s2 waiting: marker at Merged, In use ahead, nothing to do after 2 h and after 24 h.
// BRN-T64 s3 complete: every step done, the truth kept beside it. s4 the stations of each sort of project. s5 the groups in their order.
// BRN-T64 s6 Stages: the line, the marks and the words of both. s7 the Dial. s8 the card and the window: "no pull request", never "done" for what did not happen.
// BRN-T64 s9 the rows as the desk itself makes them (rowOf, so cellsFor, and doneRow): after a pull request CI and the review are not read, after a delete there is no local and no pushed cell. Five green checks all the same.
// Changed 12-24 (T-0235), owner: "once the branch is completed, it should be green" and "the representation seems the other way around ... So the center part would be, let's say, deployed": on the Dial a complete branch is one green line from the rim to the centre
//   with one check there, no longer a check on each ring (s7, s9); the waiting one ends in the band Merged. It is there while its chip is on (s8, s9). Stages and the words are as they were.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the chip Done (48 h) is gone and its store key done48 is not read (BWN-T8 s1, s5); the rigs of this file no longer set it, the Dial draws the complete ones at once (BWN-T9 s2). No assertion of the file changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/branch-progress.js';
import { doneRow, rowOf } from '../src/branch-stages.mjs';
import { dialOf, H, IDS, lanesOf, make, spokeOf } from './brn-shapes.mjs';
import { bandOf, discOf, pageWith, paint, spanOf } from './brn-turned.mjs';

// Delta 2026-12-30 (T-0397, R25, owner D19 "on dev desk I need to abeable to see the last 7 days branche s"): the group Archived only stands between Finished and Quiet
// T-0235 (12-24), owner: "once the branch is completed, it should be green": one green line from the rim to the centre takes the place of a check on each ring.
function greenLine(box, r) { // the whole line of a complete branch: solid and green from the rim to the centre, nothing dashed, no alarm, one check at the end
  const R = Number(box.dataset.r) - 22; const g = spokeOf(box, r.id); const [end, start] = spanOf(box, r.id, '.brway'); assert.ok(Math.abs(start - R) < 1.5 && Math.abs(end - discOf(R)) < 1.5, `${r.branch}: from ${start.toFixed(0)} to ${end.toFixed(0)}, R ${R}`); for (const p of g.querySelectorAll('.brway')) assert.match(paint(p, 'stroke') ?? '', /--status-good\b/, `${r.branch}: green`);
  assert.equal(g.querySelectorAll('.brahead').length + g.querySelectorAll('.brstate').length, 0, r.branch); assert.equal(g.dataset.done, '1'); const checks = g.querySelectorAll('[data-g]').filter((x) => x.dataset.g === 'done'); assert.equal(checks.length, 1, `${r.branch}: one check`); assert.ok('now' in checks[0].dataset && checks[0].querySelector('.brcheck')); return checks[0];
}

const { GROUPS, markerOf, milestonesOf, sentenceOf, shortOf, signOf } = P; const stagesOf = (r) => P.stagesOf(r); // a new name: without it only the tests that need it are red
const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime(); const MERGED = at(22, 20, 29); const LIVE = at(23, 2, 10); const NOW = at(23, 9, 30);
const c = (s, tone, word = s, note = '') => ({ s, tone, word, at: tone === 'none' || tone === 'na' ? null : MERGED - H, note }); const na = c('na', 'na', '-'); const past = c('past', 'na', '-');
const PR = { number: 330, url: 'https://github.com/acme/library/pull/330', state: 'merged', title: 'Shelf labels', base: 'dev', head: 'a'.repeat(40), createdAt: MERGED - 9 * H, mergedAt: MERGED };
const cells = { local: c('done', 'good', 'done'), proof: c('green', 'good', 'green'), pushed: c('pushed', 'good', 'pushed'), pr: c('merged', 'good', '#330'), ci: past, review: past, dev: { ...c('merged', 'good', 'merged'), at: MERGED }, deployed: c('none', 'none', 'not live'), main: na };
const live = c('live', 'good', 'live'); const wait = { complete: false, completeAt: null, usedAt: null, doneAt: MERGED, doneIn: 'dev', recent: false, pr: PR, ahead: 0, movedAt: MERGED }; const over = { ...wait, complete: true, completeAt: LIVE, usedAt: LIVE, recent: true };
const row = (branch, own, more) => make('library', branch, 'merged', { ...cells, ...own }, null, more);
const bare = { pushed: c('none', 'none', 'not pushed'), proof: c('none', 'none', 'none'), pr: c('none', 'none', 'no PR'), ci: c('none', 'none', 'no run'), review: c('none', 'none', 'none') }; // merged by hand: no pull request, no run
const waits = row('work/waits', {}, wait); const used = row('work/used', { deployed: live }, over); const old = row('work/old', { deployed: live }, { ...over, completeAt: MERGED, usedAt: null }); const byHand = row('work/by-hand', { ...bare, deployed: live }, { ...over, pr: null }); const byHandWaits = row('work/by-hand-waits', bare, { ...wait, pr: null });
const dark = row('work/dark', { deployed: c('unread', 'unknown', 'unread', 'deploy source not read since 09:02 (timeout)') }, wait); const partly = row('work/partly', { pr: c('unread', 'unknown', 'unread', 'GitHub not read since 09:02'), pushed: c('unread', 'unknown', 'unread'), ci: c('unread', 'unknown', 'unread'), review: c('unread', 'unknown', 'unread'), deployed: live }, { ...over, pr: null });
const shelf = make('shelf', 'work/shelf', 'merged', { ...cells, proof: na, dev: na, main: { ...c('merged', 'good', 'merged'), at: MERGED }, deployed: live }, null, { ...over, doneIn: 'main' }); const lamp = make('lamp', 'work/lamp', 'merged', { local: cells.local, main: { ...c('merged', 'good', 'merged'), at: MERGED } }, null, { ...over, doneIn: 'main', completeAt: MERGED, usedAt: null, pr: null });
const all = [waits, used, old, byHand, byHandWaits, dark, partly, shelf, lamp]; const complete = all.filter((r) => r.complete);

for (const [name, r, id, text, group, tone] of [
  ['waits', waits, 'merged-waits', 'Merged into dev 22 Dec 20:29. Goes live with the next deploy', 'landed', 'none'], ['deployed, not known', dark, 'merged-use-unread', 'Merged into dev 22 Dec 20:29. Not known if it is in use', 'landed', 'unknown'],
  ['the desk saw it go live', used, 'merged-used', 'Merged into dev 22 Dec 20:29, in use since 23 Dec 02:10', 'finished', 'good'], ['it did not see it', old, 'merged-used', 'Merged into dev 22 Dec 20:29 and in use', 'finished', 'good'], ['no live copy', lamp, 'merged', 'Merged into main 22 Dec 20:29. Nothing left to do', 'finished', 'good'], ['ends at main', shelf, 'merged-used', 'Merged into main 22 Dec 20:29, in use since 23 Dec 02:10', 'finished', 'good'],
]) test(`BRN-T64 s1 ${name}: ${text}`, () => { const s = sentenceOf(r, NOW); assert.deepEqual([s.id, s.text, s.group, s.tone, s.next ?? null, s.do ?? null], [id, text, group, tone, null, null]); });
// Complete stays complete while the deployed version is not read: the sentence then says what the last read said, as the card does ("In use: not read").
const lost = { deployed: c('unread', 'unknown', 'unread', 'deploy source not read since 09:02 (timeout)') }; const again = (r) => ({ ...r, cells: { ...r.cells, ...lost } });
for (const [name, r, text, read] of [['with dev', used, 'Merged into dev 22 Dec 20:29, in use when last read', 'Merged into dev 22 Dec 20:29, in use since 23 Dec 02:10'], ['with dev, not seen going live', old, 'Merged into dev 22 Dec 20:29, in use when last read', 'Merged into dev 22 Dec 20:29 and in use'], ['without dev', shelf, 'Merged into main 22 Dec 20:29, in use when last read', 'Merged into main 22 Dec 20:29, in use since 23 Dec 02:10']]) test(`BRN-T64 s1 complete, the deployed version not read, ${name}: ${text}`, () => {
  const s = sentenceOf(again(r), NOW); assert.deepEqual([s.id, s.text, s.group, s.tone, s.next, s.do], ['merged-used', text, 'finished', 'good', null, null]); assert.ok(s.text.length <= 60); assert.match(s.cannot, /not read since 09:02/); assert.equal(shortOf(again(r), NOW).text, 'Merged 22 Dec'); assert.equal(milestonesOf(again(r), NOW).done, true);
  assert.equal(sentenceOf(r, NOW).text, read, 'read: as before'); assert.equal(sentenceOf(r, NOW).cannot, null);
});
test('BRN-T64 s1 the tooltips, the short words, the sign; a row without the new field reads as complete', () => {
  assert.match(sentenceOf(waits, NOW).cannot, /next deploy/); assert.match(sentenceOf(dark, NOW).cannot, /not read since 09:02/); assert.equal(shortOf(waits, NOW).text, 'Merged, not deployed'); assert.ok(shortOf(waits, NOW).text.length <= 22); assert.equal(shortOf(used, NOW).text, 'Merged 22 Dec'); assert.equal(signOf(sentenceOf(used, NOW)), 'merge'); assert.notEqual(signOf(sentenceOf(waits, NOW)), 'merge');
  const { complete: _, completeAt, usedAt, recent, ...before } = used; assert.equal(sentenceOf(before, NOW).group, 'finished'); assert.equal(milestonesOf(before, NOW).done, true);
});
test('BRN-T64 s1 never over 60 characters: then the dates lose their clock time', () => {
  const later = new Date(2028, 0, 5, 9, 0).getTime(); for (const r of all) for (const now of [NOW, later]) { const s = sentenceOf(r, now); assert.ok(s.text.length <= 60, `${s.text.length}: ${s.text}`); assert.doesNotMatch(s.text, /undefined|NaN|null/); }
  const s = sentenceOf(used, later).text; assert.match(s, /^Merged into dev 22 Dec 2026, in use since 23 Dec 2026$/);
});
test('BRN-T64 s2 waiting: it stands at Merged, In use is ahead, and nobody has to do anything, however long it takes', () => {
  for (const r of [waits, byHandWaits, dark]) for (const h of [0, 2, 3, 24, 25, 24 * 9]) {
    const now = MERGED + h * H + 60_000; const m = milestonesOf(r, now); const k = markerOf(r, now); const s = sentenceOf(r, now); const what = `${r.branch} after ${h} h`; const of = Object.fromEntries(m.list.map((q) => [q.id, q.state]));
    assert.deepEqual([m.landed, m.done, m.id, of.merged, m.sign], [true, false, 'merged', 'here', 'dot'], what); assert.equal(of.live, r === dark ? 'unread' : 'ahead', what); assert.deepEqual([k.at, k.sign, k.word, k.between, k.next], ['merged', 'dot', null, false, null], what); assert.deepEqual([s.group, s.next ?? null, s.do ?? null], ['landed', null, null], what);
  }
  assert.equal(milestonesOf(byHandWaits, NOW).list.find((q) => q.id === 'pr').state, 'skipped', 'the steps before it are as they were');
});
test('BRN-T64 s3 complete: every step is done and the marker is at the last station', () => {
  for (const r of complete) { const m = milestonesOf(r, NOW); assert.deepEqual([...new Set(m.list.map((q) => q.state))], ['done'], r.branch); assert.deepEqual([m.done, m.landed, m.sign, m.here], [true, true, 'check', m.list.length - 1], r.branch); assert.equal(markerOf(r, NOW).at, m.list.at(-1).id); assert.equal(markerOf(r, NOW).sign, 'check'); for (const id of stagesOf(r)) assert.equal(m.stages[id], 'done', `${r.branch} ${id}`); }
  assert.equal(milestonesOf(used, NOW).id, 'live'); assert.equal(milestonesOf(lamp, NOW).id, 'merged', 'no live copy: Merged is the end');
});
test('BRN-T64 s3 the truth stands beside the green', () => {
  const real = (r) => Object.fromEntries(milestonesOf(r, NOW).list.map((q) => [q.id, q.real])); assert.deepEqual(real(byHand), { build: 'reached', pr: 'skipped', ci: 'skipped', merged: 'reached', live: 'reached' }); assert.deepEqual([real(partly).pr, real(partly).ci, real(partly).merged], ['unread', 'unread', 'reached']); assert.deepEqual(real(used), { build: 'reached', pr: 'reached', ci: 'unread', merged: 'reached', live: 'reached' }, 'CI is not read after a pull request is merged');
  const { truth } = milestonesOf(byHand, NOW); assert.deepEqual([truth.pr, truth.ci, truth.proof, truth.pushed, truth.dev, truth.deployed], ['skipped', 'skipped', 'skipped', 'skipped', 'reached', 'reached']); assert.equal(milestonesOf(partly, NOW).truth.pr, 'unread');
});
test('BRN-T64 s4 the stations: with dev, main with a live copy, main alone', () => {
  const open = (repo, own) => make(repo, 'work/s', 'open', own, null); const none = c('none', 'none', 'none'); const nine = Object.fromEntries(IDS.map((id) => [id, none])); assert.deepEqual(stagesOf(open('library', { ...nine, main: na })), ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed']);
  assert.deepEqual(stagesOf(open('shelf', { ...nine, proof: na, dev: na })), ['local', 'pushed', 'pr', 'ci', 'review', 'main', 'deployed'], 'the merge comes before the deploy'); assert.deepEqual(stagesOf(open('lamp', { ...nine, proof: na, dev: na, deployed: na })), ['local', 'pushed', 'pr', 'ci', 'review', 'main']);
  assert.deepEqual(milestonesOf(shelf, NOW).list.map((q) => q.id).slice(-2), ['merged', 'live']); assert.equal(milestonesOf(lamp, NOW).list.at(-1).id, 'merged');
});
test('BRN-T64 s5 the groups: the new one between "Being built" and "In use"', () => { assert.deepEqual(GROUPS.map((g) => g.id), ['action', 'building', 'landed', 'inuse', 'finished', 'archived', 'quiet', 'base']); const g = GROUPS[2]; assert.equal(g.label, 'Merged, waiting for the deploy'); assert.match(g.tip, /goes live with the next deploy.*Nothing to do/i); });

const pageAt = (rows) => pageWith(rows, { view: (v) => { v.now = NOW; }, events: () => ({}) }); // the Dial with its chip on, at the time of these rows: the 48 h run by the clock of the desk
const words = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); const rowIn = (box, r) => box.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === r.id); const step = (n, id) => n.querySelectorAll('.blcell').find((x) => x.dataset.step === id);
test('BRN-T64 s6 Stages: the waiting one stands at Merged, the complete one is done to the end', async () => {
  const box = await lanesOf(all, { groupBy: 'action' }); const heads = box.querySelectorAll('.blgroup').map((x) => [x.dataset.group, x.querySelector('.blcount').textContent, x.getAttribute('aria-expanded')]); assert.deepEqual(heads, [['landed', '3', 'true'], ['finished', '6', 'true']], 'both are open');
  const w = rowIn(box, waits); assert.equal(w.querySelectorAll('.blhere').length, 1); assert.equal(w.querySelector('.blhere').closest('.blcell').dataset.step, 'merged'); assert.equal(w.querySelector('.blhere').dataset.here, 'dot'); assert.equal(step(w, 'live').dataset.state, 'ahead'); assert.notEqual(step(w, 'merged').dataset.out, 'done', 'not green to the end'); assert.equal('done' in w.dataset, false); assert.match(words(step(w, 'merged')), /22 Dec 20:29/);
  for (const r of complete) { const n = rowIn(box, r); const last = milestonesOf(r, NOW).list.at(-1).id; assert.equal(n.dataset.done, '1', r.branch); assert.equal(n.querySelector('.blhere').dataset.here, 'check'); assert.equal(n.querySelector('.blhere').closest('.blcell').dataset.step, last, r.branch); for (const q of milestonesOf(r, NOW).list) { const x = step(n, q.id); assert.equal(x.dataset.state, 'done', `${r.branch} ${q.id}`); assert.equal(x.querySelectorAll('.blhollow').length, 0, `${r.branch} ${q.id}: no open ring`); if (q.id !== 'build') assert.equal(x.dataset.in, 'done'); if (q.id !== last) assert.equal(x.dataset.out, 'done'); } }
  const h = rowIn(box, byHand); assert.match(words(step(h, 'pr')), /^no pull request/); assert.match(words(step(h, 'ci')), /^no run/); assert.match(words(step(rowIn(box, partly), 'pr')), /^not read/);
});
// T-0235 (12-24), owner: "once the branch is completed, it should be green": one green line from the rim to the centre takes the place of a check on each ring.
test('BRN-T64 s7 the Dial: a complete one is a green line to the centre with its check there; the waiting one ends in the band Merged, not green', async () => {
  const box = await dialOf(all); const [cx, cy] = [Number(box.dataset.cx), Number(box.dataset.cy)]; const R = Number(box.dataset.r) - 22; const far = (p) => { const [x, y] = /translate\((\S+) (\S+?)\)/.exec(p.getAttribute('transform')).slice(1).map(Number); return Math.hypot(x - cx, y - cy); }; const points = (r) => spokeOf(box, r.id).querySelectorAll('[data-kind]').filter((p) => p.dataset.lane && p.getAttribute('transform'));
  for (const r of complete) { const d = far(greenLine(box, r)); assert.equal(bandOf(d, R), 'live', `${r.branch}: its check at ${d.toFixed(0)}`); }
  const now = points(waits).filter((p) => 'now' in p.dataset); assert.equal(now.length, 1); assert.equal(now[0].dataset.g, 'here'); assert.equal(bandOf(far(now[0]), R), 'merged', 'in the band Merged'); const [end] = spanOf(box, waits.id, '.brway'); assert.ok(Math.abs(end - far(now[0])) < 1.5, 'solid as far as its marker'); for (const p of spokeOf(box, waits.id).querySelectorAll('.brway')) assert.doesNotMatch(paint(p, 'stroke') ?? '', /--status-good/, 'not green'); assert.equal(spokeOf(box, waits.id).querySelectorAll('.brcheck').length, 0); assert.equal('done' in spokeOf(box, waits.id).dataset, false); assert.ok(spokeOf(box, waits.id).querySelectorAll('.brahead').length > 0, 'the rest is not solid'); assert.equal(spokeOf(box, waits.id).querySelectorAll('.brstate').length, 0, 'no alarm at the rim'); assert.equal(spokeOf(box, used.id).querySelectorAll('.brahead').length, 0);
});
// T-0235 (12-24), owner: "whatever has been done branches ... for the past 48 hours ... I should be able to toggle see and unsee them": a complete branch is on the Dial while its chip is on (done48).
test('BRN-T64 s8 the card and the window say what did not happen', async () => {
  const g = await pageAt(all); const name = (r) => g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id); let px = 0; const card = async (r) => { assert.ok(name(r), r.branch); await g.document.fire(name(r), 'pointerover', { clientX: px += 5, clientY: 5 }); const n = g.root.querySelector('.brcard'); assert.equal(n.hidden, false); assert.equal(words(n.querySelector('.brcardn')), r.branch); return Object.fromEntries(n.querySelectorAll('.brcardi').map((x) => [/^[^:]+/.exec(words(x.querySelector('.brcardt')))[0], [words(x.querySelector('.brcardt')).replace(/^[^:]+: /, ''), x.querySelector('.brg').dataset.g]])); };
  const h = await card(byHand); assert.deepEqual([h['Pull request'], h['CI tests']], [['no pull request', 'check'], ['no run', 'check']]); for (const [k, [word, mark]] of Object.entries(h)) { assert.equal(mark, 'check', `${k}: green`); if (['Pull request', 'CI tests'].includes(k)) assert.doesNotMatch(word, /done/); }
  const p = await card(partly); assert.equal(p['Pull request'][0], 'not read'); const w = await card(waits); assert.equal(w['In use'][0], 'not yet'); assert.notEqual(w['In use'][1], 'check'); assert.match(w['Pull request'][0], /#330/);
  await name(byHand).click(); await g.wait(); const panel = words(g.panel()); assert.match(panel, /No pull request/); assert.match(panel, /No CI run/); assert.doesNotMatch(panel, /CI tests:? (passed|done)|Pull request:? done/); assert.match(panel, /in use since 23 Dec/); await name(waits).click(); await g.wait(); const now = words(g.panel()); assert.match(now, /Goes live with the next deploy/); assert.match(now, /#330/); assert.match(now, /Not yet: .*In use/); assert.doesNotMatch(now, /Next: /);
});
// T-0235 (12-24), owner: "whatever has been done branches ... for the past 48 hours ... I should be able to toggle see and unsee them": a complete branch is on the Dial while its chip is on (done48).
test('BRN-T64 s8 complete, the deployed version not read: the sentence of the card and its line "In use" say the same', async () => {
  for (const r of [again(used), again(shelf)]) {
    const g = await pageAt([r]); const name = g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id); assert.ok(name, r.branch); await g.document.fire(name, 'pointerover', { clientX: 5, clientY: 5 }); const n = g.root.querySelector('.brcard');
    assert.match(words(n.querySelector('.brcardsay')), /in use when last read$/, r.branch); const line = n.querySelectorAll('.brcardi').find((x) => /^In use:/.test(words(x.querySelector('.brcardt')))); assert.equal(words(line.querySelector('.brcardt')), 'In use: not read', r.branch); assert.equal(line.querySelector('.brg').dataset.g, 'check', 'the line stays green'); assert.doesNotMatch(words(n), /and in use|in use since/);
  }
});

// ---- rows of the desk itself: hand-made cells once hid that CI has no answer after a merge ----
const ok = { ok: true, at: NOW, why: null }; const tip = 'a'.repeat(40);
const ctx = { now: NOW, stuckMs: 2 * H, windowDays: 7, mergedHours: 24, tickets: [], machine: 'q', seen: (b, stage, key, first) => first, read: { git: ok, remote: ok, gh: ok, proof: ok, base: { ...ok, sha: '1f' }, deploy: { ...ok, sha: '1f' } } };
const LIB = { name: 'library', remote: 'gh', github: 'acme/library', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], proof: true, deploy: { kind: 'log' } }; const SHELF = { ...LIB, name: 'shelf', dev: undefined, proof: false };
const squash = (branch, repo, { gone = false, live: on = true, facts = {} } = {}) => {
  const base = repo.dev ? 'dev' : 'main'; const f = { branch, local: !gone, trunk: false, tip, tipAt: MERGED - H, by: 'Test Person', subject: 's', worktree: 'none', ahead: 3, onBaseLine: false, inBase: { dev: false, main: false }, remoteSha: null, remoteAhead: null, proof: null, live: on, pr: { ...PR, base, title: 't', suites: [], suiteTotal: 0 }, ...facts };
  const r = doneRow(rowOf(f, repo, ctx), repo, MERGED, gone); assert.equal(r.state, 'merged'); return { ...r, repo: repo.name, trail: { git: [], steps: [], more: {} }, complete: on, completeAt: on ? LIVE : null, usedAt: on ? LIVE : null, recent: on };
};
const real = [['with dev', squash('work/squash', LIB)], ['with dev, deleted', squash('work/squash-gone', LIB, { gone: true })], ['without dev', squash('work/shelf-squash', SHELF)], ['without dev, deleted', squash('work/shelf-gone', SHELF, { gone: true })]];
for (const [name, r] of real) test(`BRN-T64 s9 merged by a pull request, ${name}: five places, all green, CI "not read"`, async () => {
  assert.deepEqual([r.cells.ci.s, r.cells.ci.tone, r.cells.review.s], ['past', 'na', 'past'], 'as the desk makes it'); const m = milestonesOf(r, NOW); assert.deepEqual(m.list.map((q) => [q.id, q.state, q.real]), [['build', 'done', 'reached'], ['pr', 'done', 'reached'], ['ci', 'done', 'unread'], ['merged', 'done', 'reached'], ['live', 'done', 'reached']]);
  assert.deepEqual([m.truth.local, m.truth.pushed, m.truth.ci, m.truth.review], ['reached', 'reached', 'unread', 'unread'], 'a pull request was pushed; its review is not read either'); for (const id of ['local', 'pushed', 'pr', 'ci', 'review', 'deployed']) { assert.equal(m.stages[id], 'done', id); assert.ok(stagesOf(r).includes(id), id); } assert.ok(!P.pointsOf(r).some((q) => q.kind === 'ci'), 'no event is made up');
  const n = rowIn(await lanesOf([r], { open: new Set([r.id]) }), r); for (const id of ['build', 'pr', 'ci', 'merged', 'live']) { const x = step(n, id); assert.equal(x.dataset.state, 'done', id); assert.ok(id === 'live' ? x.querySelector('.blhere')?.dataset.here === 'check' : x.querySelector('[data-point]')?.dataset.point === 'passed', `${id}: the green check`); assert.notEqual(words(x), '', `${id}: a word`); }
  assert.equal(words(step(n, 'ci')), 'not read'); assert.match(step(n, 'ci').title, /not read after a merge/);
  const dial = await dialOf([r]); const g = spokeOf(dial, r.id); greenLine(dial, r); assert.ok(g.querySelectorAll('title').some((x) => /not read after a merge/.test(x.textContent)), 'the tooltip of its CI ring');
});
test('BRN-T64 s9 a project that never had CI has no such step, and a branch that is not complete is as it was', () => {
  const noCi = { ...LIB, ci: [] }; for (const r of [squash('work/no-ci', noCi), { ...squash('work/no-run', LIB), noCi: true }]) { const m = milestonesOf(r, NOW); assert.deepEqual(m.list.map((q) => q.id), ['build', 'pr', 'merged', 'live'], r.branch); assert.ok(!stagesOf(r).includes('ci') && !stagesOf(r).includes('review'), r.branch); }
  const m = milestonesOf(squash('work/still-waits', LIB, { live: false }), NOW); assert.deepEqual(m.list.map((q) => [q.id, q.state]), [['build', 'done'], ['pr', 'done'], ['merged', 'here'], ['live', 'ahead']]); assert.deepEqual([m.stages.ci, m.stages.review], ['na', 'na']);
});
// After the merge the desk reads no CI, but the trail of the branch may still have its last run: then the word is that of the run. The check stays green, without an alarm.
const ranAt = (h) => Math.floor((MERGED - h * H) / 1000); const runs = (...results) => ({ trail: { git: [['cut', ranAt(9)], ['commit', ranAt(8)], ['pr', ranAt(7), 330], ...results.map((x, i) => ['ci', ranAt(6 - i), x]), ['merge', ranAt(0)]], steps: [], more: {} } });
// T-0235 (12-24), owner: "whatever has been done branches ... for the past 48 hours ... I should be able to toggle see and unsee them": a complete branch is on the Dial while its chip is on (done48).
for (const [name, more, word] of [['over a failed run', runs('success', 'failure'), 'last run failed'], ['over a passed one', runs('failure', 'success'), 'passed'], ['with no run in its trail', runs(), 'not read']]) test(`BRN-T64 s9 merged ${name}: "${word}" at CI tests, and all green`, async () => {
  for (const repo of [LIB, SHELF]) {
    const r = { ...squash(`work/ran-${repo.name}`, repo), ...more }; const m = milestonesOf(r, NOW); assert.deepEqual([m.done, m.sign, ...m.list.map((q) => q.state)], [true, 'check', 'done', 'done', 'done', 'done', 'done']); assert.equal(P.missedOf(m.list.find((q) => q.id === 'ci')), word);
    const x = step(rowIn(await lanesOf([r]), r), 'ci'); assert.equal(words(x), word); assert.equal(x.querySelector('[data-point]').dataset.point, 'passed', 'the green check'); assert.ok(!('tone' in x.dataset), 'no red'); if (word !== 'not read') assert.equal(x.title, `CI tests: ${word}`);
    const dial = await dialOf([r]); const g = spokeOf(dial, r.id); greenLine(dial, r); assert.ok(g.querySelectorAll('title').some((n) => n.textContent.startsWith(`GitHub CI: ${word}`)), 'the tooltip');
    const p = await pageAt([r]); const b = p.root.querySelectorAll('[data-row]').find((n) => n.dataset.row === r.id); await p.document.fire(b, 'pointerover', { clientX: 5, clientY: 5 }); const line = p.root.querySelector('.brcard').querySelectorAll('.brcardi').find((n) => /^CI tests:/.test(words(n))); if (word === 'not read') { assert.equal(line, undefined, 'the page never saw a run here'); continue; }
    assert.equal(words(line.querySelector('.brcardt')), `CI tests: ${word}`); assert.equal(line.querySelector('.brg').dataset.g, 'check');
  }
});
