// MOD-T3 [sev:critical] Dev Desk T-0425: with the registry in the path our desk answers as before, and with one module off as a desk that never had it.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs. So I want dev desk
// in the future to be improved in such a way that anyone can start using it".
// The answers recorded before the modules are held by PRT-T4 s1 (each reader) and SGN-T9 s4 (a real start, which has the registry in its path); both unchanged.
// s1 no modules.json: a real start makes no new file and gives the recorded answers of SGN-T9
// s2 for each kind, off by modules.json on a real start: its own addresses answer as a desk with no such part, every other address has its status and its keys
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineModule, neededBy } from '../src/modules/contract.mjs';
import { openModules } from '../src/modules/registry.mjs';
import { seedDefs } from '../src/modules/seed.mjs';
import * as server from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { call, startConnectorDesk } from './fixtures/connectors-desk.mjs';
import { ROUTES } from './sgn-t2-routes.mjs';
import { readKept, recordStart, unpack } from './sgn-t9-kept.mjs';

const OFF_KINDS = ['ci', 'system', 'claude', 'repos', 'sessions', 'chat', 'docs', 'reports', 'deploy', 'machines', 'notify', 'server', 'github', 'handover'];
const KEEPERS = new Set(['/api/gh-sync', '/api/usage']); // off on every desk of this test
const READS = [...new Set(ROUTES.filter((r) => r.method === 'GET' && r.path.startsWith('/api/') && !/^\/api\/(?:health|modules|m\/|connectors|accounts\/live|accounts\/sessions|docs\/names)/.test(r.path)).map((r) => r.path))], POSTS = ['/api/reports/switch', '/api/system/refresh', '/api/prompts', '/api/chat/send', '/api/limits/switch', '/api/usage/refresh', '/api/chainflow'];
const keysOf = (v, deep = 0) => (Array.isArray(v) ? ['list'] : v && typeof v === 'object' ? Object.keys(v).sort().map((k) => (deep < 1 ? [k, keysOf(v[k], deep + 1)] : k)) : typeof v);
// times change from call to call
const still = (v) => JSON.parse(JSON.stringify(v ?? null), (_k, x) => (typeof x === 'number' && x > 1e12 ? '<ms>' : typeof x === 'string' ? x.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>') : x));
async function asked(port) {
  const out = {}; const one = async (method, path) => { const r = await call(port, method, path, { body: {}, headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` } }); out[`${method} ${path}`] = { status: r.status, body: still(r.json) }; };
  for (const p of READS) await one('GET', p); for (const p of POSTS) await one('POST', p); return out;
}

test('MOD-T3 s1 a real start without modules.json', { timeout: 120000 }, async () => {
  const kept = readKept(), got = await recordStart(), was = unpack(kept.start), now = got.answers; assert.deepEqual(got.files, kept.start.files); assert.deepEqual(got.lines, kept.start.lines);
  for (const [k, a] of Object.entries(was)) if (k !== 'local owner1 GET /api/chainflow') assert.deepEqual(now[k], a, k); assert.ok(Object.keys(was).length >= 40); // that one: 4 cells changed on 29 Dec, SGN-T9 s4 holds it
});

test('MOD-T3 s2 each kind off', { timeout: 600000 }, async (t) => {
  const d = await startConnectorDesk({ startIt: false, withPublic: false, env: { DESK_PIPELINE: '' } }); t.after(() => d.stop()); const repo = join(d.home, 'repo'); mkdirSync(repo);
  Object.assign(d.config, { pipelineGraphFile: 'examples/pipeline/graph.example.json', loginCommand: ['true'], limits: { on: true }, system: { claudeUsage: false, machines: [], name: 'Desk' }, ci: { enabled: true, runsDir: join(d.home, 'runs') }, docs: { enabled: true }, chat: { enabled: true }, handover: { enabled: true }, branches: { enabled: true, repos: [{ name: 'my-app', dir: repo }] } }); writeFileSync(d.configFile, JSON.stringify(d.config));
  const settled = async () => { for (const end = Date.now() + 30_000; ;) { const a = (await d.get('/api/activity')).json, f = (await d.get('/api/auto-move')).json; if (!a.reading && !a.stale && (f.collectorMs !== null || a.summary?.sessions === 0)) return; assert.ok(Date.now() < end, 'the first round'); await new Promise((r) => setTimeout(r, 50)); } };
  await d.start(); await settled(); const full = await asked(d.L), list = (await d.get('/api/modules')).json.modules; for (const k of OFF_KINDS) assert.ok(list.some((r) => r.kind === k), k); assert.deepEqual(list.filter((r) => r.state === 'failed'), [], d.log); await d.halt();
  for (const k of ['ci', 'claude', 'repos', 'sessions', 'chat', 'docs', 'handover', 'reports', 'deploy']) assert.equal(list.find((r) => r.kind === k).state, 'on', k);
  // the desk that never had a part: the same store and config, and nothing handed in
  const none = server.createDeskServer(openStore(join(d.board, 'desk.sqlite'), d.config), { dataDir: d.board, modules: openModules({ defs: seedDefs(server), want: Object.fromEntries(seedDefs(server).map((x) => [x.kind, false])) }) }); await new Promise((r) => { none.listen(0, '127.0.0.1', r); }); t.after(() => { none.closeAllConnections(); none.close(); }); const empty = await asked(none.address().port);
  const { pipelineGraphFile: _graph, ...noLine } = d.config; /* no Deploy line = a config that names no graph */ const bare = server.createDeskServer(openStore(join(d.board, 'desk.sqlite'), noLine), { dataDir: d.board }); await new Promise((r) => { bare.listen(0, '127.0.0.1', r); }); t.after(() => { bare.closeAllConnections(); bare.close(); }); assert.deepEqual(await asked(bare.address().port), empty, 'all modules off = a desk that is handed nothing');
  const defs = seedDefs(server).map(defineModule), claims = openModules({ defs: seedDefs(server) }); let looked = 0;
  for (const kind of OFF_KINDS) {
    const gone = [kind, ...neededBy(defs, kind)]; writeFileSync(join(d.board, 'modules.json'), JSON.stringify({ version: 1, modules: { [kind]: { on: false } } })); await d.start(); await settled(); const got = await asked(d.L), states = (await d.get('/api/modules')).json.modules; await d.halt(); rmSync(join(d.board, 'modules.json'));
    for (const r of states) assert.equal(r.state, gone.includes(r.kind) ? 'off' : list.find((x) => x.kind === r.kind).state, `${kind} off: ${r.kind}`);
    for (const [name, a] of Object.entries(got)) {
      const [method, path] = name.split(' '), owner = claims.claims(method, path)[0]; if (KEEPERS.has(path)) continue;
      if (gone.includes(owner) || (kind === 'repos' && path.startsWith('/api/chat'))) { // the chat itself is of a branch: no repos, no chat, as on a desk of before
        looked++; assert.deepEqual(a, empty[name], `${kind} off: ${name}`); } else if (path !== '/api/board') assert.deepEqual([a.status, keysOf(a.body)], [full[name].status, keysOf(full[name].body)], `${kind} off: ${name}`); else assert.equal(a.status, 200);
    }
  }
  assert.ok(looked > 30, `${looked} off answers`);
});
