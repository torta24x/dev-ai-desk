// MYT-T10 [sev:critical] Dev Desk T-0429: the routes of My time through createDeskServer on a free port: who may, which door, the guards, and off = nothing.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T10 s1 the keeper: 200 on routes 1 to 7, local and public. s2 another owner, a view user, an agent: 403 owner_only, no number and no group name; a guest on the public door: 404.
// MYT-T10 s3 route 8: keeper and agent local 200; x-forwarded-for, the public door: 404; the same answer twice: added false; the answer lands in its ticket's group.
// MYT-T10 s4 wrong origin 403, a body over 65536 bytes 413, the 61st post 429. s5 enabled not true: every /api/my-time* is 404 not_found, no file, no myTime key on the board.
// MYT-T10 s6 enabled true: the board of the keeper has myTime.on true, of anybody else no key.
// Mutants: keeper test = owner list; route 8 on the public door; the relayed header not looked at; the board flag for everybody; the file made when off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { openMyTime } from '../src/time-api.mjs';
import { CONFIG, kindOfConfig } from './fixtures/my-time/rig.mjs';

const PASS = 'made up words for a time test';
async function listen(t, server) { await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`; }
async function call(base, method, path, { headers = {}, body, raw } = {}) {
  const init = { method, headers: { ...headers }, redirect: 'manual' }; if (body !== undefined || raw !== undefined) { init.body = raw ?? JSON.stringify(body); if (!('content-type' in init.headers)) init.headers['content-type'] = 'application/json'; }
  const r = await fetch(base + path, init); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, text, json };
}
async function desk(t, { enabled = true } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'myt10-')); t.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); const data = join(top, 'data'); mkdirSync(data);
  const config = { ...CONFIG({ enabled }), maxBuilding: 8, similarAt: 0.5, models: {} }; delete config.host; const store = openStore(':memory:', config); t.after(() => { try { store.close(); } catch { /* closed */ } });
  const svc = openMyTime({ config, dataDir: data, inboxDir: join(top, 'inbox'), projectsDirs: [join(top, 'projects')], sessionsDir: join(top, 'sessions'), tickets: () => [{ key: 'T-0001', repo: 'beta' }], kindOf: kindOfConfig(config), now: Date.now }); t.after(() => svc?.close());
  const passcodes = openPasscodes(join(top, 'passcodes.json')); for (const u of ['owner1', 'owner2', 'viewer1']) passcodes.set(u, PASS);
  const local = await listen(t, createDeskServer(store, { myTime: svc })), pub = await listen(t, createDeskServer(store, { publicMode: true, passcodes, myTime: svc })); const jar = {};
  const as = async (door, who, method, path, { body, headers = {}, raw } = {}) => {
    if (door === 'local') return call(local, method, path, { body, raw, headers: { 'x-desk-user': who, ...headers } });
    if (!jar[who]) { const l = await fetch(`${pub}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: who, passcode: PASS }) }); assert.equal(l.status, 200, `sign-in of ${who}`); jar[who] = l.headers.get('set-cookie').split(';')[0]; }
    return call(pub, method, path, { body, raw, headers: { cookie: jar[who], origin: pub, ...headers } });
  };
  return { as, svc, data, top };
}
const SEVEN = (id = 'g00000001') => [['GET', '/api/my-time'], ['GET', '/api/my-time/bar'], ['POST', '/api/my-time/groups', { rev: 0, groups: [] }], ['POST', '/api/my-time/timer', { do: 'stop' }], ['POST', '/api/my-time/beat', { view: 'board', ticket: null }], ['POST', '/api/my-time/dismiss', { group: id, stage: 'p80' }], ['POST', '/api/my-time/delete', { sure: 'delete' }]];

test('MYT-T10 s1 the keeper gets 200 on routes 1 to 7, on the local and the public door', async (t) => {
  const d = await desk(t);
  for (const door of ['local', 'public']) {
    const rev = (await d.as(door, 'owner1', 'GET', '/api/my-time')).json.rev; const g = await d.as(door, 'owner1', 'POST', '/api/my-time/groups', { body: { rev, groups: [{ name: `Group ${door}`, limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] }] } }); assert.equal(g.status, 200, `${door} ${g.text}`); const id = g.json.groups[0].id;
    for (const [m, p, b] of SEVEN(id)) { const r = await d.as(door, 'owner1', m, p, { body: b === undefined ? undefined : p.endsWith('/groups') ? { rev: g.json.rev, groups: g.json.groups.map(({ id, name, limitMin, members }) => ({ id, name, limitMin, members })) } : b }); assert.equal(r.status, 200, `${door} ${m} ${p}: ${r.text.slice(0, 120)}`); }
  }
});
test('MYT-T10 s2 another owner, a view user and an agent get 403 owner_only with no number and no name; a guest on the public door gets 404', async (t) => {
  const d = await desk(t); const g = await d.as('local', 'owner1', 'POST', '/api/my-time/groups', { body: { rev: 0, groups: [{ name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] }] } }); assert.equal(g.status, 200);
  for (const who of ['owner2', 'viewer1', 'bot1']) for (const [m, p, b] of SEVEN(g.json.groups[0].id)) { const r = await d.as('local', who, m, p, { body: b }); assert.equal(r.status, 403, `${who} ${m} ${p}`); assert.equal(r.json?.error, 'owner_only', `${who} ${p}`); assert.ok(!/Group A|usedMs|totalMs|limitMin|\b\d{3,}\b/.test(r.text), `${who} ${p} leaks: ${r.text}`); }
  for (const [m, p, b] of SEVEN()) { const r = await d.as('public', 'viewer1', m, p, { body: b }); assert.equal(r.status, 404, `guest ${m} ${p}`); assert.ok(!/Group A|usedMs/.test(r.text)); }
  assert.equal((await d.as('public', 'owner2', 'GET', '/api/my-time')).status, 403, 'another owner on the public door');
});
test('MYT-T10 s3 route 8: keeper and agent on the local door 200; forwarded or public 404; twice = added false; the answer lands in its ticket\'s group', async (t) => {
  const d = await desk(t); const g = await d.as('local', 'owner1', 'POST', '/api/my-time/groups', { body: { rev: 0, groups: [{ name: 'Group B', limitMin: 120, members: [{ kind: 'repo', name: 'beta' }] }] } }); assert.equal(g.status, 200);
  const when = Date.now() - 60000; const body = { at: when, kind: 'answer', ticket: 'T-0001' }; const P = '/api/my-time/moment';
  const a = await d.as('local', 'bot1', 'POST', P, { body }); assert.deepEqual([a.status, a.json], [200, { ok: true, added: true }]); const b = await d.as('local', 'bot1', 'POST', P, { body }); assert.deepEqual([b.status, b.json], [200, { ok: true, added: false }], 'the same answer twice');
  const c = await d.as('local', 'owner1', 'POST', P, { body: { ...body, at: when - 60 * 60000 } }); assert.deepEqual([c.status, c.json.added], [200, true], 'the keeper too');
  const v = await d.as('local', 'owner1', 'GET', '/api/my-time'); assert.equal(v.json.groups[0].usedMs, 2 * 60000 + 2 * 60000, 'two answers, each with the lead of 2 minutes, in the group of the repo of T-0001'); assert.ok(v.json.groups[0].parts.some((p) => p.kind === 'ticket' || p.kind === 'repo'));
  for (const h of ['x-forwarded-for', 'cf-connecting-ip', 'x-real-ip', 'via', 'forwarded']) { const r = await d.as('local', 'bot1', 'POST', P, { body: { ...body, at: when - 5 * 60000 }, headers: { [h]: '203.0.113.9' } }); assert.equal(r.status, 404, h); assert.equal(r.json?.error, 'not_found'); }
  assert.equal((await d.as('public', 'owner1', 'POST', P, { body })).status, 404, 'the public door'); assert.equal((await d.as('local', 'owner2', 'POST', P, { body })).status, 403, 'another owner'); assert.equal((await d.as('local', 'viewer1', 'POST', P, { body })).status, 403);
  for (const bad of [{ at: when, kind: 'message', ticket: 'T-0001' }, { at: when, kind: 'answer', ticket: 'x' }, { at: Date.now() + 10 * 60000, kind: 'answer', ticket: 'T-0001' }, { at: Date.now() - 3 * 86400000, kind: 'answer', ticket: 'T-0001' }, { kind: 'answer', ticket: 'T-0001' }]) assert.equal((await d.as('local', 'bot1', 'POST', P, { body: bad })).status, 400, JSON.stringify(bad));
});
test('MYT-T10 s4 wrong origin 403, a body over 65536 bytes 413, the 61st post in a minute 429', async (t) => {
  const d = await desk(t); const post = (o = {}) => d.as('local', 'owner1', 'POST', '/api/my-time/timer', { body: { do: 'stop' }, ...o });
  assert.equal((await post({ headers: { origin: 'http://evil.example' } })).status, 403); assert.equal((await post({ headers: { 'content-type': 'text/plain' }, raw: '{"do":"stop"}' })).status, 403, 'not JSON');
  const big = await post({ raw: JSON.stringify({ do: 'stop', pad: 'x'.repeat(70000) }) }); assert.equal(big.status, 413); assert.equal(big.json.error, 'too_big');
  const e = await desk(t); const codes = []; for (let i = 0; i < 61; i++) codes.push((await e.as('local', 'owner1', 'POST', '/api/my-time/timer', { body: { do: 'stop' } })).status); assert.ok(codes.slice(0, 60).every((c) => c !== 429), codes.join()); assert.equal(codes[60], 429);
  assert.equal((await e.as('local', 'owner1', 'GET', '/api/my-time')).status, 200, 'a read is not counted');
});
test('MYT-T10 s5 enabled not true: the service is null, no my-time.sqlite is made, every /api/my-time* is 404, the board has no myTime key', async (t) => {
  for (const value of [false, undefined, 'true', 1, null]) { const top = mkdtempSync(join(tmpdir(), 'myt10o-')); t.after(() => rmSync(top, { recursive: true, force: true })); const config = CONFIG({ enabled: value }); if (value === undefined) delete config.myTime.enabled;
    assert.equal(openMyTime({ config, dataDir: top, inboxDir: top, projectsDirs: [], sessionsDir: top, tickets: () => [], kindOf: kindOfConfig(config), now: Date.now }), null, String(value)); assert.ok(!existsSync(join(top, 'my-time.sqlite')), `no file for ${value}`); assert.deepEqual(readdirSync(top), []); }
  const d = await desk(t, { enabled: false }); assert.equal(d.svc, null);
  for (const door of ['local', 'public']) { for (const [m, p, b] of [...SEVEN(), ['POST', '/api/my-time/moment', { at: Date.now(), kind: 'answer', ticket: 'T-0001' }], ['GET', '/api/my-time/nothing']]) { const r = await d.as(door, 'owner1', m, p, { body: b }); assert.equal(r.status, 404, `${door} ${m} ${p}`); assert.equal(r.json?.error, 'not_found'); }
    const board = await d.as(door, 'owner1', 'GET', '/api/board'); assert.equal(board.status, 200); assert.ok(!('myTime' in board.json), `${door}: no myTime key`); }
  assert.ok(!existsSync(join(d.data, 'my-time.sqlite')) && readdirSync(d.data).length === 0, 'nothing in the data folder');
});
test('MYT-T10 s6 enabled: the board of the keeper has myTime.on true, of anybody else no key', async (t) => {
  const d = await desk(t); const mine = await d.as('local', 'owner1', 'GET', '/api/board'); assert.deepEqual(mine.json.myTime, { on: true }); assert.deepEqual((await d.as('public', 'owner1', 'GET', '/api/board')).json.myTime, { on: true });
  for (const who of ['owner2', 'viewer1', 'bot1']) assert.ok(!('myTime' in (await d.as('local', who, 'GET', '/api/board')).json), who); for (const who of ['owner2', 'viewer1']) assert.ok(!('myTime' in (await d.as('public', who, 'GET', '/api/board')).json), `public ${who}`);
});
