// MOD-T42 [sev:critical] Dev Desk T-0425: a desk with Claude sessions off answers as a desk that was started without them.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 each address of the module, off after on: the answers of the null desk, word for word · §2 board, tickets and branches still answer; the board has no figure and no running mark
// §3 no session log is read: no folder, no reader, and a new log changes no answer · §4 the whole page with every tab pressed: no script falls over on the null answers
import { test } from 'node:test';
import assert from 'node:assert/strict';
import def from '../src/modules/sessions/index.mjs';
import { desk, serve, until } from './helpers/mod-sessions-kit.mjs';
import { openDesk, openPage } from './helpers/clk-page.mjs';

const NONE = { error: 'not_found', message: 'no chain flow on this board', reason: 'No such ticket' };
const ASKED = [['GET', '/api/flow'], ['GET', '/api/flow/agents'], ['GET', '/api/flow/tasks'], ['GET', '/api/flow/usage'], ['GET', '/api/flow/agents/zz-1'], ['GET', '/api/activity'], ['GET', '/api/auto-move'], ['GET', '/api/chainflow'], ['POST', '/api/chainflow'], ['GET', '/api/board'], ['GET', '/api/branches']];
const still = (r) => { const b = structuredClone(r); const drop = (o) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (k === 'at' || k === 'now') delete o[k]; else drop(o[k]); } }; drop(b); return b; }; // the moment of the answer goes, the rest stays

test('MOD-T42 §1 §2 §3 off after on equals never on', async (t) => {
  const d = desk(t); d.session(1); const key = d.store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Made-up ticket', ownerWords: 'made-up words', repo: 'zz-alpha' }, 'owner1').key;
  const never = await serve(d, {}); const m = d.modules([def]); assert.equal((await m.connect('sessions')).ok, true); const live = await serve(d, m.parts()); await until('the agent', async () => (await live('/api/flow/agents')).body.length === 1);
  assert.equal(typeof (await live('/api/board')).body.activity.figure.text, 'string'); assert.equal((await live('/api/chainflow')).status, 200);
  await m.disconnect('sessions'); const parts = m.parts(); for (const k of ['flow', 'activityReader', 'activityDir', 'activityRepos', 'restarter', 'autoMove']) assert.equal(parts[k], null, k);
  const off = await serve(d, parts); for (const [method, path] of ASKED) assert.deepEqual(still(await off(path, { method })), still(await never(path, { method })), `${method} ${path}`);
  assert.deepEqual((await off('/api/flow/agents')).body, []); assert.deepEqual((await off('/api/flow/tasks')).body, []); assert.deepEqual(await off('/api/chainflow'), { status: 404, body: NONE }); assert.deepEqual(await off('/api/chainflow', { method: 'POST' }), { status: 404, body: NONE });
  assert.deepEqual(await off('/api/auto-move'), { status: 200, body: { mode: 'off', onAt: null, last: null, report: [], collectorMs: null } });
  const quiet = { status: 200, body: { summary: { sessions: 0, agentsRunning: 0, byRepo: {}, byModel: {}, cacheRead: 0, total: 0 }, sessions: [], byBranch: {} } }; assert.deepEqual(await off('/api/activity'), quiet);
  const flow = (await off('/api/flow')).body; assert.deepEqual([flow.nodes, flow.edges, flow.matches, flow.summary.active, flow.summary.figure], [[], [], [], 0, null]);
  const board = (await off('/api/board')).body; assert.equal(board.tickets.length, 1); assert.equal(board.activity.figure ?? null, null); assert.ok(!JSON.stringify(board.tickets).includes('"running":true')); assert.equal((await off(`/api/tickets/${key}`)).body.key, key); assert.equal((await off('/api/branches')).status, 200);
  d.session(2); assert.deepEqual(await off('/api/activity'), quiet);
});
test('MOD-T42 §4 the page of a desk with sessions off: every tab opens, no script throws', async (t) => {
  const box = openDesk(t, { collector: false }); const page = await openPage(t, { desk: box, modules: true }); await page.pass(500);
  for (const id of ['flowTab', 'sysTab', 'deskTab', 'flowTab']) { const b = page.$(id); assert.ok(b, id); await page.press(b); await page.pass(31_000);
    // the clock of the page keeps the fault of one card to itself, so a card that fell over shows by its last line, which is then missing
    if (id === 'flowTab') assert.match(page.doc.querySelector('.act').textContent, /0 agents in 0 sessions/, 'the Activity card is drawn to its end');
  }
  assert.deepEqual(page.errors.map((e) => String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')), []); await page.press(page.$('deskTab')); assert.equal(page.text('#figure'), ''); assert.equal(page.tiles().length, 3); assert.equal(page.doc.querySelectorAll('#board .crun').length, 0);
});
