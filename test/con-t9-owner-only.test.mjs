// CON-T9 [sev:critical] Dev Desk T-0425: only an owner sees or changes connectors.
// Owner words (lead, 1 Jan 2027, verbatim): "To set, change or remove one: the desk passcode is typed again." and "Only an owner sees or changes connectors."
// §1 sign-in off: a view user, an agent, an unknown name, a guest name and nobody are refused on all 7 routes; the owner is not (the control); nothing is saved
// §2 sign-in on: a view user (cookie), an agent (token) and nobody are refused on all 7 routes and on the page; the owner is not
// §3 public/viewer.js hides #setBtn and names connectors among the private parts
// Red first: the owner's own call fails (404, no route), so each refusal test fails on its control line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, sevenCalls, PASS, ROOT } from './fixtures/connectors-desk.mjs';
import { openTokens } from '../src/signin-tokens.mjs';

const REFUSED = [401, 403];
test('CON-T9 §1: sign-in off: not an owner, not let in, on all 7 routes', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const owner = await d.list(); assert.equal(owner.status, 200, `the owner is let in: ${owner.status} ${owner.text.slice(0, 100)}`);
  const before = d.kept();
  for (const who of ['viewer1', 'agent1', 'zz-nobody-here', 'guest', null]) {
    for (const [method, path, body] of sevenCalls()) {
      const r = method === 'GET' ? await d.get(path, { who }) : await d.post(path, { ...body, passcode: PASS('owner1') }, { who });
      assert.ok(REFUSED.includes(r.status), `${who ?? 'nobody'} ${method} ${path}: ${r.status} ${r.text.slice(0, 100)}`);
      assert.ok(!/"connectors"\s*:/.test(r.text) || r.status !== 200, 'no list for a person who is no owner');
    }
  }
  assert.deepEqual(Object.keys(d.kept()), Object.keys(before)); assert.equal(d.connectorFile(), null);
});

test('CON-T9 §2: sign-in on: a view user, an agent with a token and nobody are refused; the owner is not', async (t) => {
  const d = await startConnectorDesk({ signIn: true }); t.after(() => d.stop());
  const token = openTokens(join(d.board, 'agent-tokens.json')).make('agent1'); const bearer = { authorization: `Bearer ${token}` };
  const owner = await d.cookie('owner1'); const view = await d.cookie('viewer1');
  const asOwner = await d.get('/api/connectors', { who: null, headers: { cookie: owner } }); assert.equal(asOwner.status, 200, `the owner: ${asOwner.status} ${asOwner.text.slice(0, 120)}`);
  const page = await d.get('/settings/connectors', { who: null, headers: { cookie: owner } }); assert.equal(page.status, 200, 'the owner gets the page');
  for (const [label, headers] of [['view user', { cookie: view }], ['agent', bearer], ['nobody', {}]]) {
    for (const [method, path, body] of sevenCalls()) {
      const h = { ...(method === 'GET' ? {} : d.ownHeaders(d.L, null)), ...headers };
      const r = method === 'GET' ? await d.get(path, { who: null, headers: h }) : await d.post(path, { ...body, passcode: PASS('owner1') }, { who: null, own: false, headers: h });
      assert.ok(REFUSED.includes(r.status), `${label} ${method} ${path}: ${r.status} ${r.text.slice(0, 100)}`);
    }
    const p = await d.get('/settings/connectors', { who: null, headers }); assert.ok(p.status !== 200, `${label} on the page: ${p.status}`);
  }
  assert.equal(d.connectorFile(), null, 'nothing was saved by a person who is no owner');
});

test('CON-T9 §3: viewer.js hides #setBtn and keeps connectors private', () => {
  const text = readFileSync(join(ROOT, 'public/viewer.js'), 'utf8');
  const hidden = /HIDDEN\s*=\s*[\[{(]([^;]*)/s.exec(text)?.[1] ?? ''; assert.ok(hidden.includes('setBtn'), `#setBtn is in HIDDEN: ${hidden.slice(0, 200)}`);
  const priv = /PRIVATE\s*=\s*([^;]*)/s.exec(text)?.[1] ?? ''; assert.ok(priv.includes('connectors'), `connectors is in PRIVATE: ${priv.slice(0, 200)}`);
});
