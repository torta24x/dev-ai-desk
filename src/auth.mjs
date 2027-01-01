// Sign-in for the public listener: per-person passcodes (scrypt, salted, never stored in clear),
// short-lived sessions held in memory, and a lockout after repeated wrong tries from one address.
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, openSync, closeSync, fsyncSync, rmSync, copyFileSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';

// Delta 2026-12-25 (T-0269): one way to write a secret file, for passcodes, tokens and sessions. A reader sees the old text or
// the new one, never half; both the text and the new name are on the disk before this returns, so a power cut cannot empty it.
export function saveWhole(file, text) {
  const folder = dirname(file); const aside = `${file}.${process.pid}.tmp`;
  const toDisk = (path, flags, write = () => {}) => { const fd = openSync(path, flags, 0o600); try { write(fd); fsyncSync(fd); } finally { closeSync(fd); } };
  mkdirSync(folder, { recursive: true, mode: 0o700 }); // a fresh board has no folder yet
  try { rmSync(aside, { force: true }); toDisk(aside, 'wx', (fd) => writeFileSync(fd, text)); renameSync(aside, file); } catch (e) { rmSync(aside, { force: true }); throw e; }
  try { toDisk(folder, 'r'); } catch (e) { throw Object.assign(e, { unsure: true }); } // the new file is in place, but a power cut could undo it
}
// A copy of a broken file for a person to look at. The file itself stays until the new one takes its place.
export function setAside(file) { const kept = `${file}.bad-${Date.now()}`; copyFileSync(file, kept); chmodSync(kept, 0o600); return kept; }

export function openPasscodes(file) {
  // Delta 2026-12-25 (T-0269 r3): a file that is JSON but no object, and an entry that is not salt:hash of the right length, are broken too. They are
  // said with a code and no text of the file, so no check passes on one, dies on one, or counts it.
  const ENTRY = /^[0-9a-f]{32}:[0-9a-f]{128}$/; // 16 bytes of salt, 64 of scrypt, as set() writes them
  const broken = (what) => Object.assign(new Error(`the passcode file is broken: ${what}`), { code: 'passcodes_broken' });
  const read = () => {
    const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    if (all === null || typeof all !== 'object' || Array.isArray(all)) throw broken('it is no list of names');
    return all;
  };
  const entryOf = (user) => { const all = read(); if (!Object.hasOwn(all, user)) return null; if (typeof all[user] !== 'string' || !ENTRY.test(all[user])) throw broken('an entry is no passcode'); return all[user]; };
  // Delta 2026-12-25 (T-0269): broken text must not keep the owner out: it is set aside and a new file starts. A file that
  // cannot be read at all (rights, disk) is another matter: that error goes to the caller and nothing is written.
  const put = (user, entry) => {
    const text = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
    let all; try { all = JSON.parse(text); } catch { all = null; }
    const whole = all !== null && typeof all === 'object' && !Array.isArray(all); if (!whole) all = {};
    all[user] = entry; const kept = whole ? null : setAside(file); saveWhole(file, JSON.stringify(all, null, 1)); return kept;
  };
  return {
    set(user, passcode) {
      if (String(passcode ?? '').length < 12) throw new Error('a passcode needs at least 12 characters');
      // Delta 2026-12-25 (T-0269): the slow hash comes first, so the file is read and written in one short step. Two runs at
      // once can still cross there: look again after the write, and when the other run took our entry away, write once more.
      const salt = randomBytes(16); const mine = `${salt.toString('hex')}:${scryptSync(passcode, salt, 64).toString('hex')}`;
      const kept = put(user, mine); let there; try { there = read()[user] === mine; } catch { there = false; }
      if (there) return { setAside: kept };
      try { return { setAside: put(user, mine) ?? kept }; } catch (e) { throw Object.assign(e, { unsure: true }); }
    },
    check(user, passcode) {
      const rec = entryOf(user); const fake = '00'.repeat(16) + ':' + '00'.repeat(64);
      const [salt, hash] = (rec ?? fake).split(':'); // same work whether or not the person exists
      const got = scryptSync(String(passcode ?? ''), Buffer.from(salt, 'hex'), 64);
      return Boolean(rec) && timingSafeEqual(got, Buffer.from(hash, 'hex'));
    },
    has: (user) => { const all = read(); return Object.hasOwn(all, user) && typeof all[user] === 'string' && ENTRY.test(all[user]); }, // a broken entry is no passcode
    // Changes whenever the passcode does, so a session can tell it was started under an old one.
    stamp: (user) => { const rec = entryOf(user); return rec ? createHash('sha256').update(rec).digest('hex') : null; },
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
    forgive(ip) { fails.delete(ip); }, // 2027-01-01 (T-0437): after a good reset link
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
