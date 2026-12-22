// FLW-T74 [sev:high] Dev Desk T-0172: GET / POST /api/chainflow with the timed fable flow (contract C1), over a real server.
// Owner words (2026-12-21 21:20, verbatim): "6 hours, everything will be running via Fable only. ... Make this as a setting in
// dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// §1 GET carries until, leftMs, hours and models.medium / advanced / fable with exact types.
// §2 POST { flow: 'fable', hours } by an owner writes word, until and outbox; a second POST restarts the timer.
// §3 non-owner 403, pinned 409, bad hours 400: nothing written. POST medium / advanced ignores hours.
// §4 /api/flow chainFlow block: current() keys + the three model maps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { listAgents } from '../src/collector.mjs';
import { openChainFlow, stageModels } from '../src/chain-flow.mjs';
import { flowRoute } from '../src/flowapi.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const read = (f) => readFileSync(f, 'utf8');
const maybe = (f) => (existsSync(f) ? read(f) : null);

async function desk(t, { word = 'advanced', pinned = null } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'fab-api-'));
  const qsFile = join(tmp, 'qs', '.claude', 'hooks', 'chain-flow');
  const inbox = join(tmp, 'inbox'); mkdirSync(inbox, { recursive: true }); mkdirSync(dirname(qsFile), { recursive: true });
  if (word) writeFileSync(qsFile, word + '\n');
  const logFile = join(tmp, 'log.jsonl');
  const chainFlow = openChainFlow({ file: qsFile, logFile, outboxFile: join(inbox, 'chain-flow'), inboxDir: inbox, ...(pinned ? { pinned } : {}) });
  const db = new DatabaseSync(':memory:'); listAgents(db);
  const server = createDeskServer(openStore(':memory:', CONFIG), { flow: { db, config: {}, chainFlow } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, user = 'owner', body) => {
    const res = await fetch(base + '/api/chainflow', { method, headers: { 'x-desk-user': user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  const files = () => [maybe(qsFile), maybe(qsFile + '-until'), maybe(join(inbox, 'chain-flow')), maybe(logFile)];
  return { qsFile, untilFile: qsFile + '-until', outbox: join(inbox, 'chain-flow'), chainFlow, db, call, files };
}

test('FLW-T74 §1 GET carries until, leftMs, hours and three model maps', async (t) => {
  const d = await desk(t);
  const g = await d.call('GET', 'manager');
  assert.equal(g.status, 200);
  assert.equal(g.json.flow, 'advanced');
  assert.equal(g.json.until, null); assert.equal(g.json.leftMs, null);
  assert.deepEqual(g.json.hours, { min: 1, max: 24, default: 6 });
  assert.deepEqual(Object.keys(g.json.models).sort(), ['advanced', 'fable', 'medium']);
  for (const f of ['medium', 'advanced', 'fable']) assert.deepEqual(g.json.models[f], stageModels(f), f);
  for (const k of ['flow', 'source', 'since', 'pinned', 'canSwitch', 'mac']) assert.ok(k in g.json, k);
});

test('FLW-T74 §2 owner POST fable writes the files; a second POST restarts the timer', async (t) => {
  const d = await desk(t);
  const t0 = Date.now();
  const p = await d.call('POST', 'owner', { flow: 'fable', hours: 6 });
  assert.equal(p.status, 200);
  assert.equal(p.json.flow, 'fable');
  assert.ok(Number.isInteger(p.json.until)); assert.ok(Number.isInteger(p.json.leftMs) && p.json.leftMs >= 0);
  assert.ok(Math.abs(p.json.until - Math.floor(t0 / 1000 + 6 * 3600)) <= 2, 'until = now + 6 h in seconds');
  assert.ok(p.json.leftMs <= 6 * 3600 * 1000 && p.json.leftMs > 6 * 3600 * 1000 - 5000);
  assert.deepEqual(p.json.hours, { min: 1, max: 24, default: 6 });
  assert.equal(read(d.qsFile), 'fable\n');
  assert.equal(read(d.untilFile), `${p.json.until}\n`);
  assert.equal(read(d.outbox), `fable ${p.json.until}\n`);
  assert.deepEqual(d.chainFlow.log().at(-1), { at: d.chainFlow.log().at(-1).at, flow: 'fable', by: 'owner', until: p.json.until });
  const g = await d.call('GET', 'manager');
  assert.equal(g.json.flow, 'fable'); assert.equal(g.json.until, p.json.until);
  const n = d.chainFlow.log().length;
  const p2 = await d.call('POST', 'owner', { flow: 'fable', hours: 2 });
  assert.equal(p2.status, 200); assert.ok(p2.json.until < p.json.until, 'restart sets a new until');
  assert.equal(d.chainFlow.log().length, n + 1);
  assert.equal(read(d.untilFile), `${p2.json.until}\n`);
  const a = await d.call('POST', 'owner', { flow: 'advanced', hours: 99 });
  assert.equal(a.status, 200); assert.equal(a.json.flow, 'advanced'); assert.equal(a.json.until, null); assert.equal(a.json.leftMs, null);
  assert.equal(existsSync(d.untilFile), false);
});

test('FLW-T74 §3 refusals write nothing', async (t) => {
  const d = await desk(t);
  await d.call('GET', 'owner'); // the first read writes the outbox and the log; refusals must add nothing after it
  const before = d.files();
  const no = await d.call('POST', 'manager', { flow: 'fable', hours: 6 });
  assert.equal(no.status, 403); assert.equal(no.json.error, 'owner_only');
  for (const body of [{ flow: 'fable', hours: 0 }, { flow: 'fable', hours: -1 }, { flow: 'fable', hours: 25 }, { flow: 'fable', hours: '6' }, { flow: 'fable' }, { flow: 'fable', hours: null }]) {
    const r = await d.call('POST', 'owner', body);
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.error, 'bad_query');
  }
  assert.deepEqual(d.files(), before);
  const pin = await desk(t, { word: 'medium', pinned: 'medium' });
  await pin.call('GET', 'owner');
  const pb = pin.files();
  const pp = await pin.call('POST', 'owner', { flow: 'fable', hours: 6 });
  assert.equal(pp.status, 409); assert.equal(pp.json.error, 'flow_pinned');
  assert.deepEqual(pin.files(), pb);
  const g = await pin.call('GET', 'owner');
  assert.deepEqual(g.json.hours, { min: 1, max: 24, default: 6 }); assert.equal(g.json.until, null); assert.equal(g.json.canSwitch, false);
});

test('FLW-T74 §4 /api/flow chainFlow block has the three maps and the until', async (t) => {
  const d = await desk(t);
  d.chainFlow.set('fable', 'owner', { hours: 3 });
  const r = flowRoute({ db: d.db, config: {}, chainFlow: d.chainFlow }, '/api/flow', new URLSearchParams());
  assert.equal(r.chainFlow.flow, 'fable');
  assert.ok(Number.isInteger(r.chainFlow.until)); assert.ok(Number.isInteger(r.chainFlow.leftMs));
  assert.deepEqual(r.chainFlow.models, { medium: stageModels('medium'), advanced: stageModels('advanced'), fable: stageModels('fable') });
});
