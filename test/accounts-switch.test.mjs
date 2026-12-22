// Seam: verified account switch (useVerified, liveNow) and the HTTP routes that carry it. T-0118, ids ACS-T01..T16.
// Profile endpoint, second host and sign-in command are local stand-ins; every token is fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, symlinkSync, rmSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ACC from '../src/accounts.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const { openAccounts } = ACC;
const STUB = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-login.sh');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} };
const asked = []; const stolen = [];
const profile = createServer((req, res) => {
  const tok = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; asked.push(tok);
  if (req.url !== '/api/oauth/profile') { res.writeHead(404); return res.end(); }
  if (tok.startsWith('tok-slow')) return;
  if (tok.startsWith('tok-redirect')) { res.writeHead(302, { location: `http://127.0.0.1:${elsewhere.address().port}/steal` }); return res.end(); }
  if (tok.startsWith('tok-down')) { res.writeHead(500); return res.end('{}'); }
  const uu = /-u([a-z0-9]+)$/.exec(tok)?.[1];
  const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1]; if (!who) { res.writeHead(401); return res.end('{}'); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ account: { uuid: uu ? `uuid-${uu}` : `uuid-${who}`, email: `${who}@example.com` }, organization: { uuid: 'org-1' } }));
});
const elsewhere = createServer((req, res) => { stolen.push(req.headers.authorization ?? 'none'); res.end('{}'); });
await new Promise((r) => elsewhere.listen(0, '127.0.0.1', r)); elsewhere.unref();
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); profile.unref();
const PROFILE_URL = `http://127.0.0.1:${profile.address().port}/api/oauth/profile`;

const dirs = []; const ALL = []; // every temp dir, and every result object, for ACS-T11
// Δ 2026-12-22 (CI run 50953153791, main red): 2 s, not 300 ms; a late first answer on a busy runner read as "not confirmed".
function fresh(opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acs-')); dirs.push(dir);
  const live = join(dir, 'live.credentials.json');
  return { dir, live, slots: join(dir, 'slots'),
    acc: openAccounts({ slotsDir: join(dir, 'slots'), liveFile: live, loginCommand: ['sh', STUB], profileUrl: PROFILE_URL, profileTimeoutMs: 2000, ...opts }) };
}
const cred = (t, extra = {}) => JSON.stringify({ claudeAiOauth: { accessToken: t, refreshToken: `ref-${t}`, expiresAt: Date.now() + 3_600_000, subscriptionType: 'max', ...extra } });
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const bytes = (f) => { try { return readFileSync(f).toString('base64'); } catch { return null; } };
const snap = (e) => JSON.stringify([bytes(e.live), ...readdirSync(e.slots).sort().map((f) => [f, bytes(join(e.slots, f))])]);
async function add(acc, name) { process.env.STUB_WHO = name; const { id } = await acc.startLogin(name); return acc.finishLogin(id, 'good-code'); }
const tok = (f) => readJson(f)?.claudeAiOauth?.accessToken;
const keep = (r) => { ALL.push(r); return r; };
async function two(opts) { const e = fresh(opts); await add(e.acc, 'a'); await add(e.acc, 'b'); await e.acc.use('a'); writeFileSync(e.live, cred('tok-a')); return e; } // a live as tok-a
const code = (c) => (e) => e.code === c;
const reset = () => { asked.length = 0; stolen.length = 0; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('ACS-T01 a verified switch puts the slot live and says who is live', async () => {
  const e = await two(); reset();
  const r = keep(await e.acc.useVerified('b'));
  assert.equal(bytes(e.live), bytes(join(e.slots, 'b.json')));
  assert.equal(readFileSync(join(e.slots, '.current'), 'utf8').trim(), 'b');
  assert.deepEqual([r.verified, r.active, r.problem === null], [true, true, true]);
  assert.deepEqual([r.live.email, r.live.masked, r.live.slot, r.live.plan], ['b@example.com', 'b***@example.com', 'b', 'Max 20x']);
});

test('ACS-T02 the profile is asked slot first, then the old live token, and no refresh token is sent', async () => {
  const e = await two(); reset();
  await e.acc.useVerified('b');
  assert.deepEqual(asked, ['tok-b', 'tok-a']);
  assert.deepEqual(stolen, []);
  assert.equal(asked.some((t) => t.startsWith('ref-')), false);
});

test('ACS-T03 a slot that holds another account refuses with mismatch and changes nothing', async () => {
  for (const [label, other] of [['same email, other account id', 'tok-b-uzzz'], ['another account', 'tok-c']]) {
    const e = await two(); await e.acc.useVerified('b'); await e.acc.useVerified('a');
    writeFileSync(join(e.slots, 'b.json'), cred(other)); const before = snap(e); reset();
    await assert.rejects(e.acc.useVerified('b'), (x) => x.code === 'mismatch' && x.reason === ACC.FIX.mismatch('b') && x.message.includes('b'), label);
    assert.equal(snap(e), before, label);
    assert.equal(readFileSync(join(e.slots, '.current'), 'utf8').trim(), 'a', label);
  }
});

test('ACS-T04 an unanswered slot still switches, and says it is not confirmed', async () => {
  for (const t of ['tok-down-1', 'tok-slow-1', 'tok-redirect-1']) {
    const e = await two(); writeFileSync(join(e.slots, 'b.json'), cred(t)); reset();
    const r = keep(await e.acc.useVerified('b'));
    assert.equal(bytes(e.live), bytes(join(e.slots, 'b.json')), t);
    assert.deepEqual([r.verified, r.live, r.problem.code, r.problem.fix], [false, null, 'profile_failed', ACC.FIX.profile_failed('b')], t);
    assert.deepEqual(stolen, [], t);
  }
});

test('ACS-T05 an expired slot token is not sent, the switch still happens', async () => {
  for (const expiresAt of [Date.now() - 1000, 'soon']) {
    const e = await two(); writeFileSync(join(e.slots, 'b.json'), cred('tok-b', { expiresAt })); reset();
    const r = keep(await e.acc.useVerified('b'));
    assert.deepEqual(asked, ['tok-a'], String(expiresAt));
    assert.equal(bytes(e.live), bytes(join(e.slots, 'b.json')));
    assert.deepEqual([r.verified, r.problem.code, r.problem.fix], [false, 'token_expired', ACC.FIX.token_expired('b')]);
  }
});

test('ACS-T06 refusals keep their codes, carry the fix text and change nothing', async () => {
  const codes = ['mismatch', 'profile_failed', 'token_expired', 'profile_unavailable', 'bad_live', 'bad_slot', 'wrong_account', 'no_account', 'restart_running', 'no_tmux'];
  assert.deepEqual(Object.keys(ACC.FIX ?? {}).sort(), [...codes].sort());
  for (const c of codes) assert.equal(typeof ACC.FIX[c]?.('b') === 'string' && ACC.FIX[c]('b').length > 0, true, c);
  let e = await two(); reset(); let before = snap(e);
  await assert.rejects(e.acc.useVerified('nobody'), (x) => x.code === 'no_account' && x.reason === ACC.FIX.no_account('nobody'));
  assert.deepEqual(asked, []); assert.equal(snap(e), before);
  e = await two(); rmSync(join(e.slots, 'b.json')); symlinkSync(join(e.slots, 'a.json'), join(e.slots, 'b.json')); reset(); before = snap(e);
  await assert.rejects(e.acc.useVerified('b'), (x) => x.code === 'bad_slot' && x.reason === ACC.FIX.bad_slot('b'));
  assert.deepEqual(asked, []); assert.equal(snap(e), before);
  e = await two(); copyFileSync(join(e.slots, 'a.json'), join(e.slots, 'b.json')); reset(); before = snap(e);
  await assert.rejects(e.acc.useVerified('b'), (x) => x.code === 'wrong_account' && x.reason === ACC.FIX.wrong_account('b'));
  assert.deepEqual(asked, []); assert.equal(snap(e), before);
  e = await two(); writeFileSync(e.live, cred('tok-down-1')); reset(); before = snap(e);
  await assert.rejects(e.acc.useVerified('b'), (x) => x.code === 'profile_unavailable' && x.reason === ACC.FIX.profile_unavailable('b'));
  assert.deepEqual(asked, ['tok-b', 'tok-down-1']); assert.equal(snap(e), before);
});

test('ACS-T07 a slot saved without ids learns them on a verified switch and then guards the slot', async () => {
  const e = await two();
  writeFileSync(join(e.slots, 'b.meta'), JSON.stringify({ email: 'b***@example.com' }));
  const r = keep(await e.acc.useVerified('b'));
  assert.equal(r.verified, true);
  assert.equal((readJson(join(e.slots, 'b.meta')).ids ?? []).some((i) => i.startsWith('u:')), true);
  await e.acc.useVerified('a');
  writeFileSync(join(e.slots, 'b.json'), cred('tok-b-uzzz'));
  await assert.rejects(e.acc.useVerified('b'), code('mismatch'));
});

test('ACS-T16 using the account already live, with refreshed tokens, is confirmed', async () => {
  let e = await two(); await e.acc.useVerified('b');
  writeFileSync(e.live, cred('tok-b-r1'));
  let r = keep(await e.acc.useVerified('b'));
  assert.deepEqual([r.verified, r.live.email], [true, 'b@example.com']);
  assert.deepEqual([tok(e.live), tok(join(e.slots, 'b.json'))], ['tok-b-r1', 'tok-b-r1']);
  writeFileSync(join(e.slots, 'b.json'), cred('tok-b-old', { expiresAt: Date.now() - 1000 }));
  writeFileSync(e.live, cred('tok-b-r2'));
  r = keep(await e.acc.useVerified('b'));
  assert.equal(r.verified, true);
});

test('ACS-T08 liveNow says who is live, from the profile', async () => {
  const e = await two(); await e.acc.useVerified('b');
  const r = keep(await e.acc.liveNow());
  assert.deepEqual([r.verified, r.email, r.masked, r.slot, r.current], [true, 'b@example.com', 'b***@example.com', 'b', 'b']);
  assert.equal(Number.isNaN(Date.parse(r.checkedAt)), false);
  writeFileSync(e.live, cred('tok-zed-hand'));
  const z = keep(await e.acc.liveNow());
  assert.deepEqual([z.verified, z.slot, z.email], [true, null, 'zed@example.com']);
  rmSync(e.live);
  const n = keep(await e.acc.liveNow({ fresh: true }));
  assert.deepEqual([n.verified, n.problem?.code], [false, 'no_account']);
  writeFileSync(e.live, cred('tok-down-1'));
  const d = keep(await e.acc.liveNow({ fresh: true }));
  assert.deepEqual([d.verified, d.problem?.code], [false, 'profile_failed']);
  writeFileSync(e.live, cred('tok-b', { expiresAt: Date.now() - 1000 }));
  const x = keep(await e.acc.liveNow({ fresh: true }));
  assert.deepEqual([x.verified, x.problem?.code], [false, 'token_expired']);
});

test('ACS-T09 the live answer is cached by token and time', async () => {
  let e = await two(); writeFileSync(e.live, cred('tok-b')); reset();
  await e.acc.liveNow(); await e.acc.liveNow(); assert.equal(asked.length, 1);
  await e.acc.liveNow({ fresh: true }); assert.equal(asked.length, 2);
  writeFileSync(e.live, cred('tok-b-other')); await e.acc.liveNow(); assert.equal(asked.length, 3);
  e = await two({ liveTtlMs: 50 }); writeFileSync(e.live, cred('tok-b')); reset();
  await e.acc.liveNow(); await sleep(60); await e.acc.liveNow(); assert.equal(asked.length, 2);
  e = await two(); await e.acc.useVerified('b'); reset();
  await e.acc.liveNow(); assert.equal(asked.length, 0);
  e = await two({ liveTtlMs: 50 }); writeFileSync(e.live, cred('tok-down-1')); reset();
  await e.acc.liveNow(); await sleep(60); await e.acc.liveNow(); assert.equal(asked.length, 2);
});

test('ACS-T10 use() is unchanged: one profile call with the live token, a plain summary back', async () => {
  const e = await two(); reset();
  const r = await e.acc.use('b');
  assert.deepEqual(asked, ['tok-a']);
  assert.deepEqual(['verified', 'live', 'problem'].filter((k) => k in r), []);
  assert.deepEqual([r.name, r.active], ['b', true]);
});

test('ACS-T12 POST use over HTTP carries the verified answer, the refusal and the owner rule', async (t) => {
  const e = await two();
  const server = createDeskServer(openStore(':memory:', CONFIG), { accounts: e.acc });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, user) => { const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': user }, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };
  const ok = await call('POST', '/api/accounts/b/use', {}, 'owner');
  assert.deepEqual([ok.status, ok.body.verified, ok.body.live?.email], [200, true, 'b@example.com']);
  const no = await call('POST', '/api/accounts/a/use', {}, 'manager');
  assert.deepEqual([no.status, no.body.error], [403, 'owner_only']);
  await call('POST', '/api/accounts/a/use', {}, 'owner');
  writeFileSync(join(e.slots, 'b.json'), cred('tok-b-uzzz')); // b learned uuid-b on the first switch
  const mm = await call('POST', '/api/accounts/b/use', {}, 'owner');
  assert.deepEqual([mm.status, mm.body.error, mm.body.reason], [409, 'mismatch', ACC.FIX.mismatch('b')]);
  assert.equal(typeof mm.body.message, 'string');
  const lone = fresh({ profileUrl: 'http://127.0.0.1:9/x' }); await add(lone.acc, 'work');
  const s2 = createDeskServer(openStore(':memory:', CONFIG), { accounts: lone.acc });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r)); t.after(() => { s2.closeAllConnections(); s2.close(); });
  const res = await fetch(`http://127.0.0.1:${s2.address().port}/api/accounts/work/use`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner' }, body: '{}' });
  const b = await res.json();
  assert.deepEqual([res.status, b.active, b.verified, b.problem?.code], [200, true, false, 'profile_failed']);
});

async function deskWith(t, accounts, extra = {}) {
  const server = createDeskServer(openStore(':memory:', CONFIG), { accounts, ...extra });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const raw = (method, path, body, user = 'owner') => fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': user }, body: body === undefined ? undefined : JSON.stringify(body) });
  const call = async (...a) => { const res = await raw(...a); return { status: res.status, body: await res.json() }; };
  return { call, raw };
}

test('ACS-T13 GET live: owners see the email, others only the masked one, fresh asks again', async (t) => {
  const e = await two(); const d = await deskWith(t, e.acc); reset();
  const o = await d.call('GET', '/api/accounts/live', undefined, 'owner');
  assert.deepEqual([o.status, o.body.verified, o.body.email], [200, true, 'a@example.com']);
  const m = await d.call('GET', '/api/accounts/live', undefined, 'manager');
  assert.deepEqual([m.status, m.body.email, m.body.masked], [200, null, 'a***@example.com']);
  assert.equal(asked.length, 1);
  await d.call('GET', '/api/accounts/live?fresh=1', undefined, 'owner'); assert.equal(asked.length, 2);
  const list = await d.call('GET', '/api/accounts', undefined, 'manager');
  assert.equal(Array.isArray(list.body), true);
});

test('ACS-T15 /accounts.js is served as a script and the server-side modules are not', async (t) => {
  const d = await deskWith(t, null);
  const js = await d.raw('GET', '/accounts.js'); const text = await js.text();
  assert.deepEqual([js.status, js.headers.get('content-type')], [200, 'text/javascript; charset=utf-8']);
  assert.match(text, /export function wireAccounts/);
  for (const p of ['/sessions.mjs', '/accounts-api.mjs']) assert.equal((await d.raw('GET', p)).status, 404, p);
});

test('ACS-T14 restart routes: owner only, checked bodies, a fake restarter, no_tmux without one', async (t) => {
  const e = await two(); const X = { panes: [{ pane: '%2' }] }; const Y = { dryRun: false, counts: { restarted: 1 }, sessions: [] };
  const restarter = { scan: async () => X, restart: async (o) => ({ ...Y, got: o }) };
  const d = await deskWith(t, e.acc, { restarter });
  for (const [m, p] of [['GET', '/api/accounts/sessions'], ['POST', '/api/accounts/restart-sessions']]) {
    const r = await d.call(m, p, m === 'POST' ? {} : undefined, 'manager'); assert.deepEqual([r.status, r.body.error], [403, 'owner_only'], p);
  }
  for (const bad of [{ force: 'yes' }, { panes: ['x'] }]) { const r = await d.call('POST', '/api/accounts/restart-sessions', bad); assert.deepEqual([r.status, r.body.error], [400, 'bad_query'], JSON.stringify(bad)); }
  const ok = await d.call('POST', '/api/accounts/restart-sessions', { force: true, panes: ['%2'] });
  assert.equal(ok.status, 200); assert.deepEqual(ok.body.counts, Y.counts);
  assert.deepEqual([ok.body.got.force, ok.body.got.panes], [true, ['%2']]);
  assert.deepEqual((await d.call('GET', '/api/accounts/sessions')).body, X);
  const bare = await deskWith(t, e.acc);
  const n = await bare.call('GET', '/api/accounts/sessions');
  assert.deepEqual([n.status, n.body.error, n.body.reason], [409, 'no_tmux', ACC.FIX.no_tmux()]);
});

test('ACS-T42 only an owner can force a fresh live check', async (t) => {
  const e = await two(); const d = await deskWith(t, e.acc); reset();
  await d.call('GET', '/api/accounts/live?fresh=1', undefined, 'manager');
  await d.call('GET', '/api/accounts/live?fresh=1', undefined, 'manager');
  assert.equal(asked.length, 1);
  await d.call('GET', '/api/accounts/live?fresh=1', undefined, 'owner');
  assert.equal(asked.length, 2);
});

test('ACS-T11 no result or meta on disk holds a token or a full email', async () => {
  assert.equal(ALL.length > 5, true);
  assert.doesNotMatch(JSON.stringify(ALL), /tok-|ref-/);
  for (const dir of dirs) {
    const slots = join(dir, 'slots'); let names = []; try { names = readdirSync(slots).filter((f) => f.endsWith('.meta')); } catch {}
    for (const f of names) { const m = readFileSync(join(slots, f), 'utf8'); for (const em of m.match(/[\w.*-]*@example\.com/g) ?? []) assert.match(em, /^.\*\*\*@/, f); }
  }
});
