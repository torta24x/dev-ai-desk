// PRM-T8 [sev:high] Dev Desk T-0128: the manager answers a prompt: the reply route (agents only, local listener) and the desk prompts / prompt / reply commands.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 an agent's reply lands in the thread (role agent, state reply), waiting goes false; a follow-up makes it true again; a reply files no ticket.
// §2 a person's reply is 403 agent_only; a reply over maxReplyChars is 413; blank is 400; an unknown thread is 404.
// §3 the list and thread shapes, newest thread first.
// §4 the desk command against a test local server: desk prompts, desk prompt P-n, desk reply P-n <text> and desk reply P-n - (stdin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promptDesk } from './fixtures/prompt-desk.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const desk = (args, env, stdin = null) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', CLI, ...args], { env: { ...process.env, ...env } });
  let out = '', err = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c));
  child.on('exit', (status) => resolve({ status, out, err }));
  if (stdin !== null) child.stdin.write(stdin); child.stdin.end();
});
const NEW = (text, target = 'manager') => ({ target, text });
const waitingOf = async (me, id) => (await me('GET', '/api/prompts')).json.threads.find((x) => x.id === id).waiting;

test('PRM-T8 §1 an agent reply lands in the thread as role agent, state reply, and the thread stops waiting; a follow-up makes it wait again', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const agent = await d.as('manager');
  await me('POST', '/api/prompts', NEW('Please add a dark mode')); assert.equal(await waitingOf(me, 'P-0001'), true);
  const r = await agent('POST', '/api/prompts/P-0001/reply', { text: 'Done: dark mode is on branch x' });
  assert.equal(r.status, 201); assert.deepEqual([r.json.thread, r.json.n, r.json.who, r.json.role, r.json.state, r.json.text], ['P-0001', 2, 'manager', 'agent', 'reply', 'Done: dark mode is on branch x']);
  assert.equal(typeof r.json.at, 'string');
  const th = (await me('GET', '/api/prompts/P-0001')).json; assert.deepEqual(th.messages.map((m) => [m.n, m.role, m.state]), [[1, 'owner', 'queued'], [2, 'agent', 'reply']]);
  assert.equal(await waitingOf(me, 'P-0001'), false);
  await me('POST', '/api/prompts/P-0001/messages', { text: 'and a light mode' }); assert.equal(await waitingOf(me, 'P-0001'), true);
  assert.ok(d.audit().some((a) => a.action === 'reply' && a.who === 'manager' && a.thread === 'P-0001'));
  assert.equal((await me('GET', '/api/board')).json.tickets.length, 1, 'a reply files no ticket');
});

test('PRM-T8 §2 a person is refused 403 agent_only on the reply route; a reply over maxReplyChars is 413; blank is 400; unknown thread 404', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const agent = await d.as('manager');
  await me('POST', '/api/prompts', NEW('hello'));
  const no = await me('POST', '/api/prompts/P-0001/reply', { text: 'I am not the agent' }); assert.equal(no.status, 403); assert.equal(no.json.error, 'agent_only');
  assert.equal((await me('GET', '/api/prompts/P-0001')).json.messages.length, 1, 'nothing stored');
  const big = await agent('POST', '/api/prompts/P-0001/reply', { text: 'r'.repeat(20001) }); assert.equal(big.status, 413); assert.equal(big.json.error, 'too_long');
  assert.equal((await agent('POST', '/api/prompts/P-0001/reply', { text: 'r'.repeat(20000) })).status, 201, 'the reply cap is maxReplyChars, not maxChars');
  for (const text of ['', '  ', 5, null]) assert.equal((await agent('POST', '/api/prompts/P-0001/reply', { text })).json.error, 'bad_text');
  const gone = await agent('POST', '/api/prompts/P-9999/reply', { text: 'x' }); assert.equal(gone.status, 404); assert.equal(gone.json.error, 'not_found');
  assert.ok(d.audit().some((a) => a.reason === 'too_long' && a.chars === 20001));
});

test('PRM-T8 §3 the list holds on, targets, limits, pollMs and threads newest first; the thread holds id, target, ticket, title and messages', async (t) => {
  let tick = 0; const d = await promptDesk(t, { now: () => Date.UTC(2026, 11, 13, 9, 0, 0) + (tick += 1000) }); const me = await d.as('owner'); const agent = await d.as('manager');
  await me('POST', '/api/prompts', NEW('first one')); await me('POST', '/api/prompts', NEW('second one', 'helper')); await agent('POST', '/api/prompts/P-0001/reply', { text: 'answer to first' });
  const l = (await me('GET', '/api/prompts')).json;
  assert.equal(l.on, true); assert.deepEqual(l.targets.slice().sort(), ['helper', 'manager']); assert.deepEqual(l.limits, { maxChars: 8000, perMinute: 6 }); assert.equal(l.pollMs, 10000);
  assert.deepEqual(l.threads.map((x) => x.id), ['P-0001', 'P-0002'], 'the newest lastAt first: the reply made P-0001 the newest');
  const one = l.threads[0]; assert.deepEqual(Object.keys(one).sort(), ['count', 'id', 'lastAt', 'target', 'ticket', 'title', 'waiting']);
  assert.deepEqual([one.title, one.target, one.count, one.waiting], ['first one', 'manager', 2, false]); assert.match(one.ticket, /^T-\d{4}$/);
  assert.deepEqual([l.threads[1].waiting, l.threads[1].count, l.threads[1].target], [true, 1, 'helper']);
  const th = (await me('GET', '/api/prompts/P-0001')).json;
  assert.deepEqual(Object.keys(th).sort(), ['id', 'messages', 'target', 'ticket', 'title']);
  assert.deepEqual(Object.keys(th.messages[0]).sort(), ['at', 'n', 'role', 'state', 'text', 'who']);
});

test('PRM-T8 §3 no list for a target value: the list names targets, never the tmux pane names', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  const text = JSON.stringify((await me('GET', '/api/prompts')).json) + JSON.stringify((await me('GET', '/api/board')).json.prompt);
  assert.ok(!text.includes('desk-pane'), 'pane names stay on the server');
});

test('PRM-T8 §4 desk prompts lists the waiting threads, desk prompt P-n prints the thread (and marks it read), desk reply P-n - takes stdin', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const agent = await d.as('manager');
  await me('POST', '/api/prompts', NEW('waiting question')); await me('POST', '/api/prompts', NEW('answered question')); await agent('POST', '/api/prompts/P-0002/reply', { text: 'already answered' });
  const env = { DESK_URL: `http://127.0.0.1:${d.port}`, DESK_USER: 'manager' };
  const list = await desk(['prompts'], env); assert.equal(list.status, 0, list.out + list.err);
  assert.doesNotThrow(() => JSON.parse(list.out)); assert.ok(list.out.includes('P-0001'), 'the waiting thread'); assert.ok(!list.out.includes('P-0002'), 'a thread already answered is not listed');
  const one = await desk(['prompt', 'P-0001'], env); assert.equal(one.status, 0, one.out + one.err);
  const th = JSON.parse(one.out); assert.equal(th.id, 'P-0001'); assert.equal(th.messages[0].text, 'waiting question');
  assert.ok(d.audit().some((a) => a.action === 'read' && a.who === 'manager' && a.thread === 'P-0001'), 'reading marks it');
  const rep = await desk(['reply', 'P-0001', '-'], env, 'multi word answer\nsecond line'); assert.equal(rep.status, 0, rep.out + rep.err);
  const stored = (await me('GET', '/api/prompts/P-0001')).json.messages; assert.deepEqual([stored[1].role, stored[1].state, stored[1].who], ['agent', 'reply', 'manager']);
  assert.ok(stored[1].text.startsWith('multi word answer\nsecond line'), JSON.stringify(stored[1].text));
  assert.equal(await waitingOf(me, 'P-0001'), false);
});

test('PRM-T8 §4 desk reply P-n <words ...> joins the words with one space', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await me('POST', '/api/prompts', NEW('question'));
  const env = { DESK_URL: `http://127.0.0.1:${d.port}`, DESK_USER: 'manager' };
  const rep = await desk(['reply', 'P-0001', 'it', 'is', 'done'], env); assert.equal(rep.status, 0, rep.out + rep.err);
  assert.equal((await me('GET', '/api/prompts/P-0001')).json.messages[1].text, 'it is done');
});

test('PRM-T8 §4 the desk command shows a refusal and exits 1: a reply as a person, an unknown thread', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await me('POST', '/api/prompts', NEW('question'));
  const as = (u) => ({ DESK_URL: `http://127.0.0.1:${d.port}`, DESK_USER: u });
  const person = await desk(['reply', 'P-0001', 'nope'], as('owner')); assert.equal(person.status, 1); assert.equal(JSON.parse(person.out).error, 'agent_only');
  const gone = await desk(['prompt', 'P-9999'], as('manager')); assert.equal(gone.status, 1); assert.equal(JSON.parse(gone.out).error, 'not_found');
});

test('PRM-T8 §4 the usage line names the three commands', async () => {
  const r = await desk([], { DESK_URL: 'http://127.0.0.1:1', DESK_USER: 'manager' });
  assert.equal(r.status, 2); for (const word of ['prompts', 'prompt', 'reply']) assert.ok(new RegExp(`\\b${word}\\b`).test(r.err), `usage names ${word}: ${r.err}`);
});
