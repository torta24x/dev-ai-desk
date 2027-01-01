// Helper of MOD-T30 to MOD-T35 (T-0425 W2), not a test: programs on PATH that stand in for gh and docker, a repos module of the test, one way to ask the desk.
// leftAfter of mod-kit counts no execFile child (Node starts those through its own spawn), so each stand-in writes its process number down and the test looks.
import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { siteOf } from '../src/connectors-contract.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { fakeCtx } from './mod-kit.mjs';

export const until = async (what, ok, ms = 20_000) => { const end = Date.now() + ms; while (!(await ok())) { if (Date.now() > end) throw new Error(`never came: ${what}`); await new Promise((r) => setTimeout(r, 20)); } };
const lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// A program in <dir>/bin. body: the lines of a Node script; say(text) keeps a line of the call, hang() never ends. Gives { file, calls, alive }.
export function program(dir, name, body) {
  const bin = join(dir, 'bin'), log = join(dir, `${name}-calls`), file = join(bin, name); mkdirSync(bin, { recursive: true }); mkdirSync(log, { recursive: true });
  // Through sh: Node itself acts on --env-file wherever it stands among the arguments, and docker gets that one.
  writeFileSync(join(log, 'body.cjs'), `const fs = require('node:fs'), args = process.env.STAND_IN_ARGS.split('\\x1f').slice(0, -1);
const hang = () => { setInterval(() => {}, 1000); };
fs.writeFileSync(${JSON.stringify(log)} + '/' + process.pid + '.tmp', JSON.stringify({ pid: process.pid, args })); fs.renameSync(${JSON.stringify(log)} + '/' + process.pid + '.tmp', ${JSON.stringify(log)} + '/' + process.pid + '.json');
${body}
`);
  writeFileSync(file, `#!/bin/sh
STAND_IN_ARGS="$(printf '%s\\037' "$@")" exec '${process.execPath}' '${join(log, 'body.cjs')}'
`); chmodSync(file, 0o755);
  const calls = () => readdirSync(log).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(log, f), 'utf8')));
  return { file, calls, alive: () => calls().filter((c) => lives(c.pid)) };
}
export function onPath(t, dir) { const was = process.env.PATH; process.env.PATH = `${join(dir, 'bin')}:${was}`; t.after(() => { process.env.PATH = was; }); }
export function withEnv(t, name, value) {
  const was = process.env[name]; if (value === undefined) delete process.env[name]; else process.env[name] = value;
  t.after(() => { if (was === undefined) delete process.env[name]; else process.env[name] = was; });
}

// The repos module of a test: a hub with these repos, and nothing else.
export const reposDef = (hub) => ({ kind: 'repos', label: 'Repos', test: async () => ({ ok: true }),
  start: async () => ({ stop: () => {}, status: () => ({ ok: true }), part: { branchesHold: { now: () => ({ branches: { hub } }) }, reopen: () => {} } }) });

const PEOPLE = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 1, similarAt: 0.25, transitions: [] };
export function base(t, config = {}, more = {}) {
  const b = fakeCtx({ site: siteOf(null), ...more }); b.config = { ...PEOPLE, ...config }; for (const d of [b.dataDir, b.home]) mkdirSync(d, { recursive: true });
  b.store = openStore(':memory:', b.config); t.after(() => b.store.close?.()); return b;
}
// The desk with the parts of now: ask(method, path) -> { status, body }, as the page gets it.
export async function desk(t, b, parts) {
  const server = createDeskServer(b.store, { dataDir: b.dataDir, ...parts }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const end = () => new Promise((r) => { server.close(r); server.closeAllConnections?.(); }); t.after(end);
  return async (method, path) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json', connection: 'close' }, ...(method === 'POST' ? { body: '{}' } : {}) });
    return { status: r.status, body: await r.json() }; };
}
