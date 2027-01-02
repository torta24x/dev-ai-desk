// DCD-T8 [sev:high] Dev Desk T-0450: the command `desk decide`: list, set with and without a question, clear, and the usage text.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T8 s1 list: the printed JSON, one { key, agent, status, waits, state, url? } for each key of the board's decisions, by key. s2 set: the exact body, with and without question words.
// DCD-T8 s3 clear: decide null. s4 a bad key and a key alone: the usage text, exit code 2, nothing sent.
// Planted faults and the assert that catches each one:
//  clear sends {} in place of null                   -> s3 the body is exactly { fields: { decide: null } }
//  the question is sent as an empty text             -> s2 "no question key when none was given"
//  a bad key goes to the desk                        -> s4 nothing sent, exit 2
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { CONFIG } from './helpers/jcl-kit.mjs';
import { clean, desk, href, json, tapDesk } from './helpers/dcd-kit.mjs';

clean();
const URL1 = href('t8');

test('DCD-T8 s1 desk decide prints the list by key, with only the keys of an entry', async (t) => {
  const store = openStore(':memory:', CONFIG({ decisions: { hosts: ['claude.ai'] } }));
  const make = (name) => store.createTicket({ version: 'V', category: 'Rooms', feature: 'F', name, ownerWords: name, prompt: 'Build it.' }, 'owner').key;
  const [a, b, c, d] = ['one', 'two', 'three', 'four'].map(make); for (const k of [a, b, c, d]) store.update(k, { agent: 'manager' }, 'manager');
  store.update(d, { fields: { blocker: { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' } } }, 'owner'); store.update(a, { fields: { decide: { url: URL1, question: 'Pick one?' } } }, 'owner');
  const server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const r = await desk(['decide'], { DESK_URL: `http://127.0.0.1:${server.address().port}`, DESK_USER: 'manager' }); assert.equal(r.status, 0, r.out + r.err);
  const list = JSON.parse(r.out); assert.ok(Array.isArray(list)); assert.deepEqual(list.map((x) => x.key), [a, d], 'by key, only tickets with an entry (b and c have none)');
  assert.deepEqual(list[0], { key: a, agent: 'manager', status: 'inbox', waits: 'page', state: 'link', url: URL1 }); assert.deepEqual(list[1], { key: d, agent: 'manager', status: 'inbox', waits: 'blocker', state: 'missing' }); assert.ok(!('url' in list[1]));
  const quiet = openStore(':memory:', CONFIG()); quiet.createTicket({ version: 'V', category: 'Rooms', feature: 'F', name: 'x', ownerWords: 'x', prompt: 'x' }, 'owner');
  const s2 = createDeskServer(quiet); await new Promise((r2) => s2.listen(0, '127.0.0.1', r2)); t.after(() => { s2.closeAllConnections(); s2.close(); });
  const e = await desk(['decide'], { DESK_URL: `http://127.0.0.1:${s2.address().port}`, DESK_USER: 'manager' }); assert.equal(e.status, 0, e.out + e.err); assert.deepEqual(JSON.parse(e.out), [], 'no decisions key on the board: an empty list');
});

test('DCD-T8 s2 desk decide T-n <url> [words]: PATCH with the exact body', async (t) => {
  const tap = await tapDesk(t, {}); const env = { DESK_URL: tap.url, DESK_USER: 'manager' };
  const a = await desk(['decide', 'T-0001', URL1, 'Which', 'colour', 'for', 'the', 'lamp?'], env); assert.equal(a.status, 0, a.out + a.err);
  const b = await desk(['decide', 'T-0002', URL1], env); assert.equal(b.status, 0, b.out + b.err);
  assert.deepEqual(json(tap.seen.map((x) => [x.method, x.path, x.body])), [['PATCH', '/api/tickets/T-0001', { fields: { decide: { url: URL1, question: 'Which colour for the lamp?' } } }], ['PATCH', '/api/tickets/T-0002', { fields: { decide: { url: URL1 } } }]]);
  assert.ok(!('question' in tap.seen[1].body.fields.decide), 'no question key when none was given');
});

test('DCD-T8 s3 desk decide T-n - clears with null', async (t) => {
  const tap = await tapDesk(t, {}); const r = await desk(['decide', 'T-0001', '-'], { DESK_URL: tap.url, DESK_USER: 'manager' }); assert.equal(r.status, 0, r.out + r.err);
  assert.equal(tap.seen.length, 1); assert.equal(tap.seen[0].method, 'PATCH'); assert.equal(tap.seen[0].path, '/api/tickets/T-0001'); assert.deepEqual(tap.seen[0].body, { fields: { decide: null } });
});

test('DCD-T8 s4 a key that is no T-number, or a key with no second word: the usage text, exit 2, nothing sent', async (t) => {
  const tap = await tapDesk(t, {}); const env = { DESK_URL: tap.url, DESK_USER: 'manager' };
  for (const args of [['decide', 'T-0001'], ['decide', 'abc', URL1], ['decide', '0001', URL1], ['decide', 't-0001', URL1], ['decide', 'T-', URL1], ['decide', 'T-0001x', URL1], ['decide', 'T-0001 ', '-'], ['decide', '-']]) {
    const r = await desk(args, env); assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}${r.err}`); assert.match(r.err, /usage: desk decide/, args.join(' '));
  }
  assert.equal(tap.seen.length, 0, 'nothing is sent');
});
