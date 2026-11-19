// Sign-in for the public listener: per-person passcodes (scrypt, salted, never stored in clear),
// short-lived sessions held in memory, and a lockout after repeated wrong tries from one address.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';

export function openPasscodes(file) {
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
  return {
    set(user, passcode) {
      if (String(passcode ?? '').length < 12) throw new Error('a passcode needs at least 12 characters');
      const salt = randomBytes(16); const all = read();
      all[user] = `${salt.toString('hex')}:${scryptSync(passcode, salt, 64).toString('hex')}`;
      writeFileSync(file + '.tmp', JSON.stringify(all, null, 1), { mode: 0o600 }); renameSync(file + '.tmp', file);
    },
    check(user, passcode) {
      const rec = read()[user]; const fake = '00'.repeat(16) + ':' + '00'.repeat(64);
      const [salt, hash] = (rec ?? fake).split(':'); // same work whether or not the person exists
      const got = scryptSync(String(passcode ?? ''), Buffer.from(salt, 'hex'), 64);
      return Boolean(rec) && timingSafeEqual(got, Buffer.from(hash, 'hex'));
    },
    has: (user) => Boolean(read()[user]),
  };
}

export function openSessions({ ttlMs = 12 * 3600_000, maxFails = 5, lockMs = 15 * 60_000 } = {}) {
  const sessions = new Map(); const fails = new Map();
  return {
    locked(ip, now = Date.now()) { const f = fails.get(ip); return Boolean(f && f.count >= maxFails && now - f.since < lockMs); },
    failed(ip, now = Date.now()) { const f = fails.get(ip); if (!f || now - f.since >= lockMs) fails.set(ip, { count: 1, since: now }); else f.count++; },
    start(user, ip) { fails.delete(ip); const token = randomBytes(32).toString('hex'); sessions.set(token, { user, until: Date.now() + ttlMs }); return token; },
    end(cookieHeader) { const token = /(?:^|;\s*)desk_session=([0-9a-f]{64})/.exec(cookieHeader ?? '')?.[1]; if (token) sessions.delete(token); },
    user(cookieHeader) {
      const token = /(?:^|;\s*)desk_session=([0-9a-f]{64})/.exec(cookieHeader ?? '')?.[1]; const s = token && sessions.get(token);
      if (!s) return null; if (Date.now() > s.until) { sessions.delete(token); return null; } return s.user;
    },
  };
}
