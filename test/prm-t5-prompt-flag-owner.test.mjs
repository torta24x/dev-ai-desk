// PRM-T5 [sev:critical] Dev Desk T-0128: the prompt API is off on the public listener unless publicOn and access are both on; owners only; same-origin JSON only.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 publicOn false: public GET and POST answer 404 prompt_off before anything else; /api/board says prompt.on false.
// §2 the local listener is always on; /api/board says prompt.on true.
// §3 publicOn true without access.enabled is off on the public listener, with one console.warn.
// §4 public on: a non-owner is refused owner_only and audited; the agent reply route does not exist (404).
// §5 public POST (JSON text bodies; a body that is not JSON never reaches the route): content-type must be JSON and an Origin, when sent, must be the Host (or a configured extra host): bad_origin 403, audited.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promptDesk } from './fixtures/prompt-desk.mjs';

const NEW = { target: 'manager', text: 'Please add a dark mode' };

test('PRM-T5 §1 publicOn false: the public listener answers 404 prompt_off on every method and path, before any other check', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: false }); const me = await d.as('owner');
  for (const [method, path, body] of [['GET', '/api/prompts'], ['POST', '/api/prompts', NEW], ['GET', '/api/prompts/P-0001'], ['POST', '/api/prompts/P-0001/messages', { text: 'x' }], ['POST', '/api/prompts/P-0001/reply', { text: 'x' }]]) {
    const r = await me(method, path, body); assert.equal(r.status, 404, `${method} ${path}`); assert.equal(r.json.error, 'prompt_off', `${method} ${path}`);
  }
  const wrongType = await me('POST', '/api/prompts', JSON.stringify(NEW), { 'content-type': 'text/plain' }); assert.equal(wrongType.json.error, 'prompt_off', 'off beats the origin check');
  const guest = await (await d.as('guest'))('GET', '/api/prompts'); assert.equal(guest.json.error, 'prompt_off', 'off beats the owner check');
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: false });
  assert.deepEqual(d.audit().filter((r) => r.action === 'sent'), []);
});

test('PRM-T5 §2 the local listener is on whatever publicOn says: GET and POST work, /api/board says prompt.on true', async (t) => {
  const d = await promptDesk(t, { publicMode: false, publicOn: false }); const me = await d.as('owner');
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: true });
  const list = await me('GET', '/api/prompts'); assert.equal(list.status, 200); assert.equal(list.json.on, true);
  const made = await me('POST', '/api/prompts', NEW); assert.equal(made.status, 201); assert.equal(made.json.id, 'P-0001');
  assert.equal((await (await d.as('manager'))('GET', '/api/prompts')).status, 200, 'an agent reads on the local listener');
});

test('PRM-T5 §3 publicOn true but access.enabled false: off on the public listener, one console.warn', async (t) => {
  const warns = []; t.mock.method(console, 'warn', (...a) => warns.push(a.join(' ')));
  const d = await promptDesk(t, { publicMode: true, publicOn: true, accessOn: false }); const me = await d.as('owner');
  for (let i = 0; i < 3; i++) assert.equal((await me('GET', '/api/prompts')).json.error, 'prompt_off');
  assert.equal((await me('POST', '/api/prompts', NEW)).status, 404);
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: false });
  assert.equal(warns.length, 1, `one console.warn, got ${warns.length}: ${warns.join(' | ')}`);
  assert.ok(!warns[0].includes(NEW.text));
});

test('PRM-T5 §4 public on: an owner sends and reads; a person who is not an owner is refused owner_only, and the refusal is audited', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true }); const me = await d.as('owner'); const guest = await d.as('guest');
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: true });
  const made = await me('POST', '/api/prompts', NEW); assert.equal(made.status, 201);
  assert.equal((await me('GET', '/api/prompts')).status, 200);
  const no = await guest('POST', '/api/prompts', NEW); assert.equal(no.status, 403); assert.equal(no.json.error, 'owner_only');
  assert.equal((await guest('POST', '/api/prompts/P-0001/messages', { text: 'x' })).json.error, 'owner_only');
  assert.equal((await guest('GET', '/api/prompts')).json.error, 'owner_only', 'reading is for owners (or an agent on the local listener)');
  assert.equal((await guest('GET', '/api/prompts/P-0001')).json.error, 'owner_only');
  const rows = d.audit().filter((r) => r.who === 'guest'); assert.ok(rows.length >= 2, 'both refused POSTs are audited');
  assert.ok(rows.every((r) => r.reason === 'owner_only'), JSON.stringify(rows));
  assert.equal((await me('GET', '/api/prompts')).json.threads.length, 1, 'the refused POST made no thread');
});

test('PRM-T5 §4 the reply route does not exist on the public listener, even for an owner and an existing thread', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true }); const me = await d.as('owner');
  await me('POST', '/api/prompts', NEW);
  const r = await me('POST', '/api/prompts/P-0001/reply', { text: 'forged answer' });
  assert.equal(r.status, 404); assert.equal(r.json.error, 'not_found');
  assert.equal((await me('GET', '/api/prompts/P-0001')).json.messages.length, 1, 'nothing was stored');
});

test('PRM-T5 §5 public POST with a content-type that is not JSON is 403 bad_origin and audited; JSON with a charset passes', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true }); const me = await d.as('owner');
  const bad = await me('POST', '/api/prompts', JSON.stringify(NEW), { 'content-type': 'text/plain' }); assert.equal(bad.status, 403); assert.equal(bad.json.error, 'bad_origin');
  const form = await me('POST', '/api/prompts', JSON.stringify(NEW), { 'content-type': 'application/x-www-form-urlencoded' }); assert.equal(form.json.error, 'bad_origin');
  assert.ok(d.audit().some((r) => r.reason === 'bad_origin' && r.who === 'owner'));
  assert.equal((await me('POST', '/api/prompts', NEW, { 'content-type': 'application/json; charset=utf-8' })).status, 201);
  assert.equal((await me('GET', '/api/prompts', null, { 'content-type': 'text/plain' })).status, 200, 'GET is not checked');
});

test('PRM-T5 §5 public POST with an Origin of another host is 403 bad_origin; the same host or no Origin passes; "null" is refused', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true }); const me = await d.as('owner'); const host = `127.0.0.1:${d.port}`;
  for (const origin of ['https://evil.example.test', 'http://127.0.0.1:1', 'null', 'http://other.example.test:' + d.port]) {
    const r = await me('POST', '/api/prompts', NEW, { origin, host }); assert.equal(r.status, 403, origin); assert.equal(r.json.error, 'bad_origin', origin);
  }
  assert.equal((await me('POST', '/api/prompts', NEW, { origin: `http://${host}`, host })).status, 201, 'same host');
  assert.equal((await me('POST', '/api/prompts', NEW, { host })).status, 201, 'no Origin header');
  assert.equal((await me('GET', '/api/prompts', null, { origin: 'https://evil.example.test', host })).status, 200, 'GET is not origin-checked');
  assert.equal(d.audit().filter((r) => r.reason === 'bad_origin').length, 4);
});

test('PRM-T5 §5 config.public.origins lists extra hosts an Origin may name', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true, configExtra: { public: { origins: ['desk.example.test'] } } }); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', NEW, { origin: 'https://desk.example.test' })).status, 201);
  assert.equal((await me('POST', '/api/prompts', NEW, { origin: 'https://evil.example.test' })).json.error, 'bad_origin');
});

test('PRM-T5 the order of the checks: origin before owner, owner before bad_target', async (t) => {
  const d = await promptDesk(t, { publicMode: true, publicOn: true }); const guest = await d.as('guest');
  assert.equal((await guest('POST', '/api/prompts', JSON.stringify(NEW), { 'content-type': 'text/plain' })).json.error, 'bad_origin');
  assert.equal((await guest('POST', '/api/prompts', { target: 'nope', text: '' })).json.error, 'owner_only');
});
