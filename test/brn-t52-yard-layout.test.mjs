// BRN-T52 [sev:med] Dev Desk T-0208 3D view: where everything stands in the yard (public/branch-yard-plan.js, yardLayout).
// Owner words (2026-12-22, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"; "use more meuted color for backround"
// BRN-T52 s1 the measures of the page at 1920 for 5, 19, 25 and 90 rows. s2 at 1366: nothing is cut, and the narrow form of the second step.
// BRN-T52 s3 one upright line for each station; a label is as high as its row and ends before the track. s4 long groups in equal parts; folded groups. s5 the numbers on the boards and in the count line. s6 by project, as in Stages.
// BRN-T52 s7 the word beside the lamp never lies over a mark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdOf, NOW, SHAPES } from './brn-shapes.mjs';
import { yardRows } from './brn-yard-rows.mjs';

const { yardLayout, STEP, PART, CAMERA, AT } = await import('../public/branch-yard-plan.js');
const S = SHAPES(); const BIG = { width: 1886, height: 900, now: NOW }; const SMALL = { width: 1332, height: 590, now: NOW };
const near = (a, b, why, by = 0.6) => assert.ok(Math.abs(a - b) <= by, `${why ?? ''} ${a} is not ${b}`);
const many = (shape, n) => Array.from({ length: n }, (_, i) => ({ ...S[shape], id: `${shape}-${i}`, branch: `work/${shape}-${i}` }));
const review = { ...S.green, pr: { number: 320 } }; const asked = { ...S.green, cells: { ...S.green.cells, ci: { ...S.green.cells.ci, s: 'cancelled', word: 'cancelled', tone: 'info' } } };
// The day of the picture: 14 need a person (6 red, 6 at CI for another reason or before it, 1 half way, the base branch), 4 being built, 1 in use.
const likeToday = () => [...many('red', 6), ...Array.from({ length: 5 }, (_, i) => ({ ...asked, id: `asked-${i}` })), { ...review, id: 'half' }, { ...S.pushedOnly, id: 'no-pr' }, { ...S.trunk, id: 'main' }, ...many('local', 4), { ...S.liveNotMerged, id: 'used' }];
const mix = (a, b, c, d = 0, e = 0, f = 0) => [...many('red', a), ...many('local', b), ...many('liveNotMerged', c), ...many('mergedLive', d), ...many('quiet', e), ...many('plainTrunk', f)];
const tracks = (lay) => lay.platforms.flatMap((p) => p.tracks);

test('BRN-T52 s1 at 1920 a row is 39.7 px and the yards are as high as planned', () => {
  near(STEP.pitch, 39.75, 'pitch', 0.01); assert.equal(STEP.riser, 19);
  for (const [rows, platforms, high] of [[mix(3, 2, 0), 2, 350.7], [likeToday(), 3, 977.2], [mix(16, 6, 3), 3, 1215.7], [mix(14, 6, 2, 10, 57, 1), 9, 4219.3]]) {
    const lay = yardLayout(rows, BIG); assert.equal(lay.platforms.length, platforms); near(lay.height, high, `${rows.length} rows`); assert.equal(lay.X0, 446); assert.equal(lay.L, 1390); assert.equal(lay.mode, 'wide'); assert.equal(lay.cap, 16); assert.equal(lay.width, 1886);
    assert.deepEqual(lay.stations.map((s) => Math.round(s.x)), [543, 849, 1155, 1489, 1725]); assert.deepEqual(lay.stations.map((s) => s.name), ['Build', 'Pull request', 'CI tests', 'Merged', 'In use']);
  }
});
test('BRN-T52 s1 the first view holds 18 of the 19 rows', () => { const lay = yardLayout(likeToday(), BIG); assert.equal(tracks(lay).filter((t) => t.origin[1] <= 900).length, 18); });
test('BRN-T52 s1 nothing on a step reaches the front edge of the step behind', () => {
  const reach = (p, z = p.z ?? 0) => CAMERA.ay * p.dep[1] + CAMERA.az * (z + p.h);
  for (const id of ['carriage', 'gate', 'head', 'beam', 'buffer']) assert.ok(reach(PART[id]) <= 38.7, `${id} ${reach(PART[id])}`);
});

test('BRN-T52 s2 at 1366 the whole track is in sight, and a narrower view pans', () => {
  const lay = yardLayout(likeToday(), SMALL); assert.equal(lay.width, 1332); assert.equal(lay.L, 836); assert.equal(lay.cap, 13);
  const less = yardLayout(likeToday(), { ...SMALL, width: 900 }); assert.equal(less.width, 1308); assert.equal(less.L, 812);
  // the last station still has room for a lamp before the end of the step
  const live = yardLayout([S.mergedLive], { ...SMALL, width: 900 }).platforms[0].tracks[0].px; assert.ok(live.lamp + 9 <= less.L + 8, String(live.lamp));
});
test('BRN-T52 s2 the narrow form: labels of three lines, higher steps, at most 10 rows', () => {
  for (const [rows, platforms, high] of [[mix(3, 2, 0), 2, 383.6], [likeToday(), 4, 1172.2], [mix(16, 6, 3), 4, 1450.2], [mix(14, 6, 2, 10, 57, 1), 12, 5021.5]]) {
    const lay = yardLayout(rows, { ...SMALL, narrow: true }); assert.equal(lay.mode, 'narrow'); assert.equal(lay.platforms.length, platforms); near(lay.height, high, `${rows.length} rows`); assert.equal(lay.X0, 326); assert.equal(lay.L, 956); assert.equal(lay.cap, 10); near(lay.step.pitch, 46.33, 'pitch', 0.01);
    assert.deepEqual(lay.stations.map((s) => Math.round(s.x)), [393, 603, 814, 1043, 1206]);
  }
  assert.equal(yardLayout([S.local], { ...BIG, narrow: true }).mode, 'wide', 'a wide view has no need of it');
});

test('BRN-T52 s3 the stations stand under each other, each label is the band of its row and ends 14 px before the track', () => {
  for (const at of [BIG, SMALL, { ...SMALL, narrow: true }]) for (const n of [5, 25, 90]) {
    const lay = yardLayout(crowdOf(n), at); assert.equal(lay.L, yardLayout([S.local], at).L, 'the length does not follow the count'); assert.equal(tracks(lay).length, n); let under = 0;
    for (const p of lay.platforms) {
      assert.ok(p.top >= under, 'platforms do not overlap'); under = p.top + p.height; let last = p.top + 29.5; // the head line
      for (const t of p.tracks) {
        assert.equal(t.origin[0], lay.X0); assert.ok(t.label.top >= last - 0.02, 'no label on another, none on the head'); last = t.label.top + t.label.height;
        near(t.label.height, lay.step.pitch, 'band', 0.01); near(last, t.origin[1], 'the band ends at the front edge', 0.02); assert.equal(t.label.left, 12); assert.equal(t.label.left + t.label.width, lay.X0 - 14);
      }
      assert.ok(last <= under);
    }
    assert.ok(under <= lay.height);
  }
});

test('BRN-T52 s4 a long group stands in equal parts, and the numbers go on', () => {
  const lay = yardLayout(many('red', 14), { ...SMALL, narrow: true }); assert.deepEqual(lay.platforms.map((p) => p.part), [[1, 7, 14], [8, 14, 14]]); assert.deepEqual(tracks(lay).map((t) => t.n), Array.from({ length: 14 }, (_, i) => i + 1)); assert.deepEqual(lay.platforms.map((p) => [p.key, p.count, p.label]), [['action', 14, 'Needs action'], ['action', 14, 'Needs action']]); assert.deepEqual(lay.platforms.map((p) => p.id), ['action', 'action:2']);
  assert.deepEqual(yardLayout(many('quiet', 57), BIG).platforms.map((p) => p.tracks.length), [15, 14, 14, 14]); assert.equal(yardLayout(many('red', 16), BIG).platforms[0].part, null);
});
test('BRN-T52 s4 a folded group is one line of 30 px with its whole count', () => {
  const lay = yardLayout([...many('red', 2), ...many('quiet', 57)], { ...BIG, folded: new Set(['quiet', 'base']) }); const p = lay.platforms[1]; assert.equal(lay.platforms.length, 2); assert.equal(p.folded, true); assert.equal(p.height, 30); assert.equal(p.count, 57); assert.equal(p.part, null); assert.deepEqual(p.tracks, []); assert.equal(lay.platforms[0].folded, false); near(lay.height, 12 + 70 + 2 * 39.75 + 30 + 16);
});
test('BRN-T52 s4 no rows: an empty yard', () => { const lay = yardLayout([], BIG); assert.deepEqual(lay.platforms, []); assert.equal(lay.counts.branches, 0); });

test('BRN-T52 s5 a board counts the carriages that stand at it, not the one half way to the next', () => {
  const lay = yardLayout(likeToday(), { ...BIG, finished: 10 }); const [first, second, third] = lay.platforms; assert.equal(first.count, 14); assert.deepEqual(first.here, { ci: 11, pr: 1 }); assert.deepEqual(second.here, { build: 4 }); assert.deepEqual(third.here, { build: 1 });
  assert.deepEqual(lay.counts, { branches: 19, red: 6, amber: 7, finished: 10 }); // the lenses; the base branch has none
});
test('BRN-T52 s5 a station that no row of the platform has is not in it; the hall always is', () => {
  assert.deepEqual(yardLayout([{ ...S.pushedOnly, repo: 'shelf', noCi: true, cells: { ...S.pushedOnly.cells, ci: { s: 'none', tone: 'none', word: 'none' }, review: { s: 'none', tone: 'none', word: 'none' } } }], BIG).platforms[0].has, ['build', 'pr', 'merged', 'live']);
  assert.deepEqual(yardLayout([S.plainTrunk], BIG).platforms[0].has, ['merged', 'live']); assert.deepEqual(yardLayout([S.local], BIG).platforms[0].has, ['build', 'pr', 'ci', 'merged', 'live']);
});

test('BRN-T52 s6 by project: one platform for each, in the order of the page, never folded', () => {
  const rows = [S.local, S.red, S.shelfMerged, S.lampMerged]; const lay = yardLayout(rows, { ...BIG, groupBy: 'project', folded: new Set(['library']) }); assert.deepEqual(lay.platforms.map((p) => [p.label, p.count, p.folds, p.folded]), [['library', 2, false, false], ['shelf', 1, false, false], ['lamp', 1, false, false]]); assert.deepEqual(tracks(lay).map((t) => t.id), rows.map((r) => r.id));
  const by = yardLayout(rows, BIG); assert.deepEqual(by.platforms.map((p) => [p.key, p.folds]), [['action', true], ['building', true], ['finished', true]]); assert.equal(AT.ci, 0.51);
});
test('BRN-T52 s5 the 19 rows shaped like the real ones: 11 at CI tests, not 12', () => { const lay = yardLayout(yardRows(19), BIG); assert.deepEqual(lay.platforms.map((p) => p.count), [14, 4, 1]); assert.equal(lay.platforms[0].here.ci, 11); assert.deepEqual([lay.counts.red, lay.counts.amber], [6, 7]); assert.equal(lay.platforms[0].tracks.filter((t) => t.state.between).length, 1); });
test('BRN-T52 s7 the word stands right after its lamp and wins over a mark that it would lie on; a mark with 8 px free stays, and so does each mark without a word', () => {
  const unread = { s: 'unread', tone: 'unknown', word: 'not read', at: null, note: '' }; const live = S.liveNotMerged.cells.deployed; const half = (more) => ({ ...review, cells: { ...review.cells, ...more } });
  const at = (row, view = BIG) => { const lay = yardLayout([row], { ...view, groupBy: 'project' }); return [tracks(lay)[0], lay.L]; }; const kinds = (t) => t.state.marks.map((q) => `${q.id} ${q.kind}`);
  const [draft] = at(half({ dev: unread, deployed: live, pr: { s: 'draft', tone: 'info', word: '#320 draft' } })); assert.equal(draft.state.word, 'mark ready'); assert.deepEqual(kinds(draft), ['live early'], 'the cover at Merged gives way, the piece at In use stays'); assert.equal(draft.px.word - draft.px.lamp, 25);
  const [short] = at(half({ dev: unread, deployed: unread })); assert.equal(short.state.word, 'review'); assert.deepEqual(kinds(short), ['merged unread', 'live unread'], 'a short word ends before it'); assert.deepEqual(kinds(at({ ...S.unread })[0]), ['pr unread', 'ci unread', 'merged unread', 'live unread'], 'no word'); assert.notEqual(at(half({ dev: unread, pr: { s: 'draft', tone: 'info', word: '#320 draft' } }))[0].state.key, short.state.key);
  const half2 = { early: [22, 20, 40], unread: [18, 16, 44] }; for (const width of [1886, 1700, 1500, 1332]) for (const row of [half({ dev: unread, deployed: unread }), half({ dev: unread, deployed: live, review: { s: 'approved', tone: 'good', word: 'approved' } }), draft.row, { ...asked, cells: { ...asked.cells, dev: unread, deployed: live } }]) {
    const [t, L] = at(row, { ...SMALL, width }); const [from, to] = [t.px.word, t.px.word + 7 * t.state.word.length]; for (const q of t.state.marks) { const [w, d0, d1] = half2[q.kind]; assert.ok(L * q.x - w + 0.4 * d0 >= to + 7 || L * q.x + w + 0.4 * d1 <= from - 7, `${width}: "${t.state.word}" over ${q.id} ${q.kind}`); }
  }
});
