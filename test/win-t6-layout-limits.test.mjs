// WIN-T6 [sev:critical] Dev Desk T-0218: what the layout route refuses, and that a refusal writes nothing.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable"
// §1 a bad tab, id, value or body is 400 bad_layout · §2 the counts: 24 tabs, 64 ids · §3 a record over 32768 and a body over 65536 characters is 413
// §4 public: no session 401, another site 403 before the body is read, a plain form post refused · §5 an agent is refused 403 person_only
// §6 60 writes a minute per person, then 429 · §7 names of the language's own (__proto__) reach nobody
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutDesk } from './fixtures/layout-desk.mjs';

const FULL = 'i'.repeat(64);
const is = (r, status, error, why = '') => { assert.equal(r.status, status, `${why} ${r.text}`); if (error) assert.equal(r.json.error, error, why); };
const kept = async (d, pages, who = 'owner1') => assert.deepEqual((await d.get(who)).json.pages, pages, 'nothing was written');

test('WIN-T6 §1 a bad tab, id, value or body is 400 bad_layout and writes nothing', async (t) => {
  const d = await layoutDesk(t); const set = (v, id = 'a', tab = 'system') => ({ tab, set: { [id]: v } }); const cell = { x: 0, y: 0, w: 6, h: 6 };
  const bad = { 'id with a slash': set(1, 'a/b'), 'empty id': set(1, ''), 'id of 65': set(1, `${FULL}i`), 'id with markup': set(1, '<b>'), 'bad tab': set(1, 'a', 'a/b'), 'no tab': { set: { a: 1 } }, 'tab not a word': set(1, 'a', 7),
    text: set('700'), yes: set(true), list: set([1, 2, 3, 4]), 'extra field': set({ ...cell, z: 1 }), 'missing field': set({ x: 0, y: 0, w: 6 }), fraction: set({ ...cell, w: 6.5 }), negative: set({ ...cell, x: -1 }),
    'cell over 500': set({ ...cell, y: 501 }), 'text in a cell': set({ ...cell, h: '6' }), 'good beside bad': { tab: 'system', set: { ok: 5, bad: 'x' } }, 'set is a list': { tab: 'system', set: [1] }, 'set is null': { tab: 'system', set: null }, empty: {}, 'body is a list': [], 'reset of a word': { reset: 'some' } };
  for (const [why, body] of Object.entries(bad)) is(await d.post('owner1', body), 400, 'bad_layout', why);
  is(await d.post('owner1', '{"tab":"system","set":{"a":1e999}}'), 400, 'bad_layout', 'a number without end');
  is(await d.post('owner1', '{not json'), 400, null, 'not JSON'); is(await d.post('owner1', 'null'), 400, null, 'null');
  await kept(d, {});
  is(await d.post('owner1', set({ x: 0, y: 500, w: 12, h: 500 }, FULL)), 200, null, 'the edges are fine: 64 characters, 500 cells');
});

test('WIN-T6 §2 at most 64 windows on a tab and 24 tabs', async (t) => {
  const d = await layoutDesk(t); const ids = (n, from = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i + from}`, i]));
  is(await d.post('owner1', { tab: 'desk', set: ids(65) }), 400, 'bad_layout', '65 at once'); await kept(d, {});
  is(await d.post('owner1', { tab: 'desk', set: ids(64) }), 200); is(await d.post('owner1', { tab: 'desk', set: ids(1, 64) }), 400, 'bad_layout', 'the 65th later');
  is(await d.post('owner1', { tab: 'desk', set: { w0: 9 } }), 200, null, 'a full tab still changes');
  for (let i = 1; i < 24; i++) is(await d.post('owner1', { tab: `t${i}`, set: { a: 1 } }), 200, null, `tab ${i + 1}`);
  is(await d.post('owner1', { tab: 't24', set: { a: 1 } }), 400, 'bad_layout', 'the 25th tab');
  const { pages } = (await d.get('owner1')).json; assert.equal(Object.keys(pages).length, 24); assert.equal(Object.keys(pages.desk).length, 64); assert.equal(pages.desk.w0, 9);
});

test('WIN-T6 §3 a record over 32768 characters and a body over 65536 are 413 and change nothing', async (t) => {
  const d = await layoutDesk(t); const cell = { x: 100, y: 100, w: 100, h: 100 };
  const big = (tab) => ({ tab, set: Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`${String(i).padStart(2, '0')}${'k'.repeat(62)}`, cell])) });
  const one = JSON.stringify(big('t0').set).length; const fit = Math.floor(32768 / (one + 6)); assert.ok(fit >= 3 && fit < 24, `the case needs several tabs, got ${fit}`);
  for (let i = 0; i < fit; i++) is(await d.post('owner1', big(`t${i}`)), 200, null, `tab ${i} fits`);
  const before = (await d.get('owner1')).json; is(await d.post('owner1', big('last')), 413, 'too_big'); assert.deepEqual((await d.get('owner1')).json, before);
  is(await d.post('owner1', JSON.stringify({ tab: 'desk', set: { a: 1 } }) + ' '.repeat(65536)), 413, 'too_big', 'body'); assert.deepEqual((await d.get('owner1')).json, before);
});

test('WIN-T6 §4 public: 401 without a session, 403 from another site before the body is read, no plain form post', async (t) => {
  const d = await layoutDesk(t); const cookie = await d.login('owner1'); const body = { tab: 'desk', set: { drawer: 700 } };
  is(await d.pub(null, 'GET'), 401); is(await d.pub(null, 'POST', body), 401); is(await d.pub(null, 'POST', body, { 'x-desk-user': 'owner1' }), 401, null, 'a name in a header signs nobody in');
  for (const origin of ['https://evil.example.test', 'null', `http://127.0.0.1.evil.example.test:${d.open}`]) is(await d.pub(cookie, 'POST', body, { origin }), 403, 'bad_origin', origin);
  is(await d.pub(cookie, 'POST', '{not json', { origin: 'https://evil.example.test' }), 403, 'bad_origin', 'refused before the body is read');
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) { const r = await d.pub(cookie, 'POST', body, { 'content-type': type }); assert.ok([400, 403, 415].includes(r.status), `${type} ${r.status}`); }
  await kept(d, {});
  is(await d.pub(cookie, 'POST', body, { origin: `http://127.0.0.1:${d.open}` }), 200, null, 'its own page'); await kept(d, { desk: { drawer: 700 } });
});

test('WIN-T6 §5 only a person has a layout: an agent is 403 person_only, an unknown name 403', async (t) => {
  const d = await layoutDesk(t);
  is(await d.get('agent1'), 403, 'person_only'); is(await d.post('agent1', { tab: 'desk', set: { drawer: 700 } }), 403, 'person_only'); is(await d.get('nobody'), 403, 'unknown_user');
});

test('WIN-T6 §6 60 writes a minute per person, then 429; reads and other people go on', async (t) => {
  const d = await layoutDesk(t);
  for (let i = 1; i <= 60; i++) is(await d.post('owner1', { tab: 'desk', set: { drawer: 400 + i } }), 200, null, `write ${i}`);
  is(await d.post('owner1', { tab: 'desk', set: { drawer: 999 } }), 429, 'rate_limited');
  assert.equal((await d.get('owner1')).json.pages.desk.drawer, 460); is(await d.post('person2', { tab: 'desk', set: { drawer: 500 } }), 200);
});

test('WIN-T6 §7 __proto__, constructor and toString as a tab or an id break nothing and reach nobody', async (t) => {
  const d = await layoutDesk(t);
  for (const w of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) for (const raw of [`{"tab":"${w}","set":{"polluted":7}}`, `{"tab":"desk","set":{"${w}":7}}`, `{"tab":"${w}","reset":true}`]) {
    const r = await d.post('owner1', raw); assert.ok([200, 400].includes(r.status), `${raw}: ${r.status} ${r.text}`); assert.equal({}.polluted, undefined);
  }
  is(await d.post('owner1', { tab: 'desk', set: { drawer: 700 } }), 200); assert.equal((await d.get('owner1')).json.pages.desk.drawer, 700); await kept(d, {}, 'person2');
});
