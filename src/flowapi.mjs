// The Flow card's data on the server: the 30 s collector run, the /api/flow/* answers, and the plan label.
// Prompts and results go only to people the board already trusts (server.mjs checks who asks before any route here).
import { readFileSync } from 'node:fs';
import { buildFlow, getAgent, listAgents, listTasks, DEFAULT_COLOURS } from './collector.mjs';
import { DeskError } from './store.mjs';

// Runs `run` every everyMs, first soon after start, never two at once. A failure is logged once per distinct
// message and never thrown, so a bad transcript or a full disk cannot take the board down.
export function flowRefresher({ run, everyMs = 30000, log = console.error, setTimer = setInterval, clearTimer = clearInterval }) {
  let busy = null, runs = 0, skipped = 0, lastError = null, lastMs = null, lastAt = null;
  const tick = () => {
    if (busy) { skipped++; return busy; }
    busy = (async () => {
      const t0 = Date.now();
      try { await run(); lastError = null; lastAt = Date.now(); } catch (e) {
        const msg = String(e?.message ?? e);
        if (msg !== lastError) log(`flow collector failed: ${msg}`);
        lastError = msg;
      } finally { runs++; lastMs = Date.now() - t0; busy = null; }
    })();
    return busy;
  };
  const first = setTimeout(tick, 0); first.unref?.();
  const id = setTimer(tick, everyMs); id?.unref?.();
  return { tick, stop: () => { clearTimeout(first); clearTimer(id); }, status: () => ({ runs, skipped, lastError, lastMs, lastAt, running: Boolean(busy) }) };
}

// The plan label of the signed-in account: only subscriptionType and rateLimitTier are read from the file.
// Tokens in the same file are never copied, returned or logged; a value that is not a short plain word is dropped.
const WORD = /^[A-Za-z0-9_.-]{1,60}$/;
export function readPlan(file) {
  let o; try { o = JSON.parse(readFileSync(file, 'utf8'))?.claudeAiOauth; } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  const word = (v) => (typeof v === 'string' && WORD.test(v) ? v : null);
  return { type: word(o.subscriptionType), tier: word(o.rateLimitTier) };
}

const STATES = new Set(['active', 'ended', 'all']);
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const SHORT = 300;
const LIMIT = 300, LIMIT_MAX = 1000; // the agents list: newest first, so weeks of history never ride on every refresh
const CLOSED = new Set(['done', 'duplicate']);
function counts(db) {
  const out = { active: 0, ended: 0, all: 0 }; if (!db) return out;
  for (const r of db.prepare('SELECT state, count(*) AS n FROM flow_agent GROUP BY state').all()) { if (r.state in out) out[r.state] = r.n; out.all += r.n; }
  return out;
}
const sourceOf = (cwd) => (cwd ? String(cwd).split('/').filter(Boolean).slice(-2).join('/') : 'unknown');
const cut = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n) : s ?? null);
const fresh = (t) => (t.input ?? 0) + (t.output ?? 0) + (t.cacheWrite ?? 0);
// A list row: everything but the long prompt and result, which the agent page gives in full.
const listRow = ({ prompt, result, ...a }) => ({ ...a, result: cut(result, SHORT) });

// The routes under /api/flow. flow: { db, config, credentialsFile, status, tickets() } or null when no collector runs.
export function flowRoute(flow, path, params) {
  const db = flow?.db ?? null; const config = flow?.config ?? {};
  const tickets = () => (flow?.tickets ? flow.tickets() : []);
  if (path === '/api/flow') {
    const graph = db ? buildFlow(db, { config, tickets: tickets() }) : { nodes: [], edges: [] };
    const agents = graph.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper');
    const models = {};
    for (const a of agents) if (a.state === 'active' && a.model) { const m = (models[a.model] ??= { model: a.model, colour: a.colour, count: 0 }); m.count++; }
    const live = db ? listAgents(db, { state: 'active', config }) : [];
    const summary = { active: agents.filter((a) => a.state === 'active').length, chains: graph.nodes.filter((n) => n.kind === 'ask').length,
      blocked: agents.filter((a) => a.blocked).length, tokens: live.reduce((n, a) => n + fresh(a.tokens), 0), models: Object.values(models),
      needYou: tickets().filter((t) => t.status === 'waiting_owner' || (t.blocker && !CLOSED.has(t.status))).length, counts: counts(db) };
    const colours = { ...DEFAULT_COLOURS, ...(config.flow?.colours ?? {}) };
    const legend = [{ colour: 'orange', models: colours.orange }, { colour: 'green', models: colours.green }, { colour: 'blue', models: [] }];
    return { ...graph, summary, legend, collector: flow?.status ? flow.status() : null, at: Date.now() };
  }
  if (path === '/api/flow/agents') {
    const state = params.get('state') || 'active';
    if (!STATES.has(state)) throw new DeskError('bad_query', 'state is active, ended or all');
    const limit = Math.min(LIMIT_MAX, Math.max(1, Number(params.get('limit')) || LIMIT));
    return db ? listAgents(db, { state, ticket: params.get('ticket') || null, model: params.get('model') || null, machine: params.get('machine') || null, config }).slice(0, limit).map(listRow) : [];
  }
  if (path === '/api/flow/tasks') {
    if (!db) return [];
    return listTasks(db, { ticket: params.get('ticket') || null, model: params.get('model') || null, config }).map(listRow);
  }
  if (path === '/api/flow/usage') return usage(db, config, flow?.credentialsFile);
  const one = /^\/api\/flow\/agents\/([^/]+)$/.exec(path);
  if (one) {
    const id = one[1]; const a = db && ID.test(id) ? getAgent(db, id, { config }) : null;
    if (!a) throw new DeskError('not_found', 'no such agent');
    return a;
  }
  throw new DeskError('not_found', 'no such flow route');
}

// Like the CLI's /usage, from what the collector saw: tokens per model and per source (the repo folder),
// the plan label, and when the first and last records were. Plan limits and reset times are not on this machine.
function usage(db, config, credentialsFile) {
  const out = { plan: credentialsFile ? readPlan(credentialsFile) : null, limits: null, limitsNote: 'not readable on this machine',
    byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0, since: null, lastActivity: null };
  if (!db) return out;
  const agents = listAgents(db, { config }); const sessions = new Set();
  for (const a of agents) {
    out.agents++; sessions.add(a.session);
    for (const [model, t] of Object.entries(a.byModel ?? {})) {
      const m = (out.byModel[model] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 });
      for (const k of ['input', 'output', 'cacheRead', 'cacheWrite']) m[k] += t[k] ?? 0;
      m.total += fresh(t); out.total += fresh(t); out.cacheRead += t.cacheRead ?? 0;
    }
    const src = sourceOf(a.cwd);
    out.bySource[src] = (out.bySource[src] ?? 0) + fresh(a.tokens ?? {});
    if (a.started != null) out.since = Math.min(out.since ?? a.started, a.started);
    if (a.last != null) out.lastActivity = Math.max(out.lastActivity ?? a.last, a.last);
  }
  out.sessions = sessions.size;
  return out;
}
