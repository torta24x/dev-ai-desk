// CLK-T2 [sev:high] Dev Desk T-0328: the measured fault of 29 Dec, played again: header 13 beside an Activity card that says 15.
// Owner words (29 Dec, verbatim): "the whole dashboard need to refresh at a specific rate, and at that rate the values on the board number, the
// activity number, the machine has to reflect what is happening underneath at the same time. So bot h of them have to be in sync."
// The case (live desk, 08:37:35 to 08:39:36 IST, one sample a second, 122 samples): rounds of 15, 13, 11, 11 and 10 agents that end half a second after
// the :05 and the :35, so just after the card has read and before the header reads. A real desk server and its kept list; the page's own script and cards.
// §1 Activity in front: header, figure line, "Active now" and the list say one number in every sample · §2 Board in front: header, figure line, the sum of
// "running n" on the tiles, and the narrow Activity while there is one (R17) · §3 a round that ends between two reads of one beat: never a mixed pair
// §4 a person picks a window or searches just after a new round: the header comes along (R1)
// §5 Activity comes to the front after a new round: old numbers never stand beside the header
// CLK_BASE=1 runs the page without the clock, with the timers of bc500e6: §1 and §2 are red there at 08:37:45 with header 13 and card 15.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { differs, ist, openDesk, openPage } from './helpers/clk-page.mjs';

const ROUNDS = [['08:37:05.500', 15], ['08:37:35.500', 13], ['08:38:05.500', 11], ['08:38:35.500', 11], ['08:39:05.500', 10]];
async function replay(t, front) {
  const desk = openDesk(t, { tickets: 9 }); const page = await openPage(t, { desk, front, before: () => desk.round(15) }); const samples = [], rounds = [...ROUNDS];
  for (let at = ist('08:37:06'); at < ist('08:39:37'); at += 1000) {
    while (rounds.length && ist(rounds[0][0]) <= at) { const [when, n] = rounds.shift(); await page.at(when); await desk.round(n); }
    await page.wheel.passTo(at); if (at >= ist('08:37:35')) samples.push({ at: new Date(at).toTimeString().slice(0, 8), ...page.numbers() });
  }
  assert.equal(samples.length, 122); assert.deepEqual(page.errors, []); return { page, samples };
}
const odd = (samples) => samples.filter(({ at, ...s }) => differs(s)); const words = (l) => `${l.length} of 122 samples differ, the first: ${JSON.stringify(l[0])}`;

for (const [n, front, keys] of [[1, 'activity', ['at', 'chip', 'figure', 'header', 'list']], [2, 'board', ['at', 'figure', 'header', 'tiles']]]) test(`CLK-T2 §${n} ${front} in front: one number in all 122 samples`, async (t) => {
  const { samples } = await replay(t, front); for (const s of samples) for (const k of keys) assert.notEqual(s[k] ?? null, null, `${k} is on the page at ${s.at}`);
  const bad = odd(samples); t.diagnostic(bad.length ? words(bad) : '0 of 122 samples differ'); assert.equal(bad.length, 0, words(bad));
  assert.deepEqual([...new Set(samples.map((s) => s.header))], [15, 13, 11, 10], 'the header follows the rounds'); assert.equal(samples.find((s) => s.header === 13).at, '08:37:45', 'at the beat after the round');
});

test('CLK-T2 §3 a round that ends between the two reads of a beat: no mixed pair, in either order', async (t) => {
  for (const [slow, quick] of [['/api/board', /^\/api\/flow(\?|$)/], [null, /^\/api\/board/]]) for (const front of slow ? ['activity'] : ['activity', 'board']) await t.test(`${front} in front, the round ends right after ${quick}`, async (t2) => {
    const desk = openDesk(t2, { tickets: 9 }); const page = await openPage(t2, { desk, front, before: () => desk.round(15) }); let n = 15; const bad = [];
    for (let i = 0; i < 6; i++) {
      n -= 2; let armed = true; page.net.delay = (p) => (slow && p.startsWith(slow) ? 300 : 0); page.net.after = async (p) => { if (armed && quick.test(p)) { armed = false; await desk.round(n); } };
      for (let ms = 0; ms < 10_000; ms += 200) { await page.pass(200); const s = page.numbers(); delete s.mini; if (differs(s)) bad.push(s); }
      assert.equal(armed, false, 'a round did end inside this beat');
    }
    assert.deepEqual(bad.slice(0, 3), [], `${bad.length} mixed samples`); await page.pass(20_000); assert.equal(page.numbers().header, n, 'and it does not stand still');
  });
});

test('CLK-T2 §4 a window pick and a search just after a round: header and card go on together', async (t) => {
  const desk = openDesk(t, { tickets: 9 }); const page = await openPage(t, { desk, front: 'activity', before: () => desk.round(15) }); await page.at('08:37:16'); await desk.round(12); await page.at('08:37:17');
  const pick = page.doc.querySelector('.fwinsel'); pick.value = '24h'; assert.equal(pick.value, '24h'); page.b.fire(pick, 'change'); await page.wheel.settle(); const seen = []; for (let i = 0; i < 20; i++) { await page.pass(100); seen.push(page.numbers()); }
  assert.deepEqual(seen.filter(differs), []); assert.equal(seen.at(-1).header, 12, 'both came along, before the next beat'); assert.equal(pick.value, '24h');
  await page.pass(5000); await desk.round(9); const find = page.doc.querySelector('.fsearch'); find.value = 'agent 1'; page.b.fire(find, 'input'); for (let i = 0; i < 30; i++) { await page.pass(100); assert.ok(!differs(page.numbers()), JSON.stringify(page.numbers())); } assert.equal(page.numbers().header, 9); assert.equal(find.value, 'agent 1');
});

test('CLK-T2 §5 the card that comes to the front after two rounds never shows its old number', async (t) => {
  const desk = openDesk(t, { tickets: 9 }); const page = await openPage(t, { desk, front: 'activity', before: () => desk.round(15) }); await page.pass(1000); await page.cards.dual.focus('board'); await page.pass(1000); await desk.round(13); await page.pass(20_000); await desk.round(11); await page.pass(3000);
  page.net.delay = (p) => (p.startsWith('/api/flow') ? 400 : 0); const told = Object.values(page.numbers())[0]; assert.equal(told, 13); const move = page.cards.dual.focus('activity'); const seen = []; for (let i = 0; i < 30; i++) { await page.pass(100); seen.push(Object.fromEntries(Object.entries(page.numbers()).filter(([, v]) => v !== null))); } await move;
  assert.deepEqual(seen.filter(differs), [], 'a number that is not there is no wrong number'); assert.deepEqual(page.numbers(), { header: 11, figure: 11, chip: 11, list: 11 });
});
