// T-0391 (TSL-T9): the answers of the desk for tickets that hold no sheet, taken from ONE source tree (the base or the head), so the
// head's answers can be held against the ones the base gave for the same made-up data. `root` is the folder with src/ in it.
// Times are made equal by hand (a time of the clock becomes TIME); nothing else is changed.
import { mkdtempSync, rmSync } from 'node:fs';
import { PINS } from '../fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g;
const EPOCH = /\b1\d{12}\b/g; // a time of the clock in ms
const norm = (v) => JSON.parse(JSON.stringify(v).replace(TIME, 'TIME').replace(EPOCH, '"EPOCH"'));
const PUBLIC = { owners: ['zz-owner'], branches: { repos: [{ name: 'zzopen', dir: '/zz/zzopen', private: false }] } };
export const FLOW = { chainSince: '2026-12-04', rewriteSince: '2026-12-13', moduleSince: '2026-12-05T09:00:00Z', refreshMs: 30000, finalReviews: ['code-review'], colours: {}, contextWindow: 200000, activeMs: 90000 };

export async function answers(root) {
  const dir = mkdtempSync(join(tmpdir(), 'tsl9-')); const url = (f) => 'file://' + join(root, 'src', f);
  const { openStore } = await import(url('store.mjs')); const { createDeskServer } = await import(url('server.mjs'));
  const { listAgents } = await import(url('collector.mjs')); const { guestSee } = await import(url('guest-view.mjs'));
  const config = { users: ['zz-owner', 'zz-agent1', 'zz-viewer'], owners: ['zz-owner'], agents: ['zz-agent1'], maxBuilding: 8, similarAt: 0.5, models: {}, flow: { ...PINS.flow, ...FLOW } };
  const store = openStore(join(dir, 'desk.sqlite'), config); const db = new DatabaseSync(':memory:'); listAgents(db);
  try {
    const mk = (name, more = {}) => store.createTicket({ version: 'V', category: 'C', feature: 'F', name, ownerWords: `${name} words`, prompt: `Do ${name}`, repo: 'zzopen', ...more }, 'zz-owner').key;
    const a = mk('Lamp list gets an Add button'); const b = mk('Second made up ticket'); mk('Third made up ticket');
    store.update(a, { fields: { blocker: { what: 'waiting for a key' }, beforeAfter: ['Before: the old lamp list', '/home/zz/shots/zz-a.png'], tests: 'Testing successful: 12 pass', checks: 'gate: 12 pass' } }, 'zz-agent1');
    store.update(b, { fields: { screenshots: ['/home/zz/shots/zz-b.png'] }, priority: 'high' }, 'zz-owner');
    const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
      VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`); const NOW = Date.now();
    for (const [i, name] of [`plan ${a} r1: x`, `build ${a}: W1`, `test ${a}: W1`, `run ${a} r1: a`, `build ${b}: W1`].entries())
      ins.run(name.replace(/\W+/g, '-'), 'S0', 'S0', 'helper', name, name, name.match(/T-\d+/)[0], 'claude-sonnet-5-5', 'ended', null, NOW - (60 - i) * 60_000, NOW - (59 - i) * 60_000, NOW, null);
    const server = createDeskServer(store, { flow: { db, config, status: () => ({}) } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const get = async (path) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-desk-user': 'zz-owner' } }); return { status: r.status, body: await r.json() }; };
      const board = await get('/api/board'); const ticket = await get(`/api/tickets/${a}`); const flow = await get('/api/flow?window=48h');
      const see = guestSee(PUBLIC, { who: 'zz-viewer', publicMode: true, tickets: () => store.list() });
      const guest = { board: see.answer('GET', '/api/board', 200, board.body), ticket: see.answer('GET', `/api/tickets/${a}`, 200, ticket.body), flow: see.answer('GET', '/api/flow', 200, flow.body) };
      const patched = store.update(b, { fields: { checks: 'gate: 3 pass' } }, 'zz-agent1');
      guest.patch = see.answer('PATCH', `/api/tickets/${b}`, 200, patched);
      return norm({ board, ticket, flow: { status: flow.status, nodes: flow.body.nodes, edges: flow.body.edges, summary: { ...flow.body.summary, tokens: undefined } }, guest, history: store.get(a).history });
    } finally { server.closeAllConnections(); server.close(); }
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
}
