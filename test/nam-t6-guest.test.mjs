// NAM-T6 [sev:critical] Dev Desk T-0389 (D13): a guest gets a name only on rows he already gets, the same name as the owner, scrubbed like any other text.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Earlier ask it holds (GVW-T5, 12-25, owner H4): "there will be two different kind of user. One is a view user who cannot make any change". A guest
// sees nothing more than today; a gap in the numbers (D1, D3) he may see: accepted and written down in guest-flow.mjs (plan section 5).
// The five answers are made by the real flowRoute and filtered by the real guest door (guestSee: its filter and its scrub). Hidden ids begin zz-hid-.
// NAM-T6 s1 the five routes: who only where the guest has the row, the id of the owner; keys differ by `who` alone
// NAM-T6 s2 a hidden ticket or project inside the name's words is cleaned · s3 Find: a hidden key and a hidden word give no match; Dev agent finds his rows
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tree, needNames, NOW } from './helpers/nam-kit.mjs';
import { ticket } from './helpers/pse-fixture.mjs';
import { flowRoute } from '../src/flowapi.mjs';
import { guestSee } from '../src/guest-view.mjs';
import { FLOW_CONFIG } from './fixtures/pse/flow-rows.mjs';
import { plantOne, SONNET, TICKET_OF, EXPECT } from './fixtures/nam/tree.mjs';

const CONFIG = { users: ['zz-owner', 'zz-guest'], owners: ['zz-owner'], branches: { repos: [{ name: 'zz-open', dir: '/work/zz-open', private: false }, { name: 'zz-secret', dir: '/work/zz-secret', private: true }] } };
async function rig(t) {
  const w = await tree(t); needNames(w);
  plantOne(w, 'zx9', 'build T-0108: W9 follows T-0302 in zz-secret', 110_000, SONNET); // an open agent whose words name a hidden ticket and a hidden project
  w.tickets = [ticket('T-0108', { name: 'made-up open job', repo: 'zz-open' }), ticket('T-0326', { name: 'made-up private job', repo: 'zz-secret' }), ticket('T-0302', { name: 'made-up hidden job', repo: 'zz-secret' })];
  await w.collectNew();
  w.dbs[1].exec("UPDATE flow_agent SET repo = 'zz-open', cwd = '/work/zz-open' WHERE description LIKE '%T-0108%'; UPDATE flow_agent SET repo = 'zz-secret', cwd = '/work/zz-secret' WHERE description LIKE '%T-0326%'");
  const flow = { db: w.dbs[1], config: FLOW_CONFIG(), now: () => NOW, tickets: () => w.tickets };
  const see = guestSee(CONFIG, { publicMode: true, tickets: () => w.tickets }); assert.equal(see.guest, true, 'a guest');
  const owner = guestSee(CONFIG, { who: 'zz-owner', publicMode: true, tickets: () => w.tickets }); assert.equal(owner.guest, false);
  const ask = (path, query = '', who = see) => { const body = flowRoute(flow, path, new URLSearchParams(query), { see: who.guest ? who : null }); return who.answer('GET', path, 200, body); };
  const own = (path, query = '') => JSON.parse(JSON.stringify(flowRoute(flow, path, new URLSearchParams(query))));
  return { w, flow, see, ask, own };
}
const ROUTES = [['/api/flow', 'window=6h'], ['/api/flow/agents', 'state=all&limit=1000'], ['/api/flow/tasks', ''], ['/api/flow/agents/zb5', ''], ['/api/flow/agents/zx9', '']];
const rowsOf = (path, body) => (path === '/api/flow' ? body.nodes.filter((n) => n.agentId) : Array.isArray(body) ? body : [body]);
const idOfRow = (r) => r.agentId ?? r.id;
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'who' ? undefined : x)));

test('NAM-T6 s1 five routes: who only on rows the guest had, the same id as the owner; the key sets differ by who alone', async (t) => {
  const { w, ask, own } = await rig(t); let seen = 0;
  for (const [path, query] of ROUTES) {
    const g = ask(path, query); assert.equal(g.status, 200, path); const mine = rowsOf(path, g.body), theirs = rowsOf(path, own(path, query));
    for (const r of mine) {
      const o = theirs.find((x) => idOfRow(x) === idOfRow(r)); assert.ok(o, `${path}: a guest row is an owner row`); assert.ok(!['zq3', 'zr1', 'zq1', 'zq2'].includes(idOfRow(r)), 'no T-0326 row: a private project');
      if (EXPECT[idOfRow(r)] || idOfRow(r) === 'zx9') { assert.equal(r.who?.id, o.who?.id, `${path} ${idOfRow(r)}`); assert.ok(r.who.id, 'a name'); seen++; } else assert.equal(Object.hasOwn(r, 'who'), false, `${path} ${idOfRow(r)} has no name`);
      const extra = Object.keys(o).filter((k) => !(k in r)); void extra; // keys of the owner not given to a guest are his own business (GVW-T5)
    }
  }
  assert.ok(seen > 20, `${seen} named rows were seen by the guest`);
  // the guest's keys differ from the guest's answer of before by `who` alone
  const before = ROUTES.map(([p, q]) => strip(ask(p, q).body)); w.dbs[1].exec('DELETE FROM flow_name');
  const old = ROUTES.map(([p, q]) => ask(p, q).body); for (const [i, [p]] of ROUTES.entries()) { delete before[i]?.at; if (!Array.isArray(old[i])) delete old[i].at; assert.deepEqual(before[i], old[i], `${p}: the guest's answer of before`); }
});

test('NAM-T6 s2 a hidden ticket or project named in the words of an open agent is cleaned inside who.row; no hidden id anywhere', async (t) => {
  const { ask } = await rig(t); const g = ask('/api/flow', 'window=6h').body, n = g.nodes.find((x) => x.agentId === 'zx9'); assert.ok(n?.who, 'the open agent is named');
  assert.match(n.who.row, /T-\[hidden\]/, n.who.row); assert.doesNotMatch(n.who.row, /T-0302|zz-secret/); assert.match(n.who.row, /\[project\]/);
  assert.match(n.who.row, /^D\d+ Dev agent T-0108: part W9 follows T-\[hidden\] in \[project\]$/);
  for (const [path, query] of ROUTES) { const text = JSON.stringify(ask(path, query).body); assert.doesNotMatch(text, /T-0302|T-0326|zz-secret|zz-hid-/, `${path} holds no hidden word`); }
  assert.equal(ask('/api/flow/agents/zq3').status, 404, 'a private agent is not there for a guest');
});

test('NAM-T6 s3 Find by a guest: a hidden key or word gives no match; Dev agent finds his rows; the owner finds the hidden word', async (t) => {
  const { ask, own } = await rig(t); const hits = (q) => ask('/api/flow', `window=6h&q=${encodeURIComponent(q)}`).body.matches;
  assert.deepEqual(hits('T-0302'), [], 'a hidden ticket key'); assert.deepEqual(hits('zz-secret'), [], 'a hidden project word'); assert.deepEqual(hits('T-0326'), []);
  assert.deepEqual(hits('zz-word-that-is-nowhere'), hits('T-0302'), 'a hidden word reads as a word that is nowhere');
  const dev = hits('Dev agent'); assert.ok(['zb9', 'zb5', 'zw1', 'zx9'].every((id) => dev.includes(id)), `Dev agent finds his dev rows: ${dev}`); assert.ok(!dev.includes('zq3'), 'not the private D1');
  assert.ok(hits('D10').includes('zw1')); assert.equal(hits('D10').includes('zb9'), false);
  const o = own('/api/flow', `window=6h&q=${encodeURIComponent('T-0302')}`).matches; assert.ok(o.includes('zx9'), 'the owner finds it: the word is real');
  void TICKET_OF;
});
