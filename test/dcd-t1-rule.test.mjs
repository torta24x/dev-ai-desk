// DCD-T1 [sev:high] Dev Desk T-0450: the pure rule (src/decide-rule.mjs): when does a ticket wait on the owner, and what does its page entry say.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T1 s1 every row of the table of C1, through waitsOnOwner. s2 the same through decisionsFor, each ticket with its own last move.
// DCD-T1 s3 the count rule. s4 the order of pages (field first, then the last live row of the file) and the field taken away by an archived or closed row.
// DCD-T1 s5 the question order and its clean-up. s6 no key but the five of an entry, url only with state link.
// Planted faults and the assert that catches each one:
//  drop the word check (blocker object with no word waits)        -> s1 "{ what, fix } with no word" and "text needs owner word" (null)
//  take the row's open for a row of 2 keys                        -> s3 "two keys: no count"
//  skip the answered list                                         -> s1 "K in answered, no at" (status, answered)
//  skip the "at" compare                                          -> s1 "at BEFORE the last move" (status, missing)
//  treat an archived row with no archivedAt as answered           -> s1 "archived row, no archivedAt" (missing)
//  "desk" from limitStop alone                                    -> s1 "waiting_owner with limitStop and no blocker" (status, missing)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AFTER, BEFORE, T0, addr, clean, entryOf, href, json, keyRows, many, row, rule, tk } from './helpers/dcd-kit.mjs';

clean();
const E = (waits, state, extra = {}) => ({ waits, state, ...extra });
const BLOCK = { what: 'needs a lamp sample', solution: 'send one lamp', word: 'lamp sent' };
const LINK = (id = 'r1', extra = {}) => E('page', 'link', { url: href(id), question: 'Made-up page', ...extra }); // C1: with no question of its own, the title of the page

test('DCD-T1 s1 each row of the table: status, page, blocker, answered, archived, desk', async () => {
  const at = { movedAt: T0 };
  assert.deepEqual(await entryOf(tk(), []), E('status', 'missing'), 'waiting_owner, no page, no blocker');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: many(10), open: 6 })]), LINK(), 'a live row of 10 keys, open 6: link, no count');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: keyRows('T-0001'), open: 2 })]), LINK('r1', { count: 2 }), 'K alone, open 2');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [{ key: 'T-0001', open: 3 }, ...keyRows('T-0002', 'T-0003', 'T-0004', 'T-0005')], open: 5 })]), LINK('r1', { count: 3 }), 'own open 3 in a row of 5');
  // answered list
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [], answered: keyRows('T-0001') })], at), E('status', 'answered'), 'K in answered, no at: always');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [], answered: [{ key: 'T-0001', at: T0 }] })], at), E('status', 'answered'), 'at not before the last move');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [], answered: [{ key: 'T-0001', at: AFTER }] })], at), E('status', 'answered'), 'at after the last move');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [], answered: [{ key: 'T-0001', at: BEFORE }] })], at), E('status', 'missing'), 'at BEFORE the last move, no live row');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [], answered: [{ key: 'T-0001', at: 'not a time' }] })], at), E('status', 'answered'), 'an at that is no time counts as no at');
  assert.equal(await entryOf(tk({ status: 'building' }), [row({ tickets: [], answered: keyRows('T-0001') })], at), null, 'K only in answered, status building, no word');
  // archived rows: only with archivedAt, compared to the last move
  for (const [what, archivedAt, want] of [['archivedAt after the last move', AFTER, 'answered'], ['archivedAt before it', BEFORE, 'missing'], ['no archivedAt', null, 'missing'], ['archivedAt that is no time', 'soon', 'missing']]) {
    assert.deepEqual(await entryOf(tk(), [row({ archived: true, archivedAt })], at), E('status', want), `archived row, ${what}`);
  }
  // review 2027-01-02: a page put away with questions still open has answered nothing; neither has a ticket of it with open questions of its own
  assert.deepEqual(await entryOf(tk(), [row({ archived: true, archivedAt: AFTER, open: 2 })], at), E('status', 'missing'), 'archived with 2 open: not answered');
  assert.deepEqual(await entryOf(tk(), [row({ archived: true, archivedAt: AFTER, tickets: [{ key: 'T-0001', open: 1 }] })], at), E('status', 'missing'), 'archived, 1 open at this ticket: not answered');
  assert.deepEqual(await entryOf(tk(), [row({ archived: true, archivedAt: AFTER, open: 0 })], at), E('status', 'answered'), 'archived with 0 open: answered');
  // Junior issue, text blocker
  const junior = tk({ status: 'building', category: 'Junior issue' }, { blocker: 'No access to the room' });
  assert.equal(await entryOf(junior, []), null, 'a text blocker never waits');
  assert.deepEqual(await entryOf(junior, [row()]), LINK(), 'a live row names the junior issue: page, link');
  // blocker words
  assert.equal(await entryOf(tk({ status: 'building' }, { blocker: { what: 'needs a lamp', fix: 'buy a lamp' } }), []), null, '{ what, fix } with no word');
  assert.equal(await entryOf(tk({ status: 'building' }, { blocker: { what: 'needs a lamp', word: '   ' } }), []), null, 'a blank word is no word');
  assert.equal(await entryOf(tk({ status: 'building' }, { blocker: 'needs owner word' }), []), null, 'text "needs owner word"');
  assert.deepEqual(await entryOf(tk({ status: 'building' }, { blocker: BLOCK }), []), E('blocker', 'missing', { question: BLOCK.what }), 'a word: blocker, missing');
  assert.deepEqual(await entryOf(tk({ status: 'building' }, { blocker: BLOCK, limitStop: '2027-01-01' }), []), E('blocker', 'desk', { question: BLOCK.what }), 'blocker with limitStop: desk');
  assert.deepEqual(await entryOf(tk({ status: 'waiting_owner' }, { limitStop: '2027-01-01' }), []), E('status', 'missing'), 'waiting_owner with limitStop and no blocker: not desk');
  assert.deepEqual(await entryOf(tk({ status: 'building' }, { blocker: BLOCK }), [row({ tickets: [], answered: keyRows('T-0001') })], at), E('blocker', 'answered', { question: BLOCK.what }), 'a blocker whose key is answered');
  // row kinds
  assert.deepEqual(await entryOf(tk(), [row({ notice: true })]), E('status', 'missing'), 'a notice row is not live');
  assert.deepEqual(await entryOf(tk(), [row({ notice: true, tickets: [], answered: keyRows('T-0001') })], at), E('status', 'missing'), 'a notice row is not answered either');
  assert.deepEqual(await entryOf(tk(), [row({ open: 0 })]), E('status', 'answered'), 'a row of open 0: answered');
  assert.deepEqual(await entryOf(tk(), [row({ tickets: [{ key: 'T-0001', open: 0 }, ...keyRows('T-0002')], open: 4 })]), E('status', 'answered'), 'K own open 0: answered');
  for (const status of ['done', 'duplicate']) assert.equal(await entryOf(tk({ status }, { blocker: BLOCK }), [row()]), null, `${status} with a live row`);
  const other = ['https:', '', 'art.example.test', 'x'].join('/');
  for (const [what, url] of [['http', addr('r1').replace('https:', 'http:')], ['another host', other], ['claude.ai.evil.test', addr('r1', 'claude.ai.evil.test')]]) assert.deepEqual(await entryOf(tk(), [row({ url })]), E('status', 'missing'), `row url ${what}: that row is not there`);
  // the field
  const field = { decide: { url: addr('f1') } };
  assert.deepEqual(await entryOf(tk({ status: 'building' }, field), []), E('page', 'link', { url: href('f1') }), 'fields.decide good, in no row: page, link, no count');
  assert.deepEqual(await entryOf(tk({ status: 'building' }, field), [row({ url: addr('f1'), archived: true, archivedAt: BEFORE, tickets: [] })]), null, 'the same url in an archived row: the field is not there');
  assert.deepEqual(await entryOf(tk({ status: 'building' }, { decide: { url: 'http://claude.ai/x' } }), []), null, 'a bad field url is no page');
});

test('DCD-T1 s2 decisionsFor: only keys with an entry, each ticket with its own last move', async () => {
  const { decisionsFor, waitsOnOwner } = await rule(); const hosts = ['claude.ai'];
  const tickets = [tk({ key: 'T-0001' }), tk({ key: 'T-0002', status: 'building' }), tk({ key: 'T-0003', status: 'building' }), tk({ key: 'T-0004', status: 'done' }, { blocker: BLOCK }), tk({ key: 'T-0005' }), tk({ key: 'T-0006' })];
  const rows = [row({ tickets: keyRows('T-0002', 'T-0004'), open: 3 }), row({ url: addr('r2'), tickets: [], answered: [{ key: 'T-0005', at: BEFORE }, { key: 'T-0006', at: AFTER }] })];
  const got = json(decisionsFor(tickets, rows, { hosts, movedAt: { 'T-0005': T0, 'T-0006': T0 } }));
  assert.deepEqual(Object.keys(got).sort(), ['T-0001', 'T-0002', 'T-0005', 'T-0006'], 'T-0003 (building, no word) and T-0004 (done) have none');
  assert.deepEqual(got['T-0001'], E('status', 'missing')); assert.deepEqual(got['T-0002'], LINK('r1'), 'two keys in the row: no count');
  assert.deepEqual(got['T-0005'], E('status', 'missing'), 'answered at BEFORE his own last move'); assert.deepEqual(got['T-0006'], E('status', 'answered'), 'answered at AFTER his own last move');
  for (const t of tickets) assert.deepEqual(json(waitsOnOwner(t, rows, { hosts, movedAt: { 'T-0005': T0, 'T-0006': T0 }[t.key] })) ?? null, got[t.key] ?? null, `${t.key}: one rule, two doors`);
  assert.deepEqual(decisionsFor([], [], { hosts, movedAt: {} }), {}, 'nothing in, an empty map out'); assert.deepEqual(decisionsFor(tickets.slice(2, 4), [], { hosts, movedAt: {} }), {});
});

test('DCD-T1 s3 count: own open first; the row open only when the row holds one key in all', async () => {
  const one = (r, k = {}) => entryOf(tk(k), [r]);
  assert.equal((await one(row({ tickets: [{ key: 'T-0001', open: 3 }], open: 9 }))).count, 3, 'own open wins over the row');
  assert.equal((await one(row({ tickets: keyRows('T-0001'), open: 4 }))).count, 4, 'K alone: the row open');
  assert.ok(!('count' in (await one(row({ tickets: keyRows('T-0001', 'T-0002'), open: 4 })))), 'two keys: no count (fault: the row open of a row of 2)');
  assert.ok(!('count' in (await one(row({ tickets: keyRows('T-0001'), answered: keyRows('T-0002'), open: 4 })))), 'one key in tickets, one in answered: two keys, no count');
  assert.equal((await one(row({ tickets: keyRows('T-0001'), answered: keyRows('T-0001'), open: 4 }))).count, 4, 'the same key in both is one key');
  assert.ok(!('count' in (await one(row({ tickets: keyRows('T-0001'), open: null })))), 'no open known: no count key');
  assert.ok(!('count' in (await entryOf(tk({ status: 'building' }, { decide: { url: addr('f9') } }), [row({ url: addr('r7'), tickets: keyRows('T-0001'), open: 7 })]))), 'the field gives no count');
});

test('DCD-T1 s4 order: the field first, else the last live row of the file; an archived or closed row with the field url takes the field away', async () => {
  const f = { decide: { url: addr('f1'), question: 'From the field?' } };
  const two = [row({ url: addr('a1'), title: 'first' }), row({ url: addr('a2'), title: 'second' })];
  assert.equal((await entryOf(tk(), two)).url, href('a2'), 'the last live row in the file is first');
  assert.equal((await entryOf(tk({}, f), two)).url, href('f1'), 'the field before any row');
  assert.equal((await entryOf(tk({}, { decide: { url: 'http://claude.ai/x' } }), two)).url, href('a2'), 'a bad field is skipped');
  assert.equal((await entryOf(tk(), [row({ url: addr('a1') }), row({ url: addr('a2'), archived: true, archivedAt: BEFORE }), row({ url: addr('a3'), notice: true })])).url, href('a1'), 'archived and notice rows are not live pages');
  assert.deepEqual(await entryOf(tk({}, f), [row({ url: addr('f1'), open: 0, tickets: [] })]), E('status', 'missing'), 'a row of open 0 with the field url takes the field away');
  assert.deepEqual(await entryOf(tk({}, f), [row({ url: addr('f1'), open: 0 })]), E('status', 'answered'), 'the same row names K: answered');
  assert.deepEqual(await entryOf(tk({}, f), [row({ url: addr('f1'), archived: true, archivedAt: AFTER, tickets: [] })], { movedAt: T0 }), E('status', 'missing'), 'an archived row with the url and no K: the field is gone, K is not answered by it');
});

test('DCD-T1 s5 question: field, row entry, blocker what, row title; one line, control characters to a space, cut at 160', async () => {
  const f = { decide: { url: addr('f1'), question: 'Field question?' }, blocker: { ...BLOCK, what: 'Blocker what' } };
  const r = (q) => row({ title: 'Row title', tickets: [{ key: 'T-0001', question: q }] });
  assert.equal((await entryOf(tk({}, f), [r('Row question?')])).question, 'Field question?');
  const nof = { blocker: { ...BLOCK, what: 'Blocker what' } };
  assert.equal((await entryOf(tk({}, nof), [r('Row question?')])).question, 'Row question?');
  assert.equal((await entryOf(tk({}, nof), [r(undefined)])).question, 'Blocker what');
  assert.equal((await entryOf(tk({}, {}), [r(undefined)])).question, 'Row title');
  assert.equal((await entryOf(tk({ status: 'building' }, nof), [])).question, 'Blocker what', 'a blocker with no page: its what');
  assert.equal((await entryOf(tk({}, { blocker: 'text what' }), [r(undefined)])).question, 'Row title', 'a text blocker is not read for the question');
  assert.equal((await entryOf(tk({}, {}), [r('first\nsecond\tthird')])).question, 'first second third');
  assert.equal((await entryOf(tk({}, {}), [r('q'.repeat(300))])).question.length, 160);
  const none = await entryOf(tk(), []); assert.ok(!('question' in none), 'a missing entry with nothing to say has no question key');
});

test('DCD-T1 s6 no key but the five; url only with state link; text is never markup', async () => {
  const many6 = [tk(), tk({ status: 'building' }, { blocker: BLOCK }), tk({ status: 'building' }, { blocker: BLOCK, limitStop: 'x' }), tk({}, { decide: { url: addr('f1'), question: '<b>x</b>' } })];
  for (const t of many6) for (const rows of [[], [row()], [row({ tickets: [], answered: keyRows('T-0001') })], [row({ open: 0 })]]) { const e = await entryOf(t, rows); if (e) assert.ok(['waits', 'state'].every((k) => k in e)); }
  const e = await entryOf(tk({}, { decide: { url: addr('f1'), question: '<b>x</b>' } }), []); assert.equal(e.question, '<b>x</b>', 'kept as text for the page to draw by textContent');
  const { decisionsFor } = await rule();
  const leak = json(decisionsFor([tk()], [{ ...row(), slug: 'zzslugmark', owner_session: 'zzownersessionmark', note: 'zznotemark' }], { hosts: ['claude.ai'], movedAt: {} }));
  assert.ok(!JSON.stringify(leak).includes('zz'), 'nothing of the row is spread into the entry');
});
