// HND-T56 [sev:critical] Dev Desk T-0247: the doors of a real handover: each order needs an owner, his passcode and this machine's own page.
// Owner words (2026-12-24, verbatim): "Nothing restarts until the owner presses" and "we can initiate it either via dev desk or otherwise. Think about it very carefully and structure it well."
// HND-T56 s1 refused, and the engine was not called: no passcode, a wrong one, another person's, the name of an owner alone, no owner, an agent, nobody.
// HND-T56 s2 five wrong ones close all doors together, for the right one too. s3 a page of another origin, a relayed request, the public listener.
// HND-T56 s4 the right one: one call, with who pressed and nothing that the body made up; the passcode goes no further. s5 a double press is one call.
// HND-T56 s6 no passcodes on this desk = nobody. s7 an order that is wrong, or that the engine refuses, has its words and its fix.
// HND-T56 s8 a dry run needs no passcode and can never become a real one; an open run is not hidden by a later dry run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { createDeskServer } from '../src/server.mjs';
import { refuse } from '../src/handover-contract.mjs';
import { tempDir } from './hnd-engine-box.mjs';
import { CHOICES, PASSED, RUN1, RUN2, runRow, viewOf } from './fixtures/handover-desk.mjs';

const RIGHT = 'a made-up passcode 1234', GUEST = 'another made-up one 99', WRONG = 'wrong zebra passcode 77';
const CONFIG = { users: ['owner1', 'owner2', 'guest1', 'agent1'], owners: ['owner1', 'owner2'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
const BASE = '/api/handover', BY = { by: 'owner1', door: 'page' };
const ACCOUNTS = { from: 'harbour', to: 'meadow', flowAfter: 'advanced' };
// address, body, the call that the engine must get. Written from the contract, not from the code.
const DOORS = [
  ['start', `${BASE}/start`, ACCOUNTS, 'begin', [{ ...ACCOUNTS, startedBy: 'owner1', door: 'page', dryRun: false, fromAtLimit: false }]],
  ['continue', `${BASE}/${RUN2}/continue`, {}, 'continue', [RUN2, { ...BY, asLive: false }]],
  ['abort', `${BASE}/${RUN2}/abort`, {}, 'abort', [RUN2, BY]],
  ['back out', `${BASE}/${RUN2}/back-out`, {}, 'backOut', [RUN2, BY]],
  ['hand back', `${BASE}/${RUN2}/back`, {}, 'back', [RUN2, { ...BY, fromAtLimit: false }]],
  ['one session', `${BASE}/${RUN2}/session`, { name: 'crane', action: 'snapshot_only' }, 'session', [RUN2, { name: 'crane', action: 'snapshot_only', ...BY }]],
];
const real = (more = {}) => runRow(RUN2, { kind: 'real', state: 'READY', result: 'PASS', closedAt: null, wait: 'owner_continue', ...more });

/** The calls that change something are in `orders`. hold = a promise that each order waits for. */
function engineOf({ hold = null, fail = null, views = [viewOf(real()), PASSED()] } = {}) {
  const e = { orders: [], real: true, views }; const find = (id) => (id ? views.find((v) => v.run.id === id) ?? null : views[0] ?? null); let open = false;
  const order = (name) => async (...a) => { e.orders.push([name, ...a]); if (fail) throw refuse(...fail); await hold; return real(); };
  return Object.assign(e, { view: find, history: () => views.map((v) => v.run), card: () => 'the card\n', choices: async () => CHOICES, held: () => null, end() {}, doctor: async () => [],
    begin: (o) => { e.orders.push(['begin', o]); if (fail) throw refuse(...fail); if (open) throw refuse('run_open', { run: RUN2 }); open = true; return real({ kind: o.dryRun ? 'dry' : 'real' }); },
    launch: order('launch'), continue: order('continue'), abort: order('abort'), backOut: order('backOut'), back: order('back'), session: order('session'), run: order('run') });
}
async function desk(t, e, { codes = true, ...more } = {}) {
  const dir = tempDir(t), passcodes = codes ? openPasscodes(join(dir, 'passcodes.json')) : null; if (codes) { passcodes.set('owner1', RIGHT); passcodes.set('guest1', GUEST); }
  const tries = join(dir, 'handover-tries.log'); const server = createDeskServer(openStore(':memory:', CONFIG), { handover: e, passcodes, triesFile: tries, ...more });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${server.address().port}`;
  const go = async (method, path, body, { who = 'owner1', headers = {} } = {}) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(who ? { 'x-desk-user': who } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const text = await r.text(); return { status: r.status, text, json: JSON.parse(text), headers: r.headers }; };
  return { go, base, post: (path, body, o) => go('POST', path, body, o), written: () => (existsSync(tries) ? readFileSync(tries, 'utf8') : '') };
}
const none = (e, why) => assert.deepEqual(e.orders, [], `${why}: the engine was called`);

test('HND-T56 s1 without the right passcode of an owner nothing reaches the engine', async (t) => {
  for (const [name, path, body] of DOORS) await t.test(name, async (s) => {
    const e = engineOf();
    for (const [why, extra, who, status] of [['only the name of an owner', {}, 'owner1', 401], ['an empty one', { passcode: '' }, 'owner1', 401], ['a wrong one', { passcode: WRONG }, 'owner1', 401], ['the one of another person', { passcode: GUEST }, 'owner1', 401],
      ['a list with the right one in it', { passcode: [RIGHT] }, 'owner1', 401], ['an owner who has none', { passcode: RIGHT }, 'owner2', 401], ['no owner, with his own', { passcode: GUEST }, 'guest1', 403], ['no owner, with the one of the owner', { passcode: RIGHT }, 'guest1', 403], ['an agent', { passcode: RIGHT }, 'agent1', 403], ['a stranger', { passcode: RIGHT }, 'stranger', 403], ['nobody', { passcode: RIGHT }, '', 403]]) {
      const { post } = await desk(s, e); const r = await post(path, { ...body, ...extra }, { who }); assert.equal(r.status, status, `${why}: ${r.status} ${r.text}`); none(e, why); assert.ok(!r.text.includes(WRONG) && !r.text.includes(RIGHT), 'the answer repeats a passcode'); if (status === 401) assert.ok(r.json.message && r.json.reason, `${why}: words and a fix`);
    }
  });
});
test('HND-T56 s1 the passcode counts in the body only', async (t) => { const e = engineOf(), { post } = await desk(t, e); for (const [, path, body] of DOORS) { const r = await post(`${path}?passcode=${encodeURIComponent(RIGHT)}`, body, { headers: { 'x-passcode': RIGHT, authorization: `Bearer ${RIGHT}` } }); assert.equal(r.status, 401, path); } none(e, 'in the address'); });

test('HND-T56 s2 five wrong ones, on any of the doors, close all of them, for the right one too', async (t) => {
  const e = engineOf(), { post, written } = await desk(t, e); for (const [, path, body] of DOORS.slice(0, 5)) assert.equal((await post(path, { ...body, passcode: WRONG })).status, 401);
  for (const [name, path, body] of DOORS) { const r = await post(path, { ...body, passcode: RIGHT }); assert.equal(r.json.error, 'locked', `${name}: ${r.text}`); assert.ok(r.status >= 400 && r.status < 500, `${name}: ${r.status}`); assert.match(r.json.reason, /15 minutes/); }
  none(e, 'locked'); assert.equal(written().trim().split('\n').length, 5); assert.ok(!written().includes('zebra'), 'the wrong passcode was written down');
});
test('HND-T56 s2 wrong ones that come together are each counted', async (t) => { const e = engineOf(), { post } = await desk(t, e); await Promise.all(Array.from({ length: 8 }, () => post(DOORS[1][1], { passcode: WRONG }))); assert.equal((await post(DOORS[1][1], { passcode: RIGHT })).json.error, 'locked'); none(e, 'eight at once'); });

test('HND-T56 s3 a page of another origin starts nothing, with the right passcode too', async (t) => {
  const e = engineOf(), { post } = await desk(t, e); for (const [name, path, body] of DOORS) for (const origin of ['https://elsewhere.example', 'http://127.0.0.1:9', 'null']) { const r = await post(path, { ...body, passcode: RIGHT }, { headers: { origin } }); assert.equal(r.status, 403, `${name} from ${origin}: ${r.text}`); } none(e, 'another origin');
});
test('HND-T56 s3 a relayed request finds no door', async (t) => {
  const e = engineOf(), { post } = await desk(t, e); for (const [name, path, body] of DOORS) for (const h of ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-real-ip', 'via', 'forwarded']) { const r = await post(path, { ...body, passcode: RIGHT }, { headers: { [h]: '203.0.113.9' } }); assert.equal(r.status, 404, `${name} with ${h}: ${r.text}`); } none(e, 'relayed');
});
test('HND-T56 s3 the public listener has no door, for an owner who is signed in too', async (t) => {
  const e = engineOf(), { post, go } = await desk(t, e, { publicMode: true }); const cookie = (await post('/login', { user: 'owner1', passcode: RIGHT })).headers.get('set-cookie').split(';')[0]; assert.equal((await go('GET', '/api/board', undefined, { headers: { cookie } })).status, 200, 'the sign-in holds');
  for (const [name, path, body] of DOORS) { const r = await post(path, { ...body, passcode: RIGHT }, { headers: { cookie } }); assert.equal(r.status, 404, `${name}: ${r.text}`); assert.ok(!/harbour|H-2026/.test(r.text)); } none(e, 'the public listener');
});

test('HND-T56 s4 the right passcode: one call, with who pressed, and not the passcode', async (t) => {
  for (const [name, path, body, call, args] of DOORS) await t.test(name, async (s) => {
    const e = engineOf(), { post, written } = await desk(s, e); const r = await post(path, { ...body, passcode: RIGHT }); assert.equal(r.status, 202, r.text); assert.deepEqual(e.orders, [[call, ...args], ...(call === 'begin' ? [['launch', RUN2]] : [])]); assert.equal(r.json.id, RUN2, 'the run comes back'); assert.ok(!JSON.stringify(e.orders).includes(RIGHT)); assert.ok(!r.text.includes(RIGHT)); assert.equal(written(), '');
  });
});
test('HND-T56 s4 what the body makes up does not reach the engine', async (t) => {
  const MADE_UP = { by: 'guest1', door: 'cli', startedBy: 'guest1', dryRun: true, kind: 'dry', launch: false, force: true, id: RUN1, backOf: RUN1, dir: '/made/up' }; for (const [name, path, body, call, args] of DOORS) { const e = engineOf(), { post } = await desk(t, e); assert.equal((await post(path, { ...MADE_UP, ...body, passcode: RIGHT })).status, 202, name); assert.deepEqual(e.orders[0], [call, ...args], name); }
});
test('HND-T56 s4 what the owner may choose does reach it', async (t) => {
  for (const [path, body, want] of [[`${BASE}/start`, { ...ACCOUNTS, fromAtLimit: true, parkLast: ['quay'], words: 'move all of it' }, { fromAtLimit: true, parkLast: ['quay'], words: 'move all of it' }], [`${BASE}/${RUN2}/continue`, { asLive: true }, { asLive: true }], [`${BASE}/${RUN2}/back`, { fromAtLimit: true }, { fromAtLimit: true }]]) { const e = engineOf(), { post } = await desk(t, e); await post(path, { ...body, passcode: RIGHT }); const got = e.orders[0]?.at(-1) ?? {}; assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, got[k]])), want, path); }
  for (const odd of ['yes', 1, 'false']) { const e = engineOf(), { post } = await desk(t, e); await post(`${BASE}/${RUN2}/continue`, { asLive: odd, passcode: RIGHT }); assert.notEqual(e.orders[0]?.at(-1).asLive, true, `asLive ${odd}: only a clear yes is a yes`); }
});

// The first order is held back until every other press has its answer, so the slow check of a passcode changes nothing here.
async function together(t, presses) {
  let free; const e = engineOf({ hold: new Promise((r) => { free = r; }) }), { post } = await desk(t, e); let left = presses.length - 1; const timer = setTimeout(() => free(), 20_000);
  const all = await Promise.all(presses.map(async ([path, body]) => { const r = await post(path, { ...body, passcode: RIGHT }); if (--left === 0) free(); return r; })); clearTimeout(timer);
  assert.equal(all.filter((r) => r.status === 202).length, 1, all.map((r) => r.status).join());
  for (const r of all.filter((x) => x.status !== 202)) { assert.equal(r.status, 409, r.text); assert.ok(r.json.reason); } return { e, post };
}
test('HND-T56 s5 five presses at the same moment are one call', async (t) => {
  for (const [name, path, body, call] of DOORS) await t.test(name, async (s) => { const { e } = await together(s, Array(5).fill([path, body])); assert.equal(e.orders.filter(([n]) => n === (call === 'begin' ? 'launch' : call)).length, 1); });
});
test('HND-T56 s5 two different orders for one run do not go in together, and the door is free afterwards', async (t) => {
  const { e, post } = await together(t, [[DOORS[1][1], {}], [DOORS[3][1], {}]]); assert.equal(e.orders.length, 1); assert.equal((await post(DOORS[1][1], { passcode: RIGHT })).status, 202, 'not closed for ever');
  const f = engineOf({ fail: ['not_now', { names: ['abort'] }] }), d = await desk(t, f); for (let i = 0; i < 2; i++) assert.equal((await d.post(DOORS[2][1], { passcode: RIGHT })).json.error, 'not_now', 'a refusal frees it too');
});

test('HND-T56 s6 a desk without passcodes lets nobody in, and a person who gets one later must type it', async (t) => { for (const [name, path, body] of DOORS) { const e = engineOf(), { post } = await desk(t, e, { codes: false }); for (const p of [undefined, '', RIGHT]) { const r = await post(path, { ...body, passcode: p }); assert.ok(r.status >= 400 && r.status < 500, `${name}: ${r.status} ${r.text}`); } none(e, name); } });

test('HND-T56 s7 a wrong order is named, and the refusal of the engine has its words and its fix', async (t) => {
  for (const body of [{}, { name: 'crane' }, { action: 'accept' }, { name: 'crane', action: 'force' }, { name: 5, action: 'accept' }, { name: '', action: 'accept' }]) { const e = engineOf(), { post } = await desk(t, e); const r = await post(`${BASE}/${RUN2}/session`, { ...body, passcode: RIGHT }); assert.equal(r.status, 400, JSON.stringify(body)); assert.ok(r.json.reason); none(e, JSON.stringify(body)); }
  for (const more of [{ parkLast: 'quay' }, { parkLast: [5] }, { words: { a: 1 } }]) { const e = engineOf(), { post } = await desk(t, e); assert.equal((await post(`${BASE}/start`, { ...ACCOUNTS, ...more, passcode: RIGHT })).status, 400, JSON.stringify(more)); none(e, JSON.stringify(more)); }
  for (const [code, vars] of [['not_switched_on'], ['too_late', { from: 'harbour' }], ['not_now', { names: ['continue'] }], ['engine_works'], ['run_open', { run: RUN2 }]]) for (const [name, path, body] of DOORS) { const e = engineOf({ fail: [code, vars] }), { post } = await desk(t, e); const r = await post(path, { ...body, passcode: RIGHT }), want = refuse(code, vars); assert.ok(r.status >= 400 && r.status < 500, `${name} ${code}: ${r.status}`); assert.deepEqual([r.json.error, r.json.message, r.json.reason], [code, want.message, want.reason]); assert.equal(e.orders.length, 1, `${name} ${code}: tried again or started`); }
  const e = engineOf(), { post } = await desk(t, e); for (const id of ['H-1', '..%2F..%2Fetc', 'H-20261224-220000-bbbbb']) assert.equal((await post(`${BASE}/${id}/continue`, { passcode: RIGHT })).status, 404, id); for (const w of ['force', 'kill', 'delete', 'switch']) assert.equal((await post(`${BASE}/${RUN2}/${w}`, { passcode: RIGHT })).status, 404, w); none(e, 'no such door');
});
test('HND-T56 s7 GET opens no door', async (t) => { const e = engineOf(), { go } = await desk(t, e); for (const [name, path] of DOORS) assert.equal((await go('GET', path)).status, 404, name); none(e, 'GET'); });

test('HND-T56 s8 a dry run stays free of a passcode and stays dry', async (t) => { const e = engineOf({ views: [PASSED()] }), { post } = await desk(t, e); assert.equal((await post(`${BASE}/dry-run`, { ...ACCOUNTS, dryRun: false, kind: 'real' })).status, 202); assert.equal(e.orders[0][1].dryRun, true); });
test('HND-T56 s8 the open run is what the page gets, also under a newer dry run, with its next step and buttons', async (t) => {
  const words = { code: 'owner_continue', level: 'WAIT', words: 'all 2 sessions are parked', fix: 'press Switch and continue', names: [], owner: true, at: '2026-12-24T17:40:00.000Z' }; const progress = [{ name: 'crane', state: 'parked', code: null, words: null, fix: null, packet: 'own', parkedAt: '2026-12-24T17:39:00.000Z', startedAt: null, marker: null, prefix: null, actions: [] }]; const options = { fromAtLimit: false, parkLast: ['quay'], ending: null, actualFrom: 'harbour', actualTo: 'meadow', asLive: false };
  const open = viewOf(real(), { waiting: { ...words, screen: 'pane text' }, card: { title: 'Ready to switch', lines: ['Press Switch and continue.'], secret: 'x' }, actions: ['continue', 'back_out'], progress: [{ ...progress[0], reply: 'talk' }], options: { ...options, passcode: 'x' } }); const dry = viewOf(runRow('H-20261224-235000-eeee')); const { go } = await desk(t, engineOf({ views: [dry, open] })); const a = (await go('GET', BASE)).json; assert.equal(a.last.run.id, RUN2); assert.equal(a.real, true);
  for (const v of [a.last, (await go('GET', `${BASE}/${RUN2}`)).json]) { assert.deepEqual(v.waiting, words); assert.deepEqual(v.step, { title: 'Ready to switch', lines: ['Press Switch and continue.'] }); assert.deepEqual(v.actions, ['continue', 'back_out']); assert.deepEqual(v.progress, progress); assert.deepEqual(v.options, options); }
});
