// JCL-T6 [sev:high] Dev Desk T-0393 (D17): the page. The button, the confirm, the menu, the drag. The store decides; the page only asks and shows.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// JCL-T6 s1 doorHint on 14 shapes, and against answerOf · s2 doorLine: each word · s3 the detail: button place and text, confirm no = no POST, yes = POST with the door word, a refusal, agents, a second press
// JCL-T6 s4 view user and guest: no button · s5 the tile has no button, the status menu has no Done · s6 the board: M and drop ask the same confirm; No leaves the card; an unanswered one cannot be picked
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.mjs';
import * as storeMod from '../src/store.mjs';
import { CONFIG as CRD, NOW, all, byClass, cls, drawer, mk, need, panelJs, plain, refused, runPage, tick, walk } from './helpers/crd-fixture.mjs';
import { PAUSE_DIR, at, json, junior } from './helpers/jcl-kit.mjs';

const J = (over = {}, fields = {}) => mk({ category: 'Junior issue', status: 'ready', ownerWords: 'The lamp is dim', ...over }, { objective: 'Find why the lamp is dim', blocker: 'No access to the room', ...fields });
const ENTRY = (over = {}) => ({ ok: true, door: 'close', by: 'fields.answer', shown: 'B (design review)', auto: false, live: null, ...over });
const MOVES_OK = (entry) => ({ inbox: { ok: false, reason: 'Already here', code: 'same' }, done: entry });
const doorBtn = (el) => all(el, (n) => n.dataset?.role === 'door');
const T = 'T-0901';

test('JCL-T6 s1 doorHint: close for an open answered junior issue, reopen for one closed by the door, else nothing; the same as the store reads', () => {
  const { P } = panelJs(); need(P, 'doorHint', 'doorLine');
  const SHAPES = [
    ['answer', J({}, { answer: 'B (design review)' }), 'close'], ['designPick', J({}, { designPick: 'A' }), 'close'], ['owner words line', J({ ownerWords: 'The lamp is dim\nOwner answer 12-29: B (design review)' }), 'close'],
    ['live id', J({}, { live: '3f9c2ab' }), 'close'], ['deployed id', J({}, { deployed: 'ABCDEF1234' }), 'close'], ['in each open column', J({ status: 'waiting_owner' }, { answer: 'B' }), 'close'],
    ['verdict only', J({}, { verdict: 'B', resolution: 'B', result: 'B', fixBranch: 'feature/x' }), null], ['a line that is no answer', J({ ownerWords: 'The lamp\nOwner answer 12-29: a decision is pending' }), null],
    ['a normal ticket', J({ category: 'Rooms' }, { answer: 'B' }), null], ['a normal ticket that waits on the owner (31 Dec)', J({ category: 'Rooms', status: 'waiting_owner' }, {}), 'close'], ['done, not closed by the door', J({ status: 'done' }, { answer: 'B' }), null], ['repeat', J({ status: 'duplicate' }, { answer: 'B' }), null],
    ['no objective', J({}, { answer: 'B', objective: '' }), null], ['no blocker', J({}, { answer: 'B', blocker: null }), null], ['no answer', J({}, {}), null],
    ['closed by the door', J({ status: 'done' }, { answer: 'B', closedBy: 'owner1', closedAt: '2026-12-29T10:00:00.000Z' }), 'reopen'], ['closed, category changed', J({ status: 'done', category: 'Rooms' }, { closedBy: 'owner1' }), 'reopen'],
  ];
  for (const [label, t, want] of SHAPES) assert.equal(P.doorHint(plain(t)) ?? null, want, label);
  // the store's own reading of the answer agrees where it is exported
  if (typeof storeMod.answerOf === 'function') for (const [label, t, want] of SHAPES.filter(([, , w]) => w !== 'reopen')) {
    const open = !['done', 'duplicate'].includes(t.status) && t.category === 'Junior issue'; assert.equal(open && storeMod.answerOf(plain(t)) !== null && Boolean(t.fields.objective) && Boolean(t.fields.blocker), want === 'close' && t.category === 'Junior issue', `answerOf: ${label}`);
  }
});

test('JCL-T6 s2 doorLine: one line, the words of the plan and of ruling R10', () => {
  const { P } = panelJs(); need(P, 'doorLine'); const t = (over = {}, f = {}) => plain(J({ key: T, ...over }, f));
  const line = (over, entry, f) => P.doorLine(t(over, f), plain(entry));
  assert.equal(line({}, ENTRY()), `Close ${T}? Answer: B (design review). Fix not live.`);
  assert.equal(line({}, ENTRY({ by: 'fields.designPick', shown: 'B' })), `Close ${T}? Design pick: B. Fix not live.`);
  assert.equal(line({}, ENTRY({ by: 'fields.designPick', shown: 'B', auto: true })), `Close ${T}? Design pick: B, picked automatically, not by the owner. Fix not live.`);
  assert.equal(line({}, ENTRY({ by: 'ownerWords', shown: 'Owner answer 12-29: B (design review)' })), `Close ${T}? Owner answer 12-29: B (design review). Fix not live.`);
  assert.equal(line({}, ENTRY({ live: '3f9c2ab' })), `Close ${T}? Answer: B (design review). Fix live: 3f9c2ab.`);
  assert.equal(line({}, ENTRY({ by: 'fields.live', shown: '', live: '3f9c2ab' })), `Close ${T}? Fix live: 3f9c2ab.`);
  assert.equal(line({ running: 3 }, ENTRY()), `Close ${T}? Answer: B (design review). Fix not live. 3 agents running on it.`);
  assert.equal(line({ running: 0 }, ENTRY()), `Close ${T}? Answer: B (design review). Fix not live.`);
  assert.equal(line({ status: 'done' }, { ok: true, door: 'reopen' }, { closedBy: 'owner1' }), `Reopen ${T}? It goes back to Inbox.`);
  assert.equal(line({}, { ok: true, door: 'close', by: 'owner', shown: null, live: null }), `Close ${T}?`);
  assert.ok(!line({ running: 2 }, ENTRY()).includes('\n'));
});

const withMoves = (entry) => ({ [`GET /api/tickets/${T}/moves`]: MOVES_OK(entry) });
async function opened(t, { answers = {}, confirm = () => true, live, ...o } = {}) {
  const asked = []; const d = drawer({ confirm: (q) => { asked.push(q); return typeof confirm === 'function' ? confirm(q) : confirm; }, answers, ...(live ? { live } : {}), ...o }); need(d.P, 'doorHint');
  await d.open(plain(t)); await tick(5); return Object.assign(d, { asked, posts: () => d.calls.filter(([m, p]) => m === 'POST' && /\/move$/.test(p)) });
}

test('JCL-T6 s3 the detail: the button sits after the status pill, asks, and posts the door word only on yes', async () => {
  const d = await opened(J({}, { answer: 'B (design review)' }), { answers: withMoves(ENTRY()), confirm: false }); const [b] = doorBtn(d.el); assert.ok(b, 'a door button'); assert.equal(doorBtn(d.el).length, 1);
  assert.equal(b.tagName, 'BUTTON'); assert.equal(b.textContent, 'Close issue'); assert.equal(b.className, '', 'a plain button, no class');
  const row = b.parent; assert.ok(cls(row, 'prow')); const i = row.children.indexOf(b); assert.ok(cls(row.children[i - 1], 'statuswrap') || row.children[i - 1].dataset?.role === 'status', 'right after the status pill');
  assert.equal(row.children[i + 1]?.textContent, 'Close', 'before the panel Close'); assert.equal(row.children.at(-1).textContent, 'Close');
  // no: asked, no POST, nothing moved
  await d.fire(b, 'click'); await tick(5); assert.deepEqual(d.asked, [`Close ${T}? Answer: B (design review). Fix not live.`]); assert.equal(d.posts().length, 0); assert.deepEqual(d.changed, []);
  assert.ok(d.calls.some(([m, p]) => m === 'GET' && p === `/api/tickets/${T}/moves`), 'it asked the store');
  // yes: one POST with the door word, then the ticket is read again, the page is told
  const y = await opened(J({}, { answer: 'B (design review)' }), { answers: { ...withMoves(ENTRY()), [`GET /api/tickets/${T}`]: plain(J({ status: 'done' }, { answer: 'B (design review)', closedBy: 'owner1', closedAt: '2026-12-29T10:00:00.000Z' })) }, confirm: true });
  await y.fire(doorBtn(y.el)[0], 'click'); await tick(10);
  assert.deepEqual(y.posts().map(([, p, body]) => [p, body]), [[`/api/tickets/${T}/move`, { to: 'done', door: 'close' }]]); assert.deepEqual(y.changed, [T]);
  const order = y.calls.map(([m, p]) => `${m} ${p}`); assert.ok(order.indexOf(`GET /api/tickets/${T}`) > order.indexOf(`POST /api/tickets/${T}/move`), 'read again after the move');
  assert.ok(all(y.el, (n) => n.dataset?.role === 'status')[0].textContent.includes('Done'), 'the pill shows Done');
  // Reopen
  const r = await opened(J({ status: 'done' }, { answer: 'B', closedBy: 'owner1', closedAt: '2026-12-29T10:00:00.000Z' }), { answers: { [`GET /api/tickets/${T}/moves`]: { inbox: { ok: true, door: 'reopen' } } } });
  const rb = doorBtn(r.el); assert.equal(rb.length, 1); assert.equal(rb[0].textContent, 'Reopen'); await r.fire(rb[0], 'click'); await tick(10);
  assert.deepEqual(r.asked, [`Reopen ${T}? It goes back to Inbox.`]); assert.deepEqual(r.posts().map(([, , body]) => body), [{ to: 'inbox', door: 'reopen' }]);
});

test('JCL-T6 s3b a refusal of the store is shown in the page and nothing is asked; a failed POST says its words; agents running are told', async () => {
  const no = await opened(J({}, { answer: 'B' }), { answers: { [`GET /api/tickets/${T}/moves`]: MOVES_OK({ ok: false, reason: 'Owner closes tickets', code: 'owner_only' }) } });
  await no.fire(doorBtn(no.el)[0], 'click'); await tick(5); assert.deepEqual(no.asked, []); assert.equal(no.posts().length, 0);
  assert.equal(all(no.el, (n) => n.dataset?.role === 'error-status')[0].textContent, 'Owner closes tickets');
  const bad = await opened(J({}, { answer: 'B' }), { answers: { ...withMoves(ENTRY()), [`POST /api/tickets/${T}/move`]: refused('Not a next step', 'bad_move') } });
  await bad.fire(doorBtn(bad.el)[0], 'click'); await tick(10); assert.equal(all(bad.el, (n) => n.dataset?.role === 'error-status')[0].textContent, 'Not a next step'); assert.deepEqual(bad.changed, []);
  // the move was good, the read after it failed: the close is done, nothing is said
  const mute = await opened(J({}, { answer: 'B' }), { answers: { ...withMoves(ENTRY()), [`GET /api/tickets/${T}`]: new Error('network gone') } });
  await mute.fire(doorBtn(mute.el)[0], 'click'); await tick(10); assert.equal(all(mute.el, (n) => n.dataset?.role === 'error-status')[0].textContent, ''); assert.deepEqual(mute.changed, [T]);
  // agents running on it come from the live number, not from the ticket
  const run = await opened(J({}, { answer: 'B (design review)' }), { answers: withMoves(ENTRY()), live: (k) => ({ running: k === T ? 2 : 0 }) });
  await run.fire(doorBtn(run.el)[0], 'click'); await tick(5); assert.deepEqual(run.asked, [`Close ${T}? Answer: B (design review). Fix not live. 2 agents running on it.`]);
  // a second press while one runs does nothing
  let release; const gate = new Promise((r) => { release = r; });
  const two = await opened(J({}, { answer: 'B (design review)' }), { answers: { ...withMoves(ENTRY()), [`POST /api/tickets/${T}/move`]: async () => { await gate; return plain(J({ status: 'done' }, { answer: 'B', closedBy: 'owner1' })); } } });
  const b = doorBtn(two.el)[0]; two.fire(b, 'click'); await tick(10); two.fire(b, 'click'); await tick(10); release(); await tick(20); assert.equal(two.posts().length, 1, 'one POST for two presses');
});

test('JCL-T6 s4 no button for a view user, for a guest, or where the ticket gives no hint', async () => {
  const t = J({}, { answer: 'B (design review)' });
  for (const o of [{ readOnly: true, guest: true, owner: false }, { guest: true, owner: false, readOnly: true }]) { const d = await opened(t, { answers: withMoves(ENTRY()), ...o }); assert.equal(doorBtn(d.el).length, 0); assert.ok(!d.el.textContent.includes('Close issue')); assert.ok(!d.calls.some(([, p]) => /\/moves$/.test(p)), 'no ask of the store'); }
  for (const [label, x] of [['normal', J({ category: 'Rooms' }, { answer: 'B' })], ['unanswered', J({}, {})], ['done by pull request', J({ status: 'done' }, { answer: 'B' })]]) {
    const d = await opened(x, { answers: withMoves(ENTRY()) }); assert.equal(doorBtn(d.el).length, 0, label); assert.ok(!d.el.textContent.includes('Close issue') && !byClass(d.el, 'prow')[0].textContent.includes('Reopen'), label);
  }
});

test('JCL-T6 s5 the tile has no button, and the status menu still has no Done', async () => {
  const { P, document } = panelJs(); need(P, 'tile'); const tile = P.tile(document, plain(J({ running: 0 }, { answer: 'B (design review)' })), { now: NOW, guest: false });
  assert.equal(all(tile, (n) => n.tagName === 'BUTTON' || n.dataset?.role === 'door').length, 0); assert.ok(!tile.textContent.includes('Close issue') && !tile.textContent.includes('Reopen'));
  const d = await opened(J({ status: 'review' }, { answer: 'B' }), { answers: withMoves(ENTRY()) }); await d.fire(all(d.el, (n) => n.dataset?.role === 'status')[0], 'click');
  const menu = all(d.el, (n) => n.dataset?.role === 'moves')[0]; assert.ok(menu, 'the status menu opens'); assert.ok(!menu.textContent.includes('Done'), 'no Done in the status menu');
});

// ---- the board: M, drag and drop on a real desk of made-up tickets ----
function board() {
  const store = openStore(':memory:', { ...CRD, pauseDir: PAUSE_DIR, closers: [] }); const o = { by: 'agent1', agent: 'agent1', owner: 'owner1' };
  const make = (fields, status = 'review', over = {}) => { const t = store.createTicket({ version: 'V', category: 'Junior issue', feature: 'F', name: `Lamp ${fields.answer ?? 'none'} ${status}`, ownerWords: 'The lamp is dim', prompt: 'Check the lamp.', ...over,
    fields: { objective: 'Find why the lamp is dim', blocker: 'No access to the room', ...fields } }, 'owner1'); at(store, t.key, status, o); return t.key; };
  return { store, make };
}
const keyEv = (key) => ({ key, preventDefault() {}, stopPropagation() {}, target: {} });
async function onBoard(t, store, opts = {}) {
  const p = await runPage(t, store, opts); const asked = []; let answer = true; p.page.confirm = (q) => { asked.push(q); return answer; }; const bodies = []; const f = p.page.fetch;
  p.page.fetch = async (path, o) => { bodies.push([o?.method ?? 'GET', path, o?.body ? JSON.parse(o.body) : null]); return f(path, o); };
  const card = (key) => { const c = p.cards().find((x) => x.dataset?.key === key); assert.ok(c, `a card for ${key}`); return c; };
  const posts = () => bodies.filter(([m, path]) => m === 'POST' && /\/move$/.test(path));
  const menuFor = async (key) => { await card(key).onkeydown(keyEv('M')); await tick(60); const menus = (p.page.document.body.kids ?? []).filter((n) => /movemenu/.test(String(n.className))); assert.ok(menus.length, 'a move menu opened'); // earlier menus stay in this stand-in DOM: the last one is this one
    return walk(menus.at(-1), (n) => n.tag === 'button'); };
  const column = (status) => walk(p.byId.get('board'), (n) => n.dataset?.status === status && n.tag === 'section')[0];
  return Object.assign(p, { asked, say: (v) => { answer = v; }, bodies, posts, card, menuFor, column });
}

test('JCL-T6 s6 M and a drop ask the same confirm; No leaves the card where it was; Yes posts the door word', async (t) => {
  const { store, make } = board(); const k = make({ answer: 'B (design review)' }), k2 = make({ answer: 'B (design review)' }, 'ready'); const u = make({}, 'review');
  const p = await onBoard(t, store);
  // M: the menu offers Done, in the words of the plan
  const buttons = await p.menuFor(k); const done = buttons.find((b) => String(b.textContent).startsWith('Done')); assert.equal(done.textContent, 'Done: close the issue'); assert.equal(typeof done.onclick, 'function');
  p.say(false); await done.onclick(); await tick(40); assert.deepEqual(p.asked, [`Close ${k}? Answer: B (design review). Fix not live.`]); assert.equal(p.posts().length, 0); assert.equal(store.get(k).status, 'review', 'No leaves it');
  p.say(true); const again = (await p.menuFor(k)).find((b) => String(b.textContent).startsWith('Done')); await again.onclick(); await tick(80);
  assert.deepEqual(p.posts().map(([, , b]) => b), [{ to: 'done', door: 'close' }]); assert.equal(p.asked.length, 2); assert.equal(store.get(k).status, 'done'); assert.equal(store.get(k).fields.closedBy, 'owner1');
  // an unanswered issue: the menu says why and cannot be picked
  const none = (await p.menuFor(u)).find((b) => String(b.textContent).startsWith('Done')); assert.equal(none.textContent, 'Done: No answer recorded'); assert.ok(!none.onclick, 'cannot be picked'); const asks = p.asked.length;
  // drag and drop: the same words
  p.say(false); await p.card(k2).ondragstart({ dataTransfer: { setData() {}, effectAllowed: '' }, preventDefault() {} }); await tick(60);
  const col = p.column('done'); assert.ok(/droppable/.test(col.className), 'Done takes the card'); await col.ondrop({ preventDefault() {} }); await tick(40);
  assert.equal(p.asked.length, asks + 1); assert.equal(p.asked.at(-1), `Close ${k2}? Answer: B (design review). Fix not live.`); assert.equal(store.get(k2).status, 'ready'); assert.equal(p.posts().length, 1, 'No: no new POST');
  p.say(true); await p.card(k2).ondragstart({ dataTransfer: { setData() {}, effectAllowed: '' }, preventDefault() {} }); await tick(60); await p.column('done').ondrop({ preventDefault() {} }); await tick(80);
  assert.equal(store.get(k2).status, 'done'); assert.deepEqual(p.posts().at(-1)[2], { to: 'done', door: 'close' });
  // the unanswered one: the Done column refuses, with the reason, and a drop asks nothing
  const n = p.asked.length; await p.card(u).ondragstart({ dataTransfer: { setData() {}, effectAllowed: '' }, preventDefault() {} }); await tick(60);
  assert.ok(/nodrop/.test(p.column('done').className)); assert.ok(walk(p.column('done'), (x) => x.className === 'stop').some((x) => x.textContent === 'No answer recorded'));
  await p.column('done').ondrop({ preventDefault() {} }); await tick(30); assert.equal(p.asked.length, n); assert.equal(store.get(u).status, 'review');
});

test('JCL-T6 s6b Reopen by the menu and by a drop; the move of today (no door) asks nothing', async (t) => {
  const { store, make } = board(); const k = make({ answer: 'B (design review)' }); store.move(k, 'done', 'owner1', { door: 'close' });
  const n = store.createTicket({ version: 'V', category: 'Rooms', feature: 'F', name: 'Lamp shelf', ownerWords: 'A shelf', prompt: 'Build the shelf.' }, 'owner1'); store.update(n.key, { prompt: 'x', fields: { repeatCheck: 'clear' } }, 'agent1');
  const p = await onBoard(t, store); const menu = await p.menuFor(k); const reopen = menu.find((b) => b.textContent === 'Inbox: reopen'); assert.ok(reopen, menu.map((b) => b.textContent).join('|'));
  await reopen.onclick(); await tick(80); assert.deepEqual(p.asked, [`Reopen ${k}? It goes back to Inbox.`]); assert.deepEqual(p.posts().at(-1)[2], { to: 'inbox', door: 'reopen' }); assert.equal(store.get(k).status, 'inbox');
  // a plain move asks nothing and sends no door word
  const b2 = await p.menuFor(n.key); const ready = b2.find((b) => String(b.textContent).startsWith('Ready')); await ready.onclick(); await tick(80);
  assert.equal(p.asked.length, 1, 'no confirm for a move of today'); assert.deepEqual(p.posts().at(-1)[2], { to: 'ready' }); assert.equal(store.get(n.key).status, 'ready');
});

test('JCL-T6 s6c a view user has no M, no drag and no ask of the store', async (t) => {
  const { store, make } = board(); const k = make({ answer: 'B (design review)' }); const p = await onBoard(t, store, { board: (b) => ({ ...b, viewer: { kind: 'view' } }) });
  const before = p.bodies.length; await p.card(k).onkeydown(keyEv('M')); await tick(40); assert.equal(p.bodies.slice(before).filter(([, path]) => /\/moves$/.test(path)).length, 0);
  assert.notEqual(p.card(k).draggable, true); assert.equal(p.posts().length, 0); assert.equal(p.asked.length, 0); assert.equal(store.get(k).status, 'review');
});
