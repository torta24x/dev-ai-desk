// CLK-T7 [sev:high] Dev Desk T-0328: the Activity card on the page's beat: one round, few requests, and nothing a person does is lost.
// Owner words (29 Dec, verbatim): "the values on the board number, the activity number, the machine has to reflect what is happening underneath at the same time"
// §1 three beats in one round: the graph three times, each list and the usage once (R13) · §2 a new round: the lists again · §3 lists of another round: nothing is drawn, 2 more tries, the word
// §4 one time on the bar, the clock's own · §5 a beat with no change draws nothing again · §6 a typed search and an open agent panel are the same nodes after a changed beat (R18)
// §7 a collector that hangs in its round does not hold the page: first load, a beat and a window pick (R8) · §8 one of the reads fails: header and card keep the old pair · §9 a lost read is given up (R9)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, differs, openDesk, openPage } from './helpers/clk-page.mjs';

const GRAPH = /^\/api\/flow(\?|$)/, AGENTS = /^\/api\/flow\/agents\?state=all/, TASKS = /^\/api\/flow\/tasks/, USAGE = /^\/api\/flow\/usage/;
async function card(t, { n = 6, desk = openDesk(t), ...more } = {}) { const page = await openPage(t, { desk, front: 'activity', before: () => desk.round(n), ...more }); await page.pass(100); return { desk, page }; }
const tally = (page, from) => Object.fromEntries([['graph', GRAPH], ['agents', AGENTS], ['tasks', TASKS], ['usage', USAGE]].map(([k, re]) => [k, page.sent.slice(from).filter((c) => re.test(c.path)).length]));

test('CLK-T7 §1 §2 inside one round only the graph is asked; a new round asks each list once more', async (t) => {
  const { desk, page } = await card(t); await page.pass(10_000); let from = page.sent.length; await page.pass(30_000); const same = tally(page, from); assert.deepEqual([same.agents, same.tasks, same.usage], [0, 0, 0]); assert.ok(same.graph >= 3 && same.graph <= 5, `${same.graph} graph reads in 3 beats (the repo chips ask one more in 30 s)`);
  await desk.round(3); from = page.sent.length; await page.pass(10_000); const next = tally(page, from); assert.deepEqual([next.agents, next.tasks, next.usage], [1, 1, 1]); assert.deepEqual(page.numbers(), { header: 3, figure: 3, chip: 3, list: 3 });
});

test('CLK-T7 §3 lists that never match the graph: nothing is drawn, two more tries, then the old numbers with the word', async (t) => {
  const { desk, page } = await card(t); const was = page.numbers(); await desk.round(3); page.net.answer = (p) => (AGENTS.test(p) && /stamp=1/.test(p) ? answer(200, { round: 7, settled: true, rows: [] }) : null); const from = page.sent.length; await page.pass(12_000);
  assert.deepEqual(page.numbers(), was, 'header and card keep one old pair'); assert.equal(tally(page, from).agents, 3); assert.match(page.text('#upd'), /^not updated since 08:37:05/); page.net.answer = () => null; await page.pass(10_000); assert.equal(page.numbers().list, 3); assert.ok(!differs(page.numbers()));
});

test('CLK-T7 §4 one time on the bar, the same as in the header, and no "every"', async (t) => {
  const { page } = await card(t); page.net.delay = () => 1500; await page.pass(3000); /* slow reads: the time is the beat's, not the moment the card's own answer came */ for (let i = 0; i < 3; i++) { assert.equal(page.doc.querySelectorAll('.fupd').length, 1); assert.equal(page.text('.fupd').replace(/^Updated /, 'updated '), page.text('#upd')); assert.doesNotMatch(page.text('.fupd'), /every/); await page.pass(10_000); } assert.equal(page.text('.fupd'), 'Updated 08:37:35');
});

test('CLK-T7 §5 a beat in the same round makes no row and no box of the graph new; the time goes on', async (t) => {
  const { desk, page } = await card(t); const all = () => [...page.doc.querySelectorAll('.fagents .frow'), ...page.doc.querySelectorAll('.fstage svg')[0].kids]; const was = all(); assert.ok(was.length > 6); await page.pass(20_000); const now = all(); assert.equal(now.length, was.length); now.forEach((n, i) => assert.ok(n === was[i], `node ${i}`)); assert.equal(page.text('.fupd'), 'Updated 08:37:25');
  await desk.round(5); await page.pass(10_000); assert.ok(all()[1] !== was[1], 'a new round is drawn');
});

test('CLK-T7 §6 a typed search, an open agent panel and a window pick outlive a changed beat', async (t) => {
  const { desk, page } = await card(t); const find = page.doc.querySelector('.fsearch'); find.value = 'agent 2'; page.b.fire(find, 'input'); find.focus(); await page.pass(1000); await page.press(page.doc.querySelector('[data-agent-row="zz-1"]')); await page.pass(500); const panel = page.doc.querySelector('.apanel'); assert.ok(panel?.isConnected); find.focus();
  await desk.round(4); await page.pass(20_000); assert.equal(page.numbers().header, 4); assert.ok(page.doc.querySelector('.fsearch') === find); assert.equal(find.value, 'agent 2'); assert.ok(page.doc.activeElement === find); assert.ok(page.doc.querySelector('.apanel') === panel && panel.isConnected); assert.match(page.text('.fsearchn'), /1 of 1/);
});

test('CLK-T7 §7 a collector that hangs in its round: the page still opens, goes on and answers a pick', async (t) => {
  const desk = openDesk(t); const { page } = await card(t, { desk, before: async () => { await desk.round(6); desk.state.running = true; } }); await page.pass(3000); assert.deepEqual(page.numbers(), { header: 6, figure: 6, chip: 6, list: 6 }); assert.match(page.text('#upd'), /^updated /);
  await page.pass(20_000); assert.match(page.text('#upd'), /^updated 08:37:2/); const pick = page.doc.querySelector('.fwinsel'); pick.value = '24h'; page.b.fire(pick, 'change'); await page.pass(3000); assert.match(page.sent.filter((c) => AGENTS.test(c.path)).at(-1).path, /window=24h/); assert.equal(pick.value, '24h'); assert.ok(!differs(page.numbers()));
});

test('CLK-T7 §8 one read fails, the board or the graph: header and card keep the old pair, and go on together', async (t) => {
  for (const [name, re] of [['the graph', GRAPH], ['the board', /^\/api\/board/], ['a list', AGENTS]]) await t.test(name, async (t2) => {
    const { desk, page } = await card(t2); const was = page.numbers(); page.net.fail = (p) => re.test(p); await desk.round(3); await page.pass(20_000); assert.deepEqual(page.numbers(), was, 'not half new'); assert.match(page.text('#upd'), /^not updated since 08:37:05/); page.net.fail = () => false; await page.pass(10_000); assert.deepEqual(page.numbers(), { header: 3, figure: 3, chip: 3, list: 3 });
  });
});

test('CLK-T7 §9 a graph read that never ends is given up: the next beats read again', async (t) => {
  const { desk, page } = await card(t); let hang = true; page.net.delay = (p) => (hang && GRAPH.test(p) ? 3_600_000 : 0); await desk.round(3); await page.pass(20_000); assert.equal(page.numbers().header, 6); hang = false; await page.pass(20_000); assert.deepEqual(page.numbers(), { header: 3, figure: 3, chip: 3, list: 3 }); assert.match(page.text('#upd'), /^updated /);
});
