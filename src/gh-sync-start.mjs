// T-0406 (2026-12-31): the switch of the GitHub board sync: its checked config, its clock and the answer of GET /api/gh-sync.
// Off unless config.githubSync.enabled is true. A bad value stops the start: the message names the key, never the value.
import { isAbsolute, join } from 'node:path';
import { openGhClient } from './gh-client.mjs';
import { openGhSync } from './gh-sync.mjs';
import { DeskError } from './store.mjs';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
export function ghSyncConfig(config, home = process.env.HOME) {
  const c = config?.githubSync; if (c?.enabled !== true) return null; const bad = (key, what) => { throw new Error(`config key githubSync.${key} must ${what}`); };
  const whole = (key, usual, min, max) => { const v = c[key] ?? usual; if (!Number.isInteger(v) || v < min || v > max) bad(key, `be a whole number from ${min} to ${max}`); return v; };
  if (!['read', 'write'].includes(c.mode)) bad('mode', 'be read or write'); if (typeof c.board !== 'string' || !/^[\w .-]{1,60}$/.test(c.board)) bad('board', 'be a title of 1 to 60 letters');
  const dirOf = (d) => (d == null ? null : typeof d === 'string' && d.startsWith('~/') ? join(home, d.slice(2)) : typeof d === 'string' && isAbsolute(d) ? d : bad('accounts', 'have dir as a full path or a ~ path'));
  if (!Array.isArray(c.accounts) || !c.accounts.length || !c.accounts.every((a) => LOGIN.test(a?.login ?? ''))) bad('accounts', 'be a list of { login, dir }');
  if (!Array.isArray(c.repos) || !c.repos.every((r) => typeof r === 'string' && REPO.test(r))) bad('repos', 'be a list of owner/name'); if (c.notRepos !== undefined && (!Array.isArray(c.notRepos) || !c.notRepos.every((r) => typeof r === 'string' && REPO.test(r)))) bad('notRepos', 'be a list of owner/name'); if (!Number.isFinite(Date.parse(c.newAfter ?? ''))) bad('newAfter', 'be a date');
  const noRepo = c.noRepo ?? 'skip'; if (!['skip', 'draft'].includes(noRepo)) bad('noRepo', 'be skip or draft');
  return { mode: c.mode, noRepo, board: c.board, accounts: c.accounts.map((a) => ({ login: a.login, dir: dirOf(a.dir) })), repos: [...c.repos], notRepos: [...(c.notRepos ?? [])], newAfter: c.newAfter, user: c.user ?? 'manager', pollMs: whole('pollSeconds', 60, 30, 3600) * 1000, perHour: whole('perHour', 400, 1, 480) };
}
// One round, then a rest of ms, then the next: never two at once.
export function beat(sync, ms) { let on = true, t = null; const next = () => { if (on) { t = setTimeout(async () => { try { await sync.round(); } catch { /* the round says its own faults */ } next(); }, ms); t.unref?.(); } }; next(); return () => { on = false; clearTimeout(t); }; }
// 2027-01-01 (T-0425): stop() ends the beat and waits for the round in flight. A call to GitHub that is not back after graceMs is ended:
// what it may have done there is found again by the next round, as after any cut.
export function startGhSync({ config, store, file, home, graceMs = 3000 }) {
  const c = ghSyncConfig(config, home); if (!c) return null; const cut = new AbortController();
  const sync = openGhSync({ store, file, config: c, clients: c.accounts.map((a) => openGhClient({ ...a, signal: cut.signal })) }), still = beat(sync, c.pollMs);
  return { ...sync, stop: async () => { still(); const t = setTimeout(() => cut.abort(), graceMs); try { await sync.stop(); } finally { clearTimeout(t); } } };
}
export function ghSyncAnswer(sync, { isOwner }) { if (!isOwner) throw new DeskError('owner_only', 'only an owner reads the GitHub sync'); return sync ? sync.status() : { off: true }; }
