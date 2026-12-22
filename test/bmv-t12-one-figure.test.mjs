// BMV-T12 [sev:high] Dev Desk T-0214: the Board and Activity show one server figure.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T12 s1 the words and the sum. s2 /api/flow and /api/board give the same figure and it equals the active count.
// BMV-T12 s3 a picked repo, a window, a search and the public listener do not change it. s4 no collector: no figure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { rig, load, serve, H } from './fixtures/bmv/desk.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

test('BMV-T12 s1 agents, tickets, none and the words, with one and with many', async () => {
  const { figureOf } = await load(); const a = (ticket) => ({ ticket });
  assert.deepEqual(figureOf([a('T-0001'), a('T-0001'), a('T-0002'), a(null), a(null)]), { agents: 5, tickets: 2, none: 2, byTicket: { 'T-0001': 2, 'T-0002': 1 }, text: '5 agents on 2 tickets, 2 with no ticket' });
  assert.equal(figureOf([a('T-0001')]).text, '1 agent on 1 ticket, 0 with no ticket'); assert.equal(figureOf([]).text, '0 agents on 0 tickets, 0 with no ticket');
});
async function desk(t) {
  const g = await rig(t); const [a, b, c] = [g.ticket(), g.ticket({ repo: 'beta' }), g.at('done')];
  g.agent(`build ${a}`); g.agent(`test ${a}`); g.agent(`review ${b}`); g.agent('weak', { ticket: b, prompt: `see ${b}` }); g.agent(`run ${c}`); g.agent('lead', { kind: 'lead', id: 's1' }); g.agent('helper', { machine: 'mac', session: 'm1', started: Date.now() - 30 * H, last: Date.now() - 29 * H });
  g.agent(`build ${a} old`, { state: 'ended' }); g.keys = [a, b, c]; g.flow = { db: g.db, config: g.cfg, status: () => ({ runs: 1, lastAt: 1234 }) }; g.passcodes = openPasscodes(join(g.dir, 'passcodes.json')); g.passcodes.set('pat', 'made up words here');
  g.base = await serve(t, createDeskServer(g.store, { flow: g.flow })); g.json = async (p, base = g.base, headers = { 'x-desk-user': 'pat' }) => (await fetch(base + p, { headers })).json(); return g;
}
const WANT = '7 agents on 3 tickets, 2 with no ticket';
test('BMV-T12 s2 one figure in both answers; it equals the active count, and the cards add up to it', async (t) => {
  const g = await desk(t); const f = await g.json('/api/flow'); const b = await g.json('/api/board'); const { at, ...figure } = f.summary.figure; const { at: at2, ...onBoard } = b.activity.figure;
  assert.equal(figure.text, WANT); assert.deepEqual(onBoard, figure); assert.equal(at, 1234, 'the collection time'); assert.equal(at2, at);
  assert.equal(figure.agents, f.summary.active); assert.equal(b.activity.agentsRunning, figure.agents); const running = Object.fromEntries(b.tickets.map((x) => [x.key, x.running])); assert.deepEqual(running, { [g.keys[0]]: 2, [g.keys[1]]: 2, [g.keys[2]]: 1 });
  assert.equal(Object.values(running).reduce((x, y) => x + y, 0), figure.agents - figure.none); assert.equal(Object.values(running).filter((n) => n > 0).length, figure.tickets);
});
test('BMV-T12 s3 the same figure for every repo, window and search, and through the public listener', async (t) => {
  const g = await desk(t); const pub = await serve(t, createDeskServer(g.store, { flow: g.flow, publicMode: true, passcodes: g.passcodes }));
  for (const q of ['?repo=beta', '?repo=', '?repo=nothing', '?window=5m', '?window=24h', '?q=review', '?q=zzzz']) { const f = await g.json('/api/flow' + q); if (f.error) assert.fail(`${q}: ${f.message}`); assert.equal(f.summary.figure.text, WANT, q); assert.equal(f.summary.figure.agents, f.summary.active, q); }
  const r = await fetch(pub + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'pat', passcode: 'made up words here' }) }); assert.equal(r.status, 200); const cookie = r.headers.get('set-cookie').split(';')[0];
  for (const p of ['/api/flow', '/api/flow?repo=beta']) assert.equal((await g.json(p, pub, { cookie })).summary.figure.text, WANT, p); assert.equal((await g.json('/api/board', pub, { cookie })).activity.figure.text, WANT);
});
test('BMV-T12 s4 no collector: the board answers, with no figure and nothing running', async (t) => {
  const g = await rig(t); g.ticket(); const base = await serve(t, createDeskServer(g.store)); const b = await (await fetch(base + '/api/board', { headers: { 'x-desk-user': 'pat' } })).json(); assert.equal(b.activity.figure, null); assert.equal(b.tickets[0].running, 0);
});
test('BMV-T12 s5 /api/board sends no autoMove config; the desk itself keeps it', async (t) => { const g = await desk(t); const b = await g.json('/api/board'); assert.deepEqual(b.config.users, g.cfg.users); assert.ok(!('autoMove' in b.config)); assert.equal(g.store.config.autoMove.mode, 'on'); });
