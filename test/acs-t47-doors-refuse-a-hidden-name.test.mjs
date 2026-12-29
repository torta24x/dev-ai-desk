// ACS-T47 [sev:critical] Dev Desk T-0334: each door of the desk refuses a name that is not in accounts.only; the calls below the doors do not.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time."
// §1 start of a sign-in. §2 Use, by the route and by the real server. §3 use and useVerified in code still work: a handover can always go back.
// §4 Limits. §5 start of a handover, on the page and in the shell; a run back is let through, and its checks see the hidden name.
// §7 one place for each accounts route: the older copies in server.mjs are gone, and the real server answers with all that the new route passes on.
// §8 a view user reads a hidden live name in no answer of the real server.
// §6 a desk that started while its accounts folder could not be read: the doors hold once the folder is right.
import { guardEnv } from './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountsRoute } from '../src/accounts-api.mjs';
import { gateCheck } from '../src/limit-process.mjs';
import { createLimits } from '../src/limits.mjs';
import { accountsOrWords, createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { codeOf, pair, tokenIn } from './helpers/accounts-two-box.mjs';
import { ASK, cliBox, engine, parts, PASS, snapshotOf, sessionRow, tempDir } from './hnd-engine-box.mjs';

const hidden = async (t, more) => { const e = await pair(t, more); e.stranger('old', 'c'); return e; };
const post = (accounts, path, how = {}) => accountsRoute({ method: 'POST', path, query: new URLSearchParams(), isOwner: true, accounts, readBody: async () => ({}), ...how });
const says = (names) => (x) => { assert.equal(x.code, 'not_listed'); assert.match(x.message, /^old is not one of the accounts of this desk; nothing was changed$/); assert.match(x.reason, names); return true; };
// The accounts of a desk that started while their folder could not be read, and the folder is right by now.
function late(e, options) { let n = 0; const said = []; const acc = accountsOrWords(() => { n += 1; if (n === 1) throw Object.assign(new Error('no'), { code: 'EACCES', syscall: 'scandir' }); return e.open(options); }, { dir: 'the made-up folder', log: (x) => said.push(x) }); assert.equal(said.length, 1); return acc; }

test('ACS-T47 §1 no sign-in starts for a hidden or an unknown name: no folder, no question, no change', async (t) => {
  const e = await hidden(t); const before = e.everything();
  await assert.rejects(e.acc.startLogin('old'), says(/a, b/)); assert.equal(await codeOf(() => e.acc.startLogin('brand-new')), 'not_listed'); assert.equal(await codeOf(() => e.acc.startLogin('no/name')), 'bad_name');
  assert.deepEqual([e.logins(), e.profile.asked, e.everything() === before], [[], [], true]); const { id } = await e.acc.startLogin('b'); e.acc.cancelLogin(id);
});

test('ACS-T47 §2 Use of a hidden name: refused by the route, and only after the owner check', async (t) => {
  const e = await hidden(t); const before = e.everything(); await assert.rejects(post(e.acc, '/api/accounts/old/use'), says(/a, b/));
  assert.equal(await codeOf(() => post(e.acc, '/api/accounts/old/use', { isOwner: false })), 'owner_only'); assert.equal(e.everything(), before); assert.deepEqual(e.profile.asked, [], 'nobody was asked');
  assert.equal((await post(e.acc, '/api/accounts/b/use')).body.verified, true); const free = await hidden(t, { only: null }); assert.equal((await post(free.acc, '/api/accounts/old/use')).body.verified, true, 'no list: as before');
});

test('ACS-T47 §2 the real server: 409 not_listed for Use and for a sign-in, with words and a fix', async (t) => {
  const e = await hidden(t); const server = createDeskServer(openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} }), { accounts: e.acc });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); const before = e.everything();
  const go = async (path, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
  for (const [path, body] of [['/api/accounts/old/use', {}], ['/api/accounts/login', { name: 'old' }]]) { const [status, a] = await go(path, body); assert.deepEqual([status, a.error], [409, 'not_listed'], path); assert.match(a.reason, /accounts\.only/); }
  assert.equal(e.everything(), before);
});

test('ACS-T47 §3 the calls below the doors refuse nothing: a handover can go back to a hidden name', async (t) => {
  for (const call of ['use', 'useVerified']) { const e = await hidden(t); await e.acc[call]('old'); assert.deepEqual([tokenIn(e.live), e.current()], ['tok-c-kept', 'old'], call); assert.equal(e.acc.liveIs('old'), true); assert.equal((await e.acc.probeSlot('old')).verified, true); assert.equal((await e.acc.saveLive({ expect: 'old' })).slot, 'old'); await e.acc.markLive('old'); assert.equal(e.current(), 'old'); }
});

test('ACS-T47 §4 Limits offers the listed names, and says who is live also when that name is hidden', async (t) => {
  const e = await hidden(t); await e.acc.use('old'); const dir = join(e.dir, 'stops'); mkdirSync(dir);
  const limits = createLimits({ dir, accounts: e.acc, exec: async () => ({ code: 1, stdout: '', stderr: '' }), env: {} }); const r = await limits.route({ method: 'GET', path: '/api/limits', who: 'owner1', isOwner: true, publicMode: true, fromOwnPage: true, readBody: async () => ({}) });
  assert.deepEqual([r.body.slots, r.body.current], [['a', 'b'], 'old']);
  const rec = { state: 'told', gate: {} }; const ask = (slot) => gateCheck(rec, { door: 'desk', slot, now: Date.now(), slots: r.body.slots, current: r.body.current, env: {} }); assert.deepEqual([ask('old').code, ask('b').ok], ['unknown_slot', true]);
});

async function run(t, e, accounts = e.acc) {
  const seen = []; const p = parts(tempDir(t), { over: { accounts, snapshot: { take: async () => snapshotOf([sessionRow('one', 1)]), checks: (x) => { seen.push(x.accounts?.slots); return structuredClone(PASS); }, manifest: async () => ({ files: {} }), page: (s) => `# ${s.name}\n` } } });
  const x = await engine(p.opts); t.after(() => x.end()); return { x, p, seen };
}
test('ACS-T47 §5 no handover starts from or to a hidden name: no run is written', async (t) => {
  const e = await hidden(t); for (const accounts of [e.acc, late(e)]) for (const ask of [{ from: 'old', to: 'b' }, { from: 'a', to: 'old' }]) {
    const { x, p } = await run(t, e, accounts); assert.throws(() => x.begin({ ...ASK, ...ask }), says(/a, b/)); assert.deepEqual([x.history(), existsSync(p.runsDir) ? readdirSync(p.runsDir) : []], [[], []]);
  }
  const { x } = await run(t, e); assert.throws(() => x.begin({ ...ASK, from: 'no name', to: 'old' }), { code: 'bad_request' }); assert.equal(x.begin({ ...ASK, from: 'a', to: 'b' }).from, 'a');
});
test('ACS-T47 §5 a run back to a hidden name begins, and its checks see that name; with no list all is as before', async (t) => {
  const e = await hidden(t); const { x, seen } = await run(t, e); const r = x.begin({ ...ASK, from: 'b', to: 'old', backOf: 'H-20261229-090000-abcd' }); await x.run(r.id); assert.ok(seen.length > 0); for (const s of seen) assert.deepEqual(s, ['a', 'b', 'old']);
  assert.deepEqual((await x.choices()).slots, ['a', 'b'], 'the form offers the listed ones'); const free = await run(t, e, e.open({ only: null })); assert.equal(free.x.begin({ ...ASK, from: 'old', to: 'a' }).from, 'old');
});
test('ACS-T47 §5 the shell says the refusal, and no run is written', async (t) => {
  const b = cliBox(t); Object.assign(b.env, guardEnv({ ...b.env, TMPDIR: b.top })); rmSync(join(b.home, '.claude', '.credentials.json')); // nobody is signed in there
  const file = join(b.deskHome, 'config.json'); writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), accounts: { only: ['alpha', 'beta'] } })); for (const f of ['json', 'meta']) writeFileSync(join(b.slots, `old.${f}`), f === 'meta' ? '{"ids":["u:made-up"]}' : readFileSync(join(b.slots, 'beta.json')));
  const r = await b.cli('start', '--from', 'old', '--to', 'alpha', '--flow-after', 'advanced3', '--dry-run'); assert.notEqual(r.code, 0); assert.match(r.out + r.err, /old is not one of the accounts of this desk; nothing was changed/); assert.match(r.out + r.err, /alpha, beta/); assert.deepEqual(existsSync(b.runsDir) ? readdirSync(b.runsDir) : [], []);
});

test('ACS-T47 §6 a desk that started with an unreadable accounts folder: the doors hold when the folder is right', async (t) => {
  const e = await hidden(t); const before = e.everything(); const acc = late(e); assert.deepEqual(e.shown(acc), ['a', 'b']);
  await assert.rejects(post(acc, '/api/accounts/old/use'), says(/a, b/)); await assert.rejects(acc.startLogin('old'), says(/a, b/)); assert.equal(e.everything(), before); assert.equal((await post(acc, '/api/accounts/b/use')).body.verified, true);
  assert.deepEqual((await accountsRoute({ method: 'GET', path: '/api/accounts/live', isOwner: true, accounts: acc })).body.hidden, ['old']); const none = late(e, { only: null }); assert.equal((await post(none, '/api/accounts/old/use')).body.verified, true, 'no list: nothing is refused');
});

const CONFIG = { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
async function serve(t, more) {
  const server = createDeskServer(openStore(':memory:', CONFIG), more); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return async (method, path, { who = 'owner1', body } = {}) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-desk-user': who }, ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}) }); return { status: r.status, text: await r.text() }; };
}
test('ACS-T47 §7 no second copy of Use and of the code step in server.mjs; both answer through the one route', async (t) => {
  const text = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'); assert.deepEqual(['accounts.finishLogin(', 'accounts.use(', 'accounts.useVerified('].filter((x) => text.includes(x)), []);
  const did = []; const note = (name) => async (...a) => { did.push([name, ...a]); return { name: 'a' }; }; const accounts = { list: () => [], liveNow: async () => ({}), loginIsLive: () => false, use: note('use'), useVerified: note('useVerified'), finishLogin: note('finishLogin'), startLogin: note('startLogin') }; const go = await serve(t, { accounts });
  const id = '00000000-0000-4000-8000-000000000001'; assert.equal((await go('POST', '/api/accounts/a/use')).status, 200); assert.equal((await go('POST', `/api/accounts/login/${id}/code`, { body: { code: 'x', useNow: true, replace: true } })).status, 200);
  assert.deepEqual(did.map(([n]) => n), ['useVerified', 'finishLogin']); assert.equal(did[0][2].listed, true); assert.deepEqual([did[1][1], did[1][2], did[1][3].useNow, did[1][3].replace, typeof did[1][3].guard, typeof did[1][3].canUse], [id, 'x', true, true, 'function', 'function']);
  assert.equal((await go('POST', '/api/accounts/login', { body: { name: 'a' } })).status, 200); assert.deepEqual(did.at(-1).slice(0, 2), ['startLogin', 'a']); for (const [m, p] of [['POST', '/api/accounts/a/other'], ['GET', '/api/accounts/a/use'], ['POST', '/api/accounts/login/x/code']]) assert.equal((await go(m, p)).status, 404, `${m} ${p}`);
  for (const p of ['/api/accounts/a/use', `/api/accounts/login/${id}/code`, '/api/accounts/login']) assert.match((await go('POST', p, { who: 'viewer1' })).text, /owner_only/, p); assert.equal(did.length, 3);
});
test('ACS-T47 §8 a hidden account is live: its name is in no answer that a view user can get', async (t) => {
  const e = await pair(t); e.stranger('quietname', 'c'); await e.acc.use('quietname'); const dir = join(e.dir, 'stops8'); mkdirSync(dir); const limits = createLimits({ dir, accounts: e.acc, exec: async () => ({ code: 1, stdout: '', stderr: '' }), env: {} }); const go = await serve(t, { accounts: e.acc, limits });
  for (const path of ['/api/accounts', '/api/accounts/live', '/api/accounts/live?fresh=1', '/api/accounts/sessions', '/api/limits', '/api/board', '/api/handover']) { const r = await go('GET', path, { who: 'viewer1' }); assert.equal(r.text.includes('quietname'), false, `${path}: ${r.text.slice(0, 300)}`); }
  assert.match((await go('GET', '/api/accounts/live')).text, /quietname/, 'an owner reads it'); e.putLive('{}'); e.mark('quietname\n'); assert.equal((await go('GET', '/api/accounts/live?fresh=1', { who: 'viewer1' })).text.includes('quietname'), false, 'only the mark says it');
});
