// PRM-T12 [sev:critical] Dev Desk T-0128: the Prompts tab is off by default, switched on only by config, never on the
// public listener by the switch alone, and every prompt send needs the sender's passcode.
// Owner words (2026-12-16, grill Q4 b, verbatim): "switch Prompts tab on local only (127.0.0.1:4780) with passcode; no Cloudflare yet; Access later by config."
// §1 no prompt.enabled in config: the local listener answers 404 prompt_off on every route; /api/board says prompt.on false.
// §2 prompt.enabled true: the public listener (no Access) still answers 404 prompt_off on every route; /api/board says prompt.on false.
// §3 local, enabled: an owner send with no passcode or a wrong one is 401 bad_passcode, audited, stores nothing.
// §4 local, enabled: an owner send with the right passcode is 201 (new thread and follow-up); the passcode is in no table.
// §5 the manager's reply (agent, local) needs no passcode; config.example.json ships prompt.enabled false.
// §6 the page: a typed passcode goes in the send body; bad_passcode shows "Wrong passcode".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { promptDesk, PASS } from './fixtures/prompt-desk.mjs';
import { makeDocument } from './fake-dom.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NEW = { target: 'manager', text: 'Please add a dark mode' };
const ROUTES = [['GET', '/api/prompts'], ['POST', '/api/prompts', NEW], ['GET', '/api/prompts/P-0001'], ['POST', '/api/prompts/P-0001/messages', { text: 'x' }], ['POST', '/api/prompts/P-0001/reply', { text: 'x' }]];
const dump = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return ['prompt_threads', 'prompt_messages', 'prompt_audit'].map((t) => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all())).join('\n'); } finally { db.close(); } };

test('PRM-T12 §1 no prompt.enabled: the local listener is off on every route and /api/board says off', async (t) => {
  const d = await promptDesk(t, { prompt: { enabled: undefined } }); const me = await d.as('owner');
  for (const [method, path, body] of ROUTES) {
    const r = await me(method, path, body ? { ...body, passcode: PASS('owner') } : null);
    assert.equal(r.status, 404, `${method} ${path}`); assert.equal(r.json.error, 'prompt_off', `${method} ${path}`);
  }
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: false });
  assert.equal(d.prompts.on(false), false); assert.equal(d.prompts.on(true), false);
});

test('PRM-T12 §2 prompt.enabled true: the public listener without Access refuses every prompt route', async (t) => {
  const d = await promptDesk(t, { publicMode: true, accessOn: false, prompt: { enabled: true } }); const me = await d.as('owner');
  for (const [method, path, body] of ROUTES) {
    const r = await me(method, path, body ? { ...body, passcode: PASS('owner') } : null);
    assert.ok(r.status === 404 || r.status === 403, `${method} ${path} got ${r.status}`); assert.equal(r.json.error, 'prompt_off', `${method} ${path}`);
  }
  assert.deepEqual((await me('GET', '/api/board')).json.prompt, { on: false });
  assert.equal(d.prompts.on(true), false, 'on(publicMode) is false'); assert.equal(d.prompts.on(false), true, 'the local listener is on');
  assert.equal(d.audit().filter((r) => r.action === 'sent').length, 0);
});

test('PRM-T12 §3 local, enabled: no passcode or a wrong one is 401 bad_passcode, audited, nothing stored', async (t) => {
  const d = await promptDesk(t, { prompt: { enabled: true, perMinute: 20 } }); const me = await d.as('owner');
  for (const body of [{ ...NEW }, { ...NEW, passcode: '' }, { ...NEW, passcode: 'wrong passcode 123' }, { ...NEW, passcode: PASS('amrit') }, { ...NEW, passcode: 12 }]) {
    const r = await me('POST', '/api/prompts', body, {}, { raw: true });
    assert.equal(r.status, 401, JSON.stringify(body)); assert.equal(r.json.error, 'bad_passcode');
  }
  assert.equal((await me('GET', '/api/prompts')).json.threads.length, 0, 'no thread made');
  assert.equal(d.audit().filter((r) => r.reason === 'bad_passcode' && r.who === 'owner').length, 5, 'each refusal audited');
  const made = await me('POST', '/api/prompts', { ...NEW, passcode: PASS('owner') }, {}, { raw: true }); assert.equal(made.status, 201);
  const follow = await me('POST', '/api/prompts/P-0001/messages', { text: 'and more' }, {}, { raw: true });
  assert.equal(follow.status, 401, 'a follow-up needs it too'); assert.equal(follow.json.error, 'bad_passcode');
});

test('PRM-T12 §3 wrong passcodes count toward the per-minute limit', async (t) => {
  const d = await promptDesk(t, { prompt: { enabled: true, perMinute: 2 } }); const me = await d.as('owner');
  for (let i = 0; i < 2; i++) assert.equal((await me('POST', '/api/prompts', { ...NEW, passcode: 'nope nope nope' }, {}, { raw: true })).status, 401);
  const r = await me('POST', '/api/prompts', { ...NEW, passcode: PASS('owner') }, {}, { raw: true });
  assert.equal(r.status, 429, 'guessing is slowed'); assert.equal(r.json.error, 'rate_limited');
});

test('PRM-T12 §4 local, enabled: the right passcode sends and follows up; the passcode is stored in no table', async (t) => {
  const d = await promptDesk(t, { prompt: { enabled: true } }); const me = await d.as('owner');
  const made = await me('POST', '/api/prompts', { ...NEW, passcode: PASS('owner') }, {}, { raw: true }); assert.equal(made.status, 201); assert.equal(made.json.id, 'P-0001');
  const f = await me('POST', '/api/prompts/P-0001/messages', { text: 'and more', passcode: PASS('owner') }, {}, { raw: true }); assert.equal(f.status, 201);
  assert.ok(!dump(d.file).includes(PASS('owner')), 'no passcode in the prompt tables');
  assert.ok(!dump(d.file).includes('passcode'), 'no passcode field either');
});

test('PRM-T12 §5 the manager reply needs no passcode; config.example.json ships prompt.enabled false', async (t) => {
  const d = await promptDesk(t, { prompt: { enabled: true } }); const me = await d.as('owner'); const mgr = await d.as('manager');
  await me('POST', '/api/prompts', { ...NEW, passcode: PASS('owner') }, {}, { raw: true });
  const r = await mgr('POST', '/api/prompts/P-0001/reply', { text: 'done' }, {}, { raw: true }); assert.equal(r.status, 201);
  const ex = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  assert.equal(ex.prompt.enabled, false); assert.equal(ex.prompt.publicOn, false);
});

test('PRM-T12 §6 the page: the passcode box value goes in the send body; bad_passcode shows "Wrong passcode"', async () => {
  const { mountPrompt } = await import('../public/prompt.js');
  const document = makeDocument(); const root = document.createElement('main'); root.className = 'g-page'; document.body.append(root);
  const tab = document.createElement('button'); document.body.append(tab);
  const calls = []; let fail = null;
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    if (method === 'GET' && path === '/api/prompts') return { on: true, targets: ['manager'], limits: { maxChars: 8000 }, pollMs: 10000, threads: [] };
    if (method === 'POST') { if (fail) throw fail; return { id: 'P-0001', target: 'manager', title: 'x', count: 1 }; }
    return { id: 'P-0001', target: 'manager', title: 'x', messages: [] };
  };
  const m = mountPrompt({ document, root, tab, api, schedule: () => () => {} });
  await new Promise((r) => setTimeout(r, 20)); m.show(); await new Promise((r) => setTimeout(r, 20));
  assert.ok(root.classList.contains('g-page'), 'the page keeps its g-page class'); assert.ok(root.classList.contains('prmmain'));
  const pass = document.getElementById('promptPass'); assert.ok(pass, 'a passcode box'); assert.equal(pass.getAttribute('type'), 'password');
  fail = Object.assign(new Error('bad_passcode'), { code: 'bad_passcode', status: 401 });
  const ta = document.getElementById('promptText'); ta.value = 'hello'; await document.fire(ta, 'input');
  pass.value = 'my passcode 1234'; await document.fire(pass, 'input');
  await document.fire(document.getElementById('promptSend'), 'click'); await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(calls.filter((c) => c[0] === 'POST').map((c) => c[2]), [{ target: 'manager', text: 'hello', passcode: 'my passcode 1234' }]);
  assert.equal(document.getElementById('promptErr').textContent, 'Wrong passcode');
});
