// Fixture for T-0269 (SGN-T8 on): the sign-in parts on a scratch folder, asked with made-up requests. No listener, no
// network, nothing of the live desk is read; every name here is made up. The modules under test are imported at call
// time, so a missing one fails the test that needs it, not the whole file.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../../src/auth.mjs';

export const PORT = 4780;
export const DAY = 24 * 3600_000;
export const PASS = (who) => `made up words of ${who}`;
export const signInConfig = (over = {}) => ({ users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2'], agents: ['agent1', 'agent2'],
  emails: { 'owner1@example.test': 'owner1' }, maxBuilding: 8, similarAt: 0.5, models: {}, signIn: { enabled: true }, ...over });

export async function load(name, ...exports) {
  let M = null; try { M = await import(`../../src/${name}`); } catch (e) { throw new Error(`src/${name} must exist and load: ${e.message}`); }
  for (const x of exports) if (typeof M[x] !== 'function') throw new Error(`src/${name} must export ${x}`);
  return M;
}

// Compares in no time: a flood of tries then measures the door alone, not the cost of scrypt. people: { name: passcode }.
export const quickPasscodes = (people) => ({ check: (who, p) => Object.hasOwn(people, who) && people[who] === p, has: (who) => Object.hasOwn(people, who), stamp: (who) => (Object.hasOwn(people, who) ? `stamp of ${people[who]}` : null) });

// What a browser sends from the board's own page. port: the one in the address bar (an SSH forward has its own).
export const ownPageHeaders = (port = PORT) => ({ host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' });

// The Cookie header that a browser sends after this answer. The answer may carry more than one Set-Cookie (old paths cleared).
export const setCookie = (r) => [].concat(r.cookie ?? []).find((c) => /^desk_\w+=[^;\s]{40,}/.test(c)) ?? '';
export const cookiePair = (r) => setCookie(r).split(';')[0];

// A request as node:http hands it over: header names in lower case.
export const fakeReq = ({ method = 'GET', url = '/', headers = {}, from = '127.0.0.1', socketPort = PORT } = {}) => ({ method, url,
  headers: { host: `127.0.0.1:${PORT}`, ...headers }, socket: { remoteAddress: from, localPort: socketPort } });

// people: who has a passcode at the start. passcodes: another passcode store. dir: a kept folder (a "deploy" on the same data).
export async function signInDesk(t, { config = signInConfig(), people = ['owner1', 'viewer1'], publicMode = false, passcodes = null, dir = null } = {}) {
  const { openSignIn } = await load('signin.mjs', 'openSignIn');
  const { openTokens } = await load('signin-tokens.mjs', 'openTokens');
  const { openDiskSessions } = await load('signin-sessions.mjs', 'openDiskSessions');
  const { personKind } = await load('signin-roles.mjs', 'personKind');
  const folder = dir ?? mkdtempSync(join(tmpdir(), 'desk-sgn-')); if (!dir) t.after(() => rmSync(folder, { recursive: true, force: true }));
  const files = { passcodes: join(folder, 'passcodes.json'), tokens: join(folder, 'agent-tokens.json'), sessions: join(folder, 'sessions.json') };
  const codes = passcodes ?? openPasscodes(files.passcodes); if (!passcodes) for (const who of people) codes.set(who, PASS(who));
  const stampOf = (who) => (personKind(config, who) ? codes.stamp(who) : null);
  const disk = openDiskSessions({ file: files.sessions, stampOf });
  const sessions = publicMode ? disk.door('public', { cookie: 'desk_session', ttlMs: 12 * 3600_000, lock: 'address' }) : disk.door('local', { cookie: 'desk_local', ttlMs: 7 * DAY, lock: 'delay' });
  const tokens = openTokens(files.tokens); const lines = [];
  const signIn = openSignIn({ config, publicMode, passcodes: codes, tokens, sessions, log: (...a) => lines.push(a.map(String).join(' ')) });

  // enter() as the handler calls it: the path without its query, the body behind a function.
  const enter = ({ body = {}, ...r } = {}) => { const req = fakeReq(r); return signIn.enter(req, { path: new URL(req.url, 'http://desk').pathname, method: req.method, readBody: async () => body }); };
  // enter() and then the gate, as every API call passes them: { status, code, who, kind }. 200 = let through to the route.
  const pass = async (r = {}) => {
    const got = await enter(r); if (got.answer) return { status: got.answer.redirect ? 302 : got.answer.status, code: got.answer.body?.error ?? null };
    try { signIn.gate({ kind: got.kind, method: r.method ?? 'GET', path: new URL(r.url ?? '/', 'http://desk').pathname, req: fakeReq(r) }); return { status: 200, code: null, who: got.who, kind: got.kind }; }
    catch (e) { return { status: 'refused', code: e.code, who: got.who, kind: got.kind }; }
  };
  const login = (user, passcode, { port = PORT, headers = {}, ...r } = {}) => enter({ method: 'POST', url: '/login', headers: { ...ownPageHeaders(port), ...headers }, body: { user, passcode }, ...r });
  // The Cookie header of a person who signed in.
  const cookieOf = async (who, passcode = PASS(who)) => { const r = await login(who, passcode); if (r.answer?.status !== 200 || !cookiePair(r)) throw new Error(`${who} could not sign in: ${JSON.stringify(r.answer)}`); return cookiePair(r); };
  return { config, dir: folder, files, passcodes: codes, tokens, sessions, disk, signIn, lines, enter, pass, login, cookieOf };
}
