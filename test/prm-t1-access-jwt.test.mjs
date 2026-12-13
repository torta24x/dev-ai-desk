// PRM-T1 [sev:critical] Dev Desk T-0128: openAccess verifies a Cloudflare Access token: every refusal reason, in order, and bad config.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 a good token is ok and names the desk user.
// §2 the eleven reasons, each on its own token.
// §3 the order of the checks (format before alg before certs, signature before claims, iss, aud, exp, nbf, email).
// §4 alg none and HS256 signed with the public key's PEM are refused before any key is fetched.
// §5 openAccess refuses bad config and names only the key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSign } from 'node:crypto';
import { TEAM, AUD, NOW, PUBLIC_PEM, jwks, claims, sign, signRaw, signHS256WithPublicPem, unsigned, countingFetch } from './fixtures/fake-access.mjs';

let A = null;
try { A = await import('../src/access.mjs'); } catch { /* red until W1 */ }
const mod = () => { assert.ok(A, 'src/access.mjs exists'); assert.equal(typeof A.openAccess, 'function', 'openAccess exported'); return A; };
const EMAILS = { 'Person@Example.test': 'owner', 'other@example.test': 'amrit' };
const open = (over = {}) => { const fetchJson = over.fetchJson ?? countingFetch(); return { fetchJson, access: mod().openAccess({ teamDomain: TEAM, aud: AUD, emails: EMAILS, fetchJson, now: () => NOW, ...over }) }; };
const verify = async (token, over) => { const o = open(over); return { ...o, r: await o.access.verify(token) }; };
const SEC = Math.floor(NOW / 1000);
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');

test('PRM-T1 §1 a good token is ok, with the email and the desk user of that email (email keys are lower-cased at open)', async () => {
  const { r, fetchJson } = await verify(sign(claims({ email: 'PERSON@example.test' })));
  assert.equal(r.ok, true); assert.equal(r.user, 'owner'); assert.equal(r.email.toLowerCase(), 'person@example.test');
  assert.equal(fetchJson.calls.length, 1);
  assert.equal((await verify(sign(claims({ email: 'other@example.test' })))).r.user, 'amrit');
});

test('PRM-T1 §2 no_token: missing, not a string, empty', async () => {
  for (const t of [undefined, null, '', 42, {}, ['a.b.c']]) assert.deepEqual((await verify(t)).r, { ok: false, reason: 'no_token' }, String(t));
});

test('PRM-T1 §2 bad_format: too long, wrong part count, bad characters, header or payload not a JSON object, kid not a string of 1..128 chars', async () => {
  const good = sign(claims()); const [h, p, s] = good.split('.');
  const cases = {
    'over 8192 chars': 'a'.repeat(8193),
    'two parts': `${h}.${p}`, 'four parts': `${good}.${s}`, 'empty signature': `${h}.${p}.`,
    'bad character': `${h}.${p}.${s}$`, 'plus sign': `${h}.${p}.a+b`,
    'header not json': `${Buffer.from('notjson').toString('base64url')}.${p}.${s}`,
    'header an array': `${b64(['RS256'])}.${p}.${s}`, 'header null': `${b64(null)}.${p}.${s}`,
    'payload not json': `${h}.${Buffer.from('notjson').toString('base64url')}.${s}`,
    'payload an array': `${h}.${b64([1])}.${s}`, 'payload a string': `${h}.${b64('x')}.${s}`,
    'kid a number': signRaw({ alg: 'RS256', kid: 5 }, claims()), 'kid missing': signRaw({ alg: 'RS256' }, claims()),
    'kid empty': signRaw({ alg: 'RS256', kid: '' }, claims()), 'kid 129 chars': signRaw({ alg: 'RS256', kid: 'k'.repeat(129) }, claims()),
  };
  for (const [name, token] of Object.entries(cases)) assert.deepEqual((await verify(token)).r, { ok: false, reason: 'bad_format' }, name);
  assert.equal((await verify(signRaw({ alg: 'RS256', kid: 'k'.repeat(128) }, claims()))).r.reason, 'unknown_kid', 'a 128 char kid is well formed');
});

test('PRM-T1 §2 bad_alg: header alg must be exactly RS256 (none, HS256, RS384, ES256, lower case all refused)', async () => {
  for (const alg of ['none', 'HS256', 'RS384', 'ES256', 'rs256', 'RS512']) {
    const { r, fetchJson } = await verify(sign(claims(), { alg }));
    assert.deepEqual(r, { ok: false, reason: 'bad_alg' }, alg); assert.equal(fetchJson.calls.length, 0, `${alg}: refused before any key fetch`);
  }
});

test('PRM-T1 §2 certs_down: the fetch fails, throws, returns no keys, or only keys that are not usable', async () => {
  const token = sign(claims());
  const f1 = countingFetch(); f1.failure = new Error('network');
  assert.equal((await verify(token, { fetchJson: f1 })).r.reason, 'certs_down');
  for (const body of [{ keys: [] }, {}, null, 'junk', { keys: 5 }, { keys: [{ kty: 'EC', kid: 'k1', crv: 'P-256', x: 'a', y: 'b' }] }]) {
    assert.deepEqual((await verify(token, { fetchJson: countingFetch(() => body) })).r, { ok: false, reason: 'certs_down' }, JSON.stringify(body));
  }
  const enc = { ...jwks('k1').keys[0], use: 'enc' }; const rs384 = { ...jwks('k1').keys[0], alg: 'RS384' }; const noKid = { ...jwks('k1').keys[0], kid: 7 };
  assert.equal((await verify(token, { fetchJson: countingFetch(() => ({ keys: [enc, rs384, noKid] })) })).r.reason, 'certs_down', 'no usable key');
});

test('PRM-T1 §2 unknown_kid: the kid is not among the keys after the fetch', async () => {
  const { r, fetchJson } = await verify(sign(claims(), { kid: 'nope' }));
  assert.deepEqual(r, { ok: false, reason: 'unknown_kid' }); assert.equal(fetchJson.calls.length, 1);
  const good = jwks('k1').keys[0];
  assert.equal((await verify(sign(claims(), { kid: 'k9' }), { fetchJson: countingFetch(() => ({ keys: [good, { ...good, kid: 'k9', use: 'enc' }] })) })).r.reason, 'unknown_kid', 'a key not for signing is not used');
});

test('PRM-T1 §2 bad_signature: signed by another key, or the payload changed after signing', async () => {
  assert.deepEqual((await verify(sign(claims(), { key: 'other' }))).r, { ok: false, reason: 'bad_signature' });
  const [h, , s] = sign(claims()).split('.');
  assert.equal((await verify(`${h}.${b64(claims({ email: 'other@example.test' }))}.${s}`)).r.reason, 'bad_signature');
});

test('PRM-T1 §2 bad_iss, bad_aud', async () => {
  assert.deepEqual((await verify(sign(claims({ iss: 'https://other.example.test' })))).r, { ok: false, reason: 'bad_iss' });
  assert.equal((await verify(sign(claims({ iss: TEAM })))).r.reason, 'bad_iss', 'no scheme');
  assert.equal((await verify(sign(claims({ iss: undefined })))).r.reason, 'bad_iss', 'missing');
  for (const aud of ['other', ['other'], [], undefined, 5]) assert.deepEqual((await verify(sign(claims({ aud })))).r, { ok: false, reason: 'bad_aud' }, JSON.stringify(aud));
  assert.equal((await verify(sign(claims({ aud: AUD })))).r.ok, true, 'a string aud equal to the configured one');
  assert.equal((await verify(sign(claims({ aud: ['x', AUD, 'y'] })))).r.ok, true, 'an array that holds it');
});

test('PRM-T1 §2 expired: exp missing, not a number, or exp * 1000 <= now', async () => {
  for (const exp of [undefined, '9999999999', null, SEC - 1, SEC]) assert.deepEqual((await verify(sign(claims({ exp })))).r, { ok: false, reason: 'expired' }, String(exp));
  assert.equal((await verify(sign(claims({ exp: SEC + 1 })))).r.ok, true);
});

test('PRM-T1 §2 not_yet: nbf or iat more than 60 s ahead', async () => {
  assert.deepEqual((await verify(sign(claims({ nbf: SEC + 61 })))).r, { ok: false, reason: 'not_yet' });
  assert.deepEqual((await verify(sign(claims({ iat: SEC + 61 })))).r, { ok: false, reason: 'not_yet' });
  assert.equal((await verify(sign(claims({ nbf: SEC + 59, iat: SEC + 59 })))).r.ok, true, 'within the 60 s skew');
  assert.equal((await verify(sign(claims({ nbf: SEC - 5, iat: SEC - 5 })))).r.ok, true);
});

test('PRM-T1 §2 bad_email: not a string, or not a key of the email map', async () => {
  for (const email of [undefined, 5, null, 'stranger@example.test', '']) assert.deepEqual((await verify(sign(claims({ email })))).r, { ok: false, reason: 'bad_email' }, String(email));
});

test('PRM-T1 §3 the checks run in the listed order: the first failing one is the reason', async () => {
  const bad = { iss: 'https://other.example.test', aud: 'other', exp: SEC - 10, nbf: SEC + 500, email: 'stranger@example.test' };
  assert.equal((await verify(sign(claims(bad), { key: 'other' }))).r.reason, 'bad_signature', 'signature before every claim');
  assert.equal((await verify(sign(claims(bad)))).r.reason, 'bad_iss');
  assert.equal((await verify(sign(claims({ ...bad, iss: undefined, ...{ iss: `https://${TEAM}` } })))).r.reason, 'bad_aud');
  assert.equal((await verify(sign(claims({ ...bad, iss: `https://${TEAM}`, aud: AUD })))).r.reason, 'expired');
  assert.equal((await verify(sign(claims({ ...bad, iss: `https://${TEAM}`, aud: AUD, exp: SEC + 60 })))).r.reason, 'not_yet');
  assert.equal((await verify(sign(claims({ ...bad, iss: `https://${TEAM}`, aud: AUD, exp: SEC + 60, nbf: SEC })))).r.reason, 'bad_email');
  assert.equal((await verify(sign(claims(), { alg: 'none', key: 'other', kid: 'zz' }))).r.reason, 'bad_alg', 'alg before keys and signature');
});

test('PRM-T1 §4 alg none (junk signature) and HS256 signed with the public key PEM are refused, and no key is fetched', async () => {
  assert.ok(PUBLIC_PEM.includes('PUBLIC KEY'));
  for (const token of [unsigned(claims()), signHS256WithPublicPem(claims())]) {
    const { r, fetchJson } = await verify(token); assert.deepEqual(r, { ok: false, reason: 'bad_alg' }); assert.equal(fetchJson.calls.length, 0);
  }
  const bare = `${Buffer.from(JSON.stringify({ alg: 'none', kid: 'k1' })).toString('base64url')}.${b64(claims())}.`;
  assert.equal((await verify(bare)).r.ok, false, 'alg none with an empty signature');
  assert.equal((await verify(bare)).r.reason, 'bad_format');
});

test('PRM-T1 verify never throws, whatever it is given', async () => {
  const { access } = open();
  for (const t of [Symbol('x'), () => 1, { toString() { throw new Error('boom'); } }, 'a.b.c', '...', ' . . ', 'ey.ey.ey']) {
    const r = await access.verify(t); assert.equal(r.ok, false);
  }
  const f = countingFetch(); f.failure = new TypeError('x');
  assert.equal((await open({ fetchJson: f }).access.verify(sign(claims()))).ok, false);
});

test('PRM-T1 §5 openAccess throws "access config: <key>", naming the key and never the value', () => {
  const m = mod(); const ok = { teamDomain: TEAM, aud: AUD, emails: EMAILS, fetchJson: countingFetch() };
  const bad = [
    ['teamDomain', 'x.com/a'], ['teamDomain', 'HTTPS://X.COM'], ['teamDomain', 'https://x.com'], ['teamDomain', 'x.com:8443'], ['teamDomain', 'X.COM'], ['teamDomain', 'localhost'], ['teamDomain', null], ['teamDomain', ''], ['teamDomain', 'a..b.com'],
    ['aud', ''], ['aud', 5], ['aud', null], ['aud', undefined],
    ['emails', {}], ['emails', []], ['emails', null], ['emails', 'a@b.test'],
    ['fetchJson', undefined], ['fetchJson', 'x'],
  ];
  for (const [key, value] of bad) {
    assert.throws(() => m.openAccess({ ...ok, [key]: value }), (e) => e instanceof Error && e.message === `access config: ${key}`, `${key}=${JSON.stringify(value)}`);
  }
  assert.doesNotThrow(() => m.openAccess(ok));
  assert.throws(() => m.openAccess({ ...ok, teamDomain: 'secret-team.example.com/x' }), (e) => !e.message.includes('secret-team'));
});

test('PRM-T1 the module exports httpsJson, which refuses a URL that is not https without any network call', async () => {
  const m = mod(); assert.equal(typeof m.httpsJson, 'function');
  for (const url of ['http://example.test/x', 'ftp://example.test/x', 'file:///etc/passwd', 'not a url', '']) await assert.rejects(() => m.httpsJson(url), url);
});
