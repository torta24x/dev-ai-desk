// FLW-T81 [sev:high] Dev Desk T-0206: GET / POST /api/chainflow with the three levels, over a real server (own HOME, own data folder).
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 GET: no until, leftMs or hours; a model map for every word; the desk reads the temp word file (checked before any POST).
// §2 an owner sets each of the four words: 200, word file, outbox and log follow; hours in the body are ignored.
// §3 refusals write nothing: non-owner 403, fable and unknown words 400, pinned 409.
// §4 /api/flow says the flow in force with no time in it.
// §5 public listener: no session 401 (the header alone too), signed-in non-owner 403, signed-in owner 200.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { listAgents } from '../src/collector.mjs';
import { stageModels } from '../src/chain-flow.mjs';
import { openDeskChainFlow } from '../src/chainflow-api.mjs';

// the real word file of this account (userInfo ignores HOME): bytes, mtime and the until file must not move
const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

const CONFIG = { users: ['owner', 'manager', 'asha'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const FOUR = ['medium', 'advanced', 'advanced2', 'advanced3'];
const maybe = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);

async function desk(t, { word = 'medium', pinned = null, publicMode = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'flw81-')); const home = join(tmp, 'home'), dataDir = join(tmp, 'data'), inboxDir = join(dataDir, 'inbox');
  const file = join(home, '.claude', 'hooks', 'chain-flow'); mkdirSync(dirname(file), { recursive: true }); mkdirSync(inboxDir, { recursive: true });
  writeFileSync(file, word + '\n');
  const homeWas = process.env.HOME; process.env.HOME = home; // whatever reads HOME reads the temp one
  const chainFlow = openDeskChainFlow({ config: { chainFlowFile: file, ...(pinned ? { chainFlow: pinned } : {}) }, home, dataDir, inboxDir });
  const db = new DatabaseSync(':memory:'); listAgents(db);
  const passcodes = publicMode ? openPasscodes(join(tmp, 'passcodes.json')) : null;
  if (passcodes) { passcodes.set('owner', 'correct horse battery'); passcodes.set('asha', 'another long passcode'); }
  const server = createDeskServer(openStore(':memory:', CONFIG), { ...(publicMode ? { publicMode, passcodes } : {}), flow: { db, config: {}, chainFlow } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); process.env.HOME = homeWas; rmSync(tmp, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (method, path, headers, body) => {
    const res = await fetch(base + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const call = (method, user = 'owner', body, path = '/api/chainflow') => send(method, path, { 'x-desk-user': user }, body);
  const outbox = join(inboxDir, 'chain-flow'), logFile = join(dataDir, 'chain-flow-log.jsonl');
  // the desk under test must answer from the temp file before any test posts to it
  const first = chainFlow.current(); assert.equal(first.flow, pinned ?? word); assert.equal(maybe(outbox), `${word}\n`, 'the desk mirrors the temp word');
  return { file, outbox, logFile, chainFlow, send, call, files: () => [file, file + '-until', outbox, logFile].map(maybe) };
}

test('FLW-T81 §1 GET has the maps and no timer keys', async (t) => {
  const d = await desk(t);
  const g = await d.call('GET', 'manager');
  assert.equal(g.status, 200); assert.equal(g.json.flow, 'medium', 'the temp word, not the real one'); assert.equal(g.json.source, 'file');
  assert.deepEqual(Object.keys(g.json).sort(), ['canSwitch', 'flow', 'mac', 'models', 'pinned', 'since', 'source']);
  assert.deepEqual(Object.keys(g.json.models), [...FOUR, 'fable']);
  assert.equal(g.json.models.advanced2.review, 'fable'); assert.equal(g.json.models.advanced2.build, 'opus'); assert.equal(g.json.models.advanced3.run, 'fable');
  for (const w of Object.keys(g.json.models)) assert.deepEqual(g.json.models[w], stageModels(w), w);
  assert.equal(g.json.canSwitch, false); assert.equal((await d.call('GET')).json.canSwitch, true);
});

test('FLW-T81 §2 an owner sets each word and the files follow', async (t) => {
  const d = await desk(t); let n = d.chainFlow.log().length;
  for (const body of [{ flow: 'advanced' }, { flow: 'advanced2' }, { flow: 'advanced3', hours: 6 }, { flow: 'medium', hours: 'x' }]) {
    const p = await d.call('POST', 'owner', body);
    assert.equal(p.status, 200, body.flow); assert.equal(p.json.flow, body.flow);
    for (const k of ['until', 'leftMs', 'hours']) assert.equal(k in p.json, false, k);
    assert.equal(maybe(d.file), `${body.flow}\n`); assert.equal(maybe(d.outbox), `${body.flow}\n`); assert.equal(existsSync(d.file + '-until'), false);
    assert.equal(d.chainFlow.log().length, ++n); const e = d.chainFlow.log().at(-1); assert.equal(e.flow, body.flow); assert.equal(e.by, 'owner'); assert.equal('until' in e, false);
    assert.equal((await d.call('GET', 'manager')).json.flow, body.flow);
  }
});

test('FLW-T81 §3 refusals write nothing', async (t) => {
  const d = await desk(t, { word: 'advanced' }); const before = d.files();
  for (const flow of [...FOUR, 'fable']) { const no = await d.call('POST', 'manager', { flow }); assert.equal(no.status, 403, flow); assert.equal(no.json.error, 'owner_only'); }
  for (const body of [{ flow: 'fable' }, { flow: 'fable', hours: 6 }, { flow: 'advanced4' }, { flow: 'L2' }, { flow: null }, {}, undefined]) {
    const r = await d.call('POST', 'owner', body); assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.error, 'bad_query');
  }
  assert.deepEqual(d.files(), before);
  const pin = await desk(t, { word: 'medium', pinned: 'advanced2' }); const pb = pin.files();
  const p = await pin.call('POST', 'owner', { flow: 'advanced3' }); assert.equal(p.status, 409); assert.equal(p.json.error, 'flow_pinned');
  assert.deepEqual(pin.files(), pb);
  const g = (await pin.call('GET')).json; assert.equal(g.flow, 'advanced2'); assert.equal(g.pinned, true); assert.equal(g.canSwitch, false);
});

test('FLW-T81 §4 the graph answer names the level and has no time in it', async (t) => {
  const d = await desk(t); await d.call('POST', 'owner', { flow: 'advanced3' });
  const f = await d.call('GET', 'owner', undefined, '/api/flow'); assert.equal(f.status, 200);
  assert.equal(f.json.chainFlow.flow, 'advanced3');
  for (const k of ['until', 'leftMs', 'hours']) assert.equal(k in f.json.chainFlow, false, k);
  assert.deepEqual(Object.keys(f.json.chainFlow.models), [...FOUR, 'fable']);
});

test('FLW-T81 §5 public listener: only a signed-in owner sets a level', async (t) => {
  const d = await desk(t, { publicMode: true }); const before = d.files(); const body = { flow: 'advanced2' };
  for (const headers of [{}, { 'x-desk-user': 'owner' }]) { const r = await d.send('POST', '/api/chainflow', headers, body); assert.equal(r.status, 401); assert.equal(r.json.error, 'not_signed_in'); }
  const signIn = async (user, passcode) => { const r = await d.send('POST', '/login', {}, { user, passcode }); assert.equal(r.status, 200, user); return { cookie: r.cookie }; };
  const asha = await signIn('asha', 'another long passcode');
  for (const headers of [asha, { ...asha, 'x-desk-user': 'owner' }]) { const r = await d.send('POST', '/api/chainflow', headers, body); assert.equal(r.status, 403); assert.equal(r.json.error, 'owner_only'); }
  assert.deepEqual(d.files(), before, 'nothing written on refusal');
  const owner = await signIn('owner', 'correct horse battery');
  assert.equal((await d.send('POST', '/api/chainflow', owner, { flow: 'fable', hours: 6 })).status, 400); assert.deepEqual(d.files(), before);
  const ok = await d.send('POST', '/api/chainflow', owner, body); assert.equal(ok.status, 200); assert.equal(ok.json.flow, 'advanced2');
  assert.equal(maybe(d.file), 'advanced2\n'); assert.equal(maybe(d.outbox), 'advanced2\n'); assert.equal(d.chainFlow.log().at(-1).by, 'owner');
});

test('FLW-T81 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => {
  assert.deepEqual(realState(), REAL_BEFORE);
});
