// CON-T10 (T-0425, [sev: critical]): "Take the maximum security route." (owner) A secret is nowhere in clear: not in a file, a table, a log line or an answer.
// s1 set by the route, used, changed, removed: no marker in any file under the data and key folders, in any table, log or answer
// s2 the file does not show how long a secret is · s3 the modes of the file, and nothing is made before the first change
// s4 the token in use: one gh call in the folder of its repo, and no other child
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openPasscodes } from '../src/auth.mjs';
import { openConnectors, secretRun } from '../src/connectors.mjs';
import { openConnectorsDoor } from '../src/connectors-api.mjs';

const PASS = 'a long passcode 1', ORIGIN = 'http://127.0.0.1:4999';
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const shapes = (v) => { const b = Buffer.from(v); return [v, b.toString('base64').replace(/=+$/, ''), b.toString('base64url'), b.toString('hex')].flatMap((x) => [x, x.toLowerCase(), x.toUpperCase()]); };
function rig() {
  const top = mkdtempSync(join(tmpdir(), 'con10-')), dataDir = join(top, 'data'), keyDir = join(top, 'keys'), root = join(top, 'repo'), home = join(top, 'home'); for (const d of [dataDir, root, home]) mkdirSync(d, { mode: 0o700 });
  const config = { users: ['owner'], owners: ['owner'] }, log = [], answers = [], passcodes = openPasscodes(join(dataDir, 'passcodes.json')); passcodes.set('owner', PASS);
  const connectors = openConnectors({ dataDir, keyDir, root, home, log: (m) => log.push(m) });
  let ahead = 0; let child = async () => { throw Object.assign(new Error('no'), { code: 4, stderr: 'gh auth login' }); }; const door = openConnectorsDoor({ connectors, config, passcodes, dbFile: join(dataDir, 'desk.sqlite'), dataDir, root, home, run: (...a) => child(...a), now: () => Date.now() + ahead, log: (m) => log.push(m) });
  const headers = { 'content-type': 'application/json', origin: ORIGIN, host: '127.0.0.1:4999' }, req = { headers, socket: { remoteAddress: '127.0.0.1' } };
  const call = async (method, path, body) => { const r = await door.route({ method, path, who: 'owner', isOwner: true, publicMode: false, here: () => true, req, readBody: async () => structuredClone(body) }); answers.push(r); return r; };
  return { top, dataDir, keyDir, connectors, call, log, answers, door, child: (f) => { child = f; }, tick: (ms) => { ahead += ms; } };
}

test('s1 no marker at rest, in a table, in the log or in an answer', async () => {
  const x = rig(), marker = 'MARKER-Zq7w-0123456789-value', second = 'SECOND-Xy9k-abcdefghij-value';
  const made = await x.call('POST', '/api/connectors', { connector: { kind: 'github', name: 'someone', login: 'someone' }, passcode: PASS }); assert.equal(made.status, 200); const { id } = made.body.connectors[0];
  const look = () => {
    const files = walk(x.top); assert.ok(files.some((f) => f.endsWith('connectors.json')));
    const texts = files.map((f) => readFileSync(f, 'latin1')), db = new DatabaseSync(join(x.dataDir, 'desk.sqlite'));
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) texts.push(JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all())); db.close();
    texts.push(x.log.join('\n'), JSON.stringify(x.answers)); for (const m of [marker, second]) for (const s of shapes(m)) assert.ok(!texts.some((t) => t.includes(s)), 'a marker is in clear');
  };
  const set = (value) => x.call('POST', '/api/connectors/secret', { id, field: 'token', value, passcode: PASS });
  assert.deepEqual(await set(marker), { status: 200, body: { id, field: 'token', state: 'set' } }); look();
  assert.equal(x.connectors.secrets.withSecret(id, 'token', (v) => v), marker, 'it opens for the one who may use it');
  x.child(async (file, args, { env }) => { if (!env.GH_TOKEN) throw Object.assign(new Error('x'), { code: 4, stderr: '' }); throw Object.assign(new Error(`bad ${env.GH_TOKEN}`), { stderr: env.GH_TOKEN, cmd: env.GH_TOKEN }); });
  const t = await x.call('POST', '/api/connectors/test', { id }); assert.equal(t.body.test.ok, false); look();
  assert.equal((await set(second)).status, 200); look(); assert.equal((await x.call('GET', '/api/connectors')).body.connectors[0].secrets.token, 'set');
  assert.equal((await x.call('POST', '/api/connectors/secret', { id, field: 'token', remove: true, passcode: PASS })).body.state, 'not set'); look(); assert.ok(!readFileSync(x.connectors.file, 'utf8').includes('v1.'));
  assert.deepEqual(x.door.audit.last().map((r) => r.action).reverse(), ['add', 'secret_set', 'secret_changed', 'secret_removed']);
});

test('s2 secrets of 1, 20 and 250 bytes leave texts of one length', async () => {
  const x = rig(), { id } = x.connectors.add({ kind: 'github', name: 'a', login: 'a' }), sizes = [1, 20, 250].map((n) => { x.connectors.secrets.set(id, 'token', 'x'.repeat(n)); return JSON.parse(readFileSync(x.connectors.file, 'utf8')).connectors[0].secrets.token.sealed.length; });
  assert.equal(new Set(sizes).size, 1); x.connectors.secrets.set(id, 'token', 'y'.repeat(4096)); assert.equal(x.connectors.secrets.withSecret(id, 'token', (v) => v.length), 4096);
  for (const v of ['', 'y'.repeat(4097), 'a\0b', 5, null]) assert.throws(() => x.connectors.secrets.set(id, 'token', v), { code: 'bad_secret' });
});

test('s3 no file before the first change, then 0600', () => {
  const x = rig(); x.connectors.view({}); x.door.audit.last(); assert.deepEqual(readdirSync(x.dataDir), ['passcodes.json']); assert.ok(!existsSync(x.keyDir));
  const { id } = x.connectors.add({ kind: 'github', name: 'a', login: 'a' }); assert.ok(!existsSync(x.keyDir), 'no key before the first secret'); x.connectors.secrets.set(id, 'token', 'v'); assert.equal(statSync(x.connectors.file).mode & 0o777, 0o600);
});

test('s4 the token reaches the gh call of its repo and no other child, and a child that shouts it says nothing', async () => {
  const x = rig(), marker = 'MARKER-Zq7w->>>???~~~-value', gh = '/usr/bin/gh', calls = []; x.connectors.add({ kind: 'repo', name: 'my-app', path: '~/my-app', github: 'someone/my-app' }); x.connectors.add({ kind: 'repo', name: 'other', path: '/other' }); const { id } = x.connectors.add({ kind: 'github', name: 'someone', login: 'someone' }); x.connectors.secrets.set(id, 'token', marker);
  let out = async () => 'fine'; const run = secretRun(async (file, args, o) => { calls.push({ file, args, env: o.env }); return out(o); }, { secrets: x.connectors.secrets, tokenFor: x.connectors.tokenFor, gh }), here = { cwd: join(x.top, 'home', 'my-app'), env: { PATH: '/bin' } };
  await run(gh, ['api', 'x'], here); assert.equal(calls.at(-1).env.GH_TOKEN, undefined, 'not before a test said that gh has no sign-in of its own');
  x.child(async () => 'someone\n'); assert.equal((await x.call('POST', '/api/connectors/test', { id })).body.test.ok, true); await run(gh, ['api', 'x'], here); assert.equal(calls.at(-1).env.GH_TOKEN, undefined, 'gh works alone: the token stays at home'); x.tick(6000);
  x.child(async (file, args, { env }) => { if (!env.GH_TOKEN) throw Object.assign(new Error('x'), { code: 4, stderr: '' }); return 'Someone\n'; }); assert.equal((await x.call('POST', '/api/connectors/test', { id })).body.test.why, 'works');
  assert.equal(await run(gh, ['api', 'x'], here), 'fine'); assert.equal(calls.at(-1).env.GH_TOKEN, marker); assert.deepEqual(here.env, { PATH: '/bin' }, 'the environment of the reader stays clean');
  for (const [file, o] of [['git', here], ['ssh', here], ['gh', here], [gh, { ...here, cwd: '/other' }], [gh, { env: here.env }]]) { await run(file, ['x'], o); assert.equal(calls.at(-1).env.GH_TOKEN, undefined, `${file} ${o.cwd}`); } assert.ok(!JSON.stringify(calls.map((c) => c.args)).includes(marker));
  for (const text of [marker, Buffer.from(marker).toString('base64'), Buffer.from(marker).toString('base64url'), Buffer.from(marker).toString('hex').toUpperCase()]) { out = async () => `a ${text} b`; await assert.rejects(run(gh, [], here), (e) => e.message === 'failed' && e.stderr === ''); }
  out = async (o) => { throw Object.assign(new Error(o.env.GH_TOKEN), { stderr: o.env.GH_TOKEN, stdout: o.env.GH_TOKEN, cmd: o.env.GH_TOKEN, code: 1, killed: false }); }; await assert.rejects(run(gh, [], here), (e) => e.code === 1 && !JSON.stringify([e, e.message, e.stack, Object.getOwnPropertyNames(e).map((k) => String(e[k]))]).includes(marker));
});
