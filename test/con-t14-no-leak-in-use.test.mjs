// CON-T14 [sev:critical] Dev Desk T-0425: while a secret is used, it leaves only the one place that needs it.
// Owner words (lead, 1 Jan 2027, verbatim): "Given only to the local process that needs it, never on a command line, never in a log, an error,
// a process list, a ticket or an audit row."
// §1 the marker is in no argument of any child; only a gh child holds it, in GH_TOKEN, and its environment is the closed list plus that one name
// §2 a fake gh that prints the marker (stdout, exit 0), its base64 or hex, prints it on stderr and exits 1, or prints its whole environment: nothing the desk
//    answers, logs, saves (files, tables, tickets, audit) holds the marker, its base64, base64url or hex
// §3 a token is given to gh only when the last test said gh has no sign-in of its own (usesToken); gh that works alone never gets it
// §4 git and ssh children never get the token; a fetch that throws an error naming the URL leaks nothing (console.log, warn and error captured)
// Red first: no route (404), so each test fails on the add; §4 fails on the missing src/connector-tests.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startConnectorDesk, gitFolder, marker, holds, leaksIn, sqliteText, auditRows } from './fixtures/connectors-desk.mjs';

const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CLOSED = new Set(['PATH', 'HOME', 'LANG', 'LC_ALL', 'GIT_OPTIONAL_LOCKS', 'GIT_TERMINAL_PROMPT', 'GIT_SSH_COMMAND', 'GH_PROMPT_DISABLED', 'GH_NO_UPDATE_NOTIFIER', 'NO_COLOR', 'GH_TOKEN', 'GH_CONFIG_DIR']);
const ANSWERS = ['/api/board', '/api/branches', '/api/ci', '/api/connectors', '/api/system', '/api/flow', '/api/chainflow', '/api/accounts'];

// a desk with my-app (github someone/my-app), a GitHub connector with a token, gh that is signed out without it
async function setup(t, ghMode = 'signedout') {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const m = marker();
  const dir = await gitFolder(join(d.home, 'my-app')); d.fake.mode('gh', ghMode);
  const g = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(g.status, 200, `add: ${g.status} ${g.text.slice(0, 100)}`); const gid = g.json.connectors[0].id;
  assert.equal((await d.secret(gid, 'token', m)).status, 200);
  const first = await d.test(gid); assert.equal(first.status, 200); const r = await d.add({ kind: 'repo', name: 'my-app', path: dir, github: 'someone/my-app', private: false }); assert.equal(r.status, 200);
  return { d, m, dir, gid };
}
const reads = async (d, dir) => { const end = Date.now() + 20000; while (Date.now() < end) { await d.get('/api/branches'); if (d.fake.calls().some((c) => c.tool === 'gh' && c.cwd === dir)) return true; await later(500); } return false; };
async function everything(d, m) {
  const found = [];
  for (const p of ANSWERS) { const r = await d.get(p); if (holds(r.text, m)) found.push(`answer ${p}`); }
  if (holds(d.out(), m)) found.push('the log of the desk');
  for (const [k, v] of Object.entries(d.files())) if (holds(v, m)) found.push(`file ${k}`);
  if (holds(await sqliteText(d.board), m)) found.push('a table'); const rows = await auditRows(d.board); if (rows && holds(JSON.stringify(rows), m)) found.push('an audit row');
  return found;
}

test('CON-T14 §1: no argument holds the marker; only gh holds it, in GH_TOKEN, with the closed environment', async (t) => {
  const { d, m, dir } = await setup(t); assert.ok(await reads(d, dir), 'the Branches reader asked gh in the folder of the repo');
  const calls = d.fake.calls(); assert.ok(calls.length > 0);
  for (const c of calls) { assert.ok(!c.args.some((a) => holds(a, m)), `${c.tool} ${c.args.join(' ')}: an argument holds the marker`); if (c.tool !== 'gh') assert.ok(!Object.values(c.env).some((v) => holds(String(v), m)), `${c.tool} got the marker in its environment`); }
  const gh = calls.filter((c) => c.tool === 'gh' && c.env.GH_TOKEN === m); assert.ok(gh.length >= 1, 'a gh child got the token'); assert.ok(gh.some((c) => c.cwd === dir) || gh.some((c) => c.args[0] === 'api'));
  for (const c of gh) for (const k of Object.keys(c.env)) assert.ok(CLOSED.has(k), `the gh child has the name ${k}, which is not in the closed list`);
  for (const c of calls.filter((x) => x.tool === 'gh' && x.cwd === dir)) assert.equal(c.env.GH_TOKEN, m, 'every gh call of that repo folder carries the token');
  assert.deepEqual(await everything(d, m), []);
});

for (const [mode, what] of [['echo-out', 'the marker on stdout (exit 0)'], ['echo-b64', 'its base64 on stdout'], ['echo-hex', 'its hex on stdout'], ['echo-err', 'the marker on stderr (exit 1)'], ['print-env', 'its whole environment']]) {
  test(`CON-T14 §2: a gh that prints ${what}: the marker goes nowhere`, async (t) => {
    const { d, m, dir } = await setup(t); d.fake.mode('gh', mode); assert.ok(await reads(d, dir)); await later(3500);
    await later(5200); const g = (await d.list()).json.connectors.find((c) => c.kind === 'github'); const tr = await d.test(g.id); assert.equal(tr.status, 200); assert.ok(!holds(tr.text, m), 'the answer of Test holds the marker');
    const found = await everything(d, m); assert.deepEqual(found, [], `the marker is in: ${found.join(', ')}`);
    const t2 = await d.post('/api/tickets', { name: 'probe', ownerWords: 'probe', repo: 'my-app' }); assert.ok(!holds(t2.text, m)); assert.ok(!holds((await d.get('/api/board')).text, m), 'no ticket holds it');
  });
}

test('CON-T14 §3: gh that works alone never gets the token', async (t) => {
  const { d, m, dir } = await setup(t, 'ok'); assert.ok(await reads(d, dir)); await later(2500);
  const used = d.fake.calls().filter((c) => c.tool === 'gh' && c.env.GH_TOKEN !== undefined); assert.equal(used.length, 0, 'the last test said usesToken false: the token stays at home');
  const g = (await d.list()).json.connectors.find((c) => c.kind === 'github'); assert.notEqual(g.test?.usesToken, true); assert.deepEqual(await everything(d, m), []);
});

test('CON-T14 §4: a fetch that throws an error naming the URL: no answer, no console line, no row holds it', async (t) => {
  const mod = await import('../src/connector-tests.mjs').catch((e) => { throw new Error(`src/connector-tests.mjs must exist and load: ${e.message}`); });
  const m = marker(); const url = `https://hooks.example.com/${m}`; const seen = [];
  for (const k of ['log', 'warn', 'error', 'info', 'debug']) t.mock.method(console, k, (...a) => seen.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')));
  const secrets = { withSecret: async (_i, _f, use) => use(url), state: () => 'set' };
  const boom = async (u) => { throw Object.assign(new Error(`connect ECONNREFUSED ${u}`), { cause: new Error(`request to ${u} failed`), url: u }); };
  const r = await mod.testConnector({ id: 'c_000000000009', kind: 'notify', name: 'phone' }, { run: async () => '', fetch: boom, secrets, home: '/home/someone', now: Date.now });
  assert.equal(r.ok, false); assert.equal(r.why, 'no answer'); assert.ok(!holds(JSON.stringify(r), m), 'the result holds the marker'); assert.deepEqual(seen.filter((l) => holds(l, m)), [], 'a console line holds the marker');
  const r2 = await mod.testConnector({ id: 'c_000000000009', kind: 'notify', name: 'phone' }, { run: async () => '', fetch: async () => { throw Object.assign(new Error('x'), { code: 'CERT', message: `bad cert for ${url}` }); }, secrets, home: '/home/someone', now: Date.now });
  assert.ok(!holds(JSON.stringify(r2), m)); assert.deepEqual(seen.filter((l) => holds(l, m)), []);
});
