// TSL-T6 [sev:high] Dev Desk T-0391: the ticket drawer shows the test loop: the sheet, the rounds, and "Testing successful" only when every line matched.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected as an output,
// we close saying the testing has been successful. If not, then we continue iterating until the expected output has been matched in that case."
// TSL-T6 s1 no sheet, a sheet with no verdict, runs of another form: no Testing block. s2 a sheet, no run: "3 lines, not tested yet", 3 Not run.
// TSL-T6 s3 half a round: "Round 2: 1 of 3 tested so far". s4 a mismatch: "Round 1: 2 of 3 match", marks, texts, every picture fold closed (R5).
// TSL-T6 s5 all match: the badge, "3 of 3, round 2", Earlier rounds (1) closed, the first block of Result. s6 (mutants: badge from fields.tests; mark from all rounds)
//   a typed or old verdict never shows the badge. s7 (R1, mutant: adds() always true) a verdict that does not add up reads open: "Record does not add up, run one more round".
// TSL-T6 s8 a reworded sheet: no badge, the note, the old rows kept; (R2) a full match after it says "sheet changed after round 2". s9 (R5) 15 lines: folds "Lines (15)", "Match (12)".
// TSL-T6 s10 markup in the sheet or in the seen text is text. s11 the 3 keys are not in Other fields. s12 pictures: one place, no path in any request, a failed picture is said.
// TSL-T6 s13 a fold the person opened stays open through a redraw. s14 testingOf alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, byClass, byK, cls, one, plain, tick, up } from './helpers/crd-fixture.mjs';
import { L1, L2, L3, SHEET } from './helpers/tsl-fixture.mjs';
import { MARKUP, STUCK, badges, block, blockOrNone, foldBy, foldsIn, full, head, inside, made, marks, miss, readsText, rowsOf, sheetOf, shown, sum } from './helpers/tsl-page.mjs';

const R1 = miss(3, 2), ALL = full(3);
const row = (b, n) => rowsOf(b).find((r) => r.dataset.n === String(n));
const markWord = (r) => ({ match: 'Match', nomatch: 'No match', notrun: 'Not run' })[r.dataset.mark];

test('TSL-T6 s1 no sheet, a sheet with no verdict, or runs of another form: no Testing block at all', async (t) => {
  const m = made(t, { rounds: [] }); const plainTicket = m.now(); delete plainTicket.fields.expectedSheet; delete plainTicket.fields.testVerdict;
  assert.equal(blockOrNone(await shown(plainTicket)), undefined, 'a ticket with no sheet');
  const typed = { ...plainTicket, fields: { ...plainTicket.fields, tests: 'Testing successful: 12 pass' } };
  const d = await shown(typed); assert.equal(blockOrNone(d), undefined, 'text in fields.tests is no sheet'); assert.equal(badges(d.el).length, 0, 'text never makes the badge');
  const noVerdict = m.now(); delete noVerdict.fields.testVerdict; assert.equal(blockOrNone(await shown(noVerdict)), undefined, 'a sheet the desk has not given a verdict to');
  const odd = made(t, { rounds: [R1] }).now(); odd.fields.testRuns = 'not a list'; assert.equal(blockOrNone(await shown(odd)), undefined, 'runs of another form count as none');
  const odd2 = made(t, { rounds: [R1] }).now(); odd2.fields.expectedSheet = 'not a list'; assert.equal(blockOrNone(await shown(odd2)), undefined, 'a sheet of another form counts as none');
});

test('TSL-T6 s2 a sheet and no run: the lines in order, each Not run, no seen text', async (t) => {
  const d = await shown(made(t).now()); const b = block(d); assert.ok(b, 'the Testing block'); assert.equal(head(b), '3 lines, not tested yet'); assert.equal(b.dataset.state, 'open');
  assert.deepEqual(marks(b), ['notrun', 'notrun', 'notrun']); assert.deepEqual(rowsOf(b).map((r) => r.dataset.n), ['1', '2', '3']); assert.deepEqual(rowsOf(b).map(markWord), ['Not run', 'Not run', 'Not run']);
  for (const [n, text] of [[1, L1], [2, L2], [3, L3]]) { const k = byK(b, `f.expectedSheet.${n}`); assert.equal(k.length, 1, `the line ${n}`); assert.ok(k[0].textContent.includes(text), text); }
  assert.equal(all(b, (n) => cls(n, 'tl-act')).filter((n) => n.textContent.trim()).length, 0, 'nothing seen yet'); assert.equal(badges(b).length, 0);
  assert.equal(head(block(await shown(made(t, { sheet: [SHEET[0]] }).now()))), '1 line, not tested yet');
});

test('TSL-T6 s3 a round half done and no n: the count so far, the marks of that round, the round before in Earlier rounds', async (t) => {
  const m = made(t, { rounds: [R1] }); m.round(2, { 1: 'y' }); const b = block(await shown(m.now()));
  assert.equal(head(b), 'Round 2: 1 of 3 tested so far'); assert.equal(b.dataset.state, 'open'); assert.deepEqual(marks(b), ['match', 'notrun', 'notrun']); assert.equal(badges(b).length, 0);
  const e = foldBy(b, 'Earlier rounds (1)'); assert.ok(e, `a fold Earlier rounds (1): ${foldsIn(b).map(sum)}`); assert.ok(!e.open, 'closed');
});

test('TSL-T6 s4 a round with an n: the round in the head, the marks, both texts of each row, and no picture fold open', async (t) => {
  const b = block(await shown(made(t, { rounds: [R1] }).now()));
  assert.equal(head(b), 'Round 1: 2 of 3 match'); assert.equal(b.dataset.state, 'mismatch'); assert.equal(byClass(b, 'tl-head')[0].dataset.tone ?? b.dataset.tone, 'warn', 'a warning, with its icon and words');
  assert.deepEqual(marks(b), ['match', 'nomatch', 'match']); assert.deepEqual(rowsOf(b).map(markWord), ['Match', 'No match', 'Match']); assert.equal(badges(b).length, 0);
  assert.ok(row(b, 2).textContent.includes('Expected') || byK(row(b, 2), 'f.expectedSheet.2')[0].textContent.includes(L2), 'the expected text'); assert.ok(byK(row(b, 2), 'f.testRuns.1.2')[0].textContent.includes('r1 line 2 not as expected'), 'the seen text');
  assert.ok(byK(row(b, 1), 'f.testRuns.1.1')[0].textContent.includes('r1 line 1 as expected'));
  const folds = all(b, (n) => n.tagName === 'DETAILS' && /^tl:\d+$/.test(n.dataset?.fold ?? '')); assert.ok(folds.length >= 2, 'a picture fold under each row with a picture'); for (const f of folds) assert.ok(!f.open, `${f.dataset.fold} is closed (R5: no auto-open)`);
  assert.ok(folds.every((f) => sum(f) === 'Before and after'), 'the title of a picture fold');
});

test('TSL-T6 s5 all lines match in round 2: the badge, "3 of 3, round 2", Earlier rounds (1) closed, the block first in Result', async (t) => {
  const d = await shown(made(t, { rounds: [R1, ALL] }).now()); const b = block(d);
  assert.equal(badges(b).length, 1); assert.equal(badges(b)[0].tagName, 'SPAN'); assert.equal(badges(b)[0].textContent, 'Testing successful'); assert.equal(b.dataset.state, 'matched');
  assert.equal(byClass(b, 'tl-side')[0].textContent, '3 of 3, round 2'); assert.deepEqual(marks(b), ['match', 'match', 'match']); const e = foldBy(b, 'Earlier rounds (1)'); assert.ok(e && !e.open);
  assert.ok(e.textContent.includes('Round 1, line 2: No match'), `the earlier line: ${e.textContent}`); assert.ok(e.textContent.includes(L2) && e.textContent.includes('r1 line 2 not as expected'));
  const result = d.sec('result'); assert.equal(result.children[0].textContent, 'Result'); assert.equal(result.children[1], b, 'the first block under the Result heading');
  assert.equal(d.cat('needs'), undefined, 'a matched ticket asks nobody');
  assert.equal(badges(d.el).length, 1, 'one badge on the page');
});

test('TSL-T6 s6 (mutants: badge from fields.tests; mark read from all rounds) a text or a typed verdict never shows the badge', async (t) => {
  for (const tests of ['Testing successful', 'Testing successful: 3 of 3', 'all lines match']) {
    const d = await shown({ ...made(t, { rounds: [R1] }).now(), fields: { ...made(t, { rounds: [R1] }).now().fields, tests } }); assert.equal(badges(d.el).length, 0, `fields.tests = "${tests}" with a mismatch`);
    assert.equal(block(d).dataset.state, 'mismatch'); assert.ok(!/Testing successful/.test(readsText(block(d))), 'not even as words of the block');
  }
  // a line y in round 1 and y in round 2 for another line is not a match: the marks come from the newest round only
  const m = made(t, { rounds: [R1] }); m.round(2, { 2: 'y' }); const b = block(await shown(m.now()));
  assert.deepEqual(marks(b), ['notrun', 'match', 'notrun'], 'lines 1 and 3 were y in round 1 but are not run in round 2'); assert.equal(badges(b).length, 0); assert.equal(head(b), 'Round 2: 1 of 3 tested so far');
  const x = made(t, { rounds: [R1] }).now(); x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; assert.equal(badges((await shown(x)).el).length, 0, 'a typed verdict of state matched');
});

test('TSL-T6 s7 (R1) a verdict that does not add up is drawn open, with the words "Record does not add up", and no badge', async (t) => {
  const WORDS = 'Record does not add up, run one more round';
  const cases = {
    'a typed matched verdict over rows with an n': (x) => { x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; },
    'a matched verdict of a round with no rows': (x) => { x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', round: 5, matched: 3 }; },
    'every row y, but the sheet of now was reworded behind the desk': (x) => { x.fields.testRuns = x.fields.testRuns.map((r) => ({ ...r, match: 'y' })); x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; x.fields.expectedSheet = x.fields.expectedSheet.map((l) => (l.n === 2 ? { n: 2, expected: 'Reworded behind the desk back' } : l)); },
    'a y row with no picture': (x) => { x.fields.testRuns = x.fields.testRuns.map((r) => { const { shot, ...rest } = r; return { ...rest, match: 'y' }; }); x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; },
    'a y row with a blank seen text': (x) => { x.fields.testRuns = x.fields.testRuns.map((r) => ({ ...r, match: 'y', actual: '   ' })); x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; },
    'rows of an older sheet revision': (x) => { x.fields.testRuns = x.fields.testRuns.map((r) => ({ ...r, match: 'y', sheetRev: 0 })); x.fields.testVerdict = { ...x.fields.testVerdict, state: 'matched', matched: 3 }; },
  };
  for (const [name, edit] of Object.entries(cases)) {
    const x = made(t, { rounds: [R1] }).now(); edit(x); const d = await shown(x); const b = block(d);
    assert.ok(b, `${name}: the block is there`); assert.equal(badges(d.el).length, 0, `${name}: no badge`); assert.equal(b.dataset.state, 'open', `${name}: drawn open`); assert.ok(head(b).includes(WORDS), `${name}: the head says "${head(b)}"`);
  }
  // and the same rows, honest, do add up (so the cases above are not red for another reason)
  const ok = made(t, { rounds: [ALL] }).now(); assert.equal(badges((await shown(ok)).el).length, 1);
});

test('TSL-T6 s8 (R2) a sheet reworded after a full match: no badge, the note, the 6 old rows kept; a full round after it says so', async (t) => {
  const m = made(t, { rounds: [R1, ALL] }); m.reword([SHEET[0], { n: 2, expected: 'Add with a name puts a row in the list and the count reads 4' }, SHEET[2]]);
  const d = await shown(m.now()); const b = block(d); assert.equal(badges(d.el).length, 0); assert.equal(head(b), '3 lines, not tested yet'); assert.deepEqual(marks(b), ['notrun', 'notrun', 'notrun']);
  const note = byClass(b, 'tl-note')[0]; assert.ok(note, 'the note'); assert.equal(note.textContent, 'Sheet changed after round 2'); assert.ok(foldBy(b, 'Earlier rounds (2)'), `the old rows stay: ${foldsIn(b).map(sum)}`);
  assert.ok(foldBy(b, 'Earlier rounds (2)').textContent.includes(L2), 'the OLD text of line 2 in the old rows');
  m.round(3, ALL); const after = block(await shown(m.now())); assert.equal(badges(after).length, 1, 'a full round after the reword gives the badge');
  assert.equal(byClass(after, 'tl-side')[0].textContent, '3 of 3, round 3, sheet changed after round 2');
  m.round(4, miss(3, 3)); const mis = block(await shown(m.now())); assert.ok(/sheet changed after round 2/i.test(mis.textContent), 'the note stays in a mismatch head');
  const plain1 = made(t, { rounds: [R1, ALL] }); assert.ok(!byClass(block(await shown(plain1.now())), 'tl-note').length, 'no note on a sheet that was not changed');
});

test('TSL-T6 s9 (R5) many lines: matched = head and badge with the rows in a closed fold; a mismatch shows the failed lines and folds the matches', async (t) => {
  const big = sheetOf(15);
  const ok = block(await shown(made(t, { sheet: big, rounds: [full(15)] }).now())); const lines = foldBy(ok, 'Lines (15)'); assert.ok(lines, `a fold Lines (15): ${foldsIn(ok).map(sum)}`); assert.equal(lines.dataset.fold, 'tl:lines'); assert.ok(!lines.open);
  assert.equal(rowsOf(ok).length, 15); assert.ok(rowsOf(ok).every((r) => inside(r, lines)), 'every row is in the fold'); assert.ok(badges(ok).length === 1 && !inside(badges(ok)[0], lines), 'the badge is outside it'); assert.ok(!inside(byClass(ok, 'tl-head')[0], lines));
  const bad = block(await shown(made(t, { sheet: big, rounds: [miss(15, 4, 9, 11)] }).now())); assert.equal(head(bad), 'Round 1: 12 of 15 match'); const m = foldBy(bad, 'Match (12)'); assert.ok(m, `a fold Match (12): ${foldsIn(bad).map(sum)}`); assert.ok(!m.open);
  assert.deepEqual(rowsOf(bad).filter((r) => !inside(r, m)).map((r) => r.dataset.n), ['4', '9', '11'], 'the No match rows stand open'); assert.ok(rowsOf(bad).filter((r) => inside(r, m)).every((r) => r.dataset.mark === 'match') && rowsOf(bad).filter((r) => inside(r, m)).length === 12);
  const half = made(t, { sheet: big, rounds: [] }); half.round(1, { 1: 'y', 2: 'n' }); const h = block(await shown(half.now())); assert.deepEqual(rowsOf(h).filter((r) => r.dataset.mark === 'notrun').filter((r) => !foldsIn(h).some((f) => inside(r, f))).length, 13, 'the Not run rows are shown');
  const six = block(await shown(made(t, { sheet: sheetOf(6), rounds: [full(6)] }).now())); assert.ok(foldBy(six, 'Lines (6)'), 'six lines are over five'); const five = block(await shown(made(t, { sheet: sheetOf(5), rounds: [full(5)] }).now()));
  assert.equal(foldsIn(five).filter((f) => /^Lines|^Match/.test(sum(f))).length, 0, 'five lines or fewer: all rows shown, no fold'); assert.equal(rowsOf(five).length, 5); assert.equal(badges(five).length, 1);
});

test('TSL-T6 s10 markup in the sheet or in the seen text is shown as text', async (t) => {
  const m = made(t, { sheet: [{ n: 1, expected: `Shows ${MARKUP} on the lamp list` }, SHEET[1]], rounds: [] });
  m.g.store.update(m.key, { addRuns: [{ round: 1, item: 1, sheetRev: m.g.need(m.key).sheetRev, actual: `Seen ${MARKUP} here`, match: 'y', shot: m.g.shot(1, 1) }] }, 'zz-agent1');
  const d = await shown(m.now(), { on: true }); const b = block(d); assert.ok(b.textContent.includes(MARKUP), 'the markup is read as text'); assert.ok(b.textContent.split(MARKUP).length === 3, 'in the line and in the seen text');
  assert.equal(all(d.el, (n) => n.tagName === 'IMG' && !/\/api\/tickets\//.test(String(n.src ?? ''))).length, 0, 'no picture is made from the text'); assert.equal(all(d.el, (n) => 'innerHTML' in n || 'outerHTML' in n).length, 0, 'no markup is written');
  assert.equal(all(d.el, (n) => n.tagName === 'SCRIPT' || n.tagName === 'A' && /alert/.test(n.href ?? '')).length, 0);
});

test('TSL-T6 s11 the 3 keys are under Result and never under Other fields, also with only these 3 on a ticket', async (t) => {
  const d = await shown(made(t, { rounds: [R1] }).now()); assert.deepEqual(all(d.fold('other') ?? d.el, (n) => /^f\.(expectedSheet|testRuns|testVerdict)/.test(String(n.dataset?.k ?? '')) && n.parent && up(n, (x) => x.dataset?.fold === 'other')).length, 0, 'none of the 3 keys is under Other fields'); assert.ok(inside(block(d), d.sec('result')), 'under Result');
  for (const k of ['expectedSheet', 'testRuns']) { const at = all(d.el, (n) => String(n.dataset?.k ?? '').startsWith(`f.${k}`)); assert.ok(at.length > 0, `${k} has nodes`); assert.ok(at.every((n) => inside(n, d.sec('result'))), `${k} only under Result`); }
  assert.ok(!/\[object Object\]/.test(d.el.textContent), 'no object printed as text');
});

test('TSL-T6 s12 a picture is drawn once, in its row; no request or address holds a file path; a picture that fails to load is said', async (t) => {
  const m = made(t, { rounds: [R1, ALL], before: 'Before: the old lamp list' });
  const ticket = m.now(); const png = ticket.fields.beforeAfter.filter((s) => /\.png$/i.test(s)); assert.ok(png.length >= 3, 'the desk listed the run pictures');
  const d = await shown(ticket, { on: true }); const b = block(d); const route = (n) => n.tagName === 'IMG' && /^\/api\/tickets\/T-\d+\/shot\?n=\d+$/.test(String(n.src ?? ''));
  const f = all(b, (n) => n.tagName === 'DETAILS' && n.dataset?.fold === 'tl:1'); assert.equal(f.length, 1, 'the fold of line 1'); f[0].open = true; await d.fire(f[0], 'toggle'); await tick(5);
  const pics = all(d.el, route); assert.ok(pics.length >= 1, 'a picture is drawn when its fold is open'); for (const p of pics) assert.ok(up(p, (x) => String(x.dataset?.fold ?? '').startsWith('tl:')), 'every picture of a run is in a Testing fold, not under Pictures');
  assert.equal(new Set(pics.map((p) => p.src)).size, pics.length, 'no picture twice');
  const where = png.indexOf(ticket.fields.testRuns.find((r) => r.round === 2 && r.item === 1).shot); assert.ok(pics.some((p) => p.src.endsWith(`n=${where}`)), `the picture of line 1, round 2 is number ${where}`);
  assert.ok(pics.every((p) => !/[a-z]-\d+\.png|\/tmp|tsl-/.test(String(p.src)) && !p.src.includes(m.g.dir)), 'no path in an address');
  for (const [, path, body] of d.calls) { assert.ok(!path.includes(m.g.dir) && !JSON.stringify(body ?? '').includes(m.g.dir), `a request holds a path: ${path}`); }
  await d.fire(pics[0], 'error'); assert.ok(!all(d.el, route).includes(pics[0]), 'a picture that does not load is taken out'); assert.ok(/Picture not shown/.test(f[0].textContent), `it says so: ${f[0].textContent}`);
  const off = await shown(ticket, { on: false }); assert.equal(all(off.el, route).length, 0, 'pictures off: names only'); assert.ok(block(off).textContent.includes('r2-1.png'), 'the file name'); assert.ok(!block(off).textContent.includes(m.g.dir), 'the file name, never the folder');
});

test('TSL-T6 s13 a fold the person opened stays open when the ticket is drawn again, and is closed on another ticket', async (t) => {
  const m = made(t, { rounds: [R1, ALL] }); const d = await shown(m.now()); const f = foldBy(block(d), 'Earlier rounds (1)'); f.open = true; await d.fire(f, 'toggle');
  const later = { ...m.now(), name: 'Newer name', updatedAt: new Date(Date.now() + 60_000).toISOString() }; d.p.update(plain(later)); await tick(5);
  assert.ok(foldBy(block(d), 'Earlier rounds (1)').open, 'still open after a redraw'); await d.open({ ...later, key: 'T-0777' }); await tick(5); assert.ok(!foldBy(block(d), 'Earlier rounds (1)').open, 'closed on another ticket');
});

test('TSL-T6 s14 testingOf alone: state, badge, tone, head and rows in sheet order; null where there is no loop', async (t) => {
  const { P } = (await shown(made(t).now())); assert.equal(typeof P.testingOf, 'function', 'DeskPanel.testingOf');
  const ok = plain(P.testingOf(made(t, { rounds: [R1, ALL] }).now())); assert.equal(ok.state, 'matched'); assert.equal(ok.badge, true); assert.equal(ok.tone, 'good'); assert.deepEqual(ok.rows.map((r) => r.mark), ['Match', 'Match', 'Match']);
  const bad = plain(P.testingOf(made(t, { rounds: [R1] }).now())); assert.equal(bad.state, 'mismatch'); assert.equal(bad.badge, false); assert.equal(bad.tone, 'warn'); assert.equal(bad.head, 'Round 1: 2 of 3 match'); assert.deepEqual(bad.rows.map((r) => r.mark), ['Match', 'No match', 'Match']);
  const none = made(t).now(); delete none.fields.testVerdict; assert.equal(P.testingOf(none), null); assert.equal(P.testingOf({ fields: {} }), null);
  const typed = made(t, { rounds: [R1] }).now(); typed.fields.testVerdict.state = 'matched'; typed.fields.testVerdict.matched = 3; const x = plain(P.testingOf(typed)); assert.equal(x.badge, false); assert.equal(x.state, 'open');
});

// ---- REWORK (T-0391 review, test writer B) ----
// TSL-T6 s15 (mutant: one picture is drawn once for the whole block) one picture named by three y lines can be opened under each of the three.
// TSL-T6 s16 (mutant: the failed picture is forgotten on a redraw) a picture that failed to load says "Picture not shown" at once after the ticket is drawn again.
// TSL-T6 s17 (mutant: the page counts a seen text by another rule than the desk) a table of odd seen texts: the desk and the page give the same answer.
import { ODD } from './helpers/tsl-page.mjs';

const route = (n) => n.tagName === 'IMG' && /^\/api\/tickets\/T-\d+\/shot\?n=\d+$/.test(String(n.src ?? ''));
test('TSL-T6 s15 one picture named by three y lines is openable under each of the three', async (t) => {
  const m = made(t); const one = m.g.shot(1, 1); const rev = m.g.need(m.key).sheetRev;
  m.g.store.update(m.key, { addRuns: [1, 2, 3].map((n) => ({ round: 1, item: n, sheetRev: rev, actual: `line ${n} seen on the one joined picture`, match: 'y', shot: one })) }, 'zz-agent1');
  const ticket = m.now(); assert.equal(ticket.fields.testVerdict.state, 'matched', 'the desk takes it'); const d = await shown(ticket, { on: true }); const b = block(d);
  for (const n of [1, 2, 3]) { const f = all(b, (x) => x.tagName === 'DETAILS' && x.dataset?.fold === `tl:${n}`)[0]; assert.ok(f, `the fold of line ${n}`); f.open = true; await d.fire(f, 'toggle'); await tick(5);
    const pics = all(f, route); assert.equal(pics.length, 1, `line ${n}: a picture under its own fold (got ${pics.length})`); assert.ok(!/Picture not shown/.test(f.textContent), `line ${n}: ${f.textContent}`); }
  assert.equal(all(d.el, route).length, 3, 'three drawn, one under each line');
});

test('TSL-T6 s16 a picture that failed to load says "Picture not shown" at once after a redraw, and the others are not touched', async (t) => {
  const m = made(t, { rounds: [full(3)] }); const ticket = m.now(); const d = await shown(ticket, { on: true }); const f1 = () => all(block(d), (x) => x.tagName === 'DETAILS' && x.dataset?.fold === 'tl:1')[0];
  const f2 = () => all(block(d), (x) => x.tagName === 'DETAILS' && x.dataset?.fold === 'tl:2')[0]; for (const f of [f1(), f2()]) { f.open = true; await d.fire(f, 'toggle'); await tick(5); }
  const bad = all(f1(), route)[0]; assert.ok(bad, 'a picture under line 1'); const src = bad.src; await d.fire(bad, 'error'); assert.ok(/Picture not shown/.test(f1().textContent), 'said when it fails');
  d.p.update(plain({ ...ticket, name: 'Newer name', updatedAt: new Date(Date.now() + 60_000).toISOString() })); await tick(5);
  assert.ok(/Picture not shown/.test(f1().textContent), `after the redraw, with no new event, line 1 says: "${f1().textContent}"`); assert.ok(!all(d.el, route).some((x) => x.src === src), 'the failed picture is not asked for again');
  assert.ok(!/Picture not shown/.test(f2().textContent), 'line 2 never failed'); await d.fire(f2(), 'toggle'); await tick(5); assert.equal(all(f2(), route).length, 1, 'line 2 still shows its picture');
});

test('TSL-T6 s17 odd seen texts: the desk takes a y row exactly when the page shows the badge for it', async (t) => {
  const bad = [];
  for (const text of ODD) {
    const m = made(t, { sheet: [SHEET[0]] }); const rev = m.g.need(m.key).sheetRev; let taken = true;
    try { m.g.store.update(m.key, { addRuns: [{ round: 1, item: 1, sheetRev: rev, actual: text, match: 'y', shot: m.g.shot(1, 1) }] }, 'zz-agent1'); } catch { taken = false; }
    const stored = m.g.runs(m.key).length; assert.equal(stored, taken ? 1 : 0, `${JSON.stringify(text)}: refused means nothing stored`);
    if (!taken) continue; const d = await shown(m.now()); const badge = badges(d.el).length === 1; const state = block(d).dataset.state;
    if (!badge) bad.push(`${JSON.stringify(text)}: the desk took the row (verdict ${m.g.verdict(m.key).state}) but the page reads "${state}", head "${head(block(d))}"`);
  }
  assert.deepEqual(bad, [], 'desk and page disagree on a seen text');
});

test('TSL-T6 s16b (mutant: the failed row is told to the first block only) the ticket is drawn again while a picture is on screen, then the picture fails: the row of the NEW block says "Picture not shown"', async (t) => {
  const m = made(t, { rounds: [full(3)] }); const ticket = m.now(); const d = await shown(ticket, { on: true }); const f1 = () => all(block(d), (x) => x.tagName === 'DETAILS' && x.dataset?.fold === 'tl:1')[0];
  f1().open = true; await d.fire(f1(), 'toggle'); await tick(5); assert.equal(all(f1(), route).length, 1, 'a picture is on screen');
  d.p.update(plain({ ...ticket, name: 'Newer name', updatedAt: new Date(Date.now() + 60_000).toISOString() })); await tick(5); f1().open = true; await d.fire(f1(), 'toggle'); await tick(5);
  const img = all(f1(), route)[0]; assert.ok(img, 'the picture is in the new block'); await d.fire(img, 'error'); await tick(5);
  assert.ok(/Picture not shown/.test(f1().textContent), `the new block says: "${f1().textContent}"`); assert.equal(all(f1(), route).length, 0, 'no picture left in the row');
});
