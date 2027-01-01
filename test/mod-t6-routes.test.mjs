// MOD-T6 [sev:critical] Dev Desk T-0425: the routes of the modules: the place, the owner, the page, the passcode, the guest, and the list of changes.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page".
// s1 the answer has the frozen shape, and only an owner at this machine or behind https gets it
// s2 a change needs the desk's own page and the passcode; a refusal changes nothing; each has its row
// s3 the codes: needed_by with the names, held, fixed, unknown, a value that is not right, a secret in the wrong box
// s5 the page /settings/modules stands where its routes stand, and is for an owner; want says what the next start brings
// s4 delete data, test and secret over the wire; a wrong passcode closes the door after five
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PASS, marker } from './fixtures/connectors-desk.mjs';
import { mk, modulesDesk, row } from './fixtures/modules-desk.mjs';

const defs = () => [mk('sessions'), mk('chat', { needs: ['sessions'] }), mk('signin', { fixed: true }), mk('docs', { about: 'made up', data: ['docs-cache'], fields: [{ key: 'root', label: 'Folder', type: 'path', configKey: 'docs.root', required: true }], secrets: [{ key: 'token', label: 'Token' }], tabs: [{ id: 'docsTab', view: 'docs' }], jobs: [{ name: 'scan', everyMs: 1000 }], test: async (v) => (v.root === '/good' ? { ok: true } : { ok: false, why: 'no such folder', fix: 'give another' }) })];

test('MOD-T6 s1 the shape, the place and the owner', async (t) => {
  const d = await modulesDesk(t, { defs: defs() }), r = await d.ask('GET', '/api/modules'); assert.equal(r.status, 200); assert.equal(r.json.fresh, false);
  assert.deepEqual(row(r.json.modules, 'docs'), { kind: 'docs', label: 'docs', about: 'made up', state: 'off', reason: null, fix: null, status: null, needs: [], uses: [], neededBy: [], live: true, fixed: false, instances: 'one', onSeed: false, want: false, found: false, tabs: [{ id: 'docsTab', view: 'docs' }], jobs: [{ name: 'scan', everyMs: 1000 }], data: ['docs-cache'],
    fields: [{ key: 'root', label: 'Folder', type: 'path', required: true, configKey: 'docs.root', value: null, from: 'fallback' }], secrets: [{ key: 'token', label: 'Token', set: false }] });
  assert.equal((await d.ask('GET', '/api/modules', null, { door: 'public' })).status, 200); assert.equal((await d.ask('GET', '/api/modules', null, { door: 'public', headers: { 'x-forwarded-proto': 'http' } })).status, 404, 'no https'); assert.equal((await d.ask('GET', '/api/modules', null, { headers: { via: 'a relay' } })).status, 404, 'relayed');
  for (const [who, door] of [['viewer1', 'local'], ['agent1', 'local'], ['viewer1', 'public']]) for (const [m, p] of [['GET', '/api/modules'], ['POST', '/api/modules/docs/connect']]) assert.ok([403, 404].includes((await d.ask(m, p, m === 'GET' ? null : { passcode: PASS(who) }, { who, door })).status), `${who} ${door} ${m}`);
  for (const [m, p] of [['POST', '/api/modules'], ['GET', '/api/modules/docs/connect'], ['POST', '/api/modules/docs/other'], ['GET', '/api/modules/']]) assert.equal((await d.ask(m, p, {})).status, 404, `${m} ${p}`);
  assert.equal(d.modules.state('docs'), 'off'); assert.deepEqual(d.modulesDoor.audit.last(), []);
});
test('MOD-T6 s2 the page, the passcode, the row', async (t) => {
  const d = await modulesDesk(t, { defs: defs() });
  const code = async (p) => { const r = await p; return [r.status, r.json?.code ?? r.json?.error ?? 'ok']; };
  assert.deepEqual(await code(d.act('docs', 'connect', {}, { headers: { origin: 'https://evil.example' } })), [403, 'bad_host']); // the desk's first check: no other page reaches it
  assert.deepEqual(await code(d.act('docs', 'connect', {}, { door: 'public', headers: { origin: 'https://evil.example' } })), [403, 'bad_origin']); assert.deepEqual(await code(d.act('docs', 'connect', {}, { headers: { 'content-type': 'text/plain' } })), [403, 'bad_origin']);
  assert.deepEqual(await code(d.ask('POST', '/api/modules/docs/connect', {})), [401, 'bad_passcode']); assert.deepEqual(await code(d.act('docs', 'connect', { passcode: 'wrong words here' })), [401, 'bad_passcode']); assert.deepEqual(await code(d.act('docs', 'connect', { more: 1 })), [400, 'bad_request']);
  assert.equal(d.modules.state('docs'), 'off'); assert.equal(existsSync(join(d.dataDir, 'modules.json')), false); assert.deepEqual(d.modulesDoor.audit.last().map((r) => [r.who, r.action, r.kind, r.ok, r.reason]), [['owner1', 'module_connect', 'docs', false, 'bad_passcode']], 'one row a minute for one word');
  assert.deepEqual((await d.act('docs', 'connect')).json, { ok: true, state: 'on', again: [] }); assert.deepEqual((await d.act('docs', 'disconnect', {}, { door: 'public' })).json, { ok: true, stopped: ['docs'], again: [] });
  assert.deepEqual(d.modulesDoor.audit.last(2).map((r) => [r.who, r.door, r.action, r.ok]), [['owner1', 'public', 'module_disconnect', true], ['owner1', 'local', 'module_connect', true]]);
});
test('MOD-T6 s3 every refusal has its word', async (t) => {
  let held = null; const d = await modulesDesk(t, { defs: defs(), base: { held: () => held } }), code = async (...a) => { const r = await d.act(...a); return [r.status, r.json.code]; };
  const need = await d.act('chat', 'connect'); assert.equal(need.status, 409); assert.deepEqual([need.json.ok, need.json.code, need.json.needs], [false, 'needs_off', ['sessions']]);
  await d.act('sessions', 'connect'); await d.act('chat', 'connect'); const by = await d.act('sessions', 'disconnect'); assert.equal(by.status, 409); assert.deepEqual([by.json.code, by.json.neededBy], ['needed_by', ['chat']]); assert.equal(d.modules.state('sessions'), 'on');
  held = 'H-1'; assert.deepEqual(await code('sessions', 'disconnect', { withDependents: true }), [409, 'held']); held = null; assert.deepEqual((await d.act('sessions', 'disconnect', { withDependents: true })).json.stopped, ['chat', 'sessions']);
  assert.deepEqual(await code('signin', 'disconnect'), [409, 'fixed']); assert.deepEqual(await code('nothing', 'connect'), [404, 'unknown_kind']); assert.deepEqual(await code('docs', 'connect', { values: { root: 'x y' } }), [400, 'bad_request']); assert.deepEqual(await code('docs', 'connect', { values: [] }), [400, 'bad_request']);
  assert.deepEqual(await code('docs', 'connect', { values: { root: `/x/${'gh'}${'p_'}${'A1b2'.repeat(8)}` } }), [400, 'secret_here']);
});
test('MOD-T6 s4 test, secret, delete data, and the lock of the passcode', async (t) => {
  const d = await modulesDesk(t, { defs: defs() }), m = marker(); writeFileSync(join(d.dataDir, 'docs-cache'), 'x');
  assert.deepEqual((await d.act('docs', 'test', { values: { root: '/bad' } })).json, { ok: false, why: 'no such folder', fix: 'give another' }); const soon = await d.act('docs', 'test', { values: { root: '/good' } }); assert.deepEqual([soon.status, soon.json.code], [429, 'busy']);
  assert.equal((await d.act('docs', 'secret', { key: 'token', value: m }, { headers: { origin: undefined } }).catch(() => ({ status: 403 }))).status, 403, 'a secret needs an origin');
  assert.deepEqual((await d.act('docs', 'secret', { key: 'token', value: m })).json, { ok: true, set: true }); assert.equal(row(await d.list(), 'docs').secrets[0].set, true); assert.equal((await d.act('docs', 'secret', { key: 'other', value: m })).status, 400); assert.deepEqual((await d.act('docs', 'secret', { key: 'token', value: null })).json, { ok: true, set: false });
  await d.act('docs', 'connect'); assert.equal((await d.act('docs', 'delete-data')).json.code, 'not_off'); await d.act('docs', 'secret', { key: 'token', value: m }); await d.act('docs', 'disconnect'); assert.equal(row(await d.list(), 'docs').secrets[0].set, false, 'a saved secret goes at once'); assert.ok(existsSync(join(d.dataDir, 'docs-cache')), 'the data stays');
  assert.deepEqual((await d.act('docs', 'delete-data')).json, { ok: true, removed: ['docs-cache'] }); assert.equal(existsSync(join(d.dataDir, 'docs-cache')), false);
  for (let i = 0; i < 5; i++) assert.equal((await d.act('docs', 'connect', { passcode: `wrong ${i}` })).status, 401); assert.deepEqual((await d.act('docs', 'connect')).json.code, 'locked');
});
test('MOD-T6 s5 the page address, and what the next start brings', async (t) => {
  const d = await modulesDesk(t, { defs: [mk('docs', { legacy: () => ({ on: true }) }), mk('public', { live: false, legacy: () => ({ on: true }) })], server: { connectors: { route: async () => ({ status: 404, body: {} }) } } }), at = async (path, o) => (await d.ask('GET', path, null, o)).status;
  for (const path of ['/settings/connectors', '/settings/modules']) { assert.equal(await at(path), 200, path); assert.equal(await at(path, { headers: { via: 'a relay' } }), 404, `${path} relayed`); assert.equal(await at(path, { door: 'public', headers: { 'x-forwarded-proto': 'http' } }), 404, `${path} no https`); assert.equal(await at(path, { door: 'public' }), 200, `${path} https`); } assert.equal(await at('/board', { headers: { via: 'a relay' } }), 200);
  const of = async (k) => { const r = row(await d.list(), k); return [r.state, r.want]; }; assert.deepEqual([await of('docs'), await of('public')], [['on', true], ['on', true]]);
  await d.act('docs', 'disconnect'); await d.act('public', 'disconnect'); assert.deepEqual([await of('docs'), await of('public')], [['off', false], ['on', false]], 'the public one goes at the next start');
});
