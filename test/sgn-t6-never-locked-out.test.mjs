// SGN-T6 [sev:critical] The owner is never locked out of the local address (T-0269).
// Owner words: "both need to have a login detail when logged in then only then the person is allowed to press the prompt"
// Lead ruling: "the local door never refuses a right passcode; a wrong one costs 1 second."
// §1 local: any number of wrong tries, then the right passcode signs in
// §2 the 1 second: a figure to wait, at most 20 answers held at once
// §3 public keeps 5 wrong tries and 15 minutes, by visitor address
// §4 a missing or broken session file does not stop the desk
// §5 a lost passcode: a new one works with no new start
// §6 an owner who is in the agents list too may set a passcode; an agent who is no owner may not
// §7 a clock that goes back shuts nobody out and holds no place
// §8 a broken passcode file: desk-passcode sets it aside and saves the new passcode
// §9 a typed name finds its person without regard to case, when just one fits
// §11 a passcode file that is no object, or an entry that is no salt:hash, is broken: no check passes or dies on it, has() does not count it (rework 3, 6)
// §10 two desk-passcode runs at once keep both passcodes; a save that is not sure says so (rework 2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPasscodes } from '../src/auth.mjs';
import { nameOf, openDiskSessions } from '../src/signin-sessions.mjs';
import { personKind } from '../src/signin-roles.mjs';

const MIN = 60_000; const IP = '127.0.0.1';
const RIGHT = 'made-up-right-words'; const NEW = 'made-up-other-words';
function board(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sgn-t6-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const b = { dir, file: join(dir, 'sessions.json'), clock: Date.parse('2026-12-25T10:00:00Z'), codes: openPasscodes(join(dir, 'codes.json')) };
  b.codes.set('owner1', RIGHT);
  b.open = () => {
    const s = openDiskSessions({ file: b.file, stampOf: (u) => b.codes.stamp(u), now: () => b.clock });
    return { local: s.door('local', { cookie: 'desk_local', ttlMs: 7 * 24 * 60 * MIN, lock: 'delay' }), public: s.door('public', { cookie: 'desk_session', ttlMs: 60 * MIN, lock: 'address' }) };
  };
  return b;
}
// The sign-in steps of the door: a locked address is refused before the passcode is looked at.
const signIn = (b, door, code, ip = IP) => {
  if (door.locked(ip)) return { refused: 'locked' };
  if (!b.codes.check('owner1', code)) { door.failed(ip); return { refused: 'wrong' }; }
  return { raw: door.start('owner1', ip) };
};
const warned = (t) => { const lines = []; t.mock.method(console, 'warn', (...a) => lines.push(a.join(' '))); return lines; };

test('SGN-T6 §1: after 50 wrong tries on the local door the right passcode signs in', (t) => {
  const b = board(t); const { local } = b.open();
  for (let i = 1; i <= 50; i++) { local.failed(IP); assert.equal(local.locked(IP), false, `refused after ${i} wrong tries`); }
  const r = signIn(b, local, RIGHT); assert.equal(r.refused, undefined);
  assert.equal(local.user(`desk_local=${r.raw}`), 'owner1');
});

test('SGN-T6 §1: wrong tries on the public door do not close the local one, and back', (t) => {
  const b = board(t); const d = b.open();
  for (let i = 0; i < 6; i++) d.public.failed(IP);
  assert.deepEqual([d.public.locked(IP), d.local.locked(IP)], [true, false]);
  const c = board(t).open(); for (let i = 0; i < 50; i++) c.local.failed(IP);
  assert.equal(c.public.locked(IP), false);
});

test('SGN-T6 §2: a wrong local answer costs 1 second, a public one none', (t) => {
  const d = board(t).open(); d.local.failed(IP); d.public.failed(IP);
  assert.deepEqual([d.local.wait(IP), d.public.wait(IP)], [1000, 0]);
});

test('SGN-T6 §2: at most 20 answers are held at once; a second later there is room again', (t) => {
  const b = board(t); const { local } = b.open(); const ask = (n) => Array.from({ length: n }, (_, i) => local.wait(`10.0.0.${i}`));
  assert.deepEqual(ask(25), [...Array(20).fill(1000), ...Array(5).fill(0)]);
  b.clock += 999; assert.deepEqual(ask(1), [0]);
  b.clock += 2; assert.deepEqual(ask(21), [...Array(20).fill(1000), 0]);
});

test('SGN-T6 §2: waiting is a figure, not a stop: 20 calls take no real second', (t) => {
  const { local } = board(t).open(); const from = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) local.wait(IP);
  assert.ok(process.hrtime.bigint() - from < 900_000_000n, 'wait() blocked the desk');
});

test('SGN-T6 §3: the public door closes at the 5th wrong try for 15 minutes, for that address only', (t) => {
  const b = board(t); const { public: door } = b.open();
  for (let i = 0; i < 4; i++) door.failed('10.1.1.1');
  assert.equal(door.locked('10.1.1.1'), false, '4 tries');
  door.failed('10.1.1.1');
  assert.deepEqual(signIn(b, door, RIGHT, '10.1.1.1'), { refused: 'locked' });
  assert.ok(signIn(b, door, RIGHT, '10.1.1.2').raw, 'another address is free');
  b.clock += 15 * MIN - 1; assert.equal(door.locked('10.1.1.1'), true);
  b.clock += 1; assert.equal(door.locked('10.1.1.1'), false); assert.ok(signIn(b, door, RIGHT, '10.1.1.1').raw);
});

test('SGN-T6 §3: a good sign-in clears the wrong tries of its address', (t) => {
  const b = board(t); const { public: door } = b.open();
  for (let i = 0; i < 4; i++) door.failed(IP);
  door.start('owner1', IP); for (let i = 0; i < 4; i++) door.failed(IP);
  assert.equal(door.locked(IP), false);
});

test('SGN-T6 §4: no session file is an empty one; opening the desk makes none', (t) => {
  const lines = warned(t); const b = board(t); const { local } = b.open();
  assert.deepEqual([local.user(`desk_local=${'a'.repeat(64)}`), existsSync(b.file), lines], [null, false, []]);
  const r = signIn(b, local, RIGHT); assert.equal(b.open().local.user(`desk_local=${r.raw}`), 'owner1');
});

test('SGN-T6 §4: a broken session file is put aside, one line says so with no secret, and sign-in works', (t) => {
  for (const text of ['', '{"v":1,"sess', 'null', '[]', '{"v":1}', '{"v":1,"sessions":7}', 'made-up-secret-text']) {
    const lines = warned(t); const b = board(t); writeFileSync(b.file, text); let d;
    assert.doesNotThrow(() => { d = b.open(); d.local.user(''); }, text);
    const r = signIn(b, d.local, RIGHT); assert.equal(d.local.user(`desk_local=${r.raw}`), 'owner1', text);
    assert.equal(b.open().local.user(`desk_local=${r.raw}`), 'owner1', `${text}: after a new start`);
    const bad = readdirSync(b.dir).filter((f) => f.startsWith('sessions.json.bad-'));
    assert.equal(bad.length, 1, text); assert.equal(readFileSync(join(b.dir, bad[0]), 'utf8'), text, 'the old text is kept');
    assert.equal(lines.length, 1, `${text}: ${lines.join(' | ')}`);
    assert.ok(!lines[0].includes('made-up-secret-text') && !lines[0].includes(r.raw) && !lines[0].includes('owner1'), lines[0]);
    console.warn.mock.restore();
  }
});

test('SGN-T6 §5: a lost passcode: the new one works on the same running desk, and ends the old session', (t) => {
  const b = board(t); const { local } = b.open(); const old = signIn(b, local, RIGHT).raw;
  openPasscodes(join(b.dir, 'codes.json')).set('owner1', NEW); // what desk-passcode does, in the server shell
  assert.deepEqual(signIn(b, local, RIGHT), { refused: 'wrong' });
  const r = signIn(b, local, NEW);
  assert.deepEqual([local.user(`desk_local=${old}`), local.user(`desk_local=${r.raw}`)], [null, 'owner1']);
});

// The command of the server shell, in a made-up home.
const deskPasscode = (dir, who, words = RIGHT, node = []) => spawnSync(process.execPath, ['--no-warnings', ...node, join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'passcode.mjs'), who],
  { encoding: 'utf8', timeout: 20_000, input: `${words}\n${words}\n`, env: { PATH: process.env.PATH, HOME: dir, DESK_HOME: dir, DESK_CONFIG: join(dir, 'config.json') } });
const madeUpHome = (t) => { const dir = mkdtempSync(join(tmpdir(), 'sgn-t6-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [] })); return { dir, file: join(dir, 'passcodes.json') }; };

test('SGN-T6 §6: desk-passcode serves an owner who is in the agents list too, and still refuses an agent and strangers', (t) => {
  const config = { users: ['owner1', 'viewer1', 'agent1'], owners: ['owner1', 'owner9'], agents: ['agent1', 'owner1'] };
  const dir = mkdtempSync(join(tmpdir(), 'sgn-t6-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config)); const file = join(dir, 'passcodes.json'); // in the made-up home
  const set = (who) => deskPasscode(dir, who);
  for (const who of ['agent1', 'stranger1', 'owner9']) { // owner9 is an owner, but not a user of the board
    const r = set(who); assert.deepEqual([r.status, r.stderr.trim()], [2, `${who} is not a person on this board's user list`]);
    assert.equal(existsSync(file), false, who);
  }
  for (const who of ['owner1', 'viewer1']) {
    const r = set(who); assert.equal(r.status, 0, r.stderr); assert.equal(openPasscodes(file).check(who, RIGHT), true, who);
    assert.ok(!(r.stdout + r.stderr).includes(RIGHT));
  }
});

test('SGN-T6 §7: after the clock goes back an hour the 1 second is held again', (t) => {
  const b = board(t); const { local } = b.open(); for (let i = 0; i < 20; i++) local.wait(IP);
  b.clock -= 60 * MIN; assert.deepEqual([local.wait(IP), local.wait(IP)], [1000, 1000]);
});

test('SGN-T6 §7: after the clock goes back a day a lock does not last a day', (t) => {
  const b = board(t); const { public: door } = b.open(); for (let i = 0; i < 5; i++) door.failed(IP);
  b.clock -= 24 * 60 * MIN; assert.equal(door.locked(IP), false);
  for (let i = 0; i < 4; i++) door.failed(IP); assert.equal(door.locked(IP), false, 'a new count begins'); door.failed(IP); assert.equal(door.locked(IP), true);
  b.clock += 15 * MIN; assert.equal(door.locked(IP), false);
});

test('SGN-T6 §8: with a broken passcode file desk-passcode sets it aside, says so, and the new passcode works', (t) => {
  for (const text of ['', '{ "owner1": "abcdef', '[]', 'null']) {
    const { dir, file } = madeUpHome(t); writeFileSync(file, text, { mode: 0o644 }); const r = deskPasscode(dir, 'owner1');
    assert.equal(r.status, 0, `${JSON.stringify(text)}: ${r.stderr}`); assert.equal(openPasscodes(file).check('owner1', RIGHT), true);
    const bad = readdirSync(dir).filter((f) => f.startsWith('passcodes.json.bad-')); assert.equal(bad.length, 1);
    assert.equal(readFileSync(join(dir, bad[0]), 'utf8'), text); assert.deepEqual([bad[0], 'passcodes.json'].map((f) => statSync(join(dir, f)).mode & 0o777), [0o600, 0o600]);
    const said = r.stdout + r.stderr; assert.match(said, /set aside/i); assert.ok(!said.includes('abcdef') && !said.includes(RIGHT));
  }
});

test('SGN-T6 §8: a good passcode file is not set aside, and the others keep their passcode', (t) => {
  const { dir, file } = madeUpHome(t); openPasscodes(file).set('viewer1', NEW); const r = deskPasscode(dir, 'owner1');
  assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(r.stdout + r.stderr, /aside/i);
  assert.deepEqual([openPasscodes(file).check('viewer1', NEW), openPasscodes(file).check('owner1', RIGHT), readdirSync(dir).sort()], [true, true, ['config.json', 'passcodes.json']]);
});

test('SGN-T6 §8: a new passcode is forced to disk, file and folder, before "saved for"', (t) => {
  const { dir, file } = madeUpHome(t); const trace = join(dir, 'trace'); const spy = join(dir, 'spy.mjs');
  writeFileSync(spy, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const { fsyncSync } = fs; const add = fs.appendFileSync; const log = console.log;
fs.fsyncSync = (fd) => { const s = fs.fstatSync(fd); add(${JSON.stringify(trace)}, (s.isDirectory() ? 'folder' : 'file ' + s.ino) + '\\n'); return fsyncSync(fd); };
console.log = (...a) => { add(${JSON.stringify(trace)}, a.join(' ') + '\\n'); log(...a); }; syncBuiltinESMExports();`);
  const r = deskPasscode(dir, 'owner1', RIGHT, ['--import', spy]); assert.equal(r.status, 0, r.stderr);
  const steps = readFileSync(trace, 'utf8').trim().split('\n'); const said = steps.indexOf('saved for owner1');
  const at = [steps.indexOf(`file ${statSync(file).ino}`), steps.indexOf('folder')];
  assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < said, steps.join(' | '));
});

test('SGN-T6 §8: a passcode over 1,000 signs is not saved: the sign-in would never take it', (t) => {
  const { dir, file } = madeUpHome(t); const r = deskPasscode(dir, 'owner1', 'x'.repeat(1001));
  assert.notEqual(r.status, 0); assert.ok(r.stderr.trim() && !/\n\s+at /.test(r.stderr)); assert.equal(existsSync(file), false);
  assert.equal(deskPasscode(dir, 'owner1', 'x'.repeat(1000)).status, 0);
});

// What the door does with a typed name: the name it means, then whether that is a person of the board.
const personOf = (config, typed) => { const name = nameOf(config, typed); return personKind(config, name) ? name : null; };

test('SGN-T6 §9: a typed name finds its one person without regard to case; the e-mail map goes first', () => {
  const find = (typed, more = {}) => personOf({ users: ['Owner1', 'viewer1', 'Agent1', 'Both1'], owners: ['Owner1', 'Both1'], agents: ['Agent1', 'Both1'], ...more }, typed);
  assert.deepEqual(['Owner1', 'owner1', 'OWNER1', 'Viewer1', 'both1'].map((n) => find(n)), ['Owner1', 'Owner1', 'Owner1', 'viewer1', 'Both1']);
  for (const n of ['agent1', 'Agent1', 'nobody1', '', '__proto__', 'constructor', null, undefined, 7, ['Owner1'], {}]) assert.equal(find(n), null, JSON.stringify(n));
  const emails = { 'one@example.test': 'Owner1', viewer1: 'Owner1', 'bot@example.test': 'Agent1' };
  assert.deepEqual([' One@Example.test ', 'viewer1', 'bot@example.test'].map((n) => find(n, { emails })), ['Owner1', 'Owner1', null]);
});

test('SGN-T6 §9: two people who differ by case only: the exact name finds each, any other writing nobody', () => {
  const config = { users: ['Owner1', 'owner1', 'Agent1', 'agent1'], owners: ['Owner1', 'owner1'], agents: ['Agent1'] }; const find = (n) => personOf(config, n);
  assert.deepEqual(['Owner1', 'owner1', 'OWNER1', 'AGENT1'].map(find), ['Owner1', 'owner1', null, 'agent1'], 'an agent of the same name does not count');
});

// §10 A spy that runs inside desk-passcode and plays the other run, or a disk that fails, at one exact step.
const spied = (dir, code) => { const spy = join(dir, 'spy.mjs'); writeFileSync(spy, `import fs from 'node:fs'; import crypto from 'node:crypto'; import { syncBuiltinESMExports } from 'node:module';\n${code}\nsyncBuiltinESMExports();`); return ['--import', spy]; };
const entryOf = (words) => { const dir = mkdtempSync(join(tmpdir(), 'sgn-t6-')); try { const f = join(dir, 'p.json'); openPasscodes(f).set('viewer1', words); return readFileSync(f, 'utf8'); } finally { rmSync(dir, { recursive: true, force: true }); } };

test('SGN-T6 §10: a passcode that another run saves while this one makes its hash is kept', (t) => {
  const { dir, file } = madeUpHome(t); const node = spied(dir, `const { scryptSync } = crypto; const write = fs.writeFileSync; crypto.scryptSync = (...a) => { const h = scryptSync(...a); write(${JSON.stringify(file)}, ${JSON.stringify(entryOf(NEW))}); return h; };`);
  const r = deskPasscode(dir, 'owner1', RIGHT, node); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([openPasscodes(file).check('viewer1', NEW), openPasscodes(file).check('owner1', RIGHT)], [true, true]);
});

test('SGN-T6 §10: a passcode that another run writes over is written once more, next to the other one', (t) => {
  const { dir, file } = madeUpHome(t); const node = spied(dir, `const { renameSync } = fs; const write = fs.writeFileSync; let n = 0; fs.renameSync = (a, b) => { renameSync(a, b); if (n++ === 0) write(b, ${JSON.stringify(entryOf(NEW))}); };`);
  const r = deskPasscode(dir, 'owner1', RIGHT, node); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([openPasscodes(file).check('viewer1', NEW), openPasscodes(file).check('owner1', RIGHT)], [true, true]);
});

test('SGN-T6 §10: a folder that cannot be forced to disk = "not sure"; a file that cannot = "nothing saved"', (t) => {
  for (const [folder, says, not] of [[true, /not sure it is saved, run it again/, /nothing saved|saved for/], [false, /nothing saved/, /not sure|saved for/]]) {
    const { dir, file } = madeUpHome(t); const node = spied(dir, `const { fsyncSync } = fs; fs.fsyncSync = (fd) => { if (fs.fstatSync(fd).isDirectory() === ${folder}) throw Object.assign(new Error('x'), { code: 'EIO' }); fsyncSync(fd); };`);
    const r = deskPasscode(dir, 'owner1', RIGHT, node); const said = r.stdout + r.stderr;
    assert.equal(r.status, 1, said); assert.match(said, says); assert.doesNotMatch(said, not); assert.match(said, /EIO/); assert.equal(existsSync(file), folder);
  }
});

// §11
test('SGN-T6 §11: a passcode file that is JSON but no object is broken for every reader, and the command repairs it', (t) => {
  for (const text of ['[]', 'null', '"words"', '7', '[{"owner1":"x"}]']) {
    const { dir, file } = madeUpHome(t); writeFileSync(file, text); const codes = openPasscodes(file);
    for (const ask of [() => codes.check('owner1', RIGHT), () => codes.has('owner1'), () => codes.stamp('owner1')]) assert.throws(ask, (e) => e.code === 'passcodes_broken' && !e.message.includes('words'), text);
    assert.equal(deskPasscode(dir, 'owner1').status, 0); assert.equal(codes.check('owner1', RIGHT), true);
  }
});
test('SGN-T6 §11: an entry that is not salt:hash of the right length is broken, is not counted, and stops nobody else', (t) => {
  const { dir, file } = madeUpHome(t); const codes = openPasscodes(file); codes.set('viewer1', NEW); const good = JSON.parse(readFileSync(file, 'utf8')).viewer1; const [salt, hash] = good.split(':');
  for (const bad of ['abc', '', 7, null, ['x'], { a: 1 }, salt, `${salt}:`, `${salt}:${hash.slice(2)}`, `${salt.slice(2)}:${hash}`, `${salt}:${hash}00`, `${salt}:${hash}:${hash}`, good.toUpperCase().replace(/.$/, 'g'), ` ${good}`]) {
    writeFileSync(file, JSON.stringify({ owner1: bad, viewer1: good })); const what = JSON.stringify(bad).slice(0, 40);
    assert.throws(() => codes.check('owner1', RIGHT), (e) => e.code === 'passcodes_broken' && !e.message.includes(hash), what); assert.throws(() => codes.stamp('owner1'), (e) => e.code === 'passcodes_broken', what);
    assert.equal(codes.has('owner1'), false, `${what} is no passcode`); assert.equal(codes.has('viewer1'), true); assert.equal(codes.check('viewer1', NEW), true, 'the other person signs in');
    assert.equal(codes.check('nobody', RIGHT), false);
  }
  assert.equal(deskPasscode(dir, 'owner1').status, 0); assert.deepEqual([codes.check('owner1', RIGHT), codes.check('viewer1', NEW), readdirSync(dir).filter((f) => f.includes('.bad-'))], [true, true, []], 'his new passcode replaces the entry; the file is not set aside');
});
test('SGN-T6 §11: desk-signin check does not count a broken entry', (t) => {
  const { dir, file } = madeUpHome(t); writeFileSync(file, JSON.stringify({ owner1: 'abc' }));
  const r = spawnSync(process.execPath, ['--no-warnings', join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'desk-signin.mjs'), 'check'], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir, DESK_HOME: dir, DESK_CONFIG: join(dir, 'config.json') } });
  assert.match(r.stdout, /owners with a passcode: 0 of 1/); assert.equal(r.status, 1);
});
test('SGN-T6 §12: the command says which file it wrote, the home as ~ (rework 3, 3)', (t) => {
  const { dir } = madeUpHome(t); const r = deskPasscode(dir, 'owner1'); assert.equal(r.status, 0);
  assert.deepEqual(r.stdout.split('\n').filter((l) => /^(saved|written)/.test(l)), ['saved for owner1', 'written: ~/passcodes.json']); assert.ok(!r.stdout.includes(dir));
});
