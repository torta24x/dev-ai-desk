// Machine tokens of the desk sign-in: one random token for each agent. The disk keeps only its sha256, so the
// token itself exists in clear once, in the answer of make(). A token proves an agent, never a person.
// Delta 2026-12-25 (T-0269): new file; the desk command proves who it is instead of only naming itself.
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { saveWhole, setAside } from './auth.mjs';

export const TOKEN = /^Bearer (dsk_[A-Za-z0-9_-]{43})$/;
const HASH = /^[0-9a-f]{64}$/;
const sha = (text) => createHash('sha256').update(text).digest();

// file: { agent: sha256 hex }, mode 0600. It is read at each check, so a new token needs no restart.
export function openTokens(file, { log = () => {} } = {}) {
  // A missing file or one that cannot be read holds no token. broken: its text or shape is no token file; error: the read failed.
  const read = () => {
    let text; try { text = readFileSync(file, 'utf8'); } catch (e) { return { rows: new Map(), error: e.code === 'ENOENT' ? null : e }; }
    try {
      const all = JSON.parse(text); if (all === null || typeof all !== 'object' || Array.isArray(all)) throw new Error('shape');
      return { rows: new Map(Object.entries(all).filter(([, h]) => typeof h === 'string' && HASH.test(h))) };
    } catch { return { rows: new Map(), broken: true }; }
  };
  const change = (edit) => {
    const { rows, broken, error } = read(); if (error) throw error; // whole, but closed to us now: writing would drop every other token
    edit(rows); if (broken) log(`the token file was broken and is kept as ${setAside(file)}: every other agent needs a new token`);
    saveWhole(file, JSON.stringify(Object.fromEntries(rows), null, 1));
  };
  // One hash under two names: nobody can say who is calling, so both are void.
  const doubled = (rows) => { const all = [...rows.values()]; return [...rows].filter(([, h]) => all.indexOf(h) !== all.lastIndexOf(h)).map(([agent]) => agent); };
  return {
    make(agent) { const raw = 'dsk_' + randomBytes(32).toString('base64url'); change((rows) => rows.set(agent, sha(raw).toString('hex'))); return raw; },
    drop(agent) { change((rows) => rows.delete(agent)); },
    // The same work for a missing, a wrong and a right token: hash it, then compare it with every row.
    check(header) {
      const raw = typeof header === 'string' && !header.endsWith('\n') ? TOKEN.exec(header)?.[1] : undefined;
      const got = sha(raw ?? ''); const hits = [];
      for (const [agent, hash] of read().rows) if (timingSafeEqual(got, Buffer.from(hash, 'hex')) && raw) hits.push(agent);
      return hits.length === 1 ? hits[0] : null;
    },
    agents: () => [...read().rows.keys()],
    doubles: () => doubled(read().rows),
  };
}

// Why a name may not act by token, or null when it may. Asked at each request: the file can change after the start.
export function tokenNameFault(config, name) {
  if (!(config?.users ?? []).includes(name)) return 'not_user';
  if ((config.owners ?? []).includes(name)) return 'owner';
  return (config.agents ?? []).includes(name) ? null : 'not_agent';
}
// The void names of a list. It never throws: one wrong row must not keep the desk from starting.
export const checkTokenNames = (config, names) => names.map((name) => ({ name, code: tokenNameFault(config, name) })).filter((r) => r.code);
