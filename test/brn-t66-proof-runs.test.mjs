// BRN-T66 [sev:high] Dev Desk T-0235: each local proof run of a branch is its own tick, and no tick says more than the files prove.
// Owner words (2026-12-24, verbatim): "whatever iteration happened, we should show it in detail there. As of now, it is not clear."
// BRN-T66 s1 the table of real cases (plan 3.3, 1 to 21, 4b, 4c): files read in one go. s2 no tick is green with a red part of its own or with a needed part missing: every subset and every END order of cases 1 and 4b.
// BRN-T66 s3 grouping by END time: 30 minutes, a second result of a part, four shards = one run, overlap; only a green part is carried, with the number of its run.
// BRN-T66 s4 every other file of the folders is ignored. s5 a file belongs to the row that has its commit. s6 the proof cell reads as before.
// BRN-T66 s8 the review of the server part (12-24): a running log stays in its run, a verdict counts once, an own part that never ended is not green, gates that did not run are named, folders outside are not read, at most 5000 logs.
// BRN-T66 s7 results fed one at a time, with restarts: no failed tick is lost or changed, a key never moves, no number is given twice (cases 1, 4, 4b, 13, 16 to 21).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CASES, FED, H, LEDGER_NAME, MIN, a3Log, a4Log, caseOf, clock, e2e, replayReport, runsRig, stampFile } from './brn-runs.mjs';

const G = 'Gates'; const U = 'Unit tests'; const C = 'Changed tests'; const { CASE1, RUN1, RUN2, A3, A4, E, T, REP } = FED;
const NEEDED = [G, U, ...e2e(1, 2, 3, 4)]; const sorted = (x) => [...x].sort(); const partOf = (r, id) => r.parts.find((p) => p.id === id);
const plain = (s) => String(s).split(':')[0]; const need = (s) => (/^test shard/.test(plain(s)) ? U : plain(s)); // a missing part by its name, with or without the reason behind it
const show = (list) => list.map((r) => `${r.key} ${r.result} own[${r.parts.filter((p) => p.from == null).map((p) => `${p.id}=${p.result}`).join(', ')}] from[${r.parts.filter((p) => p.from != null).map((p) => `${p.id}<${p.from}`).join(', ')}] missing[${(r.missing ?? []).join(', ')}] reds[${r.reds}]`).join('\n');
// One tick against what the table expects of it. Only what `want` names is compared.
function same(r, want, k, sha, what) {
  const say = (x) => `${what}, run ${k}: ${x}\n${show([r])}`; assert.equal(r.key, `proof:${sha.slice(0, 8)}:${k}`, say('key')); assert.equal(r.kind, 'proof'); assert.equal(r.sha8, sha.slice(0, 8));
  if (want.result) assert.equal(r.result, want.result, say('result')); if (want.reds) { assert.deepEqual(sorted(r.reds ?? []), sorted(want.reds), say('reds')); assert.equal(r.failed, want.reds.length, say('how many reds')); } if (want.source) assert.equal(r.source, want.source, say('source'));
  for (const [id, v] of Object.entries(want.own ?? {})) { const p = partOf(r, id); assert.ok(p, say(`part ${id}`)); assert.deepEqual([p.result, p.from], [v, null], say(id)); }
  if (want.own && Object.keys(want.own).length > 1) assert.deepEqual(sorted(r.parts.filter((p) => p.from == null).map((p) => p.id)), sorted(Object.keys(want.own)), say('no other part of its own'));
  if (want.from) assert.deepEqual(Object.fromEntries(r.parts.filter((p) => p.from != null).map((p) => [p.id, p.from]).sort()), Object.fromEntries(Object.entries(want.from).sort()), say('carried'));
  if (want.missing) { const got = new Set((r.missing ?? []).map(need)), any = want.missing.includes('e2e'); if (any) { assert.ok([...got].some((x) => /^e2e/.test(x)), say('no e2e is said to be missing')); } assert.deepEqual(sorted([...got].filter((x) => !any || !/^e2e/.test(x))), sorted(want.missing.filter((x) => x !== 'e2e')), say('missing')); }
  for (const w of want.words ?? []) assert.ok((r.missing ?? []).includes(w), say(`the words "${w}"`));
}
const proofs = async (g, name) => (await g.full(name)).proof;
const check = async (g, sha, expect, what) => { const list = await proofs(g); assert.equal(list.length, expect.length, `${what}: ${expect.length} ticks\n${show(list)}`); expect.forEach((want, i) => same(list[i], want, i + 1, sha, what)); return list; };
const after = (steps, min = 5) => Math.max(...steps.map((s) => clock(s.to))) + min * MIN;
// What a kept tick must keep.
const heart = (r) => ({ key: r.key, result: r.result, reds: r.reds, at: r.at, startedAt: r.startedAt, parts: r.parts });

// ---- s1: all files are there when the desk looks for the first time ----
for (const c of CASES.filter((x) => !x.fed)) test(`BRN-T66 s1 case ${c.id}: ${c.what}`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of c.steps) g.feed(sha, s); await g.readAt(c.readAt ? clock(c.readAt) : after(c.steps)); const list = await check(g, sha, c.expect, `case ${c.id}`);
  const row = g.row(LEDGER_NAME).runs.proof; assert.deepEqual(row.map((r) => [r.key, r.result, r.failed]), list.map((r) => [r.key, r.result, r.failed]), 'the row says the same');
});
test('BRN-T66 s1 the time of a tick: the last end and the first start; duration; the whole sha; "Local proof"', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of CASE1) g.feed(sha, s); await g.readAt(after(CASE1)); const [one, two] = await proofs(g);
  assert.deepEqual([one.at, two.at, two.startedAt], [g.at('08:05'), g.at('08:49'), g.at('08:08')]); assert.ok(Math.abs(one.startedAt - g.at('06:47')) < 1000, 'the a3 log starts its "(n s)" before its end'); assert.equal(two.ms, 41 * MIN); assert.deepEqual([one.sha, one.name, one.url, one.n, one.of, one.id, one.head], [sha, 'Local proof', null, 1, 1, null, true]);
});

// ---- s2: every subset and every END order, through the rule itself ----
const readRuns = async (t, steps) => { const g = runsRig(t); const sha = g.tip(); let at = clock('01:00'); for (const s of steps) g.feed(sha, { ...s, from: s.from, to: s.to }); at = after(steps); await g.readAt(at); return proofs(g); };
function sound(list, what) {
  const say = (x) => `${what}: ${x}\n${show(list)}`; assert.ok(list.length > 0, say('no tick at all')); assert.equal(new Set(list.map((r) => r.key)).size, list.length, say('two ticks with one key'));
  list.forEach((r, i) => {
    const k = Number(r.key.split(':')[2]); const own = r.parts.filter((p) => p.from == null); if (own.some((p) => p.result === 'failed')) assert.equal(r.result, 'failed', say(`run ${k} has a red part`));
    if (r.result === 'passed') { for (const id of NEEDED) assert.ok(partOf(r, id)?.result === 'passed' || partOf(r, 'Whole replay')?.result === 'passed', say(`run ${k} is green without ${id}`)); assert.deepEqual(r.missing, [], say('green with a missing part')); }
    if (own.some((p) => ['stopped', 'unread', 'running'].includes(p.result))) assert.notEqual(r.result, 'passed', say(`run ${k} is green with an own part that never ended`));
    if (r.result === 'failed') assert.ok(r.reds.length > 0, say(`run ${k} is red without a name`));
    for (const p of r.parts.filter((x) => x.from != null)) { // only the newest earlier own result, and only a green one
      const from = list.slice(0, i).findLast((x) => x.parts.some((y) => y.id === p.id && y.from == null)); assert.ok(from, say(`${p.id} is carried from nowhere`)); assert.equal(p.from, Number(from.key.split(':')[2]), say(`${p.id}: from the newest`)); assert.equal(partOf(from, p.id).result, 'passed', say(`${p.id}: a red or stopped part was carried`)); assert.equal(p.result, 'passed');
    }
  });
}
// The results of a case as files with END times one minute apart, in the order that is given; each lasts 5 minutes, so all of one part each stand in one run.
const KINDS_1 = [['a4', 1], ['e2e', 4], ['a3', 1], ['test', 4]]; const KINDS_4B = [['a4', 1], ['e2e', 3], ['red', 1], ['a3', 1], ['again', 1]];
function* orders(kinds) { // each subset, each order; equal shards take their numbers in turn, for their names change nothing
  const left = new Map(kinds); const line = [];
  function* go() { if (line.length) yield [...line]; for (const [k, n] of left) if (n) { left.set(k, n - 1); line.push(k); yield* go(); line.pop(); left.set(k, n); } } yield* go();
}
const stepsOf = (order, a3) => { const n = { e2e: 0, test: 0 }; return order.map((k, i) => { const from = 6 * 60 + i, to = from + 5, at = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; if (k === 'a4') return A4(at(to)); if (k === 'a3') return A3(at(from), at(to), a3); if (k === 'red') return E(4, at(from), at(to), 'red'); if (k === 'again') return E(4, at(from), at(to)); n[k] += 1; return (k === 'e2e' ? E : T)(n[k], at(from), at(to)); }); };
test('BRN-T66 s2 the lists hold every subset and every order; equal shards count once, and the real order of case 1 is there', () => {
  const four = [...orders(KINDS_4B)], one = [...orders(KINDS_1)]; assert.equal(four.filter((x) => x.length === 7).length, 5040 / 6); assert.equal(one.filter((x) => x.length === 10).length, 3628800 / (24 * 24)); assert.equal(new Set(four.map(String)).size, four.length); assert.ok(one.some((x) => String(x) === 'a4,e2e,e2e,e2e,e2e,a3,test,test,test,test'));
});
// All of them through the rule (walkSha): in one go, and one result at a time as the desk does, where each round knows only what was kept before.
const groupsOf = (order, a3Red) => { const n = { e2e: 0, test: 0 }; return order.map((k, i) => { const end = 1_800_000_000 + i * 60, one = (src, parts, reds = [], fam = {}) => ({ src, parts, hold: [], start: end - 300, from: end - 300, end, running: false, guess: 0, reds, n: fam, sig: src[0] === 'a' ? `0:${i + 1}:abcdef12` : null }); if (k === 'a4') return one('a4', [['Changed tests', 'passed']]); if (k === 'a3') return one('a3', [['Gates', 'passed'], ['Unit tests', a3Red ? 'failed' : 'passed']], a3Red ? ['vitest'] : []);
  const fam = k === 'test' ? 'test' : 'e2e'; const nr = k === 'red' || k === 'again' ? 4 : n[k] += 1; const id = `${fam} shard ${nr}/4`; return one(`20261220-${String(100000 + i)}`, [[id, k === 'red' ? 'failed' : 'passed']], k === 'red' ? [id] : [], { e2e: 4, test: 4 }); }); };
for (const [name, kinds, red] of [['1', KINDS_1, true], ['4b', KINDS_4B, false]]) test(`BRN-T66 s2 and s7, case ${name}: every subset in every END order, read in one go and one at a time: no false green, and no failed tick is lost or loses a red`, { timeout: 300_000 }, async () => {
  const { proofRun, walkSha } = await import('../src/branch-runs.mjs'); const sha8 = 'abcdef12'; let n = 0; const tell = (list) => list.map((x) => proofRun(x.k, x.entry));
  for (const order of orders(kinds)) {
    const groups = groupsOf(order, red); const what = order.join(' '); sound(tell(walkSha({ sha8, groups: structuredClone(groups) }).list), `in one go: ${what}`);
    const kept = {}; let last = 0, held = [], open = {}, fed = [], reds = new Map();
    for (let i = 0; i < groups.length; i++) { const got = walkSha({ sha8, kept: structuredClone(kept), last, groups: structuredClone(groups.slice(0, i + 1)), held, open }); for (const [k, e] of got.keep) { kept[k] = e; last = Math.max(last, k); } held = got.held; open = got.open ?? {}; last = Math.max(last, got.last ?? 0); fed = tell(got.list); const by = new Map(fed.map((r) => [r.key, r])); for (const [key, was] of reds) { const r = by.get(key); assert.ok(r && r.result === 'failed' && was.every((x) => r.reds.includes(x)), `${what}, after ${i + 1}: ${key}\n${show(fed)}`); } reds = new Map(fed.filter((r) => r.result === 'failed').map((r) => [r.key, r.reds])); }
    sound(fed, `one at a time: ${what}`); n += 1;
  } assert.ok(n > 1000, `${n} orders`);
});
for (const [name, kinds, a3, share] of [['1', KINDS_1, { vitest: 'fail' }, 397], ['4b', KINDS_4B, {}, 43]]) test(`BRN-T66 s2 case ${name}: no false green, by the files, over a spread of its subsets and orders`, { timeout: 300_000 }, async (t) => {
  const list = [...orders(kinds)]; const g = runsRig(t); let n = 0; const picked = list.filter((_, i) => i % share === 0); assert.ok(picked.length >= 30, `${picked.length} orders`);
  for (let from = 0; from < picked.length; from += 30) { // thirty branches at a time: 40 files a round are read, so the desk is asked until all are in
    const part = picked.slice(from, from + 30).map((order, i) => ({ order, name: `work/order-${name}-${from + i}`, steps: stepsOf(order, a3) })); g.now = Math.max(g.now, g.day) + 3 * H; const base = g.now - g.day; for (const x of part) { x.sha = g.git(2 * H, 'commit-tree', g.git(0, 'write-tree'), '-p', g.base, '-m', x.name); g.put(x.name, x.sha); for (const s of x.steps) g.feed(x.sha, { ...s, from: base + clock(s.from) - 6 * H, to: base + clock(s.to) - 6 * H }); } g.now += 30 * MIN;
    for (let i = 0; i < 9; i++) await g.readAt(g.now - g.day + 3 * MIN); for (const x of part) { sound(await proofs(g, x.name), `order ${x.order.join(' ')}`); n += 1; }
    for (const x of part) g.drop(x.name);
  } assert.equal(n, picked.length);
});

// ---- s3: the grouping ----
test('BRN-T66 s3 thirty minutes after the last end is one run, thirty-one is the next', async (t) => {
  for (const [from, want] of [['07:10', 1], ['07:11', 2]]) { const list = await readRuns(t, [E(1, '06:00', '06:40'), E(2, from, '07:30')]); assert.equal(list.length, want, `starts ${from}\n${show(list)}`); }
});
test('BRN-T66 s3 the gap is counted from the last END of the run, not from the start of the last result', async (t) => {
  const list = await readRuns(t, [E(1, '06:00', '06:10'), E(2, '06:05', '08:00'), E(3, '08:29', '09:00')]); assert.equal(list.length, 1, show(list));
});
test('BRN-T66 s3 the order is by END: a long run that started first and ends last does not stand first', async (t) => {
  const list = await readRuns(t, [E(1, '06:30', '06:40'), E(1, '06:50', '07:00', 'red'), A3('06:00', '07:20')]); assert.deepEqual(list.map((r) => r.result), ['partial', 'failed'], show(list)); assert.deepEqual([partOf(list[0], G)?.from, partOf(list[1], G)?.from], [null, 1], `the a3 joins the oldest run that lets it in and is carried on\n${show(list)}`);
});
test('BRN-T66 s3 the unit tests are one part: a test shard after an a3 that ran them is the next run; without them in a3 it joins; shards join each other', async (t) => {
  const two = await readRuns(t, [A3('06:00', '06:40'), T(1, '06:41', '06:50')]); assert.equal(two.length, 2, show(two)); const one = await readRuns(t, [A3('06:00', '06:40', { vitest: 'skip' }), T(1, '06:41', '06:50'), T(2, '06:42', '06:51'), T(3, '06:43', '06:52'), T(4, '06:44', '06:53')]); assert.equal(one.length, 1, show(one)); assert.equal(partOf(one[0], U).result, 'passed');
  const three = await readRuns(t, [T(1, '06:41', '06:50'), T(2, '06:42', '06:51'), T(3, '06:43', '06:52')]); assert.equal(three.length, 1); assert.notEqual(partOf(three[0], U)?.result, 'passed', 'three of four shards are not the unit tests'); assert.ok(three[0].missing.some((x) => need(x) === U));
});
test('BRN-T66 s3 a red shard of four makes the part red, and its name is the red', async (t) => {
  const [r, ...more] = await readRuns(t, [T(1, '06:41', '06:50'), T(2, '06:42', '06:51', 'red'), T(3, '06:43', '06:52'), T(4, '06:44', '06:53')]); assert.equal(more.length, 0); assert.deepEqual([r.result, r.reds, partOf(r, U).result], ['failed', ['test shard 2/4'], 'failed']);
});
test('BRN-T66 s3 only what a run did itself is carried on, and a red result in between stops it', async (t) => {
  const list = await readRuns(t, [...caseOf('4b').steps, E(1, '16:30', '16:50', 'red'), E(2, '18:00', '18:30')]); assert.deepEqual(list.map((r) => r.result), ['failed', 'passed', 'failed', 'partial'], show(list)); const last = list[3];
  assert.equal(partOf(last, 'e2e shard 3/4').from, 1, 'from the run that did it, not from the one that carried it'); assert.equal(partOf(last, 'e2e shard 4/4').from, 2); assert.equal(partOf(last, 'e2e shard 1/4'), undefined); assert.ok(last.missing.includes('e2e shard 1/4: failed in run 3, not run again'), last.missing.join(' | '));
});
test('BRN-T66 s3 a whole replay or a stamp stands for its own run only', async (t) => {
  const list = await readRuns(t, [caseOf('9').steps[0], E(1, '09:00', '09:20')]); assert.equal(list.length, 2, show(list)); assert.equal(list[0].result, 'passed'); assert.ok(!partOf(list[1], 'Whole replay'), 'never carried'); assert.notEqual(list[1].result, 'failed');
});
test('BRN-T66 s3 a replay that is green and not stamped is no whole proof', async (t) => { const [r] = await readRuns(t, [REP('06:00', '08:00', { checks: 'green', 'e2e shard 1/4': 'green' })]); assert.equal(r.result, 'partial'); assert.ok(r.missing.some((x) => need(x) === G)); });

// ---- s4, s5, s6 ----
test('BRN-T66 s4 other files of the folders give no tick: a5, shard logs, stages, hand runs, near names', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const s8 = sha.slice(0, 8); const red = a3Log({ sha, vitest: 'fail' });
  for (const n of ['a5.log', 'a5-s1.log', 'a5d.log', 'a5r2.log', 't1.log', 'stages3.log', 'a3fast.log', 'a3-vitest.log', 'a3-r1-nodocker.log', 'a4b.log', 'a4-git.log', 'all.log', 'a3.log.1', 'a3.log.gz', 'A3.log']) g.put2(join(g.preflight, `${s8}-${n}`), red, g.at('06:00'));
  g.put2(join(g.preflight, `x${s8}-a3.log`), red, g.at('06:00')); g.put2(join(g.preflight, `${sha}-a3.log`), red, g.at('06:00')); const rep = replayReport({ sha, jobs: { 'e2e shard 1/4': 'red' }, startedAt: g.at('05:00'), endedAt: g.at('06:00') }); for (const n of ['replay-20261220.json', 'replay-20261220-064824.json.bak', 'replay-20261220-0648.json', 'myreplay-20261220-064824.json']) g.put2(join(g.replays, n), rep, g.at('06:00'));
  await g.readAt('07:00'); assert.deepEqual(await proofs(g), []); assert.deepEqual(g.row(LEDGER_NAME).runs.proof, []); g.feed(sha, A4('07:01')); await g.readAt('07:10'); assert.equal((await proofs(g)).length, 1, 'and the real one beside them does');
});
test('BRN-T66 s4 a broken report, an empty log and a link are no tick and stop nothing', async (t) => {
  const g = runsRig(t); const sha = g.tip(); g.put2(join(g.replays, 'replay-20261220-010101.json'), '{"sha":', g.at('06:00')); g.put2(join(g.replays, 'replay-20261220-010102.json'), { sha, jobs: 'none', result: 'green', stamped: true }, g.at('06:00')); g.put2(join(g.replays, 'replay-20261220-010103.json'), { sha: '../../x', jobs: [], result: 'green', stamped: true }, g.at('06:00')); g.feed(sha, E(1, '06:00', '06:30'));
  await g.readAt('07:00'); const list = await proofs(g); assert.equal(list.length, 1, show(list)); assert.equal(list[0].result, 'partial');
});
test('BRN-T66 s5 the commit decides: an older own commit is a tick with head false; the commit of another branch and the branch name in the report do not count', async (t) => {
  const g = runsRig(t); const sha = g.tip(LEDGER_NAME, 2); const old = g.git(0, 'rev-parse', `${sha}^`); const other = g.tip('feature/2026-12-19-lamp-posts');
  g.put2(join(g.replays, 'replay-20261220-222222.json'), replayReport({ stamp: '20261220-222222', sha: `${sha.slice(0, 8)}${'0'.repeat(32)}`, jobs: { 'e2e shard 1/4': 'red' }, startedAt: g.at('06:00'), endedAt: g.at('06:20') }), g.at('06:20')); // another commit with the same first eight
  g.feed(old, E(1, '06:00', '06:30', 'red')); g.feed(other, E(2, '06:00', '06:31', 'red')); g.feed(sha, E(3, '06:40', '06:50')); await g.readAt('07:00');
  assert.deepEqual((await proofs(g)).map((r) => [r.sha8, r.head, r.result]), [[old.slice(0, 8), false, 'failed'], [sha.slice(0, 8), true, 'partial']]); assert.deepEqual((await proofs(g, 'feature/2026-12-19-lamp-posts')).map((r) => r.sha8), [other.slice(0, 8)], 'its report names the other branch, its sha does not');
});
test('BRN-T66 s6 the proof cell is what it was: a stages log, a stamp, a tried replay; the new files do not change it', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const cell = () => { const { s, word, tone } = g.row(LEDGER_NAME).cells.proof; return [s, word, tone]; }; await g.readAt('06:00'); const none = cell(); g.feed(sha, E(1, '06:00', '06:30', 'red')); g.feed(sha, A3('06:00', '06:31', { vitest: 'fail' })); await g.readAt('07:00'); assert.deepEqual(cell(), none, 'a3 and reports are ticks, not the cell');
  g.put2(join(g.preflight, `${sha.slice(0, 8)}-stages.log`), 'A3 start 08:23:13\nA3 rc=1 08:42:08\n', g.at('07:10')); await g.readAt('07:15'); assert.equal(cell()[0], 'failed'); g.put2(join(g.replayHome, 'green', `${sha}.json`), stampFile({ sha, endedAt: g.at('07:20') }), g.at('07:20')); await g.readAt('07:30'); assert.equal(cell()[0], 'green');
});

// ---- s7: one result at a time ----
for (const id of ['1', '4', '4b', '13', '15']) for (const restart of [false, true]) test(`BRN-T66 s7 case ${id} one result at a time${restart ? ', the desk started anew after each' : ''}: a failed tick stays as it was, and the end is the table`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); const c = caseOf(id); const red = new Map(), key = []; let done = null;
  for (const [i, s] of c.steps.entries()) {
    g.feed(sha, s); await g.readAt(clock(s.to) + 30_000); const list = await proofs(g); sound(list, `case ${id} after step ${i + 1}`);
    for (const [k, was] of red) { const r = list.find((x) => x.key === k); assert.ok(r, `after step ${i + 1} the failed tick ${k} is gone\n${show(list)}`); assert.equal(r.result, 'failed'); for (const x of was.reds) assert.ok(r.reds.includes(x), `the red ${x} is gone`); if (list.length > was.of) assert.deepEqual(heart(r), was.last ?? heart(r)); was.last = heart(r); was.of = list.length; }
    for (const r of list) if (r.result === 'failed' && !red.has(r.key)) red.set(r.key, { reds: r.reds, of: list.length, last: heart(r) }); assert.deepEqual(list.map((r) => r.key).slice(0, key.length), key, 'the keys stay'); key.splice(0, key.length, ...list.map((r) => r.key)); if (restart) g.start(); done = list;
  }
  c.expect.forEach((want, i) => same(done[i], want, i + 1, sha, `case ${id}, fed`)); assert.equal(done.length, c.expect.length, show(done));
});
test('BRN-T66 s7 case 16: the a3 log is replaced and the desk starts with an empty memory: the kept ticks do not change, the new one stands behind them', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of CASE1) g.feed(sha, s); await g.readAt('08:55'); const was = (await check(g, sha, [RUN1, RUN2], 'before')).map(heart); g.feed(sha, A3('09:01', '10:00')); g.start(); await g.readAt('10:05');
  const list = await check(g, sha, [RUN1, RUN2, { result: 'passed', reds: [], own: { [G]: 'passed', [U]: 'passed' }, from: Object.fromEntries(e2e(1, 2, 3, 4).map((x) => [x, 1])), missing: [] }], 'after'); assert.deepEqual(list.slice(0, 2).map(heart), was);
});
test('BRN-T66 s7 case 16 with the third a3 still running and a restart in the middle: no key moves, no two are alike', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of CASE1) g.feed(sha, s); await g.readAt('08:55'); const was = (await proofs(g)).map(heart); g.feed(sha, A3('09:01', '09:10', { end: 'none' })); await g.readAt('09:12'); let list = await proofs(g); const keys = [1, 2, 3].map((k) => `proof:${sha.slice(0, 8)}:${k}`); assert.deepEqual(list.map((r) => r.key), keys, show(list)); assert.deepEqual([list[2].result, list[2].startedAt], ['running', null]);
  g.start(); await g.readAt('09:20'); list = await proofs(g); assert.deepEqual(list.map((r) => r.key), keys); assert.equal(list[2].result, 'running'); g.feed(sha, A3('09:01', '10:00')); g.start(); await g.readAt('10:05'); list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[keys[0], 'failed'], [keys[1], 'passed'], [keys[2], 'passed']], show(list)); assert.deepEqual(list.slice(0, 2).map(heart), was);
});
test('BRN-T66 s7 every file is gone and the desk starts anew: the ended runs are all still there', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const paths = CASE1.map((s) => g.feed(sha, s)); await g.readAt('08:55'); const was = (await proofs(g)).map(heart); assert.equal(was.length, 2); for (const p of paths) g.remove(p); g.start(); await g.readAt('09:10'); assert.deepEqual((await proofs(g)).map(heart), was); assert.deepEqual((await proofs(g)).map((r) => r.source), ['kept', 'kept']);
});
test('BRN-T66 s7 runs that were cut from the kept list give their number to nobody', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of CASE1) g.feed(sha, s); await g.readAt('08:55'); assert.equal((await proofs(g)).length, 2); g.feed(sha, E(1, '09:40', '09:50', 'red')); await g.readAt('09:55'); assert.equal((await proofs(g)).at(-1).key, `proof:${sha.slice(0, 8)}:3`);
  const st = g.state(); const log = st.runlog.alpha[LEDGER_NAME]; assert.equal(log.last[sha.slice(0, 8)], 3); log.proof = {}; writeFileSync(g.file, JSON.stringify(st)); g.start(); g.feed(sha, A3('10:30', '11:00')); await g.readAt('11:05'); const keys = (await proofs(g)).map((r) => Number(r.key.split(':')[2])); assert.ok(keys.every((k) => k >= 4), `numbers ${keys}: 1, 2 and 3 were given`); assert.ok(keys.includes(4)); assert.equal(new Set(keys).size, keys.length);
});
const START17 = [A3('06:40', '07:20'), E(1, '06:41', '07:38'), E(2, '06:42', '07:39'), E(3, '06:43', '07:40')];
for (const [what, late, want] of [['green: the same tick turns passed', E(4, '06:44', '07:55'), ['passed']], ['red: the same tick turns failed', E(4, '06:44', '07:55', 'red'), ['failed']], ['started forty minutes later: a second tick', E(4, '08:20', '08:50'), ['partial', 'passed']]]) for (const restart of [false, true]) test(`BRN-T66 s7 case 17${restart ? ' with a restart' : ''}: a kept partial run and a late shard 4, ${what}`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of START17) g.feed(sha, s); await g.readAt('07:45'); const [one, ...more] = await proofs(g); assert.equal(more.length, 0); assert.deepEqual([one.result, one.missing.map(plain)], ['partial', e2e(4)]); assert.ok(Object.keys(g.state().runlog.alpha[LEDGER_NAME].proof).length === 1, 'it is kept');
  if (restart) g.start(); g.feed(sha, late); await g.readAt(clock(late.to) + 5 * MIN); const list = await proofs(g); assert.deepEqual(list.map((r) => r.result), want, show(list)); assert.equal(list[0].key, one.key); if (want[0] === 'failed') assert.deepEqual(list[0].reds, ['e2e shard 4/4']);
});
test('BRN-T66 s7 a failed kept run may only gain a red; a passed one is closed; an older end that is in no kept run is not drawn', async (t) => {
  const g = runsRig(t); const sha = g.tip(); g.feed(sha, E(1, '06:00', '06:30', 'red')); await g.readAt('06:35'); g.feed(sha, E(2, '06:10', '06:40', 'red')); await g.readAt('06:45'); let [r, ...more] = await proofs(g); assert.equal(more.length, 0); assert.deepEqual([r.result, sorted(r.reds)], ['failed', e2e(1, 2)]); g.feed(sha, E(3, '06:10', '06:50')); await g.readAt('06:55'); [r, ...more] = await proofs(g); assert.equal(more.length, 0); assert.deepEqual([r.result, sorted(r.reds)], ['failed', e2e(1, 2)], 'a green part heals nothing');
  g.feed(sha, E(4, '06:00', '06:20')); await g.readAt('07:00'); [r, ...more] = await proofs(g); assert.equal(more.length, 0, 'it ended before the newest kept end'); assert.equal(partOf(r, 'e2e shard 4/4'), undefined);
});
test('BRN-T66 s7 case 18: an a3 that is silent for 45 minutes runs; it is one tick from the first look to its verdict', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const key = `proof:${sha.slice(0, 8)}:1`; g.feed(sha, A4('06:52')); g.feed(sha, A3('06:47', '07:05', { end: 'none' })); for (const at of ['07:06', '07:50', '08:03']) { await g.readAt(at); const list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[key, 'running']], `${at}\n${show(list)}`); assert.equal(Object.keys(g.state().runlog?.alpha?.[LEDGER_NAME]?.proof ?? {}).length, 0, 'a run with a running part is not kept'); if (at === '07:50') g.start(); }
  g.feed(sha, A3('06:47', '08:05')); await g.readAt('08:10'); const list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[key, 'partial']], show(list)); assert.equal(partOf(list[0], C).result, 'passed'); assert.equal(partOf(list[0], U).result, 'passed');
});
test('BRN-T66 s7 case 19: last.json names another shard: a report without a verdict still runs', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const key = `proof:${sha.slice(0, 8)}:1`; const S = '20261220-070003'; g.feed(sha, E(1, '06:48', '07:38')); g.feed(sha, E(2, '06:49', '07:39')); g.feed(sha, REP('06:50', '07:00', { 'e2e shard 3/4': null }, { result: null, stamp: S })); g.feed(sha, { ...E(4, '06:51', '07:40'), last: 'dead' });
  await g.readAt('07:42'); let list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[key, 'running']], show(list)); g.start(); await g.readAt('07:46'); assert.deepEqual((await proofs(g)).map((r) => [r.key, r.result]), [[key, 'running']]);
  g.feed(sha, { ...E(3, '06:50', '07:52'), stamp: S }); await g.readAt('07:55'); list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[key, 'partial']], show(list)); assert.deepEqual(sorted(list[0].missing.map(need)), sorted([G, U])); for (const id of e2e(1, 2, 3, 4)) assert.equal(partOf(list[0], id).result, 'passed');
});
test('BRN-T66 s7 a report without a verdict: its own runner is alive = running for hours; dead = stopped at once', async (t) => {
  for (const [last, want] of [['alive', 'running'], ['dead', 'stopped']]) { const g = runsRig(t); const sha = g.tip(); g.feed(sha, REP('06:00', '06:10', { 'e2e shard 1/4': null }, { result: null, last })); await g.readAt('07:00'); assert.deepEqual((await proofs(g)).map((r) => r.result), [want], last); }
});
for (const restart of [false, true]) test(`BRN-T66 s7 case 20${restart ? ' with a restart' : ''}: a stop that was only guessed takes the real result of the same file; a final one does not`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); const key = `proof:${sha.slice(0, 8)}:`; g.feed(sha, A3('06:00', '06:10', { end: 'none' })); await g.readAt('09:05'); assert.deepEqual((await proofs(g)).map((r) => r.result), ['running'], 'five minutes before the three hours'); await g.readAt('09:15'); let list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[`${key}1`, 'stopped']], show(list)); assert.equal(partOf(list[0], G).guessed, true);
  const kept = Object.values(g.state().runlog.alpha[LEDGER_NAME].proof)[0].at(-1).find((p) => p[0] === G); assert.deepEqual([kept[1], kept[4], kept[5]], ['stopped', 'a3', 1]); if (restart) g.start(); g.feed(sha, A3('06:00', '09:30')); await g.readAt('09:35'); list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[`${key}1`, 'partial']], show(list)); assert.ok(!partOf(list[0], G).guessed);
  if (restart) g.start(); g.feed(sha, A3('09:40', '10:20', { vitest: 'fail' })); await g.readAt('10:25'); list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[`${key}1`, 'partial'], [`${key}2`, 'failed']], `after a final result the same file is a new tick\n${show(list)}`);
});
for (const restart of [false, true]) test(`BRN-T66 s7 case 21${restart ? ' with a restart in the middle' : ''}: two runs of one commit are open: the second is kept only after the first, the late shard joins the first`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); const keys = [1, 2].map((k) => `proof:${sha.slice(0, 8)}:${k}`); const S = '20261220-070003'; const kept = () => Object.keys(g.state().runlog?.alpha?.[LEDGER_NAME]?.proof ?? {}).sort();
  const steps = [A4('06:52'), E(1, '06:48', '07:38'), E(2, '06:49', '07:39'), E(4, '06:51', '07:41')]; g.feed(sha, REP('06:50', '06:50', { 'e2e shard 3/4': null }, { result: null, stamp: S })); for (const s of steps) { g.feed(sha, s); await g.readAt(clock(s.to) + 20_000); const l = await proofs(g); assert.deepEqual(l.map((r) => [r.key, r.result]), [[keys[0], 'running']], show(l)); }
  g.feed(sha, A4('07:50')); await g.readAt('07:53'); let list = await proofs(g); assert.deepEqual(list.map((r) => r.key), keys, `the second a4 is run 2\n${show(list)}`); assert.equal(list[0].result, 'running'); assert.deepEqual(kept(), [], 'run 2 has ended but run 1 has not: neither is kept');
  if (restart) { g.start(); await g.readAt('07:57'); list = await proofs(g); assert.deepEqual(list.map((r) => r.key), keys, `after the restart\n${show(list)}`); assert.equal(list[0].result, 'running'); assert.deepEqual(kept(), []); }
  g.feed(sha, { ...E(3, '06:50', '08:00'), stamp: S }); await g.readAt('08:05'); list = await proofs(g); assert.deepEqual(list.map((r) => r.key), keys, show(list)); assert.deepEqual(sorted(list[0].parts.filter((p) => p.from == null).map((p) => p.id)), sorted([C, ...e2e(1, 2, 3, 4)]), `the late shard belongs to run 1\n${show(list)}`); assert.deepEqual(list[1].parts.filter((p) => p.from == null).map((p) => p.id), [C]); assert.deepEqual(kept(), keys); assert.deepEqual([list[0].at, list[1].at], [g.at('08:00'), g.at('07:50')]);
});
test('BRN-T66 s7 the order in which files appear in one look changes nothing', async (t) => {
  const looks = []; for (const turn of [0, 3, 7]) { const g = runsRig(t); const sha = g.tip(); const list = [...CASE1.slice(turn), ...CASE1.slice(0, turn)]; for (const s of turn === 7 ? list.toReversed() : list) g.feed(sha, s); await g.readAt('08:55'); looks.push((await proofs(g)).map((r) => ({ ...heart(r), key: r.key.slice(-1), at: r.at - g.day, startedAt: r.startedAt - g.day }))); } assert.deepEqual(looks[1], looks[0]); assert.deepEqual(looks[2], looks[0]); assert.equal(looks[0].length, 2);
});
test('BRN-T66 s7 what is kept is only names, numbers and times', async (t) => { const g = runsRig(t); const sha = g.tip(); for (const s of CASE1) g.feed(sha, s); await g.readAt('08:55'); assert.equal((await proofs(g)).length, 2); const log = JSON.stringify(JSON.parse(readFileSync(g.file, 'utf8')).runlog); assert.doesNotMatch(log, /srv|made-up|\.log/); });

// ---- s8: the review of the server part, 2026-12-24 ----
for (const restart of [false, true]) test(`BRN-T66 s8 case 18 continued${restart ? ' with restarts' : ''}: the a3 writes its vitest line an hour after the a4 and still belongs to the same run`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); const key = (k) => `proof:${sha.slice(0, 8)}:${k}`; g.feed(sha, A4('06:52')); const look = async (at, want) => { await g.readAt(at); const list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), want, `${at}\n${show(list)}`); if (restart) g.start(); return list; };
  g.feed(sha, A3('06:47', '07:05', { end: 'none' })); await look('07:06', [[key(1), 'running']]); await look('07:50', [[key(1), 'running']]); g.feed(sha, A3('06:47', '07:52', { end: 'late', vitest: 'fail' })); await look('07:55', [[key(1), 'running']]); await look('08:02', [[key(1), 'running']]);
  g.feed(sha, A3('06:47', '08:05', { vitest: 'fail' })); const [r] = await look('08:06', [[key(1), 'failed']]); assert.deepEqual(r.reds, ['vitest']); assert.equal(partOf(r, C).result, 'passed'); g.feed(sha, E(1, '09:00', '09:30', 'red')); await look('09:35', [[key(1), 'failed'], [key(2), 'failed']]);
});
test('BRN-T66 s8 case 18 seen for the first time an hour after the a4: still one run', async (t) => {
  const g = runsRig(t); const sha = g.tip(); g.feed(sha, A4('06:52')); g.feed(sha, A3('06:47', '07:52', { end: 'late' })); await g.readAt('07:55'); let list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[`proof:${sha.slice(0, 8)}:1`, 'running']], show(list)); g.feed(sha, A3('06:47', '08:05')); await g.readAt('08:06'); list = await proofs(g); assert.deepEqual(list.map((r) => [r.key, r.result]), [[`proof:${sha.slice(0, 8)}:1`, 'partial']], show(list));
});
test('BRN-T66 s8 a number that was shown is given: a running tick that went away takes its number with it', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const s8 = sha.slice(0, 8); const path = g.feed(sha, A3('06:47', '07:05', { end: 'none' })); await g.readAt('07:06'); assert.deepEqual((await proofs(g)).map((r) => [r.key, r.result]), [[`proof:${s8}:1`, 'running']]); assert.equal(g.state().runlog?.alpha?.[LEDGER_NAME]?.last?.[s8], 1, 'the number is remembered from the first look');
  g.remove(path); await g.readAt('07:15'); assert.deepEqual(await proofs(g), []); g.start(); g.feed(sha, E(1, '08:00', '08:30', 'red')); await g.readAt('08:35'); assert.deepEqual((await proofs(g)).map((r) => r.key), [`proof:${s8}:2`]);
});
for (const restart of [false, true]) test(`BRN-T66 s8 one verdict is one result${restart ? ', with restarts' : ''}: lines written after it, a new file time or a copied folder make no new run; a real re-run does`, async (t) => {
  const g = runsRig(t); const sha = g.tip(); const s8 = sha.slice(0, 8); for (const s of CASE1) g.feed(sha, s); await g.readAt('08:55'); const was = (await proofs(g)).map(heart); assert.equal(was.length, 2); const a3 = join(g.preflight, `${s8}-a3.log`), a4 = join(g.preflight, `${s8}-a4.log`); const same = async (at, what) => { if (restart) g.start(); await g.readAt(at); const list = await proofs(g); assert.deepEqual(list.map(heart), was, `${what}\n${show(list)}`); };
  const touch = (path, at) => utimesSync(path, g.at(at) / 1000, g.at(at) / 1000); touch(a3, '09:00'); await same('09:05', 'a3: a new time'); g.put2(a3, `${readFileSync(a3, 'utf8')} ELIFECYCLE  Command failed with exit code 1.\ncap-watchdog: PEAK 9.1G\n`, g.at('09:30')); await same('09:35', 'a3: lines after the verdict'); touch(a4, '12:00'); await same('12:05', 'a4: a new time');
  g.feed(sha, A3('12:10', '13:00', { vitest: 'fail' })); await g.readAt('13:05'); const list = await proofs(g); assert.equal(list.length, 3, `the same verdict with its own seconds is a run of its own\n${show(list)}`); assert.equal(list[2].result, 'failed');
});
test('BRN-T66 s8 lines after the verdict while its run is still open: no second run either', async (t) => {
  const g = runsRig(t); const sha = g.tip(); g.feed(sha, REP('06:50', '06:55', { 'e2e shard 3/4': null }, { result: null })); g.feed(sha, A3('06:40', '07:00')); await g.readAt('07:05'); assert.deepEqual((await proofs(g)).map((r) => r.result), ['running']); const a3 = join(g.preflight, `${sha.slice(0, 8)}-a3.log`); g.put2(a3, `${readFileSync(a3, 'utf8')}cap-watchdog: PEAK 9.1G\n`, g.at('07:20')); await g.readAt('07:25'); const list = await proofs(g); assert.equal(list.length, 1, show(list));
});
const GREEN = [A3('06:40', '07:20'), E(1, '06:41', '07:21'), E(2, '06:42', '07:22'), E(3, '06:43', '07:23'), E(4, '06:44', '07:24')];
test('BRN-T66 s8 an interrupted replay with no shard of its own, after a green run: stopped, never green', async (t) => {
  const list = await readRuns(t, [...GREEN, REP('08:30', '08:40', {}, { result: 'interrupted' })]); assert.deepEqual(list.map((r) => r.result), ['passed', 'stopped'], show(list)); sound(list, 'interrupted');
});
test('BRN-T66 s8 an a4 that never reached a test, after a green run: partial, never green', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of GREEN) g.feed(sha, s); g.feed(sha, A4('08:40', 'docker')); await g.readAt('12:00'); const list = await proofs(g); assert.deepEqual(list.map((r) => r.result), ['passed', 'partial'], show(list)); sound(list, 'docker error');
});
test('BRN-T66 s8 a PASS that says gates did not run: Gates is passed and says how many, also from the kept run', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const paths = [A3('06:40', '07:20', { notRun: 3 }), ...GREEN.slice(1)].map((s) => g.feed(sha, s)); await g.readAt('07:30'); const told = async () => { const list = await proofs(g); assert.equal(list.length, 1, show(list)); const p = partOf(list[0], G); return [list[0].result, p.result, p.note]; }; assert.deepEqual(await told(), ['passed', 'passed', '3 gates did not run']); for (const p of paths) g.remove(p); g.start(); await g.readAt('07:40'); assert.deepEqual(await told(), ['passed', 'passed', '3 gates did not run']);
  const [plainRun] = await readRuns(t, GREEN); assert.equal(partOf(plainRun, G).note, ''); const [fast] = await readRuns(t, [A3('06:00', '06:10', { vitest: 'skip' })]); assert.equal(partOf(fast, G).note, '3 gates did not run');
});
test('BRN-T66 s8 a preflight red by another gate while vitest passed: the run is red and names the gate, "Other checks" when the log names none; a later clean preflight is green', async (t) => {
  const shards = [E(1, '06:41', '07:21'), E(2, '06:42', '07:22'), E(3, '06:43', '07:23'), E(4, '06:44', '07:24')];
  for (const [named, red] of [[true, 'lint-made-up'], [false, 'Other checks']]) {
    const g = runsRig(t); const sha = g.tip(); for (const s of [A3('06:40', '07:20', { blocking: ['lint-made-up'] }), ...shards]) g.feed(sha, s);
    if (!named) { const path = join(g.preflight, `${sha.slice(0, 8)}-a3.log`); g.put2(path, readFileSync(path, 'utf8').replace(/(PREFLIGHT: FAIL).*/, '$1'), g.at('07:20')); }
    await g.readAt('07:30'); const [r, ...more] = await proofs(g); assert.equal(more.length, 0); assert.deepEqual([r.result, r.reds, partOf(r, G).result, partOf(r, U).result], ['failed', [red], 'failed', 'passed'], show([r]));
    g.feed(sha, A3('08:30', '09:10')); await g.readAt('09:15'); const list = await proofs(g); assert.deepEqual(list.map((x) => [x.result, x.reds]), [['failed', [red]], ['passed', []]], show(list)); assert.equal(partOf(list[1], 'e2e shard 1/4').from, 1);
  }
});
test('BRN-T66 s8 a replay folder that is a link to somewhere else is not read; a real one beside it is', async (t) => {
  const g = runsRig(t, {}); const root = join(g.top, 'trees'), out = join(g.top, 'outside'); for (const d of [join(root, 'one', 'ci'), join(root, 'two'), join(out, 'ci')]) mkdirSync(d, { recursive: true }); symlinkSync(out, join(root, 'linked')); symlinkSync(join(out, 'ci'), join(root, 'two', 'ci')); g.config = ((of) => () => { const c = of(); c.branches.replayRoots = [join(root, '*', 'ci')]; return c; })(g.config); g.start(); const sha = g.tip();
  const put = (dir, stamp, job) => g.put2(join(dir, `replay-${stamp}.json`), replayReport({ stamp, sha, jobs: { [job]: 'red' }, startedAt: g.at('06:00'), endedAt: g.at('06:30') }), g.at('06:30')); put(join(out, 'ci'), '20261220-000009', 'e2e shard 2/4'); await g.readAt('06:35'); assert.deepEqual(await proofs(g), [], 'only behind links'); put(join(root, 'one', 'ci'), '20261220-000001', 'e2e shard 1/4'); await g.readAt('06:40'); const list = await proofs(g); assert.deepEqual(list.map((r) => r.reds), [['e2e shard 1/4']], show(list));
});
test('BRN-T66 s8 over 5000 logs: the 5000 newest are read, and the desk is ready after them', { timeout: 200_000 }, async (t) => {
  const g = runsRig(t); const { openProofs } = await import('../src/branch-runs.mjs'); const now = g.at('12:00'); const name = (i) => `${(0x10000000 + i).toString(16)}-a4.log`; for (let i = 0; i < 5010; i++) g.put2(join(g.preflight, name(i)), a4Log(), now - i * 1000);
  const read = new Set(); const p = openProofs({ preflightDir: g.preflight, replayRoots: [], replayHome: g.replayHome, home: g.top, now: () => now, everyMs: H, maxFiles: 1000, onRead: (path) => read.add(path.split('/').at(-1)) }); for (let i = 0; i < 9 && !p.ready; i++) await p.round(); assert.equal(p.ready, true); assert.equal(read.size, 5000); assert.ok(read.has(name(0)) && read.has(name(4999)) && !read.has(name(5000)) && !read.has(name(5009)), 'the newest');
});
