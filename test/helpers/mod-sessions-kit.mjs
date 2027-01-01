// Helper of MOD-T40 to MOD-T45 (T-0425): a made-up Claude folder, a real store with its flow connection, and a desk server on the parts of the registry.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeCtx, openModules } from '../mod-kit.mjs';
import { openStore } from '../../src/store.mjs';
import * as server from '../../src/server.mjs';
import { openDeskChainFlow } from '../../src/chainflow-api.mjs';
import { siteOf } from '../../src/connectors-contract.mjs';

export const PEOPLE = { users: ['owner1', 'manager', 'auto'], owners: ['owner1'], agents: ['manager', 'auto'], maxBuilding: 8, similarAt: 1, models: {} };
export const sid = (n) => `${String(n).padStart(8, '0')}-aaaa-4bbb-8ccc-000000000001`;
// Waits for a condition, never for a time. The limit only ends a test that would never end.
export async function until(what, ask, ms = 60_000) {
  for (const end = Date.now() + ms; ;) { const v = await ask(); if (v) return v; if (Date.now() > end) throw new Error(`never came: ${what}`); await new Promise((r) => setTimeout(r, 20)); }
}
// The base of ctx as start() of the desk makes it: folders, store, flow connection, chain flow. more: config, example, exec.
export function desk(t, { config = {}, example = {}, ...more } = {}) {
  const base = fakeCtx(), { home, dataDir, inboxDir } = base;
  for (const d of [dataDir, inboxDir, join(dataDir, 'pause')]) mkdirSync(d, { recursive: true });
  config = { ...PEOPLE, pauseDir: join(dataDir, 'pause'), flow: { refreshMs: 100 }, ...config };
  const configFile = join(dataDir, 'config.json'); writeFileSync(configFile, JSON.stringify(config));
  const site = siteOf(config, { home }), store = openStore(base.dbFile, config), flowDb = new DatabaseSync(base.dbFile, { timeout: 5000 });
  flowDb.exec('PRAGMA synchronous = NORMAL');
  const chainFlow = openDeskChainFlow({ config, home, dataDir, inboxDir }), ends = []; t.after(async () => { for (const f of ends.reverse()) await f(); flowDb.close(); });
  // flowTickets comes with W0; until then the tickets as they are
  const today = { autoMoveStep: server.autoMoveStep, fileState: server.fileState, flowTickets: server.flowTickets ?? ((_store, list) => list) };
  const d = { ...base, config, example, configFile, site, store, flowDb, chainFlow, today, ...more };
  d.end = (f) => ends.push(f);
  d.modules = (defs, opts = {}) => { const m = openModules({ defs, base: d, ...opts }); ends.push(() => m.stopAll()); return m; };
  // A session of Claude Code as its log has it: active, for the file is written now.
  d.session = (n, { text = `made-up words ${n}`, cwd = join(base.root, 'work') } = {}) => {
    const dir = join(home, '.claude', 'projects', '-work'), id = sid(n), at = new Date().toISOString(); mkdirSync(dir, { recursive: true }); mkdirSync(cwd, { recursive: true });
    const line = (type, message) => JSON.stringify({ cwd, sessionId: id, gitBranch: 'main', isSidechain: false, type, uuid: `${id}-${type}`, timestamp: at, message });
    writeFileSync(join(dir, `${id}.jsonl`), [line('user', { role: 'user', content: text }), line('assistant', { model: 'claude-opus-zz', id: `msg-${n}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1, cache_creation_input_tokens: 1 } })].join('\n') + '\n');
    return id;
  };
  d.agents = () => { try { return flowDb.prepare('SELECT count(*) AS n FROM flow_agent').get().n; } catch { return 0; } };
  // Every row of the flow tables as one text: equal texts = nothing was written.
  d.tables = () => JSON.stringify(flowDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'flow%' ORDER BY name").all().map(({ name }) => [name, flowDb.prepare(`SELECT * FROM ${name}`).all()]));
  return d;
}
// A desk server on these parts -> ask(path, { method }) -> { status, body }.
export async function serve(d, parts) {
  const s = server.createDeskServer(d.store, { dataDir: d.dataDir, ...parts }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const { port } = s.address();
  d.end(() => { s.closeAllConnections(); s.close(); });
  return (path, { method = 'GET' } = {}) => new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port, path, method, agent: false, headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json' } }, (a) => { let text = ''; a.setEncoding('utf8'); a.on('data', (c) => { text += c; }); a.on('end', () => ok({ status: a.statusCode, body: JSON.parse(text) })); });
    q.on('error', no); q.end(method === 'POST' ? '{}' : undefined);
  });
}
// A module of kind repos for the tests: a reader that counts who asks.
export function fakeRepos(asked = { merged: 0, worktrees: 0, look: 0, starts: 0 }) {
  const branches = { merged: () => { asked.merged++; return []; }, worktrees: () => { asked.worktrees++; return []; }, look: async () => { asked.look++; }, view: () => ({ repos: [] }) };
  return { asked, def: { kind: 'repos', label: 'Repos', legacy: () => ({ on: true, values: {} }), test: async () => ({ ok: true }), start: async () => { asked.starts++; return { stop: async () => {}, status: () => ({ ok: true }), part: { branchesHold: { now: () => ({ branches }) }, reopen: null } }; } } };
}
