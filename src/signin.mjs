// Sign-in on both desk addresses (T-0269). Who is calling comes from a session cookie (a person) or a machine token (an agent),
// never from x-desk-user or ?user=. Off unless config.signIn.enabled is exactly true: then nothing here is reached.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DeskError } from './store.mjs';
import { decide, personKind } from './signin-roles.mjs';
import { ownPage } from './signin-origin.mjs';
import { checkTokenNames, openTokens, tokenNameFault } from './signin-tokens.mjs';
import { nameOf, openDiskSessions } from './signin-sessions.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const LONGEST = 1000; // signs of a passcode; a longer text would only cost scrypt time
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// A tunnel or proxy on this machine connects from 127.0.0.1; these headers say that the request came from elsewhere.
export const RELAYED = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via', 'forwarded'];
const SAYS = { not_signed_in: 'sign in first', view_only: 'a view user cannot do this', agent_scope: 'an agent cannot do this',
  no_rule: 'no rule allows this route', not_found: 'no such route', bad_origin: 'refused', bad_token: 'no valid token',
  passcodes_unreadable: 'the passcode file cannot be read: run desk-passcode <name> in the server shell' };

// The environment can only switch it off, for one start after a mishap.
export const signInOn = (config, env = process.env) => config?.signIn?.enabled === true && env.DESK_SIGNIN !== 'off';

const isRead = (method) => method === 'GET' || method === 'HEAD';
const refuse = (status, error, message = SAYS[error]) => ({ answer: { status, body: { error, message } } });
const later = (ms) => new Promise((done) => setTimeout(done, ms));
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENT[c]);
// A parse error of the passcode file quotes its text, hashes included, and the server logs errors: only a code leaves here.
const guarded = (read) => { try { return read(); } catch { throw new Error('passcodes_unreadable'); } };
export function openSignIn({ config, publicMode, passcodes, tokens, sessions, log = console.warn, publicDir = PUBLIC, hold = later }) {
  const fromOwnPage = ownPage(config, { publicMode });
  const said = new Map();
  const sayOnce = (code) => { const t = Date.now(); if (t - (said.get(code) ?? 0) >= 60_000) { said.set(code, t); log(`sign-in refused: ${code}`); } };

  // Read at each look, so a first passcode needs no restart. A file that cannot be read counts as none.
  const adminReady = () => { try { return config.owners.some((n) => personKind(config, n) === 'admin' && passcodes.has(n)); } catch { return false; } };
  // The person's name, or null. One rule for both doors; it throws only passcodes_unreadable.
  function person(user, passcode) {
    const name = nameOf(config, user);
    if (!passcodes || typeof passcode !== 'string' || passcode.length > LONGEST) return null;
    const right = guarded(() => passcodes.check(name, passcode)); // the same work for any name
    return right && personKind(config, name) ? name : null; // not isPerson: it says no to an owner who is in agents too
  }
  // A cookie that cannot be tested is nobody; the session stays and is good again when the file is.
  const whoOf = (cookie) => { try { return guarded(() => sessions.user(cookie)); } catch (e) { sayOnce(e.message); return null; } };
  async function page() {
    const note = adminReady() ? '' : '<div class="note on" role="status">No admin passcode is set. In the server shell run: desk-passcode &lt;name&gt;</div>';
    const html = (await readFile(join(publicDir, 'login.html'), 'utf8')).replace('<!--sign-in-note-->', () => note)
      .replace(/<footer>[^<]*<\/footer>/, () => '<footer>A wrong passcode takes one second. A session lasts 7 days.</footer>');
    return config.title ? html.replaceAll('Maple Dev Desk', () => esc(config.title)) : html;
  }
  async function signIn(req, readBody) {
    if (!fromOwnPage(req)) return refuse(403, 'bad_origin');
    const got = await readBody(); const b = got !== null && typeof got === 'object' ? got : {};
    const ip = req.socket.remoteAddress ?? ''; let name;
    try { name = person(b.user, b.passcode); } catch (e) { sayOnce(e.message); return refuse(503, e.message); }
    if (name) return { answer: { status: 200, body: { user: name } }, cookie: sessions.cookies(sessions.start(name, ip)) };
    // Never a lock here: every program of this machine has the same address, so a lock could be held shut against the owner.
    // wait() counts the answers that are held and gives 0 once there are enough of them.
    sessions.failed(ip); const ms = sessions.wait(ip); if (ms > 0) await hold(ms);
    return refuse(401, 'bad_login', 'wrong name or passcode');
  }
  function byToken(req) {
    const near = LOOPBACK.has(req.socket.remoteAddress) && !RELAYED.some((h) => h in req.headers);
    const name = near ? tokens.check(req.headers.authorization) : null;
    // The name is tested at each request: the token file can change while the desk runs, and an owner's name is never a token's.
    if (name !== null && !tokenNameFault(config, name)) return { who: name, kind: 'agent' };
    sayOnce(!near ? 'token_not_local' : name === null ? 'token_unknown' : 'token_void');
    return refuse(401, 'bad_token');
  }

  return {
    sessions, person,
    // The local listener only: a finished answer, or who is calling.
    async enter(req, { path, method, readBody }) {
      if (path === '/api/health' && isRead(method)) return { answer: { status: 200, body: { ok: true } } };
      if (path === '/login' && isRead(method)) return { answer: { status: 200, html: await page() } };
      if (path === '/login' && method === 'POST') return signIn(req, readBody);
      if (path === '/logout' && method === 'POST') {
        if (!fromOwnPage(req)) return refuse(403, 'bad_origin');
        sessions.end(req.headers.cookie);
        return { answer: { status: 200, body: { ok: true } }, cookie: sessions.cookies(null) };
      }
      if (/^bearer\b/i.test(req.headers.authorization ?? '')) return byToken(req); // a token that fails never falls back to the cookie
      const who = whoOf(req.headers.cookie); const kind = who ? personKind(config, who) : null;
      if (kind) return { who, kind };
      return path.startsWith('/api/') ? refuse(401, 'not_signed_in') : { answer: { redirect: '/login' } };
    },
    // Both listeners, before any route. It only adds a refusal: each route keeps its own checks.
    gate({ kind, method, path, req }) {
      const d = decide({ kind, method, path, publicMode });
      if (!d.ok) throw new DeskError(d.code, SAYS[d.code] ?? 'refused');
      if (kind !== 'agent' && !isRead(method) && !fromOwnPage(req)) throw new DeskError('bad_origin', SAYS.bad_origin); // a browser sends a cookie for any page on this host
    },
    viewer: (kind, who) => ({ name: who, kind, guest: kind === 'view' }),
  };
}

// All that the start needs: null = off, and today's code path runs. Opening makes no file.
export function signInParts(config, { dataDir, passcodes, env = process.env, log = console.warn }) {
  if (!signInOn(config, env)) {
    if (config?.signIn?.enabled === true) log('sign-in is OFF by DESK_SIGNIN');
    return null;
  }
  const hours = Number(config.public?.sessionHours) > 0 ? Number(config.public.sessionHours) : 12; // as the public listener reads it
  const tokens = openTokens(join(dataDir, 'agent-tokens.json'), { log });
  for (const code of new Set(checkTokenNames(config, tokens.agents()).map((v) => v.code))) log(`sign-in: a token is void: ${code}`); // never stops the start
  if (tokens.doubles().length) log('sign-in: a token is void: double');
  const disk = openDiskSessions({ file: join(dataDir, 'sessions.json'), log, stampOf: (u) => (passcodes && personKind(config, u) ? guarded(() => passcodes.stamp(u)) : null) });
  const sessions = { local: disk.door('local'), public: disk.door('public', { ttlMs: hours * 3600_000 }) };
  return { tokens, sessions, signIn: (publicMode) => openSignIn({ config, publicMode, passcodes, tokens, sessions: publicMode ? sessions.public : sessions.local, log }) };
}
