// CON-T7 [sev:high] Dev Desk T-0425: a Repo connector is live: no start of the desk by hand.
// Owner words (lead, 1 Jan 2027, verbatim): "Test: a clean Linux user or container with nothing of ours follows the prompt to a running desk
// with 0 connectors, adds a repo connector, sees its board."
// §1 a desk with Branches off at start; add a Repo over the route: Branches shows its branches, a ticket can name it, the same process runs
// §2 a second repo and a change of the first: the branches file never loses a project that stays (one reader writes it)
// §3 remove the repo: its row leaves GET /api/branches and does not come back (the old reader writes nothing after the swap)
// §4 the connector that was removed and made again is not "from config.json" (the first live change did not write into the parsed config)
// Red first: no route (404), so the first status check of §1 fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, gitFolder } from './fixtures/connectors-desk.mjs';

const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (fn, ms = 25000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await later(400); } return last; };
const branchesText = async (d) => (await d.get('/api/branches')).text;
const state = (d) => { const f = join(d.board, 'branches-state.json'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };

test('CON-T7 §1: add a Repo: its branches show and a ticket can name it, in the same process', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const pid = d.child.pid;
  const dir = await gitFolder(join(d.home, 'my-app'), { branches: ['feature/one'] });
  assert.ok(!(await branchesText(d)).includes('my-app'), 'nothing of it before the add');
  const a = await d.add({ kind: 'repo', name: 'my-app', path: dir, remote: 'origin', dev: 'main' }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 200)}`);
  assert.equal(a.json.restart, false, 'a repo waits for no start');
  const seen = await until(async () => { const x = await branchesText(d); return x.includes('my-app') && x.includes('feature/one') ? x : null; });
  assert.ok(seen, `Branches shows my-app and feature/one: ${(await branchesText(d)).slice(0, 300)}`);
  const tk = await d.post('/api/tickets', { name: 'try the board', ownerWords: 'try it', repo: 'my-app' }); assert.ok([200, 201].includes(tk.status), `ticket: ${tk.status} ${tk.text.slice(0, 200)}`);
  assert.ok((await d.get('/api/board')).text.includes('"repo":"my-app"'), 'the ticket of my-app is on the board');
  assert.equal(d.child.pid, pid); assert.equal(d.child.exitCode, null);
});

test('CON-T7 §2: a second repo and a changed first: one reader writes the state, no project that stays is lost', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const one = await gitFolder(join(d.home, 'my-app')), two = await gitFolder(join(d.home, 'other-app'), { branches: ['feature/two'] });
  const a = await d.add({ kind: 'repo', name: 'my-app', path: one }); assert.equal(a.status, 200);
  assert.ok(await until(async () => (await branchesText(d)).includes('my-app')));
  const b = await d.add({ kind: 'repo', name: 'other-app', path: two }); assert.equal(b.status, 200);
  const c = await d.change(a.json.connectors[0].id, { kind: 'repo', name: 'my-app', path: one, dev: 'main' }); assert.equal(c.status, 200);
  assert.ok(await until(async () => { const x = await branchesText(d); return x.includes('my-app') && x.includes('other-app') && x.includes('feature/two'); }));
  await later(1500); // the old readers would still be finishing a round
  for (let i = 0; i < 25; i++) { const s = state(d); if (s) { assert.doesNotThrow(() => JSON.parse(s), 'the state file is whole'); assert.ok(s.includes('other-app') || !s.includes('my-app'), 'a stale reader wrote a state without the second repo'); } await later(250); }
});

test('CON-T7 §3: remove the repo: its row is gone and stays gone', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const dir = await gitFolder(join(d.home, 'my-app')); const a = await d.add({ kind: 'repo', name: 'my-app', path: dir }); assert.equal(a.status, 200);
  assert.ok(await until(async () => (await branchesText(d)).includes('my-app')));
  const r = await d.remove(a.json.connectors[0].id); assert.equal(r.status, 200); await later(2500); const left = state(d);
  assert.ok(await until(async () => !(await branchesText(d)).includes('my-app')), 'the row of my-app left GET /api/branches');
  for (let i = 0; i < 20; i++) { assert.ok(!(await branchesText(d)).includes('my-app'), 'a reader that is not the current one brought the row back'); await later(300); }
  assert.equal(state(d), left, 'no reader writes the state file any more');
});

test('CON-T7 §4: removed and made again, the connector is not "from config.json"', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const dir = await gitFolder(join(d.home, 'my-app')); const a = await d.add({ kind: 'repo', name: 'my-app', path: dir }); assert.equal(a.status, 200);
  assert.deepEqual(a.json.connectors[0].fromConfig ?? [], []); assert.equal((await d.remove(a.json.connectors[0].id)).status, 200);
  const b = await d.add({ kind: 'repo', name: 'my-app', path: dir }); assert.equal(b.status, 200);
  assert.deepEqual(b.json.connectors[0].fromConfig ?? [], [], 'the first add left a row in the config that the second one lost to');
  assert.equal(b.json.connectors[0].live, true); assert.deepEqual(b.json.shadowed ?? [], []);
});
