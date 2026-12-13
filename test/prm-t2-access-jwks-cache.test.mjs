// PRM-T2 [sev:critical] Dev Desk T-0128: the certs cache: one fetch per refetchGapMs for any reason, fail closed when stale.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 cold verify = 1 fetch; verifies within ttl reuse it; the certs URL is only https://<teamDomain>/cdn-cgi/access/certs.
// §2 an unknown kid refetches once after the gap; a flood of unknown kids in the same second does not refetch again.
// §3 concurrent cold verifies share one in-flight fetch.
// §4 a failed fetch is certs_down, is not retried inside the gap, and does not drop still-fresh keys.
// §5 past ttl with the fetch failing = certs_down (fail closed); a rotated key is picked up after the gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEAM, AUD, NOW, jwks, claims, sign, countingFetch } from './fixtures/fake-access.mjs';

let A = null;
try { A = await import('../src/access.mjs'); } catch { /* red until W1 */ }
const URL_OK = `https://${TEAM}/cdn-cgi/access/certs`;
const EMAILS = { 'person@example.test': 'owner' };
const FAR = Math.floor(NOW / 1000) + 86400 * 3;
const tok = (kid = 'k1') => sign(claims({ exp: FAR }), { kid });
function world(over = {}, fetchJson = countingFetch()) {
  assert.ok(A, 'src/access.mjs exists'); assert.equal(typeof A.openAccess, 'function', 'openAccess exported');
  const clock = { t: NOW }; const access = A.openAccess({ teamDomain: TEAM, aud: AUD, emails: EMAILS, fetchJson, now: () => clock.t, ...over });
  return { clock, access, fetchJson, at: (ms) => { clock.t = NOW + ms; } };
}

test('PRM-T2 §1 a cold verify fetches once; ten more inside the ttl fetch nothing; every fetch goes to the one certs URL', async () => {
  const w = world();
  assert.equal((await w.access.verify(tok())).ok, true); assert.equal(w.fetchJson.calls.length, 1);
  for (let i = 0; i < 10; i++) { w.at(i * 1000); assert.equal((await w.access.verify(tok())).ok, true); }
  assert.equal(w.fetchJson.calls.length, 1);
  assert.ok(w.fetchJson.calls.every((u) => u === URL_OK), w.fetchJson.calls.join());
});

test('PRM-T2 §2 an unknown kid after 61 s refetches exactly once; 50 random kids in the same second do not refetch again', async () => {
  const w = world();
  await w.access.verify(tok()); assert.equal(w.fetchJson.calls.length, 1);
  w.at(30_000);
  assert.equal((await w.access.verify(tok('stranger'))).reason, 'unknown_kid'); assert.equal(w.fetchJson.calls.length, 1, 'inside the gap: no refetch, still refused');
  w.at(61_000);
  assert.equal((await w.access.verify(tok('stranger'))).reason, 'unknown_kid'); assert.equal(w.fetchJson.calls.length, 2, 'after the gap: one refetch');
  for (let i = 0; i < 50; i++) assert.equal((await w.access.verify(tok(`r${Math.random().toString(36).slice(2)}${i}`))).reason, 'unknown_kid');
  assert.equal(w.fetchJson.calls.length, 2, 'a flood of random kids costs no more fetches');
  assert.ok(w.fetchJson.calls.every((u) => u === URL_OK));
  assert.equal((await w.access.verify(tok())).ok, true, 'the known kid still works');
});

test('PRM-T2 §3 five concurrent cold verifies share one fetch', async () => {
  const f = countingFetch(async () => { await new Promise((r) => setTimeout(r, 25)); return jwks('k1'); });
  const w = world({}, f);
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => w.access.verify(tok())));
  assert.deepEqual(rs.map((r) => r.ok), [true, true, true, true, true]); assert.equal(f.calls.length, 1);
});

test('PRM-T2 §4 a cold fetch that fails is certs_down, and the next verify inside the gap does not fetch again', async () => {
  const f = countingFetch(); f.failure = new Error('network');
  const w = world({}, f);
  assert.equal((await w.access.verify(tok())).reason, 'certs_down'); assert.equal(f.calls.length, 1);
  w.at(10_000); assert.equal((await w.access.verify(tok())).reason, 'certs_down'); assert.equal(f.calls.length, 1, 'gap rule: no second fetch inside 60 s');
  f.failure = null; w.at(61_000);
  assert.equal((await w.access.verify(tok())).ok, true); assert.equal(f.calls.length, 2, 'one fetch once the gap has passed');
});

test('PRM-T2 §4 a failed refetch does not drop keys that are still fresh', async () => {
  const w = world();
  await w.access.verify(tok()); w.fetchJson.failure = new Error('network'); w.at(61_000);
  assert.equal((await w.access.verify(tok('stranger'))).reason, 'certs_down', 'unknown kid + failing fetch');
  assert.equal(w.fetchJson.calls.length, 2);
  w.at(62_000); assert.equal((await w.access.verify(tok())).ok, true, 'the cached key still verifies');
  assert.equal(w.fetchJson.calls.length, 2);
});

test('PRM-T2 §5 past the ttl with the fetch failing is certs_down (fail closed); the default ttl is an hour', async () => {
  const w = world();
  await w.access.verify(tok()); w.at(3_599_000); assert.equal((await w.access.verify(tok())).ok, true, 'just inside an hour');
  assert.equal(w.fetchJson.calls.length, 1);
  w.fetchJson.failure = new Error('network'); w.at(3_601_000);
  assert.deepEqual(await w.access.verify(tok()), { ok: false, reason: 'certs_down' });
  assert.equal(w.fetchJson.calls.length, 2); assert.ok(w.fetchJson.calls.every((u) => u === URL_OK));
  w.fetchJson.failure = null; w.at(3_700_000); assert.equal((await w.access.verify(tok())).ok, true, 'recovers when the fetch works');
});

test('PRM-T2 §5 a custom ttlMs and refetchGapMs are honoured', async () => {
  const w = world({ ttlMs: 5000, refetchGapMs: 1000 });
  await w.access.verify(tok()); w.at(4000); await w.access.verify(tok()); assert.equal(w.fetchJson.calls.length, 1);
  w.at(5001); await w.access.verify(tok()); assert.equal(w.fetchJson.calls.length, 2, 'past a 5 s ttl');
  w.at(5500); assert.equal((await w.access.verify(tok('stranger'))).reason, 'unknown_kid'); assert.equal(w.fetchJson.calls.length, 2, 'inside a 1 s gap');
  w.at(6100); await w.access.verify(tok('stranger')); assert.equal(w.fetchJson.calls.length, 3, 'past a 1 s gap');
});

test('PRM-T2 §5 a rotated key is picked up by the one refetch an unknown kid is allowed', async () => {
  let n = 0; const f = countingFetch(() => (n++ === 0 ? jwks('k1') : jwks('k2')));
  const w = world({}, f);
  assert.equal((await w.access.verify(tok('k1'))).ok, true);
  w.at(61_000); assert.equal((await w.access.verify(tok('k2'))).ok, true); assert.equal(f.calls.length, 2);
});
