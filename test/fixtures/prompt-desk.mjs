// Fixture for T-0128 (PRM-T5..T8): a scratch desk (own folder, store, prompts, passcodes) on 127.0.0.1 port 0, local or public.
// Nothing here reads the live desk or calls the network. Modules under test are imported at call time, so a missing
// src/prompts.mjs or src/access.mjs fails the test that needs it, not the whole file.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../../src/store.mjs';
import { createDeskServer } from '../../src/server.mjs';
import { openPasscodes } from '../../src/auth.mjs';
import { TEAM, AUD, claims, sign, jwks, countingFetch } from './fake-access.mjs';
import { fakeExec, SCREENS } from './fake-pane.mjs';

// Δ 2026-12-16 (T-0128, owner Q4 b): enabled is the switch (off in code by default); the fixture turns it on, PRM-T12 turns it off.
export const PROMPT_DEFAULTS = { enabled: true, publicOn: false, maxChars: 8000, maxReplyChars: 20000, perMinute: 6, deliverMs: 5000, queueMinutes: 60, pollMs: 10000,
  targets: { manager: 'desk-pane-1', helper: 'desk-pane-2' }, inputLine: '^\\s*[\\u2502|]?\\s*>\\s?(.*?)\\s*[\\u2502|]?\\s*$' };
export const USERS = ['owner', 'amrit', 'guest', 'manager'];
export const emailOf = (u) => `${u}@example.test`;
export const PASS = (u) => `pass for ${u} 1234`;

export async function loadPrompts() {
  let P = null; try { P = await import('../../src/prompts.mjs'); } catch (e) { throw new Error('src/prompts.mjs must exist and load: ' + e.message); }
  if (typeof P.openPrompts !== 'function') throw new Error('src/prompts.mjs must export openPrompts');
  return P;
}
export async function loadAccess() {
  let A = null; try { A = await import('../../src/access.mjs'); } catch (e) { throw new Error('src/access.mjs must exist and load: ' + e.message); }
  if (typeof A.openAccess !== 'function') throw new Error('src/access.mjs must export openAccess');
  return A;
}
export const accessConfig = (enabled = true) => ({ enabled, teamDomain: TEAM, aud: AUD, emails: Object.fromEntries(USERS.filter((u) => u !== 'manager').map((u) => [emailOf(u), u])) });
export async function makeAccess(over = {}) {
  const { openAccess } = await loadAccess(); const a = accessConfig();
  const fetchJson = over.fetchJson ?? countingFetch();
  return { access: openAccess({ teamDomain: a.teamDomain, aud: a.aud, emails: a.emails, fetchJson, ...over.opts }), fetchJson };
}

export const send = (port, { method = 'GET', path = '/', headers = {}, body = null }) => new Promise((resolve, reject) => {
  const data = body === null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(data !== null ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
    let text = ''; res.setEncoding('utf8'); res.on('data', (c) => (text += c));
    res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, text, json }); });
  });
  req.on('error', reject); if (data !== null) req.write(data); req.end();
});

// opts: publicMode, publicOn, accessOn, prompt (overrides), now, screens, exec, configExtra
export async function promptDesk(t, opts = {}) {
  const { publicMode = false, publicOn = false, accessOn = publicMode, now = undefined, screens = { 'desk-pane-1': SCREENS.idle, 'desk-pane-2': SCREENS.idle } } = opts;
  const dir = mkdtempSync(join(tmpdir(), 'desk-prm-'));
  const config = { users: USERS, owners: ['owner', 'amrit'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {},
    prompt: { ...PROMPT_DEFAULTS, publicOn, ...(opts.prompt ?? {}) }, access: accessOn ? accessConfig(true) : { enabled: false }, ...(opts.configExtra ?? {}) };
  const file = join(dir, 'desk.sqlite');
  const store = openStore(file, config);
  const exec = opts.exec ?? fakeExec(screens);
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const u of USERS) if (u !== 'manager') passcodes.set(u, PASS(u));
  const { openPrompts } = await loadPrompts();
  const prompts = openPrompts({ file, config, store, exec, passcodes, ...(now ? { now } : {}) });
  const fetchJson = countingFetch(() => jwks('k1'));
  let access = null; if (publicMode && accessOn) access = (await makeAccess({ fetchJson })).access;
  const server = createDeskServer(store, { publicMode, passcodes, access, prompts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); try { prompts.close?.(); } catch { /* closed */ } try { store.close(); } catch { /* closed */ } });
  const port = server.address().port;
  const jwtFor = (u) => sign(claims({ email: emailOf(u) }));
  const cookies = new Map();
  // A signed-in person on the public listener, or an x-desk-user on the local one. Any header may be overridden.
  const as = async (who) => {
    let base = {};
    if (publicMode) {
      const jwt = jwtFor(who);
      if (!cookies.has(who)) {
        const r = await send(port, { method: 'POST', path: '/login', headers: { 'content-type': 'application/json', 'cf-access-jwt-assertion': jwt }, body: { user: who, passcode: PASS(who) } });
        cookies.set(who, (r.headers['set-cookie'] ?? [''])[0].split(';')[0]);
      }
      base = { 'cf-access-jwt-assertion': jwt, cookie: cookies.get(who) };
    } else base = { 'x-desk-user': who };
    // Δ 2026-12-16 (T-0128): an owner send carries the sender's passcode unless the body names one or { raw: true } (PRM-T12).
    const withPass = (method, path, body, raw) => (!raw && method === 'POST' && body && typeof body === 'object' && !Object.hasOwn(body, 'passcode')
      && (path === '/api/prompts' || path.endsWith('/messages')) && who !== 'manager' ? { ...body, passcode: PASS(who) } : body);
    return (method, path, body = null, headers = {}, { raw = false } = {}) => send(port, { method, path, body: withPass(method, path, body, raw), headers: { 'content-type': 'application/json', ...base, ...headers } });
  };
  const audit = () => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('SELECT * FROM prompt_audit ORDER BY rowid').all(); } finally { db.close(); } };
  const auditColumns = () => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('PRAGMA table_info(prompt_audit)').all().map((c) => c.name); } finally { db.close(); } };
  return { dir, file, config, store, prompts, exec, server, port, as, audit, auditColumns, fetchJson, jwtFor };
}
