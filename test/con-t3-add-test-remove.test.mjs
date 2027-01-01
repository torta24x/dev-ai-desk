// CON-T3 [sev:high] Dev Desk T-0425: each kind has add, test and remove, and a test ends with one plain reason and a fix.
// Owner words (lead, 1 Jan 2027, verbatim): "Each: add, test connection, remove, status dot, like Claude's connector list."
// §1 Server: add, test works (the ssh argument list, no shell), each failure word of plan 2g with a fix, remove
// §2 Repo: folder, branches, each failure word; a URL only says "not cloned"; Repo never fetches or writes
// §3 GitHub: works, "wrong account" never shows the login gh has, signed out
// §4 Claude account: no folder, no sign-in yet, works (the credentials file is never read); a folder that others can write is refused
// §5 Public URL and Notify with a fake fetch (testConnector in process): words, the POST shape, redirect manual, no redirect followed
//    a Public URL with no port anywhere says "port missing", and one with the port of the desk itself says so
// §6 a second test of one connector inside 5 s answers busy (429); after 5 s it runs; another connector is not held
// §7 a child that hangs ends at 25 s with "timeout" (fake timers, no real wait)
// §8 remove takes the connector away, each kind
// Red first: no route (404) for §1 to §4, §6, §8; no src/connector-tests.mjs for §5 and §7.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, gitFolder, marker } from './fixtures/connectors-desk.mjs';

const added = (r) => { assert.equal(r.status, 200, `add: ${r.status} ${r.text.slice(0, 200)}`); return r.json.connectors.at(-1); };
const tested = async (d, id) => { const r = await d.test(id); assert.equal(r.status, 200, `test: ${r.status} ${r.text.slice(0, 200)}`); return r.json.test; };
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('CON-T3 §1: Server, ssh gets port, user and key as arguments, after "--"; each failure has its word and a fix', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const key = join(d.home, 'id_desk'); writeFileSync(key, 'not a key', { mode: 0o600 });
  const c = added(await d.add({ kind: 'server', name: 'build box', host: 'server.example.com', port: 2222, user: 'someone', keyPath: key, deployFile: '/srv/app/last-sha' }));
  const ok = await tested(d, c.id); assert.equal(ok.ok, true); assert.equal(ok.why, 'works');
  const ssh = d.fake.calls().filter((x) => x.tool === 'ssh'); assert.ok(ssh.length >= 2, 'true, then cat of the deploy file');
  for (const call of ssh) {
    const i = call.args.indexOf('--'); assert.ok(i > 0, 'a "--" stands before the host'); assert.equal(call.args[i + 1], 'server.example.com');
    assert.equal(call.args[call.args.indexOf('-p') + 1], '2222'); assert.equal(call.args[call.args.indexOf('-l') + 1], 'someone'); assert.equal(call.args[call.args.indexOf('-i') + 1], key);
    assert.ok(call.args.includes('BatchMode=yes')); assert.ok(!call.args.some((a) => /[;&|$`]/.test(a) && a !== '--'), 'no shell text in the arguments');
    assert.ok(!('SSH_AUTH_SOCK' in call.env), 'no agent socket for the child (PLAN-2)');
  }
  assert.ok(ssh.at(-1).args.includes('cat') && ssh.at(-1).args.at(-1) === '/srv/app/last-sha');
  const words = [['denied', 'key refused or it needs a passphrase'], ['hostkey', 'host key not known']];
  for (const [mode, why] of words) { d.fake.mode('ssh', mode); await later(5200); const f = await tested(d, c.id); assert.equal(f.ok, false); assert.equal(f.why, why); assert.ok(f.fix && f.fix.length > 3, `${why}: a fix is given`); }
  assert.match(JSON.stringify((await d.list()).json.connectors[0].test), /host key not known|key refused/);
});

test('CON-T3 §2: Repo, folder and refs; every failure has its word; a URL only says "not cloned"; it runs no ssh and no gh', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const dir = await gitFolder(join(d.home, 'my-app'), { branches: ['dev'] });
  const c = added(await d.add({ kind: 'repo', name: 'my-app', path: dir, dev: 'dev', main: 'main' }));
  const w = await tested(d, c.id); assert.equal(w.ok, true); assert.equal(w.why, 'works');
  const bad = async (patch, why) => { const id = added(await d.add({ kind: 'repo', name: `r-${why.replace(/\W+/g, '-')}`, path: dir, ...patch })).id; const r = await tested(d, id); assert.equal(r.ok, false, why); assert.equal(r.why, why); assert.ok(r.fix, `${why}: a fix`); };
  await bad({ dev: 'no-such-branch' }, 'no such branch: dev');
  await bad({ path: join(d.home, 'nowhere') }, 'no folder');
  mkdirSync(join(d.home, 'plain')); await bad({ path: join(d.home, 'plain') }, 'not a git folder');
  const u = added(await d.add({ kind: 'repo', name: 'by-url', url: 'https://github.com/someone/my-app.git' }));
  const nu = await tested(d, u.id); assert.equal(nu.ok, false); assert.equal(nu.why, 'not cloned'); assert.match(nu.fix, /clone it, then give the folder/);
  assert.equal(d.fake.calls().filter((x) => x.tool === 'ssh' || x.tool === 'gh').length, 0, 'a Repo test runs no ssh and no gh');
});

test('CON-T3 §3: GitHub, works; the wrong account is named "wrong account" and the login gh has is never shown; signed out says so', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const c = added(await d.add({ kind: 'github', name: 'someone', login: 'someone' }));
  const ok = await tested(d, c.id); assert.equal(ok.ok, true); assert.equal(ok.why, 'works');
  d.fake.login('other-person'); await later(5200); const w = await tested(d, c.id);
  assert.equal(w.ok, false); assert.equal(w.why, 'wrong account'); assert.ok(!JSON.stringify((await d.list()).json).includes('other-person'), 'the login that gh has is not shown');
  d.fake.mode('gh', 'signedout'); await later(5200); const s = await tested(d, c.id); assert.equal(s.ok, false); assert.equal(s.why, 'signed out'); assert.match(s.fix, /gh auth login/);
});

test('CON-T3 §4: Claude account, words, and the credentials file is never read; a folder that others can write is refused', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const cfg = join(d.home, 'claude-work'); mkdirSync(cfg, { mode: 0o700 });
  const c = added(await d.add({ kind: 'claude', name: 'main', configDir: cfg }));
  const n = await tested(d, c.id); assert.equal(n.ok, false); assert.equal(n.why, 'no sign-in yet'); assert.match(n.fix, /Accounts/);
  const inside = marker(); writeFileSync(join(cfg, '.credentials.json'), JSON.stringify({ token: inside }), { mode: 0o600 });
  await later(5200); const w = await tested(d, c.id); assert.equal(w.ok, true); assert.equal(w.why, 'works');
  assert.ok(!JSON.stringify((await d.list()).json).includes(inside) && !d.out().includes(inside), 'the credentials file is checked for being there, never read');
  chmodSync(cfg, 0o777); await later(5200); const u = await tested(d, c.id);
  assert.equal(u.ok, false); assert.match(JSON.stringify(u), /unsafe_folder/); assert.match(JSON.stringify(u), /chmod go-w/);
});

// A stored connector as the module takes it. The secret is given by a fake: the value reaches withSecret's callback only.
const secrets = (value) => ({ withSecret: async (_id, _field, use) => use(value), state: () => 'set' });
const load = async () => { try { return await import('../src/connector-tests.mjs'); } catch (e) { throw new Error(`src/connector-tests.mjs must exist and load: ${e.message}`); } };
test('CON-T3 §5: Public URL and Notify with a fake fetch: words, one POST with redirect manual, a 3xx is "refused"', async () => {
  const { testConnector } = await load(); const home = '/home/someone';
  const fetchWith = (status, calls = []) => Object.assign(async (url, opts) => { calls.push({ url, opts }); return { status, ok: status >= 200 && status < 300, headers: new Headers() }; }, { calls });
  const pub = { id: 'c_000000000001', kind: 'public', name: 'desk', url: 'https://desk.example.com', port: 4781 };
  for (const status of [200, 302, 401, 403]) { const r = await testConnector(pub, { run: async () => '', fetch: fetchWith(status), secrets: secrets(''), home, now: Date.now }); assert.equal(r.ok, true, `public ${status}`); }
  const bad = await testConnector(pub, { run: async () => '', fetch: fetchWith(500), secrets: secrets(''), home, now: Date.now }); assert.equal(bad.ok, false);
  const http = await testConnector({ ...pub, url: 'http://desk.example.com' }, { run: async () => '', fetch: fetchWith(200), secrets: secrets(''), home, now: Date.now }); assert.equal(http.ok, false); assert.equal(http.why, 'not https');
  const no = await testConnector(pub, { run: async () => '', fetch: async () => { throw new Error('getaddrinfo ENOTFOUND desk.example.com'); }, secrets: secrets(''), home, now: Date.now }); assert.equal(no.why, 'no answer');
  const port = async (c, more = {}) => { const r = await testConnector({ ...pub, port: undefined, ...c }, { run: async () => '', fetch: fetchWith(200), secrets: secrets(''), home, now: Date.now, deskPort: 4780, ...more }); return [r.ok, r.why, Boolean(r.fix)]; };
  assert.deepEqual(await port({}), [false, 'port missing', true]); assert.deepEqual(await port({}, { config: { public: { host: '127.0.0.1' } } }), [false, 'port missing', true]); assert.deepEqual(await port({}, { config: { public: { port: 4790 } } }), [true, 'works', false], 'the port of config.json counts');
  assert.deepEqual(await port({ port: 4780 }), [false, "port is the desk's own", true]); assert.deepEqual(await port({ port: 4790 }, { config: { public: { port: 4780 } } }), [false, "port is the desk's own", true], 'the one of config.json wins');
  const url = `https://hooks.example.com/${marker()}`; const note = { id: 'c_000000000002', kind: 'notify', name: 'phone' }; const calls = [];
  const w = await testConnector(note, { run: async () => '', fetch: fetchWith(204, calls), secrets: secrets(url), home, now: Date.now }); assert.equal(w.ok, true); assert.equal(w.why, 'works');
  assert.equal(calls.length, 1); assert.equal(calls[0].url, url); assert.equal(calls[0].opts.method, 'POST'); assert.equal(calls[0].opts.redirect, 'manual');
  const sent = JSON.parse(calls[0].opts.body); assert.equal(sent.text, 'The desk: test message'); assert.equal(sent.content, 'The desk: test message');
  for (const status of [302, 404, 500]) { const r = await testConnector(note, { run: async () => '', fetch: fetchWith(status), secrets: secrets(url), home, now: Date.now }); assert.equal(r.ok, false, `notify ${status}`); assert.equal(r.why, 'refused'); }
  const none = await testConnector(note, { run: async () => '', fetch: fetchWith(200), secrets: { withSecret: async () => { throw new Error('no secret'); }, state: () => 'not set' }, home, now: Date.now });
  assert.equal(none.ok, false); assert.equal(none.why, 'not set');
  for (const h of [`https://${[10, 0, 0, 5].join('.')}/x`, 'https://127.0.0.1/x', `https://${[192, 168, 1, 2].join('.')}/x`, 'https://[::1]/x', 'http://hooks.example.com/x']) {
    const r = await testConnector(note, { run: async () => '', fetch: fetchWith(200, (calls.length = 0, calls)), secrets: secrets(h), home, now: Date.now }); assert.equal(r.ok, false, h); assert.equal(calls.length, 0, `no request to ${h}`);
  }
});

test('CON-T3 §7: a child that hangs ends at 25 s with "timeout" (fake clock)', async (t) => {
  const { testConnector } = await load(); t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const hang = () => new Promise(() => {}); const c = { id: 'c_000000000003', kind: 'server', name: 'box', host: 'server.example.com' };
  const p = testConnector(c, { run: hang, fetch: async () => ({ status: 200 }), secrets: secrets(''), home: '/home/someone', now: Date.now });
  let done = false; p.then(() => { done = true; }, () => { done = true; });
  t.mock.timers.tick(24_000); await Promise.resolve(); await Promise.resolve(); assert.equal(done, false, 'at 24 s it is still running');
  t.mock.timers.tick(2_000); const r = await p; assert.equal(r.ok, false); assert.equal(r.why, 'timeout'); assert.ok(r.fix);
});

test('CON-T3 §6: a second test of one connector inside 5 s is busy (429); after 5 s it runs; another connector is not held', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const a = added(await d.add({ kind: 'github', name: 'someone', login: 'someone' })); const b = added(await d.add({ kind: 'github', name: 'second', login: 'second-one' }));
  assert.equal((await d.test(a.id)).status, 200);
  const again = await d.test(a.id); assert.equal(again.status, 429); assert.equal(again.json.error, 'busy');
  assert.equal((await d.test(b.id)).status, 200, 'another connector has its own gap');
  await later(5300); assert.equal((await d.test(a.id)).status, 200, 'after 5 s it runs again');
  const ghCalls = d.fake.calls().filter((x) => x.tool === 'gh').length; assert.ok(ghCalls >= 3 && ghCalls <= 8, `the refused test ran no child (gh calls: ${ghCalls})`);
});

test('CON-T3 §8: remove takes each kind away and the list is empty again', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const dir = await gitFolder(join(d.home, 'my-app'));
  const rows = [{ kind: 'server', name: 'box', host: 'server.example.com' }, { kind: 'repo', name: 'my-app', path: dir }, { kind: 'github', name: 'someone', login: 'someone' },
    { kind: 'claude', name: 'main', configDir: join(d.home, 'cl') }, { kind: 'public', name: 'desk', url: 'https://desk.example.com' }, { kind: 'notify', name: 'phone' }];
  const ids = []; for (const r of rows) ids.push(added(await d.add(r)).id);
  assert.equal((await d.list()).json.connectors.length, 6);
  for (const id of ids) { const r = await d.remove(id); assert.equal(r.status, 200, `remove ${id}: ${r.status}`); assert.ok(!r.json.connectors.some((c) => c.id === id)); }
  assert.deepEqual((await d.list()).json.connectors, []);
  assert.equal((await d.remove(ids[0])).status, 404, 'a second remove: no_connector'); assert.equal((await d.remove(ids[0])).json.error, 'no_connector');
});
