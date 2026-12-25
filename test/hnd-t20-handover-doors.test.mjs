// HND-T20 [sev:high] Dev Desk T-0247: the doors of the handover page: who may look, what one press starts, and what is not there.
// Owner words (2026-12-24, verbatim): "I want it to be a better process where we can initiate it either via dev desk or otherwise. Think about it very carefully and structure it well."
// HND-T20 s1 an owner reads the list and one run. s2 a person who is no owner, an agent and a nobody read and start nothing.
// HND-T20 s3 the public listener: 404 for a signed-in owner too, whatever it was given. s3 a request that came through a tunnel is closed as well, and the board names the page to an owner here only. s4 handover off: no rows, no fault.
// HND-T20 s5 Dry run: begin, then launch, always dry, started by the caller; the body cannot ask for a real run.
// HND-T20 s6 a second press while one runs starts nothing, also at the same moment. s7 a run whose engine stopped does not block the next.
// HND-T20 s7 the same with the real engine: the second press comes before the first sign of life. s11 the real desk as a process, off and on.
// HND-T20 s8 no route sends, exits, switches or goes on without the passcode (Δ 2026-12-25, T-0247 part 5: the orders of a real run are there now; HND-T56 holds them). s9 a refusal has its words and its fix; an unknown run is a 404. s10 a page of another address starts nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { createDeskServer } from '../src/server.mjs';
import { refuse, ROUTES } from '../src/handover-contract.mjs';
import { ASK, cliBox, engine, parts, tempDir, until } from './hnd-engine-box.mjs';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { readFileSync, writeFileSync } from 'node:fs';
import { CARD, CHOICES, DEAD, fakeEngine, FAILED, PASSED, RUN1, RUN2, RUNNING } from './fixtures/handover-desk.mjs';

const CONFIG = { users: ['owner1', 'guest1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
const BODY = { from: 'harbour', to: 'meadow', flowAfter: 'advanced' };
async function desk(t, handover, more = {}) {
  const server = createDeskServer(openStore(':memory:', CONFIG), { handover, ...more }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${server.address().port}`;
  return async (method, path, { who = 'owner1', body, headers = {} } = {}) => { const r = await fetch(base + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(who ? { 'x-desk-user': who } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, text, json, headers: r.headers }; };
}
const started = (e) => e.did('begin', 'launch', 'run').length;

test('HND-T20 s1 an owner reads the runs, the last one, the card and the choices; and one run by its id', async (t) => {
  const go = await desk(t, fakeEngine({ views: [FAILED(), PASSED()] })); const a = await go('GET', ROUTES.list); assert.equal(a.status, 200);
  assert.deepEqual(a.json.runs.map((r) => [r.id, r.result]), [[RUN2, 'FAIL'], [RUN1, 'PASS']]); assert.equal(a.json.last.run.id, RUN2); assert.deepEqual(a.json.last.checks.map((c) => c.code), ['ok', 'two_claudes', 'typer_unheld', 'proof_running']); assert.equal(a.json.card, CARD); assert.deepEqual(a.json.choices, CHOICES);
  const b = await go('GET', `${ROUTES.list}/${RUN1}`); assert.equal(b.status, 200); assert.equal(b.json.run.id, RUN1); assert.deepEqual(b.json.sessions.map((s) => s.name), ['crane', 'quay']); assert.equal(b.json.phases.length, 7); assert.equal(b.json.card, CARD);
});
test('HND-T20 s1 a desk with no run yet answers, with nothing in it', async (t) => { const a = await (await desk(t, fakeEngine({ views: [] })))('GET', ROUTES.list); assert.equal(a.status, 200); assert.deepEqual([a.json.runs, a.json.last, a.json.card], [[], null, null]); assert.deepEqual(a.json.choices, CHOICES); });

test('HND-T20 s2 who is not an owner reads and starts nothing', async (t) => {
  for (const who of ['guest1', 'agent1', 'stranger', '']) for (const [method, path, body] of [['GET', ROUTES.list], ['GET', `${ROUTES.list}/${RUN1}`], ['POST', ROUTES.dryRun, BODY]]) { const e = fakeEngine(); const r = await (await desk(t, e))(method, path, { who, body }); assert.equal(r.status, 403, `${who || 'nobody'} ${method} ${path}`); assert.ok(!/crane|harbour|H-2026/.test(r.text), 'no word of a run'); assert.deepEqual(e.calls, [], 'the engine is not asked'); }
});

test('HND-T20 s3 the public listener says 404, to a signed-in owner too', async (t) => {
  const passcodes = openPasscodes(join(tempDir(t), 'passcodes.json')); passcodes.set('owner1', 'a made-up passcode 1234'); const e = fakeEngine(); const go = await desk(t, e, { publicMode: true, passcodes });
  assert.equal((await go('GET', ROUTES.list)).status, 401, 'not signed in'); const cookie = (await go('POST', '/login', { body: { user: 'owner1', passcode: 'a made-up passcode 1234' } })).headers.get('set-cookie').split(';')[0]; assert.equal((await go('GET', '/api/board', { headers: { cookie } })).status, 200, 'the sign-in holds');
  for (const [method, path, body] of [['GET', ROUTES.list], ['GET', `${ROUTES.list}/${RUN1}`], ['POST', ROUTES.dryRun, BODY]]) { const r = await go(method, path, { headers: { cookie }, body }); assert.equal(r.status, 404, `${method} ${path}`); assert.ok(!/crane|harbour|H-2026/.test(r.text)); } assert.deepEqual(e.calls, []);
});

test('HND-T20 s3 the board says "handover" to an owner at the local address only, and never gives the config; a relayed request is closed', async (t) => {
  const config = { ...CONFIG, handover: { enabled: true, runsDir: '/made/up/handover', parkLast: ['crane'] } }; const serve = async (o) => { const s = createDeskServer(openStore(':memory:', config), { handover: fakeEngine(), ...o }); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}`; }; const here = await serve({}); const TUNNEL = { 'cf-connecting-ip': '203.0.113.9' };
  const board = async (base, headers) => { const r = await fetch(`${base}/api/board`, { headers }); const text = await r.text(); assert.equal(r.status, 200, text); assert.ok(!/made.up.handover|crane/.test(text), 'folders and names stay here'); return JSON.parse(text).handover; };
  assert.deepEqual(await board(here, { 'x-desk-user': 'owner1' }), { on: true }); assert.equal(await board(here, { 'x-desk-user': 'guest1' }), undefined); assert.equal(await board(here, { 'x-desk-user': 'owner1', ...TUNNEL }), undefined, 'through a tunnel'); assert.equal((await fetch(here + ROUTES.list, { headers: { 'x-desk-user': 'owner1', ...TUNNEL } })).status, 404);
  const passcodes = openPasscodes(join(tempDir(t), 'passcodes.json')); passcodes.set('owner1', 'a made-up passcode 1234'); const out = await serve({ publicMode: true, passcodes }); const cookie = (await fetch(`${out}/login`, { method: 'POST', body: JSON.stringify({ user: 'owner1', passcode: 'a made-up passcode 1234' }) })).headers.get('set-cookie').split(';')[0]; assert.equal(await board(out, { cookie }), undefined, 'the public listener');
});
test('HND-T20 s4 handover off: no rows and no fault, for an owner', async (t) => { const go = await desk(t, null); const a = await go('GET', ROUTES.list); assert.ok(a.status < 500, String(a.status)); assert.equal((a.json.runs ?? []).length, 0); const p = await go('POST', ROUTES.dryRun, { body: BODY }); assert.ok(p.status >= 400 && p.status < 500, String(p.status)); });

test('HND-T20 s5 Dry run makes the row, starts its engine and answers 202', async (t) => {
  const e = fakeEngine(); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY }); assert.equal(r.status, 202, r.text); assert.deepEqual(e.did('begin').map(([, o]) => o), [{ ...BODY, startedBy: 'owner1', door: 'page', dryRun: true }]); assert.deepEqual(e.did('launch'), [['launch', r.json.id]]); assert.equal(e.did('run').length, 0, 'not inside the desk'); assert.ok(e.calls.findIndex(([n]) => n === 'begin') < e.calls.findIndex(([n]) => n === 'launch')); assert.equal(r.json.kind, 'dry');
});
test('HND-T20 s5 the body cannot ask for a real run, another starter or another door', async (t) => {
  const e = fakeEngine(); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: { ...BODY, dryRun: false, kind: 'real', startedBy: 'guest1', door: 'cli', force: true } }); assert.equal(r.status, 202, r.text); assert.deepEqual(e.did('begin').map(([, o]) => o), [{ ...BODY, startedBy: 'owner1', door: 'page', dryRun: true }]);
});

test('HND-T20 s6 a second press while a dry run is alive starts nothing', async (t) => {
  const e = fakeEngine({ views: [RUNNING(), PASSED()] }); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY }); assert.equal(started(e), 0, 'no begin and no launch'); assert.ok(r.status < 500, r.text); if (r.status >= 400) assert.ok(r.json.message && r.json.reason, 'words and a fix'); else assert.equal(r.json.id, RUNNING().run.id, 'the run that is open');
});
test('HND-T20 s6 five presses at the same moment make one run', async (t) => {
  const e = fakeEngine({ launch: async (id, x) => { await new Promise((r) => setTimeout(r, 30)); return x.views.find((v) => v.run.id === id).run; } }); const go = await desk(t, e); const all = await Promise.all(Array.from({ length: 5 }, () => go('POST', ROUTES.dryRun, { body: BODY }))); assert.equal(e.did('begin').length, 1); assert.equal(e.did('launch').length, 1); assert.ok(all.every((r) => r.status < 500)); assert.ok(all.some((r) => r.status === 202));
});
test('HND-T20 s6 two presses whose bodies come late, together, make one run', async (t) => {
  const e = fakeEngine(); const server = createDeskServer(openStore(':memory:', CONFIG), { handover: e }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); let here = 0; server.on('request', () => { here++; }); const text = JSON.stringify(BODY);
  const two = [0, 1].map(() => { const q = request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: ROUTES.dryRun, headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json', 'content-length': text.length } }); const done = new Promise((r, no) => { q.on('response', (x) => { x.resume(); r(x.statusCode); }); q.on('error', no); }); q.flushHeaders(); return { q, done }; }); await until('both are in', () => here === 2); await new Promise((r) => { setTimeout(r, 50); }); for (const { q } of two) q.end(text);
  assert.deepEqual((await Promise.all(two.map((x) => x.done))).sort(), [202, 409]); assert.equal(e.did('begin').length, 1);
});
test('HND-T20 s7 a run whose engine stopped, or that is over, does not block the next', async (t) => { for (const v of [DEAD(), PASSED(), FAILED()]) { const e = fakeEngine({ views: [v] }); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY }); assert.equal(r.status, 202, `${v.run.state}: ${r.text}`); assert.equal(e.did('begin').length, 1); } });
test('HND-T20 s7 a launch that fails is said, and the next press is not blocked', async (t) => {
  let n = 0; const e = fakeEngine({ launch: async (id, x) => { if (!n++) { x.views[0] = { ...x.views[0], alive: false, run: { ...x.views[0].run, state: 'ABORTED', failed: 'launch_failed', closedAt: '2026-12-24T17:31:00.000Z' } }; throw refuse('launch_failed'); } return x.views[0].run; } }); const go = await desk(t, e);
  const a = await go('POST', ROUTES.dryRun, { body: BODY }); assert.ok(a.status >= 400 && a.status !== 500, String(a.status)); assert.equal(a.json.error, 'launch_failed'); assert.match(a.json.reason, /bin\/handover\.mjs start --dry-run --from <account> --to <account> --flow-after <word>/); assert.equal((await go('POST', ROUTES.dryRun, { body: BODY })).status, 202);
});

test('HND-T20 s8 without a passcode no route sends, exits, switches or goes on', async (t) => {
  const e = fakeEngine(); const go = await desk(t, e); const words = ['start', 'continue', 'back', 'back-out', 'abort', 'pause', 'park', 'exit', 'send', 'switch', 'resume', 'hold', 'session', 'run'];
  for (const [method, path] of [...words.flatMap((w) => [['POST', `${ROUTES.list}/${w}`], ['POST', `${ROUTES.list}/${RUN1}/${w}`]]), ['POST', ROUTES.list], ['POST', `${ROUTES.list}/${RUN1}`], ['PUT', ROUTES.dryRun], ['PATCH', `${ROUTES.list}/${RUN1}`], ['DELETE', `${ROUTES.list}/${RUN1}`]]) { const r = await go(method, path, { body: BODY }); const order = path === `${ROUTES.list}/start` || /\/(?:continue|back|back-out|abort|session)$/.test(path) && path.includes(RUN1); assert.ok(order ? r.status === 401 : [404, 405].includes(r.status), `${method} ${path}: ${r.status}`); }
  await go('GET', ROUTES.dryRun); assert.equal(started(e), 0); assert.deepEqual([...new Set(e.calls.map(([n]) => n))].filter((n) => !['view', 'history', 'card', 'choices', 'doctor'].includes(n)), []);
});

test('HND-T20 s9 a refusal of the engine has its code, its words and its fix', async (t) => {
  for (const [code, vars] of [['same_account'], ['no_account', { names: ['nowhere'] }], ['run_open', { run: RUN1 }]]) { const e = fakeEngine({ begin: () => { throw refuse(code, vars); } }); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY }); assert.ok(r.status >= 400 && r.status < 500, String(r.status)); const want = refuse(code, vars); assert.deepEqual([r.json.error, r.json.message, r.json.reason], [code, want.message, want.reason]); assert.equal(e.did('launch').length, 0); }
});
test('HND-T20 s9 what is missing or wrong in the body is named, and nothing begins', async (t) => { const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end()); const go = await desk(t, e); for (const [body, name] of [[{ ...BODY, to: undefined }, 'to'], [{ ...BODY, from: '../x' }, 'from'], [{ ...BODY, flowAfter: 'warp' }, 'flow'], [{}, 'from'], [null, 'to'], [[], 'to']]) { const r = await go('POST', ROUTES.dryRun, { body }); assert.equal(r.status, 400, r.text); assert.equal(r.json.error, 'bad_request'); assert.match(r.json.message, new RegExp(`: .*\\b${name}`)); assert.ok(r.json.reason); } assert.deepEqual([e.history(), p.launches], [[], []]); });
test('HND-T20 s9 a run that is not there is a 404, and a bad id never reaches the engine', async (t) => { const e = fakeEngine(); const go = await desk(t, e); assert.equal((await go('GET', `${ROUTES.list}/H-20200101-000000-0000`)).status, 404); e.calls.length = 0; for (const id of ['..%2F..%2Fetc', 'H-1', 'x'.repeat(300)]) assert.equal((await go('GET', `${ROUTES.list}/${id}`)).status, 404, id); assert.equal(e.calls.length, 0); });
test('HND-T20 s9 a body that is no object is refused, not a fault', async (t) => { for (const body of [null, [], 'text', 5]) { const e = fakeEngine({ begin: (o) => { if (typeof o.from !== 'string') throw refuse('bad_request', { names: ['from'] }); return RUNNING().run; } }); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body }); assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body)}: ${r.status}`); assert.equal(e.did('launch').length, 0); } });
test('HND-T20 s10 a page of another address starts nothing', async (t) => { const e = fakeEngine(); const r = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY, headers: { origin: 'https://elsewhere.example' } }); assert.equal(r.status, 403); const near = await (await desk(t, e))('POST', ROUTES.dryRun, { body: BODY, headers: { origin: 'http://127.0.0.1:9' } }); assert.equal(near.status, 403, 'another program on this machine is another address too'); assert.equal(started(e), 0); });

test('HND-T20 s7 with the real engine a second press before the first sign of life starts nothing', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end()); const go = await desk(t, e); const body = { from: ASK.from, to: ASK.to, flowAfter: ASK.flowAfter }; const a = await go('POST', ROUTES.dryRun, { body }); assert.equal(a.status, 202, a.text); assert.equal(p.launches.length, 1); const b = await go('POST', ROUTES.dryRun, { body }); assert.equal(b.status, 409); assert.equal(b.json.error, 'run_open'); assert.ok(b.json.reason); assert.equal(p.launches.length, 1, 'no second service'); assert.equal((await go('GET', ROUTES.list)).json.runs.length, 1);
  await e.run(a.json.id); const done = (await go('GET', `${ROUTES.list}/${a.json.id}`)).json; assert.equal(done.run.state, 'CLOSED'); assert.ok(done.card, 'the card is there'); assert.equal((await go('POST', ROUTES.dryRun, { body })).status, 202, 'free again');
});

test('HND-T20 s11 the real desk as a process: off by default, and with it on one press asks for one service', async (t) => {
  const box = cliBox(t); const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); const port = await new Promise((r) => { const n = createServer(); n.listen(0, '127.0.0.1', () => { const { port: free } = n.address(); n.close(() => r(free)); }); }); const base = `http://127.0.0.1:${port}`; const headers = { 'x-desk-user': 'owner', 'content-type': 'application/json' }; assert.equal(example.handover.enabled, false, 'off by default');
  for (const enabled of [false, true]) await t.test(enabled ? 'on' : 'off', async (s) => {
    const config = { ...example, host: '127.0.0.1', port, handover: { ...example.handover, enabled, runsDir: box.runsDir, sumRoots: [], typerFiles: [] } }; delete config.loginCommand; writeFileSync(join(box.deskHome, 'config.json'), JSON.stringify(config)); let err = '';
    const p = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...box.env, DESK_PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe'] }); p.stderr.on('data', (d) => { err += d; }); s.after(async () => { const gone = new Promise((r) => { if (p.exitCode !== null || p.signalCode) r(); else p.once('exit', r); }); p.kill('SIGKILL'); await gone; });
    const board = await until('the desk answers', async () => { assert.equal(p.exitCode, null, `the desk stopped at its start: ${err.slice(-400)}`); try { const r = await fetch(`${base}/api/board`, { headers }); return r.ok && await r.json(); } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; return null; } }, 60_000); const services = () => box.calls().filter((c) => c.cmd === 'systemd-run').length;
    if (!enabled) { assert.equal(board.handover, undefined); assert.equal((await fetch(base + ROUTES.list, { headers })).status, 404); return; }
    assert.deepEqual(board.handover, { on: true }); const list = await (await fetch(base + ROUTES.list, { headers })).json(); assert.deepEqual(list.runs, []); assert.deepEqual(list.choices.slots.sort(), ['alpha', 'beta']); assert.equal(services(), 0, 'looking starts nothing');
    const press = () => fetch(base + ROUTES.dryRun, { method: 'POST', headers, body: JSON.stringify({ from: 'alpha', to: 'beta', flowAfter: 'advanced3' }) }); const first = await press(); assert.equal(first.status, 202, await first.clone().text()); assert.equal((await press()).status, 409); assert.equal(services(), 1); assert.deepEqual(box.calls().filter((c) => c.cmd === 'tmux' && ['send-keys', 'kill-session', 'kill-pane', 'respawn-pane', 'new-session', 'paste-buffer'].includes(c.args[0])), []);
  });
});
test('HND-T20 s10 the page is told of a hidden flag, also beside another problem, and of a stopped Claude in tmux', async (t) => {
  const v = PASSED(); Object.assign(v.sessions[0], { why: 'stale_id', args: [], argsHidden: true }); v.snapshot.strays = [{ pid: 7, parent: 'bash', session: 'susp', stopped: true, line: 'not named in the contract' }];
  const { json } = await (await desk(t, fakeEngine({ views: [v] })))('GET', ROUTES.list); assert.equal(json.last.sessions[0].argsHidden, true); assert.equal(json.last.sessions[0].why, 'stale_id'); assert.deepEqual(json.last.snapshot.strays, [{ pid: 7, parent: 'bash', session: 'susp', stopped: true }]);
});
