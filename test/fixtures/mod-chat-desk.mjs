// The made-up desk of the chat and prompts module tests (T-0425, MOD-T60 to T65): a store, passcodes, a stand-in for the modules
// that chat leans on (sessions, repos), and the shipped example config. Nothing here reads a real home or a real tmux.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openPasscodes } from '../../src/auth.mjs';
import { openStore } from '../../src/store.mjs';
import { fakeCtx, fakeExec } from '../mod-kit.mjs';
import { SCREENS } from './fake-pane.mjs';

// No call of a test may find the tmux server of this machine, also one that forgets its own socket.
delete process.env.TMUX; delete process.env.TMUX_PANE;
export const EXAMPLE = () => JSON.parse(readFileSync(new URL('../../config.example.json', import.meta.url), 'utf8'));
export const PASS = (u) => `pass for ${u} 1234`, ROW = '1'.repeat(16), WINDOW = 'desk-pane-1';
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 20_000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms} ms for: ${what}`); await nap(10); } }
// A door that a test opens: a call that waits at it is "in flight".
export function door() { let open; const p = new Promise((r) => { open = r; }); return { p, open }; }

const plain = (kind, part) => ({ kind, label: kind, byDefault: 'on', test: async () => ({ ok: true }), start: async () => ({ stop: async () => {}, status: () => ({ ok: true }), part }) });
export const sessionsDef = () => plain('sessions', {});
export const view = (key = 'T-0001') => ({ enabled: true, repos: [{ name: 'open-one', private: false, rows: [{ id: ROW, branch: 'work/a', ticket: { key }, machines: [], cells: {} }] }] });
export const reposDef = (branches = { enabled: true, view: () => view(), watch: async () => view(), shotSource: () => null }) => plain('repos', { branchesHold: { now: () => ({ branches }) }, reopen: async () => {} });

// capture, look: what the made-up tmux does at a look at the screen and at a look at the mode (a function may wait at a door)
export function promptExec({ capture = null, look = null } = {}) {
  return fakeExec([[/capture-pane/, async (...a) => { await capture?.(...a); return { stdout: SCREENS.idle }; }], [/display-message/, async (...a) => { await look?.(...a); return { stdout: '0|0|0\n' }; }], [/^tmux -V/, { stdout: 'tmux 3.0a\n' }]]);
}
export const KEYS = /^tmux (?:send-keys|paste-buffer)/;

export function chatBase(t, { config = {}, prompt = {}, chat = null, exec = promptExec(), ...more } = {}) {
  const base = fakeCtx({ example: EXAMPLE(), exec, ...more }), d = base.root; mkdirSync(base.dataDir, { recursive: true }); mkdirSync(base.home, { recursive: true });
  base.config = { users: ['owner1', 'viewer1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {},
    prompt: { enabled: true, deliverMs: 20, targets: { manager: WINDOW }, ...prompt }, ...(chat ? { chat: { enabled: true, deliverMs: 500, settleMs: 200, lockDir: join(d, 'locks'), ...chat }, branches: { enabled: true, repos: [{ name: 'open-one', dir: join(d, 'open') }] } } : {}), ...config };
  mkdirSync(join(d, 'open')); mkdirSync(join(d, 'locks')); base.store = openStore(base.dbFile, base.config); base.passcodes = openPasscodes(join(base.dataDir, 'passcodes.json')); base.passcodes.set('owner1', PASS('owner1'));
  base.flowDb = new DatabaseSync(base.dbFile, { timeout: 5000 });
  base.flowDb.exec('CREATE TABLE IF NOT EXISTS flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT, ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT, files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, repo TEXT, machine TEXT, prompt_full INTEGER)');
  base.site = { projectsDir: join(base.home, '.claude/projects'), sessionsDir: join(base.home, '.claude/sessions'), ...base.site }; for (const p of Object.values(base.site)) mkdirSync(p, { recursive: true });
  base.proof = (tmux) => writeFileSync(join(base.dataDir, 'chat-paste-proof.json'), JSON.stringify({ ok: true, mode: 'claude', tmux, claudeVersion: '2.1.329', at: 'x', cases: {} }));
  base.sql = (q, ...a) => { const db = new DatabaseSync(base.dbFile); try { return db.prepare(q).all(...a).map((r) => ({ ...r })); } finally { db.close(); } };
  base.states = () => base.sql('SELECT state FROM prompt_messages ORDER BY thread, n').map((r) => r.state);
  t.after(() => { base.flowDb.close(); base.store.close(); });
  return base;
}
export const sendPrompt = (mods, text = 'a made-up ask') => mods.part('chat').prompts.route({ method: 'POST', path: '/api/prompts', who: 'owner1', publicMode: false, headers: {}, body: { target: 'manager', text, passcode: PASS('owner1') } });
