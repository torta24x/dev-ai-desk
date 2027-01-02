// JBD-T6 [sev:high] Dev Desk T-0396: the page draws the roomy card, keeps Compact as today, shows the agent id without a draw, and every drop ends clean.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// The page runs as in CLK-T1 (test/helpers/clk-page.mjs): its own scripts on a real desk; only the browser around them is made up.
// JBD-T6 s1 Comfortable by default, with both controls. s2 Compact: the node tree equals DeskPanel.tile. s3 the agent id comes from the flow answer: same card nodes, no extra request, running 0 never an id.
// JBD-T6 s4 a beat right after a move is still drawn. s5 a refused drop, a drop on a column that is shut, and an accepted one leave no sent, lift, dragging or over; only GET /moves and POST /move are asked.
// JBD-T6 s6 a person switched with "I am" gets his own settings. s7 storage that throws at get and set. s8 a view user has both controls and no drag.
// Planted fault: render() is called after the flow answer (every card is made new).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, openPage, ist, answer } from './helpers/clk-page.mjs';
import { putAgent } from './fixtures/pse/flow-rows.mjs';

const NAMES = 'CREATE TABLE IF NOT EXISTS flow_name (id TEXT PRIMARY KEY, ticket TEXT NOT NULL, letter TEXT NOT NULL, n INTEGER NOT NULL, role TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (ticket, letter, n))';
const cls = (n) => String(n?.className ?? '').split(/\s+/); const has = (n, c) => cls(n).includes(c);
const kidsOf = (n) => n.kids?.filter((k) => k.tagName !== '#TEXT') ?? [];
const shape = (n) => (n.tagName === '#TEXT' ? n.textContent : { cls: String(n.className), text: kidsOf(n).length ? undefined : n.textContent, kids: kidsOf(n).map(shape) });
// two live agents on the first ticket (names D1, D2), an ended one on the second
function agentsOn(d) {
  d.db.exec(NAMES); const now = Date.now(); const [a, b] = d.keys;
  for (const [id, n, key, state] of [['x1', 1, a, 'active'], ['x2', 2, a, 'active'], ['x3', 3, b, 'ended']]) { const text = `build ${key}: made-up job`; putAgent(d.db, { id, session: id, state, last: now, started: now - 60_000, name: text, description: text, ticket: key }); d.db.prepare('INSERT INTO flow_name (id, ticket, letter, n, role, at) VALUES (?,?,?,?,?,?)').run(id, key, 'D', n, 'build', now); }
  return d.cache.refresh();
}
const jwho = (c) => c?.querySelectorAll('.jwho')[0] ?? null;
const text = (n) => (n ? n.textContent : '');

test('JBD-T6 s1 the page is Comfortable by default and has the Card fields button and the density buttons', async (t) => {
  const d = openDesk(t, { tickets: 4 }); const p = await openPage(t, { desk: d }); const board = p.$('board'); assert.equal(board.dataset.density, 'comfortable'); assert.equal(p.tiles().length, 4);
  for (const c of p.tiles()) { assert.equal(c.querySelectorAll('.cline').length, 0, 'not the three-line tile'); assert.ok(c.querySelector('.ctitle.jtitle') ?? c.querySelector('.jtitle'), 'the roomy title'); assert.ok(c.querySelector('.id')); assert.equal(c.dataset.key, c.querySelector('.id').textContent, 'the key is on the card'); assert.equal(c.draggable, true); }
  assert.ok(p.$('fieldsBtn') && !p.$('fieldsBtn').hidden, 'Card fields is there'); assert.ok(p.$('densSeg') && !p.$('densSeg').hidden); assert.deepEqual(p.$('densSeg').querySelectorAll('button').map((b) => b.dataset.density), ['comfortable', 'compact']); await p.press(p.$('fieldsBtn')); const rows = p.doc.querySelectorAll('[role="menuitemcheckbox"]'); assert.equal(rows.length, 8, `the owner's menu has 8 rows, not ${rows.length} (the page must tell mountBar a boolean, not a function)`); assert.ok(rows.some((r) => /test/i.test(r.textContent)) && rows.some((r) => /shot|picture/i.test(r.textContent)), 'Test result and Shots are for the owner');
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.calls(/^\/api\/(?!board|flow|moves)/, 0).filter((c) => /desk-board/.test(c.path)), [], 'the settings are kept in the browser: no request');
});
test('JBD-T6 s2 Compact is today: each node tree equals DeskPanel.tile', async (t) => {
  const d = openDesk(t, { tickets: 4 }); const stored = JSON.stringify({ density: 'compact', fields: ['type', 'repo'] });
  const p = await openPage(t, { desk: d, storage: { 'desk-board:owner1': stored } }); assert.equal(p.$('board').dataset.density, 'compact'); const board = await d.get('/api/board'); const P = globalThis.DeskPanel; assert.ok(P, 'DeskPanel is on the page');
  assert.equal(p.tiles().length, 4); for (const c of p.tiles()) { const key = c.querySelector('.id').textContent; const t0 = board.tickets.find((x) => x.key === key); const want = P.tile(p.doc, JSON.parse(JSON.stringify(t0)), { guest: false, now: Date.now(), branchHover: true, branchNames: () => [] });
    assert.deepEqual(c.kids.map((k) => String(k.className)), ['cline c1', 'cline c2', 'cline c3'], `${key}: three lines`); assert.deepEqual(shape(c), shape(want), `${key}: the tree of today's tile`); }
  assert.equal(p.$('fieldsBtn').hasAttribute('disabled') || p.$('fieldsBtn').disabled === true, true, 'Card fields is greyed in Compact');
});
test('JBD-T6 s3 the agent id joins the card from the flow answer: the same nodes, no draw, no extra request; running 0 shows none', async (t) => {
  const d = openDesk(t, { tickets: 3, collector: true }); await agentsOn(d); const [a, b] = d.keys;
  const p = await openPage(t, { desk: d, net: { delay: (path) => (/^\/api\/flow/.test(path) ? 3000 : 0) } }); const before = p.tile(a); assert.ok(before, 'the card is drawn before the flow answer'); const nodes = p.tiles().slice(); const sent = p.sent.length;
  assert.equal(p.calls(/^\/api\/flow/).length, 1, 'the flow is asked once'); assert.ok(!/D\d/.test(text(jwho(before)) ?? ''), 'no id before the answer');
  await p.pass(3500); assert.equal(p.tile(a), before, 'the same node'); assert.deepEqual(p.tiles(), nodes, 'no card was made new'); assert.equal(p.sent.length, sent, 'no new request');
  const who = jwho(p.tile(a)); assert.ok(who, 'the slot'); assert.match(text(who), /^D1\b/, `the id: ${text(who)}`); assert.match(text(who), /\+1/, 'two agents: D1 +1'); assert.equal(who.hidden ?? false, false);
  assert.equal(p.tile(a).querySelector('.crun').textContent, 'running 2'); const quiet = jwho(p.tile(b)); assert.ok(!quiet || quiet.hidden || text(quiet) === '', `the ended agent is no id: ${text(quiet)}`); assert.ok(!/D\d/.test(text(p.tile(b))), 'running 0: no id on the card'); assert.deepEqual(p.errors, []);
});
test('JBD-T6 s4 a beat right after a move is still drawn (nothing is held, no beat skipped)', async (t) => {
  const d = openDesk(t, { tickets: 3 }); const [a, b] = d.keys; const p = await openPage(t, { desk: d }); assert.deepEqual(p.columns(), { inbox: 3, ready: 0, building: 0, paused: 0, review: 0, waiting_owner: 0, done: 0 });
  for (const [k, n] of [[a, 1], [b, 2]]) { d.store.update(k, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager'); d.store.move(k, 'ready', 'manager'); await p.pass(10_000); assert.equal(p.columns().ready, n, `after move ${n} the beat draws it`); }
  assert.deepEqual(p.errors, []);
});
// the drag of a card to a column, by the handlers the page puts on the nodes
async function drag(p, key, to, { drop = true } = {}) {
  const card = p.tile(key); const ev = (more = {}) => ({ preventDefault() {}, stopPropagation() {}, clientX: 300, clientY: 200, relatedTarget: null, dataTransfer: { setData() {}, effectAllowed: '' }, ...more });
  const col = p.doc.querySelectorAll('#board .col').find((c) => c.dataset.status === to); await card.ondragstart(ev()); await p.wheel.settle(); await p.pass(5);
  const mid = { card: String(card.className), col: String(col.className), others: p.doc.querySelectorAll('#board .col').map((c) => String(c.className)) }; await col.ondragover?.(ev()); mid.over = String(col.className);
  if (drop) { await col.ondrop?.(ev()); await p.wheel.settle(); } await card.ondragend?.(ev()); /* a browser sends dragend to the card after every drop, and when it is dropped in the air */ await p.pass(400); return { mid, col, card };
}
const clean = (p) => { const bad = []; for (const c of p.tiles()) for (const w of ['sent', 'lift', 'dragging', 'over']) if (has(c, w)) bad.push(`${c.querySelector('.id').textContent} ${w}`); for (const c of p.doc.querySelectorAll('#board .col')) for (const w of ['over', 'droppable', 'nodrop']) if (has(c, w)) bad.push(`${c.dataset.status} ${w}`); if (p.doc.querySelectorAll('#board .stop').length) bad.push('a stop reason is left'); return bad; };
test('JBD-T6 s5 a drag lights the columns; a refused drop, a shut column and an accepted drop each end clean, with only GET /moves and POST /move asked', async (t) => {
  const d = openDesk(t, { tickets: 3 }); const [a, b] = d.keys; for (const k of [a, b]) d.store.update(k, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager');
  const p = await openPage(t, { desk: d, net: { status: (path, m) => (m === 'POST' && /\/move$/.test(path) && /refuse/.test(globalThis.__refuse ?? '') ? 409 : 0) } });
  { const x = await drag(p, a, 'ready', { drop: false }); assert.ok(/(^| )(lift|dragging)( |$)/.test(x.mid.card), `the card lifts: ${x.mid.card}`); assert.ok(has({ className: x.mid.col }, 'droppable'), 'an allowed column lights'); assert.ok(x.mid.others.some((c) => /nodrop/.test(c)), 'the others dim'); assert.ok(has({ className: x.mid.over }, 'over'), 'the one under the pointer is stronger'); assert.deepEqual(clean(p), [], 'a drag that ends in the air'); }
  { const x = await drag(p, a, 'done'); assert.deepEqual(clean(p), [], 'a drop on a shut column'); assert.equal(p.columns().inbox, 3, 'the card stayed'); assert.equal(p.calls(/\/move$/).filter((c) => c.method === 'POST').length, 0, 'no move was asked'); }
  globalThis.__refuse = 'refuse'; { await drag(p, a, 'ready'); delete globalThis.__refuse; await p.pass(11_000); assert.deepEqual(clean(p), [], 'a refused drop'); assert.equal(p.columns().inbox, 3, 'the card is in its column'); }
  { await drag(p, b, 'ready'); await p.pass(11_000); assert.deepEqual(clean(p), [], 'an accepted drop'); assert.equal(p.columns().ready, 1, 'the card is in Ready'); }
  assert.equal(p.sent.filter((c) => c.path === '/api/people').length, 1, 'T-0449: one ask at the start of the page, who may use this desk; none from a drag');
  const paths = p.sent.map((c) => `${c.method} ${c.path.replace(/T-\d+/, 'T')}`).filter((x) => x !== 'GET /api/people' && !/^GET \/api\/(board|flow|tickets\/T$)/.test(x) && !/^GET \/(\w+\.(js|css))$/.test(x)); assert.deepEqual([...new Set(paths)].sort(), ['GET /api/tickets/T/moves', 'POST /api/tickets/T/move'].sort(), `the requests of a move: ${[...new Set(paths)]}`); assert.deepEqual(p.errors, []);
});
test('JBD-T6 s6 a person switched with "I am" gets his own settings', async (t) => {
  const d = openDesk(t, { tickets: 2 }); const p = await openPage(t, { desk: d, storage: { 'desk-board:owner1': '{"density":"compact","fields":[]}', 'desk-board:viewer1': '{"density":"comfortable","fields":["repo","shots"]}' } });
  assert.equal(p.$('board').dataset.density, 'compact', 'owner1: his Compact'); const me = p.$('me'); for (const u of ['viewer1']) { const o = p.doc.createElement('option'); o.setAttribute('value', u); o.value = u; o.textContent = u; me.append(o); } /* the picker lists the desk's people once it has asked for them */ me.value = 'viewer1'; p.b.fire(me, 'change'); await p.wheel.settle(); await p.pass(10_500); // the next beat reads the board as him
  assert.equal(p.$('board').dataset.density, 'comfortable', 'viewer1: his own, not the owner1 look'); assert.ok(p.tiles().every((c) => c.querySelectorAll('.cline').length === 0)); me.value = 'owner1'; p.b.fire(me, 'change'); await p.wheel.settle(); await p.pass(10_500); assert.equal(p.$('board').dataset.density, 'compact', 'and back');
});
test('JBD-T6 s7 storage that throws at get and at set: defaults, and a press on Compact still draws Compact in this page', async (t) => {
  const d = openDesk(t, { tickets: 2 }); const p = await openPage(t, { desk: d, before: async (pg) => { const real = pg.storage; const get = real.getItem.bind(real), set = real.setItem.bind(real); real.getItem = (k) => { if (/^desk-board:/.test(k)) throw new Error('blocked'); return get(k); }; real.setItem = (k, v) => { if (/^desk-board:/.test(k)) throw new Error('blocked'); return set(k, v); }; } });
  assert.equal(p.$('board').dataset.density, 'comfortable'); assert.equal(p.tiles().length, 2); const compact = p.$('densSeg').querySelectorAll('button').find((b) => b.dataset.density === 'compact'); await p.press(compact); await p.pass(100); assert.equal(p.$('board').dataset.density, 'compact', 'the pick lives in this page'); assert.equal(p.tiles()[0].kids.length, 3); assert.deepEqual(p.errors, [], 'no error shown or thrown');
});
test('JBD-T6 s8 a view user has both controls and no drag', async (t) => {
  const d = openDesk(t, { tickets: 2 }); const p = await openPage(t, { desk: d, viewer: { name: 'viewer1', kind: 'view' } }); await p.pass(200);
  assert.ok(p.$('fieldsBtn') && !p.$('fieldsBtn').hidden, 'Card fields'); assert.ok(p.$('densSeg') && !p.$('densSeg').hidden, 'density'); assert.equal(p.$('fieldsBtn').hasAttribute('data-change') || p.$('densSeg').hasAttribute('data-change'), false);
  assert.ok(p.tiles().length === 2 && p.tiles().every((c) => c.draggable === false), 'no drag for a view user'); assert.ok(!p.tiles().some((c) => /(^| )(lift|dragging)( |$)/.test(c.className)));
});
test('JBD-T6 s9 a ticket that is open gets no quick look under the resting mouse: one Esc closes the panel', async (t) => {
  const d = openDesk(t, { tickets: 2 }); const p = await openPage(t, { desk: d }); const card = p.tiles()[0]; await p.press(card); await p.pass(500); assert.ok(p.doc.querySelector('.panel.open'), 'the panel is open');
  await card.onmouseenter?.({ target: card }); await p.pass(700); const look = p.doc.querySelectorAll('.quickpop').filter((n) => !n.hidden && n.querySelectorAll('.quick').length); assert.equal(look.length, 0, 'no quick look for the ticket that is open');
  await p.b.fire(p.doc.body, 'keydown', { key: 'Escape' }); await p.pass(400); assert.equal(p.doc.querySelector('.panel.open'), null, 'one Esc closes the panel'); assert.deepEqual(p.errors, []);
});
const rowsOf = (p) => p.doc.querySelectorAll('[role="menuitemcheckbox"]');
const tick = (p) => rowsOf(p).map((r) => r.getAttribute('aria-checked') === 'true');
test('JBD-T6 s10 the Card fields menu on the page: 8 rows for an owner, 6 for a guest, and the next opening after "I am" is the new person\'s', async (t) => {
  const d = openDesk(t, { tickets: 2 }); const g = await openPage(t, { desk: d, viewer: { name: 'guest1', kind: 'guest' }, storage: { 'desk-board:guest1': '{"density":"comfortable","fields":["type","test","shots"]}' } }); await g.pass(200); await g.press(g.$('fieldsBtn'));
  const labels = rowsOf(g).map((r) => r.textContent.trim()); assert.equal(labels.length, 6, `a guest has 6 rows: ${labels}`); assert.ok(!labels.some((x) => /test|shot|picture/i.test(x)), 'no Test result, no Shots for a guest');
  const d2 = openDesk(t, { tickets: 2 }); const p = await openPage(t, { desk: d2, storage: { 'desk-board:owner1': '{"density":"comfortable","fields":["type"]}', 'desk-board:viewer1': '{"density":"comfortable","fields":["repo","shots"]}' } });
  await p.press(p.$('fieldsBtn')); assert.equal(rowsOf(p).length, 8); assert.deepEqual(tick(p), [true, false, false, false, false, false, false, false], 'owner1 ticks Type only'); await p.b.fire(p.$('fieldsBtn'), 'keydown', { key: 'Escape' }); await p.b.fire(p.doc.body, 'keydown', { key: 'Escape' });
  const me = p.$('me'); const o = p.doc.createElement('option'); o.setAttribute('value', 'viewer1'); o.value = 'viewer1'; o.textContent = 'viewer1'; me.append(o); me.value = 'viewer1'; p.b.fire(me, 'change'); await p.wheel.settle(); await p.pass(10_500);
  if (!rowsOf(p).length) await p.press(p.$('fieldsBtn')); assert.equal(rowsOf(p).length, 8); assert.deepEqual(tick(p), [false, true, false, false, false, false, false, true], 'the next opening shows viewer1\'s ticks (Repo, Shots), not owner1\'s');
});
// a slow answer to the move: the card stays faint, also through a beat that draws the board again; then it slides from where it was let go
test('JBD-T6 s11 a slow POST (12 s, so a 10 s beat falls inside): the card stays faint through a beat, then stands in its new column at full strength; a refused or lost one gives it back in its old column', async (t) => {
  for (const mode of ['ok', 'refused', 'lost']) {
    const d = openDesk(t, { tickets: 3 }); const [a, b] = d.keys; for (const k of [a, b]) d.store.update(k, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager');
    const post = (path, m) => m === 'POST' && /\/move$/.test(path); let wheel = null; // the request is slow on its way TO the desk: the desk has not moved the card when the beat comes
    const p = await openPage(t, { desk: d, net: { answer: (path, m, o) => (post(path, m) ? (async () => { await wheel.sleep(12_000); if (mode === 'lost') throw new TypeError('Failed to fetch'); if (mode === 'refused') return answer(409, { error: 'bad_value', message: 'made-up refusal' }); const { signal: _s, ...rest } = o; return d.ask(path, rest); })() : null) } }); wheel = p.wheel;
    const card = p.tile(a); const ev = (more = {}) => ({ preventDefault() {}, stopPropagation() {}, clientX: 300, clientY: 200, relatedTarget: null, dataTransfer: { setData() {}, effectAllowed: '' }, ...more }); const ready = p.doc.querySelectorAll('#board .col').find((c) => c.dataset.status === 'ready');
    await card.ondragstart(ev()); await p.wheel.settle(); await p.pass(5); await ready.ondragover(ev()); const pending = ready.ondrop(ev()); await card.ondragend(ev()); await p.pass(1500); pending.catch(() => {});
    assert.ok(has(p.tile(a), 'sent'), `${mode}: faint while the answer is on its way`); d.store.update(b, { name: 'Another name, changed in between' }, 'manager'); await p.pass(10_000); assert.ok(p.tile(a) && has(p.tile(a), 'sent'), `${mode}: still faint after a beat drew the board again`); assert.ok(!p.tile(a).className.includes('dragging'));
    await p.pass(6000); const col = p.tile(a).closest('.col').dataset.status; assert.ok(!has(p.tile(a), 'sent'), `${mode}: full strength after the answer`); assert.equal(col, mode === 'ok' ? 'ready' : 'inbox', `${mode}: the card is in ${col}`); assert.deepEqual(clean(p), [], `${mode}: nothing left over`);
  }
});
test('JBD-T6 s12 a POST that never answers: after 20 s the card is at full strength with no new board answer; an answer after 3 s leaves no timer behind', async (t) => {
  const d = openDesk(t, { tickets: 3 }); const [a] = d.keys; d.store.update(a, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager'); let mode = 'never'; let wheel = null; const post = (path, m) => m === 'POST' && /\/move$/.test(path);
  const p = await openPage(t, { desk: d, net: { answer: (path, m, o) => (post(path, m) ? (mode === 'never' ? new Promise(() => {}) : (async () => { await wheel.sleep(3000); const { signal: _s, ...rest } = o; return d.ask(path, rest); })()) : null) } }); wheel = p.wheel;
  const ev = (more = {}) => ({ preventDefault() {}, stopPropagation() {}, clientX: 300, clientY: 200, relatedTarget: null, dataTransfer: { setData() {}, effectAllowed: '' }, ...more }); const drop = async (key) => { const card = p.tile(key); const ready = p.doc.querySelectorAll('#board .col').find((c) => c.dataset.status === 'ready'); await card.ondragstart(ev()); await p.wheel.settle(); await p.pass(5); await ready.ondragover(ev()); const pending = ready.ondrop(ev()); await card.ondragend(ev()); pending.catch(() => {}); };
  await drop(a); await p.pass(1500); assert.ok(has(p.tile(a), 'sent'), 'faint while waiting'); const boards = p.calls(/^\/api\/board/).length; await p.pass(20_500); assert.ok(!has(p.tile(a), 'sent'), 'after 20 s with no answer the card is at full strength'); assert.equal(p.tile(a).closest('.col').dataset.status, 'inbox', 'still in its old column');
  assert.ok(p.calls(/^\/api\/board/).length >= boards, 'beats went on'); assert.equal(has(p.tile(a), 'dragging') || has(p.tile(a), 'lift'), false);
  mode = 'slow'; const [, b] = d.keys; d.store.update(b, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager'); const jobsBefore = new Set(p.wheel.jobs.keys()); await drop(b);  const moveTimers = [...p.wheel.jobs].filter(([id, j]) => !jobsBefore.has(id) && !j.every && j.at - p.wheel.now >= 15_000).map(([id]) => id); /* the timer of the move: the only new one that is far ahead (my own sleep for the slow answer is 3 s) */ await p.pass(3500); await p.pass(500); assert.ok(!has(p.tile(b), 'sent'), 'answered: full strength'); assert.equal(p.tile(b).closest('.col').dataset.status, 'ready');
  assert.deepEqual(moveTimers.filter((id) => p.wheel.jobs.has(id)), [], `the timer of the move (${moveTimers}, 20 s) is still in the wheel after the answer`); assert.ok(moveTimers.length <= 1, 'one timer for one move');
});

// JBD-T6 s13 the focus after an M move (final review 12-30): a late answer never takes the focus from a second move menu; a normal move still ends on the moved card
test('JBD-T6 s13 a slow move answer leaves the focus in a second M menu; a normal move ends with the focus on the moved card', async (t) => {
  const keyEv = (key) => ({ key, preventDefault() {}, stopPropagation() {}, target: {} });
  for (const mode of ['slow', 'fast']) {
    const d = openDesk(t, { tickets: 3 }); const [a, b] = d.keys; for (const k of [a, b]) d.store.update(k, { prompt: 'Made-up prompt', fields: { repeatCheck: 'clear' } }, 'manager'); let wheel = null;
    const p = await openPage(t, { desk: d, net: { answer: (path, m, o) => (m === 'POST' && /\/move$/.test(path) && mode === 'slow' ? (async () => { await wheel.sleep(5000); const { signal: _s, ...rest } = o; return d.ask(path, rest); })() : null) } }); wheel = p.wheel;
    const menus = () => (p.doc.body.kids ?? []).filter((n) => /movemenu/.test(String(n.className))); const buttons = (m) => (function w(n) { return [...(n.tagName === 'BUTTON' || n.tag === 'button' ? [n] : []), ...(n.kids ?? []).flatMap(w)]; })(m);
    const open = async (key) => { const before = menus().length; await p.tile(key).onkeydown(keyEv('M')); await p.pass(200); assert.ok(menus().length > before, 'a move menu opened'); return menus().at(-1); };
    const m1 = await open(a); const pick = buttons(m1).find((x) => !x.disabled && x.onclick); assert.ok(pick, 'a column to move to'); pick.onclick(); await p.pass(300);
    if (mode === 'slow') { const m2 = await open(b); assert.ok(m2.contains(p.doc.activeElement), 'the second menu has the focus'); await p.pass(8000); assert.ok(m2.contains(p.doc.activeElement), 'the late answer left the focus in the second menu'); }
    else { await p.pass(1500); assert.equal(p.doc.activeElement?.dataset?.key, a, 'the focus is on the moved card'); }
  }
});
