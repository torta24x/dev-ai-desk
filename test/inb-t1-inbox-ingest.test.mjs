// INB-T1 [sev:critical] T-0143: the inbox door for machines the desk cannot reach (owner 12-19: "missing tally dahshbaord
// agents running on ag server , no need to ahev acess but still the data need to be visbale her").
// Seam: POST /api/inbox/<machine> on the public listener, through createDeskServer + openInbox.
// §1 no token set: the route is off (404) and writes nothing
// §2 the local listener never takes the door
// §3 the right token writes only its own machine file, aside then rename, answers 204 with no body
// §4 a wrong, missing or other machine's token is refused (401) and writes nothing
// §5 the names mac and qserver, and names that are not machine names, are refused (404)
// §6 body over 1 MB (413), not JSON (400), wrong shape or extra keys (400)
// §7 rate limit: good sends per machine, bad tries per address (429); §7b broken % in the name = 404
// §8 no other route accepts the token
// §9 config holds only a hash: a value that is not a sha256 hex is refused at start
// §10 the stored file is rebuilt from allowed keys, texts cut and Windows home folders masked
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openInbox } from '../src/inbox-api.mjs';
import { openPasscodes } from '../src/auth.mjs';

const CONFIG = { users: ['owner'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} };
const TOKEN = 'test-token-' + 'a'.repeat(40); const OTHER = 'test-token-' + 'b'.repeat(40);
const hash = (t) => createHash('sha256').update(t).digest('hex');
const SNAP = { machine: 'ag-server', at: 1_766_000_000_000, agents: [
  { id: 'abc123', session: 'abc123', parent: null, kind: 'lead', project: 'Tally Dashboard - Test', model: 'claude-opus-5-5',
    title: 'Fix the ledger sync', ask: 'why does the sync stop', state: 'active', started: 1_765_999_000_000, last: 1_766_000_000_000, machine: 'ag-server' }] };

async function serve(t, { hashes = { 'ag-server': hash(TOKEN), 'other-box': hash(OTHER) }, publicMode = true, perMinute = 6, clock = { t: 1_766_000_000_000 }, inbox = 'make' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'inb-t1-'));
  const box = inbox === 'make' ? openInbox({ dir, hashes, perMinute, now: () => clock.t }) : inbox;
  const passcodes = openPasscodes(join(dir, 'passcodes.json'));
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode, passcodes, inbox: box });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (machine, body, token = TOKEN, extra = {}) => {
    const res = await fetch(`${base}/api/inbox/${machine}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
      body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: res.status, text: await res.text() };
  };
  return { dir, base, post, clock, files: () => readdirSync(dir).filter((f) => f !== 'passcodes.json') };
}

test('INB-T1 §1 no token set: the route is off and writes nothing', async (t) => {
  for (const s of [await serve(t, { hashes: {} }), await serve(t, { inbox: null })]) {
    assert.equal((await s.post('ag-server', SNAP)).status, 404);
    assert.equal((await s.post('ag-server', SNAP, null)).status, 404);
    assert.deepEqual(s.files(), []);
  }
});

test('INB-T1 §2 the local listener never takes the door', async (t) => {
  const s = await serve(t, { publicMode: false });
  assert.equal((await s.post('ag-server', SNAP)).status, 404);
  assert.deepEqual(s.files(), []);
});

test('INB-T1 §3 the right token writes only its own file, aside then rename, 204 with no body', async (t) => {
  const s = await serve(t);
  const r = await s.post('ag-server', SNAP);
  assert.deepEqual([r.status, r.text], [204, '']);
  assert.deepEqual(s.files(), ['ag-server.json']); // no .part left, no other machine's file
  const got = JSON.parse(readFileSync(join(s.dir, 'ag-server.json'), 'utf8'));
  assert.equal(got.machine, 'ag-server'); assert.equal(got.agents[0].title, 'Fix the ledger sync');
  assert.equal(statSync(join(s.dir, 'ag-server.json')).mode & 0o777, 0o600);
});

test('INB-T1 §4 a wrong, missing or other machine token is refused and writes nothing', async (t) => {
  const s = await serve(t);
  assert.equal((await s.post('ag-server', SNAP, 'wrong-token-' + 'c'.repeat(40))).status, 401);
  assert.equal((await s.post('ag-server', SNAP, null)).status, 401);
  assert.equal((await s.post('ag-server', SNAP, null, { authorization: `Basic ${TOKEN}` })).status, 401);
  assert.equal((await s.post('other-box', { ...SNAP, machine: 'other-box' }, TOKEN)).status, 401); // ag-server's token, other file
  assert.deepEqual(s.files(), []);
  assert.equal((await s.post('other-box', { ...SNAP, machine: 'other-box' }, OTHER)).status, 204);
  assert.deepEqual(s.files(), ['other-box.json']);
});

test('INB-T1 §5 mac, qserver and names that are not machine names are refused', async (t) => {
  const s = await serve(t, { perMinute: 100 }); // a mac or qserver hash cannot even be configured (§9)
  for (const m of ['mac', 'qserver', 'AG-SERVER', 'ag_server', 'a'.repeat(21), '..%2Fx', 'x.json'])
    assert.equal((await s.post(m, { ...SNAP, machine: m })).status, 404, m);
  assert.deepEqual(s.files(), []);
  assert.equal(existsSync(join(s.dir, 'mac.json')), false);
});

test('INB-T1 §6 body over 1 MB, not JSON, wrong shape or extra keys are refused', async (t) => {
  const s = await serve(t, { perMinute: 100 });
  const big = { ...SNAP, agents: [{ ...SNAP.agents[0], title: 'x'.repeat(1_100_000) }] };
  assert.equal((await s.post('ag-server', big)).status, 413);
  assert.equal((await s.post('ag-server', '{not json')).status, 400);
  assert.equal((await s.post('ag-server', '[]')).status, 400);
  assert.equal((await s.post('ag-server', { ...SNAP, machine: 'other-box' })).status, 400); // body names another machine
  assert.equal((await s.post('ag-server', { ...SNAP, agents: 'x' })).status, 400);
  assert.equal((await s.post('ag-server', { ...SNAP, at: 'now' })).status, 400);
  assert.equal((await s.post('ag-server', { ...SNAP, system: { cpu: 1 } })).status, 400); // unknown top-level key
  assert.equal((await s.post('ag-server', { ...SNAP, agents: [{ ...SNAP.agents[0], prompt: 'the whole prompt' }] })).status, 400); // unknown agent key
  assert.equal((await s.post('ag-server', { ...SNAP, agents: Array(2001).fill(SNAP.agents[0]) })).status, 400);
  assert.deepEqual(s.files(), []);
});

test('INB-T1 §7 good sends have their own budget per machine; bad tries are limited per address and never silence the real token', async (t) => {
  const s = await serve(t, { perMinute: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await s.post('ag-server', SNAP)).status, 204);
  assert.equal((await s.post('ag-server', SNAP)).status, 429);
  s.clock.t += 61_000;
  assert.equal((await s.post('ag-server', SNAP)).status, 204);
  const g = await serve(t, { perMinute: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await g.post('ag-server', SNAP, 'wrong-token-' + 'c'.repeat(40))).status, 401);
  assert.equal((await g.post('ag-server', SNAP, 'wrong-token-' + 'c'.repeat(40))).status, 429); // guessing is limited
  assert.equal((await g.post('ag-server', SNAP)).status, 204); // and never locks out the real reporter
});

test('INB-T1 §7b a broken percent sequence in the name is a plain 404, not a 500', async (t) => {
  const s = await serve(t);
  assert.equal((await s.post('%E0', SNAP)).status, 404);
  assert.equal((await s.post('ag%2Dserver', SNAP)).status, 404);
});

test('INB-T1 §8 no other route accepts the token', async (t) => {
  const s = await serve(t);
  for (const p of ['/api/board', '/api/flow/agents', '/api/tickets']) {
    const res = await fetch(s.base + p, { headers: { authorization: `Bearer ${TOKEN}` } });
    assert.equal(res.status, 401, p);
  }
  const page = await fetch(s.base + '/', { headers: { authorization: `Bearer ${TOKEN}` }, redirect: 'manual' });
  assert.equal(page.status, 302);
  const get = await fetch(s.base + '/api/inbox/ag-server', { headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(get.status, 404); // the door only takes POST and never reads a file back
});

test('INB-T1 §9 config holds only a sha256 hash: anything else stops the start', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inb-t1-'));
  assert.throws(() => openInbox({ dir, hashes: { 'ag-server': TOKEN } }), /sha256/);
  assert.throws(() => openInbox({ dir, hashes: { mac: hash(TOKEN) }, old: { local: null, reporter: 'mac' } }), /mac/);
  assert.throws(() => openInbox({ dir, hashes: { 'Bad Name': hash(TOKEN) } }), /machine name/);
  assert.equal(openInbox({ dir, hashes: {} }).on, false);
  assert.equal(openInbox({ dir, hashes: { 'ag-server': hash(TOKEN).toUpperCase() } }).on, true);
});

test('INB-T1 §10 the stored file keeps allowed keys only, cut, Windows home folders masked', async (t) => {
  const s = await serve(t);
  const a = { ...SNAP.agents[0], title: 'Open C:\\Users\\Bob Smith\\Desktop\\ledger.xlsx', ask: 'read c:/users/bob/notes.txt please', model: 'm'.repeat(200) };
  assert.equal((await s.post('ag-server', { ...SNAP, agents: [a] })).status, 204);
  const got = JSON.parse(readFileSync(join(s.dir, 'ag-server.json'), 'utf8')).agents[0];
  assert.doesNotMatch(got.title, /Bob/); assert.match(got.title, /~\\Desktop\\ledger\.xlsx/);
  assert.doesNotMatch(got.ask, /bob/); assert.equal(got.model.length, 60);
  assert.deepEqual(Object.keys(got).sort(), ['ask', 'id', 'kind', 'last', 'machine', 'model', 'parent', 'project', 'session', 'started', 'state', 'title']);
});
