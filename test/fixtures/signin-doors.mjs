// Fixture for T-0269, phase 2 (SGN-T10, T11, T13, T14): one scratch desk with the sign-in ON behind its two REAL listeners on 127.0.0.1,
// wired as start() wires it: signInParts once, its signIn(false) to the local listener and signIn(true) to the public one, its kindOf to the
// window sizes and the prompts. Every name is made up; nothing of the live desk is read (DESK_HOME and DESK_CONFIG of the shell are not used).
import { request } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PASS, signInConfig } from './signin-desk.mjs';
import { fakeExec, SCREENS } from './fake-pane.mjs';
import { fakeEngine } from './handover-desk.mjs';

export { PASS, signInConfig };
export const ROOT = join(import.meta.dirname, '..', '..');
// The refusals that the sign-in adds. An answer with one of them never reached the route.
export const GATE_CODES = ['not_signed_in', 'bad_token', 'view_only', 'agent_scope', 'no_rule', 'bad_origin'];
const PROMPT = { enabled: true, publicOn: false, maxChars: 8000, maxReplyChars: 20000, perMinute: 6, deliverMs: 5000, queueMinutes: 60, pollMs: 10000, targets: { manager: 'desk-pane-1' }, inputLine: '^\\s*[\\u2502|]?\\s*>\\s?(.*?)\\s*[\\u2502|]?\\s*$' };

// One request as it goes over the wire. -> { status, headers, text, json, cookies: [each Set-Cookie] }
export const wire = (port, method, path, headers = {}, body = null) => new Promise((ok, no) => {
  const data = body === null || method === 'GET' || method === 'HEAD' ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  const q = request({ agent: false, host: '127.0.0.1', port, method, path, headers: { ...(data !== null ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (r) => {
    let text = ''; r.setEncoding('utf8'); r.on('data', (d) => (text += d));
    r.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* a page */ } ok({ status: r.statusCode, headers: r.headers, text, json, cookies: [].concat(r.headers['set-cookie'] ?? []) }); }); });
  q.on('error', (e) => no(new Error(`${method} ${path}: ${e.message}`))); q.end(data ?? undefined);
});
// The name=value of the session in a sign-in answer: what the browser keeps.
export const sessionOf = (r) => (r.cookies.find((c) => /^desk_\w+=[^;\s]{40,}/.test(c)) ?? '').split(';')[0];

// people: who has a passcode. dir: a kept folder (a second desk on the same data = a deploy). more: other options of createDeskServer for both doors.
// alive: the health look. -> the desk
export async function doorsDesk(t, { config = signInConfig(), people = ['owner1', 'viewer1'], dir = null, more = {}, env = {}, alive = undefined, ticket = true } = {}) {
  const { createDeskServer } = await import('../../src/server.mjs'); const { openStore, withTransitions } = await import('../../src/store.mjs');
  const { openPasscodes } = await import('../../src/auth.mjs'); const { openLayouts } = await import('../../src/layout-api.mjs'); const { openPrompts } = await import('../../src/prompts.mjs');
  const { signInParts } = await import('../../src/signin.mjs');
  const folder = dir ?? mkdtempSync(join(tmpdir(), 'desk-sgn-doors-')); if (!dir) t.after(() => rmSync(folder, { recursive: true, force: true }));
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  const full = withTransitions({ prompt: PROMPT, ...config }, example.transitions ?? []);
  const files = { db: join(folder, 'desk.sqlite'), layout: join(folder, 'layout.sqlite'), passcodes: join(folder, 'passcodes.json'), tokens: join(folder, 'agent-tokens.json'), sessions: join(folder, 'sessions.json') };
  const store = openStore(files.db, full); const lines = [];
  const passcodes = openPasscodes(files.passcodes); for (const who of people) if (!dir) passcodes.set(who, PASS(who));
  if (ticket && !dir) store.createTicket({ name: 'made up ticket' }, 'owner1');
  const parts = signInParts(full, { dataDir: folder, passcodes, env, log: (...a) => lines.push(a.map(String).join(' ')), alive: alive === undefined ? () => store.list() : alive });
  if (!parts) throw new Error('signInParts answered null for a config with signIn.enabled true: the sign-in is not on');
  const layouts = openLayouts({ file: files.layout, config: full, kindOf: parts.kindOf });
  const exec = fakeExec({ 'desk-pane-1': SCREENS.idle });
  const prompts = openPrompts({ file: files.db, config: full, store, exec, passcodes, kindOf: parts.kindOf });
  const engine = fakeEngine();
  const common = { passcodes, layouts, prompts, pipelineFile: join(folder, 'no-pipeline.json'), reportsFile: join(folder, 'no-reports.json'), ...more };
  const servers = { local: createDeskServer(store, { ...common, handover: engine, signIn: parts.signIn(false) }), public: createDeskServer(store, { ...common, publicMode: true, signIn: parts.signIn(true) }) };
  const port = {}; for (const d of ['local', 'public']) { await new Promise((r) => servers[d].listen(0, '127.0.0.1', r)); port[d] = servers[d].address().port; }
  let closed = false;
  const close = () => { if (closed) return; closed = true; for (const s of Object.values(servers)) { s.closeAllConnections(); s.close(); } for (const c of [() => layouts?.close(), () => prompts.close?.(), () => store.close?.()]) try { c(); } catch { /* closed */ } };
  t.after(close);

  // What the desk's own page sends with a change: JSON, and its own address as Origin. host: another Host header (a forward).
  const own = (door, at = port[door]) => ({ origin: `http://127.0.0.1:${at}`, 'content-type': 'application/json' });
  // o: cookie, token, own (default: true for a change), headers (win over all), body, at (the port in Host and Origin)
  const call = (door, method, path, { cookie = null, token = null, own: page = !['GET', 'HEAD'].includes(method), headers = {}, body = {}, at = port[door] } = {}) =>
    wire(port[door], method, path, { host: `127.0.0.1:${at}`, ...(page ? own(door, at) : {}), ...(cookie ? { cookie } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body);
  const login = async (door, user, passcode = PASS(user), o = {}) => { const r = await call(door, 'POST', '/login', { ...o, body: { user, passcode } }); return { ...r, cookie: sessionOf(r) }; };
  const cookieOf = async (door, who) => { const r = await login(door, who); if (r.status !== 200 || !r.cookie) throw new Error(`${who} could not sign in at the ${door} door: ${r.status} ${r.text.slice(0, 200)}`); return r.cookie; };
  // Every row of every table of the two databases, and the three sign-in files: what a refused call must leave as it was.
  const tables = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try {
    return Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all()])); } finally { db.close(); } };
  const text = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
  const state = () => JSON.stringify({ desk: tables(files.db), layout: tables(files.layout), passcodes: text(files.passcodes), tokens: text(files.tokens), sessions: text(files.sessions), typed: exec.calls.length, engine: engine.calls.filter(([n]) => ['begin', 'launch', 'run'].includes(n)).length });
  return { dir: folder, files, config: full, store, passcodes, parts, layouts, prompts, exec, engine, lines, port, call, login, cookieOf, own, state, close,
    token: (agent = 'agent1') => parts.tokens.make(agent) };
}
