// Fixture for T-0128 (PRM-T1..T11): real RS256 Cloudflare-Access-style tokens from keys made at import. No network, no files.
// Test hosts only: example.test. Never a real team, audience or address.
import { generateKeyPairSync, createSign, createHmac } from 'node:crypto';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEYS = { good: pair(), other: pair() };
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

export const TEAM = 'team.example.test';
export const AUD = 'aud-test-1';
export const NOW = Date.now();                       // the clock tests inject as now = () => NOW + offset
export const PUBLIC_PEM = KEYS.good.publicKey.export({ type: 'spki', format: 'pem' });

export const jwk = (kid = 'k1', key = 'good', extra = {}) => ({ ...KEYS[key].publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig', ...extra });
export const jwks = (kid = 'k1') => ({ keys: [jwk(kid)] });

export const claims = (over = {}) => ({ iss: `https://${TEAM}`, aud: [AUD], email: 'person@example.test', exp: Math.floor(NOW / 1000) + 600, ...over });

// A real token. alg only changes the header; the signature is always RSA-SHA256 by the chosen key.
export function sign(payload, { kid = 'k1', alg = 'RS256', key = 'good' } = {}) {
  const head = `${b64({ alg, typ: 'JWT', kid })}.${b64(payload)}`;
  const sig = createSign('RSA-SHA256').update(head).sign(KEYS[key].privateKey).toString('base64url');
  return `${head}.${sig}`;
}
// Header with any shape, for the bad_format cases.
export const signRaw = (header, payload) => {
  const head = `${b64(header)}.${b64(payload)}`;
  return `${head}.${createSign('RSA-SHA256').update(head).sign(KEYS.good.privateKey).toString('base64url')}`;
};
// Algorithm confusion: HS256 with the public key's PEM as the secret.
export function signHS256WithPublicPem(payload, kid = 'k1') {
  const head = `${b64({ alg: 'HS256', typ: 'JWT', kid })}.${b64(payload)}`;
  return `${head}.${createHmac('sha256', PUBLIC_PEM).update(head).digest('base64url')}`;
}
// alg none. The signature part is junk but well formed, so the alg check (not the format check) is what refuses it.
export const unsigned = (payload, kid = 'k1') => `${b64({ alg: 'none', typ: 'JWT', kid })}.${b64(payload)}.AAAA`;

// A fetchJson for openAccess: counts urls, answers responder(url) (default the good key as k1), and can be made to fail.
export function countingFetch(responder = () => jwks('k1')) {
  const f = async (url) => {
    f.calls.push(url);
    if (f.failure) throw f.failure instanceof Error ? f.failure : new Error('certs down');
    return responder(url);
  };
  f.calls = []; f.failure = null;
  return f;
}
