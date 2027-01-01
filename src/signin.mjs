// Sign-in on both desk addresses (T-0269). Who is calling comes from a session cookie (a person) or a machine token (an agent),
// never from x-desk-user or ?user=. Off unless config.signIn.enabled is exactly true: then nothing here is reached.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteOf } from './connectors-contract.mjs';
import { DeskError } from './store.mjs';
import { decide, personKind } from './signin-roles.mjs';
import { ownPage } from './signin-origin.mjs';
import { loginFor, safeNext } from '../public/address.js'; // Delta 2026-12-29 (T-0326): the closed list of page addresses
import { checkTokenNames, openTokens, tokenNameFault } from './signin-tokens.mjs';
import { nameOf, openDiskSessions } from './signin-sessions.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const LONGEST = 1000; // signs of a passcode; a longer text would only cost scrypt time
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// A tunnel or proxy on this machine connects from 127.0.0.1; these headers say that the request came from elsewhere.
export const RELAYED = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via', 'forwarded'];
const SAYS = { not_signed_in: 'sign in first', view_only: 'a view user cannot do this', agent_scope: 'an agent cannot do this',
  no_rule: 'no rule allows this route', not_found: 'no such route', bad_origin: 'refused', bad_token: 'no valid token',
  passcodes_unreadable: 'the passcode file cannot be read: in the folder of the running desk run: node src/passcode.mjs <name>' };
const ORIGINS = 'Not from this page. If the address is rewritten on the way, name it in public.origins'; // reason of bad_origin at the public address

// The environment can only switch it off, for one start after a mishap.
export const signInOn = (config, env = process.env) => config?.signIn?.enabled === true && env.DESK_SIGNIN !== 'off';

// 2027-01-01 (T-0425): may the public listener open? null = yes, else why not and what to do. A new install (fresh) waits for the sign-in;
// only a desk that is surely not fresh (false, nothing else) keeps the way of before. Asked by the public module and where the listener opens.
export const publicDoor = (config, { fresh, env = process.env } = {}) => (fresh === false || signInOn(config, env) ? null : { why: 'the sign-in is off', fix: 'turn the sign-in on first' });

// Delta 2026-12-25 (T-0269 r3): what the start says of the switch. Nothing at all while no key and no DESK_SIGNIN is there (today's output);
// else one line, on or off, and a warning for each thing that looks like a switch and is none. Names only, never a value.
export function switchWords(config, env = process.env) {
  const keys = Object.keys(config ?? {}).filter((k) => k.toLowerCase() === 'signin'); const word = env.DESK_SIGNIN;
  if (!keys.length && (word === undefined || word === 'off')) return [];
  const lines = [`sign-in: ${signInOn(config, env) ? 'on' : 'off'}`];
  for (const k of keys) {
    if (k !== 'signIn') lines.push(`WARNING: the config key "${k}" is not read: the key is written signIn`);
    else if (typeof config.signIn?.enabled !== 'boolean') lines.push('WARNING: signIn.enabled must be true or false, without quotes: as it stands the sign-in is off');
  }
  if (word !== undefined && word !== 'off') lines.push('WARNING: DESK_SIGNIN knows one word only, off: as it stands it changes nothing');
  if (config?.signIn?.enabled === true && word === 'off') lines.push('sign-in is OFF by DESK_SIGNIN');
  return lines;
}

// Has an owner a passcode? A file that cannot be read counts as none.
const ownerReady = (config, passcodes) => { try { return config.owners.some((n) => personKind(config, n) === 'admin' && passcodes.has(n)); } catch { return false; } };
// 2027-01-01 (T-0425): the sign-in as the Modules page shows it: { on, why, fix }. why null = nothing is wrong (off is a choice). It opens and writes nothing.
export function signInState(config, { passcodes = null, env = process.env } = {}) {
  const on = signInOn(config, env), no = (why, fix) => ({ on, why, fix }), word = config?.signIn?.enabled;
  if (on) return ownerReady(config, passcodes) ? no(null, null) : no('no owner has a passcode', 'In the folder of the running desk run: node src/passcode.mjs <name>');
  if (word === true) return no('switched off by DESK_SIGNIN', 'Start the desk without DESK_SIGNIN');
  if (config && 'signIn' in config && typeof word !== 'boolean') return no('signIn.enabled must be true or false', 'Write it in config.json without quotes, then start the desk again');
  if (Object.keys(config ?? {}).some((k) => k !== 'signIn' && k.toLowerCase() === 'signin')) return no('the key in config.json must be written signIn', 'Write the key as signIn, then start the desk again');
  return no(null, null);
}

// The one place that says what a checked name is: 'admin', 'view', 'agent' or null. The window sizes, the chat and the prompts are handed it.
// Off = their three old lines: a name in agents is an agent, also when it is an owner's. On = the kind follows the way in: a passcode
// makes a person (an owner is admin, also when the name stands in agents too), a token makes an agent, and such a name has no valid token.
export function kindOf(config, on = false) {
  const has = (list, who) => (list ?? []).includes(who);
  if (on) return (who) => personKind(config, who) ?? (typeof who === 'string' && tokenNameFault(config, who) === null ? 'agent' : null);
  return (who) => (has(config.agents, who) ? 'agent' : !has(config.users, who) ? null : has(config.owners, who) ? 'admin' : 'view');
}

const isRead = (method) => method === 'GET' || method === 'HEAD';
const refuse = (status, error, message = SAYS[error]) => ({ answer: { status, body: { error, message } } });
const later = (ms) => new Promise((done) => setTimeout(done, ms));
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENT[c]);
// T-0425: the page file holds {{title}} and {{tagline}}; both listeners put the words of this desk there, as text.
export function namedPage(html, config) {
  const words = { title: siteOf(config).title, tagline: typeof config?.tagline === 'string' && config.tagline ? config.tagline : 'Tickets, agents and activity.' };
  return html.replace(/\{\{(title|tagline)\}\}/g, (_, key) => esc(words[key]));
}
// A parse error of the passcode file quotes its text, hashes included, and the server logs errors: only a code leaves here.
const guarded = (read) => { try { return read(); } catch { throw new Error('passcodes_unreadable'); } };
export function openSignIn({ config, publicMode, passcodes, tokens, sessions, log = console.warn, publicDir = PUBLIC, hold = later, alive = null }) {
  const fromOwnPage = ownPage(config, { publicMode });
  const said = new Map();
  const sayOnce = (code) => { const t = Date.now(); if (t - (said.get(code) ?? 0) >= 60_000) { said.set(code, t); log(`sign-in refused: ${code}`); } };

  // Read at each look, so a first passcode needs no restart. A file that cannot be read counts as none.
  const adminReady = () => ownerReady(config, passcodes);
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
    const note = adminReady() ? '' : '<div class="note on" role="status">No admin passcode is set. In the server shell, in the folder of the running desk, run: node src/passcode.mjs &lt;name&gt;</div>';
    const html = (await readFile(join(publicDir, 'login.html'), 'utf8')).replace('<!--sign-in-note-->', () => note)
      .replace(/<footer>[^<]*<\/footer>/, () => '<footer>A wrong passcode takes one second. A session lasts 7 days.</footer>');
    return namedPage(html, config);
  }
  async function signIn(req, readBody) {
    if (!fromOwnPage(req)) return refuse(403, 'bad_origin');
    const got = await readBody(); const b = got !== null && typeof got === 'object' ? got : {};
    const ip = req.socket.remoteAddress ?? ''; let name;
    try { name = person(b.user, b.passcode); } catch (e) { sayOnce(e.message); return refuse(503, e.message); }
    if (name) return { answer: { status: 200, body: { user: name, ...('next' in b ? { next: safeNext(b.next) } : {}) } }, cookie: sessions.cookies(sessions.start(name, ip)) };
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
    sessions, person, whoOf,
    kind: (who) => personKind(config, who), // of a name that came from a session
    // The public listener's sign-in: person(), and a file that cannot be read is a refusal with its own code, not a server error.
    login(user, passcode) {
      try { return person(user, passcode); } catch (e) { sayOnce(e.message); throw new DeskError(e.message, SAYS[e.message] ?? 'refused'); }
    },
    // The local listener only: a finished answer, or who is calling. page: the server found the raw path on the list of addresses;
    // only then does the way to the sign-in name it (T-0326).
    async enter(req, { path, page: listed = false, search = '', method, readBody }) {
      if (path === '/api/health' && isRead(method)) { alive?.(); return { answer: { status: 200, body: { ok: true } } }; } // alive() throws when the store is broken: a 500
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
      return path.startsWith('/api/') ? refuse(401, 'not_signed_in') : { answer: { redirect: method === 'GET' && listed ? loginFor(path, search) : '/login' } };
    },
    // Both listeners, before any route. It only adds a refusal: each route keeps its own checks.
    gate({ kind, method, path, req }) {
      const d = decide({ kind, method, path, publicMode });
      if (!d.ok) throw new DeskError(d.code, SAYS[d.code] ?? 'refused');
      if (kind !== 'agent' && !isRead(method) && !fromOwnPage(req)) throw new DeskError('bad_origin', SAYS.bad_origin, publicMode ? ORIGINS : undefined); // a browser sends a cookie for any page on this host
    },
    viewer: (kind, who) => ({ name: who, kind, guest: kind === 'view' }),
  };
}

// All that the start needs: null = off, and today's code path runs. Opening makes no file.
// port: the one of the local listener. It goes into the name of the local cookie, so two desks under one host name each keep their own.
export function signInParts(config, { dataDir, passcodes, env = process.env, log = console.warn, alive = null, port = null }) {
  for (const line of switchWords(config, env)) log(line);
  if (!signInOn(config, env)) return null;
  const hours = Number(config.public?.sessionHours) > 0 ? Number(config.public.sessionHours) : 12; // as the public listener reads it
  const tokens = openTokens(join(dataDir, 'agent-tokens.json'), { log });
  for (const code of new Set(checkTokenNames(config, tokens.agents()).map((v) => v.code))) log(`sign-in: a token is void: ${code}`); // never stops the start
  if (tokens.doubles().length) log('sign-in: a token is void: double');
  const disk = openDiskSessions({ file: join(dataDir, 'sessions.json'), log, stampOf: (u) => (passcodes && personKind(config, u) ? guarded(() => passcodes.stamp(u)) : null) });
  const sessions = { local: disk.door('local', port ? { cookie: `desk_local_${port}` } : {}), public: disk.door('public', { ttlMs: hours * 3600_000 }) };
  return { tokens, sessions, kindOf: kindOf(config, true),
    signIn: (publicMode) => openSignIn({ config, publicMode, passcodes, tokens, sessions: publicMode ? sessions.public : sessions.local, log, alive }) };
}
