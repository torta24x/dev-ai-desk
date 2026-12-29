// TSL-T1 [sev:high] Dev Desk T-0391: the form of the sheet and of each run, and every refusal, with its code and words.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected
// as an output, we close saying the testing has been successful. If not, then we continue iterating until the expected output
// has been matched in that case."
// TSL-T1 s1 the sheet: 1 to 20 lines, {n, expected}, n whole 1 to 99 not repeated, one plain line of 200 characters at most; sheetBase.
// TSL-T1 s2 a run row: the six keys only, item, actual, match y or n, shot form, sheetRev, round, list size; k = place in the list.
// TSL-T1 s3 (R3) a shot names a real plain file of 1 byte to 4 MB: no link, no folder, no empty file; a y needs its picture.
// TSL-T1 s4 the desk's own keys: testRuns and testVerdict in any PATCH or in a new ticket; a sheet or run write stands alone.
// TSL-T1 s5 who writes (agent or owner), a closed ticket, no sheet yet; all or nothing: one bad row and nothing is stored.
// TSL-T1 s6 (R9) a body that is not an object is refused, never a crash. s7 what is accepted: 200 characters, a joiner, a ~/ path.
// Mutants: the verdict is taken from the body when sent (s4) / y accepted with no shot (s3) / sheetRev not checked (s2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDeskServer } from '../src/server.mjs';
import { AGENT, L1, OWNER, SHEET, VIEWER, rig, refused } from './helpers/tsl-fixture.mjs';

const K = 'T-0001';
const bad = (g, fn, words, reason) => refused(g, K, fn, 'bad_value', words, reason);
const fresh = (t) => { const g = rig(t); g.makePics(); g.example(); return g; };
const SHEET_WORDS = {
  list: 'fields.expectedSheet holds 1 to 20 lines',
  row: 'fields.expectedSheet rows are {n, expected}',
  n: 'fields.expectedSheet line numbers are whole, 1 to 99, and do not repeat',
  line: (n) => `fields.expectedSheet line ${n}: expected must be one plain line, 1 to 200 characters`,
};

test('TSL-T1 s1 a sheet that is not in form is refused with its words, and nothing is stored', (t) => {
  const g = rig(t); g.ticket();
  const write = (list) => () => g.store.update(K, { sheetBase: 0, fields: { expectedSheet: list } }, AGENT);
  const line = (i) => ({ n: i, expected: `line ${i}` });
  for (const [what, list, words] of [
    ['no line', [], SHEET_WORDS.list], ['21 lines', Array.from({ length: 21 }, (_, i) => line(i + 1)), SHEET_WORDS.list], ['not a list', 'one line', SHEET_WORDS.list], ['an object', { n: 1, expected: 'a' }, SHEET_WORDS.list],
    ['a row with a third key', [{ n: 1, expected: 'a', note: 'x' }], SHEET_WORDS.row], ['a row with no expected', [{ n: 1 }], SHEET_WORDS.row], ['a row that is a text', ['a'], SHEET_WORDS.row], ['a null row', [null], SHEET_WORDS.row],
    ['n zero', [{ n: 0, expected: 'a' }], SHEET_WORDS.n], ['n 100', [{ n: 100, expected: 'a' }], SHEET_WORDS.n], ['n 1.5', [{ n: 1.5, expected: 'a' }], SHEET_WORDS.n], ['n as text', [{ n: '1', expected: 'a' }], SHEET_WORDS.n],
    ['n repeated', [line(1), line(1)], SHEET_WORDS.n],
    ['blank text', [{ n: 1, expected: '   ' }], SHEET_WORDS.line(1)], ['empty text', [{ n: 1, expected: '' }], SHEET_WORDS.line(1)], ['201 characters', [line(1), { n: 2, expected: 'x'.repeat(201) }], SHEET_WORDS.line(2)],
    ['a line break', [{ n: 7, expected: 'two\nlines' }], SHEET_WORDS.line(7)], ['a bidi override', [{ n: 1, expected: 'a‮b' }], SHEET_WORDS.line(1)], ['a zero width space', [{ n: 1, expected: 'a​b' }], SHEET_WORDS.line(1)],
    ['a number as text', [{ n: 1, expected: 5 }], SHEET_WORDS.line(1)],
  ]) { const err = refused(g, K, write(list), 'bad_value', words); assert.ok(err.reason, `${what}: a reason of a few words`); }
  assert.equal(g.sheetOf(K), undefined); assert.equal(g.verdict(K), undefined);
});

test('TSL-T1 s1 a sheet write names its base: no base, a text base, a wrong base', (t) => {
  const g = rig(t); g.ticket();
  const words = "a sheet write needs sheetBase: the ticket's fields.testVerdict.sheetRev, or 0 when it has none";
  for (const body of [{ fields: { expectedSheet: SHEET } }, { sheetBase: '0', fields: { expectedSheet: SHEET } }, { sheetBase: null, fields: { expectedSheet: SHEET } }, { sheetBase: 0.5, fields: { expectedSheet: SHEET } }])
    bad(g, () => g.store.update(K, body, AGENT), words, 'Sheet needs sheetBase');
  refused(g, K, () => g.store.update(K, { sheetBase: 3, fields: { expectedSheet: SHEET } }, AGENT), 'stale_sheet', `${K}'s sheet changed since you read it; read it and make the change again`, 'Sheet changed, reload');
});

test('TSL-T1 s2 a run row that is not in form is refused with its words, k is its place in the list', (t) => {
  const g = fresh(t); const ok = (round, item) => ({ round, item, sheetRev: 1, actual: 'seen it', match: 'n' });
  const add = (rows) => () => g.add(K, rows);
  const KEYS = (k) => `addRuns row ${k}: rows are {round, item, sheetRev, actual, match, shot}; expected, by and at are set by the desk`;
  bad(g, add([]), 'addRuns holds 1 to 20 rows');
  bad(g, add(Array.from({ length: 21 }, (_, i) => ok(1, (i % 3) + 1))), 'addRuns holds 1 to 20 rows');
  bad(g, () => g.store.update(K, { addRuns: 'a row' }, AGENT), 'addRuns holds 1 to 20 rows');
  bad(g, () => g.store.update(K, { addRuns: { round: 1 } }, AGENT), 'addRuns holds 1 to 20 rows');
  for (const extra of [{ expected: L1 }, { by: 'zz-owner' }, { at: '2026-12-29T10:00:00.000Z' }, { colour: 'red' }]) bad(g, add([{ ...ok(1, 1), ...extra }]), KEYS(1));
  bad(g, add(['row']), KEYS(1)); bad(g, add([null]), KEYS(1));
  bad(g, add([ok(1, 1), { round: 1, item: 2, sheetRev: 1, actual: 'seen' }]), 'addRuns row 2: match is y or n');
  bad(g, add([ok(1, 1), ok(1, 9)]), 'addRuns row 2: item 9 is not a line of the sheet');
  bad(g, add([{ ...ok(1, 1), item: 0 }]), 'addRuns row 1: item 0 is not a line of the sheet');
  const line = 'addRuns row 1: actual must be one plain line, 1 to 200 characters';
  for (const actual of ['', '   ', 'x'.repeat(201), 'two\nlines', 'a‮b', 5, null]) bad(g, add([{ ...ok(1, 1), actual }]), line);
  for (const match of [true, false, 'yes', 'no', 'Y', 'N', '', null, 1]) bad(g, add([{ ...ok(1, 1), match }]), 'addRuns row 1: match is y or n');
  assert.equal(g.runs(K).length, 0);
});

test('TSL-T1 s2 the sheet of now: an old or a future sheetRev is stale_sheet (mutant: sheetRev not checked)', (t) => {
  const g = fresh(t);
  for (const sheetRev of [0, 2, 7]) refused(g, K, () => g.add(K, [{ round: 1, item: 1, sheetRev, actual: 'seen it', match: 'n' }]), 'stale_sheet', `${K}'s sheet is revision 1; read it and test against it`, undefined);
  for (const sheetRev of ['1', 1.5, null, undefined]) { const err = (() => { try { g.add(K, [{ round: 1, item: 1, sheetRev, actual: 'seen it', match: 'n' }]); } catch (e) { return e; } })(); assert.ok(err && ['stale_sheet', 'bad_value'].includes(err.code), `sheetRev ${sheetRev}`); }
  assert.equal(g.runs(K).length, 0);
});

test('TSL-T1 s2 the round: only the open one, and at most 10 rounds', (t) => {
  const g = fresh(t);
  refused(g, K, () => g.add(K, [{ round: 2, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }]), 'bad_round', 'round 2 is not open; round 1 is', 'Not the open round');
  for (const round of [0, -1, 1.5, '1']) { const err = (() => { try { g.add(K, [{ round, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }]); } catch (e) { return e; } })(); assert.ok(err && ['bad_round', 'bad_value'].includes(err.code), `round ${JSON.stringify(round)} is refused`); }
  assert.equal(g.runs(K).length, 0);
});

test('TSL-T1 s3 (mutant: y accepted with no shot) a y with no picture is refused, and a shot that is not a .png path from / or ~/', (t) => {
  const g = fresh(t); const base = { round: 1, item: 1, sheetRev: 1, actual: 'seen it' };
  bad(g, () => g.add(K, [{ ...base, match: 'y' }]), 'addRuns row 1: match y needs its picture (shot)');
  const form = 'addRuns row 1: shot is a .png path from / or ~/, at most 300 characters';
  for (const shot of ['r1-1.png', 'pics/r1-1.png', './r1-1.png', '/tmp/a.jpg', '/tmp/a.png.txt', '/tmp/a b.png', '/tmp/' + 'x'.repeat(300) + '.png', '', 5, '/tmp/a\n.png', 'https://example.test/a.png', '../a.png'])
    for (const match of ['y', 'n']) bad(g, () => g.add(K, [{ ...base, match, shot }]), form);
  assert.equal(g.runs(K).length, 0);
});

test('TSL-T1 s3 (R3) a shot names a real plain file: no file, a folder, a link, an empty file, a file over 4 MB', (t) => {
  const g = fresh(t); const dir = join(g.dir, 'odd'); mkdirSync(dir); const base = { round: 1, item: 1, sheetRev: 1, actual: 'seen it' };
  const gone = join(dir, 'gone.png'); const folder = join(dir, 'folder.png'); mkdirSync(folder); const empty = join(dir, 'empty.png'); writeFileSync(empty, '');
  const big = join(dir, 'big.png'); writeFileSync(big, ''); truncateSync(big, 4 * 1024 * 1024 + 1); const link = join(dir, 'link.png'); symlinkSync(g.shot(1, 1), link);
  const dangling = join(dir, 'dangling.png'); symlinkSync(join(dir, 'nowhere.png'), dangling);
  for (const file of [gone, folder, empty, big, link, dangling]) for (const match of ['y', 'n'])
    bad(g, () => g.add(K, [{ ...base, match, shot: file }]), `addRuns row 1: no picture file ${file.split('/').pop()}`, 'Picture not found');
  const edge = join(dir, 'edge.png'); writeFileSync(edge, ''); truncateSync(edge, 4 * 1024 * 1024);
  const one = join(dir, 'one.png'); writeFileSync(one, 'x');
  for (const file of [edge, one]) { const g2 = fresh(t); g2.add(K, [{ ...base, match: 'y', shot: file }]); assert.equal(g2.runs(K).length, 1, 'a file of 1 byte and one of 4 MB are enough'); }
  assert.equal(g.runs(K).length, 0);
});

test('TSL-T1 s4 (mutant: the verdict is taken from the body) testRuns and testVerdict are the desk\'s: a value or null in any PATCH is refused', (t) => {
  const g = rig(t); g.ticket(); const withSheet = rig(t); withSheet.makePics(); withSheet.example();
  for (const h of [g, withSheet]) for (const k of ['testRuns', 'testVerdict']) for (const v of [[{ round: 1 }], { state: 'matched', round: 1, matched: 3, of: 3 }, null, 'x', []]) {
    refused(h, K, () => h.store.update(K, { fields: { [k]: v } }, AGENT), 'bad_value', `fields.${k} is set by the desk`, 'Set by the desk');
    refused(h, K, () => h.store.update(K, { fields: { [k]: v } }, OWNER), 'bad_value', `fields.${k} is set by the desk`, 'Set by the desk');
    refused(h, K, () => h.store.update(K, { fields: { blocker: 'x', [k]: v } }, AGENT), 'bad_value', `fields.${k} is set by the desk`);
  }
  const m = withSheet.verdict(K); assert.deepEqual([m.state, m.of, m.matched], ['open', 3, 0]);
});

test('TSL-T1 s4 a new ticket may not carry the three keys: write the sheet after the ticket is made', (t) => {
  const g = rig(t);
  for (const k of ['expectedSheet', 'testRuns', 'testVerdict']) for (const v of [SHEET, null, [], 'x']) {
    let err; try { g.store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Made up', ownerWords: 'made up', fields: { [k]: v } }, OWNER); } catch (e) { err = e; }
    assert.equal(err?.code, 'bad_value', `${k} ${JSON.stringify(v)}`); assert.equal(err.message, `fields.${k}: write the sheet with desk set after the ticket is made`); assert.equal(err.reason, 'After the ticket is made');
  }
  assert.equal(g.store.list().length, 0, 'no ticket was made');
});

test('TSL-T1 s4 a sheet write or a run write stands alone: any other key beside it is refused', (t) => {
  const g = fresh(t); const alone = 'a sheet write or a run write stands alone: send nothing else with it';
  const sheet = { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2) } }; const run = { addRuns: [{ round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }] };
  for (const more of [{ name: 'Another name' }, { prompt: 'x' }, { fields: { blocker: 'x' } }, { priority: 'high' }, { version: 'V2' }])
    for (const base of [sheet, run]) {
      const body = { ...base, ...more, ...('fields' in more && 'fields' in base ? { fields: { ...base.fields, ...more.fields } } : {}) };
      bad(g, () => g.store.update(K, body, AGENT), alone, 'Send it alone');
    }
  bad(g, () => g.store.update(K, { ...run, sheetBase: 1 }, AGENT), alone, 'Send it alone');
  bad(g, () => g.store.update(K, { ...sheet, addRuns: run.addRuns }, AGENT), alone, 'Send it alone');
  bad(g, () => g.store.update(K, { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2), taskType: 'chore' } }, AGENT), alone, 'Send it alone');
  assert.equal(g.runs(K).length, 0); assert.equal(g.sheetOf(K).length, 3);
});

test('TSL-T1 s5 who writes: an agent or an owner; another user, and a name nobody knows, are refused', (t) => {
  const g = fresh(t); const row = [{ round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }];
  refused(g, K, () => g.store.update(K, { addRuns: row }, VIEWER), 'owner_only', `only an agent or an owner writes the test sheet and its runs, not ${VIEWER}`, 'Agents and owners only');
  refused(g, K, () => g.store.update(K, { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2) } }, VIEWER), 'owner_only', `only an agent or an owner writes the test sheet and its runs, not ${VIEWER}`, 'Agents and owners only');
  refused(g, K, () => g.store.update(K, { addRuns: row }, 'zz-nobody'), 'unknown_user');
  g.add(K, row, OWNER); assert.equal(g.runs(K).length, 1, 'an owner may write'); assert.equal(g.runs(K)[0].by, OWNER);
  g.add(K, [{ ...row[0], item: 2 }], AGENT); assert.equal(g.runs(K)[1].by, AGENT);
});

test('TSL-T1 s5 a closed ticket keeps its test record: sheet and run writes are refused', (t) => {
  const g = fresh(t); g.add(K, [{ round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }]);
  const orig = g.ticket({ name: 'The original' });
  g.store.move(K, 'duplicate', AGENT, { duplicateOf: orig }); assert.equal(g.get(K).status, 'duplicate');
  refused(g, K, () => g.add(K, [{ round: 1, item: 2, sheetRev: 1, actual: 'seen it', match: 'n' }]), 'bad_value', `${K} is closed; its test record stays as it is`, 'Ticket is closed');
  refused(g, K, () => g.store.update(K, { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2) } }, OWNER), 'bad_value', `${K} is closed; its test record stays as it is`, 'Ticket is closed');
  refused(g, K, () => g.store.update(K, { sheetBase: 1, fields: { expectedSheet: null } }, OWNER), 'bad_value', `${K} is closed; its test record stays as it is`, 'Ticket is closed');
});

test('TSL-T1 s5 a run before a sheet: no_sheet, with the way to write it', (t) => {
  const g = rig(t); g.ticket();
  refused(g, K, () => g.add(K, [{ round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }]), 'no_sheet', `${K} has no expected sheet; write it first with sheetBase 0`, 'No expected sheet');
});

test('TSL-T1 s5 all or nothing: one good row and one bad row store nothing, the bad one is named by its place', (t) => {
  const g = fresh(t); const good = { round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'y', shot: g.shot(1, 1) };
  bad(g, () => g.add(K, [good, { round: 1, item: 2, sheetRev: 1, actual: 'seen it', match: 'maybe' }]), 'addRuns row 2: match is y or n');
  bad(g, () => g.add(K, [good, { ...good, item: 2, shot: join(g.dir, 'gone.png') }]), 'addRuns row 2: no picture file gone.png');
  refused(g, K, () => g.add(K, [good, { ...good, item: 3, round: 3 }]), 'bad_round', 'round 3 is not open; round 1 is');
  assert.equal(g.runs(K).length, 0); assert.equal(g.verdict(K).matched, 0);
  assert.equal(g.get(K).history.filter((h) => h.action === 'runs').length, 0, 'no history of a refused write');
});

test('TSL-T1 s6 (R9) a body that is not an object is refused as before, never a crash', async (t) => {
  const g = fresh(t);
  for (const body of [null, 'addRuns', 5, [], [{ addRuns: [] }], true]) { let err; try { g.store.update(K, body, AGENT); } catch (e) { err = e; } assert.equal(err?.code, 'bad_value', JSON.stringify(body)); assert.equal(err instanceof TypeError, false); }
  const server = createDeskServer(g.store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  for (const raw of ['null', '"addRuns"', '[]', '5']) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/tickets/${K}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-desk-user': AGENT }, body: raw });
    assert.ok(res.status >= 400 && res.status < 500, `${raw}: ${res.status}`);
  }
});

test('TSL-T1 s7 what is accepted: a line of exactly 200 characters, a joiner, a ~/ picture path, 20 lines', (t) => {
  const g = rig(t); g.makePics(); g.ticket();
  const edge = 'e'.repeat(200); const joiner = 'family \u{1F468}‍\u{1F469} icon';
  g.sheet(K, [{ n: 1, expected: edge }, { n: 2, expected: joiner }, { n: 99, expected: 'last' }]);
  assert.deepEqual(g.sheetOf(K).map((r) => r.n), [1, 2, 99]); assert.equal(g.sheetOf(K)[1].expected, joiner, 'stored as sent');
  g.add(K, [{ round: 1, item: 1, sheetRev: 1, actual: edge, match: 'y', shot: g.shot(1, 1) }]); assert.equal(g.runs(K)[0].actual, edge);
  const home = process.env.HOME; process.env.HOME = g.dir; t.after(() => { process.env.HOME = home; });
  g.add(K, [{ round: 1, item: 2, sheetRev: 1, actual: 'seen it', match: 'y', shot: '~/pics/r1-2.png' }]); assert.equal(g.runs(K)[1].shot, '~/pics/r1-2.png', 'stored as sent');
  const g2 = rig(t); g2.ticket(); g2.sheet(K, Array.from({ length: 20 }, (_, i) => ({ n: i + 1, expected: `line ${i + 1}` })));
  assert.equal(g2.sheetOf(K).length, 20); assert.equal(g2.verdict(K).of, 20);
});
