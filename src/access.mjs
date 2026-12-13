// Cloudflare Access gate: verifies the signed JWT the tunnel's front door adds to each request.
// node:crypto only. verify() never throws and never logs; it answers { ok, email, user } or { ok:false, reason }.
// Δ 2026-12-13 (T-0128): new. The certs URL comes from config only, never from the token.
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';

const B64U = /^[A-Za-z0-9_-]+$/;
const dec = (s) => { try { const o = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; } };

export function openAccess({ teamDomain, aud, emails, fetchJson, now = Date.now, ttlMs = 3600000, refetchGapMs = 60000 } = {}) {
  const bad = (k) => { throw new Error(`access config: ${k}`); };
  if (typeof teamDomain !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(teamDomain)) bad('teamDomain');
  if (typeof aud !== 'string' || !aud) bad('aud');
  if (!emails || typeof emails !== 'object' || Array.isArray(emails) || !Object.keys(emails).length) bad('emails');
  if (typeof fetchJson !== 'function') bad('fetchJson');
  const byEmail = new Map(Object.entries(emails).map(([e, u]) => [e.toLowerCase(), u]));
  const certsUrl = `https://${teamDomain}/cdn-cgi/access/certs`;
  const iss = `https://${teamDomain}`;

  let keys = new Map(); let fetchedAt = null; let lastTry = null; let inflight = null;
  const fresh = () => keys.size > 0 && fetchedAt !== null && now() - fetchedAt < ttlMs;
  const gapOpen = () => lastTry === null || now() - lastTry >= refetchGapMs;
  const refetch = () => {
    if (inflight) return inflight;
    lastTry = now();
    inflight = (async () => {
      try {
        const doc = await fetchJson(certsUrl); const next = new Map();
        for (const k of (Array.isArray(doc?.keys) ? doc.keys : []).slice(0, 20)) {
          if (!k || k.kty !== 'RSA' || typeof k.kid !== 'string' || !k.kid) continue;
          if (k.use !== undefined && k.use !== 'sig') continue;
          if (k.alg !== undefined && k.alg !== 'RS256') continue;
          try { next.set(k.kid, createPublicKey({ key: k, format: 'jwk' })); } catch { /* unusable key */ }
        }
        if (!next.size) return false;
        keys = next; fetchedAt = now(); return true;
      } catch { return false; /* a failed fetch keeps whatever is still fresh */ }
    })().finally(() => { inflight = null; });
    return inflight;
  };

  async function verify(token) {
    try {
      if (typeof token !== 'string' || !token) return { ok: false, reason: 'no_token' };
      const parts = token.split('.');
      if (token.length > 8192 || parts.length !== 3 || !parts.every((p) => B64U.test(p))) return { ok: false, reason: 'bad_format' };
      const [h, p, s] = parts; const head = dec(h); const pay = dec(p);
      if (!head || !pay || typeof head.kid !== 'string' || head.kid.length < 1 || head.kid.length > 128) return { ok: false, reason: 'bad_format' };
      if (head.alg !== 'RS256') return { ok: false, reason: 'bad_alg' };
      if (!fresh() || !keys.has(head.kid)) {
        if (inflight || gapOpen()) { if (!(await refetch()) && !(fresh() && keys.has(head.kid))) return { ok: false, reason: 'certs_down' }; }
        if (!fresh()) return { ok: false, reason: 'certs_down' };
      }
      const key = keys.get(head.kid);
      if (!key) return { ok: false, reason: 'unknown_kid' };
      if (!cryptoVerify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return { ok: false, reason: 'bad_signature' };
      if (pay.iss !== iss) return { ok: false, reason: 'bad_iss' };
      const auds = Array.isArray(pay.aud) ? pay.aud : [pay.aud];
      if (!auds.includes(aud)) return { ok: false, reason: 'bad_aud' };
      const t = now();
      if (typeof pay.exp !== 'number' || !Number.isFinite(pay.exp) || pay.exp * 1000 <= t) return { ok: false, reason: 'expired' };
      for (const k of ['nbf', 'iat']) if (pay[k] !== undefined && (typeof pay[k] !== 'number' || pay[k] * 1000 > t + 60000)) return { ok: false, reason: 'not_yet' };
      const email = typeof pay.email === 'string' ? pay.email.toLowerCase() : null;
      if (!email || !byEmail.has(email)) return { ok: false, reason: 'bad_email' };
      return { ok: true, email, user: byEmail.get(email) };
    } catch { return { ok: false, reason: 'bad_format' }; }
  }
  return { verify };
}

// The one network call: https only, 5 s, 64 KB, JSON. Throws on any failure.
export async function httpsJson(url) {
  if (!/^https:\/\//i.test(String(url))) throw new Error('https only');
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!res.ok) throw new Error(`status ${res.status}`);
  const chunks = []; let n = 0;
  for await (const c of res.body) { n += c.length; if (n > 65536) throw new Error('too big'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
