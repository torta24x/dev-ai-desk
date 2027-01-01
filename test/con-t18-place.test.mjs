// CON-T18 [sev:critical] Dev Desk T-0425: the page and the routes answer only on this machine, or over HTTPS through a trusted proxy.
// Owner words (lead, 1 Jan 2027, verbatim): "The page and its routes work only over localhost or HTTPS; anything else is refused."
// §1 local listener: Host 127.0.0.1, localhost and [::1] are let in (200, the page too); a LAN name on allowedHosts gets 404 on the page and on all 7 routes,
//    while the rest of the desk answers that name (so it is this rule that says 404); a RELAYED header gives 404; x-forwarded-proto on the local listener changes nothing
// §2 public listener, config.public.secureCookie not true: 404 on the page and 7 routes, with or without x-forwarded-proto https
// §3 public listener, secureCookie true: x-forwarded-proto exactly "https" from loopback: 200; missing, "http", "HTTPS", "https, http": 404
// §4 the page address /settings/connectors answers 404 where the routes do, before the page file is served
// Not tested: a peer that is not loopback (the test runs on loopback only).
// Red first: the owner's 200 on 127.0.0.1 fails (404, no route), so each test fails on its first control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConnectorDesk, call, sevenCalls, freePort, PASS, JSON_TYPE } from './fixtures/connectors-desk.mjs';

const ask = (d, [method, path, body], { host, headers = {}, port = d.L, who = 'owner1', cookie = null, origin = null } = {}) =>
  (method === 'GET' ? call(port, 'GET', path, { host, headers: { ...(cookie ? { cookie } : { 'x-desk-user': who }), ...headers } })
    : call(port, 'POST', path, { host, body: { ...body, passcode: PASS(who) }, headers: { ...JSON_TYPE, origin: origin ?? `http://${host ?? `127.0.0.1:${port}`}`, ...(cookie ? { cookie } : { 'x-desk-user': who }), ...headers } }));
const all = () => [...sevenCalls(), ['GET', '/settings/connectors', null]];
const publicCookie = async (d, proto) => { const r = await call(d.P, 'POST', '/login', { headers: { ...JSON_TYPE, origin: `${proto}://127.0.0.1:${d.P}`, ...(proto === 'https' ? { 'x-forwarded-proto': 'https' } : {}) }, body: { user: 'owner1', passcode: PASS('owner1') } });
  const c = [].concat(r.headers['set-cookie'] ?? []).map((x) => x.split(';')[0]).join('; '); assert.ok(c, `public sign-in: ${r.status} ${r.text.slice(0, 100)}`); return c; };

test('CON-T18 §1: local listener: this machine by name, a LAN name refused, a relayed request refused', async (t) => {
  const d = await startConnectorDesk({ config: { allowedHosts: ['desk.lan'] } }); t.after(() => d.stop());
  for (const host of [`127.0.0.1:${d.L}`, `localhost:${d.L}`, `[::1]:${d.L}`]) { const r = await ask(d, ['GET', '/api/connectors'], { host }); assert.equal(r.status, 200, `${host}: ${r.status} ${r.text.slice(0, 80)}`); }
  assert.equal((await ask(d, ['GET', '/settings/connectors'], { host: `localhost:${d.L}` })).status, 200);
  const lan = `desk.lan:${d.L}`; assert.equal((await call(d.L, 'GET', '/api/board', { host: lan, headers: { 'x-desk-user': 'owner1' } })).status, 200, 'the LAN name is allowed for the rest of the desk');
  for (const c of all()) { const r = await ask(d, c, { host: lan }); assert.equal(r.status, 404, `LAN ${c[0]} ${c[1]}: ${r.status} ${r.text.slice(0, 80)}`); assert.equal(r.json?.error, 'not_found'); }
  for (const h of ['x-forwarded-for', 'cf-connecting-ip', 'via', 'forwarded', 'x-real-ip', 'x-forwarded-host']) for (const c of all()) { const r = await ask(d, c, { headers: { [h]: '203.0.113.9' } }); assert.equal(r.status, 404, `${h} ${c[1]}: ${r.status}`); }
  const proto = await ask(d, ['GET', '/api/connectors'], { headers: { 'x-forwarded-proto': 'https' } }); assert.equal(proto.status, 200, 'the header is not read on the local listener');
  const lanProto = await ask(d, ['GET', '/api/connectors'], { host: lan, headers: { 'x-forwarded-proto': 'https' } }); assert.equal(lanProto.status, 404, 'and it does not open a LAN name');
  assert.equal(d.connectorFile(), null, 'no refused call saved anything');
});

test('CON-T18 §2: public listener without secureCookie: 404 everywhere, also with the header', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const cookie = await publicCookie(d, 'http');
  assert.equal((await ask(d, ['GET', '/api/connectors'])).status, 200, 'control: the same route answers an owner on the local listener');
  for (const h of [{}, { 'x-forwarded-proto': 'https' }]) for (const c of all()) { const r = await ask(d, c, { port: d.P, cookie, headers: h, origin: `https://127.0.0.1:${d.P}` }); assert.equal(r.status, 404, `public ${c[0]} ${c[1]} ${JSON.stringify(h)}: ${r.status} ${r.text.slice(0, 80)}`); }
  assert.equal((await call(d.P, 'GET', '/api/board', { headers: { cookie } })).status, 200, 'the session itself is good: it is the place that says 404');
});

test('CON-T18 §3: public listener with secureCookie: only x-forwarded-proto exactly "https"', async (t) => {
  const p = await freePort();
  const s = await startConnectorDesk({ withPublic: false, config: { public: { port: p, host: '127.0.0.1', secureCookie: true } } }); t.after(() => s.stop()); s.P = p;
  const cookie = await publicCookie(s, 'https');
  const ok = await ask(s, ['GET', '/api/connectors'], { port: p, cookie, headers: { 'x-forwarded-proto': 'https' } }); assert.equal(ok.status, 200, `https from loopback: ${ok.status} ${ok.text.slice(0, 100)}`);
  const page = await ask(s, ['GET', '/settings/connectors'], { port: p, cookie, headers: { 'x-forwarded-proto': 'https' } }); assert.equal(page.status, 200);
  for (const v of [undefined, 'http', 'HTTPS', 'https, http', 'https,http', 'ws', '']) { const h = v === undefined ? {} : { 'x-forwarded-proto': v };
    for (const c of all()) { const r = await ask(s, c, { port: p, cookie, headers: h, origin: `https://127.0.0.1:${p}` }); assert.equal(r.status, 404, `header ${JSON.stringify(v)} ${c[0]} ${c[1]}: ${r.status}`); } }
  const post = await ask(s, ['POST', '/api/connectors', { connector: { kind: 'repo', name: 'my-app', path: '/tmp/zz-none' } }], { port: p, cookie, headers: { 'x-forwarded-proto': 'https' }, origin: `https://127.0.0.1:${p}` }); assert.equal(post.status, 200, `a change over https: ${post.status} ${post.text.slice(0, 120)}`);
});
