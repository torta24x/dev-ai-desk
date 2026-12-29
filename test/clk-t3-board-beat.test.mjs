// CLK-T3 [sev:high] Dev Desk T-0328: the board on the beat: calm while nothing changed, honest while the desk is silent, and it never eats typed words.
// Owner words (29 Dec, verbatim): "the whole dashboard need to refresh at a specific rate". Earlier: T-0065 "dont shuffel untill reload".
// §1 an unchanged beat makes no tile new; a changed one keeps focus (tile, filter chip) and the scroll of a column · §2 three failed reads: numbers stay, "not updated since", 3 requests, then right again
// §3 the sign-in ended: with words typed they stay and a link shows; with none one move to the sign-in page · §4 a move shows at once · §5 nothing is drawn under a drag, one read after the drop
// §6 the header word: one place, the time of the drawn beat · §7 an open New ticket form: the numbers go on, the form is not touched · §8 the collector stopped: the page says how old the agents are (R10)
// §12 the open ticket panel gets whole tickets only, one read when its ticket changed, and typed words in it stay
// §13 the clock of the page's machine is 2 minutes fast or slow: the age of the agents is right all the same · §14 a desk that needs 12 s: one board request at a time, the page is drawn, says it is late, and gets quick again
// §15 the sign-in ended with old words in a shut ticket panel: they hold nothing
// §16 a read that the page gave up says nothing about the kept answer: the next one names it (304), a lost network does not
// §9 a slow read is given up at 0.9 of the rate, and its late answer is not drawn (R9) · §10 a tab that comes back says at once how old it is (R12) · §11 the desk refuses: its words are in the title
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, differs, ist, openDesk, openPage } from './helpers/clk-page.mjs';

const BOARD = /^\/api\/board/; const upd = (p) => p.text('#upd'); const late = (p) => p.$('upd')?.classList.contains('late');
async function board(t, { n = 6, desk = openDesk(t), ...more } = {}) { const page = await openPage(t, { desk, before: () => desk.round(n), ...more }); return { desk, page }; }

test('CLK-T3 §1 an unchanged beat makes no tile new; a changed one keeps focus and scroll', async (t) => {
  const { desk, page } = await board(t); const was = page.tiles(); assert.equal(was.length, 3); await page.pass(20_000); assert.equal(page.calls(BOARD).length >= 3, true, 'it did ask'); page.tiles().forEach((n, i) => assert.ok(n === was[i], `tile ${i} is the same node`));
  const inbox = () => page.doc.querySelector('.col[data-status="inbox"]'); page.tile(desk.keys[1]).focus(); inbox().scrollTop = 57; desk.store.update(desk.keys[0], { name: 'Made-up new name' }, 'manager'); await page.pass(10_000);
  assert.match(page.tile(desk.keys[0]).textContent, /Made-up new name/); assert.ok(page.doc.activeElement === page.tile(desk.keys[1]), 'the focus is on the same ticket'); assert.equal(inbox().scrollTop, 57);
  const chip = () => page.doc.querySelector('[data-chip="repo:zz-alpha"]'); page.$('filters').hidden = false; chip().focus(); const old = chip(); desk.store.update(desk.keys[0], { name: 'Made-up third name' }, 'manager'); await page.pass(10_000); assert.ok(chip() !== old); assert.ok(page.doc.activeElement === chip(), 'a filter chip too (R20)');
});

test('CLK-T3 §2 the network is off for three beats: numbers stay, one word, one request a beat; then right in one beat', async (t) => {
  const { desk, page } = await board(t); await page.at('08:37:15.100'); assert.equal(upd(page), 'updated 08:37:15'); const before = page.numbers(); page.net.fail = () => true; await desk.round(2); const n = page.sent.length; await page.pass(30_000);
  assert.deepEqual(page.numbers(), before); assert.equal(upd(page), 'not updated since 08:37:15'); assert.ok(late(page)); assert.match(page.$('upd').title, /did not answer/); assert.equal(page.sent.slice(n).filter((c) => BOARD.test(c.path)).length, 3, 'no storm'); assert.equal(page.leaves(), 0);
  page.net.fail = () => false; await page.pass(10_000); assert.equal(page.numbers().header, 2); assert.equal(upd(page), 'updated 08:37:55'); assert.ok(!late(page)); assert.deepEqual(page.errors, []);
});

test('CLK-T3 §3 the sign-in ended while words are typed: the words stay, a link shows; with nothing typed one move', async (t) => {
  await t.test('typed', async (t2) => {
    const { page } = await board(t2); await page.press(page.$('newBtn')); const box = page.$('nPrompt'); assert.ok(box && page.$('dlg').open); box.value = 'made-up words of a person'; page.net.status = () => 401; await page.pass(30_000);
    assert.equal(page.leaves(), 0); assert.ok(page.$('nPrompt') === box); assert.equal(box.value, 'made-up words of a person'); assert.ok(page.$('dlg').open); assert.equal(upd(page), 'Signed out: sign in'); const a = page.$('upd').querySelector('a'); assert.match(a.getAttribute('href') ?? a.href, /^\/login/); assert.equal(a.getAttribute('target') ?? a.target, '_blank');
    const n = page.sent.length; await page.pass(30_000); assert.equal(page.sent.length, n, 'the timer sends nothing more'); page.net.status = () => null; page.b.fire(page.win, 'focus'); await page.wheel.settle(); assert.match(upd(page), /^updated /); assert.equal(box.value, 'made-up words of a person');
  });
  await t.test('nothing typed', async (t2) => { const { page } = await board(t2); page.net.status = () => 401; await page.pass(10_000); assert.equal(page.leaves(), 1); assert.match(page.location.href, /^\/login/); });
});

test('CLK-T3 §4 a moved card is in its new column, and every count with it, before the next beat', async (t) => {
  const { desk, page } = await board(t); const key = desk.keys[0]; desk.store.update(key, { prompt: 'Build made up', fields: { repeatCheck: 'clear' } }, 'owner1'); await page.pass(10_000); await page.pass(3000);
  const data = { setData() {}, getData: () => '', effectAllowed: '' }; await page.tile(key).ondragstart({ dataTransfer: data, preventDefault() {} }); await page.wheel.settle(); const ready = page.doc.querySelector('.col[data-status="ready"]'); assert.match(ready.className, /droppable/); const done = ready.ondrop({ preventDefault() {}, dataTransfer: data }); await page.wheel.settle(); await done;
  assert.equal(page.tile(key).closest('.col').dataset.status, 'ready'); const c = page.columns(); assert.deepEqual([c.inbox, c.ready], [2, 1]); assert.equal(page.text('#boardN'), '3');
});

test('CLK-T3 §5 a dragged card: three beats draw nothing; after the drop the board is read once', async (t) => {
  const { desk, page } = await board(t); const tile = page.tile(desk.keys[0]); await tile.ondragstart({ dataTransfer: { setData() {} }, preventDefault() {} }); await page.wheel.settle(); desk.store.update(desk.keys[1], { name: 'Made-up other name' }, 'manager'); await desk.round(2); const was = page.tiles();
  await page.pass(30_000); page.tiles().forEach((n, i) => assert.ok(n === was[i])); assert.ok(page.tile(desk.keys[0]) === tile); assert.equal(upd(page), 'not updated since 08:37:05', 'and the page does not say "updated" meanwhile (R12)'); tile.ondragend(); await page.pass(10_000); assert.match(page.tile(desk.keys[1]).textContent, /Made-up other name/); assert.equal(page.numbers().header, 2);
});

test('CLK-T3 §6 the header word: one place, 24 hours, the time of the drawn beat, never ahead of the clock', async (t) => {
  const { page } = await board(t, { at: ist('15:07:58') }); assert.equal(page.doc.querySelectorAll('[id="upd"]').length, 1); const seen = new Set(); for (let i = 0; i < 40; i++) { await page.pass(1000); const m = /^updated (\d\d:\d\d:\d\d)$/.exec(upd(page)); assert.ok(m, upd(page)); assert.ok(ist(m[1]) <= page.wheel.now); seen.add(m[1]); }
  assert.deepEqual([...seen], ['15:07:58', '15:08:08', '15:08:18', '15:08:28', '15:08:38'].slice(0, seen.size)); assert.ok(seen.size >= 4); assert.match(page.$('upd').title, /^Agents collected \d\d:\d\d:\d\d\. Every 10 s\.$/);
});

test('CLK-T3 §7 New ticket is open for three beats: header, figure and tiles go on together; the form is the same node with its words', async (t) => {
  const { desk, page } = await board(t); await page.press(page.$('newBtn')); const box = page.$('nPrompt'); box.value = 'made-up words'; box.focus(); await desk.round(4); await page.pass(30_000); const s = page.numbers(); assert.equal(s.header, 4); assert.ok(!differs(s), JSON.stringify(s)); assert.ok(page.$('nPrompt') === box); assert.equal(box.value, 'made-up words'); assert.ok(page.doc.activeElement === box);
});

test('CLK-T3 §8 the collector stopped: "updated" does not claim fresh agents; without a collector it claims nothing', async (t) => {
  const { desk, page } = await board(t); await page.pass(60_000); assert.match(upd(page), /^updated \d\d:\d\d:\d\d$/); await page.pass(60_000); assert.equal(upd(page), 'updated 08:39:05, agents from 08:37:05'); assert.ok(late(page)); await desk.cache.refresh(); await page.pass(10_000); assert.match(upd(page), /agents from 08:37:05$/, 'a list read again after a failed round is not a collection'); await desk.round(3); await page.pass(10_000); assert.match(upd(page), /^updated \d\d:\d\d:\d\d$/); assert.ok(!late(page));
  await t.test('never collected', async (t2) => { page.close(); const d = openDesk(t2); const p = await openPage(t2, { desk: d, before: () => d.cache.refresh() }); assert.match(upd(p), /^updated \d\d:\d\d:\d\d, agents not collected$/); assert.ok(late(p)); });
  await t.test('no collector on this desk', async (t2) => { const d = openDesk(t2, { collector: false }); const p = await openPage(t2, { desk: d }); await p.pass(10_000); assert.equal(p.tiles().length, 3, 'the board is drawn'); assert.match(upd(p), /^updated \d\d:\d\d:\d\d$/); assert.ok(!late(p)); });
});

test('CLK-T3 §9 a slow read is given up; its late answer is not drawn, and later beats are not caught in it', async (t) => {
  const { desk, page } = await board(t); let slow = true; page.net.delay = (p) => (slow && BOARD.test(p) ? 3_600_000 : 0); await desk.round(2); await page.at('08:37:24.500'); assert.equal(page.numbers().header, 6); assert.equal(upd(page), 'not updated since 08:37:05'); assert.match(page.$('upd').title, /[Ss]low answer/);
  slow = false; await page.pass(12_000); assert.equal(page.numbers().header, 2, 'the next beats are not caught in the dead read'); assert.match(upd(page), /^updated /);
  page.net.delay = (p) => (BOARD.test(p) ? 9_500 : 0); await desk.round(5); await page.at('08:37:55.800'); assert.equal(page.numbers().header, 2, 'an answer after 0.9 of the rate'); page.net.delay = () => 0; await page.pass(12_000); assert.equal(page.numbers().header, 5);
});

test('CLK-T3 §10 a tab that comes back: one beat at once, and until it lands the word says how old the page is', async (t) => {
  const { desk, page } = await board(t); await page.pass(1000); await page.show(false); const n = page.sent.length; await page.pass(60_000); assert.equal(page.sent.length, n, 'nothing while hidden'); await desk.round(3); page.net.delay = () => 2000; await page.show(true); assert.equal(upd(page), 'not updated since 08:37:05'); assert.equal(page.calls(BOARD).length, 2);
  await page.pass(2500); assert.equal(page.numbers().header, 3); assert.match(upd(page), /^updated 08:38:0[68]$/); assert.equal(page.calls(BOARD).length, 2, 'one beat, not two');
});

test('CLK-T3 §11 the desk refuses or sends no JSON: the board stays, the words are in the title', async (t) => {
  const { page } = await board(t); const was = page.numbers(); page.net.status = (p) => (BOARD.test(p) ? 503 : null); await page.pass(10_000); assert.deepEqual(page.numbers(), was); assert.equal(page.tiles().length, 3); assert.match(upd(page), /^not updated since/); assert.match(page.$('upd').title, /made-up refusal|503/);
  page.net.status = () => null; page.net.answer = (p) => (BOARD.test(p) ? answer(200, '<html>made up') : null); await page.pass(10_000); assert.deepEqual(page.numbers(), was); assert.match(upd(page), /^not updated since/); page.net.answer = () => null; await page.pass(10_000); assert.match(upd(page), /^updated /); assert.deepEqual(page.errors, []);
});

test('CLK-T3 §12 the open ticket panel: a whole ticket with its pictures at each beat, one read when its ticket changed', async (t) => {
  const desk = openDesk(t); const [key, other] = desk.keys, shot = `data:image/png;base64,${'QUJD'.repeat(200)}`; desk.store.update(key, { fields: { screenshots: [shot] } }, 'manager'); const got = []; let held = null; // update() is team CARD's (T-0327): here it only notes what it is given
  const loaded = () => { const { create } = globalThis.DeskPanel; globalThis.DeskPanel.create = (o) => { const p = create(o), { open } = p; return new Proxy(p, { get: (x, k) => (k === 'ticket' ? held : k === 'update' ? (v) => { got.push(v); held = v; } : k === 'openKey' ? async (key_) => { const said = await x.openKey(key_); held = x.ticket; return said; } : k === 'open' ? (v) => { held = v; return open.call(x, v); } : x[k]) }); }; };
  const { page } = await board(t, { desk, loaded }); await page.press(page.tile(key)); await page.wheel.settle(); assert.equal(held?.key, key); const one = () => page.calls(new RegExp(`^/api/tickets/${key}$`)).length; assert.equal(one(), 1);
  desk.store.update(other, { name: 'Made-up other name' }, 'manager'); await page.pass(10_000); assert.ok(got.length >= 1); assert.equal(one(), 1, 'its ticket did not change: no read'); assert.equal(got.at(-1).running, 2, 'the live number comes along');
  desk.store.update(key, { name: 'Made-up changed name' }, 'manager'); await page.pass(10_000); assert.equal(one(), 2, 'one read'); assert.equal(got.at(-1).name, 'Made-up changed name'); for (const v of got) assert.deepEqual(v.fields.screenshots, [shot], 'never the board ticket without its pictures');
  const note = page.doc.querySelectorAll('.panel textarea').find((n) => n.isConnected) ?? null; if (note) { note.value = 'made-up words'; await desk.round(3); await page.pass(30_000); assert.ok(note.isConnected); assert.equal(note.value, 'made-up words'); }
});

const SKEWS = [['the same time', 0], ['the page is 2 minutes fast', 120_000], ['the page is 2 minutes slow', -120_000]];
test('CLK-T3 §13 two clocks that do not agree: a healthy collector is never called old, a stopped one at the same real moment', async (t) => {
  const told = {};
  for (const [name, skew] of SKEWS) await t.test(name, async (t2) => {
    const { desk, page } = await board(t2, { skew }); assert.equal(Date.now() - page.wheel.now, skew, 'the page has a clock of its own'); const from = page.wheel.now; const word = () => { const w = upd(page); assert.match(w, /^updated \d\d:\d\d:\d\d/); return w; };
    for (let i = 0; i < 90; i++) { if (i % 30 === 29) await desk.round(6); await page.pass(1000); assert.doesNotMatch(word(), /agents/, `healthy, after ${i + 1} s`); assert.ok(!late(page)); }
    const stop = desk.state.lastAt; while (!/agents from/.test(word()) && page.wheel.now - stop < 300_000) await page.pass(1000); told[name] = page.wheel.now - stop; assert.ok(late(page)); assert.ok(told[name] >= 90_000 && told[name] <= 101_000, `said after ${told[name]} ms`); assert.ok(from < stop);
    page.close();
  });
  assert.equal(new Set(Object.values(told)).size, 1, JSON.stringify(told));
  for (const [name, skew] of SKEWS) await t.test(`opened on a desk that collected last 10 minutes ago, ${name}`, async (t2) => { const desk = openDesk(t2); const { page } = await board(t2, { desk, skew, before: async () => { await desk.round(6); desk.state.lastAt -= 600_000; } }); assert.match(upd(page), /^updated \d\d:\d\d:\d\d, agents from /, 'at the first draw'); assert.ok(late(page)); page.close(); });
});

const oneBoard = (page) => assert.equal(page.atOnce(BOARD), 1, 'board requests open at the same time');
for (const front of ['board', 'activity']) test(`CLK-T3 §14 a desk that answers in 12 s, ${front} in front: one board request at a time, drawn, honest, and quick again`, async (t) => {
  const { desk, page } = await board(t, { front }); await page.pass(20_000); page.net.delay = () => 12_000; await desk.round(3); const from = page.wheel.now; let drawn = null; const words = [];
  for (let i = 0; i < 180 && drawn === null; i++) { await page.pass(1000); words.push(upd(page)); if (page.numbers().header === 3) drawn = page.wheel.now - from; }
  assert.ok(drawn !== null, `not drawn in 3 minutes; the last word: ${words.at(-1)}`); assert.ok(!differs(page.numbers()), JSON.stringify(page.numbers())); assert.ok(words.some((w) => /^not updated since/.test(w)), `it said that it is late: ${[...new Set(words)].join(' | ')}`);
  await desk.round(5); for (let i = 0; i < 180 && page.numbers().header !== 5; i++) { await page.pass(1000); const w = /^(not updated since|updated) (\d\d:\d\d:\d\d)/.exec(upd(page)); assert.ok(w, upd(page)); if (page.wheel.now - ist(w[2]) > 36_000 /* 2.5 beats, seen at the next tick */) assert.ok(late(page), `${upd(page)} at ${new Date(page.wheel.now).toTimeString().slice(0, 8)}`); } assert.equal(page.numbers().header, 5, 'it goes on in that way'); oneBoard(page);
  page.net.delay = () => 0; for (let i = 0; i < 3; i++) { await page.pass(30_000); await desk.round(5); } await page.pass(10_000); assert.match(upd(page), /^updated \d\d:\d\d:\d\d$/); assert.ok(!late(page)); page.net.delay = (p) => (BOARD.test(p) ? 3_600_000 : 0); const at = page.sent.length; await page.pass(20_000); assert.match(upd(page), /^not updated since/, 'after good beats a slow read is told within a beat again'); assert.ok(page.sent.slice(at).some((c) => BOARD.test(c.path)));
  page.net.delay = () => 0; await desk.round(2); await page.pass(20_000); assert.equal(page.numbers().header, 2); oneBoard(page); assert.deepEqual(page.errors, []);
});
test('CLK-T3 §14b the page is opened on a desk that answers in 12 s: it is drawn, with one request at a time', async (t) => {
  const { page } = await board(t, { cards: false, net: { delay: () => 12_000 } }); for (let i = 0; i < 120 && !page.tiles().length; i++) { assert.doesNotMatch(upd(page), /^updated/, 'before the first board'); await page.pass(1000); } assert.equal(page.tiles().length, 3); assert.equal(page.text('#flowN'), '6'); oneBoard(page);
});

test('CLK-T3 §15 the sign-in ended while a shut ticket panel still holds old words: one move to the sign-in page', async (t) => {
  for (const [open, moves] of [[false, 1], [true, 0]]) await t.test(open ? 'open panel: the page stays' : 'shut panel: it goes', async (t2) => {
    const { page } = await board(t2); const panel = page.doc.querySelectorAll('.panel')[0]; const box = page.doc.createElement('textarea'); box.value = 'made-up old words'; panel.append(box); panel.classList.toggle('open', open); page.net.status = () => 401; await page.pass(10_000); assert.equal(page.leaves(), moves); page.close(); });
});

test('CLK-T3 §16 after a read that was given up the next one still names the kept answer; after a lost network it asks for the whole one', async (t) => {
  const { page } = await board(t); const tags = []; page.net.answer = (p, _m, o) => { if (BOARD.test(p)) tags.push(Boolean(o.headers['if-none-match'])); return null; }; await page.pass(10_000); assert.deepEqual(tags, [true]);
  page.net.delay = (p) => (BOARD.test(p) ? 3_600_000 : 0); await page.pass(19_500); assert.match(upd(page), /^not updated since/); page.net.delay = () => 0; tags.length = 0; await page.pass(20_000); assert.match(upd(page), /^updated /); assert.ok(tags.length > 0 && tags.every(Boolean), `named: ${tags}`);
  page.net.fail = (p) => BOARD.test(p); await page.pass(10_000); page.net.fail = () => false; tags.length = 0; await page.pass(10_000); assert.equal(tags[0], false);
});
