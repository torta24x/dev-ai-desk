// CON-T19 [sev:critical] Dev Desk T-0425: a second page in the owner's browser cannot set or change a connector.
// Owner words (lead, 1 Jan 2027, verbatim): "The page and its routes work only over localhost or HTTPS" and a secret is entered "ONLY in the browser, on the Connectors page".
// §1 POST /secret with no Origin, another Origin, another port, "null", sec-fetch-site cross-site or same-site, or a text/plain type: 403 bad_origin, the files are equal
// §2 the same request from the desk's own page works (the control)
// §3 the other POST routes with a foreign Origin: 403; with no Origin (the desk command) they pass
// §4 no CORS answer: no access-control-allow-* header on any of the 7 routes, and OPTIONS opens nothing
// Red first: no route (404) so the control of §2 fails first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConnectorDesk, call, PASS, JSON_TYPE, marker, sameTree } from './fixtures/connectors-desk.mjs';

async function armed(t) { const d = await startConnectorDesk(); t.after(() => d.stop()); const a = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 100)}`); return { d, id: a.json.connectors[0].id }; }
const raw = (d, body, headers) => call(d.L, 'POST', '/api/connectors/secret', { host: `127.0.0.1:${d.L}`, body, headers: { 'x-desk-user': 'owner1', ...headers } });

test('CON-T19 §1 §2: /secret from anywhere but the desk\'s own page: 403, nothing saved', async (t) => {
  const { d, id } = await armed(t); const body = { id, field: 'token', value: marker(), passcode: PASS('owner1') }; const own = `http://127.0.0.1:${d.L}`; const before = d.kept();
  const cases = [['no Origin', { ...JSON_TYPE }], ['another Origin', { ...JSON_TYPE, origin: 'http://evil.example' }], ['another port', { ...JSON_TYPE, origin: 'http://127.0.0.1:1' }], ['Origin null', { ...JSON_TYPE, origin: 'null' }],
    ['cross-site', { ...JSON_TYPE, origin: own, 'sec-fetch-site': 'cross-site' }], ['same-site', { ...JSON_TYPE, origin: own, 'sec-fetch-site': 'same-site' }], ['none', { ...JSON_TYPE, origin: own, 'sec-fetch-site': 'none' }],
    ['text/plain', { 'content-type': 'text/plain', origin: own }], ['form type', { 'content-type': 'application/x-www-form-urlencoded', origin: own }], ['no type', { origin: own }]];
  for (const [what, headers] of cases) { const r = await raw(d, body, headers); assert.equal(r.status, 403, `${what}: ${r.status} ${r.text.slice(0, 100)}`); assert.equal(r.json?.error, ['another Origin', 'Origin null'].includes(what) ? 'bad_host' : 'bad_origin', what); assert.ok(sameTree(before, d.kept()), `${what}: the files changed`); }
  const good = await raw(d, body, { ...JSON_TYPE, origin: own, 'sec-fetch-site': 'same-origin' }); assert.equal(good.status, 200, `the desk's own page: ${good.status} ${good.text.slice(0, 100)}`);
});

test('CON-T19 §3: the other changes with a foreign Origin: 403; the desk command (no Origin) passes', async (t) => {
  const { d, id } = await armed(t); const foreign = { ...JSON_TYPE, origin: 'http://evil.example', 'x-desk-user': 'owner1' }; const before = d.kept(); const p = PASS('owner1');
  for (const [path, body] of [['/api/connectors', { connector: { kind: 'repo', name: 'x', path: '/tmp/zz-none' }, passcode: p }], ['/api/connectors/remove', { id, passcode: p }], ['/api/connectors/test', { id }],
    ['/api/connectors/import', { file: { version: 1, connectors: [] }, dryRun: false, passcode: p }]]) {
    const r = await call(d.L, 'POST', path, { body, headers: foreign }); assert.equal(r.status, 403, `${path}: ${r.status}`); assert.equal(r.json?.error, 'bad_host');
  }
  assert.ok(sameTree(before, d.kept()));
  const cmd = await call(d.L, 'POST', '/api/connectors', { body: { connector: { kind: 'repo', name: 'by-command', path: '/tmp/zz-none' }, passcode: p }, headers: { ...JSON_TYPE, 'x-desk-user': 'owner1' } }); assert.equal(cmd.status, 200, 'no Origin: the command passes on the other routes');
  const viaSecret = await raw(d, { id, field: 'token', value: marker(), passcode: p }, { ...JSON_TYPE }); assert.equal(viaSecret.status, 403, 'but never on /secret');
});

test('CON-T19 §4: no CORS answer on any of the 7 routes, OPTIONS opens nothing', async (t) => {
  const { d } = await armed(t);
  for (const [path, method] of [['/api/connectors', 'GET'], ['/api/connectors/prompt', 'GET'], ['/api/connectors', 'POST'], ['/api/connectors/test', 'POST'], ['/api/connectors/remove', 'POST'], ['/api/connectors/secret', 'POST'], ['/api/connectors/import', 'POST']]) {
    const r = await call(d.L, method, path, { body: method === 'POST' ? {} : null, headers: { ...JSON_TYPE, origin: 'http://evil.example', 'x-desk-user': 'owner1' } });
    assert.ok(!Object.keys(r.headers).some((h) => h.startsWith('access-control-')), `${method} ${path}: a CORS header`);
    const o = await call(d.L, 'OPTIONS', path, { headers: { origin: 'http://evil.example', 'access-control-request-method': 'POST', 'x-desk-user': 'owner1' } });
    assert.ok(!Object.keys(o.headers).some((h) => h.startsWith('access-control-')), `OPTIONS ${path}: a CORS header`); assert.ok(o.status >= 400 || o.status === 204 && !o.headers['access-control-allow-origin'], `OPTIONS ${path}: ${o.status}`);
  }
});
