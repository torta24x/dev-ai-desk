// MOD-T8 [sev:critical] Dev Desk T-0425: the public listener never holds the docs or the handover, and a guest learns no machine name when the sessions are off.
// Owner words (25 Dec, verbatim): "the public one, and the private one both need to have a login detail".
// s1 docs, handover and the file of the tries are in the local parts only, the inbox door in the public parts only, before and after a switch
// s2 over the wire: docs and handover on, and the public address answers as if they were not there
// s3 the sessions are off: the names of the inbox machines stay masked for a guest
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mk, modulesDesk } from './fixtures/modules-desk.mjs';

const on = (part) => ({ legacy: () => ({ on: true }), start: () => ({ stop() {}, status: () => ({ ok: true }), part }) });
const docs = { route: async () => ({ status: 200, text: '{"on":true}' }), write: (res, r) => { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(r.text); } };
const defs = () => [mk('docs', on({ docs })), mk('sessions', { legacy: () => ({ on: false }) }), mk('claude', on({ accounts: null })), mk('handover', on({ handover: { history: () => [] }, triesFile: '/made/up' })), mk('machines', on({ inbox: { on: false } }))];

test('MOD-T8 s1 the parts of each listener', async (t) => {
  const d = await modulesDesk(t, { defs: defs() }), look = () => [false, true].map((p) => { const x = d.modules.parts(p); return [Boolean(x.docs), x.docsThere, Boolean(x.handover), Boolean(x.triesFile), Boolean(x.inbox)]; });
  assert.deepEqual(look(), [[true, true, true, true, false], [false, true, false, false, true]]); await d.modules.disconnect('docs'); assert.deepEqual(look(), [[false, false, true, true, false], [false, false, false, false, true]]); await d.modules.connect('docs'); assert.equal(look()[1][0], false);
});
test('MOD-T8 s2 over the wire', async (t) => {
  const d = await modulesDesk(t, { defs: defs() }); assert.deepEqual((await d.ask('GET', '/api/docs')).json, { on: true });
  assert.deepEqual((await d.ask('GET', '/api/docs', null, { door: 'public' })).json, { on: false, why: 'address' }); assert.equal((await d.ask('GET', '/api/docs/map', null, { door: 'public' })).status, 404); assert.equal((await d.ask('GET', '/api/handover', null, { door: 'public' })).status, 404); assert.equal((await d.ask('GET', '/api/handover', null, { headers: { via: 'x' } })).status, 404);
  assert.equal((await d.ask('GET', '/api/board')).json.handover.on, true); assert.equal((await d.ask('GET', '/api/board', null, { door: 'public' })).json.handover, undefined);
  const wide = await modulesDesk(t, { defs: defs(), config: { host: '0.0.0.0' } }); assert.deepEqual((await wide.ask('GET', '/api/docs', null, { headers: { host: '127.0.0.1' } })).json, { on: false, why: 'address' }, 'a local listener that is open to others holds none');
});
test('MOD-T8 s3 a guest and the names of the machines', async (t) => {
  const d = await modulesDesk(t, { defs: defs(), config: { branches: { repos: [{ name: 'Open One', dir: '/made/up', private: false }] } } }); writeFileSync(join(d.inboxDir, 'zz-box-nine.json'), JSON.stringify({ machine: 'zz-box-nine', at: Date.now(), agents: [] }));
  const t1 = d.store.createTicket({ name: 'it runs on zz-box-nine today', repo: 'Open One' }, 'owner1'); assert.equal(d.modules.state('sessions'), 'off');
  const owner = await d.ask('GET', `/api/tickets/${t1.key}`), guest = await d.ask('GET', `/api/tickets/${t1.key}`, null, { who: 'viewer1', door: 'public' }); assert.match(owner.text, /zz-box-nine/); assert.equal(guest.status, 200, guest.text); assert.doesNotMatch(guest.text, /zz-box-nine/);
});
