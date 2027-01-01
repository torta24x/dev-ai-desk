// Made-up agents, tasks and tickets for PSE-T6 and PSE-T7 (T-0237), written straight into the collector's tables.
import { DatabaseSync } from 'node:sqlite';
import { PINS } from '../pins.mjs'; // T-0425: this test holds what OUR desk shows
import { listAgents } from './collector-cbcd13b.mjs';

export const MIN = 60_000, H = 60 * MIN;
export const CONFIG = { users: ['zz-owner', 'manager'], owners: ['zz-owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
export const FLOW_CONFIG = () => ({ flow: { ...PINS.flow, chainSince: '2026-12-04', moduleSince: '2026-12-05T09:00:00Z', rewriteSince: '2026-12-13', refreshMs: 30000, finalReviews: ['code-review'],
  colours: { orange: ['fable'], green: ['opus'] }, contextWindow: 200000, activeMs: 90000 } });
const COLS = ['id', 'session', 'parent', 'kind', 'name', 'description', 'ticket', 'model', 'state', 'blocked', 'doing', 'prompt', 'result', 'cwd', 'branch', 'files', 'tokens', 'by_model',
  'context', 'mem_kb', 'peak_mem_kb', 'started', 'last', 'seen_at', 'repo', 'machine', 'prompt_full'];

export function openDb(file = ':memory:') { const db = new DatabaseSync(file, { timeout: 5000 }); listAgents(db, {}); return db; }
export function putAgent(db, a) {
  const tokens = a.tokens ?? { input: 10, output: 5, cacheRead: 100, cacheWrite: 1 }; const model = a.model === undefined ? 'claude-opus-zz' : a.model;
  const row = { parent: null, kind: 'lead', name: a.id, description: null, ticket: null, state: 'ended', blocked: null, doing: 'Read notes.txt', prompt: `Job of ${a.id}\nmore`, result: 'ok', cwd: '/work/zz-alpha',
    branch: 'main', context: 111, mem_kb: null, peak_mem_kb: null, started: null, last: null, seen_at: 0, repo: 'zz-alpha', machine: null, prompt_full: null, session: a.id, ...a, model,
    files: JSON.stringify(a.files ?? []), tokens: JSON.stringify(tokens), by_model: JSON.stringify(a.byModel ?? (model ? { [model]: tokens } : {})) };
  db.prepare(`INSERT INTO flow_agent (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`).run(...COLS.map((c) => row[c] ?? null));
}
export function putTask(db, { id, finished, ticket = null, model = 'claude-sonnet-zz' }) {
  db.prepare("INSERT INTO flow_task (id, ticket, title, agent, model, started, finished, took_ms, tokens, saved_at) VALUES (?,?,?,?,?,?,?,1000,'{}',?)").run(id, ticket, `task ${id}`, id, model, finished - 1000, finished, finished);
}
