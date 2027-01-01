// TSL-T9 [sev:critical] Dev Desk T-0391: a guest and a view user get nothing more than today; a ticket with no sheet is answered as before.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected
// as an output, we close saying the testing has been successful. If not, then we continue iterating until the expected output has been matched."
// Rules of the lead (RULES.md): "Guests and view users see nothing more than today."
// DESK PART (the drawer comparison of the page joins this file when the page is built, see the report):
// TSL-T9 s1 (mutant: the 3 keys left in bareTicket) a guest and a view user: no sheet text, seen text, verdict, run picture path in the board, ticket, PATCH, move and flow answers.
// TSL-T9 s2 (mutant: the history filter off) no "sheet" or "runs" entry in any history a guest gets; the other entries stay.
// TSL-T9 s3 a hand-listed picture or text in beforeAfter stays for a guest; an empty list is left out; fields.tests stays text.
// TSL-T9 s4 the owner and the agent still get all of it (so s1 is not an empty proof); a guest cannot write a sheet or a run.
// TSL-T9 s5 a ticket with no sheet: the board, ticket, flow and guest answers equal, but for the clock, what the base code gave for the same data
//   (test/fixtures/tsl/old-ticket-answers.json, made from the base commit by test/helpers/tsl-answers.mjs).
//   12-29 (T-0390): 6 cells differ on purpose, the "colour" of the pending test and run stages: the expected model of test is now sonnet (blue) and of run haiku (purple), was opus (blue) and sonnet (green); the fixture holds the new colours, nothing else changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guestSee } from '../src/guest-view.mjs';
import { createDeskServer } from '../src/server.mjs';
import { answers } from './helpers/tsl-answers.mjs';
import { L1, L2, L3, SEEN, SHEET, rig } from './helpers/tsl-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = { owners: ['zz-owner'], branches: { repos: [{ name: 'zzopen', dir: '/zz/zzopen', private: false }] } };
const K = 'T-0001';
const GUESTS = { 'a guest on the public door': { who: 'zz-viewer', publicMode: true }, 'a view user': { kind: 'view' } };
const OWNERS = { 'an owner': { who: 'zz-owner', publicMode: true }, 'an agent': { kind: 'agent' }, 'an admin': { kind: 'admin' } };

// A ticket of the open project that went through 2 rounds, with hand-listed pictures and a text in fields.tests.
function loopTicket(t) {
  const g = rig(t); g.makePics(); const key = g.ticket();
  g.store.update(key, { fields: { beforeAfter: ['Before: the old lamp list', '/home/zz/shots/zz-hand.png'], tests: 'Testing successful: 3 pass', checks: 'gate: 3 pass' } }, 'zz-agent1');
  g.sheet(key); g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' }); g.round(key, 2, { 1: 'y', 2: 'y', 3: 'y' });
  return g;
}
// Every answer a ticket can have in one list: [method, path, body of the answer].
function bodies(g) {
  const ticket = g.get(K); const board = { tickets: g.store.list(), levels: g.store.levels(), statuses: [], moves: {}, config: {}, activity: {} };
  const moved = (() => { try { return { ...g.store.move(K, 'ready', 'zz-agent1'), action: null }; } catch { return g.get(K); } })();
  return [['GET', '/api/board', board], ['GET', `/api/tickets/${K}`, ticket], ['PATCH', `/api/tickets/${K}`, g.store.update(K, { fields: { checks: 'gate: 4 pass' } }, 'zz-agent1')], ['POST', `/api/tickets/${K}/move`, moved]];
}
const MARKS = (g) => [L1, L2, L3, ...SEEN, 'expectedSheet', 'testRuns', 'testVerdict', 'r1 line', 'r2 line', g.pics, '/pics/r1-', '/pics/r2-', 'sheetRev', '"sheet"', '"runs"'];
const found = (g, body) => { const text = JSON.stringify(body); return MARKS(g).filter((m) => text.includes(m)); };

test('TSL-T9 s1 (mutant: the 3 keys left in bareTicket) a guest and a view user get no sheet, seen text, verdict, picture path or history entry in any answer', (t) => {
  const g = loopTicket(t); const all = bodies(g);
  for (const [who, ask] of Object.entries(GUESTS)) {
    const see = guestSee(PUBLIC, { ...ask, tickets: () => g.store.list() }); assert.equal(see.guest, true, who);
    for (const [method, path, body] of all) {
      const out = see.answer(method, path, 200, JSON.parse(JSON.stringify(body)));
      assert.equal(out.status, 200, `${who} ${method} ${path}`); assert.deepEqual(found(g, out.body), [], `${who} ${method} ${path}`);
      assert.ok(JSON.stringify(out.body).includes('Lamp list gets an Add button'), `${who} ${method} ${path}: the ticket is still there`);
    }
  }
});

test('TSL-T9 s1 over the wire the same: a flow answer holds no `testing` for a guest, and the stage states are the old ones', async (t) => {
  const g = loopTicket(t); const { serve, addAgent } = await import('./fixtures/bmv/desk.mjs');
  const { DatabaseSync } = await import('node:sqlite'); const { listAgents } = await import('../src/collector.mjs'); const db = new DatabaseSync(':memory:'); listAgents(db);
  for (const name of [`build ${K}: W1`, `test ${K}: W1`, `run ${K} r1: a`]) addAgent(db, { name, state: 'ended', repo: 'zzopen' });
  const server = createDeskServer(g.store, { flow: { db, config: { ...g.store.config, flow: { chainSince: '2026-12-04', rewriteSince: '2026-12-13', moduleSince: '2026-12-05T09:00:00Z', refreshMs: 30000, finalReviews: ['code-review'], colours: {}, contextWindow: 200000, activeMs: 90000 } }, status: () => ({}) } });
  const base = await serve(t, server);
  const owner = await (await fetch(`${base}/api/flow?window=48h`, { headers: { 'x-desk-user': 'zz-owner' } })).json();
  assert.ok(owner.nodes.some((n) => 'testing' in n), 'the owner sees the summary on the graph (so the proof below is not empty)');
  for (const [who, ask] of Object.entries(GUESTS)) {
    const see = guestSee(PUBLIC, { ...ask, tickets: () => g.store.list() }); const out = see.answer('GET', '/api/flow', 200, JSON.parse(JSON.stringify(owner)));
    assert.equal(out.status, 200); assert.equal(JSON.stringify(out.body).includes('"testing"'), false, `${who}: no testing key`); assert.deepEqual(found(g, out.body), [], who);
    const state = (b) => Object.fromEntries(b.nodes.filter((n) => n.kind === 'stage').map((n) => [n.id, n.stage?.state]));
    const mine = state(out.body); assert.ok(Object.keys(mine).length > 0, 'a stage list');
    for (const [id, st] of Object.entries(mine)) assert.equal(st, state(owner)[id], `${who}: ${id} keeps the state the graph gave`);
  }
});

test('TSL-T9 s2 (mutant: the history filter off) no "sheet" or "runs" entry in a guest\'s history; the other entries stay', (t) => {
  const g = loopTicket(t); const body = JSON.parse(JSON.stringify(g.get(K)));
  assert.ok(body.history.some((h) => h.action === 'sheet') && body.history.some((h) => h.action === 'runs'), 'the owner\'s history has them');
  for (const [who, ask] of Object.entries(GUESTS)) {
    const out = guestSee(PUBLIC, { ...ask, tickets: () => g.store.list() }).answer('GET', `/api/tickets/${K}`, 200, JSON.parse(JSON.stringify(body)));
    const acts = out.body.history.map((h) => h.action); assert.equal(acts.includes('sheet') || acts.includes('runs'), false, who);
    assert.ok(acts.includes('created') && acts.includes('updated'), `${who}: the old entries stay`);
  }
});

test('TSL-T9 s3 hand-listed pictures and text stay for a guest; only the run pictures leave; an empty list is left out; fields.tests stays text', (t) => {
  const g = loopTicket(t); const see = guestSee(PUBLIC, { who: 'zz-viewer', publicMode: true, tickets: () => g.store.list() });
  const own = g.get(K); assert.equal(own.fields.beforeAfter.length, 5, 'owner: two by hand, three run pictures');
  const out = see.answer('GET', `/api/tickets/${K}`, 200, JSON.parse(JSON.stringify(own))).body;
  assert.equal(out.fields.beforeAfter[0], 'Before: the old lamp list'); assert.equal(out.fields.beforeAfter.length, 2); assert.equal(out.fields.tests, 'Testing successful: 3 pass', 'text stays text');
  const h = rig(t); h.makePics(); const k = h.ticket(); h.sheet(k); h.round(k, 1, { 1: 'y' });
  assert.equal(h.get(k).fields.beforeAfter.length, 1);
  const only = guestSee(PUBLIC, { who: 'zz-viewer', publicMode: true, tickets: () => h.store.list() }).answer('GET', `/api/tickets/${k}`, 200, JSON.parse(JSON.stringify(h.get(k)))).body;
  assert.equal('beforeAfter' in only.fields, false, 'only run pictures: the key is left out');
});

test('TSL-T9 s4 the owner, an agent and an admin get all of it, and a guest cannot write a sheet or a run', (t) => {
  const g = loopTicket(t);
  for (const [who, ask] of Object.entries(OWNERS)) {
    const see = guestSee(PUBLIC, { ...ask, tickets: () => g.store.list() }); const body = g.get(K);
    const out = see.answer('GET', `/api/tickets/${K}`, 200, body); assert.equal(out.body, body, `${who}: the same object`);
  }
  const stranger = rig(t); stranger.ticket(); stranger.sheet(K);
  for (const body of [{ addRuns: [{ round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'n' }] }, { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2) } }])
    assert.throws(() => stranger.store.update(K, body, 'zz-viewer'), (e) => e.code === 'owner_only');
});

test('TSL-T9 s5 a ticket with no sheet: board, ticket, flow and guest answers are those the base code gave for the same data', async () => {
  const want = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'tsl', 'old-ticket-answers.json'), 'utf8'));
  const got = await answers(ROOT); assert.equal(JSON.stringify(got.guest).includes('"strip"'), false);
  got.flow.nodes = got.flow.nodes.map(({ strip, ...n }) => { assert.ok(strip === undefined || n.kind === 'ask'); return n; }); // 2027-01-01 (T-0007): the row of steps is new on the ask box of a ticket, and only there (SOT-T1)
  for (const b of [got.board.body, got.guest.board.body ?? got.guest.board]) { assert.ok(b.config?.site, JSON.stringify(Object.keys(b))); delete b.config.site; } // T-0425: the one new key of the board config (BCF-T1 s9)
  for (const part of Object.keys(want)) assert.deepEqual(got[part], want[part], `${part} is as the base gave it`);
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort());
  assert.equal(JSON.stringify(got).includes('"testing"'), false); assert.equal(JSON.stringify(got).includes('testVerdict'), false);
});

// ---- PAGE PART (T-0391, test writer B): the drawer, tile and quick look ----
// TSL-T9 s6 (mutant: a Testing block made for a ticket with no sheet) a ticket with no sheet: the drawer, the tile and the quick look equal what the page of the base commit drew.
// TSL-T9 s7 (mutant: the Testing block drawn for a guest) a guest or a view user: no block, no Needs you item, no mark, no sheet text; the drawer equals that of the ticket without the 3 keys.
// TSL-T9 s8 the owner and an agent do get the block on the same ticket (so s7 is not an empty proof).
import { drawn, panelJs, plain, pub, SHAPES, NOW, mk } from './helpers/crd-fixture.mjs';
import { STUCK, baseSources, drawerWith, headSources, made, miss, full } from './helpers/tsl-page.mjs';

const sources = () => headSources(pub);
const hasLoop = (el) => { const out = []; const walk = (n) => { if (n.dataset?.role === 'testing') out.push(n); for (const c of n.children ?? []) walk(c); }; walk(el); return out.length; };
const bare = (t) => { const x = plain(t); for (const k of ['expectedSheet', 'testRuns', 'testVerdict']) delete x.fields[k]; return x; };

// 12-29 (T-0324): a red reason has a line of its own, c2b; the base has it as the last part of line 2. Put back there, the tiles must be the same.
const oneLine = (c) => { const i = c.kids.findIndex((k) => k.cls === 'cline c2b'); if (i < 0) return c; const kids = c.kids.filter((_, n) => n !== i); return { ...c, kids: kids.map((k) => (k.cls === 'cline c2' ? { ...k, kids: [...k.kids, ...c.kids[i].kids] } : k)) }; };
// 31 Dec (T-0393): a ticket that waits on the owner has a Close ticket button; the base has none.
const noDoor = (c) => (c && typeof c === 'object' && c.kids ? { ...c, kids: c.kids.filter((k) => k?.data?.role !== 'door').map(noDoor) } : c);
test('TSL-T9 s6 a ticket with no sheet: the drawer, the tile and the quick look are those of the base page, on every shape', async () => {
  const extra = { typed: () => mk({ status: 'building' }, { tests: 'Testing successful: 12 pass', checks: 'gate: 12 pass', testOutput: 'Testing successful' }), words: () => mk({ status: 'review' }, { whatIDid: 'All lines match. Testing successful.', result: 'Round 4, 2 of 3 match' }) };
  const HEAD = panelJs(); void HEAD; const base = baseSources();
  // The shape `every` is left out on purpose: since T-0391 its map carries a full matched sheet (the 3 grown keys of crd-fixture), so its drawer rightly draws a Testing block the base page never had.
  const { every: _every, ...OLD_SHAPES } = SHAPES; void _every;
  for (const [name, make] of Object.entries({ ...OLD_SHAPES, ...extra })) {
    for (const on of [false, true]) {
      const a = drawerWith(base, make(), { on }), b = drawerWith(sources(), make(), { on }); await a.open(); await b.open();
      assert.deepEqual(noDoor(drawn(b.p.el)), drawn(a.p.el), `${name} (pictures ${on ? 'on' : 'off'}): the drawer`);
    }
    const A = drawerWith(base, make()), B = drawerWith(sources(), make());
    assert.deepEqual(oneLine(drawn(B.P.tile(B.document, plain(make()), { now: NOW }))), drawn(A.P.tile(A.document, plain(make()), { now: NOW })), `${name}: the tile`);
    assert.deepEqual(drawn(B.P.quickLook(B.document, plain(make()))), drawn(A.P.quickLook(A.document, plain(make()))), `${name}: the quick look`);
    assert.equal(hasLoop(B.document.body), 0);
  }
});

test('TSL-T9 s7 a guest and a view user get no Testing block, no Needs you item, no mark and no sheet text; their drawer equals that of the ticket without the keys', async (t) => {
  const m = made(t, { rounds: STUCK }); const x = m.now(); const words = ['Round 4, 2 of 3', 'r1 line 2 not as expected', 'r4 line 2', ...x.fields.expectedSheet.map((l) => l.expected), 'Testing successful'];
  for (const [who, o] of [['a guest', { guest: true, owner: false }], ['a view user', { guest: true, owner: false, readOnly: true }]]) {
    const d = drawerWith(sources(), x, o); const el = await d.open(); const plainOne = drawerWith(sources(), bare(x), o); await plainOne.open();
    assert.equal(hasLoop(el), 0, `${who}: no block`); assert.deepEqual(words.filter((w) => el.textContent.includes(w)), [], `${who}: text of the loop`); assert.equal([...(function* w(n) { yield n; for (const c of n.children ?? []) yield* w(c); })(el)].filter((n) => n.dataset?.cat === 'needs').length, 0, `${who}: no Needs you`);
    assert.deepEqual(drawn(el), drawn(plainOne.p.el), `${who}: the drawer is the one of the ticket without the 3 keys`);
    const tile = d.P.tile(d.document, plain(x), { now: NOW, guest: true }); assert.deepEqual(drawn(tile), drawn(d.P.tile(d.document, bare(x), { now: NOW, guest: true })), `${who}: the tile`);
    assert.deepEqual(drawn(d.P.quickLook(d.document, plain(x), { guest: true })), drawn(d.P.quickLook(d.document, bare(x), { guest: true })), `${who}: the quick look`);
    assert.equal(d.P.needsOf(plain(x), true)?.items?.some((i) => i.k === 'testVerdict') ?? false, false);
  }
  const matched = made(t, { rounds: [miss(3, 2), full(3)] }).now(); const g = drawerWith(sources(), matched, { guest: true, owner: false }); const el = await g.open(); assert.ok(!/Testing successful/.test(el.textContent), 'no badge for a guest');
});

test('TSL-T9 s8 the owner and an agent get the block on the same ticket', async (t) => {
  const x = made(t, { rounds: STUCK }).now();
  for (const o of [{ owner: true }, { owner: false, guest: false }]) { const d = drawerWith(sources(), x, o); const el = await d.open(); assert.ok(hasLoop(el) > 0, `the block for ${JSON.stringify(o)}`); }
});
