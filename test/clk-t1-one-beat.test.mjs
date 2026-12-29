// CLK-T1 [sev:high] Dev Desk T-0328: one clock starts all regular reads of the page, and what belongs together is drawn together or not at all.
// Owner words (29 Dec, verbatim): "the whole dashboard need to refresh at a specific rate, and at that rate the values on the board number, the
// activity number, the machine has to reflect what is happening underneath at the same time. So bot h of them have to be in sync."
// §1 one timer for any number of parts · §2 the core draws in one run, after the last core read · §3 a failed core read: nothing of the core is drawn; a side part holds nothing
// §4 two rounds: no draw, 2 re-reads, then failed; no round is not compared · §5 hidden: no call; visible again: one beat at once · §6 a slow read: no second beat, "Slow answer"
// §7 schedule: whole beats from the rate up, its own silent interval below; a new rate works it out again (R14) · §8 the allowed rates · §9 beat() during a beat: one more after it
// §10 a draw outside a beat: at once for the round on screen, else dropped and one beat reads all again (R1); a later draw of one part takes the place of its earlier one
// §11 one broken draw does not stop the others; hold() skips the beat · §12 the page is late after 2.5 rates with no beat (R12); subscribe = every (R15)
// §13 the sign-in ended: loginHref says where to, read at that moment; without it /login; with typed words on the page nothing leaves (N-K1)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC, boardDocument, ist, makeWheel } from './helpers/clk-page.mjs';

(0, eval)(readFileSync(join(PUBLIC, 'clock.js'), 'utf8')); const DeskClock = globalThis.DeskClock;
const T0 = ist('08:37:05');
function rig(opts = {}) {
  const wheel = makeWheel(T0), b = boardDocument(); const left = []; const win = Object.assign(b.win, { location: { get href() { return '/'; }, set href(v) { left.push(v); } } }); const T = wheel.timers;
  const clock = DeskClock.create({ document: b.doc, win, rateMs: 10_000, now: () => wheel.now, setTimer: T.setInterval, clearTimer: T.clearInterval, later: T.setTimeout, ...opts });
  const calls = [], drawn = []; const at = () => wheel.now - T0;
  // a core part: its read takes ms, then it gives its draw and its round
  const part = (name, { ms = 0, ok = () => true, round = () => null, core = true, each = 1 } = {}) => clock.every(async () => { calls.push([name, at()]); if (ms) await wheel.sleep(ms); if (!ok()) return false; if (core) clock.land(() => drawn.push([name, at()]), round()); return true; }, { core, each });
  const count = (name) => calls.filter(([n]) => n === name).length; const show = async (v) => { b.show(v); await wheel.settle(); };
  return { ...b, wheel, clock, calls, drawn, part, count, show, left };
}

test('CLK-T1 §1 five parts, one interval, all in the same moment', async () => {
  const r = rig(); for (const n of ['a', 'b', 'c']) r.part(n, { core: n !== 'c' }); r.clock.schedule(() => r.calls.push(['d', r.wheel.now - T0]), 10_000); r.clock.schedule(() => r.calls.push(['e', r.wheel.now - T0]), 30_000);
  r.clock.start(); await r.wheel.settle(); assert.equal(r.count('a'), 1, 'start() runs the first beat'); assert.deepEqual(r.wheel.intervals(), [10_000]);
  await r.wheel.pass(30_000); for (const n of ['a', 'b', 'c']) assert.deepEqual(r.calls.filter(([x]) => x === n).map(([, t]) => t), [0, 10_000, 20_000, 30_000], n);
  r.clock.stop(); const n = r.calls.length; await r.wheel.pass(60_000); assert.equal(r.calls.length, n, 'stopped'); assert.deepEqual(r.wheel.intervals(), []);
});

test('CLK-T1 §2 the core draws after its last read, in one synchronous run', async () => {
  const r = rig(); let same = false; const seen = []; const core = (name, ms) => r.clock.every(async () => { await r.wheel.sleep(ms); r.clock.land(() => { seen.push([name, r.wheel.now - T0, same, r.clock.state().at]); same = true; queueMicrotask(() => { same = false; }); }, 7); return true; }, { core: true });
  core('fast', 100); core('slow', 700); r.clock.start(); await r.wheel.pass(650); assert.deepEqual(seen, [], 'the fast one waits'); await r.wheel.pass(100);
  assert.deepEqual(seen.map(([n, t, s]) => [n, t, s]).sort(), [['fast', 700, false], ['slow', 700, true]]); assert.equal(seen[0][3], seen[1][3]); assert.ok(seen[0][3] >= T0 && seen[0][3] <= T0 + 700, 'at is set before the draws'); assert.equal(r.clock.state().round, 7); assert.ok(!r.clock.state().failed);
});

test('CLK-T1 §3 one failed core read: nothing of the core is drawn and the time stays; a side part holds nothing', async () => {
  const r = rig(); let good = true, side = true; r.part('a'); r.part('b', { ok: () => good }); r.part('s', { core: false, ok: () => side }); r.clock.start(); await r.wheel.settle(); assert.equal(r.drawn.length, 2); const { at } = r.clock.state();
  good = false; await r.wheel.pass(10_000); assert.equal(r.drawn.length, 2, 'the good half is not drawn alone'); assert.equal(r.clock.state().at, at); assert.ok(r.clock.state().failed);
  good = true; side = false; await r.wheel.pass(10_000); assert.equal(r.drawn.length, 4); assert.equal(r.clock.state().at, at + 20_000); assert.ok(!r.clock.state().failed, 'a side part that fails is its own matter');
});

test('CLK-T1 §3b a read that throws is a failed read, not a dead clock', async () => {
  const r = rig(); let bad = true; r.part('a'); r.clock.every(() => { if (bad) throw new Error('made up'); return true; }, { core: true }); r.clock.start(); await r.wheel.settle(); assert.deepEqual(r.drawn, []); assert.ok(r.clock.state().failed);
  bad = false; await r.wheel.pass(10_000); assert.equal(r.drawn.length, 1); assert.ok(!r.clock.state().failed);
});

test('CLK-T1 §4 rounds that never match: no draw, two more tries, then the word; a null round is not compared', async () => {
  const r = rig(); let b = 6; r.part('a', { round: () => 5 }); r.part('b', { round: () => b }); r.clock.start(); await r.wheel.pass(5000);
  assert.deepEqual(r.drawn, []); assert.deepEqual([r.count('a'), r.count('b')], [3, 3], 'the beat and two re-reads, no storm'); assert.equal(r.clock.state().failed, 'Read of two rounds');
  b = 5; await r.wheel.pass(5000); assert.equal(r.drawn.length, 2); assert.ok(!r.clock.state().failed); assert.equal(r.clock.state().round, 5);
  const q = rig(); let odd = true; q.part('a', { round: () => 5 }); q.part('b', { round: () => (odd ? 4 : 5) }); q.clock.start(); await q.wheel.settle(); odd = false; await q.wheel.pass(400); assert.equal(q.drawn.length, 2, 'the first re-read heals it in this beat'); assert.equal(q.count('b'), 2);
  const n = rig(); n.part('a', { round: () => 5 }); n.part('b', { round: () => null }); n.clock.start(); await n.wheel.settle(); assert.equal(n.drawn.length, 2);
});

test('CLK-T1 §5 hidden for 60 s: no call; back: one beat at once and one timer', async () => {
  const r = rig(); r.part('a'); r.clock.schedule(() => r.calls.push(['fast', 0]), 2000); r.clock.start(); await r.wheel.pass(4000); await r.show(false); const n = r.calls.length; await r.wheel.pass(60_000); assert.equal(r.calls.length, n, 'nothing while hidden');
  await r.show(true); assert.equal(r.count('a'), 2, 'one beat at once'); await r.wheel.pass(9_900); assert.equal(r.count('a'), 2, 'the timer starts again from it'); await r.wheel.pass(200); assert.equal(r.count('a'), 3);
});

test('CLK-T1 §6 a slow read: no second beat beside it, and after 0.9 of the rate the word', async () => {
  const r = rig(); let ms = 14_000; r.clock.every(async () => { r.calls.push(['a', r.wheel.now - T0]); await r.wheel.sleep(ms); r.clock.land(() => r.drawn.push('a'), null); return true; }, { core: true }); r.clock.start();
  await r.wheel.pass(8_900); assert.ok(!r.clock.state().failed); await r.wheel.pass(200); assert.equal(r.clock.state().failed, 'Slow answer'); assert.deepEqual(r.drawn, []); await r.wheel.pass(2000); assert.equal(r.count('a'), 1, 'never the same read twice at once');
  ms = 0; await r.wheel.pass(30_000); assert.ok(r.drawn.length >= 1); assert.ok(!r.clock.state().failed);
});

test('CLK-T1 §7 schedule: whole beats from the rate up, its own silent interval below, and the ms is kept over a new rate', async () => {
  const r = rig(); const at = { thirty: [], sixty: [], two: [] }; const log = (k) => () => at[k].push(r.wheel.now - T0); r.clock.schedule(log('thirty'), 30_000); r.clock.schedule(log('sixty'), 60_000); const stop = r.clock.schedule(log('two'), 2000); r.clock.start(); await r.wheel.pass(60_000);
  const gaps = (l) => [...new Set(l.slice(1).map((v, i) => v - l[i]))]; assert.deepEqual(gaps(at.thirty), [30_000]); assert.ok(at.sixty.length <= 2); assert.ok(at.two.length >= 29); assert.deepEqual(gaps(at.two), [2000]); for (const t of at.thirty) assert.equal(t % 10_000, 0, 'on the beat');
  await r.show(false); const n = at.two.length; await r.wheel.pass(10_000); assert.equal(at.two.length, n); await r.show(true); stop(); const m = at.two.length; await r.wheel.pass(10_000); assert.equal(at.two.length, m, 'cancelled');
  r.clock.setRate(5000); at.thirty.length = 0; await r.wheel.pass(120_000); assert.deepEqual(gaps(at.thirty), [30_000], 'still each 30 s at a rate of 5 s'); assert.equal(r.clock.state().rateMs, 5000);
});

test('CLK-T1 §8 a rate is a whole number from 2000 to 60000, else 10000', () => {
  for (const v of [2000, 10_000, 15_000, 60_000]) assert.equal(DeskClock.rateOf(v), v); for (const v of [0, 'x', 1999, 60_001, 2500.5, null, undefined, NaN, -5000, Infinity]) assert.equal(DeskClock.rateOf(v), 10_000, String(v)); assert.equal(DeskClock.hms(ist('08:38:06')), '08:38:06'); assert.equal(DeskClock.hms(ist('23:05:09')), '23:05:09');
});

test('CLK-T1 §9 beat() asked three times during a beat: one more after it', async () => {
  const r = rig(); r.part('a', { ms: 500 }); r.clock.start(); await r.wheel.pass(100); const all = [r.clock.beat('x'), r.clock.beat('y'), r.clock.beat('z')]; assert.equal(r.count('a'), 1); await r.wheel.pass(2000); await Promise.all(all); assert.deepEqual(r.calls.map(([, t]) => t), [0, 500]);
  await r.wheel.pass(9_000); assert.equal(r.count('a'), 3, 'then the usual rate');
});

test('CLK-T1 §10 a draw outside a beat: at once for the round on screen; of another round it is dropped and one beat draws all together', async () => {
  const r = rig(); let round = 5; r.part('head', { round: () => round }); r.part('card', { round: () => round }); r.clock.start(); await r.wheel.settle(); r.drawn.length = 0; const own = []; await r.wheel.pass(3000);
  r.clock.land(() => own.push('same'), 5); assert.deepEqual(own, ['same'], 'now, not later'); r.clock.land(() => own.push('none'), null); assert.deepEqual(own, ['same', 'none']);
  round = 6; r.clock.land(() => own.push('six'), 6); assert.deepEqual(own, ['same', 'none'], 'round 6 beside a header of round 5'); assert.deepEqual(r.drawn, []); await r.wheel.pass(100); assert.deepEqual(own, ['same', 'none']);
  assert.deepEqual(r.drawn.map(([n]) => n).sort(), ['card', 'head'], 'all of round 6, together'); assert.equal(r.clock.state().round, 6);
  const q = rig(); const got = []; q.clock.every(async () => { q.clock.land(() => got.push('old'), 1); await q.wheel.sleep(10); q.clock.land(() => got.push('new'), 1); return true; }, { core: true }); q.clock.start(); await q.wheel.pass(50); assert.equal(got.at(-1), 'new');
});

test('CLK-T1 §11 a draw that throws does not stop the others; a held clock skips its beat', async () => {
  let held = false; const r = rig({ hold: () => held }); const was = console.error; const said = []; console.error = (...a) => said.push(a.join(' ')); try {
    r.clock.every(() => { r.clock.land(() => { throw new Error('made-up draw fault'); }, null); return true; }, { core: true }); r.part('b'); r.clock.start(); await r.wheel.settle(); } finally { console.error = was; }
  assert.equal(r.drawn.length, 1); assert.equal(said.length, 1); held = true; await r.wheel.pass(30_000); assert.equal(r.count('b'), 1); held = false; console.error = () => {}; try { await r.wheel.pass(10_000); } finally { console.error = was; } assert.equal(r.count('b'), 2);
});

test('CLK-T1 §12 a long hold makes the page late with no beat; onState tells it; subscribe is every', async () => {
  let held = false; const r = rig({ hold: () => held }); const told = []; r.clock.onState((s) => told.push(Boolean((s ?? r.clock.state()).late))); r.part('a'); let subs = 0; r.clock.subscribe(() => { subs++; }); r.clock.start(); await r.wheel.settle(); assert.equal(subs, 1); assert.ok(!r.clock.state().late);
  held = true; await r.wheel.pass(20_000); assert.ok(!r.clock.state().late); await r.wheel.pass(10_000); assert.ok(r.clock.state().late, '30 s old at a rate of 10 s'); assert.ok(told.at(-1)); held = false; await r.wheel.pass(10_000); assert.ok(!r.clock.state().late);
});

const box = (r, tag, inside = null, attrs = {}) => { const n = r.doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); let home = r.doc.body; if (inside) { home = r.doc.createElement(inside.tag ?? 'div'); for (const [k, v] of Object.entries(inside)) if (k !== 'tag') home.setAttribute(k, v); r.doc.body.append(home); } home.append(n); return n; };
test('CLK-T1 §13 sign-in ended, nothing typed: to the address of loginHref, once; without it to /login', async () => {
  let place = '/login?next=%2Factivity'; const r = rig({ loginHref: () => place }); r.clock.start(); await r.wheel.settle(); place = '/login?next=%2Fboard%2FT-0001'; r.clock.signedOut(); r.clock.signedOut(); assert.deepEqual(r.left, ['/login?next=%2Fboard%2FT-0001'], 'the place of this moment, one move');
  const q = rig(); q.clock.start(); await q.wheel.settle(); q.clock.signedOut(); q.clock.signedOut(); assert.deepEqual(q.left, ['/login']);
});
test('CLK-T1 §13b words typed: the page stays, the link holds the same address, the timer rests, a return asks once', async () => {
  for (const [name, loginHref, want] of [['with loginHref', () => '/login?next=%2Fci', '/login?next=%2Fci'], ['without', undefined, '/login']]) {
    const r = rig(loginHref ? { loginHref } : {}); const el = r.doc.createElement('span'); r.doc.body.append(el); DeskClock.mountStamp({ document: r.doc, el, clock: r.clock }); let ok = true; r.clock.every(() => { r.calls.push(['a', 0]); if (!ok) { r.clock.signedOut(); return false; } r.clock.land(() => {}, null); return true; }, { core: true });
    r.clock.start(); await r.wheel.settle(); const t = box(r, 'textarea'); t.value = 'made-up words'; ok = false; await r.wheel.pass(10_000); assert.deepEqual(r.left, [], name); assert.equal(r.clock.state().signedOut, true); assert.equal(t.value, 'made-up words');
    const a = el.querySelector('a') ?? (el.tagName === 'A' ? el : null); assert.ok(a, `${name}: a link`); assert.equal(a.getAttribute('href') ?? a.href, want); assert.equal(a.getAttribute('target') ?? a.target, '_blank'); assert.match(el.textContent, /^Signed out: sign in$/);
    const n = r.calls.length; await r.wheel.pass(40_000); assert.equal(r.calls.length, n, 'nothing is sent'); ok = true; r.fire(r.win, 'focus'); await r.wheel.settle(); assert.equal(r.calls.length, n + 1); assert.ok(!r.clock.state().signedOut); assert.match(el.textContent, /^updated /); assert.deepEqual(r.left, []);
  }
});
test('CLK-T1 §13c what counts as typed', () => {
  const said = (f) => { const r = rig(); f(r); return DeskClock.typed(r.doc); }; const text = (n) => { n.value = 'made up'; return n; };
  assert.equal(said(() => {}), false); assert.equal(said((r) => text(box(r, 'textarea'))), true); assert.equal(said((r) => { text(box(r, 'textarea')).hidden = true; }), false, 'a hidden one'); assert.equal(said((r) => { text(box(r, 'textarea')).disabled = true; }), false);
  assert.equal(said((r) => text(box(r, 'input', { tag: 'dialog', id: 'dlg', open: '' }))), true); assert.equal(said((r) => text(box(r, 'input', { tag: 'aside', class: 'panel open' }))), true); for (const tag of ['input', 'textarea']) assert.equal(said((r) => text(box(r, tag, { tag: 'aside', class: 'panel' }))), false, `an old ${tag} of a shut panel: board.css hides it by visibility`); assert.equal(said((r) => text(box(r, 'input', { class: 'chat' }))), true);
  assert.equal(said((r) => text(box(r, 'input', null, { type: 'search' }))), false, 'a search box'); assert.equal(said((r) => box(r, 'textarea')), false, 'an empty one');
  assert.equal(said((r) => { box(r, 'div', null, { contenteditable: 'true' }).textContent = 'made up'; }), true, 'R11'); assert.equal(said((r) => box(r, 'div', null, { contenteditable: 'true' })), false);
  const r = rig({ edits: () => true }); r.clock.start(); r.clock.signedOut(); assert.deepEqual(r.left, [], 'an open edit (R11)'); assert.equal(r.clock.state().signedOut, true);
});
