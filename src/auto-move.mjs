// Δ 2026-12-22 (T-0214): the Board follows the running agents. After each collection a ticket whose build, test, run or
// rework agent is active goes to Building, and a ticket whose own branch is merged goes to Review, then to the owner.
// Every step goes through store.move, so each rule of the board stays in the store; a refusal becomes a mark on the
// card (fields.autoMove). Nothing goes backward, nothing goes to Done, and what a person wrote or moved back stays.
// No network, git or timer in here: the caller hands in the readers and the clock. The one file is the config (configReader).
import { readFileSync, statSync } from 'node:fs';
import { isHere, siteOf } from './connectors-contract.mjs';
import { DeskError, MOVES, alike } from './store.mjs';
import { homeless, redact } from './collector.mjs';
import { redactText } from './ci-redact.mjs';
import { maskText } from './chat-read.mjs';

export const STRONG_KEY = /\bT-(\d{4,})\b/i; // the collector's pattern
export const PROMPT_LIMIT = 20000, REPEAT_AT = 0.6;
const SAME_WORDS = 0.9; // owner words this much alike: tickets split from one message
const STARTS = /^\s*(?:build|test|run|rework)\s+T-(\d{4,})\b/i;
const NEVER = /^\s*(?:(?:plan|check|context|rewrite|review|final)\s+T-\d{4,}\b|ops:)/i; // chain steps that build nothing
const SHARED_BRANCH = /^(main|master|dev|develop|trunk|HEAD)$/; // the collector's list
const NOT_OWN = /^(?:live|integ)\//; // integration branches: no ticket owns one
const PATHS = { inbox: ['ready', 'building'], ready: ['building'], building: ['review', 'waiting_owner'], review: ['waiting_owner'] };
const START_FROM = ['inbox', 'ready'], MERGE_FROM = ['building', 'review'], CLOSED = ['done', 'duplicate'];
const FILLED = ['agent', 'model', 'branch', 'prompt'];

const blank = (v) => typeof v !== 'string' || !v.trim();
const ownBranch = (b) => !blank(b) && !SHARED_BRANCH.test(b);
const hereOf = (config) => { const site = siteOf(config); return (a) => isHere(a.machine, site); }; // T-0425: this machine, by its name of today or of before
const timeOf = (v) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')));
// One project, however it is spelled: my_app or my-app, My App or MY APP.
const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const otherRepo = (x, y) => Boolean(plain(x) && plain(y) && plain(x) !== plain(y));
const skipped = (a, config) => (config.autoMove?.skipRepos ?? []).some((x) => plain(x) && plain(x) === plain(a.repo)); // such a repo has its own ticket numbers
const nameOf = (a) => String(a.name ?? a.id).trim().toLowerCase();
const newestFirst = (x, y) => (y.started ?? 0) - (x.started ?? 0);

// The ticket an agent may start, or null: its own name or description begins with a work step and the key, or it helps
// such an agent, or it sits on the branch a ticket already names. Its prompt never counts. Another machine: names only.
// tickets: the board's; without them any key counts and the branch rule is off.
export function strongTicket(agent, byId, tickets = null, config = {}) {
  const here = hereOf(config);
  const known = tickets && new Set(tickets.map((t) => t.key));
  let mention = null; const seen = new Set();
  const found = (key) => ((!known || known.has(key)) && (!mention || mention === key) ? key : null);
  for (let a = agent; a && !seen.has(a.id) && seen.size <= 20; a = byId?.get(a.parent)) {
    seen.add(a.id);
    for (const s of here(agent) ? [a.name, a.description] : [a.name]) {
      const m = STARTS.exec(s ?? ''); if (m) return found(`T-${m[1]}`);
      if (NEVER.test(s ?? '')) return null;
      const k = STRONG_KEY.exec(s ?? ''); if (k) mention ??= `T-${k[1]}`; // it names a ticket: it never starts another one
    }
  }
  if (!here(agent) || !ownBranch(agent.branch)) return null;
  const on = (tickets ?? []).filter((t) => t.branch === agent.branch && !CLOSED.includes(t.status) && !otherRepo(t.repo, agent.repo));
  return on.length === 1 ? found(on[0].key) : null;
}

// The one figure both pages show, from the collector's own ticket tags.
export function figureOf(activeAgents) {
  const byTicket = {}; let none = 0;
  for (const a of activeAgents) if (a.ticket) byTicket[a.ticket] = (byTicket[a.ticket] ?? 0) + 1; else none += 1;
  const agents = activeAgents.length, tickets = Object.keys(byTicket).length, many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return { agents, tickets, none, byTicket, text: `${many(agents, 'agent')} on ${many(tickets, 'ticket')}, ${none} with no ticket` };
}

// An agent's prompt as it may stand on a ticket: secrets and emails masked, home folders as ~, other paths kept.
// The mask is the chat panel's (one word goes, not the line); it also takes folders away, which a build prompt needs, so they
// step aside while it runs, each masked by itself.
const FOLDER = /https:\/\/[^\s"'`<>)]+|\/(?:home|Users|root)\/[^\s"'`)]*|(?<![\w./:-])(?:~|\/(?:tmp|var|etc|opt|mnt|srv))\/[^\s"'`)]*/g; // as in chat-read.mjs
const KEY_WORD = /\b((?!\w*(?:api|secret|access|private))\w*keys?)(["'`*]{0,3}:\s+)(?=["'`(]*([^\s"'`),;]+))/gi;
const LINE_END = /[:=](?=[ \t]*\n\s*(\S+))/g; // "Token:" and then a new line: that line is masked for itself
const madeUp = (w) => (w.length >= 6 && /\d/.test(w) && /[A-Za-z]/.test(w) && !STRONG_KEY.test(w)) || (w.length >= 16 && /[a-z]/.test(w) && /[A-Z]/.test(w)) || /\d{4,}/.test(w.replace(STRONG_KEY, ''));
const HIDDEN = /\[(?:hidden|secret|token|email)\]/;
export function maskPrompt(text, max = PROMPT_LIMIT) {
  if (blank(text)) return '';
  const aside = [], keep = (s) => `${aside.push(s) - 1}`;
  const plainText = text.replace(/[\p{Cf}]/gu, '') // marks that draw nothing or turn the text round
    .replace(FOLDER, (m) => (m.startsWith('https:') ? m : keep(redactText(redact(m)))))
    .replace(LINE_END, (m, value) => (madeUp(value) ? m : keep(m)))
    .replace(KEY_WORD, (m, word, sign, value) => (madeUp(value) ? m : keep(word) + sign)); // "Key: the pane" is a sentence
  const s = homeless(maskText(plainText).replace(/(\d+)/g, (m, n) => aside[n] ?? ''));
  const cut = s.length > max ? s.slice(0, max).replace(/[\ud800-\udbff]$/, '') : s;
  return blank(cut) ? '' : cut;
}

// A ticket somebody else than the auto-move took back stays there, until one of them moves it forward again. Read from the
// last move alone, since the auto-move makes none while it holds. A new agent on the ticket lifts it too: see decide.
const ORDER = ['inbox', 'ready', 'paused', 'building', 'review', 'waiting_owner', 'done'];
export function personHold(history, user = 'auto') {
  const last = (history ?? []).findLast((h) => h.action === 'moved'), { from, to } = last?.detail ?? {};
  return last && last.who !== user && ORDER.indexOf(to) < ORDER.indexOf(from) ? { who: last.who, at: last.at, from } : null;
}

// The plan agent with the longest prompt: a later round is often a few lines that only correct the first.
const planOf = (key, agents) => {
  const re = new RegExp(`^\\s*plan\\s+${key}\\b`, 'i');
  return agents.filter((a) => (re.test(a.name ?? '') || re.test(a.description ?? '')) && !blank(a.prompt)).sort((x, y) => y.prompt.length - x.prompt.length || newestFirst(x, y))[0] ?? null;
};

// The branch of the worktree a prompt names. The branch on the agent's own row is its session's folder, which many agents
// of many tickets share, so it is never used. worktrees: [{ path, branch, trunk }] of the configured projects.
// The path must follow a work word, and in its sentence no word that says it is only to look at.
const WORK_WORD = /\b(?:folder|worktree|work(?: only)? in)\b[^/~.]{0,40}$/i;
const ONLY_LOOK = /\b(?:read[- ]?only|reference|compared?|do not|don't|must not|never|copy|leave|avoid|ignore|keep out|look at|see)\b/i, BEFORE_ONLY = /\b(?:base|from)\b/i; // "Folder X (cut from base dev)" is the work folder
// After the path only a keep-out word counts: "Folder X, do not commit" is a normal order.
const KEEP_OUT = /\b(?:read[- ]?only|reference|(?:do not|don't) (?:edit|touch|change|write|use|work)|never (?:edit|touch|change|use)|must not be|not yours|belongs to|leave\b.{0,40}\balone)\b/i;
const SENTENCE_END = /[.;]\s|\n/, noPaths = (s) => s.replace(/[~\w.-]*\/[^\s"'`()<>,;]*/g, ' ');
const refuses = (s) => ONLY_LOOK.test(s) || BEFORE_ONLY.test(s);
// "Do not edit:" and then a list: the refusal holds for each item under it, up to the next line that is no item.
function listRefuses(textBefore) {
  const lines = textBefore.split('\n'), inList = (l) => !l.trim() || /^(?:\s|[-*\u2022]\s|\d{1,3}[.)]\s)/.test(l);
  for (let i = lines.length - 1; i > 0 && inList(lines[i]);) {
    i -= 1; if (/:\s*$/.test(lines[i]) && refuses(noPaths(lines[i].split(SENTENCE_END).at(-1)))) return true;
  }
  return false;
}
export function branchOf(prompt, worktrees) {
  const text = homeless(prompt ?? '').replace(/[\u2018\u2019]/g, "'"), at = new Map((worktrees ?? []).map((w) => [homeless(w.path), w]));
  for (const m of text.matchAll(/(?:~|(?<![\w.~-])\/)[^\s"'`()<>,;:|*]*/g)) {
    let dir = m[0].replace(/[.!?/]+$/, ''); while (dir.length > 1 && !at.has(dir)) dir = dir.slice(0, Math.max(0, dir.lastIndexOf('/')));
    const w = at.get(dir); if (!w) continue;
    const before = text.slice(0, m.index).split(SENTENCE_END).at(-1), after = text.slice(m.index).split(SENTENCE_END)[0].slice(m[0].length), lead = noPaths(before);
    if (WORK_WORD.test(before.slice(-60)) && !refuses(lead) && !KEEP_OUT.test(noPaths(after)) && !listRefuses(text.slice(0, m.index))) return ownBranch(w.branch) && !w.trunk && !NOT_OWN.test(w.branch) ? w.branch : null;
  }
  return null;
}

const lacking = (t, fill = {}) => ['agent', 'model', 'branch'].filter((k) => blank(t[k]) && !fill[k]);
const needs = (lacks) => `Needs ${lacks.map((k) => (k === 'agent' ? 'an agent' : `a ${k}`)).join(' and ')}`;

// What this round would do, from its arguments only. tickets: with their history where they may act; agents: the active
// ones, plus quiet parents and plan agents; worktrees: see branchOf; config: the store's, with the autoMove block; merged: rows or null.
export function decide({ tickets, agents: all, worktrees = null, merged, config, onAt, now }) {
  const agents = all.filter((a) => !skipped(a, config));
  const byId = new Map(agents.map((a) => [a.id, a])), work = new Map(), starts = [], merges = [], here = hereOf(config);
  for (const a of agents) { const k = strongTicket(a, byId, tickets, config); if (k) work.set(k, [...(work.get(k) ?? []), a]); }
  const user = config.autoMove?.user ?? 'auto';
  // New work ends a hold: an agent that says so itself, began after the ticket was taken back, under no agent that was on it
  // before, and with a name that was not on it before (the same agent started again is no new work).
  const isNew = (a, key, before, names) => {
    if (![a.name, here(a) ? a.description : null].some((s) => STARTS.exec(s ?? '')?.[0].toUpperCase().endsWith(key)) || before.has(a.id) || names.has(nameOf(a))) return false;
    const seen = new Set(); for (let p = byId.get(a.parent); p && !seen.has(p.id); p = byId.get(p.parent)) { if (before.has(p.id)) return false; seen.add(p.id); }
    return true;
  };
  const holdOf = (t) => {
    const h = personHold(t.history, user); if (!h) return null;
    const on = [...new Set([...(work.get(t.key) ?? []), ...agents.filter((a) => a.ticket === t.key)])], old = on.filter((a) => !(a.started > timeOf(h.at)));
    const before = new Set(old.map((a) => a.id)), names = new Set(old.map(nameOf));
    return on.some((a) => isNew(a, t.key, before, names)) ? null : h;
  };
  const taken = new Map(); for (const t of tickets) if (ownBranch(t.branch) && !CLOSED.includes(t.status) && !taken.has(t.branch)) taken.set(t.branch, t.key);
  const action = (t, kind) => ({ key: t.key, kind, from: t.status, steps: [...PATHS[t.status]], fill: {}, repeat: null, promptFrom: null, refuse: null, hold: holdOf(t) });

  for (const t of tickets) {
    if (!Object.hasOwn(MOVES, t.status) || !START_FROM.includes(t.status)) continue;
    const mine = (work.get(t.key) ?? []).filter((a) => a.state === 'active').sort(newestFirst); if (!mine.length) continue;
    const act = action(t, 'start'); starts.push([mine.at(-1).started ?? 0, act]);
    if (act.hold) continue;
    // A field anybody else ever edited is theirs, even when it is blank now (the same test as the store's autofill).
    const edited = new Set((t.history ?? []).filter((h) => h.action === 'updated' && h.who !== user)
      .flatMap((h) => [...Object.keys(h.detail ?? {}), ...(Array.isArray(h.detail?.fields) ? h.detail.fields : [])]));
    const lead = mine.find((a) => /^\s*build\b/i.test(a.name ?? '')) ?? mine[0], plan = blank(t.prompt) ? planOf(t.key, agents) : null;
    // The lead agent's worktree, else the one the others on this ticket agree on.
    const works = [...new Set(mine.filter(here).map((a) => branchOf(a.prompt, worktrees)).filter(Boolean))], branch = (here(lead) && branchOf(lead.prompt, worktrees)) || (works.length === 1 ? works[0] : null);
    const holder = taken.get(branch), offer = { agent: lead.name, model: lead.model, branch: !holder || holder === t.key ? branch : null, prompt: plan && maskPrompt(plan.prompt) };
    for (const k of FILLED) if (blank(t[k]) && !blank(offer[k]) && !edited.has(k)) act.fill[k] = offer[k];
    if (act.fill.branch) taken.set(act.fill.branch, t.key);
    if (act.fill.prompt) act.promptFrom = { agent: plan.name ?? plan.id, at: new Date(now).toISOString(), by: user, ...(HIDDEN.test(act.fill.prompt) ? { hidden: true } : {}) };
    if (t.status !== 'inbox') continue;
    if (t.fields?.repeatCheck == null && !edited.has('repeatCheck')) act.repeat = { clear: true, threshold: config.autoMove?.repeatAt ?? REPEAT_AT };
    if (blank(t.prompt) && !act.fill.prompt) act.refuse = { code: 'no_prompt', reason: 'Needs a prompt' };
  }

  const waiting = merged && Number.isFinite(onAt) ? tickets.filter((t) => MERGE_FROM.includes(t.status) && ownBranch(t.branch)) : [];
  for (const t of waiting) {
    const since = Math.max(onAt, ...(t.history ?? []).filter((h) => h.action === 'moved' && h.detail?.to === 'building').map((h) => timeOf(h.at)));
    const rows = merged.filter((r) => r.branch === t.branch && r.repoBase && r.base === r.repoBase && !otherRepo(t.repo, r.repo) && timeOf(r.mergedAt) > since);
    if (!rows.length) continue;
    const act = action(t, 'merge'); merges.push(act);
    const twin = waiting.find((x) => x.key !== t.key && x.branch === t.branch && rows.some((r) => !otherRepo(x.repo, r.repo)));
    if (twin && !act.hold) act.refuse = { code: 'shared_branch', reason: `Branch shared with ${twin.key}`, like: twin.key };
  }
  return [...starts.sort((x, y) => x[0] - y[0]).map((x) => x[1]), ...merges];
}

const number = (v) => typeof v === 'number' && Number.isFinite(v), positive = (v) => number(v) && v > 0;
const CHECKS = { mode: (v) => ['off', 'report', 'on'].includes(v), user: (v) => !blank(v), since: (v) => Number.isFinite(timeOf(v)), maxPerRound: positive, budgetMs: positive, mergeLookMs: positive,
  repeatAt: (v) => number(v) && v >= 0.3 && v <= 1, skipRepos: (v) => Array.isArray(v) && v.every((x) => plain(x) && typeof x === 'string') };
const badValue = (c) => { const k = Object.keys(CHECKS).find((x) => c[x] != null && !CHECKS[x](c[x])); return k ? `autoMove.${k} is not a value it takes` : null; };

// Reads the config file again when its time or size changed: { mode, skipRepos }, or null when nothing changed. Throws when
// the file is missing or broken. defaults: the autoMove block of the example file.
export function configReader(file, defaults = {}) {
  let seen = null;
  return () => {
    let st; try { st = statSync(file); } catch (e) { seen = null; throw e; }
    const mark = `${st.mtimeMs}:${st.size}:${st.ino}`; if (mark === seen) return null;
    seen = null; const block = JSON.parse(readFileSync(file, 'utf8'))?.autoMove ?? {}; seen = mark; // a failed read is tried again next round
    return { mode: block.mode ?? defaults.mode ?? 'off', skipRepos: block.skipRepos ?? defaults.skipRepos ?? [] };
  };
}

// config: the autoMove block (mode, user, since, maxPerRound, budgetMs). listActive(): the active agents; listAll({ ticket }):
// one ticket's agents of any state; worktrees() and merged(): the Branches reader's worktrees and merged rows, or null; state: { get(key), set(key, value) }.
// reload: configReader(...), or nothing; its answer replaces mode and skipRepos before a round.
export function openAutoMove({ store, config = {}, listActive, listAll = () => [], worktrees = null, merged = null, state = null, reload = null, now = Date.now, log = console.error }) {
  const said = new Set(), user = config.user ?? 'auto', repeatAt = config.repeatAt ?? REPEAT_AT, openedAt = now();
  const rules = { ...store.config, autoMove: { user, repeatAt, skipRepos: [] } };
  const say = (e) => { const m = `auto-move: ${e?.message ?? e}`; if (!said.has(m)) { said.add(m); log(m); } };
  const maxPerRound = config.maxPerRound ?? 20, budgetMs = config.budgetMs ?? 2000;
  let mode = 'off', last = null, list = [], left = new Set(), onAt = null;
  function setMode(next) {
    const c = { ...config, ...next }; mode = c.mode ?? 'off'; if (mode === 'off') return;
    const bad = badValue(c) ?? (rules.users?.includes(user) && rules.agents?.includes(user) ? null : `"${user}" is not in users and agents`);
    if (bad) { say(`${bad}, so the mode is off`); mode = 'off'; } else rules.autoMove.skipRepos = c.skipRepos ?? [];
  }
  function reread() {
    if (reload) try { const next = reload(); if (next) setMode(next); } catch (e) { say(`the config file is not readable, so the mode is off (${e?.code ?? e?.name ?? 'error'})`); mode = 'off'; }
  }
  setMode({});
  try {
    const since = config.since == null ? NaN : timeOf(config.since), kept = state?.get('onAt');
    onAt = Number.isFinite(since) ? since : Number.isFinite(kept) ? kept : null;
  } catch (e) { say(e); }

  const refusal = (e, lacks) => { if (!(e instanceof DeskError)) throw e; return { code: e.code, reason: e.code === 'not_assigned' && lacks.length ? needs(lacks) : e.reason }; };
  // similar() reads every ticket, so its answer is kept until a name, the owner words, a link or a duplicate mark changes on the board.
  const linksOf = (t) => ['related', 'replaces', 'relatedTo'].map((k) => t.fields?.[k]).filter((v) => v != null); // relatedTo: the ticket form's field
  const names = (t, key) => new RegExp(`\\b${key}\\b`, 'i').test(JSON.stringify(linksOf(t)));
  let words = '', hits = new Map(), byKey = new Map();
  const freshWords = (tickets) => { byKey = new Map(tickets.map((t) => [t.key, t])); const w = JSON.stringify(tickets.map((t) => [t.key, t.name, t.ownerWords, t.status === 'duplicate', linksOf(t)])); if (w !== words) { words = w; hits = new Map(); } };
  // Tickets split from one message share the owner words, so only their names can tell a repeat.
  const repeats = (t, x) => !x || (!names(t, x.key) && !names(x, t.key) && (alike(t.ownerWords, x.ownerWords) < SAME_WORDS || alike(t.name, x.name) >= repeatAt));
  const likeOf = (t) => {
    // Two tickets where one names the other were already compared by somebody: that is no missing check.
    if (!hits.has(t.key)) hits.set(t.key, store.similar(`${t.name} ${t.ownerWords ?? ''}`, t.key, repeatAt).find((h) => repeats(t, byKey.get(h.key))) ?? null);
    const hit = hits.get(t.key); return hit ? { code: 'no_repeat_check', reason: `Repeat check missing: like ${hit.key}`, like: hit.key } : null;
  };

  // The tickets, agents and merges this round is about; a ticket's history is read only when it may act.
  function look() {
    const active = listActive(), tickets = store.list(), byKey = new Map(tickets.map((t, i) => [t.key, i])), byId = new Map(active.map((a) => [a.id, a])), asked = new Set();
    const more = (key) => { if (!key || asked.has(key)) return; asked.add(key); for (const a of listAll({ ticket: key })) if (!byId.has(a.id)) byId.set(a.id, a); };
    // A build agent that waits for its helper is quiet: its row is fetched, so the helper still counts for its ticket.
    for (const a of active) if (a.parent && !byId.has(a.parent) && START_FROM.includes(tickets[byKey.get(a.ticket)]?.status)) more(a.ticket);
    const may = new Set();
    for (const a of active) { if (skipped(a, rules)) continue; const k = strongTicket(a, byId, tickets, rules), t = tickets[byKey.get(k)]; if (t && START_FROM.includes(t.status)) { may.add(k); if (blank(t.prompt)) more(k); } }
    let dirs = null; if (worktrees && may.size) try { dirs = worktrees(); } catch (e) { say(e); }
    let rows = null; const waiting = tickets.filter((t) => MERGE_FROM.includes(t.status) && ownBranch(t.branch));
    if (merged && waiting.length) try { rows = merged(); } catch (e) { say(e); }
    if (rows) { const on = new Set(rows.map((r) => r.branch)); for (const t of waiting) if (on.has(t.branch)) may.add(t.key); }
    // For a ticket that was taken back, its quiet agents are asked too: one that began later lifts the hold.
    for (const k of may) try { const t = store.get(k); tickets[byKey.get(k)] = t; if (personHold(t.history, user)) more(k); } catch (e) { say(e); }
    return { tickets, agents: [...byId.values()], worktrees: dirs, merged: rows };
  }

  // One ticket for real. Returns 'moved', 'refused' or 'held', and whether anything was written.
  function act(a, t) {
    const mark = (m, to) => store.autoNote(a.key, { ...m, to }, user);
    if (a.hold) return { result: 'held', wrote: mark({ code: 'person_hold', reason: `Moved back by ${a.hold.who}` }, a.steps[0]) };
    let wrote = false, to = a.steps[0];
    try {
      const patch = {}, fields = {};
      if (a.repeat) {
        const like = likeOf(t); if (like) return { result: 'refused', wrote: mark(like, to) };
        Object.assign(fields, { repeatCheck: 'clear', repeatCheckBy: { by: user, at: new Date(now()).toISOString(), threshold: a.repeat.threshold } });
      }
      if (!a.refuse) { Object.assign(patch, a.fill); if (a.promptFrom) fields.promptFrom = a.promptFrom; }
      if (Object.keys(fields).length) patch.fields = fields;
      if (Object.keys(patch).length) { store.update(a.key, patch, user); wrote = true; }
      if (a.refuse) return { result: 'refused', wrote: mark(a.refuse, to) || wrote };
      const note = ['auto-move', ...(a.promptFrom ? [`prompt from ${a.promptFrom.agent}`] : []), ...(a.promptFrom?.hidden ? ['text hidden'] : [])].join('; ');
      for (to of a.steps) { store.move(a.key, to, user, { note }); wrote = true; }
    } catch (e) { return { result: 'refused', wrote: mark(refusal(e, lacking(t, a.fill)), to) || wrote }; }
    store.autoNote(a.key, null, user);
    return { result: 'moved', wrote };
  }

  // The same questions, read-only: the repeat check, then the store's own answer for the next step.
  function preview(a, t) {
    const { prompt, ...fill } = a.fill, row = { key: a.key, name: t.name, kind: a.kind, from: a.from, steps: a.steps, fill: { ...fill, ...(prompt ? { promptChars: prompt.length } : {}) }, promptFrom: a.promptFrom?.agent ?? null, ...(a.promptFrom?.hidden ? { textHidden: true } : {}) };
    if (a.hold) return { ...row, result: 'hold', code: 'person_hold', reason: `Moved back by ${a.hold.who}` };
    const lacks = a.kind === 'start' ? lacking(t, a.fill) : [];
    let no = (a.repeat && likeOf(t)) || a.refuse;
    if (!no) {
      const next = store.movesFor(a.key, user)[a.steps[0]];
      const ours = (next.code === 'no_repeat_check' && a.repeat) || (next.code === 'no_prompt' && a.fill.prompt) || (next.code === 'not_assigned' && !lacks.length); // this round writes what is missing
      if (!next.ok && !ours) no = { code: next.code, reason: next.code === 'not_assigned' ? needs(lacks) : next.reason };
    }
    if (!no && lacks.length) no = { code: 'not_assigned', reason: needs(lacks), reaches: 'ready' }; // an inbox ticket gets to Ready and stops there
    return { ...row, result: no ? 'refuse' : 'move', ...(no ?? {}), ...(lacks.length ? { lacks } : {}) };
  }

  // A mark goes when the ticket has left the status it was refused in, never because the agent went quiet.
  function sweep(tickets) {
    for (const t of tickets) {
      const m = t.fields?.autoMove; if (!m) continue;
      const stays = (m.to === 'review' ? ['building'] : m.to === 'waiting_owner' ? ['review'] : START_FROM).includes(t.status);
      if (!stays) try { store.autoNote(t.key, null, user); } catch (e) { say(e); }
    }
  }

  function round() {
    const t0 = now(), began = performance.now(), out = { planned: 0, moved: 0, refused: 0, held: 0, ms: 0 };
    reread(); if (mode === 'off') { list = []; return out; }
    try {
      if (onAt === null && mode === 'on') { onAt = t0; state?.set('onAt', t0); } // the first round with the mode on: older merges are not acted on
      const seen = look(), rows = [];
      freshWords(seen.tickets); if (mode === 'on') sweep(seen.tickets);
      const todo = decide({ ...seen, config: rules, onAt: onAt ?? openedAt, now: t0 }).sort((x, y) => Number(left.has(y.key)) - Number(left.has(x.key))); // those the last round left go first
      out.planned = todo.length; left = new Set(todo.map((a) => a.key));
      let writes = 0; // only a ticket that was written to counts for maxPerRound, so old refusals never hold up a new ticket
      for (const a of todo) {
        if (writes >= maxPerRound || now() - t0 > budgetMs) break;
        left.delete(a.key);
        try {
          if (mode === 'report') { const r = preview(a, byKey.get(a.key)); rows.push(r); if (r.result !== 'move') out[r.result === 'hold' ? 'held' : 'refused'] += 1; continue; }
          const { result, wrote } = act(a, byKey.get(a.key));
          out[result] += 1; if (wrote) writes += 1;
          rows.push({ key: a.key, name: byKey.get(a.key).name, kind: a.kind, from: a.from, steps: a.steps, result: { moved: 'move', refused: 'refuse', held: 'hold' }[result], promptFrom: a.promptFrom?.agent ?? null, ...(a.promptFrom?.hidden ? { textHidden: true } : {}) });
        } catch (e) { say(e); writes += 1; }
      }
      list = rows;
    } catch (e) { say(e); out.error = String(e?.message ?? e).slice(0, 200); }
    out.ms = Math.round(performance.now() - began); last = { ...out, at: t0 };
    return out;
  }
  return { round, status: () => ({ mode, onAt, ...(mode === 'report' && onAt === null ? { previewFrom: openedAt } : {}), last }), report: () => list };
}
