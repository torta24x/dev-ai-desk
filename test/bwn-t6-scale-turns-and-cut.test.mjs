// BWN-T6 [sev:high] Dev Desk T-0397 (D19): 1,500 rows: the answer is made in portions with a turn between them, cut at 1,000 in the right order, and costs no git call.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T6 s1 the cut at 1,000 (R26): archived-only rows go first, an old live branch is never dropped for a tag; total counts all, more counts the cut.
// BWN-T6 s2 1,000 live branches: the newest 400 are sent, total 1,000, more 600; oldest cut first.
// BWN-T6 s3 the rows are built in portions: counted setImmediate turns, about one for each 50 rows, not one for each row and not none.
// BWN-T6 s4 one answer for two requests at once, and a repeat is kept; now and reading stay fresh.
// BWN-T6 s5 tags are read once for each round, never for each request; a window request makes no other git call.
import { test, mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, H, MIN, NOW, allRows, box, desk, namesOf, repoOf, repoRow } from './helpers/bwn-box.mjs';

const cleanups = []; after(() => { for (const f of cleanups.reverse()) f(); });
const fakeT = { after: (f) => cleanups.push(f) };
const memo = {};
const build = (key, make) => (memo[key] ??= (async () => { const x = box(fakeT, `bwn-t6-${key}-`); x.init('big'); make(x); const d = desk(fakeT, x, [repoRow(x, 'big')]); await d.read(); return { x, d }; })());
const mixed = () => build('mixed', (x) => x.bulk('big', { heads: Array.from({ length: 600 }, (_, i) => [`old/l${i}`, NOW - 20 * DAY - i * MIN]), tags: Array.from({ length: 600 }, (_, i) => [`archive/tagonly/t${i}`, NOW - 5 * DAY - i * MIN]) }));
const many = () => build('many', (x) => x.bulk('big', { heads: Array.from({ length: 1500 }, (_, i) => [`many/b${i}`, NOW - H - i * MIN]) }));
const turns = async (fn) => { let n = 0; const real = globalThis.setImmediate; mock.method(globalThis, 'setImmediate', (...a) => { n += 1; return real(...a); }); try { await fn(); } finally { globalThis.setImmediate.mock.restore(); } return n; };
const tagReads = (d) => d.calls.filter((c) => /for-each-ref/.test(c) && /refs\/tags/.test(c)).length;

test('BWN-T6 s1 the cut at 400: tags go before old live branches, oldest first; the totals count everything', async () => {
  const { d } = await mixed(); const a = await d.window('30'), r = repoOf(a, 'big'), names = namesOf(a, 'big');
  assert.equal(r.rows.length + r.done.length, 1000, 'the cap'); assert.deepEqual([r.counts.window.total, r.counts.window.more, r.counts.window.archived], [600, 0, 600], '600 live, 600 tags: the tags are cut first and do not count in total or more');
  for (let i = 0; i < 600; i += 1) assert.ok(names.includes(`old/l${i}`), `the old live branch l${i} is kept, though every tag is newer`);
  const tags = names.filter((n) => n.startsWith('tagonly/')); assert.equal(tags.length, 400);
  assert.deepEqual(tags.sort(), Array.from({ length: 400 }, (_, i) => `tagonly/t${i}`).sort(), 'the 200 oldest tags are the cut ones');
  assert.deepEqual(r.done.find((x) => x.branch === 'tagonly/t0').when, { at: NOW - 5 * DAY, kind: 'archived-commit' });
});

test('BWN-T6 s2 1,500 live branches: the newest 1,000, 500 more', async () => {
  const { d } = await many(); const a = await d.window('7'), r = repoOf(a, 'big');
  assert.deepEqual([r.counts.window.total, r.counts.window.more, r.counts.window.archived, r.rows.length + r.done.length], [1500, 500, 0, 1000]);
  assert.deepEqual(namesOf(a, 'big'), Array.from({ length: 1000 }, (_, i) => `many/b${i}`).sort(), 'b0 is the newest');
  const ids = allRows(a, 'big').map((x) => x.id); assert.equal(new Set(ids).size, 1000);
});

test('BWN-T6 s3 built in portions of 50 with a turn between, and masked in portions too', async () => {
  const { d } = await many(); let built, a;
  const n = await turns(async () => { built = await d.b.windowed('30', { peek: true }); }); // the reader alone: pick, cut and build
  assert.equal(built.repos[0].rows.length, 1000);
  assert.ok(n >= 19, `1000 rows in portions of 50 need at least 19 turns, got ${n}`); assert.ok(n <= 330, `a turn for each row would be 400 or more, got ${n}`); // measured with the code of 30 Dec: 57, since the pick of 1,000 facts also gives way
  const m = await turns(async () => { a = await d.window('30', {}, '&peek=1'); }); // the build is kept: what is left is the filter and the mask of the viewer
  assert.equal(repoOf(a, 'big').rows.length, 1000); assert.ok(m >= 19 && m <= 330, `the viewer's filter of 400 rows also gives way every 50 rows: ${m}`);
});

test('BWN-T6 s4 one answer for two requests at once; now and reading are fresh', async () => {
  const { d } = await many(); const peek = (id) => d.window(id, {}, '&peek=1'); let one, two;
  d.move(60_000); const alone = await turns(async () => { one = await peek('all'); }); // the keeping time is over: built again
  d.move(60_000); const both = await turns(async () => { two = await Promise.all([peek('all'), peek('all')]); });
  assert.deepEqual(two[0].repos, two[1].repos); assert.equal(repoOf(one, 'big').rows.length + repoOf(one, 'big').done.length, 1000); assert.ok(alone >= 19, `built in portions: ${alone}`);
  assert.ok(both >= 19 && both <= alone * 1.5, `two requests at once make the answer once: ${both} turns for them, ${alone} for one (twice would be about ${alone * 2})`);
  // a repeat inside the keeping time: the same rows, a clock that moved
  const before = await peek('all'); d.move(5000); const after5 = await peek('all');
  assert.equal(after5.now - before.now, 5000, 'now is made again for each answer'); assert.deepEqual(after5.repos, before.repos);
  // reading: a read that goes on shows in the answer at once
  d.move(5 * MIN); let release; const gate = new Promise((r) => { release = r; });
  d.say((file, args, o) => (file === 'git' && args[0] === 'for-each-ref' && !args.includes('refs/tags/archive') ? gate.then(() => d.real(file, args, o)) : undefined));
  void d.b.watch(); await new Promise((r) => setTimeout(r, 50));
  assert.equal((await peek('all')).reading, true, 'a round is running: the answer says so'); assert.equal((await peek('7')).reading, true, 'in every window');
  release(); d.say(null); for (let i = 0; i < 6000 && d.b.view().reading; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await peek('all')).reading, false, 'and when it ends');
});

test('BWN-T6 s5 tags once for each round, no other git call for a window', async () => {
  const { d } = await many(); const peek = (id) => d.window(id, {}, '&peek=1'), t0 = tagReads(d), others0 = d.calls.length - t0;
  for (const id of ['today', '7', '30', 'all', '7', 'all']) await peek(id); d.move(20_000); for (const id of ['today', '7', '30', 'all']) await peek(id);
  assert.ok(tagReads(d) - t0 <= 1, `ten requests made ${tagReads(d) - t0} reads of the tags`); assert.equal(d.calls.length - tagReads(d), others0, 'no other git call for any window request');
  const t1 = tagReads(d); await d.read(); for (const id of ['today', '7', '30', 'all']) await peek(id);
  assert.ok(tagReads(d) - t1 <= 1, `a round and four requests: ${tagReads(d) - t1} reads of the tags`);
});

const nest = () => build('nest', (x) => x.bulk('big', { heads: [...Array.from({ length: 700 }, (_, i) => [`r/b${i}`, NOW - H - i * MIN]), ...Array.from({ length: 400 }, (_, i) => [`o/b${i}`, NOW - 10 * DAY - i * MIN])], tags: Array.from({ length: 700 }, (_, i) => [`archive/t/t${i}`, NOW - 3 * DAY - i * MIN]) }));
const isArchived = (r) => r.state === 'gone' && r.gone === 'archived' && ['archived', 'archived-commit'].includes(r.when.kind);
test('BWN-T6 s6 a wider window never loses a row that a shorter one shows, archived-only rows apart', async () => {
  const { d } = await nest(), sets = {};
  for (const id of ['7', '30', 'all']) { const a = await d.window(id, {}, '&peek=1'); sets[id] = new Set(allRows(a, 'big').filter((r) => !isArchived(r)).map((r) => r.branch)); assert.ok(allRows(a, 'big').length <= 1000, `${id}: the cap`); }
  assert.equal(sets['7'].size, 700, 'the 7 days: the 700 recent ones, and tags in the room that is left');
  for (const n of sets['7']) { assert.ok(sets['30'].has(n), `${n} of 7 days is in 30 days`); assert.ok(sets.all.has(n), `${n} of 7 days is in all`); }
  for (const n of sets['30']) assert.ok(sets.all.has(n) || !n.startsWith('r/'), `${n} of 30 days is in all`);
  const a30 = await d.window('30', {}, '&peek=1'), r = repoOf(a30, 'big');
  assert.deepEqual([r.counts.window.total, r.counts.window.archived], [1100, 700], 'total leaves the 700 tags out; archived counts them before the cut');
  assert.equal(allRows(a30, 'big').filter(isArchived).length, 0, '30 days: the tags are cut first');
});
