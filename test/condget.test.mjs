// DDI-T8 [sev:high] Dev Desk T-0099 (W2 wire): the page sends back the last ETag and, on a 304, reuses the answer it kept.
// Owner words (2026-12-06, verbatim): "that's going to be getting slower."
// Seam: public/condget.js run as the browser runs it (a plain script that sets DeskCondGet), with a fake fetch.
// §1 first GET keeps, second sends if-none-match and returns the kept answer on 304; a caller cannot change the kept copy
// §2 a 200 replaces the kept answer; a 403 or a thrown fetch drops it
// §3 kept per URL and per user; anything but a GET passes through untouched
// §4 memory only: nothing is read from or written to localStorage or sessionStorage
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'condget.js'), 'utf8');

// A browser-like box whose storage records every touch, and a fake server answering from a script of replies.
function rig() {
  const touched = []; const spy = (name) => new Proxy({}, { get: (_, k) => { touched.push(`${name}.${String(k)}`); return () => null; } });
  const box = { localStorage: spy('localStorage'), sessionStorage: spy('sessionStorage') };
  vm.runInNewContext(SRC, box);
  const sent = []; const replies = [];
  const fetch = async (url, opts = {}) => {
    sent.push({ url, method: opts.method ?? 'GET', inm: opts.headers?.['if-none-match'] ?? null, user: opts.headers?.['x-desk-user'] ?? null });
    const r = replies.shift(); if (r instanceof Error) throw r;
    const { status = 200, etag = null, body = null } = r;
    return new Response(status === 304 ? null : JSON.stringify(body), { status, headers: etag ? { etag } : {} });
  };
  const cg = box.DeskCondGet.create({ fetch });
  const get = (url, user = 'owner', opts = {}) => cg.fetch(url, { ...opts, headers: { 'x-desk-user': user, ...(opts.headers ?? {}) } });
  return { cg, get, sent, replies, touched };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('DDI-T8 §1 the second GET sends the kept ETag and a 304 hands back the kept answer, which no caller can change', async () => {
  const r = rig();
  r.replies.push({ etag: 'W/"a"', body: { tickets: [{ key: 'T-1' }] } }, { status: 304, etag: 'W/"a"' }, { status: 304, etag: 'W/"a"' });
  const first = await r.get('/api/board');
  assert.equal(first.status, 200); assert.deepEqual(plain(await first.json()), { tickets: [{ key: 'T-1' }] });
  assert.equal(r.sent[0].inm, null);
  const second = await r.get('/api/board');
  assert.equal(r.sent[1].inm, 'W/"a"');
  assert.equal(second.status, 200); assert.equal(second.ok, true);
  const got = await second.json(); assert.deepEqual(plain(got), { tickets: [{ key: 'T-1' }] });
  try { got.tickets.push({ key: 'T-bad' }); got.extra = 1; } catch { /* a frozen copy is fine too */ }
  assert.deepEqual(plain(await (await r.get('/api/board')).json()), { tickets: [{ key: 'T-1' }] }, 'a caller changed the kept answer');
});

test('DDI-T8 §2 a 200 replaces the kept answer; a 403 or a thrown fetch drops it', async () => {
  const r = rig();
  r.replies.push({ etag: 'W/"a"', body: { n: 1 } }, { etag: 'W/"b"', body: { n: 2 } }, { status: 304, etag: 'W/"b"' });
  await r.get('/api/flow'); const two = await r.get('/api/flow'); const three = await r.get('/api/flow');
  assert.deepEqual(r.sent.map((s) => s.inm), [null, 'W/"a"', 'W/"b"']);
  assert.deepEqual(plain(await two.json()), { n: 2 }); assert.deepEqual(plain(await three.json()), { n: 2 });

  r.replies.push({ status: 403, body: { error: 'unknown_user' } }, { etag: 'W/"c"', body: { n: 3 } });
  const refused = await r.get('/api/flow'); assert.equal(refused.status, 403); assert.deepEqual(plain(await refused.json()), { error: 'unknown_user' });
  await r.get('/api/flow'); assert.equal(r.sent.at(-1).inm, null, 'a refusal must drop the kept answer');

  r.replies.push(new Error('network down'), { etag: 'W/"d"', body: { n: 4 } });
  await assert.rejects(r.get('/api/flow'), /network down/);
  await r.get('/api/flow'); assert.equal(r.sent.at(-1).inm, null, 'a failed fetch must drop the kept answer');

  r.replies.push({ body: { n: 5 } }, { body: { n: 6 } }); // an answer without an ETag keeps nothing
  await r.get('/api/flow'); await r.get('/api/flow'); assert.equal(r.sent.at(-1).inm, null);
});

test('DDI-T8 §3 kept per URL and per user; anything but a GET passes through untouched', async () => {
  const r = rig();
  r.replies.push({ etag: 'W/"h"', body: { me: 'owner' } }, { etag: 'W/"m"', body: { me: 'manager' } }, { etag: 'W/"x"', body: [] },
    { status: 304 }, { status: 304 }, { status: 200, body: { ok: true } });
  await r.get('/api/board', 'owner'); await r.get('/api/board', 'manager'); await r.get('/api/flow/tasks', 'owner');
  assert.deepEqual(r.sent.map((s) => s.inm), [null, null, null]);
  const h = await r.get('/api/board', 'owner'); const m = await r.get('/api/board', 'manager');
  assert.deepEqual([r.sent[3].inm, r.sent[4].inm], ['W/"h"', 'W/"m"']);
  assert.deepEqual([plain(await h.json()).me, plain(await m.json()).me], ['owner', 'manager']);
  await r.get('/api/board', 'owner', { method: 'POST' });
  assert.deepEqual([r.sent[5].method, r.sent[5].inm], ['POST', null]);
});

test('DDI-T8 §4 the kept answers live in memory only', async () => {
  const r = rig();
  r.replies.push({ etag: 'W/"a"', body: { n: 1 } }, { status: 304 }, { status: 403, body: {} });
  await r.get('/api/board'); await r.get('/api/board'); await r.get('/api/board');
  assert.deepEqual(r.touched, []);
});
