// Seam: the desk command as the manager runs it, against a real desk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const desk = (args, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', CLI, ...args], { env: { ...process.env, ...env } });
  let out = '', err = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c));
  child.on('exit', (status) => resolve({ status, out, err }));
});

test('desk board shows a refusal and exits 1 instead of crashing', async (t) => {
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const env = { DESK_URL: `http://127.0.0.1:${server.address().port}` };
  const refused = await desk(['board'], { ...env, DESK_USER: 'stranger' });
  assert.equal(refused.status, 1, refused.err);
  assert.equal(JSON.parse(refused.out).error, 'unknown_user');
  assert.doesNotMatch(refused.err, /TypeError/);
  const ok = await desk(['board'], { ...env, DESK_USER: 'manager' });
  assert.deepEqual([ok.status, JSON.parse(ok.out)], [0, []]);
});

test('desk says the desk is down or answered oddly, instead of a stack trace', async (t) => {
  const { createServer } = await import('node:http');
  const proxy = createServer((req, res) => { res.writeHead(502, { 'content-type': 'text/html' }); res.end('<h1>Bad gateway</h1>'); });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r)); t.after(() => proxy.close());
  for (const [url, args] of [[`http://127.0.0.1:${proxy.address().port}`, ['board']], [`http://127.0.0.1:${proxy.address().port}`, ['show', 'T-0001']], ['http://127.0.0.1:1', ['board']]]) {
    const r = await desk(args, { DESK_URL: url, DESK_USER: 'manager' });
    assert.equal(r.status, 1, `${url} ${args}: ${r.err}`);
    assert.ok(['desk_down', 'bad_reply'].includes(JSON.parse(r.out).error), r.out);
  }
});

test('desk claim with no paths prints its usage', async () => {
  const r = await desk(['claim', 'T-0001'], { DESK_URL: 'http://127.0.0.1:1', DESK_USER: 'manager' });
  assert.equal(r.status, 2); assert.match(r.err, /usage: desk claim T-n <path>/);
});

test('T-0033: desk autofill fills a prompt-only ticket and prints the refusal for an owner-set field', async (t) => {
  const store = openStore(':memory:', CONFIG); store.createTicket({ ownerWords: 'Simpler form', repo: 'dev-desk' }, 'owner');
  const server = createDeskServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const env = { DESK_URL: `http://127.0.0.1:${server.address().port}`, DESK_USER: 'manager' };
  const ok = await desk(['autofill', 'T-0001', '{"version":"V","category":"C","feature":"F","priority":"high"}'], env);
  assert.equal(ok.status, 0, ok.out + ok.err);
  assert.deepEqual([JSON.parse(ok.out).feature, JSON.parse(ok.out).fields.auto.includes('priority')], ['F', true]);
  const no = await desk(['autofill', 'T-0001', '{"repo":"qserver"}'], env);
  assert.deepEqual([no.status, JSON.parse(no.out).error], [1, 'owner_set']);
  assert.equal(store.get('T-0001').repo, 'dev-desk');
});
