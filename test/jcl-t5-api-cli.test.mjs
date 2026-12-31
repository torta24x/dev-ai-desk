// JCL-T5 [sev:high] Dev Desk T-0393 (D17): over the wire and by the desk command. No new route.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// JCL-T5 s1 HTTP: two POSTs at once, one 200 and one 409; the codes (R6) · s2 a guest: the ticket has no closedBy or closedAt, /moves gives a refusal with no by, shown or live
// JCL-T5 s3 `desk close` and `desk reopen`, a refusal prints JSON and exits 1; `desk close` on a normal ticket is not_door · s4 the usage and the header of the command
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { OPEN, guestDesk } from './fixtures/guest-desk.mjs';
import { CONFIG, at, json, junior, normal } from './helpers/jcl-kit.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const ANSWER = { answer: 'B (design review)' };
const desk = (args, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', CLI, ...args], { env: { ...process.env, ...env } }); let out = '', err = '';
  child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c)); child.on('exit', (status) => resolve({ status, out, err }));
});
async function serve(t, store) {
  const server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const ask = async (who, method, path, body) => { const r = await fetch(base + path, { method, headers: { 'x-desk-user': who, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* text */ } return { status: r.status, text, json: j }; };
  return { base, ask };
}

test('JCL-T5 s1 two closes at once over HTTP: one 200, one 409, one Close row; the refusals carry their codes and statuses', async (t) => {
  const store = openStore(':memory:', CONFIG()); const { ask } = await serve(t, store); const j = junior(store, ANSWER); at(store, j.key, 'review');
  const moves = await ask('owner', 'GET', `/api/tickets/${j.key}/moves`); assert.equal(moves.status, 200); assert.equal(moves.json.done.door, 'close');
  const both = await Promise.all([ask('owner', 'POST', `/api/tickets/${j.key}/move`, { to: 'done', door: 'close' }), ask('owner', 'POST', `/api/tickets/${j.key}/move`, { to: 'done', door: 'close' })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], both.map((r) => r.text).join(' | '));
  const back = await ask('owner', 'GET', `/api/tickets/${j.key}`); assert.equal(back.json.status, 'done'); assert.equal(back.json.fields.closedBy, 'owner');
  assert.equal(back.json.history.filter((h) => h.detail?.action === 'Close').length, 1);
  // the same at once for a Reopen
  const two = await Promise.all([ask('owner', 'POST', `/api/tickets/${j.key}/move`, { to: 'inbox', door: 'reopen' }), ask('owner', 'POST', `/api/tickets/${j.key}/move`, { to: 'inbox', door: 'reopen' })]);
  assert.deepEqual(two.map((r) => r.status).sort(), [200, 409]);
  // the codes
  const u = junior(store, {}); const n = normal(store, ANSWER);
  const codes = [['manager', u.key, { to: 'done', door: 'close' }, 403, 'owner_only'], ['stranger', u.key, { to: 'done', door: 'close' }, 403, 'unknown_user'], ['owner', u.key, { to: 'done', door: 'close' }, 409, 'no_answer'],
    ['owner', n.key, { to: 'done', door: 'close' }, 409, 'not_door'], ['owner', n.key, { to: 'done' }, 409, 'bad_move'], ['owner', u.key, { to: 'done', door: 'zap' }, 409, 'bad_value']];
  for (const [who, key, body, status, code] of codes) { const r = await ask(who, 'POST', `/api/tickets/${key}/move`, body); assert.deepEqual([r.status, r.json?.error], [status, code], `${who} ${JSON.stringify(body)}: ${r.text}`); }
  assert.equal((await ask('owner', 'GET', `/api/tickets/${u.key}`)).json.status, 'inbox'); assert.equal((await ask('owner', 'GET', `/api/tickets/${n.key}`)).json.status, 'inbox');
  const stranger = await ask('stranger', 'GET', `/api/tickets/${u.key}/moves`); assert.equal(stranger.status, 403);
  const person = await ask('lead', 'GET', `/api/tickets/${u.key}/moves`); assert.equal(person.status, 200); assert.equal(person.json.done.ok, false); assert.equal(person.json.done.reason, 'Owner closes tickets');
});

test('JCL-T5 s2 a guest: the ticket answer has no closedBy or closedAt, and /moves for Done is a refusal with no by, shown or live', async (t) => {
  const d = await guestDesk(t, { ticket: false });
  const made = d.store.createTicket({ version: 'V', category: 'Junior issue', feature: 'F', name: 'Lamp is dim', repo: OPEN, ownerWords: 'The lamp is dim', prompt: 'Check the lamp.',
    fields: { objective: 'Find why the lamp is dim', blocker: 'No access to the room', answer: 'B (design review)', live: '3f9c2ab' } }, 'owner1');
  const key = made.key; const owner = d.callers['local owner'], guest = d.callers['public guest'];
  const open = await guest('GET', `/api/tickets/${key}`); assert.equal(open.status, 200, open.text); assert.ok(open.text.includes('Lamp is dim'), 'the guest sees the open ticket');
  const mv = await owner('GET', `/api/tickets/${key}/moves`); assert.equal(mv.json.done.door, 'close', mv.text);
  const closed = await owner('POST', `/api/tickets/${key}/move`, { body: { to: 'done', door: 'close' } }); assert.equal(closed.status, 200, closed.text);
  const mine = await owner('GET', `/api/tickets/${key}`); assert.equal(mine.json.fields.closedBy, 'owner1', 'the mark is served to the owner'); assert.ok(mine.json.fields.closedAt);
  for (const path of [`/api/tickets/${key}`, '/api/board']) {
    const r = await guest('GET', path); assert.equal(r.status, 200, `${path}: ${r.text.slice(0, 200)}`); assert.ok(!/closedBy|closedAt/.test(r.text), `a guest reads no closedBy or closedAt in ${path}`);
    const g = await guest('GET', path); assert.ok(g.text.includes('Lamp is dim'));
  }
  const re = await owner('POST', `/api/tickets/${key}/move`, { body: { to: 'inbox', door: 'reopen' } }); assert.equal(re.status, 200, re.text); await owner('POST', `/api/tickets/${key}/move`, { body: { to: 'done', door: 'close' } });
  const gm = await guest('GET', `/api/tickets/${key}/moves`); assert.equal(gm.status, 200, gm.text);
  assert.equal(gm.json.done?.ok ?? gm.json.inbox?.ok, false, 'a guest gets a refusal'); for (const part of Object.values(gm.json)) for (const k of ['by', 'shown', 'live', 'door']) assert.equal(k in part, false, `a guest's moves carry no ${k}`);
  assert.ok(!gm.text.includes('B (design review)') && !gm.text.includes('3f9c2ab'), 'no answer text in the moves of a guest');
  const no = await guest('POST', `/api/tickets/${key}/move`, { body: { to: 'inbox', door: 'reopen' } }); assert.ok(no.status === 403 || no.status === 409, no.text); assert.equal((await owner('GET', `/api/tickets/${key}`)).json.status, 'done');
});

test('JCL-T5 s3 desk close and desk reopen work; a refusal is JSON with exit 1; desk close on a normal ticket is not_door; a stale desk reopen is not a plain move', async (t) => {
  const store = openStore(':memory:', CONFIG()); const { base } = await serve(t, store); const env = (who) => ({ DESK_URL: base, DESK_USER: who });
  const j = junior(store, ANSWER); at(store, j.key, 'building');
  const closed = await desk(['close', j.key], env('owner')); assert.equal(closed.status, 0, closed.err + closed.out); const c = JSON.parse(closed.out); assert.equal(c.status, 'done'); assert.equal(c.fields.closedBy, 'owner');
  assert.equal(store.get(j.key).history.filter((h) => h.detail.action === 'Close').length, 1);
  const stale = await desk(['close', j.key], env('owner')); assert.equal(stale.status, 1); assert.ok(['bad_move', 'not_door'].includes(JSON.parse(stale.out).error), stale.out);
  const re = await desk(['reopen', j.key], env('owner')); assert.equal(re.status, 0, re.err + re.out); assert.equal(JSON.parse(re.out).status, 'inbox'); assert.equal(store.get(j.key).fields.closedBy, undefined);
  // refusals
  const u = junior(store, {}); const none = await desk(['close', u.key], env('owner')); assert.equal(none.status, 1); assert.equal(JSON.parse(none.out).error, 'no_answer'); assert.equal(store.get(u.key).status, 'inbox');
  const agent = junior(store, ANSWER); const refused = await desk(['close', agent.key], env('manager')); assert.equal(refused.status, 1); assert.equal(JSON.parse(refused.out).error, 'owner_only'); assert.equal(store.get(agent.key).status, 'inbox');
  assert.doesNotMatch(none.err + refused.err, /TypeError/);
  // a normal ticket in Waiting on you: desk close works for the owner only (31 Dec, JCL-T10; before it was not_door for all)
  const n = normal(store, ANSWER); at(store, n.key, 'waiting_owner', { pr: true });
  const byManager = await desk(['close', n.key], env('manager')); assert.equal(byManager.status, 1, byManager.out); assert.equal(JSON.parse(byManager.out).error, 'not_door'); assert.equal(store.get(n.key).status, 'waiting_owner');
  const byOwner = await desk(['close', n.key], env('owner')); assert.equal(byOwner.status, 0, byOwner.out); assert.equal(store.get(n.key).status, 'done'); assert.equal(store.get(n.key).fields.closedBy, 'owner');
  // a Reopen that is stale: the issue is in Ready now; a plain Ready to Inbox move would work, the door word makes it a refusal
  const k = junior(store, ANSWER); store.move(k.key, 'done', 'owner', { door: 'close' }); store.move(k.key, 'inbox', 'owner', { door: 'reopen' });
  store.update(k.key, { prompt: 'Build it test first.', fields: { repeatCheck: 'clear' } }, 'manager'); store.move(k.key, 'ready', 'manager');
  const stale2 = await desk(['reopen', k.key], env('owner')); assert.equal(stale2.status, 1, stale2.out); assert.equal(JSON.parse(stale2.out).error, 'not_door'); assert.equal(store.get(k.key).status, 'ready');
  const noKey = await desk(['close'], env('owner')); assert.notEqual(noKey.status, 0);
});

test('JCL-T5 s4 the command names both words in its header and in its usage line', async () => {
  const src = readFileSync(CLI, 'utf8'); const head = src.split('\n').filter((l) => l.startsWith('//'));
  assert.equal(head.filter((l) => /desk close T-/.test(l)).length, 1); assert.equal(head.filter((l) => /desk reopen T-/.test(l)).length, 1);
  const r = await desk(['nope'], { DESK_URL: 'http://127.0.0.1:1', DESK_USER: 'owner' }); assert.equal(r.status, 2); assert.match(r.err, /usage: desk [^\n]*close/); assert.match(r.err, /usage: desk [^\n]*reopen/);
});
