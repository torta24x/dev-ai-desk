// Sign-in sessions that live through a restart, for both addresses of the desk. The disk keeps the sha256 of a
// session token, never the token. A session answers only on the door (address) that started it.
// Delta 2026-12-25 (T-0269): new file; openSessions in auth.mjs stays as it is for a desk with sign-in off.
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { saveWhole, setAside } from './auth.mjs';
import { personKind } from './signin-roles.mjs';

const HOUR = 3600_000; const MAX_FAILS = 5; const LOCK_MS = 15 * 60_000; const HOLD_MS = 1000; const MAX_HELD = 20; const MAX_COOKIES = 8;
const DOORS = { local: { cookie: 'desk_local', ttlMs: 7 * 24 * HOUR, lock: 'delay' }, public: { cookie: 'desk_session', ttlMs: 12 * HOUR, lock: 'address' } };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha = (token) => createHash('sha256').update(token).digest('hex');

// The person a typed name means: the e-mail map first, then the name as typed, then the one person it fits without case.
// Two that fit, or none = the typed text, which signs nobody in unless it is a name.
export function nameOf(config, typed) {
  const text = typeof typed === 'string' ? typed : ''; const name = text.trim(); const low = name.toLowerCase(); const { emails } = config;
  if (isObj(emails) && Object.hasOwn(emails, low) && typeof emails[low] === 'string') return emails[low];
  if (personKind(config, name)) return name;
  const fit = peopleOf(config).filter((u) => u.toLowerCase() === low); return fit.length === 1 ? fit[0] : text;
}
const peopleOf = (config) => [...new Set(Array.isArray(config.users) ? config.users : [])].filter((u) => personKind(config, u));
// People whose names differ by case only: [[name, name], ...]. The sign-in page cannot tell them apart.
export const sameButCase = (config) => [...Map.groupBy(peopleOf(config), (u) => u.toLowerCase()).values()].filter((g) => g.length > 1);

// { state: 'ok' | 'missing' | 'broken' (text or shape) | 'unreadable' (rights, disk), rows, ended }. Reads only.
// rows: hash -> session. ended: hash of a signed-out session -> when its time would have been over.
export function readSessions(file) {
  const none = (state) => ({ state, rows: new Map(), ended: new Map() });
  let text; try { text = readFileSync(file, 'utf8'); } catch (e) { return none(e.code === 'ENOENT' ? 'missing' : 'unreadable'); }
  let all; try { all = JSON.parse(text); } catch { return none('broken'); }
  if (all?.v !== 1 || !isObj(all.sessions)) return none('broken');
  const good = (s) => isObj(s) && typeof s.user === 'string' && Number.isFinite(s.until) && Object.hasOwn(DOORS, s.door);
  return { state: 'ok', rows: new Map(Object.entries(all.sessions).filter(([, s]) => good(s))),
    ended: new Map(Object.entries(isObj(all.ended) ? all.ended : {}).filter(([, until]) => Number.isFinite(until))) };
}

// stampOf(user): the person's passcode stamp now, or null when they may no longer sign in at all. It may throw.
export function openDiskSessions({ file, stampOf, now = Date.now, log = console.warn }) {
  const rows = new Map(); const ended = new Map();
  // Take in what the file holds: a second server (a deploy, a trial) may have written since. A sign-out always wins.
  function join() {
    const disk = readSessions(file);
    if (disk.state === 'broken') { log('sign-in: sessions_file_broken'); try { setAside(file); rmSync(file); } catch { /* it stays; the next save writes over it */ } }
    for (const [k, until] of disk.ended) ended.set(k, Math.max(until, ended.get(k) ?? 0));
    for (const [k, s] of disk.rows) if (!(rows.get(k)?.until >= s.until)) rows.set(k, s);
    for (const k of ended.keys()) rows.delete(k);
    return disk.state;
  }
  if (join() === 'unreadable') log('sign-in: sessions_file_unreadable');
  const alive = (s) => { if (now() > s.until) return false; const stamp = stampOf(s.user); return stamp !== null && stamp === s.stamp; };
  // Written at a sign-in and a sign-out only, always after join(). Memory leads: a full disk must not keep a person out.
  function save(state) {
    for (const [k, s] of rows) { let keep; try { keep = alive(s); } catch { keep = true; } if (!keep) rows.delete(k); } // no stamp to read = not known, so it stays
    for (const [k, until] of ended) if (now() > until) ended.delete(k);
    try {
      if (state === 'unreadable') throw new Error(state); // whole, but closed to us now: do not write over the others
      saveWhole(file, JSON.stringify({ v: 1, sessions: Object.fromEntries(rows), ended: Object.fromEntries(ended) }));
    } catch { log('sign-in: sessions_not_saved'); }
  }

  function door(name, options = {}) {
    if (!Object.hasOwn(DOORS, name)) throw new Error('a door is local or public');
    const { cookie = DOORS[name].cookie, ttlMs = DOORS[name].ttlMs, lock = DOORS[name].lock } = options;
    const fails = new Map(); let held = []; // held: when each held answer began
    const recent = (since, at, ms) => since <= at && at - since < ms; // a time in the future (the clock went back) does not count
    // Another page of this host can put a cookie of the same name in front of ours. A browser sends the longer path first,
    // so ours (Path=/) stands last: look from the end, at no more than 8.
    const hashes = (cookieHeader) => String(cookieHeader ?? '').split(';').map((c) => c.trim()).filter((c) => c.startsWith(`${cookie}=`))
      .slice(-MAX_COOKIES).reverse().map((c) => c.slice(cookie.length + 1)).filter((t) => /^[0-9a-f]{64}$/.test(t)).map(sha);
    const mine = (key) => { const s = rows.get(key); return s?.door === name ? s : null; };
    return {
      // 'address' (public): 5 wrong tries shut that address out for 15 minutes. 'delay' (local): never shut, since
      // every program of the machine has the same address and one of them could hold the owner out.
      locked(ip, at = now()) { const f = fails.get(ip); return Boolean(f && f.count >= MAX_FAILS && recent(f.since, at, LOCK_MS)); },
      failed(ip, at = now()) {
        if (lock !== 'address') return;
        for (const [k, f] of fails) if (!recent(f.since, at, LOCK_MS)) fails.delete(k);
        const f = fails.get(ip); if (f) f.count++; else fails.set(ip, { count: 1, since: at });
      },
      forgive(ip) { fails.delete(ip); }, // 2027-01-01 (T-0437): after a good reset link
      // How long the caller holds this one wrong answer, in ms. Call it once for each wrong answer: it takes a
      // place. With 20 answers held, the next one goes out at once.
      wait() {
        if (lock !== 'delay') return 0;
        const at = now(); held = held.filter((since) => recent(since, at, HOLD_MS)); if (held.length >= MAX_HELD) return 0;
        held.push(at); return HOLD_MS;
      },
      start(user, ip) {
        const stamp = stampOf(user); const token = randomBytes(32).toString('hex'); const state = join(); fails.delete(ip);
        rows.set(sha(token), { user, stamp, until: now() + ttlMs, door: name }); save(state); return token;
      },
      // Every session of the request ends, not only the first; one that another server started ends too.
      end(cookieHeader) {
        const keys = hashes(cookieHeader); if (!keys.length) return;
        const state = join(); const hit = keys.filter(mine); if (!hit.length) return;
        for (const k of hit) { ended.set(k, mine(k)?.until ?? ended.get(k)); rows.delete(k); } save(state);
      },
      user(cookieHeader) {
        for (const k of hashes(cookieHeader)) { const s = mine(k); if (!s) continue; if (alive(s)) return s.user; rows.delete(k); }
        return null;
      },
      // The Set-Cookie lines of a sign-in (token) or a sign-out (null). Both clear a cookie of our name on /api.
      cookies(token, { secure = false } = {}) {
        const line = (value, path, seconds) => `${cookie}=${value}; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
        return [line('', '/api', 0), token ? line(token, '/', Math.round(ttlMs / 1000)) : line('', '/', 0)];
      },
    };
  }
  return { door };
}
