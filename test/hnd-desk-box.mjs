// The whole desk (src/server.mjs as it is started) over a made-up home, with its local and its public listener. No real session, account or key.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { cliBox, until } from './hnd-engine-box.mjs';

export const PASS = 'a made-up passcode 1234';
const freePort = () => new Promise((r) => { const n = createServer(); n.listen(0, '127.0.0.1', () => { const { port } = n.address(); n.close(() => r(port)); }); });

// enabled = handover.enabled ; more = other blocks of the config ; before(box) = what is wrong with the machine at the start
export async function desk(t, enabled, { more = {}, before = () => {} } = {}) {
  const box = cliBox(t); const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); const [port, open] = [await freePort(), await freePort()];
  openPasscodes(join(box.deskHome, 'passcodes.json')).set('owner', PASS); mkdirSync(box.runsDir, { recursive: true });
  // loginCommand turns the accounts on; it is never started here
  const config = { ...example, host: '127.0.0.1', port, loginCommand: ['false'], public: { host: '127.0.0.1', port: open }, access: { enabled: false }, handover: { ...example.handover, enabled, runsDir: box.runsDir, sumRoots: [], typerFiles: [], ...more.handover }, ...more.rest };
  before(box);
  writeFileSync(join(box.deskHome, 'config.json'), JSON.stringify(config)); let err = '';
  const p = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...box.env, DESK_PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe'] }); p.stderr.on('data', (d) => { err += d; });
  t.after(async () => { const gone = new Promise((r) => { if (p.exitCode !== null || p.signalCode) r(); else p.once('exit', r); }); p.kill('SIGKILL'); await gone; });
  const json = { 'content-type': 'application/json' }; const here = `http://127.0.0.1:${port}`, out = `http://127.0.0.1:${open}`;
  const login = await until('the desk answers', async () => { assert.equal(p.exitCode, null, `the desk stopped: ${err.slice(-400)}`); try { await fetch(`${here}/api/people`); return await fetch(`${out}/login`, { method: 'POST', headers: json, body: JSON.stringify({ user: 'owner', passcode: PASS }) }); } catch { return null; } }, 60_000);
  assert.equal(login.status, 200); const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = async (base, headers, path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { ...json, ...headers }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const get = async (base, headers, path) => { const r = await fetch(base + path, { headers }); return { status: r.status, ...(await r.json()) }; };
  return { box, said: () => err, get: (path) => get(here, { 'x-desk-user': 'owner' }, path), getOut: (path) => get(out, { cookie }, path), hold: (text) => writeFileSync(join(box.runsDir, 'HOLD'), text), free: () => rmSync(join(box.runsDir, 'HOLD'), { force: true }),
    doors: [['local', (path, body = {}) => post(here, { 'x-desk-user': 'owner' }, path, body)], ['public', (path, body = {}) => post(out, { cookie }, path, body)]] };
}
