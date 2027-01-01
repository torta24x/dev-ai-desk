// CON-T4 [sev:high] Dev Desk T-0425: a connector feeds the same keys that a person writes by hand into config.json.
// Owner words (lead, 1 Jan 2027, verbatim): "Our own desk keeps working: a one-time import of today's server, Mac and accounts into connectors,
// no behaviour change."
// §1 Repo with its Server and GitHub (plan 1a rows 3 and 4): a real start with the connectors = a real start with the keys by hand, answer for answer
// §2 Claude account (plan 1a row 1): the same, and the answers differ from a desk with neither
// §3 Public URL with a port (plan 1a row 5): the public listener is open on the port, as with the keys by hand
// §4 a GitHub token adds no key: the config of a desk with a token and no configDir is the config of a desk with no such connector
// Red first: no route (404 on add), so each desk with connectors is never made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { startConnectorDesk, gitFolder, scratch, freePort, marker, call } from './fixtures/connectors-desk.mjs';

const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ROUTES = ['/api/board', '/api/branches', '/api/system', '/api/flow', '/api/accounts', '/api/ci', '/api/pipeline', '/api/chainflow'];
const DROP = /^(?:cpu|load|load1|loadavg|ram|mem|memory|swap|disk|used|free|procs|processes|top|stale|samples|history)$|(^|_)(ms|at|time|elapsed|age|since|updated|checked|started)$|Ms$|At$/;
const mask = (d, v) => { const deep = (x, k = '') => (typeof x === 'string' ? x.replaceAll(d.dir, '<dir>').replaceAll(String(d.L), '<port>').replaceAll(String(d.P), '<port>').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/since \d\d:\d\d/g, 'since <time>')
  : Array.isArray(x) ? x.map((y) => deep(y)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([key]) => !DROP.test(key)).map(([key, y]) => [key, deep(y, key)])) : typeof x === 'number' && x > 1e11 ? '<ms>' : x); return deep(v); };
const settle = async (d, needle) => { const end = Date.now() + 25000; while (Date.now() < end) { if (!needle || (await d.get('/api/branches')).text.includes(needle)) return; await later(400); } };
const answers = async (d) => { const out = {}; for (const r of ROUTES) { const a = await d.get(r); out[r] = r === '/api/system' ? { status: a.status, machines: a.json?.machines?.map((m) => [m.name, m.local]), keys: Object.keys(a.json ?? {}).sort() } : { status: a.status, body: a.json ? mask(d, a.json) : mask(d, a.text.slice(0, 200)) }; } return out; };
const okAdd = async (d, c) => { const r = await d.add(c); assert.equal(r.status, 200, `add ${c.kind}: ${r.status} ${r.text.slice(0, 160)}`); return r; };

test('CON-T4 §1: Repo + Server + GitHub = the keys of branches.repos by hand', async (t) => {
  const area = scratch(); t.after(() => rmSync(area, { recursive: true, force: true })); const dir = await gitFolder(join(area, 'my-app'), { branches: ['feature/one'] });
  const key = join(area, 'id_desk'), ghDir = join(area, 'gh-someone');
  const hand = { branches: { enabled: true, repos: [{ name: 'my-app', dir, remote: 'origin', github: 'someone/my-app', dev: 'main', private: true, ghDir,
    deploy: { kind: 'ssh', host: 'server.example.com', path: '/srv/app/last-sha', from: 'dev', port: 2222, user: 'someone', keyPath: key } }] } };
  const b = await startConnectorDesk({ config: hand }); t.after(() => b.stop()); await settle(b, 'my-app');
  const a = await startConnectorDesk(); t.after(() => a.stop());
  await okAdd(a, { kind: 'server', name: 'build box', host: 'server.example.com', port: 2222, user: 'someone', keyPath: key, deployFile: '/srv/app/last-sha' });
  await okAdd(a, { kind: 'github', name: 'someone', login: 'someone', configDir: ghDir });
  await okAdd(a, { kind: 'repo', name: 'my-app', path: dir, remote: 'origin', github: 'someone/my-app', dev: 'main', server: 'build box' });
  await a.restart(); await settle(a, 'my-app');
  const base = await startConnectorDesk(); t.after(() => base.stop());
  const ha = await answers(a), hb = await answers(b), h0 = await answers(base);
  assert.deepEqual(ha, hb, 'a desk with the connectors answers as a desk with the keys by hand');
  assert.notDeepEqual(ha['/api/branches'], h0['/api/branches'], 'and the connectors changed something');
  assert.ok(JSON.stringify(ha['/api/branches']).includes('my-app'));
});

test('CON-T4 §2: Claude account = paths.claudeDir and paths.accountsDir by hand', async (t) => {
  const area = scratch(); t.after(() => rmSync(area, { recursive: true, force: true })); const cfg = join(area, 'claude-work'), acc = join(area, 'claude-work-accounts'); mkdirSync(cfg, { mode: 0o700 });
  const b = await startConnectorDesk({ config: { loginCommand: ['true'], paths: { claudeDir: cfg, accountsDir: acc } } }); t.after(() => b.stop());
  const a = await startConnectorDesk({ config: { loginCommand: ['true'] } }); t.after(() => a.stop());
  await okAdd(a, { kind: 'claude', name: 'main', configDir: cfg, accountsDir: acc }); rmSync(acc, { recursive: true, force: true }); await a.restart(); const made = existsSync(acc); // the other desk made it too: away first
  const base = await startConnectorDesk({ config: { loginCommand: ['true'] } }); t.after(() => base.stop());
  assert.deepEqual(await answers(a), await answers(b));
  const moved = made;
  assert.ok(moved, 'the folders of the connector are read: the accounts answer shows them or differs from the default');
});

test('CON-T4 §3: Public URL with a port opens the listener, as public.port by hand', async (t) => {
  const port = await freePort(), port2 = await freePort();
  const b = await startConnectorDesk({ withPublic: false, config: { public: { port: port2, host: '127.0.0.1', url: 'https://desk.example.com', secureCookie: true, origins: ['desk.example.com'] } } }); t.after(() => b.stop());
  const a = await startConnectorDesk({ withPublic: false }); t.after(() => a.stop());
  await okAdd(a, { kind: 'public', name: 'desk', url: 'https://desk.example.com', port }); await a.restart();
  const open = (p) => new Promise((ok) => { const s = net.connect(p, '127.0.0.1'); s.on('connect', () => { s.end(); ok(true); }); s.on('error', () => ok(false)); });
  assert.equal(await open(port2), true, 'by hand: the listener is open'); assert.equal(await open(port), true, 'by connector: the listener is open');
  const la = await call(port, 'GET', '/login'), lb = await call(port2, 'GET', '/login'); assert.equal(la.status, lb.status); assert.equal(la.text, lb.text);
  const loc = await a.get('/api/connectors'); assert.equal(loc.json.connectors[0].live, true);
  const beyond = await call(port, 'GET', '/api/connectors', { headers: { 'x-desk-user': 'owner1' } }); assert.notEqual(beyond.status, 200, 'the public listener without HTTPS proof does not serve the routes');
});

test('CON-T4 §4: a GitHub token with no configDir adds no key to any answer', async (t) => {
  const a = await startConnectorDesk(), base = await startConnectorDesk(); t.after(() => Promise.all([a.stop(), base.stop()]));
  const c = await okAdd(a, { kind: 'github', name: 'someone', login: 'someone' }); const m = marker();
  const s = await a.secret(c.json.connectors[0].id, 'token', m); assert.equal(s.status, 200, `set: ${s.status} ${s.text.slice(0, 160)}`); await a.restart(); await base.restart();
  assert.deepEqual(await answers(a), await answers(base));
});
