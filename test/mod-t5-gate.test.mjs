// MOD-T5 [sev:critical] Dev Desk T-0425: the gate of the modules stands after the sign-in, and each address of today has one owner at the most.
// Owner words (2027-01-01, verbatim): "every outside link is a module ... connect and disconnect on the page".
// s1 nobody who is not signed in learns whether a module is on: 401 before any off answer, a wrong name 403
// s2 a new route answers only while its module is on; an address of today lets its own line answer
// s3 each row of test/sgn-t2-routes.mjs belongs to one kind at the most, and the routes of every module of today are claimed
// s4 the inbox door: off = 404 before a token or a body is read; the local listener has none
// s5 /mod-<kind>.js is served for a kind on the list only, and /api/m/ is for an owner
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findModules, openModules } from '../src/modules/registry.mjs';
import { seedDefs } from '../src/modules/seed.mjs';
import * as server from '../src/server.mjs';
import { ROOT, call } from './fixtures/connectors-desk.mjs';
import { mk, modulesDesk } from './fixtures/modules-desk.mjs';
import { ROUTES } from './sgn-t2-routes.mjs';

const time = () => mk('mytime', { routes: [{ method: 'GET', path: /^\/api\/m\/mytime\/week$/, off: { status: 200, body: { off: true } } }], handle: ({ method, path, query, who, isOwner, body, headers, local }) => ({ status: 200, body: { method, path, q: query.get('q'), who, isOwner, body, type: headers['content-type'] ?? null, local } }) });
const docs = (seen) => mk('docs', { routes: [{ method: 'GET', path: /^\/api\/docs$/, off: 'pass' }], start: () => ({ stop() {}, status: () => ({ ok: true }), part: { docs: { route: async () => { seen.push('docs'); return { status: 200, text: '{"on":true}' }; }, write: (res, r) => { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(r.text); } } } }) });

test('MOD-T5 s1 401 comes before any off answer', async (t) => {
  const d = await modulesDesk(t, { defs: [time(), docs([])] });
  for (const path of ['/api/m/mytime/week', '/api/m/mytime/other', '/api/m/ci/x', '/api/modules', '/api/docs']) {
    assert.equal((await d.ask('GET', path, null, { door: 'public', who: null })).status, 401, path); assert.equal((await d.ask('GET', path, null, { who: null })).status, 403, path); assert.equal((await d.ask('GET', path, null, { who: 'stranger' })).status, 403, path);
  }
});
test('MOD-T5 s2 off, on, off: a new route and one of today', async (t) => {
  const seen = [], d = await modulesDesk(t, { defs: [time(), docs(seen)] }), week = () => d.ask('GET', '/api/m/mytime/week?q=1');
  assert.deepEqual((await week()).json, { off: true }); assert.equal((await d.ask('GET', '/api/m/mytime/other')).status, 404); assert.deepEqual((await d.ask('GET', '/api/docs')).json, { on: false });
  assert.equal((await d.act('mytime', 'connect')).status, 200); assert.equal((await d.act('docs', 'connect')).status, 200);
  assert.deepEqual((await week()).json, { method: 'GET', path: '/api/m/mytime/week', q: '1', who: 'owner1', isOwner: true, body: null, type: null, local: true }); assert.deepEqual((await d.ask('POST', '/api/m/mytime/add', { a: 1 })).json.body, { a: 1 }); assert.deepEqual([(await d.ask('POST', '/api/m/mytime/add', {}, { door: 'public' })).json].map((r) => [r.type, r.local]), [['application/json', false]]); assert.deepEqual((await d.ask('GET', '/api/docs')).json, { on: true });
  assert.equal((await d.ask('POST', '/api/m/mytime/add', { a: 1 }, { headers: { origin: 'https://evil.example' } })).status, 403);
  for (const who of ['viewer1', 'agent1']) assert.equal((await d.ask('GET', '/api/m/mytime/week', null, { who })).status, 404, who);
  await d.act('mytime', 'disconnect'); await d.act('docs', 'disconnect'); assert.deepEqual((await week()).json, { off: true }); assert.deepEqual((await d.ask('GET', '/api/docs')).json, { on: false }); assert.equal(seen.length, 1);
});
test('MOD-T5 s3 one owner for each address of today', async () => {
  const { defs } = await findModules({ seed: seedDefs(server) }), m = openModules({ defs }), none = [], core = /^\/(?:$|index|board|log)|^\/api\/(?:health|people|board|tickets|similar|layout|view-projects|connectors|modules|m)(?:\/|$)/;
  for (const r of ROUTES) { const own = m.claims(r.method, r.path); assert.ok(own.length <= 1, `${r.method} ${r.path}: ${own.join(', ')}`); if (!own.length && !core.test(r.path)) none.push(`${r.method} ${r.path}`); if (own.length && !r.path.startsWith('/api/m/')) assert.equal(m.gate(r.method, r.path), null, `${r.path} says pass`); }
  assert.deepEqual(none, [], 'an address of a module that no module claims');
});
test('MOD-T5 s4 the inbox door asks its module first', async (t) => {
  const seen = [], inbox = () => mk('machines', { start: () => ({ stop() {}, status: () => ({ ok: true }), part: { inbox: { on: true, handle: async (_req, name) => { seen.push(name); return { status: 204 }; } } } }) });
  const d = await modulesDesk(t, { defs: [inbox()] }), send = (door) => d.ask('POST', '/api/inbox/box1', 'not json', { door, who: null, headers: { authorization: 'Bearer made-up' } });
  assert.deepEqual([(await send('public')).status, (await send('local')).status, seen.length], [404, 404, 0]); await d.act('machines', 'connect');
  assert.deepEqual([(await send('public')).status, (await send('local')).status, seen.length], [204, 404, 1]); await d.act('machines', 'disconnect'); assert.equal((await send('public')).status, 404); assert.equal(seen.length, 1);
});
test('MOD-T5 s5 the page files of a module', async (t) => {
  const publicDir = mkdtempSync(join(tmpdir(), 'mod-t5-')); cpSync(join(ROOT, 'public'), publicDir, { recursive: true }); for (const f of ['mod-mytime.js', 'mod-zz.js', 'mod-mytime.css']) writeFileSync(join(publicDir, f), '/* made up */');
  const d = await modulesDesk(t, { defs: [time(), mk('docs')], server: { publicDir } }), get = async (path) => { const r = await call(d.port('local'), 'GET', path, { headers: { 'x-desk-user': 'owner1' } }); return [r.status, r.headers['content-type']?.split(';')[0]]; };
  assert.deepEqual(await get('/mod-mytime.js'), [200, 'text/javascript']); assert.deepEqual(await get('/mod-mytime.css'), [200, 'text/css']); assert.equal((await get('/mod-zz.js'))[0], 404, 'no such kind'); assert.equal((await get('/mod-docs.js'))[0], 404, 'it has no file'); assert.equal((await get('/mod-../server.js'))[0], 404);
});
