// The Flow card's data on the server: the 30 s collector run, the /api/flow/* answers, and the plan label.
// Prompts and results go only to people the board already trusts (server.mjs checks who asks before any route here).
import { readFileSync } from 'node:fs';
import { chainStage, agentRepoRows, buildFlow, getAgent, inWindow, listAgents, listAgentsPage, listNames, listTasks, newestSession, hereNames, inboxMachines, searchNodes, DEFAULT_COLOURS, FLOW_WINDOWS, DEFAULT_WINDOW, windowMs } from './collector.mjs';
import { whoOf } from './flow-chain.mjs'; // T-0389: the one caller of the agent names
import { allStageModels } from './chain-flow.mjs'; // Δ 2026-12-12 (T-0119): stage models per flow. Δ 2026-12-21 (T-0172): all flows in one call
import { DeskError } from './store.mjs';
import { isLook } from '../public/chainflow.js'; // Δ 2026-12-15 (T-0139): the look switch
import { repoName, repoOfCwd } from './repos.mjs';
import { etagFor } from './compress.mjs';
import { step } from './stop-marks.mjs'; // Δ 2026-12-24 (T-0245): names the steps for the loop-lag line; log only
import { agentOpen, flowFacts } from './guest-flow.mjs'; // Delta 2026-12-25 (T-0256)
import { figureOf } from './auto-move.mjs'; // Δ 2026-12-22 (T-0214): the one agents and tickets figure

// Runs `run` every everyMs, first soon after start, never two at once. A failure is logged once per distinct
// message and never thrown, so a bad transcript or a full disk cannot take the board down.
export function flowRefresher({ run, everyMs = 30000, log = console.error, setTimer = setInterval, clearTimer = clearInterval }) {
  let busy = null, ended = false, runs = 0, skipped = 0, lastError = null, lastMs = null, lastAt = null;
  const tick = () => {
    if (ended) return Promise.resolve();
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
  // 2027-01-01 (T-0425): after stop() no round begins; its promise ends with the round in flight.
  return { tick, stop: () => { ended = true; clearTimeout(first); clearTimer(id); return busy ?? Promise.resolve(); }, status: () => ({ runs, skipped, lastError, lastMs, lastAt, running: Boolean(busy) }) };
}

// Δ 2026-12-24 (T-0237): one reading of flow_agent for each round, and what /api/flow and usage make of it, kept for all pages.
// refresh() belongs to the round only: collect() is the one writer of flow_agent, so no row moves while the pages are read.
// A kept answer lives until the next list, a changed ticket or chain flow (both are in its key), or maxAgeMs; all it holds
// is frozen. No list yet, or a failed reading: rows() is null and each answer comes from the database, as without a cache.
const PAGE = 400, KEPT_MAX = 16, Q_KEPT = 200;
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const x of Object.values(v)) freeze(x); } return v; };
const wholeOf = (parts) => { for (;;) { const s = step('flow build', () => parts.next()); if (s.done) return s.value; } }; // a generator to its end, with no turn
const byLast = (a, b) => (a.last === b.last ? 0 : a.last == null ? 1 : b.last == null ? -1 : b.last - a.last); // ORDER BY last DESC; the sort is stable, so equal times stay in rowid order
export function openFlowCache({ db, config = {}, maxAgeMs = 30000, now = Date.now }) {
  let list = null, namesKept = null, round = null, usageKept = null, asked = 0; const kept = new Map(), marks = new WeakMap(), befores = new WeakMap(), building = new Map(); let runs = new WeakMap();
  let lastRound = 0; const stats = { refreshes: 0, builds: 0, usageBuilds: 0, tagHashes: 0 };
  // Delta 2026-12-29 (T-0328): round = when this list was put in place, and never the same number twice. Two answers with one round are of one list.
  const swap = (next, nextNames = null) => { list = next; namesKept = next ? nextNames : null; round = next ? Math.max(now(), lastRound + 1) : null; lastRound = round ?? lastRound; usageKept = null; kept.clear(); };
  const refresh = async () => {
    const mine = ++asked; const next = [], counted = new WeakMap(); // counted: each row's red and green counts, read from its result once a round
    try {
      for (let after = 0; ;) {
        const { rows, last } = step('flow list', () => { const page = listAgentsPage(db, { after, limit: PAGE, config }); for (const r of page.rows) { next.push(freeze(r)); counted.set(r, runCountsOf(r.result)); } return page; });
        if (rows.length < PAGE) break; after = last; await new Promise((r) => setImmediate(r));
      }
    } catch (e) { if (mine === asked) swap(null); throw e; } // an old list is worse than a slow answer
    step('flow list', () => next.sort(byLast)); if (mine !== asked) return; // a later reading is on its way
    let nextNames; try { nextNames = step('flow list', () => listNames(db)); } catch (e) { if (mine === asked) swap(null); throw e; } // T-0389: the names of this round, kept with the list
    if (mine !== asked) return;
    stats.refreshes++; runs = counted; swap(Object.freeze(next), nextNames); // the last statement: nothing waits after the swap
  };
  // The chain flow for one whole answer: its files are read once, not at each box, so key, boxes and word block are of the same moment.
  // flowAt says what openChainFlow's own flowAt says of this log and word; the word before the first entry never changes, so it is asked for once.
  const flowTable = (chainFlow) => {
    if (!befores.has(chainFlow)) befores.set(chainFlow, chainFlow.flowAt(-8.64e15));
    const word = chainFlow.current(), log = chainFlow.log(); // current() first: it puts a word written in the file by hand into the log
    const flowAt = (ms) => {
      if (word.source === 'config' || !Number.isFinite(ms)) return word.flow;
      let last = null; for (const e of log) { if (e.at <= ms) last = e; else break; }
      if (!last) return befores.get(chainFlow);
      return last.flow === 'fable' && Number.isFinite(last.until) && last.until * 1000 <= ms ? 'advanced' : last.flow; // a retired timed stretch ends at its until
    };
    return { word, log, flowAt };
  };
  // The answer kept under this key, else build()'s. build is a generator: a yield is a place where the loop may turn. It takes all that can move
  // (rows, tickets, flow, tasks, clock) before its first yield, so what is kept is of its key: a moved ticket or flow asks under another one.
  const found = (key, at, t) => { const o = kept.get(key); return o && [[t, o.t], [at, o.at]].every(([x, y]) => x >= y && x - y < maxAgeMs) ? o : null; };
  const keep = (key, one) => { kept.delete(key); kept.set(key, one); if (kept.size > KEPT_MAX) kept.delete(kept.keys().next().value); return one.value; };
  const answer = (key, at, q, build) => {
    const make = () => { stats.builds++; return wholeOf(build()); }; if (q.length > Q_KEPT) return make();
    const t = now(); return (found(key, at, t) ?? { value: keep(key, { value: make(), t, at }) }).value;
  };
  // The same with `await turn()` at each yield. Pages that ask meanwhile share the build; one of a list that a new round replaced is given, not kept.
  const answerInTurns = async (key, at, q, rows, build, turn) => {
    const make = async () => { stats.builds++; const parts = build(); for (;;) { const s = step('flow build', () => parts.next()); if (s.done) return s.value; await turn(); } }; if (q.length > Q_KEPT) return make();
    const t = now(), old = found(key, at, t); if (old) return old.value;
    const going = building.get(key); if (going?.rows === rows) return going.value;
    const mine = { rows, value: make() }; building.set(key, mine);
    try { const value = await mine.value; return rows === list ? keep(key, { value, t, at }) : value; } finally { if (building.get(key) === mine) building.delete(key); }
  };
  const runCounts = (a) => (runs.has(a) ? runs.get(a) : runCountsOf(a.result));
  const usageSums = (build) => (usageKept ??= (stats.usageBuilds++, freeze(build())));
  // body: an answer made of a kept part and `light`, the rest of it that its ETag covers. tag(): etagFor's own result, worked out once for the two.
  const mark = (body, part, light) => { marks.set(body, { part, light }); return body; };
  const tag = (req, body) => {
    const m = marks.get(body); if (!m) return etagFor(req, 200, body);
    const light = JSON.stringify(m.light), known = marks.get(m.part); if (known?.light === light) return known.etag;
    stats.tagHashes++; const etag = etagFor(req, 200, body); marks.set(m.part, { light, etag }); return etag;
  };
  return { refresh, rows: () => list, names: () => namesKept, round: () => round, stats: () => ({ ...stats }), flowTable, answer, answerInTurns, runCounts, usageSums, mark, tag };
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
function counts(db, since, rows = null) {
  const out = { active: 0, ended: 0, all: 0 }; if (!db) return out;
  if (rows) { for (const a of rows) if (inWindow(a, since)) { if (a.state in out) out[a.state]++; out.all++; } return out; }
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
function windowSummary(graph, tasksDone, from, whoById = new Map()) {
  const c = { total: graph.chains.length, started: graph.chains.filter((x) => x.started >= from).length, done: 0, failed: 0, running: 0 };
  for (const x of graph.chains) c[x.state]++;
  const models = new Map();
  for (const a of graph.agents) { const m = models.get(a.model) ?? { model: a.model, colour: a.colour, count: 0 }; m.count++; models.set(a.model, m); }
  const failures = graph.agents.filter((a) => a.blocked).sort((x, y) => (y.last ?? 0) - (x.last ?? 0)).slice(0, FAILURES_SHOWN)
    .map((a) => ({ id: a.id, name: a.name, blocked: a.blocked, last: a.last, model: a.model, colour: a.colour, machine: a.machine, ...(whoById.has(a.id) ? { who: whoById.get(a.id) } : {}) }));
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
function detailOf(nodes, inWin, all, runCounts = (a) => runCountsOf(a.result)) {
  const byId = new Map(inWin.map((a) => [a.id, a]));
  const agentNodes = nodes.filter((n) => (n.kind === 'lead' || n.kind === 'helper') && n.agentId);
  if (agentNodes.some((n) => !byId.has(n.agentId))) for (const a of all()) if (!byId.has(a.id)) byId.set(a.id, a);
  const out = {};
  for (const n of agentNodes) {
    const a = byId.get(n.agentId); if (!a) continue;
    const e = {};
    if (Number.isFinite(a.started)) e.started = a.started;
    if (Number.isFinite(a.last)) e.last = a.last;
    const bt = typeof a.blocked === 'string' ? a.blocked.replace(/\s+/g, ' ').trim().slice(0, 80).trim() : '';
    if (bt) e.blockedText = bt;
    const rc = runCounts(a); if (rc) e.runCounts = rc;
    if (Object.keys(e).length) out[n.agentId] = e;
  }
  return out;
}

// The routes under /api/flow. flow: { db, config, credentialsFile, status, tickets() } or null when no collector runs.
// Δ 2026-12-24 (T-0237): turn (a function that waits for a turn of the loop) makes a kept /api/flow answer in parts; the answer is then a promise.
// Delta 2026-12-25 (T-0256): see (src/guest-view.mjs) of a guest: hidden agents go before a list is cut, words and machines a guest does not read are no
// filter, and the body has its facts beside it (flowFacts). It is not yet a guest's answer: see.answer makes that. For everybody else nothing changes.
// Delta 2026-12-29 (T-0328): stamp puts the round of the list in the /api/flow body, null before the first list and after a failed reading; a desk with no collector has none.
// Delta 2027-01-02 (T-0447): later (src/owner-words.mjs) is given for the one person whose messages they are; a count, never a text. It is in the part that
// the tag covers, not in the kept one: everybody else gets the body and the tag of before.
export function flowRoute(flow, path, params, { turn = null, see = null, stamp = false, later = null } = {}) {
  const guest = see?.guest ? see : null;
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
  const homeOf = (a) => a.repo ?? repoOfCwd(a.cwd) ?? null; // the agent's own project, whatever its ticket says
  const everyAgent = () => (db ? flow.cache?.rows() ?? listAgents(db, { config }) : []);
    // T-0389: a row of a list that has a name of its own goes out with `who`; one without goes out as before (no key)
  const addWho = (rows, task = false) => {
    if (!db || !rows.length) return rows;
    const names = listNames(db, rows.map((r) => r.id));
    return rows.map((r) => { const w = whoOf(names.get(r.id), task ? { description: r.title, name: r.agent } : r); return w ? { ...r, who: w } : r; });
  };
  const withFacts = (body, homes, more = {}) => { flowFacts.set(body, { homes, from: null, search: null, ...more }); return body; };
  if (path === '/api/flow') {
    const win = windowOf(params, DEFAULT_WINDOW); const from = now - windowMs(win);
    // Δ 2026-12-24 (T-0237): the parts that come from the agents, the tickets and the chain flow; the rest below is of this very request.
    const q = guest ? '' : params.get('q') ?? ''; const cache = db ? flow.cache ?? null : null; const rows = cache?.rows() ?? null, names = cache?.names?.() ?? null, round = stamp && cache ? { round: cache.round() } : {}; // the round of these rows: read with them, before a build that can take turns
    const table = rows && flow.chainFlow ? cache.flowTable(flow.chainFlow) : null;
    const build = function* () {
      const tasksDone = db ? listTasks(db, { since: from, config }).length : 0; // before the first yield, as all that is read
      const built = db ? buildFlow(db, { config, now, from, q, tickets: tickets(), chainFlow: table ?? flow?.chainFlow ?? null, repoOf, agents: rows, names: names ?? listNames(db) }) : { nodes: [], edges: [], chains: [], agents: [], matches: [] };
      const { agents: inWin, chains, newest = null, ...graph } = built;
      yield;
      const agents = graph.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper');
      const models = {};
      // T-0043 item 5: each count goes with the ids behind it, so the list a click shows and the number never differ
      const ids = { active: agents.filter((a) => a.state === 'active').map((a) => a.agentId), blocked: agents.filter((a) => a.blocked).map((a) => a.agentId), models: {},
        chains: graph.nodes.filter((n) => n.kind === 'ask').map((n) => n.id),
        needYou: tickets().filter((t) => t.status === 'waiting_owner' || (t.blocker && !CLOSED.has(t.status))).map((t) => t.key) };
      for (const a of agents) if (a.state === 'active' && a.model) {
        const m = (models[a.model] ??= { model: a.model, colour: a.colour, count: 0 }); m.count++; (ids.models[a.model] ??= []).push(a.agentId);
      }
      const live = rows ? rows.filter((a) => a.state === 'active') : db ? listAgents(db, { state: 'active', config }) : [];
      const summary = { active: ids.active.length, chains: ids.chains.length, blocked: ids.blocked.length, tokens: live.reduce((n, a) => n + fresh(a.tokens), 0),
        models: Object.values(models), needYou: ids.needYou.length, ids, counts: counts(db, from, rows) };
      summary.figure = db ? figureOf(live) : null; // Δ 2026-12-22 (T-0214): from every live agent, never the picked repo, window or search
      // the Repo filter: agents counted in the same window as summary.counts, so a page's All is counts.all (agents with no repo included)
      const repos = repoList(tickets(), (rows ? rows.filter((a) => inWindow(a, from)) : db ? listAgents(db, { since: from, config }) : []).map(withRepo));
      const colours = { ...DEFAULT_COLOURS, ...(config.flow?.colours ?? {}) };
      const legend = ['orange', 'green', 'blue', 'purple'].map((c) => ({ colour: c, models: [...(colours[c] ?? [])] })); // Δ 2026-12-12 (T-0119): four colours
      const parts = { legend, repos, newest, window: win, windows: FLOW_WINDOWS.map(({ key, label }) => ({ key, label })), windowSummary: windowSummary({ chains, agents: inWin }, tasksDone, from, new Map(graph.nodes.filter((n) => n.who && n.agentId).map((n) => [n.agentId, n.who]))) };
      yield;
      const out = { graph, summary, parts, ...(db ? { detail: detailOf(graph.nodes, inWin, () => rows ?? listAgents(db, { config }), cache?.runCounts) } : {}) }; // Δ 2026-12-15 (T-0139): hover detail
      if (!rows) return out;
      yield; freeze(out.graph); yield; return freeze(out);
    };
    const collector = flow?.status ? flow.status() : null; // with the list: a round that ends during the build is in the next answer
    const light = { round, figureAt: collector?.lastAt ?? null, machines: flow?.inboxDir ? inboxMachines(flow.inboxDir, now, { here: hereNames(config) }) : [], // Δ 2026-12-19 (T-0143): reporting machines, for "last seen"
      later: later ? { later: { counts: later.counts(tickets()), blocks: later.stats().good } } : {},
      look: isLook(config.flow?.look) ? { look: config.flow.look } : {}, // Δ 2026-12-15 (T-0139): look switch
      chainFlow: flow?.chainFlow ? { chainFlow: { ...(table?.word ?? flow.chainFlow.current()), models: allStageModels() } } : {} }; // Δ 2026-12-12 (T-0119): chain flow block. Δ 2026-12-21 (T-0172): every flow's map (fable too)
    const finish = (kept) => { const { graph, summary, parts, detail } = kept;
      const body = { ...graph, summary: { ...summary, figure: summary.figure && { ...summary.figure, at: light.figureAt } }, ...parts, ...light.round, collector, at: Date.now(),
        machines: light.machines, ...light.look, ...(detail ? { detail } : {}), ...light.chainFlow, ...light.later };
      if (guest) return guestBody(body);
      return rows ? cache.mark(body, kept, light) : body; };
    const guestBody = (body) => { // no mark: a guest's tag is worked out from his own answer
      const every = rows ?? everyAgent(), homes = new Map(every.map((a) => [a.id, homeOf(a)])), ask = params.get('q') ?? '';
      if (body.summary.figure) body.summary.figure = { ...figureOf(every.filter((a) => a.state === 'active' && a.ticket && agentOpen(withRepo(a), homes, guest))), at: light.figureAt };
      const search = (boxes, scrub) => { const byId = new Map(every.map((a) => [a.id, a]));
        const words = new Map(boxes.filter((n) => n.agentId).map((n) => { const a = byId.get(n.agentId); return [n.agentId, scrub({ name: n.label, description: a?.description, prompt: n.ask, branch: a?.branch, ticket: n.ticket, model: n.model })]; }));
        return searchNodes(boxes.map((n) => ({ ...n, label: scrub(n.label), ...(n.who ? { who: scrub(n.who) } : {}) })), words, ask); }; // T-0389 (S4): the box's name is scrubbed too, or a hidden word could be found by it
      return withFacts(body, homes, { from, search: ask.trim() ? search : null });
    };
    if (!rows) return finish(wholeOf(build()));
    const key = JSON.stringify([win, q, tickets(), table?.word ?? null, table?.log ?? null]);
    return turn ? cache.answerInTurns(key, now, q, rows, build, turn).then(finish) : finish(cache.answer(key, now, q, build));
  }
  if (path === '/api/flow/agents') {
    const state = params.get('state') || 'active';
    if (!STATES.has(state)) throw new DeskError('bad_query', 'state is active, ended or all');
    const limit = Math.min(LIMIT_MAX, Math.max(1, Number(params.get('limit')) || LIMIT));
    const win = windowOf(params, null);
    if (!db) return [];
    const rows = listAgents(db, { state, ticket: params.get('ticket') || null, model: params.get('model') || null, machine: (!guest && params.get('machine')) || null,
      since: win ? now - windowMs(win) : null, config });
    // a quiet window lists the newest session, as the graph shows it (only when no other filter is set)
    const quiet = win && !rows.length && state === 'all' && !params.get('ticket') && !params.get('model') && (guest || !params.get('machine'));
    // the repo is picked before the cap, so an older repo still lists its agents
    const all = quiet ? newestSession(db, config)?.agents ?? [] : rows, found = all.map(withRepo).filter(inPick);
    if (guest) { const homes = new Map(all.map((a) => [a.id, homeOf(a)])); return withFacts(addWho(found.filter((a) => agentOpen(a, homes, guest)).slice(0, limit).map(listRow)), homes); }
    return addWho(found.slice(0, limit).map(listRow));
  }
  if (path === '/api/flow/tasks') {
    if (!db) return [];
    const win = windowOf(params, null);
    // a done task is in its agent's repo (repoOf: its ticket's, else its folder's), and only when that names none, in its
    // task ticket's. A picked repo is chosen in SQL before the newest 500 are kept, so an older repo still has its done
    // tasks, and only the agents that can be in it are read.
    const base = { ticket: params.get('ticket') || null, model: params.get('model') || null, since: win ? now - windowMs(win) : null, config, limit: TASKS_MAX };
    if (guest) { // by the agents he may see; a task can name another ticket than its agent does now, so more are read until the page is full
      const every = everyAgent(), homes = new Map(every.map((a) => [a.id, homeOf(a)])), mine = new Map(every.map(withRepo).filter((a) => inPick(a) && agentOpen(a, homes, guest)).map((a) => [a.id, a.repo]));
      for (let limit = TASKS_MAX; ; limit *= 4) {
        const got = listTasks(db, { ...base, limit, pick: { ids: [...mine.keys()], nullIds: [], keys: [], none: false } });
        const kept = got.map((t) => listRow({ ...t, repo: mine.get(t.id) })).filter((t) => guest.rowOpen(t)).slice(0, TASKS_MAX);
        if (kept.length === TASKS_MAX || got.length < limit) return withFacts(addWho(kept, true), homes);
      }
    }
    if (picked == null) {
      const rows = listTasks(db, base);
      const byAgent = new Map(agentRepoRows(db, { ids: rows.map((t) => t.id) }).map((a) => [a.id, a]));
      return addWho(rows.map((t) => { const a = byAgent.get(t.id); return listRow({ ...t, repo: (a && repoOf(a)) || repoOf({ ticket: t.ticket }) }); }), true);
    }
    ticketRepo ??= new Map(tickets().map((t) => [t.key, repoName(t.repo)]));
    const keys = [...ticketRepo].filter(([, r]) => (picked === '' ? r : r === picked)).map(([k]) => k);
    const ids = [], nullIds = [];
    for (const a of agentRepoRows(db, { repo: picked, keys })) { const r = repoOf(a); if (r == null) nullIds.push(a.id); else if (r === picked) ids.push(a.id); }
    return addWho(listTasks(db, { ...base, pick: { ids, nullIds, keys, none: picked === '' } }).map((t) => listRow({ ...t, repo: picked || null })), true);
  }
  if (path === '/api/flow/usage') {
    const plan = flow?.credentialsFile ? readPlan(flow.credentialsFile) : null; const rows = db ? flow.cache?.rows() ?? null : null;
    if (!rows) return { plan, ...usage(db ? listAgents(db, { config }) : null) };
    const sums = flow.cache.usageSums(() => usage(rows)); return flow.cache.mark({ plan, ...sums }, sums, plan);
  }
  const one = /^\/api\/flow\/agents\/([^/]+)$/.exec(path);
  if (one) {
    const id = one[1]; const a = db && ID.test(id) ? getAgent(db, id, { config }) : null;
    if (!a) throw new DeskError('not_found', 'no such agent');
    const mine = a.ticket && !guest ? tickets().find((t) => t.key === a.ticket) : null; if (mine?.stage) { const strip = chainStage(listAgents(db, { ticket: a.ticket, config }), mine, { config, db }); if (strip) a.strip = strip; } // T-0007: the steps of its ticket; a guest gets none
    const w = whoOf(listNames(db, [a.id]).get(a.id), a), out = w ? { ...withRepo(a), who: w } : withRepo(a);
    return guest ? withFacts(out, new Map([[a.id, homeOf(a)]])) : out;
  }
  throw new DeskError('not_found', 'no such flow route');
}

// Like the CLI's /usage, from what the collector saw: tokens per model and per source (the repo folder),
// the plan label, and when the first and last records were. Plan limits and reset times are not on this machine.
function usage(agents) {
  const out = { limits: null, limitsNote: 'not readable on this machine',
    byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0, since: null, lastActivity: null };
  if (!agents) return out;
  const sessions = new Set();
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
