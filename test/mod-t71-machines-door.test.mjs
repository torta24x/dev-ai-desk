// MOD-T71 [sev:critical] Dev Desk T-0425: the inbox door with the module on and off, through the real public listener.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 off: 404, and the answer comes before any body · s2 on: a good token 204, a bad one 401, as today · s3 off again: nothing new is written, the old file stays
// s4 a send that is under way at the disconnect writes nothing after it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import def from '../src/modules/machines/index.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { openStore } from '../src/store.mjs';
import { fakeCtx, openModules } from './mod-kit.mjs';

const TOKEN = 'zz-made-up-token-' + 'a'.repeat(20), HASH = createHash('sha256').update(TOKEN).digest('hex');
const SNAP = (at) => JSON.stringify({ machine: 'box-a', at, agents: [] });
async function rig(t) {
  const b = fakeCtx({ config: { inbox: { tokenHashes: { 'box-a': HASH } } }, site: { machine: { id: 'local' } } }); mkdirSync(b.inboxDir, { recursive: true });
  const m = openModules({ defs: [def], base: b }); await m.startAll(); t.after(() => m.stopAll());
  // A listener takes its parts when it is made: one for each state that is looked at.
  const serve = async () => { const s = createDeskServer(openStore(':memory:', { users: ['owner'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} }), { publicMode: true, passcodes: openPasscodes(join(b.root, 'passcodes.json')), inbox: m.parts(true).inbox });
    await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => { s.closeAllConnections(); s.close(r); })); return s.address().port; };
  return { b, m, serve, file: join(b.inboxDir, 'box-a.json') };
}
// The head goes first. body null = the body is promised and never sent: an answer proves that nobody waited for it.
const open = (port, token) => { const req = request({ host: '127.0.0.1', port, path: '/api/inbox/box-a', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': SNAP(1).length, authorization: `Bearer ${token}` } });
  const answer = new Promise((ok, no) => { req.on('response', (r) => { r.resume(); ok(r.statusCode); }); req.on('error', no); }); answer.catch(() => {}); req.flushHeaders(); return { req, answer }; };
const send = async (port, token, body) => { const { req, answer } = open(port, token); if (body !== null) req.end(body); const code = await answer; req.destroy(); return code; };

test('MOD-T71 s1 s2 s3 off 404 with no body read, on as today, off again', async (t) => {
  const r = await rig(t); let port = await r.serve();
  assert.equal(await send(port, TOKEN, SNAP(1)), 204); assert.equal(JSON.parse(readFileSync(r.file, 'utf8')).at, 1); assert.equal(await send(port, `${TOKEN}x`, null), 401);
  const old = port; await r.m.disconnect('machines'); port = await r.serve();
  assert.equal(await send(port, TOKEN, null), 404); assert.equal(await send(port, `${TOKEN}x`, null), 404); assert.equal(await send(old, TOKEN, null), 404, 'a listener that still holds the old door');
  assert.equal(JSON.parse(readFileSync(r.file, 'utf8')).at, 1, 'the file of before stays as it is'); await r.m.connect('machines'); assert.equal(await send(await r.serve(), TOKEN, SNAP(2)), 204);
});
test('MOD-T71 s4 a send under way at the disconnect', async (t) => {
  const r = await rig(t), door = r.m.part('machines').inbox; let give, asked; const body = new Promise((ok) => { give = ok; }), reads = new Promise((ok) => { asked = ok; });
  const req = { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, async* [Symbol.asyncIterator]() { asked(); yield Buffer.from(await body); } };
  const answer = door.handle(req, 'box-a', ''); await reads; await r.m.disconnect('machines'); assert.equal(r.m.state('machines'), 'off', 'the stop does not wait for a slow sender');
  give(SNAP(1)); assert.equal((await answer).status, 404); assert.equal(existsSync(r.file), false); assert.deepEqual(readdirSync(r.b.inboxDir), []);
});
