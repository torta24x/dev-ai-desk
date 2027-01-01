// Helper of MOD-T50 to T55 (T-0425): a made-up home with two saved accounts, stand-ins for the sessions and the system module, and the
// server of the desk over the parts of the registry. No real account, no real sign-in command, no call to the outside.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskServer, accountsOrWords, limitsFromConfig, usageFromConfig } from '../../src/server.mjs';
import { siteOf } from '../../src/connectors-contract.mjs';
import { openStore } from '../../src/store.mjs';
import { fakeCtx, fakeExec } from '../mod-kit.mjs';

export const TODAY = { accountsOrWords, limitsFromConfig, usageFromConfig };
export const until = async (what, fn) => { const end = Date.now() + 20_000; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited for: ${what}`); await new Promise((r) => setTimeout(r, 20)); } };

// A sign-in command that writes its pid, gives a link and waits. slow = it gives no link.
export function command(dir, { slow = false } = {}) {
  const file = join(dir, 'sign-in.sh'); mkdirSync(dir, { recursive: true });
  writeFileSync(file, `echo $$ >> '${dir}/pids'\n${slow ? '' : "echo 'open https://sign-in.example/x'\n"}exec sleep 120\n`); chmodSync(file, 0o700);
  return ['sh', file];
}
export const pids = (dir) => { try { return readFileSync(join(dir, 'pids'), 'utf8').split('\n').filter(Boolean).map(Number); } catch { return []; } };
export const lives = (pid) => { try { process.kill(pid, 0); return !/\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
export const loginFolders = () => readdirSync(tmpdir()).filter((n) => n.startsWith('desk-login-'));

// The base of the ctx, with the folders there. config: what the config.json of this desk says.
export function world({ config = {}, exec = fakeExec(), more = {} } = {}) {
  const base = fakeCtx({ config, exec, today: TODAY, ...more }); mkdirSync(base.dataDir, { recursive: true }); mkdirSync(base.home, { recursive: true });
  base.site = siteOf(config, { home: base.home }); mkdirSync(base.site.sessionsDir, { recursive: true }); mkdirSync(base.site.projectsDir, { recursive: true }); mkdirSync(base.site.accountsDir, { recursive: true, mode: 0o700 });
  for (const n of ['alpha', 'beta']) writeFileSync(join(base.site.accountsDir, `${n}.json`), '{}', { mode: 0o600 });
  return base;
}
const plain = (kind, part = null) => ({ kind, label: kind, byDefault: 'on', test: () => ({ ok: true }), start: () => ({ stop() {}, status: () => ({ ok: true }), part }) });
export const sessions = (part) => plain('sessions', part), system = (part) => plain('system', part);

// The desk over the parts of now -> call(method, path, body) as the owner at the local address.
export async function serve(t, mods, { held = () => null, config = {} } = {}) {
  const store = openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, ...config });
  const server = createDeskServer(store, { ...mods.parts(), held }); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return async (method, path, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'x-desk-user': 'owner1', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, ...(await r.json()) }; };
}
export const there = existsSync;
