// Sign-in for the public listener: per-person passcodes (scrypt, salted, never stored in clear),
// short-lived sessions held in memory, and a lockout after repeated wrong tries from one address.
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openPasscodes(file) {
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
  return {
    set(user, passcode) {
      if (String(passcode ?? '').length < 12) throw new Error('a passcode needs at least 12 characters');
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); // a fresh board has no folder yet
      const salt = randomBytes(16); const all = read();
      all[user] = `${salt.toString('hex')}:${scryptSync(passcode, salt, 64).toString('hex')}`;
      writeFileSync(file + '.tmp', JSON.stringify(all, null, 1), { mode: 0o600 }); renameSync(file + '.tmp', file);
    },
    check(user, passcode) {
      const all = read(); const rec = Object.hasOwn(all, user) ? all[user] : null; const fake = '00'.repeat(16) + ':' + '00'.repeat(64);
      const [salt, hash] = (rec ?? fake).split(':'); // same work whether or not the person exists
      const got = scryptSync(String(passcode ?? ''), Buffer.from(salt, 'hex'), 64);
      return Boolean(rec) && timingSafeEqual(got, Buffer.from(hash, 'hex'));
    },
    has: (user) => Object.hasOwn(read(), user),
    // Changes whenever the passcode does, so a session can tell it was started under an old one.
    stamp: (user) => { const all = read(); const rec = Object.hasOwn(all, user) ? all[user] : null; return rec ? createHash('sha256').update(rec).digest('hex') : null; },
  };
}

// stampOf(user): the person's passcode stamp now, or null when they may no longer sign in at all.
export function openSessions({ ttlMs = 12 * 3600_000, maxFails = 5, lockMs = 15 * 60_000, stampOf = () => '' } = {}) {
  const sessions = new Map(); const fails = new Map();
  const sweep = (now) => { // forget ended sessions and old wrong tries, so neither map only grows
    for (const [k, s] of sessions) if (now > s.until) sessions.delete(k);
    for (const [k, f] of fails) if (now - f.since >= lockMs) fails.delete(k);
  };
  const tokenOf = (cookieHeader) => /(?:^|;\s*)desk_session=([0-9a-f]{64})/.exec(cookieHeader ?? '')?.[1];
  return {
    locked(ip, now = Date.now()) { const f = fails.get(ip); return Boolean(f && f.count >= maxFails && now - f.since < lockMs); },
    failed(ip, now = Date.now()) { sweep(now); const f = fails.get(ip); if (!f || now - f.since >= lockMs) fails.set(ip, { count: 1, since: now }); else f.count++; },
    // A session lives only while its person's stamp is still the one it started under.
    start(user, ip) { sweep(Date.now()); fails.delete(ip); const token = randomBytes(32).toString('hex'); sessions.set(token, { user, stamp: stampOf(user), until: Date.now() + ttlMs }); return token; },
    end(cookieHeader) { const token = tokenOf(cookieHeader); if (token) sessions.delete(token); },
    user(cookieHeader) {
      const token = tokenOf(cookieHeader); const s = token && sessions.get(token); if (!s) return null;
      const stamp = stampOf(s.user);
      if (Date.now() > s.until || stamp === null || stamp !== s.stamp) { sessions.delete(token); return null; }
      return s.user;
    },
  };
}
