// SGN-T7 [sev:critical] The desk command shows its token; desk-signin makes it and never prints it (T-0269).
// Owner words: "both need to have a login detail when logged in then only then the person is allowed to press the prompt"
// §1 desk: the token file gives a Bearer header, x-desk-user stays; no file = as today
// §2 desk: the token goes to this machine only (C7)
// §3 desk: a 401 says how to mend it
// §4 desk-signin token: files, modes, refusals, nothing secret printed
// §5 desk-signin check: counts and yes/no; exit 1 when ON would lock someone out
// §6 desk: a redirect is not followed (rework 1, 11)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPasscodes } from '../src/auth.mjs';
import { openTokens } from '../src/signin-tokens.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = { users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2'], agents: ['agent1', 'agent2'], signIn: { enabled: true } };
const RAW = `dsk_${'Ab3_-'.repeat(8)}xyz`; const OTHER = `dsk_${'Q'.repeat(43)}`;

// A made-up home, so no real config, token or data folder is ever read.
function home(t, config = CONFIG) {
  const dir = mkdtempSync(join(tmpdir(), 'sgn-t7-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const data = join(dir, 'data'); mkdirSync(data); const h = { dir, data, tokens: join(dir, 'tokens'), config: join(dir, 'config.json') };
  writeFileSync(h.config, JSON.stringify(config));
  h.env = { PATH: process.env.PATH, HOME: dir, DESK_CONFIG: h.config, DESK_HOME: data, DESK_TOKEN_DIR: h.tokens };
  h.put = (name, raw, folder = h.tokens) => { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, name), raw); return join(folder, name); };
  return h;
}
const run = (file, args, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', join(ROOT, file), ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c));
  child.on('close', (status) => resolve({ status, out, err }));
});
const signin = (args, h, more = {}) => run('bin/desk-signin.mjs', args, { ...h.env, ...more });
// A stand-in desk that keeps the headers it gets and gives one answer.
async function ear(t, { host = '127.0.0.1', status = 200, body = { tickets: [] } } = {}) {
  const heard = []; const s = createServer((req, res) => { heard.push(req.headers); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); });
  await new Promise((r, no) => { s.once('error', no); s.listen(0, host, r); }); t.after(() => { s.closeAllConnections(); s.close(); });
  return { heard, port: s.address().port };
}
const board = (h, url, more = {}) => run('src/cli.mjs', ['board'], { ...h.env, DESK_URL: url, DESK_USER: 'agent1', ...more });

test('SGN-T7 §1: desk sends the token of DESK_USER, and still its name', async (t) => {
  const h = home(t); const e = await ear(t); h.put('agent1', RAW + '\n'); h.put('agent2', OTHER);
  const r = await board(h, `http://127.0.0.1:${e.port}`);
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual([e.heard[0].authorization, e.heard[0]['x-desk-user']], [`Bearer ${RAW}`, 'agent1']);
  assert.ok(!(r.out + r.err).includes(RAW));
});

test('SGN-T7 §1: a changing call carries the token too', async (t) => {
  const h = home(t); const e = await ear(t); h.put('agent1', RAW);
  await run('src/cli.mjs', ['move', 'T-0001', 'todo'], { ...h.env, DESK_URL: `http://127.0.0.1:${e.port}`, DESK_USER: 'agent1' });
  assert.equal(e.heard[0].authorization, `Bearer ${RAW}`);
});

test('SGN-T7 §1: DESK_TOKEN_FILE wins; with no DESK_TOKEN_DIR the folder is in the home', async (t) => {
  const h = home(t); const e = await ear(t); const url = `http://127.0.0.1:${e.port}`; h.put('agent1', RAW);
  await board(h, url, { DESK_TOKEN_FILE: h.put('one', OTHER, join(h.dir, 'elsewhere')) });
  h.put('agent1', OTHER, join(h.dir, '.config', 'dev-desk', 'tokens')); const { DESK_TOKEN_DIR, ...env } = h.env;
  await run('src/cli.mjs', ['board'], { ...env, DESK_URL: url, DESK_USER: 'agent1' });
  assert.deepEqual(e.heard.map((x) => x.authorization), [`Bearer ${OTHER}`, `Bearer ${OTHER}`]);
});

test('SGN-T7 §1: no token file = the call of today', async (t) => {
  const h = home(t); const e = await ear(t);
  const r = await board(h, `http://127.0.0.1:${e.port}`); const none = await board(h, `http://127.0.0.1:${e.port}`, { DESK_USER: '' });
  assert.deepEqual([r.status, none.status, r.err, JSON.parse(r.out)], [0, 0, '', []]);
  assert.deepEqual(e.heard.map((x) => [x.authorization, x['x-desk-user']]), [[undefined, 'agent1'], [undefined, '']]);
});

test('SGN-T7 §2: localhost gets the token; any other address gets the name only', async (t) => {
  const h = home(t); h.put('agent1', RAW); const file = join(h.tokens, 'agent1');
  const near = await ear(t, { host: 'localhost' }); await board(h, `http://localhost:${near.port}`);
  assert.equal(near.heard[0]?.authorization, `Bearer ${RAW}`, 'localhost');
  // 127.0.0.2 is a real other address that this machine can answer on.
  const far = await ear(t, { host: '127.0.0.2' });
  for (const more of [{}, { DESK_TOKEN_FILE: file }]) await board(h, `http://127.0.0.2:${far.port}`, more);
  await board(h, `http://127.0.0.1@127.0.0.2:${far.port}`); // a name in front of the @ is not the host
  assert.ok(far.heard.length >= 2);
  for (const x of far.heard) assert.deepEqual([x.authorization === `Bearer ${RAW}`, x['x-desk-user']], [false, 'agent1']);
});

test('SGN-T7 §2: the other loopback address, ::1, gets the token', async (t) => {
  const h = home(t); h.put('agent1', RAW); let e; try { e = await ear(t, { host: '::1' }); } catch { return t.skip('no IPv6 on this machine'); }
  await board(h, `http://[::1]:${e.port}`); assert.equal(e.heard[0].authorization, `Bearer ${RAW}`);
});

test('SGN-T7 §3: 401 not_signed_in and bad_token print the way to mend it, not the token', async (t) => {
  const h = home(t); h.put('agent1', RAW);
  for (const error of ['not_signed_in', 'bad_token']) {
    const e = await ear(t, { status: 401, body: { error, message: 'x' } }); const r = await board(h, `http://127.0.0.1:${e.port}`);
    assert.equal(r.status, 1);
    assert.deepEqual(JSON.parse(r.out), { error, message: 'no valid token for agent1: run desk-signin token agent1' });
    assert.ok(!(r.out + r.err).includes(RAW));
  }
  const e = await ear(t, { status: 403, body: { error: 'owner_only', message: 'only an owner' } }); const r = await board(h, `http://127.0.0.1:${e.port}`);
  assert.deepEqual([r.status, JSON.parse(r.out)], [1, { error: 'owner_only', message: 'only an owner' }], 'other refusals as today');
});

test('SGN-T7 §4: desk-signin token saves the token and its hash, prints neither, and the desk command then uses it', async (t) => {
  const h = home(t); const r = await signin(['token', 'agent1'], h);
  assert.equal(r.status, 0, r.err); assert.equal(r.out.trim(), 'saved for agent1');
  const file = join(h.tokens, 'agent1'); const raw = readFileSync(file, 'utf8').trim(); const store = join(h.data, 'agent-tokens.json');
  assert.match(raw, /^dsk_[A-Za-z0-9_-]{43}$/);
  const hash = JSON.parse(readFileSync(store, 'utf8')).agent1;
  for (const secret of [raw, raw.slice(4), hash]) assert.ok(!(r.out + r.err).includes(secret), 'a secret was printed');
  assert.deepEqual([h.tokens, file, store].map((f) => (statSync(f).mode & 0o777).toString(8)), ['700', '600', '600']);
  assert.equal(openTokens(store).check(`Bearer ${raw}`), 'agent1');
  const e = await ear(t); await board(h, `http://127.0.0.1:${e.port}`); assert.equal(e.heard[0].authorization, `Bearer ${raw}`);
});

test('SGN-T7 §4: a second token for the same agent replaces the first', async (t) => {
  const h = home(t); const read = () => readFileSync(join(h.tokens, 'agent1'), 'utf8').trim();
  await signin(['token', 'agent1'], h); const first = read(); const r = await signin(['token', 'agent1'], h); const second = read();
  assert.equal(r.status, 0, r.err); const tokens = openTokens(join(h.data, 'agent-tokens.json'));
  assert.deepEqual([tokens.check(`Bearer ${first}`), tokens.check(`Bearer ${second}`)], [null, 'agent1']);
});

test('SGN-T7 §4: an owner, a person, a stranger, a path and a name that is both get no token', async (t) => {
  const h = home(t, { ...CONFIG, users: [...CONFIG.users, 'both1'], agents: [...CONFIG.agents, 'both1'], owners: [...CONFIG.owners, 'both1'] });
  for (const args of [['token', 'owner1'], ['token', 'viewer1'], ['token', 'stranger1'], ['token', '../agent1'], ['token', 'both1'], ['token', 'constructor'], ['token'], ['other'], []]) {
    const r = await signin(args, h);
    assert.notEqual(r.status, 0, args.join(' ')); assert.ok(r.err.trim() && !/\n\s+at /.test(r.err), `${args.join(' ')}: ${r.err}`);
  }
  assert.deepEqual([existsSync(h.tokens), existsSync(join(h.data, 'agent-tokens.json'))], [false, false]);
});

// A board where the switch-on is safe: both owners have a passcode, both agents a token.
async function ready(t, config) {
  const h = home(t, config); const codes = openPasscodes(join(h.data, 'passcodes.json')); // in the made-up home
  codes.set('owner1', 'made-up-right-words'); codes.set('owner2', 'made-up-other-words');
  for (const a of ['agent1', 'agent2']) assert.equal((await signin(['token', a], h)).status, 0);
  return h;
}

test('SGN-T7 §5: check on a ready board: exit 0, counts, and no secret', async (t) => {
  const h = await ready(t); const r = await signin(['check'], h); const all = r.out + r.err;
  assert.equal(r.status, 0, all); assert.match(r.out, /2 of 2/);
  const secrets = [...Object.values(JSON.parse(readFileSync(join(h.data, 'agent-tokens.json'), 'utf8'))), ...Object.values(JSON.parse(readFileSync(join(h.data, 'passcodes.json'), 'utf8'))).flatMap((x) => x.split(':')), ...['agent1', 'agent2'].map((a) => readFileSync(join(h.tokens, a), 'utf8').trim())];
  assert.equal(secrets.length, 8); for (const s of secrets) assert.ok(!all.includes(s), 'a secret was printed');
});

test('SGN-T7 §5: check exits 1 when switch-on would lock someone out', async (t) => {
  const cases = {
    'no owner has a passcode': (h) => rmSync(join(h.data, 'passcodes.json')),
    'a token file does not match its hash': (h) => writeFileSync(join(h.tokens, 'agent1'), RAW),
    'the token hashes are gone': (h) => rmSync(join(h.data, 'agent-tokens.json')),
    'a name is an agent and an owner': (h) => writeFileSync(h.config, JSON.stringify({ ...CONFIG, owners: ['owner1', 'owner2', 'agent1'] })),
  };
  for (const [say, spoil] of Object.entries(cases)) {
    const h = await ready(t); spoil(h); const r = await signin(['check'], h);
    assert.equal(r.status, 1, `${say}: ${r.out}${r.err}`); assert.ok(r.out.trim() && !/\n\s+at /.test(r.err), `${say}: ${r.err}`);
  }
});

test('SGN-T7 §5: check says the setting, and says it when DESK_SIGNIN=off holds it off', async (t) => {
  const on = await ready(t); const off = await ready(t, { ...CONFIG, signIn: undefined });
  const [a, b, c] = [await signin(['check'], on), await signin(['check'], off), await signin(['check'], on, { DESK_SIGNIN: 'off' })];
  const first = (r) => r.out.split('\n')[0]; // the deploy script reads this line (C6)
  assert.deepEqual([first(a), first(b)], ['sign-in: on', 'sign-in: off']);
  assert.ok(!a.out.includes('DESK_SIGNIN')); assert.match(c.out, /^sign-in is OFF by DESK_SIGNIN$/m); assert.equal(first(c), 'sign-in: off');
});

test('SGN-T7 §5: check counts an owner who is an agent too, names him, and names the view users without a passcode', async (t) => {
  const people = { users: ['owner1', 'viewer1', 'viewer2', 'agent1'], owners: ['owner1'], signIn: { enabled: true } };
  const h = home(t, { ...people, agents: ['agent1', 'owner1'] }); const codes = openPasscodes(join(h.data, 'passcodes.json'));
  codes.set('owner1', 'made-up-right-words'); codes.set('viewer1', 'made-up-other-words'); await signin(['token', 'agent1'], h);
  const both = await signin(['check'], h); const lines = both.out.split('\n');
  for (const line of ['owners with a passcode: 1 of 1', 'names in both agents and owners: owner1', 'view users without a passcode: viewer2']) assert.ok(lines.includes(line), `${line}\n${both.out}`);
  assert.equal(both.status, 1, 'the double entry is still a fault: his token is void');
  writeFileSync(h.config, JSON.stringify({ ...people, agents: ['agent1'] }));
  const once = await signin(['check'], h);
  assert.equal(once.status, 0, `a view user without a passcode stops nothing: ${once.out}`);
  assert.match(once.out, /^names in both agents and owners: none$/m); assert.match(once.out, /^view users without a passcode: viewer2$/m);
  codes.set('viewer2', 'made-up-third-words'); assert.match((await signin(['check'], h)).out, /^view users without a passcode: none$/m);
});

test('SGN-T7 §3: the way to mend it fits the name: a person is sent to the sign-in page', async (t) => {
  const h = home(t, { ...CONFIG, users: [...CONFIG.users, 'both1'], owners: [...CONFIG.owners, 'both1'], agents: [...CONFIG.agents, 'both1'] });
  const e = await ear(t, { status: 401, body: { error: 'not_signed_in', message: 'x' } }); const url = `http://127.0.0.1:${e.port}`; const say = async (who, more) => JSON.parse((await board(h, url, { DESK_USER: who, ...more })).out).message;
  for (const who of ['owner1', 'viewer1', 'both1']) { const m = await say(who); assert.match(m, /\/login/, who); assert.doesNotMatch(m, /desk-signin/, who); }
  const mend = 'no valid token for agent1: run desk-signin token agent1';
  assert.deepEqual([await say('agent1'), await say('agent1', { DESK_CONFIG: join(h.dir, 'gone.json') })], [mend, mend], 'also when no config can be read');
});

test('SGN-T7 §6: a redirect is an error in words; neither token nor name goes to the other address', async (t) => {
  const h = home(t); h.put('agent1', RAW); const far = await ear(t, { host: '127.0.0.2' });
  for (const [status, args] of [[307, ['board']], [302, ['board']], [308, ['move', 'T-0001', 'todo']]]) {
    const near = createServer((q, s) => { s.writeHead(status, { location: `http://127.0.0.2:${far.port}/x` }); s.end(); }); await new Promise((r) => near.listen(0, '127.0.0.1', r)); t.after(() => { near.closeAllConnections(); near.close(); });
    const r = await run('src/cli.mjs', args, { ...h.env, DESK_URL: `http://127.0.0.1:${near.address().port}`, DESK_USER: 'agent1' });
    assert.equal(r.status, 1, `${status}: ${r.out}`); assert.ok(JSON.parse(r.out).error); assert.equal(far.heard.length, 0, `${status} was followed`);
  }
});

test('SGN-T7 §4: hashes that cannot be read: no new token, a word about it, the old token file as it was', async (t) => {
  const h = home(t); const file = h.put('agent1', RAW); mkdirSync(join(h.data, 'agent-tokens.json')); // EISDIR
  const r = await signin(['token', 'agent1'], h);
  assert.notEqual(r.status, 0); assert.ok(r.err.trim() && !/\n\s+at /.test(r.err)); assert.doesNotMatch(r.out, /saved/);
  assert.equal(readFileSync(file, 'utf8'), RAW); assert.deepEqual(readdirSync(h.tokens), ['agent1']); assert.deepEqual(readdirSync(h.data), ['agent-tokens.json']);
});

test('SGN-T7 §5: check names two agents with one token, and two people who differ by case only', async (t) => {
  const h = await ready(t); const store = join(h.data, 'agent-tokens.json'); const good = await signin(['check'], h);
  assert.match(good.out, /^names that share a token: none$/m); assert.match(good.out, /^people who differ by case only: none$/m);
  const hash = JSON.parse(readFileSync(store, 'utf8')).agent1; writeFileSync(store, JSON.stringify({ agent1: hash, agent2: hash })); h.put('agent2', readFileSync(join(h.tokens, 'agent1'), 'utf8'));
  const twice = await signin(['check'], h); assert.equal(twice.status, 1); assert.match(twice.out, /^names that share a token: agent1, agent2$/m); assert.ok(!(twice.out + twice.err).includes(hash));
  writeFileSync(h.config, JSON.stringify({ ...CONFIG, users: [...CONFIG.users, 'Viewer1', 'AGENT1'], agents: [...CONFIG.agents, 'AGENT1'] }));
  assert.match((await signin(['check'], h)).out, /^people who differ by case only: (viewer1, Viewer1|Viewer1, viewer1)$/m);
});

test('SGN-T7 §5: check names every view user, with or without a passcode, and says to add none yet; the exit code does not change', async (t) => {
  const line = /^view users: (.*)$/m; const wait = 'add no view user before T-0256 is live'; const h = await ready(t);
  openPasscodes(join(h.data, 'passcodes.json')).set('viewer1', 'made-up-view-words'); const one = await signin(['check'], h);
  assert.match(one.out, /^view users without a passcode: none$/m); assert.deepEqual([one.status, line.exec(one.out)?.[1]], [0, `1 (viewer1); ${wait}`]);
  const users = (list) => writeFileSync(h.config, JSON.stringify({ ...CONFIG, users: list }));
  users([...CONFIG.users, 'viewer2']); const two = await signin(['check'], h); assert.deepEqual([two.status, line.exec(two.out)?.[1]], [0, `2 (viewer1, viewer2); ${wait}`]);
  users(CONFIG.users.filter((u) => u !== 'viewer1')); const none = await signin(['check'], h); assert.deepEqual([none.status, line.exec(none.out)?.[1]], [0, `0; ${wait}`]);
});

test('SGN-T7 §4: once the new hash may be on disk, a failed save says "not sure", never that the old token stands', async (t) => {
  const h = home(t); const spy = join(h.dir, 'spy.mjs');
  const breaks = (folder) => writeFileSync(spy, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const { fsyncSync } = fs; fs.fsyncSync = (fd) => { if (fs.fstatSync(fd).isDirectory() === ${folder}) throw Object.assign(new Error('x'), { code: 'EIO' }); fsyncSync(fd); }; syncBuiltinESMExports();`);
  const go = () => signin(['token', 'agent1'], h, { NODE_OPTIONS: `--import ${spy}` });
  breaks(false); const before = await go(); assert.equal(before.status, 1); assert.match(before.err, /the old one stands: EIO/);
  breaks(true); const after = await go(); assert.equal(after.status, 1); assert.match(after.err, /not sure it is saved, run it again/); assert.doesNotMatch(after.err, /old one stands/);
  rmSync(join(h.tokens, 'agent1'), { force: true }); mkdirSync(join(h.tokens, 'agent1')); // the hash is saved, then the token file cannot take its place
  const late = await signin(['token', 'agent1'], h); assert.equal(late.status, 1); assert.match(late.err, /not sure it is saved, run it again/); assert.ok(!/dsk_/.test(late.out + late.err));
});
