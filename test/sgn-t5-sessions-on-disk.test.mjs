// SGN-T5 [sev:critical] Sessions live on disk; the two addresses never share a cookie (T-0269).
// Owner words: "deter locked in either even the public one, and the private one both need to have a login detail"
// §1 a session lives through a new start of the desk
// §2 the cookie of one door is nobody on the other door; both signed in at once
// §3 the file holds no raw token, is 0600, is written at start and end only, and is swept
// §4 a session ends: time, sign-out, new passcode, person gone; also after a new start
// §5 a second cookie of our name in front of the good one neither shuts a person out nor saves a session from sign-out
// §6 a sign-out is written also when passcodes cannot be read
// §7 two desks on one folder: a sign-out stays out, a sign-in is not lost; each write is forced to disk
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDiskSessions } from '../src/signin-sessions.mjs';

const HOUR = 3600_000; const DAY = 24 * HOUR; const IP = '127.0.0.1';
const sha = (s) => createHash('sha256').update(s).digest('hex');
function board(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sgn-t5-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const b = { dir, file: join(dir, 'sessions.json'), clock: Date.parse('2026-12-25T10:00:00Z'), stamps: { owner1: 's1', viewer1: 's2' } };
  b.open = () => { // one start of the desk, with its two doors
    const s = openDiskSessions({ file: b.file, stampOf: (u) => b.stamps[u] ?? null, now: () => b.clock });
    return { local: s.door('local', { cookie: 'desk_local', ttlMs: 7 * DAY, lock: 'delay' }), public: s.door('public', { cookie: 'desk_session', ttlMs: 12 * HOUR, lock: 'address' }) };
  };
  b.disk = () => JSON.parse(readFileSync(b.file, 'utf8'));
  return b;
}
const L = (raw) => `desk_local=${raw}`; const P = (raw) => `desk_session=${raw}`;

test('SGN-T5 §1: a session of each door lives through a new start', (t) => {
  const b = board(t); const one = b.open(); const l = one.local.start('owner1', IP); const p = one.public.start('viewer1', IP);
  assert.match(l, /^[0-9a-f]{64}$/); assert.notEqual(l, p);
  const two = b.open();
  assert.deepEqual([two.local.user(L(l)), two.public.user(P(p))], ['owner1', 'viewer1']);
});

test('SGN-T5 §2: the cookie of one door is nobody on the other, under either name', (t) => {
  const b = board(t); const d = b.open(); const l = d.local.start('owner1', IP); const p = d.public.start('owner1', IP);
  for (const [say, got] of Object.entries({ 'local token, own name, public door': d.public.user(L(l)), 'local token, public name, public door': d.public.user(P(l)),
    'public token, own name, local door': d.local.user(P(p)), 'public token, local name, local door': d.local.user(L(p)) })) assert.equal(got, null, say);
  const again = b.open();
  assert.deepEqual([again.public.user(P(l)), again.local.user(L(p))], [null, null], 'after a new start');
  assert.deepEqual([d.local.user(L(l)), d.public.user(P(p))], ['owner1', 'owner1'], 'a refusal on the other door ends nothing');
});

test('SGN-T5 §2: one browser holds both cookies; sign-out of one door leaves the other', (t) => {
  const b = board(t); const d = b.open(); const both = `theme=day; ${P(d.public.start('viewer1', IP))}; ${L(d.local.start('owner1', IP))}`;
  assert.deepEqual([d.local.user(both), d.public.user(both)], ['owner1', 'viewer1']);
  d.local.end(both);
  assert.deepEqual([d.local.user(both), d.public.user(both)], [null, 'viewer1']);
  const again = b.open(); assert.deepEqual([again.local.user(both), again.public.user(both)], [null, 'viewer1'], 'the sign-out is on disk');
});

test('SGN-T5 §2: a cookie name that only ends in ours is not ours; no cookie and odd text are nobody', (t) => {
  const d = board(t).open(); const l = d.local.start('owner1', IP);
  for (const h of [undefined, null, '', `x${L(l)}`, `not_${L(l)}`, L(l.slice(1)), L(l.toUpperCase().replace(/[0-9]/g, 'g')), L('0'.repeat(64)), L('__proto__'), l]) {
    assert.equal(d.local.user(h), null, String(h)); assert.doesNotThrow(() => d.local.end(h));
  }
  assert.equal(d.local.user(L(l)), 'owner1');
});

test('SGN-T5 §3: the file holds hashes in the agreed shape, no raw token, mode 0600, no left-over file', (t) => {
  const b = board(t); const d = b.open(); const l = d.local.start('owner1', IP); const p = d.public.start('viewer1', IP);
  const text = readFileSync(b.file, 'utf8');
  for (const raw of [l, p]) assert.ok(!text.includes(raw), 'a raw token is on disk');
  assert.deepEqual(b.disk().sessions, {
    [sha(l)]: { user: 'owner1', stamp: 's1', until: b.clock + 7 * DAY, door: 'local' },
    [sha(p)]: { user: 'viewer1', stamp: 's2', until: b.clock + 12 * HOUR, door: 'public' } });
  assert.equal(b.disk().v, 1);
  assert.equal(statSync(b.file).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(b.dir), ['sessions.json']);
});

test('SGN-T5 §3: the hash from the file is not a cookie', (t) => {
  const b = board(t); const d = b.open(); const l = d.local.start('owner1', IP);
  assert.equal(d.local.user(L(sha(l))), null); assert.equal(b.open().local.user(L(Object.keys(b.disk().sessions)[0])), null);
});

test('SGN-T5 §3: reads and wrong tries write nothing; the next start sweeps what is over', (t) => {
  const b = board(t); const d = b.open(); const old = d.public.start('viewer1', IP); d.local.start('owner1', IP);
  const before = statSync(b.file, { bigint: true });
  d.local.failed(IP); d.public.failed(IP); d.public.user(P(old)); d.local.user('');
  b.clock += 13 * HOUR; assert.equal(d.public.user(P(old)), null, 'over');
  const after = statSync(b.file, { bigint: true }); assert.deepEqual([after.ino, after.mtimeNs], [before.ino, before.mtimeNs], 'the file was written by a read');
  d.local.start('owner1', IP);
  assert.deepEqual(Object.values(b.disk().sessions).map((s) => s.door), ['local', 'local']);
});

test('SGN-T5 §4: a session ends on time, on both sides of a new start', (t) => {
  const b = board(t); const d = b.open(); const l = d.local.start('owner1', IP); const p = d.public.start('owner1', IP);
  b.clock += 12 * HOUR - 1; assert.equal(d.public.user(P(p)), 'owner1');
  b.clock += 2; assert.deepEqual([d.public.user(P(p)), b.open().public.user(P(p)), d.local.user(L(l))], [null, null, 'owner1']);
  b.clock += 7 * DAY; assert.deepEqual([d.local.user(L(l)), b.open().local.user(L(l))], [null, null]);
});

test('SGN-T5 §4: a new passcode or a person taken off the list ends the session, while up and after a new start', (t) => {
  for (const [say, stamp] of [['new passcode', 's1-new'], ['off the list', undefined]]) for (const restart of [false, true]) {
    const b = board(t); let d = b.open(); const l = d.local.start('owner1', IP); const p = d.public.start('viewer1', IP);
    b.stamps.owner1 = stamp; if (restart) d = b.open();
    assert.deepEqual([d.local.user(L(l)), d.public.user(P(p))], [null, 'viewer1'], `${say}, new start ${restart}`);
  }
});

test('SGN-T5 §4: a row on disk without a stamp or an end time signs nobody in', (t) => {
  const raw = 'a'.repeat(64);
  for (const row of [{ user: 'owner1', door: 'local' }, { user: 'owner1', stamp: 's1', door: 'local' }, { user: 'stranger1', stamp: null, until: 9e15, door: 'local' }, { user: 'owner1', stamp: 's1', until: 9e15 }, null]) {
    const b = board(t); writeFileSync(b.file, JSON.stringify({ v: 1, sessions: { [sha(raw)]: row } }));
    let d; let got; assert.doesNotThrow(() => { d = b.open(); got = d.local.user(L(raw)); }, JSON.stringify(row)); assert.equal(got, null, JSON.stringify(row));
    let l; assert.doesNotThrow(() => { l = d.local.start('owner1', IP); }, `${JSON.stringify(row)} keeps a person out`); assert.equal(d.local.user(L(l)), 'owner1');
  }
});

const ZERO = '0'.repeat(64); const junk = (n, wrap) => Array.from({ length: n }, (_, i) => wrap(String(i).padStart(64, 'b')));

test('SGN-T5 §5: a cookie of our name set by another page does not hide the good one, on either door', (t) => {
  const b = board(t); const d = b.open();
  for (const [door, wrap] of [[d.local, L], [d.public, P]]) {
    const good = wrap(door.start('owner1', IP));
    for (const h of [`${wrap(ZERO)}; ${good}`, `${good}; ${wrap(ZERO)}`, `${wrap('')}; ${good}`, `${wrap('x')}; a=1;${good}`, [...junk(12, wrap), good].join('; '), [good, ...junk(7, wrap)].join('; ')]) assert.equal(door.user(h), 'owner1', h.slice(0, 40));
    // The desk's own cookie has the shortest path, so a browser sends it last: the last 8 are tried, no more.
    assert.equal(door.user([good, ...junk(8, wrap)].join('; ')), null, 'at most 8 are tried');
  }
});

test('SGN-T5 §5: a session that is over does not hide a living one', (t) => {
  const b = board(t); const { local } = b.open(); const old = local.start('viewer1', IP); const good = local.start('owner1', IP);
  b.stamps.viewer1 = 'changed'; assert.equal(local.user(`${L(old)}; ${L(good)}`), 'owner1');
});

test('SGN-T5 §5: sign-out behind a strange cookie ends the session, and every one the request carries, on disk too', (t) => {
  const b = board(t); const d = b.open(); const one = L(d.local.start('owner1', IP)); const two = L(d.local.start('owner1', IP)); const pub = P(d.public.start('owner1', IP));
  d.local.end(`${L(ZERO)}; ${one}; ${pub}; ${two}`);
  for (const x of [d, b.open()]) assert.deepEqual([x.local.user(one), x.local.user(two), x.public.user(pub)], [null, null, 'owner1']);
});

test('SGN-T5 §5: Set-Cookie clears the name for /api too, and the real cookie comes last', (t) => {
  const d = board(t).open(); const raw = 'c'.repeat(64);
  const read = (line) => { const [pair, ...rest] = line.split(/;\s*/); return { pair, path: rest.find((x) => /^path=/i.test(x)), age: rest.find((x) => /^max-age=/i.test(x)), safe: rest.includes('HttpOnly') && rest.includes('SameSite=Strict'), secure: rest.includes('Secure') }; };
  for (const [door, name, age] of [[d.local, 'desk_local', 7 * 86400], [d.public, 'desk_session', 12 * 3600]]) {
    const gone = (path) => ({ pair: `${name}=`, path: `Path=${path}`, age: 'Max-Age=0', safe: true, secure: false });
    assert.deepEqual(door.cookies(raw).map(read), [gone('/api'), { pair: `${name}=${raw}`, path: 'Path=/', age: `Max-Age=${age}`, safe: true, secure: false }]);
    assert.deepEqual(door.cookies(null).map(read).sort((x, y) => (x.path < y.path ? -1 : 1)), [gone('/'), gone('/api')]);
    assert.equal(read(door.cookies(raw, { secure: true }).at(-1)).secure, true);
  }
});

test('SGN-T5 §6: with passcodes that cannot be read a sign-out is still written, and nobody else is signed out', (t) => {
  const b = board(t); const s = openDiskSessions({ file: b.file, now: () => b.clock, log() {}, stampOf: (u) => { if (b.shut) throw new Error('passcodes_unreadable'); return b.stamps[u] ?? null; } });
  const door = s.door('local', { cookie: 'desk_local', ttlMs: 7 * DAY, lock: 'delay' }); const mine = L(door.start('owner1', IP)); const other = L(door.start('viewer1', IP));
  b.shut = true; assert.doesNotThrow(() => door.end(mine));
  assert.deepEqual(Object.values(b.disk().sessions).map((x) => x.user), ['viewer1']);
  b.shut = false; const again = b.open().local; assert.deepEqual([again.user(mine), again.user(other), door.user(other)], [null, 'viewer1', 'viewer1']);
});

test('SGN-T5 §7: a sign-out at one desk stays out after a save of the other, and after a new start', (t) => {
  const b = board(t); const a = b.open().local; const x = L(a.start('owner1', IP)); const c = b.open().local; // c knows x
  a.end(x); c.start('viewer1', IP);
  assert.deepEqual([c.user(x), b.open().local.user(x)], [null, null]);
  a.start('owner1', IP); c.start('viewer1', IP); assert.equal(b.open().local.user(x), null, 'after more saves of both');
});

test('SGN-T5 §7: a sign-in at one desk is not lost by a save of the other', (t) => {
  const b = board(t); const a = b.open().local; const c = b.open().local; const y = L(a.start('owner1', IP)); const z = L(c.start('viewer1', IP));
  c.end(L(ZERO)); const w = L(a.start('owner1', IP));
  const next = b.open().local; assert.deepEqual([y, z, w].map((k) => next.user(k)), ['owner1', 'viewer1', 'owner1']);
});

test('SGN-T5 §7: the mark of a sign-out leaves the file when its session would be over', (t) => {
  const b = board(t); const { local } = b.open(); const raw = local.start('owner1', IP); local.end(L(raw));
  b.clock += 8 * DAY; local.start('owner1', IP); assert.ok(!readFileSync(b.file, 'utf8').includes(sha(raw)));
});

test('SGN-T5 §7: a file that breaks while the desk is up costs nobody a session', (t) => {
  for (const spoil of [(f) => writeFileSync(f, '{"v":1,"se'), (f) => rmSync(f)]) {
    t.mock.method(console, 'warn', () => {}); const b = board(t); const { local } = b.open(); const x = L(local.start('owner1', IP)); spoil(b.file);
    let y; assert.doesNotThrow(() => { y = L(local.start('viewer1', IP)); });
    const next = b.open().local; assert.deepEqual([next.user(x), next.user(y)], ['owner1', 'viewer1']); console.warn.mock.restore();
  }
});

test('SGN-T5 §7: a write is forced to disk: the file, then the rename, then the folder', (t) => {
  const b = board(t); const { local } = b.open(); const steps = []; const real = { fsyncSync: fs.fsyncSync, renameSync: fs.renameSync };
  t.after(() => { Object.assign(fs, real); syncBuiltinESMExports(); });
  fs.fsyncSync = (fd) => { const s = fs.fstatSync(fd); steps.push(s.isDirectory() ? 'folder' : `file ${s.ino}`); return real.fsyncSync(fd); };
  fs.renameSync = (from, to) => { steps.push(`rename ${fs.statSync(from).ino}`); return real.renameSync(from, to); };
  syncBuiltinESMExports(); const raw = local.start('owner1', IP); const ino = statSync(b.file).ino;
  assert.deepEqual(steps, [`file ${ino}`, `rename ${ino}`, 'folder']);
  steps.length = 0; local.end(L(raw)); assert.deepEqual(steps.map((x) => x.split(' ')[0]), ['file', 'rename', 'folder']);
});
