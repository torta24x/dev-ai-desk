// T-0214 fixture for BMV-T1..T16: a real ticket store on a temp SQLite file, the collector's own agent table and its own
// listAgents, and openAutoMove over them. Only the clock, the list of merged pull requests and the log are made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../../../src/store.mjs';
import { listAgents } from '../../../src/collector.mjs';

export const MIN = 60_000, H = 60 * MIN;
export const AUTO = { mode: 'on', user: 'auto', since: null, maxPerRound: 20, budgetMs: 2000, mergeLookMs: 600_000, repeatAt: 0.6, skipRepos: [] };
export const CONFIG = { users: ['pat', 'manager', 'auto'], owners: ['pat'], agents: ['manager', 'auto'], maxBuilding: 8, similarAt: 0.5, models: {} };
export const PROOF = { checks: 'tests: 12 pass', review: 'read by a second agent', commits: ['abc1234 the change'], snippet: 'one line of the change' };
// Two of these never look like a repeat of each other: no word is shared.
const WORDS = ['anchor bridge canyon', 'dolphin ember falcon', 'glacier harbor island', 'jungle kettle lantern', 'meadow nectar orchid', 'pebble quartz ribbon', 'saddle timber umbrella', 'velvet walnut xylophone'];

// The module is loaded late, so a missing file fails each test by name and not the whole run.
export const load = () => import('../../../src/auto-move.mjs');

export function tempDir(t) { const d = mkdtempSync(join(tmpdir(), 'bmv-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; }

// One agent row as the collector writes it. machine null = this machine.
export function addAgent(db, a) {
  listAgents(db); // makes the tables
  // The ticket column as the collector fills it when the test names none: a key in the name, the branch or the description.
  const tag = [a.name, a.machine ? null : a.branch, a.machine ? null : a.description].map((s) => /\bT-(\d{4,})\b/i.exec(s ?? '')?.[1]).find(Boolean);
  const r = { id: a.name.replace(/[^A-Za-z0-9]+/g, '-'), session: 's1', parent: null, kind: 'helper', description: null, ticket: tag ? `T-${tag}` : null, model: 'claude-sonnet-5-5', state: 'active', prompt: null, branch: null,
    cwd: null, repo: null, machine: null, started: Date.now() - 10 * MIN, last: Date.now(), ...a };
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, branch, cwd, repo, machine, started, last, seen_at, files, tokens, by_model)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'[]','{}','{}')`).run(r.id, r.session, r.parent, r.kind, r.name, r.description, r.ticket, r.model, r.state, r.prompt, r.branch, r.cwd, r.repo, r.machine, r.started, r.last, r.last);
  return r.id;
}

export async function rig(t, { config = {}, auto = {}, merged = null, now, log, wrap = (s) => s, flowDb = null, lists = {} } = {}) {
  const dir = tempDir(t); const cfg = { ...CONFIG, ...config, autoMove: { ...AUTO, ...auto } };
  const raw = openStore(join(dir, 'desk.sqlite'), cfg); t.after(() => { try { raw.close(); } catch { /* closed by the test */ } });
  const db = flowDb ?? new DatabaseSync(':memory:'); const said = [], trees = []; let n = 0; const memory = {};
  const state = { get: (k) => memory[k], set: (k, v) => { memory[k] = v; } };
  const g = { dir, cfg, store: raw, db, said, memory, state, merged: merged ? [...merged] : null };
  // An agent with a branch: its order names a worktree of that branch, as real orders do. The branch on its row is only the
  // branch of its session's folder; rowBranch sets that one alone.
  g.agent = (name, { rowBranch, ...more } = {}) => {
    if (more.branch && !trees.some((w) => w.branch === more.branch)) trees.push({ repo: 'alpha', path: `/trees/${more.branch.replace(/[^A-Za-z0-9]+/g, '-')}`, branch: more.branch, trunk: ['dev', 'main'].includes(more.branch) });
    const at = more.branch && trees.find((w) => w.branch === more.branch).path;
    return addAgent(db, { name, ...more, branch: rowBranch ?? more.branch ?? null, ...(at ? { prompt: `${more.prompt ? more.prompt + '\n' : ''}Folder ${at}` } : {}) });
  };
  g.trees = trees;
  g.setAgent = (id, state) => db.prepare('UPDATE flow_agent SET state = ? WHERE id = ?').run(state, id);
  // A ticket in the inbox with words of its own; repeat check clear and a prompt unless told otherwise.
  g.ticket = (more = {}, fields = { repeatCheck: 'clear' }) => {
    const words = WORDS[n++ % WORDS.length] + (n > WORDS.length ? ` number${n}` : '');
    return raw.createTicket({ version: 'V', category: 'C', feature: 'F', name: words, ownerWords: words, prompt: `Do ${words}`, repo: 'alpha', fields, ...more }, 'pat').key;
  };
  // A ticket moved by the manager to a later column, by the real rules.
  g.at = (to, more = {}, fields = {}) => {
    const key = g.ticket({}, { repeatCheck: 'clear', ...fields }); raw.update(key, { agent: 'hand', model: 'sonnet', branch: `work/${key.toLowerCase()}`, ...more }, 'manager');
    for (const s of { ready: ['ready'], building: ['ready', 'building'], review: ['ready', 'building', 'review'], waiting_owner: ['ready', 'building', 'review', 'waiting_owner'], done: ['ready', 'building', 'review', 'waiting_owner', 'done'] }[to]) {
      if (s === 'waiting_owner') raw.update(key, { fields: PROOF }, 'manager'); if (s === 'done') raw.update(key, { finalBranch: 'dev' }, 'pat'); raw.move(key, s, s === 'done' ? 'pat' : 'manager');
    }
    return key;
  };
  g.pr = (branch, more = {}) => ({ repo: 'alpha', branch, head: 'a'.repeat(40), base: 'dev', repoBase: 'dev', number: 7, mergedAt: Date.now() + 1000, ...more });
  const store = wrap(raw); const M = await load();
  // As a new process of the desk: the same database and the same kept state.
  g.open = (over = {}) => M.openAutoMove({ store, config: cfg.autoMove, listActive: lists.active ?? (() => listAgents(db, { state: 'active', config: cfg })),
    listAll: lists.all ?? ((q = {}) => listAgents(db, { ...(typeof q === 'string' ? { ticket: q } : q), state: 'all', config: cfg })),
    worktrees: () => trees, merged: g.merged ? () => g.merged : null, state, log: log ?? ((m) => said.push(String(m))), ...(now ? { now } : {}), ...over });
  g.auto = g.open(); g.round = () => g.auto.round();
  g.get = (key) => raw.get(key); g.status = (key) => raw.get(key).status; g.mark = (key) => raw.get(key).fields.autoMove ?? null;
  g.moves = (key, who = 'auto') => raw.get(key).history.filter((h) => h.action === 'moved' && (!who || h.who === who)).map((h) => `${h.detail.from}>${h.detail.to}`);
  g.refusals = (key) => raw.get(key).history.filter((h) => h.action === 'auto_refused');
  g.still = (key, status, code) => { const x = raw.get(key); assert.equal(x.status, status); assert.deepEqual(g.moves(key), [], 'auto moved nothing'); assert.equal(x.fields.autoMove?.code ?? null, code ?? null, 'the mark'); return x; };
  return g;
}

// A page or an API answer needs a server: the real one, on a free port of this machine, with the agents of `db`.
export async function serve(t, server) { await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`; }
