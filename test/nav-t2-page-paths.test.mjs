// NAV-T2 [sev:critical] Dev Desk T-0326: the server gives the page for the listed addresses only, and every rule of today stays.
// Owner words (2026-12-29, verbatim): "almost every tab every card need to have its own URL for the ease of use overall, and going back and forth should be very much permissible."
// Three callers and three doors: the local door with the sign-in off, the local door with it on (admin, view), the public door (admin, view).
// NAV-T2 s1 each listed address: the page, byte for byte the one of `/`. s2 an odd or unknown address, sent as raw text: refused, never the page, never a way back.
// NAV-T2 s3 only a GET gets the page. s4 the API, the page files and `/` answer as before. s5 an agent's token opens no page.
// Mutants: the page for every non-API GET (s2); no test that the raw text is the path (s2); a rule row that is not tied (s2).
import { PRODUCT } from '../src/connectors-contract.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { doorsDesk, signInConfig, wire } from './fixtures/signin-doors.mjs';
import { BR, loadAddress, NOT_PAGES, PAGES } from './helpers/nav-kit.mjs';

const PAGE = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('{{title}}', PRODUCT); // the server writes the name of the desk in
const LISTED = [...PAGES.map(([p]) => p), '/board/T-0304', '/board/T-1', '/activity?ticket=T-7', '/board?x=1', `/branches/${BR}?ticket=T-7`];
// what new URL() turns into, or near, a listed path
const RAW = ['//x/board', '/\\x/board', '/x/../board', '/./board', '/x/%2e%2e/board', '/board/../board', '/docs/map/../../board'];
const NEAR = ['/board/.', '/%62oard', '/board%2FT-1', '/board//T-1', '/board;x', '/board%00', '/BOARD', '/board%20', '/board%3Fx', '/board/..%2Fboard', '//x//board'];

// -> [{ name, view: bool, get(method, path, body) }]
async function callers(t) {
  const off = createDeskServer(openStore(':memory:', signInConfig({ signIn: undefined }))); await new Promise((r) => off.listen(0, '127.0.0.1', r)); t.after(() => { off.closeAllConnections(); off.close(); }); const port = off.address().port;
  const d = await doorsDesk(t); const out = [{ name: 'local, sign-in off', view: false, ask: (m, p, b = null) => wire(port, m, p, { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', 'x-desk-user': 'owner1' }, b) }];
  for (const door of ['local', 'public']) for (const who of ['owner1', 'viewer1']) { const cookie = await d.cookieOf(door, who); out.push({ name: `${door}, ${who}`, view: who === 'viewer1', ask: (m, p, b = {}) => d.call(door, m, p, { cookie, body: b }) }); }
  return { d, all: out };
}
const refused = (r, status, what) => { assert.equal(r.status, status, `${what}: ${r.status}`); assert.ok(!r.text.includes('<header>') && !r.text.includes('id="cards"'), `${what}: the page came`); assert.equal(r.headers.location, undefined, `${what}: sent to ${r.headers.location}`); };

test('NAV-T2 s1 each listed address gives the page, the same bytes as the board', async (t) => {
  const { all } = await callers(t); for (const c of all) { const home = await c.ask('GET', '/'); assert.equal(home.status, 200); assert.equal(home.text, PAGE);
    for (const p of LISTED) { const r = await c.ask('GET', p); assert.equal(r.status, 200, `${c.name} ${p}: ${r.status} ${r.text.slice(0, 80)}`); assert.equal(r.text, PAGE, p); assert.equal(r.headers['content-type'], home.headers['content-type']); assert.equal(r.headers['cache-control'], 'no-store', p); } }
});
test('NAV-T2 s2 every other address, as raw text on the wire, is refused', async (t) => {
  await loadAddress(); const { all } = await callers(t);
  for (const c of all) { for (const p of [...NOT_PAGES.filter((x) => x !== '/login/x'), ...NEAR]) refused(await c.ask('GET', p), c.view ? 403 : 404, `${c.name} ${p}`);
    for (const p of RAW) refused(await c.ask('GET', p), 404, `${c.name} ${p}`); }
});
test('NAV-T2 s3 a change sent to a page address is no page', async (t) => {
  await loadAddress(); const { all } = await callers(t); for (const c of all) for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const p of ['/board', '/board/T-1', '/ci/run1']) { const r = await c.ask(m, p, {}); assert.ok([403, 404, 405].includes(r.status), `${c.name} ${m} ${p}: ${r.status}`); assert.ok(!r.text.includes('<header>'), `${m} ${p}: the page came`); }
});
test('NAV-T2 s4 the board, a page file and an unknown API path answer as before; the page asks for address.js and gets it', async (t) => {
  await loadAddress(); const { all } = await callers(t); for (const c of all) {
    const b = await c.ask('GET', '/api/board'); assert.equal(b.status, 200); assert.ok(Array.isArray(b.json.tickets)); const f = await c.ask('GET', '/filters.js'); assert.equal(f.status, 200); assert.match(f.headers['content-type'], /^text\/javascript/);
    const a = await c.ask('GET', '/address.js'); assert.equal(a.status, 200, 'address.js'); assert.match(a.headers['content-type'], /^text\/javascript/); assert.equal(a.text, readFileSync(new URL('../public/address.js', import.meta.url), 'utf8'));
    refused(await c.ask('GET', '/api/nope'), c.view ? 403 : 404, `${c.name} /api/nope`); assert.equal((await c.ask('GET', '/index.html')).text, PAGE); }
});
test('NAV-T2 s5 an agent with a token gets no page, at a listed address or at the board', async (t) => {
  await loadAddress(); const d = await doorsDesk(t); const token = d.token(); assert.equal((await d.call('local', 'GET', '/api/board', { token })).status, 200, 'the token works'); for (const p of ['/', '/board', '/board/T-1', '/accounts']) refused(await d.call('local', 'GET', p, { token }), 403, p);
});
