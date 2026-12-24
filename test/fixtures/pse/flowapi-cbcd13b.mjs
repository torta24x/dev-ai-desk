// Frozen for PSE-T6 and PSE-T7 (T-0237): src/flowapi.mjs as it was at cbcd13b, the answers the kept ones must equal. Never edit; only the import paths differ.
// The Flow card's data on the server: the 30 s collector run, the /api/flow/* answers, and the plan label.
// Prompts and results go only to people the board already trusts (server.mjs checks who asks before any route here).
import { readFileSync } from 'node:fs';
import { agentRepoRows, buildFlow, getAgent, listAgents, listTasks, newestSession, inboxMachines, DEFAULT_COLOURS, FLOW_WINDOWS, DEFAULT_WINDOW, windowMs } from './collector-cbcd13b.mjs';
import { allStageModels } from '../../../src/chain-flow.mjs'; // Δ 2026-12-12 (T-0119): stage models per flow. Δ 2026-12-21 (T-0172): all flows in one call
import { DeskError } from '../../../src/store.mjs';
import { isLook } from '../../../public/chainflow.js'; // Δ 2026-12-15 (T-0139): the look switch
import { repoName, repoOfCwd } from '../../../src/repos.mjs';
import { figureOf } from '../../../src/auto-move.mjs'; // Δ 2026-12-22 (T-0214): the one agents and tickets figure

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
const TASKS_MAX = 500;
// Every repo with tickets or agents, by name, with how many of each (T-0043: the Activity card's one Repo filter).
// Agents with no repo are one last entry, name null, so the entries add up to every agent counted.
function repoList(tickets, agents) {
  const by = new Map(); const of = (name) => { if (!by.has(name)) by.set(name, { name, agents: 0, tickets: 0 }); return by.get(name); };
  for (const t of tickets) { const r = repoName(t.repo); if (r) of(r).tickets++; }
  let none = 0; for (const a of agents) if (a.repo) of(a.repo).agents++; else none++;
  return [...[...by.values()].sort((a, b) => a.name.localeCompare(b.name)), ...(none ? [{ name: null, agents: none, tickets: 0 }] : [])];
}
function counts(db, since) {
  const out = { active: 0, ended: 0, all: 0 }; if (!db) return out;
  for (const r of db.prepare("SELECT state, count(*) AS n FROM flow_agent WHERE (state = 'active' OR coalesce(last, started, 0) >= ?) GROUP BY state").all(since)) { if (r.state in out) out[r.state] = r.n; out.all += r.n; }
  return out;
}
const sourceOf = (cwd) => (cwd ? String(cwd).split('/').filter(Boolean).slice(-2).join('/') : 'unknown');
const cut = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n) : s ?? null);
const fresh = (t) => (t.input ?? 0) + (t.output ?? 0) + (t.cacheWrite ?? 0);
// A list row: everything but the long prompt and result, which the agent page gives in full.
const listRow = ({ prompt, result, ...a }) => ({ ...a, result: cut(result, SHORT) });
// ?window= : one of FLOW_WINDOWS (default 2 h) for the graph; the lists filter only when they are asked to.
function windowOf(params, fallback) {
  const key = params.get('window') || fallback; if (key == null) return null;
  if (!windowMs(key)) throw new DeskError('bad_query', `window is one of ${FLOW_WINDOWS.map((w) => w.key).join(', ')}`);
  return key;
}
const FAILURES_SHOWN = 5;
// "was it working or not" for the window: chains by outcome, agents by model, tasks done, the newest failures.
function windowSummary(graph, tasksDone, from) {
  const c = { total: graph.chains.length, started: graph.chains.filter((x) => x.started >= from).length, done: 0, failed: 0, running: 0 };
  for (const x of graph.chains) c[x.state]++;
  const models = new Map();
  for (const a of graph.agents) { const m = models.get(a.model) ?? { model: a.model, colour: a.colour, count: 0 }; m.count++; models.set(a.model, m); }
  const failures = graph.agents.filter((a) => a.blocked).sort((x, y) => (y.last ?? 0) - (x.last ?? 0)).slice(0, FAILURES_SHOWN)
    .map((a) => ({ id: a.id, name: a.name, blocked: a.blocked, last: a.last, model: a.model, colour: a.colour, machine: a.machine }));
  return { chains: c, models: [...models.values()].sort((x, y) => y.count - x.count), tasksDone, failures };
}


// Δ 2026-12-15 (T-0139): pass and fail counts from a run result. The LAST match of either form wins; a lone half is null, never 0.
const COUNT_MAX = 100000;
export function runCountsOf(text) {
  if (typeof text !== 'string' || !text) return null;
  let best = null;
  const forms = [/^#\s*pass\s+(\d+)\s*\n(?:[^\n]*\n)*?#\s*fail\s+(\d+)/gm, /(\d+)[ \t]+pass(?:ed|ing)?\b[^\n]{0,40}?(\d+)[ \t]+(?:fail(?:ed|ing|ures?)?)\b/g];
  for (const re of forms) for (const m of text.matchAll(re)) if (!best || m.index >= best.at) best = { at: m.index, pass: Number(m[1]), fail: Number(m[2]) };
  return best && best.pass <= COUNT_MAX && best.fail <= COUNT_MAX ? { pass: best.pass, fail: best.fail } : null;
}
// The hover card data per lead / helper node: times, the blocker on one line, the red / green counts. One map, no query per node.
function detailOf(db, config, nodes, inWin) {
  const byId = new Map(inWin.map((a) => [a.id, a]));
  const agentNodes = nodes.filter((n) => (n.kind === 'lead' || n.kind === 'helper') && n.agentId);
  if (agentNodes.some((n) => !byId.has(n.agentId))) for (const a of listAgents(db, { config })) if (!byId.has(a.id)) byId.set(a.id, a);
  const out = {};
  for (const n of agentNodes) {
    const a = byId.get(n.agentId); if (!a) continue;
    const e = {};
    if (Number.isFinite(a.started)) e.started = a.started;
    if (Number.isFinite(a.last)) e.last = a.last;
    const bt = typeof a.blocked === 'string' ? a.blocked.replace(/\s+/g, ' ').trim().slice(0, 80).trim() : '';
    if (bt) e.blockedText = bt;
    const rc = runCountsOf(a.result); if (rc) e.runCounts = rc;
    if (Object.keys(e).length) out[n.agentId] = e;
  }
  return out;
}

// The routes under /api/flow. flow: { db, config, credentialsFile, status, tickets() } or null when no collector runs.
export function flowRoute(flow, path, params) {
  const db = flow?.db ?? null; const config = flow?.config ?? {};
  let ticketList = null; // read once per request (flow-route-rereads-tickets-and-agents)
  const tickets = () => (ticketList ??= flow?.tickets ? flow.tickets() : []);
  // T-0043: an agent's repo is its ticket's repo (as repoName writes it), else the one stored on its row, else its folder's
  let ticketRepo = null;
  const repoOf = (a) => (a.ticket && (ticketRepo ??= new Map(tickets().map((t) => [t.key, repoName(t.repo)]))).get(a.ticket)) || a.repo || repoOfCwd(a.cwd) || null;
  const withRepo = (a) => ({ ...a, repo: repoOf(a) });
  // ?repo=<name> picks a repo; ?repo= (empty) picks the agents with no repo; no param, no pick
  const picked = params.has('repo') ? params.get('repo') : null;
  const inPick = (x) => picked == null || (picked === '' ? x.repo == null : x.repo === picked);
  const now = flow?.now ? flow.now() : Date.now();
  if (path === '/api/flow') {
    const win = windowOf(params, DEFAULT_WINDOW); const from = now - windowMs(win);
    const built = db ? buildFlow(db, { config, now, from, q: params.get('q') ?? '', tickets: tickets(), chainFlow: flow?.chainFlow ?? null, repoOf }) : { nodes: [], edges: [], chains: [], agents: [], matches: [] };
    const { agents: inWin, chains, newest = null, ...graph } = built;
    const tasksDone = db ? listTasks(db, { since: from, config }).length : 0;
    const agents = graph.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper');
    const models = {};
    // T-0043 item 5: each count goes with the ids behind it, so the list a click shows and the number never differ
    const ids = { active: agents.filter((a) => a.state === 'active').map((a) => a.agentId), blocked: agents.filter((a) => a.blocked).map((a) => a.agentId), models: {},
      chains: graph.nodes.filter((n) => n.kind === 'ask').map((n) => n.id),
      needYou: tickets().filter((t) => t.status === 'waiting_owner' || (t.blocker && !CLOSED.has(t.status))).map((t) => t.key) };
    for (const a of agents) if (a.state === 'active' && a.model) {
      const m = (models[a.model] ??= { model: a.model, colour: a.colour, count: 0 }); m.count++; (ids.models[a.model] ??= []).push(a.agentId);
    }
    const live = db ? listAgents(db, { state: 'active', config }) : [];
    const summary = { active: ids.active.length, chains: ids.chains.length, blocked: ids.blocked.length, tokens: live.reduce((n, a) => n + fresh(a.tokens), 0),
      models: Object.values(models), needYou: ids.needYou.length, ids, counts: counts(db, from) };
    summary.figure = db ? { ...figureOf(live), at: flow?.status?.()?.lastAt ?? null } : null; // Δ 2026-12-22 (T-0214): from every live agent, never the picked repo, window or search
    // the Repo filter: agents counted in the same window as summary.counts, so a page's All is counts.all (agents with no repo included)
    const repos = repoList(tickets(), db ? listAgents(db, { since: from, config }).map(withRepo) : []);
    const colours = { ...DEFAULT_COLOURS, ...(config.flow?.colours ?? {}) };
    const legend = ['orange', 'green', 'blue', 'purple'].map((c) => ({ colour: c, models: colours[c] ?? [] })); // Δ 2026-12-12 (T-0119): four colours
    return { ...graph, summary, legend, repos, newest, window: win, windows: FLOW_WINDOWS.map(({ key, label }) => ({ key, label })),
      windowSummary: windowSummary({ chains, agents: inWin }, tasksDone, from), collector: flow?.status ? flow.status() : null, at: Date.now(),
      machines: flow?.inboxDir ? inboxMachines(flow.inboxDir, now) : [], // Δ 2026-12-19 (T-0143): reporting machines, for "last seen"
      ...(isLook(config.flow?.look) ? { look: config.flow.look } : {}), ...(db ? { detail: detailOf(db, config, graph.nodes, inWin) } : {}), // Δ 2026-12-15 (T-0139): look switch and hover detail
      ...(flow?.chainFlow ? { chainFlow: { ...flow.chainFlow.current(), models: allStageModels() } } : {}) }; // Δ 2026-12-12 (T-0119): chain flow block. Δ 2026-12-21 (T-0172): every flow's map (fable too)
  }
  if (path === '/api/flow/agents') {
    const state = params.get('state') || 'active';
    if (!STATES.has(state)) throw new DeskError('bad_query', 'state is active, ended or all');
    const limit = Math.min(LIMIT_MAX, Math.max(1, Number(params.get('limit')) || LIMIT));
    const win = windowOf(params, null);
    if (!db) return [];
    const rows = listAgents(db, { state, ticket: params.get('ticket') || null, model: params.get('model') || null, machine: params.get('machine') || null,
      since: win ? now - windowMs(win) : null, config });
    // a quiet window lists the newest session, as the graph shows it (only when no other filter is set)
    const quiet = win && !rows.length && state === 'all' && !params.get('ticket') && !params.get('model') && !params.get('machine');
    // the repo is picked before the cap, so an older repo still lists its agents
    return (quiet ? newestSession(db, config)?.agents ?? [] : rows).map(withRepo).filter(inPick).slice(0, limit).map(listRow);
  }
  if (path === '/api/flow/tasks') {
    if (!db) return [];
    const win = windowOf(params, null);
    // a done task is in its agent's repo (repoOf: its ticket's, else its folder's), and only when that names none, in its
    // task ticket's. A picked repo is chosen in SQL before the newest 500 are kept, so an older repo still has its done
    // tasks, and only the agents that can be in it are read.
    const base = { ticket: params.get('ticket') || null, model: params.get('model') || null, since: win ? now - windowMs(win) : null, config, limit: TASKS_MAX };
    if (picked == null) {
      const rows = listTasks(db, base);
      const byAgent = new Map(agentRepoRows(db, { ids: rows.map((t) => t.id) }).map((a) => [a.id, a]));
      return rows.map((t) => { const a = byAgent.get(t.id); return listRow({ ...t, repo: (a && repoOf(a)) || repoOf({ ticket: t.ticket }) }); });
    }
    ticketRepo ??= new Map(tickets().map((t) => [t.key, repoName(t.repo)]));
    const keys = [...ticketRepo].filter(([, r]) => (picked === '' ? r : r === picked)).map(([k]) => k);
    const ids = [], nullIds = [];
    for (const a of agentRepoRows(db, { repo: picked, keys })) { const r = repoOf(a); if (r == null) nullIds.push(a.id); else if (r === picked) ids.push(a.id); }
    return listTasks(db, { ...base, pick: { ids, nullIds, keys, none: picked === '' } }).map((t) => listRow({ ...t, repo: picked || null }));
  }
  if (path === '/api/flow/usage') return usage(db, config, flow?.credentialsFile);
  const one = /^\/api\/flow\/agents\/([^/]+)$/.exec(path);
  if (one) {
    const id = one[1]; const a = db && ID.test(id) ? getAgent(db, id, { config }) : null;
    if (!a) throw new DeskError('not_found', 'no such agent');
    return withRepo(a);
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
