// MYT-T23 [sev:critical] Dev Desk T-0429 round 2: route 9, POST /api/my-time/slots (the 5 minute slots of our own pages), its doors, its refusals and `desk time page`.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T23 s1 the rows of plan 1.7: malformed = 400 bad_time (the whole call), future, old, before "Delete" = dropped. s2 a resend adds 0, more beats change, fewer do not. s3 F6 through the route.
// MYT-T23 s4 doors: public 404, a relayed header on the local door 404, /api/m/mytime/slots 404, a guest 404, a view user and a second owner 403, an agent and the keeper 200, feature off 404.
// MYT-T23 s5 wrong origin 403, over 64 KB 413, the 61st call 429. s6 `desk time page` sends the pairs and prints the three counts. s7 a bad pair = the usage line and exit 2.
// Mutants: route 9 on the public door; a slot in the future taken; a bad pair drops only itself; the resend doubles; beats above 10 taken; the keeper test replaced by the owner list; the 61st call let through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { openMyTime } from '../src/time-api.mjs';
import { guardEnv } from './helpers/no-real-home.mjs';
import { fakeCtx, openModules } from './mod-kit.mjs';
import { CONFIG, kindOfConfig, rig } from './fixtures/my-time/rig.mjs';
import { at, ms } from './fixtures/my-time/make.mjs';
import { fileBody, sent, slotNo } from './fixtures/my-time/focus.mjs';

const P = '/api/my-time/slots', PASS = 'made up words for a time test', ROOT = new URL('..', import.meta.url).pathname, D = '2026-12-30';
const body = (slots, ticket = 'T-0001') => ({ ticket, slots });

// ---- logic rows: the service, called the way the server calls it ----
test('MYT-T23 s1 every refusal and every dropped slot of plan 1.7 with R30', async (t) => {
  const r = await rig(t, { clock: at('12:00', D) }), n = slotNo('11:00', D), post = (b, o = {}) => r.post(P, b, o);
  const a = await post(body([[n, 7], [n + 1, 4]])); assert.deepEqual([a.status, a.body], [200, { ok: true, added: 2, changed: 0, dropped: 0 }]);
  for (const bad of [{ ticket: 'T-0001', slots: [[n, 7]], more: 1 }, { slots: [[n, 7]] }, body([[n, 7]], 't-1'), body([[n, 7]], 'T-'), body([]), body('x'), body(Array.from({ length: 289 }, (_, i) => [n - 10 - i, 1])), body([[n, 0]]), body([[n, 11]]), body([[n, 1.5]]), body([[n, '3']]), body([['x', 3]]), body([[-1, 3]]), body([[n]]), body([[n, 1, 1]]), body([n]), body([[n, 2], [n, 3]])]) {
    const x = await post(bad); assert.equal(x.status, 400, JSON.stringify(bad).slice(0, 90)); assert.equal(x.code ?? x.body.error, 'bad_time'); assert.equal(typeof x.body.message, 'string'); assert.ok(x.body.message.length > 0 && x.body.message.length < 120);
  }
  const whole = await post(body([[n + 5, 3], [n + 6, 11]])); assert.equal(whole.status, 400); const again = await post(body([[n + 5, 3]])); assert.deepEqual(again.body, { ok: true, added: 1, changed: 0, dropped: 0 }, 'a refused call kept nothing of its good pair');
  const mixed = await post(body([[n - 30, 2], [slotNo('12:00', D) + 1, 2], [n - 168 * 12 - 1, 2], [n - 168 * 12 + 100, 2]])); assert.deepEqual(mixed.body, { ok: true, added: 2, changed: 0, dropped: 2 }, 'one in the future, one over 168 h');
  const del = await r.post('/api/my-time/delete', { sure: 'delete' }); assert.equal(del.status, 200); const after = await post(body([[n, 7], [slotNo('12:00', D), 1]])); assert.deepEqual(after.body, { ok: true, added: 1, changed: 0, dropped: 1 }, 'a slot that started before the Delete is dropped');
  assert.equal((await post({ ...body([[n, 3]]), ticket: 'T-0001 ' })).status, 400);
});
test('MYT-T23 s2 a resend adds 0; more beats change 1; fewer beats change nothing', async (t) => {
  const r = await rig(t, { clock: at('12:00', D) }), n = slotNo('11:00', D); await r.setup([{ name: 'Group B', limitMin: 0, members: [{ kind: 'ticket', name: 'T-0001' }] }], { dayStart: '00:00' });
  const go = async (beats) => (await r.post(P, body([[n, beats]]))).body, total = async () => (await r.view()).totalMs;
  assert.deepEqual(await go(4), { ok: true, added: 1, changed: 0, dropped: 0 }); assert.equal(await total(), ms(2)); assert.deepEqual(await go(4), { ok: true, added: 0, changed: 0, dropped: 0 }); assert.equal(await total(), ms(2));
  assert.deepEqual(await go(7), { ok: true, added: 0, changed: 1, dropped: 0 }); assert.equal(await total(), ms(3.5)); assert.deepEqual(await go(3), { ok: true, added: 0, changed: 0, dropped: 0 }); assert.equal(await total(), ms(3.5), 'never shorter');
  assert.deepEqual(await go(10), { ok: true, added: 0, changed: 1, dropped: 0 }); assert.equal(await total(), ms(5)); r.reopen(); assert.deepEqual(await go(10), { ok: true, added: 0, changed: 0, dropped: 0 }, 'after a restart'); assert.equal(await total(), ms(5));
});
test('MYT-T23 s3 F6 through the route: focus A 15:00-15:10, slots 15:05 (6 beats) and 15:10 (4 beats): A 10, our page T-0001 2, total 12', async (t) => {
  const r = await rig(t, { clock: at('15:20', D), tickets: [{ key: 'T-0001', repo: 'beta-app' }] });
  await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }, { name: 'Group B', limitMin: 0, members: [{ kind: 'repo', name: 'beta-app' }] }], { dayStart: '00:00' });
  const f = join(r.dirs.inbox, 'mac.focus'); writeFileSync(f, JSON.stringify(fileBody({ at: r.clock.t, spans: [sent('Group A', '15:00', '15:10', D)] }))); utimesSync(f, new Date(r.clock.t), new Date(r.clock.t));
  const a = await r.post(P, body([[slotNo('15:05', D), 6], [slotNo('15:10', D), 4]]), { who: 'bot1' }); assert.deepEqual(a.body, { ok: true, added: 2, changed: 0, dropped: 0 }); await r.ticks(2); const v = await r.view();
  const g = (name) => v.groups.find((x) => x.name === name); assert.equal(g('Group A').usedMs, ms(10)); assert.equal(g('Group B').usedMs, ms(2)); assert.equal(v.totalMs, ms(12));
  const p = g('Group B').parts.find((x) => x.kind === 'ourpage'); assert.deepEqual([p.name, p.ms, p.n], ['T-0001', ms(2), 1]); assert.ok(g('Group A').parts.some((x) => x.kind === 'focus' && x.name === 'Group A' && x.ms === ms(10)));
});

// ---- the doors: the real server, both listeners ----
async function listen(t, server) { await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`; }
async function call(base, method, path, { headers = {}, body: b, raw } = {}) {
  const init = { method, headers: { ...headers }, redirect: 'manual' }; if (b !== undefined || raw !== undefined) { init.body = raw ?? JSON.stringify(b); if (!('content-type' in init.headers)) init.headers['content-type'] = 'application/json'; }
  const r = await fetch(base + path, init); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, text, json };
}
async function desk(t, { enabled = true } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'myt23-')); t.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); const data = join(top, 'data'); mkdirSync(data);
  const config = { ...CONFIG({ enabled }), maxBuilding: 8, similarAt: 0.5, models: {} }; delete config.host; const store = openStore(':memory:', config); t.after(() => { try { store.close(); } catch { /* closed */ } });
  const svc = openMyTime({ config, dataDir: data, inboxDir: join(top, 'inbox'), projectsDirs: [join(top, 'projects')], sessionsDir: join(top, 'sessions'), tickets: () => [{ key: 'T-0001', repo: 'beta' }], kindOf: kindOfConfig(config), now: Date.now }); t.after(() => svc?.close());
  const passcodes = openPasscodes(join(top, 'passcodes.json')); for (const u of ['owner1', 'owner2', 'viewer1']) passcodes.set(u, PASS);
  const local = await listen(t, createDeskServer(store, { myTime: svc })), pub = await listen(t, createDeskServer(store, { publicMode: true, passcodes, myTime: svc })); const jar = {};
  const as = async (door, who, method, path, { body: b, headers = {}, raw } = {}) => {
    if (door === 'local') return call(local, method, path, { body: b, raw, headers: { 'x-desk-user': who, ...headers } });
    if (!jar[who]) { const l = await fetch(`${pub}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: who, passcode: PASS }) }); assert.equal(l.status, 200); jar[who] = l.headers.get('set-cookie').split(';')[0]; }
    return call(pub, method, path, { body: b, raw, headers: { cookie: jar[who], origin: pub, ...headers } });
  };
  return { as, svc, data, top };
}
const fresh = () => Math.floor(Date.now() / 300000) - 3;
test('MYT-T23 s4 doors: keeper and agent on the local door 200; public, relayed, the module address and a guest 404; a view user and a second owner 403', async (t) => {
  const d = await desk(t), b = body([[fresh(), 3]]);
  const k = await d.as('local', 'owner1', 'POST', P, { body: b }); assert.deepEqual([k.status, k.json], [200, { ok: true, added: 1, changed: 0, dropped: 0 }]); const g = await d.as('local', 'bot1', 'POST', P, { body: body([[fresh() - 1, 3]]) }); assert.deepEqual([g.status, g.json.added], [200, 1], 'an agent');
  for (const h of ['x-forwarded-for', 'cf-connecting-ip', 'x-real-ip', 'via', 'forwarded']) { const r = await d.as('local', 'bot1', 'POST', P, { body: body([[fresh() - 5, 3]]), headers: { [h]: '203.0.113.9' } }); assert.equal(r.status, 404, h); assert.equal(r.json?.error, 'not_found'); }
  assert.equal((await d.as('public', 'owner1', 'POST', P, { body: b })).status, 404, 'the keeper on the public door'); assert.equal((await d.as('public', 'viewer1', 'POST', P, { body: b })).status, 404, 'a guest');
  assert.equal((await d.as('local', 'owner2', 'POST', P, { body: b })).status, 403); assert.equal((await d.as('local', 'viewer1', 'POST', P, { body: b })).status, 403); assert.equal((await d.as('local', 'owner2', 'POST', P, { body: b })).json.error, 'owner_only');
  assert.equal((await d.as('public', 'viewer1', 'GET', '/api/my-time')).status, 404, 'a guest on the public door');
  assert.equal((await d.as('local', 'owner1', 'GET', P)).status >= 400, true, 'a read of the address is no route');
  const back = await d.as('local', 'owner1', 'GET', '/api/my-time'); assert.equal(back.status, 200); assert.equal(back.json.groups.length, 0);
});
test('MYT-T23 s4b /api/m/mytime/slots answers 404 for everybody, whatever the headers', async (t) => {
  const base = fakeCtx(); mkdirSync(base.dataDir, { recursive: true, mode: 0o700 }); mkdirSync(base.inboxDir, { recursive: true }); mkdirSync(join(base.home, 'projects'), { recursive: true });
  const ctx = { ...base, config: { users: ['owner1', 'owner2', 'agent1'], owners: ['owner1', 'owner2'], agents: ['agent1'] }, site: { projectsDir: join(base.home, 'projects'), sessionsDir: join(base.home, 'sessions') }, store: { kept: () => [] } };
  const mod = (await import('../src/modules/mytime/index.mjs')).default, mods = openModules({ defs: [mod], base: ctx, want: { mytime: true } }); await mods.startAll(); t.after(() => mods.stopAll());
  for (const who of ['owner1', 'agent1', 'owner2']) { const r = await mod.handle({ method: 'POST', path: '/api/m/mytime/slots', query: new URLSearchParams(), who, isOwner: who.startsWith('owner'), body: body([[fresh(), 3]]), headers: { 'content-type': 'application/json', host: 'desk.test' } }); assert.equal(r.status, 404, who); }
});
test('MYT-T23 s4c the feature off: 404 on both doors and no file', async (t) => {
  const d = await desk(t, { enabled: false }); assert.equal(d.svc, null);
  for (const door of ['local', 'public']) { const r = await d.as(door, 'owner1', 'POST', P, { body: body([[fresh(), 3]]) }); assert.equal(r.status, 404, door); assert.equal(r.json?.error, 'not_found'); }
  assert.ok(!existsSync(join(d.data, 'my-time.sqlite')));
});
test('MYT-T23 s5 wrong origin 403, over 64 KB 413, the 61st call in a minute 429', async (t) => {
  const d = await desk(t), b = body([[fresh(), 3]]);
  assert.equal((await d.as('local', 'owner1', 'POST', P, { body: b, headers: { origin: 'http://evil.example' } })).status, 403); assert.equal((await d.as('local', 'owner1', 'POST', P, { raw: JSON.stringify(b), headers: { 'content-type': 'text/plain' } })).status, 403, 'not JSON');
  const big = await d.as('local', 'owner1', 'POST', P, { raw: JSON.stringify({ ...b, pad: 'x'.repeat(70000) }) }); assert.equal(big.status, 413); assert.equal(big.json.error, 'too_big');
  const e = await desk(t), codes = []; for (let i = 0; i < 61; i++) codes.push((await e.as('local', 'owner1', 'POST', P, { body: b })).status); assert.ok(codes.slice(0, 60).every((c) => c === 200), codes.join()); assert.equal(codes[60], 429);
});

// ---- the desk command ----
async function stub(t) {
  const top = mkdtempSync(join(tmpdir(), 'myt23c-')); t.after(() => rmSync(top, { recursive: true, force: true })); mkdirSync(join(top, 'home')); mkdirSync(join(top, 'desk')); const seen = [];
  const server = createServer((req, res) => { let text = ''; req.on('data', (c) => { text += c; }); req.on('end', () => { seen.push({ method: req.method, url: req.url, body: text ? JSON.parse(text) : null, user: req.headers['x-desk-user'] }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, added: 2, changed: 1, dropped: 3 })); }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => server.close()); const url = `http://127.0.0.1:${server.address().port}`;
  const run = (...args) => new Promise((done) => { const env = guardEnv({ PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: join(top, 'home'), DESK_HOME: join(top, 'desk'), DESK_URL: url, DESK_USER: 'agent1', LANG: 'C.UTF-8' }); const c = spawn(process.execPath, ['--no-warnings', 'src/cli.mjs', ...args], { cwd: ROOT, env }); let out = '', err = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { err += x; }); c.on('close', (code) => done({ code, out, err })); });
  return { seen, run };
}
const USAGE = 'usage: desk time | desk time answer T-n [iso time with its zone] | desk time page T-n <slot>:<beats> ...';
test('MYT-T23 s6 `desk time page T-0001 5996012:7 5996013:4` sends the pairs once and prints the three counts', async (t) => {
  const d = await stub(t), r = await d.run('time', 'page', 'T-0001', '5996012:7', '5996013:4'); assert.equal(r.code, 0, r.err + r.out); assert.equal(d.seen.length, 1); const c = d.seen[0];
  assert.deepEqual([c.method, c.url, c.user], ['POST', '/api/my-time/slots', 'agent1']); assert.deepEqual(c.body, { ticket: 'T-0001', slots: [[5996012, 7], [5996013, 4]] });
  assert.match(r.out, /added\D{0,4}2/); assert.match(r.out, /changed\D{0,4}1/); assert.match(r.out, /dropped\D{0,4}3/);
  assert.equal((await d.run('time', 'page', 'T-0001', '5996012:10')).code, 0, '10 beats');
});
test('MYT-T23 s7 a bad pair, no pair or a bad ticket: the usage line, exit 2, no call', async (t) => {
  const d = await stub(t);
  for (const args of [['page', 'T-0001'], ['page', 'T-0001', '5996012'], ['page', 'T-0001', '5996012:0'], ['page', 'T-0001', '5996012:11'], ['page', 'T-0001', '5996012:7:1'], ['page', 'T-0001', 'x:7'], ['page', 'T-0001', '5996012:7', 'bad'], ['page', 'x', '5996012:7'], ['page', '5996012:7'], ['page']]) {
    const r = await d.run('time', ...args); assert.equal(r.code, 2, args.join(' ')); assert.equal(r.err.trim().split('\n')[0], USAGE, args.join(' '));
  }
  assert.equal(d.seen.length, 0); assert.equal((await d.run('time', 'nothing')).err.trim(), USAGE, 'the old refusal has the new line too'); assert.equal(d.seen.length, 0);
});
