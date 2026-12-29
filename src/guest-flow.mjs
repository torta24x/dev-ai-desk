// Delta 2026-12-25 (T-0256): what a guest gets of the activity and the Flow answers: open projects only, and no folder, machine or session.
// Filters `(body, see) -> body` of the bodies that flowRoute(..., { see }) makes, called through GUEST_ROUTES of src/guest-view.mjs, which scrubs the text after them. Pure: no file, clock,
// network or process.env; the body can be the shared kept answer, so it is never changed. Each answer is built from a list of
// keys: a new key stays hidden until it is named here. A guest's number is the sum of what the guest gets.

const pick = (from, keys) => { const out = {}; for (const k of keys) if (from[k] !== undefined) out[k] = from[k]; return out; };
const list = (v) => (Array.isArray(v) ? v : []);
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Facts about a body of flowRoute that the body does not hold: { homes: Map agent id -> its own project or null, from: start of the window or
// null, search(boxes, scrub) or null }. A body with no facts shows no agent: a call that forgets them is closed, not open.
export const flowFacts = new WeakMap();
const NO_FACTS = { homes: new Map(), from: null, search: null };
const factsOf = (body) => (body && flowFacts.get(body)) || NO_FACTS;
// An agent's repo is its ticket's, so an agent of a private project that carries an open ticket reads as open: its own project is asked too.
export const agentOpen = (row, homes, see) => see.rowOpen(row) && see.open(homes.get(row.id) ?? null);
const isAgent = (n) => n.kind === 'lead' || n.kind === 'helper';

// ---- the sign of life of the board and the sessions ----

// The one agents and tickets figure, of open tickets. Agents with no ticket are not in it, so its text does not speak of them.
function figureFor(figure, see) {
  if (!figure) return null;
  const byTicket = Object.fromEntries(Object.entries(figure.byTicket ?? {}).filter(([key]) => see.keyOpen(key)));
  const agents = Object.values(byTicket).reduce((n, x) => n + x, 0), tickets = Object.keys(byTicket).length;
  return { agents, tickets, none: 0, byTicket, text: `${many(agents, 'agent')} on ${many(tickets, 'ticket')}`, ...(figure.at !== undefined ? { at: figure.at } : {}) };
}

// The board holds no session rows, so sums over sessions cannot be made for open projects: they are left out. No figure = null, never 0.
export function guestBoardActivity(activity, see) {
  const figure = figureFor(activity?.figure, see);
  return { ...pick(activity ?? {}, ['reading', 'failed', 'stale', 'at']), agentsRunning: figure?.agents ?? null, figure };
}

const SESSION = ['project', 'branch', 'startedAt', 'lastAt', 'running', 'subagents', 'subagentsRunning', 'tokens', 'total'];
const freshOf = (t) => (t.input ?? 0) + (t.output ?? 0) + (t.cacheWrite ?? 0);
export function guestActivity(body, see) {
  const all = list(body?.sessions), sessions = all.filter((s) => see.open(s.project)).map((s) => ({ repo: s.project, ...pick(s, SESSION) }));
  let summary = null; // nothing was read: not known, which is not 0
  if (body?.summary && all.length) {
    summary = { sessions: sessions.length, agentsRunning: 0, byRepo: {}, byModel: {}, cacheRead: 0, total: 0 };
    for (const s of sessions) {
      if (s.running) summary.agentsRunning += 1 + (s.subagentsRunning ?? 0);
      summary.byRepo[s.repo] = (summary.byRepo[s.repo] ?? 0) + s.total; summary.total += s.total;
      for (const [model, t] of Object.entries(s.tokens ?? {})) { summary.byModel[model] = (summary.byModel[model] ?? 0) + freshOf(t); summary.cacheRead += t.cacheRead ?? 0; }
    }
  }
  return { ...pick(body ?? {}, ['reading', 'failed', 'stale', 'at', 'partial']), summary, sessions };
}

// ---- the Flow graph ----

const NODE = ['id', 'kind', 'ticket', 'agentId', 'label', 'doing', 'model', 'colour', 'ask', 'promptChars', 'blocked', 'state', 'newest', 'loop', 'reviews', 'stage', 'mismatch', 'expect', 'flow', 'repo', 'who'];
// T-0389 (accepted, written down): `who` is the agent's name (letter, number kept per ticket, role word). A guest reads the owner's number, so he sees
// one number more than today; a gap (D1, D3) can tell that another agent exists, as a round does today, and says nothing of its work.
// `who` goes only on rows he already gets, and the scrub cleans its texts.
const EDGE = ['from', 'to', 'loop', 'label', 'stage', 'note'];
const DETAIL = ['started', 'last', 'blockedText', 'runCounts'];
const FAILURES_SHOWN = 5;

// The boxes a guest sees. buildFlow writes one chain after the other, each from its ask box on. Where an agent of a chain was
// dropped, the ticket and next boxes say again whether the chain is blocked or running, from the agents that are left.
// A chain with no ticket is named by its session, the id of a lead, and speaks the words of its first agent: without that agent
// both boxes go, and a lead that is not shown gives its name to the first kept agent (renamed: old box id -> new).
function keptNodes(nodes, see, homes, inWindow) {
  const out = [], renamed = new Map(); let chain = [], dropped = false, first = null; // first: is the chain's first agent kept
  const close = () => {
    const agents = chain.filter(isAgent);
    for (const n of chain) {
      const m = /^((?:ask|next):session:)(.*)$/s.exec(isAgent(n) ? '' : n.id); if (!m) continue;
      if (!first) n.gone = true; else if (!agents.some((a) => a.agentId === m[2])) { const id = m[1] + agents[0].agentId; renamed.set(n.id, id); n.id = id; }
    }
    chain = chain.filter((n) => !n.gone);
    if (dropped) {
      const blocked = agents.some((n) => n.blocked && inWindow(n)), live = agents.some((n) => n.state === 'active');
      for (const n of chain) {
        if (n.kind === 'ticket' || n.kind === 'next') n.blocked = Boolean(n.blocked && blocked);
        if (n.kind === 'next' && !n.blocked) n.label = live ? 'running' : 'ended: owner review';
      }
    }
    out.push(...chain); chain = []; dropped = false; first = null;
  };
  for (const n of nodes) {
    if (n.kind === 'ask') close();
    const kept = isAgent(n) ? agentOpen({ id: n.agentId, repo: n.repo, ticket: n.ticket }, homes, see) : see.rowOpen({ repo: n.repo, ticket: n.ticket });
    if (isAgent(n)) { first ??= kept; if (!kept) dropped = true; }
    if (kept) chain.push(pick(n, NODE));
  }
  close(); return { nodes: out, renamed };
}

const byCount = (agents) => {
  const models = new Map();
  for (const a of agents) { if (!models.has(a.model)) models.set(a.model, { model: a.model, colour: a.colour, count: 0 }); models.get(a.model).count++; }
  return [...models.values()];
};

export function guestFlow(body, see) {
  const facts = factsOf(body), inWindow = (n) => { const d = body.detail?.[n.agentId]; return facts.from == null || n.state === 'active' || (d?.last ?? d?.started ?? 0) >= facts.from; };
  const { nodes, renamed } = keptNodes(list(body.nodes), see, facts.homes, inWindow), nameOf = (id) => renamed.get(id) ?? id, here = new Set(nodes.map((n) => n.id));
  const agents = nodes.filter(isAgent), active = agents.filter((a) => a.state === 'active'), blocked = agents.filter((a) => a.blocked), asks = nodes.filter((n) => n.kind === 'ask');
  const detail = {}; for (const a of agents) { const d = body.detail?.[a.agentId]; if (d) detail[a.agentId] = pick(d, DETAIL); }
  const lastOf = (a) => detail[a.agentId]?.last ?? 0;
  // A quiet window shows the newest session, which is not counted in the window: shown only when one of its agents is kept.
  const quiet = Boolean(body.newest), shown = quiet ? agents.filter((a) => a.newest) : [], counted = quiet ? [] : agents.filter(inWindow); // a chain also shows its older steps: not counted

  const own = body.summary ?? {}, ids = { active: active.map((a) => a.agentId), blocked: blocked.map((a) => a.agentId), models: {}, chains: asks.map((n) => n.id), needYou: list(own.ids?.needYou).filter((key) => see.keyOpen(key)) };
  const named = active.filter((a) => a.model); for (const a of named) (ids.models[a.model] ??= []).push(a.agentId);
  const counts = { active: 0, ended: 0, all: counted.length }, inRepo = new Map();
  for (const a of counted) { if (a.state === 'active' || a.state === 'ended') counts[a.state]++; inRepo.set(a.repo, (inRepo.get(a.repo) ?? 0) + 1); }
  const summary = { active: active.length, chains: asks.length, blocked: blocked.length, tokens: null, models: byCount(named), needYou: ids.needYou.length, ids, counts, figure: figureFor(own.figure, see) };

  // The newest failures of the kept agents, not the kept ones of the owner's five: a hidden failure must not push an open one out.
  const words = new Map(list(body.windowSummary?.failures).map((f) => [f.id, f.blocked]));
  const failures = counted.filter((a) => a.blocked).sort((x, y) => lastOf(y) - lastOf(x)).slice(0, FAILURES_SHOWN)
    .map((a) => ({ id: a.agentId, name: a.label, blocked: detail[a.agentId]?.blockedText ?? words.get(a.agentId) ?? null, last: detail[a.agentId]?.last ?? null, model: a.model, colour: a.colour, ...(a.who ? { who: a.who } : {}) }));
  return {
    nodes, edges: list(body.edges).map((e) => ({ ...pick(e, EDGE), from: nameOf(e.from), to: nameOf(e.to) })).filter((e) => here.has(e.from) && here.has(e.to)),
    matches: facts.search?.(nodes, see.scrub) ?? [], summary, // never the owner's: he matches words a guest does not see
    ...pick(body, ['legend', 'window', 'windows', 'at', 'look', 'chainFlow']),
    repos: list(body.repos).filter((r) => r.name != null && see.open(r.name)).map((r) => ({ name: r.name, agents: inRepo.get(r.name) ?? 0, tickets: r.tickets })),
    newest: shown.length ? { ...pick(body.newest, ['outside']), last: Math.max(...shown.map(lastOf)) || null } : null,
    windowSummary: { chains: { total: quiet ? 0 : asks.length, started: null, done: null, failed: null, running: null }, models: byCount(counted).sort((x, y) => y.count - x.count), tasksDone: null, failures },
    collector: body.collector ? pick(body.collector, ['runs', 'lastAt', 'running']) : null, machines: [], ...(body.detail ? { detail } : {}),
  };
}

// ---- the lists and one agent ----

const AGENT = ['id', 'kind', 'name', 'description', 'ticket', 'model', 'colour', 'state', 'blocked', 'doing', 'promptCut', 'promptPartial', 'result', 'repo', 'branch', 'tokens', 'byModel', 'context', 'memKb', 'peakMemKb', 'memScope', 'who', 'started', 'last', 'newest'];
// no peak_mem_kb: a done task is a helper's, and the collector writes the memory of its whole session there
const TASK = ['id', 'ticket', 'title', 'agent', 'model', 'colour', 'started', 'finished', 'took_ms', 'tokens', 'result', 'saved_at', 'repo', 'who'];

// A helper's memory is that of its whole session, whose lead can be hidden: not told. A lead's is its own.
const agentOf = (r) => ({ ...pick(r, AGENT), ...(r.kind === 'lead' ? {} : { memKb: null, peakMemKb: null }) });
// parent only when that agent is in this very list: else its id can be of a hidden one
export const guestFlowAgents = (body, see) => {
  const { homes } = factsOf(body), kept = list(body).filter((r) => agentOpen(r, homes, see)), here = new Set(kept.map((r) => r.id));
  return kept.map((r) => ({ ...agentOf(r), parent: here.has(r.parent) ? r.parent : null }));
};
export const guestFlowTasks = (body, see) => list(body).filter((r) => agentOpen(r, factsOf(body).homes, see)).map((r) => pick(r, TASK));
// null = the answer of an unknown id
export const guestFlowAgent = (body, see) => (body && agentOpen(body, factsOf(body).homes, see) ? { ...agentOf(body), ...pick(body, ['prompt']) } : null);

// The sums are of every project and name each folder, so a guest gets the answer of a desk with no collector: usage(null) of src/flowapi.mjs.
export const guestFlowUsage = () => ({ plan: null, limits: null, limitsNote: 'not readable on this machine', byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0, since: null, lastActivity: null });
