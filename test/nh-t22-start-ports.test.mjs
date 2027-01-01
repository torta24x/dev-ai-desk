// NH-T22 [sev:medium] Dev Desk T-0432 step NH, final r1 item 11: the real start of a test desk (startDesk of sgn-t9-kept.mjs) under load.
// A free port is free only when it is asked; another test can bind it before this desk does. The desk then says "public listener is off"
// and goes on, and the test talks to the other desk (NH-T17 s2 got a 401, NH-T7 s3 ECONNREFUSED in run r1).
// s1 the public port is taken: the start tries again on new ports, and both ports answer this desk
// s2 the local port is taken: the same · s3 every pick taken: the start ends with an error that names the tries, no desk is left
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { call, startDesk } from './sgn-t9-kept.mjs';

const free = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
// Another program on a port: it answers 418 to each call.
const other = async (t) => { const s = createServer((q, r) => { r.statusCode = 418; r.end('other'); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); t.after(() => new Promise((ok) => s.close(ok))); return s.address().port; };
// A picker that gives the ports of the list first, then free ones.
const picker = (first) => { const list = [...first]; const p = async () => { p.n++; return list.length ? list.shift() : free(); }; p.n = 0; return p; };
const ours = async (port) => { const r = await call(port, 'GET', '/api/health'); return r.status; };

test('NH-T22 s1 the public port is taken: a new start on new ports, and both answer this desk', async (t) => {
  const busy = await other(t); const pick = picker([await free(), busy]);
  const d = await startDesk({ pick }); t.after(() => d.stop());
  assert.ok(pick.n >= 4, `the ports were picked again: ${pick.n} picks`); assert.notEqual(d.P, busy); assert.notEqual(d.L, busy);
  assert.notEqual(await ours(d.P), 418, 'the public port is this desk'); assert.notEqual(await ours(d.L), 418, 'the local port is this desk');
  assert.match(d.out(), new RegExp(`public listener on [^\\s]+:${d.P}\\b`));
});

test('NH-T22 s2 the local port is taken: the same', async (t) => {
  const busy = await other(t); const pick = picker([busy]);
  const d = await startDesk({ pick }); t.after(() => d.stop());
  assert.ok(pick.n >= 4, `the ports were picked again: ${pick.n} picks`); assert.notEqual(d.L, busy); assert.notEqual(await ours(d.L), 418); assert.notEqual(await ours(d.P), 418);
});

test('NH-T22 s3 each pick taken: an error that names the tries', async (t) => {
  const busy = await other(t); const pick = async () => busy;
  await assert.rejects(startDesk({ pick, tries: 2 }), /did not start \(try 2 of 2/);
});
