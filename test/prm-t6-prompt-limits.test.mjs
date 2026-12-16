// PRM-T6 [sev:high] Dev Desk T-0128: size, rate and input limits of the prompt API, and an audit that never holds the text.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 maxChars: 8000 ok, 8001 is 413 too_long (counted in characters, not bytes or UTF-16 units).
// §2 perMinute: the 7th accepted send in 60 s is 429 rate_limited; refusals do not count; 61 s later it is ok again.
// §3 bad_text and bad_target, and the order of the checks.
// §4 the audit rows of 413 and 429 carry chars; the audit table holds no text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promptDesk } from './fixtures/prompt-desk.mjs';

const clock = () => { const c = { t: Date.UTC(2026, 11, 13, 9, 0, 0) }; c.now = () => c.t; c.adv = (ms) => { c.t += ms; }; return c; };
const NEW = (text) => ({ target: 'manager', text });

test('PRM-T6 §1 8000 characters are accepted and 8001 are 413 too_long; characters are code points, so 8000 emoji pass', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', NEW('a'.repeat(8000)))).status, 201);
  const big = await me('POST', '/api/prompts', NEW('a'.repeat(8001))); assert.equal(big.status, 413); assert.equal(big.json.error, 'too_long');
  assert.equal((await me('POST', '/api/prompts', NEW('\u{1F600}'.repeat(8000)))).status, 201);
  assert.equal((await me('POST', '/api/prompts', NEW('\u{1F600}'.repeat(8001)))).status, 413);
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: 'b'.repeat(8001) })).status, 413, 'follow-ups have the same cap');
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: 'b'.repeat(8000) })).status, 201);
});

test('PRM-T6 §1 the cap comes from config: prompt.maxChars 20 makes 21 characters too long', async (t) => {
  const d = await promptDesk(t, { prompt: { maxChars: 20 } }); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', NEW('x'.repeat(20)))).status, 201); assert.equal((await me('POST', '/api/prompts', NEW('x'.repeat(21)))).status, 413);
  assert.equal((await me('GET', '/api/prompts')).json.limits.maxChars, 20);
});

test('PRM-T6 §2 the 7th accepted send in 60 s is 429 rate_limited; 61 s later it is ok again (injected clock)', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now }); const me = await d.as('owner');
  for (let i = 1; i <= 6; i++) { c.adv(1000); assert.equal((await me('POST', '/api/prompts', NEW(`send ${i}`))).status, 201, `send ${i}`); }
  const r = await me('POST', '/api/prompts', NEW('send 7')); assert.equal(r.status, 429); assert.equal(r.json.error, 'rate_limited');
  c.adv(30_000); assert.equal((await me('POST', '/api/prompts', NEW('send 8'))).status, 429, 'still inside 60 s of the sends');
  c.adv(31_000); assert.equal((await me('POST', '/api/prompts', NEW('send 9'))).status, 201, '61 s after the first six');
});

test('PRM-T6 §2 new threads and follow-ups share the count; refusals and replies do not count; each person has their own', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now }); const me = await d.as('owner'); const other = await d.as('amrit'); const agent = await d.as('manager');
  for (let i = 0; i < 3; i++) assert.equal((await me('POST', '/api/prompts', NEW(`new ${i}`))).status, 201);
  for (let i = 0; i < 2; i++) assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: `follow ${i}` })).status, 201);
  for (const bad of ['', 'x'.repeat(8001)]) await me('POST', '/api/prompts', NEW(bad));
  await me('POST', '/api/prompts', { target: 'nope', text: 'x' });
  for (let i = 0; i < 8; i++) assert.equal((await agent('POST', '/api/prompts/P-0001/reply', { text: `reply ${i}` })).status, 201, 'agent replies are not rate limited');
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: 'sixth' })).status, 201, 'the sixth accepted send: refusals did not count');
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: 'seventh' })).status, 429);
  assert.equal((await me('POST', '/api/prompts', NEW('seventh new'))).status, 429);
  assert.equal((await other('POST', '/api/prompts', NEW('someone else'))).status, 201, 'another person has a separate count');
});

test('PRM-T6 §2 perMinute comes from config: perMinute 2 refuses the third', async (t) => {
  const d = await promptDesk(t, { prompt: { perMinute: 2 } }); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', NEW('1'))).status, 201); assert.equal((await me('POST', '/api/prompts', NEW('2'))).status, 201);
  assert.equal((await me('POST', '/api/prompts', NEW('3'))).status, 429); assert.equal((await me('GET', '/api/prompts')).json.limits.perMinute, 2);
});

test('PRM-T6 §3 blank and non-string text is 400 bad_text (new thread and follow-up)', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await me('POST', '/api/prompts', NEW('first'));
  for (const text of ['', '   ', '\n\t \n', 5, null, undefined, {}, ['a'], true]) {
    const a = await me('POST', '/api/prompts', { target: 'manager', text }); assert.equal(a.status, 400, JSON.stringify(text)); assert.equal(a.json.error, 'bad_text', JSON.stringify(text));
    const b = await me('POST', '/api/prompts/P-0001/messages', { text }); assert.equal(b.status, 400); assert.equal(b.json.error, 'bad_text');
  }
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', 'null')).json.error, 'bad_text', 'a follow-up body that is not an object');
  assert.equal((await me('POST', '/api/prompts', 'null')).json.error, 'bad_target', 'a new-thread body that is not an object fails the target check first');
});

test('PRM-T6 §3 an unknown or missing target is 400 bad_target; only own keys of prompt.targets count', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  for (const target of ['nope', '', undefined, 5, null, 'constructor', '__proto__', 'toString', 'MANAGER', 'desk-pane-1']) {
    const r = await me('POST', '/api/prompts', { target, text: 'hello' }); assert.equal(r.status, 400, String(target)); assert.equal(r.json.error, 'bad_target', String(target));
  }
  assert.equal((await me('POST', '/api/prompts', { target: 'helper', text: 'hello' })).status, 201);
  assert.deepEqual((await me('GET', '/api/prompts')).json.targets.sort(), ['helper', 'manager']);
});

test('PRM-T6 §3 the order: bad_target before bad_text before too_long before rate_limited before not_found', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now, prompt: { perMinute: 1 } }); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', { target: 'nope', text: '' })).json.error, 'bad_target');
  assert.equal((await me('POST', '/api/prompts', NEW(''))).json.error, 'bad_text');
  assert.equal((await me('POST', '/api/prompts', NEW('ok'))).status, 201);
  assert.equal((await me('POST', '/api/prompts', NEW('x'.repeat(8001)))).json.error, 'too_long', 'too long beats rate limited');
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: '' })).json.error, 'bad_text', 'bad text beats rate limited');
  assert.equal((await me('POST', '/api/prompts/P-0001/messages', { text: 'again' })).json.error, 'rate_limited');
  assert.equal((await me('POST', '/api/prompts/P-9999/messages', { text: 'again' })).json.error, 'rate_limited', 'rate limited beats not_found');
  c.adv(61_000);
  assert.equal((await me('POST', '/api/prompts/P-9999/messages', { text: 'again' })).json.error, 'not_found');
  assert.equal((await me('GET', '/api/prompts/P-9999')).status, 404);
});

test('PRM-T6 §4 the 413 and 429 rows carry the character count; no audit value is, or holds, any text that was sent', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now, prompt: { perMinute: 2 } }); const me = await d.as('owner');
  const secret = (n) => `secret-alpha-${n} ` + 'z'.repeat(40);
  await me('POST', '/api/prompts', NEW(secret(1)));
  await me('POST', '/api/prompts', NEW(`${secret(2)}\nsecond line secret-beta`));
  const limited = secret(3); assert.equal((await me('POST', '/api/prompts', NEW(limited))).status, 429);
  const big = 'secret-gamma ' + 'q'.repeat(8100); assert.equal((await me('POST', '/api/prompts', NEW(big))).status, 413);
  const rows = d.audit();
  const row = (reason) => rows.find((r) => r.reason === reason);
  assert.equal(row('too_long')?.chars, big.length); assert.equal(row('too_long')?.who, 'owner');
  assert.equal(row('rate_limited')?.chars, limited.length); assert.equal(row('rate_limited')?.who, 'owner');
  const dump = JSON.stringify(rows); for (const word of ['secret-alpha', 'secret-beta', 'secret-gamma', 'zzzzzzzz', 'qqqqqqqq']) assert.ok(!dump.includes(word), `audit holds no text: ${word}`);
  assert.deepEqual(d.auditColumns().sort(), ['action', 'at', 'chars', 'delivered', 'reason', 'target', 'thread', 'who']);
});
