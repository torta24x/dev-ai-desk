// TST-T3 [sev:critical] Dev Desk T-0204: a test process gets its own temp folder, removes it at exit, and clears only folders whose owner is proven dead.
// "Dev Desk test files make folders with mkdtempSync in /tmp and never remove them ... Fix: remove each folder in t.after or one shared temp helper; add a check that a full suite leaves no new folder."
// §1 nothing left after a run, and the leak without the preload · §2 a failing test and process.exit keep their code and leave nothing · §3 a killed run dies by its signal, the next run clears it
// §4 what a sweep must never touch: a live owner first, then every doubt · §5 a pid used again · §6 an unclear /proc sweeps nothing, and the start time is the right field
// §7 files at once, child processes, their own TMPDIR, a relative TMPDIR · §8 four sweepers at once · §9 a removal that fails changes nothing
// §10 worker, fork, signals, output · §11 names, mark, order of removal, scripts
// Passes with and without the preload. Every folder is made in a private base; only child processes started here are killed, by their pid.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FIX = join(ROOT, 'test/fixtures/own-tmp');
const PRE = join(ROOT, 'test/helpers/own-tmp.mjs'), CORE = join(ROOT, 'test/helpers/own-tmp-core.mjs');
const NO_PROC = process.platform !== 'linux' && 'needs /proc', NO_LOCK = NO_PROC || (process.getuid?.() === 0 && 'root can remove everything');
const lib = existsSync(CORE) ? await import(pathToFileURL(CORE)) : null; // each section is red by itself while the helper is missing
const core = () => { assert.ok(lib, 'test/helpers/own-tmp-core.mjs is missing'); return lib; };

const rooms = [], kids = new Set();
after(() => {
  for (const kid of kids) kid.kill('SIGKILL');
  for (const r of rooms) {
    for (const f of readdirSync(r.base)) try { chmodSync(join(r.base, f, 't/locked'), 0o700); } catch { /* most folders have none */ }
    try { chmodSync(join(r.base, 'locked'), 0o700); } catch { /* only a run without the preload leaves it here */ }
    rmSync(r.dir, { recursive: true, force: true });
  }
});
function room() {
  const dir = mkdtempSync(join(tmpdir(), 'tst3-')), r = { dir, base: join(dir, 'b'), out: join(dir, 'o') };
  mkdirSync(r.base); mkdirSync(r.out); rooms.push(r); return r;
}
const envOf = (r, more = {}) => {
  const env = { ...process.env, TMPDIR: r.base, T3_OUT: r.out, T3_BASE: r.base, T3_PRE: PRE };
  for (const k of ['DESK_TEST_TMP', 'DESK_TEST_TMP_DEBUG', 'NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete env[k];
  return { ...env, ...more };
};
const KILL = { timeout: 30_000, killSignal: 'SIGKILL' }, WITH = ['--no-warnings', '--import', PRE];
const run = (r, args, more = {}) => { const { env, ...o } = more; return spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', ...KILL, ...o, env: envOf(r, env) }); };
const runTests = (r, ...files) => run(r, [...WITH, '--test', ...files.map((f) => join(FIX, f))]);
const plain = (r, mode) => run(r, [...WITH, join(FIX, 'plain.mjs'), mode]);
const start = (r, mode) => { const kid = spawn(process.execPath, [...WITH, join(FIX, 'plain.mjs'), mode], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: envOf(r), ...KILL }); kids.add(kid); kid.on('exit', () => kids.delete(kid)); return kid; };
const left = (r) => readdirSync(r.base).sort();
const said = (r, name) => JSON.parse(readFileSync(join(r.out, `${name}.json`), 'utf8'));
async function waiting(r) { // a real live process with its folder
  const kid = start(r, 'wait'), file = join(r.out, 'wait.json');
  for (let i = 0; i < 200 && !existsSync(file); i++) { assert.equal(kid.exitCode, null, 'the waiting child ended early'); await sleep(50); }
  const seen = said(r, 'wait'); rmSync(file); assert.equal(seen.pid, kid.pid); return { kid, ...seen };
}
const stop = async (kid, signal = 'SIGKILL') => { const gone = once(kid, 'exit'); kid.kill(signal); return gone; };
const clean = (p) => { assert.equal(p.stderr, ''); assert.equal(p.status, 0, p.stdout); };

// Marks are written and read here without the helper, so that a wrong helper cannot agree with itself.
const startOf = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, 'utf8'); return s.slice(s.lastIndexOf(')') + 2).trim().split(' ')[19]; };
const real = () => ({ ns: readlinkSync('/proc/self/ns/pid'), boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() });
const deadPid = spawnSync(process.execPath, ['-e', ''], KILL).pid;
let count = 0;
function folder(dir, mark = {}, { pid = deadPid, owner } = {}) { // the folder of a dead owner, unless mark says something else
  const at = join(dir, `ddt-${pid}-${String(++count).padStart(6, 'x')}`); mkdirSync(join(at, 't/deep'), { recursive: true }); writeFileSync(join(at, 't/deep/file'), 'keep me');
  if (owner !== null) writeFileSync(join(at, 'owner'), owner ?? JSON.stringify({ v: 1, pid, start: '1', ...(NO_PROC ? {} : real()), ...mark }) + '\n', { mode: 0o600 });
  return at;
}
const whole = (at) => { try { return readFileSync(join(at, 't/deep/file'), 'utf8') === 'keep me'; } catch { return false; } };

// ---- §4 first: what must survive ----
test('§4 the folder of a live process stays, with everything in it', { skip: NO_PROC }, async () => {
  const { verdict, selfId } = core(), r = room(), { kid, own, tmp } = await waiting(r);
  assert.equal(dirname(own), r.base); const inside = readdirSync(tmp); assert.equal(inside.length, 1);
  const byHand = folder(r.base, { start: startOf(kid.pid) }, { pid: kid.pid }), dead = folder(r.base);
  await sleep(200); // a field that moves while the process lives would show now
  assert.equal(verdict(own, selfId()), 'keep:alive'); assert.equal(verdict(byHand, selfId()), 'keep:alive');
  for (let i = 0; i < 3; i++) clean(plain(r, 'noop'));
  assert.ok(!existsSync(dead), 'the sweep ran'); assert.ok(whole(byHand)); assert.deepEqual(readdirSync(tmp), inside); assert.ok(existsSync(join(own, 'owner')));
  assert.equal(kid.exitCode, null); await stop(kid);
  clean(plain(r, 'noop')); assert.deepEqual(left(r), []); // the same two folders, now dead: so it was the live owner that kept them
});
test('§4 every doubt keeps the folder', { skip: NO_PROC }, () => {
  const { verdict, selfId } = core(), r = room(), id = selfId(), me = { v: 1, pid: deadPid, start: '1', ...real() }, big = JSON.stringify({ ...me, pad: 'x'.repeat(600) });
  const linked = folder(r.dir), mark = join(r.dir, 'mark'); writeFileSync(mark, JSON.stringify(me));
  const keep = {
    'no mark': [folder(r.base, {}, { owner: null }), 'mark'], 'broken mark': [folder(r.base, {}, { owner: '{"v":1,"pid":' }), 'mark'], 'empty mark': [folder(r.base, {}, { owner: '' }), 'mark'],
    'mark is null': [folder(r.base, {}, { owner: 'null' }), 'mark'], 'mark too big': [folder(r.base, {}, { owner: big }), 'mark'], 'other version': [folder(r.base, { v: 2 }), 'mark'],
    'pid unlike the name': [folder(r.base, { pid: deadPid + 1 }), 'mark'], 'pid as text': [folder(r.base, { pid: String(deadPid) }), 'mark'],
    'no start': [folder(r.base, { start: null }), 'mark'], 'odd start': [folder(r.base, { start: '1x' }), 'mark'], 'no ns': [folder(r.base, { ns: null }), 'mark'], 'no boot': [folder(r.base, { boot: '' }), 'mark'],
    'other ns': [folder(r.base, { ns: 'pid:[1]' }), 'ns'], 'other boot': [folder(r.base, { boot: '00000000-0000-0000-0000-000000000000' }), 'boot'],
  };
  const viaLink = folder(r.base, {}, { owner: null }); symlinkSync(mark, join(viaLink, 'owner')); keep['mark is a link'] = [viaLink, 'mark'];
  const link = join(r.base, basename(linked)); symlinkSync(linked, link); keep['a link to a dead folder'] = [link, 'not-dir'];
  for (const [name, [at, why]] of Object.entries(keep)) assert.equal(verdict(at, id), `keep:${why}`, name);
  const file = join(r.base, `ddt-${deadPid}-afile1`); writeFileSync(file, 'keep me'); assert.equal(verdict(file, id), 'keep:not-dir');
  const names = ['ddt-1-abc', `ddt-${deadPid}-abcdefg`, 'desk-left-abcdef', 'ddt-12345678-abcdef'].map((n) => { const at = join(r.base, n); mkdirSync(join(at, 't/deep'), { recursive: true }); writeFileSync(join(at, 't/deep/file'), 'keep me'); writeFileSync(join(at, 'owner'), JSON.stringify(me)); return at; });
  for (const at of names) assert.equal(verdict(at, id), 'keep:name', at);
  mkdirSync(join(r.base, 'other')); const deeper = folder(join(r.base, 'other')), dead = folder(r.base);
  assert.equal(verdict(dead, id), 'remove'); assert.equal(verdict(dead, { ...id, uid: id.uid + 1 }), 'keep:uid'); assert.match(verdict(join(r.base, `ddt-${deadPid}-nobody`), id), /^keep:/);
  clean(plain(r, 'noop'));
  assert.ok(!existsSync(dead), 'the sweep ran');
  for (const [name, [at]] of Object.entries(keep)) assert.ok(whole(at), name);
  for (const at of [...names, deeper, linked]) assert.ok(whole(at), at); assert.ok(lstatSync(link).isSymbolicLink()); assert.equal(readFileSync(file, 'utf8'), 'keep me'); assert.ok(existsSync(mark));
});

test('§5 a pid used again: another start time is a dead owner, the same start time is alive', { skip: NO_PROC }, () => {
  const { verdict, selfId } = core(), r = room(), pid = process.pid;
  const again = folder(r.base, { start: '1' }, { pid }), same = folder(r.base, { start: startOf(pid) }, { pid });
  assert.equal(verdict(again, selfId()), 'remove'); assert.equal(verdict(same, selfId()), 'keep:alive');
  clean(plain(r, 'noop')); assert.ok(!existsSync(again)); assert.ok(whole(same));
});

const NS = 'pid:[42]', BOOT = 'b00t', statLine = (pid, start, comm = 'node') => `${pid} (${comm}) S ${Array.from({ length: 18 }, (_, i) => i + 1).join(' ')} ${start} 987654 ${Array.from({ length: 29 }, () => 0).join(' ')}\n`;
function fakeProc(r, { self, own }) {
  const p = mkdtempSync(join(r.dir, 'proc-')); mkdirSync(join(p, 'self/ns'), { recursive: true }); mkdirSync(join(p, 'sys/kernel/random'), { recursive: true });
  symlinkSync(NS, join(p, 'self/ns/pid')); writeFileSync(join(p, 'sys/kernel/random/boot_id'), `${BOOT}\n`); writeFileSync(join(p, 'self/stat'), statLine(process.pid, self));
  if (own) { mkdirSync(join(p, String(process.pid))); writeFileSync(join(p, String(process.pid), 'stat'), statLine(process.pid, own)); }
  return p;
}
test('§6 an unclear /proc sweeps nothing', { skip: NO_PROC }, () => {
  const { selfId, sweep, verdict } = core(), r = room(), empty = join(r.dir, 'none'); mkdirSync(empty);
  const dead = folder(r.base, { ns: NS, boot: BOOT }), swept = (procRoot) => { const id = selfId({ procRoot }); sweep(r.base, id, { procRoot }); return id.canSweep; };
  assert.equal(swept(empty), false, 'no /proc'); assert.equal(swept(fakeProc(r, { self: '500' })), false, 'own pid not shown');
  assert.equal(swept(fakeProc(r, { self: '500', own: '501' })), false, 'own pid is another process'); assert.ok(whole(dead));
  const good = fakeProc(r, { self: '500', own: '500' }), id = selfId({ procRoot: good }), stat = join(good, String(deadPid), 'stat');
  assert.deepEqual([id.pid, id.uid, id.start, id.ns, id.boot, id.canSweep], [process.pid, process.getuid(), '500', NS, BOOT, true]);
  mkdirSync(stat, { recursive: true }); assert.equal(verdict(dead, id, { procRoot: good }), 'keep:unknown', 'a stat that cannot be read'); rmSync(stat, { recursive: true });
  for (const odd of ['', 'nonsense', `${deadPid} (node) S 1 2 3\n`, statLine(deadPid, 'x7')]) { writeFileSync(stat, odd); assert.equal(verdict(dead, id, { procRoot: good }), 'keep:unknown', odd); }
  sweep(r.base, id, { procRoot: good }); assert.ok(whole(dead));
  rmSync(dirname(stat), { recursive: true }); sweep(r.base, id, { procRoot: good, budgetMs: -1 }); assert.ok(whole(dead), 'no time left, nothing done');
  sweep(r.base, id, { procRoot: good }); assert.ok(!existsSync(dead), 'with a clear /proc the same folder goes');
});
test('§6 the start time is field 22, behind the last bracket, and does not move', { skip: NO_PROC }, () => {
  const { readStart } = core(), r = room(), p = fakeProc(r, { self: '500' }), dir = join(p, String(deadPid)); mkdirSync(dir);
  writeFileSync(join(dir, 'stat'), statLine(deadPid, '7654321', '(a b) (c)')); assert.deepEqual(readStart(p, deadPid), { state: 'ok', start: '7654321' });
  const before = readStart('/proc', process.pid), more = Buffer.alloc(64 * 1024 * 1024, 1); assert.deepEqual(before, { state: 'ok', start: startOf(process.pid) });
  assert.deepEqual(readStart('/proc', process.pid), before); assert.equal(more[0], 1);
  assert.equal(readStart(p, 1).state, 'gone');
});

// ---- what a run leaves ----
test('§1 without the preload a test file leaves its 3 folders (the fault this ticket is about)', () => {
  const r = room(), p = run(r, ['--no-warnings', '--test', join(FIX, 'three.mjs')]); assert.equal(p.status, 0, p.stdout + p.stderr); assert.equal(left(r).length, 3);
});
test('§1 with the preload nothing is left', () => { const r = room(); clean(runTests(r, 'three.mjs')); assert.match(said(r, 'three').tmp, /\/ddt-\d+-\w{6}\/t$/); assert.deepEqual(left(r), []); });
test('§1 the fixtures do nothing in a run that is not ours (npm run test:file without a file takes them all)', () => {
  const r = room(), files = readdirSync(FIX).map((f) => join(FIX, f)); assert.ok(files.length >= 7);
  const p = run(r, ['--no-warnings', '--test', ...files], { env: { T3_OUT: undefined } }); assert.deepEqual(left(r), []); clean(p);
});

test('§2 a failing test stays a failure and leaves nothing; process.exit keeps its code', () => {
  const r = room(), p = runTests(r, 'fail.mjs'); assert.equal(p.status, 1, p.stdout + p.stderr); assert.match(p.stdout, /fails on purpose/); assert.ok(said(r, 'fail').own); assert.deepEqual(left(r), []);
  const q = plain(r, 'exit3'); assert.equal(q.status, 3, q.stderr); assert.ok(said(r, 'exit3').own); assert.deepEqual(left(r), []);
});

for (const signal of ['SIGKILL', 'SIGTERM']) test(`§3 a run ended by ${signal} dies by that signal, and the next run removes its folder`, { skip: NO_PROC }, async () => {
  const r = room(), { kid, own } = await waiting(r); assert.deepEqual(await stop(kid, signal), [null, signal]);
  assert.deepEqual(left(r), [basename(own)]); clean(plain(r, 'noop')); assert.deepEqual(left(r), []);
});

test('§7 two files of one run have two folders, both gone', () => {
  const r = room(); clean(runTests(r, 'three.mjs', 'other.mjs')); const a = said(r, 'three'), b = said(r, 'other');
  for (const x of [a, b]) { assert.equal(dirname(x.own), r.base); assert.equal(x.tmp, join(x.own, 't')); } assert.notEqual(a.own, b.own); assert.deepEqual(left(r), []);
});
test('§7 child processes use the folder of their parent, or the TMPDIR they were given', () => {
  const r = room(); clean(plain(r, 'kids')); const k = said(r, 'kids');
  assert.equal(dirname(k.shell), k.tmp); assert.equal(k.own, k.mine); assert.equal(k.inMine.length, 1); assert.match(k.inMine[0], /^k-/); assert.equal(k.inherits, k.tmp);
  assert.deepEqual(k.inT, []); assert.deepEqual(k.inBase, [basename(dirname(k.tmp))]); assert.deepEqual(left(r), []);
});
test('§7 a mark of a folder that is gone counts as none; a relative TMPDIR switches the preload off', { skip: NO_PROC }, () => {
  const r = room(), p = run(r, [...WITH, join(FIX, 'plain.mjs'), 'exit3'], { env: { DESK_TEST_TMP: join(r.dir, 'gone') } }); assert.equal(p.status, 3); assert.equal(dirname(said(r, 'exit3').own), r.base); assert.deepEqual(left(r), []);
  const rel = join(r.base, 'rel/x'); mkdirSync(rel, { recursive: true }); const dead = folder(rel);
  const q = run(r, [...WITH, join(FIX, 'plain.mjs'), 'exit3'], { cwd: r.base, env: { TMPDIR: 'rel/x' } }); assert.equal(q.status, 3, q.stderr); assert.equal(q.stderr, '');
  assert.deepEqual([said(r, 'exit3').own, said(r, 'exit3').tmp], [null, 'rel/x']); assert.ok(whole(dead)); assert.deepEqual(left(r), ['rel']); assert.deepEqual(readdirSync(rel).filter((f) => f.startsWith('ddt-')), [basename(dead)]);
});

test('§8 four runs sweep 20 dead folders at once: all pass, nothing left, no word on stderr', { skip: NO_PROC }, async () => {
  const r = room(); for (let i = 0; i < 20; i++) { const at = folder(r.base); for (let j = 0; j < 20; j++) writeFileSync(join(at, 't/deep', `f${j}`), 'x'); }
  const ends = await Promise.all([1, 2, 3, 4].map(async () => { const kid = start(r, 'noop'); let text = ''; for (const s of [kid.stdout, kid.stderr]) s.on('data', (d) => { text += d; }); const [code, signal] = await once(kid, 'close'); return { code, signal, text }; }));
  assert.deepEqual(ends, Array(4).fill({ code: 0, signal: null, text: '' })); assert.deepEqual(left(r), []);
});

test('§9 a folder that cannot be removed changes no result, stays known, and goes when it can', { skip: NO_LOCK }, () => {
  const r = room(), p = runTests(r, 'locked.mjs'); clean(p); assert.match(p.stdout, /pass 1\b/); assert.match(p.stdout, /fail 0\b/);
  const { own } = said(r, 'locked'); assert.deepEqual(left(r), [basename(own)]); assert.ok(existsSync(join(own, 'owner')), 'the mark is still there');
  clean(plain(r, 'noop')); assert.deepEqual(left(r), [basename(own)]); assert.ok(existsSync(join(own, 'owner')));
  chmodSync(join(own, 't/locked'), 0o700); clean(plain(r, 'noop')); assert.deepEqual(left(r), []);
});

test('§10 a worker makes no folder, a fork from another folder works, no signal handler, no output', () => {
  const r = room(), p = run(r, ['--no-warnings', '--import', './test/helpers/own-tmp.mjs', join(FIX, 'plain.mjs'), 'threads']); clean(p); assert.equal(p.stdout, '');
  const t = said(r, 'threads'); assert.deepEqual(t.seen, { tmp: r.base, folders: [basename(t.own)] }); assert.deepEqual(t.after, t.seen.folders); assert.deepEqual([t.code, t.err], [0, '']);
  assert.ok(t.execArgv.includes(pathToFileURL(PRE).href), t.execArgv.join(' ')); assert.deepEqual(t.listeners, [0, 0, 0]); assert.deepEqual(left(r), []);
  const q = run(r, ['--no-warnings', '--import=./test/helpers/own-tmp.mjs', join(FIX, 'plain.mjs'), 'threads']); clean(q); assert.equal(q.stdout, ''); assert.equal(said(r, 'threads').code, 0);
});

test('§11 the folder name, its length and its mark', async () => {
  const { NAME_RE } = core(), r = room(), { kid, own, tmp, pid } = await waiting(r);
  assert.equal(Number(NAME_RE.exec(basename(own))?.[1]), pid); assert.equal(tmp, `${own}/t`); assert.ok(tmp.length - r.base.length <= 22);
  assert.deepEqual(readdirSync(own).sort(), ['owner', 't']); assert.equal(statSync(join(own, 'owner')).mode & 0o777, 0o600);
  const mark = JSON.parse(readFileSync(join(own, 'owner'), 'utf8')); if (!NO_PROC) assert.deepEqual(mark, { v: 1, pid, start: startOf(pid), ...real() }); assert.equal(mark.pid, pid); await stop(kid);
});
test('§11 a removal takes the mark last, never follows a link and never takes what it does not know', { skip: NO_LOCK }, () => {
  const { removeOwned, verdict, selfId } = core(), r = room();
  const locked = folder(r.base); mkdirSync(join(locked, 't/locked')); writeFileSync(join(locked, 't/locked/x'), 'x'); chmodSync(join(locked, 't/locked'), 0);
  assert.equal(removeOwned(locked), false); assert.ok(existsSync(join(locked, 'owner'))); chmodSync(join(locked, 't/locked'), 0o700); assert.equal(removeOwned(locked), true); assert.ok(!existsSync(locked));
  const midway = folder(r.base); rmSync(join(midway, 't'), { recursive: true }); assert.equal(verdict(midway, selfId()), 'remove'); clean(plain(r, 'noop')); assert.ok(!existsSync(midway));
  const extra = folder(r.base); writeFileSync(join(extra, 'more'), 'new'); assert.equal(removeOwned(extra), false); assert.equal(readFileSync(join(extra, 'more'), 'utf8'), 'new');
  const target = folder(r.dir), link = folder(r.base); rmSync(join(link, 't'), { recursive: true }); symlinkSync(join(target, 't'), join(link, 't')); assert.equal(removeOwned(link), true); assert.ok(whole(target));
  const inside = folder(r.base); symlinkSync(target, join(inside, 't/out')); assert.equal(removeOwned(inside), true); assert.ok(whole(target));
});
test('§11 npm test and npm run test:file carry the preload, and CONTRIBUTING.md says so', () => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const name of ['test', 'test:file']) assert.match(scripts[name] ?? '', /^node --no-warnings --test --import \.\/test\/helpers\/own-tmp\.mjs( |$)/, name);
  assert.match(readFileSync(join(ROOT, 'CONTRIBUTING.md'), 'utf8'), /npm run test:file -- /);
});

// 2027-01-01 (T-0425): a desk of a test had read the last lines of a real tmux window of the machine.
test('TST-T3 §12 a run has a tmux folder of its own, and a child gets it', () => {
  const env = { ...process.env, TMUX: '/tmp/zz,1,0', TMUX_PANE: '%1' }; delete env.DESK_TEST_TMP; delete env.TMUX_TMPDIR; const dir = mkdtempSync(join(tmpdir(), 'tst-t3-tmux-')); env.TMPDIR = dir;
  const say = "const c = require('node:child_process').execFileSync('sh', ['-c', 'echo \"$TMUX_TMPDIR|$TMUX|$TMUX_PANE\"'], { encoding: 'utf8' }); process.stdout.write(c)"; const r = spawnSync(process.execPath, ['--import', PRE, '-e', say], { env, encoding: 'utf8' });
  const [folder, tmux, pane] = r.stdout.trim().split('|'); assert.ok(folder.startsWith(`${dir}/ddt-`), r.stdout + r.stderr); assert.deepEqual([tmux, pane], ['', '']); rmSync(dir, { recursive: true, force: true });
});
