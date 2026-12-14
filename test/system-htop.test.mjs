// SYS-T1 [sev:high] Dev Desk T-0134 W1: the htop-style numbers of src/system.mjs (per-core CPU, swap, uptime, tasks, process table).
// Owner words (2026-12-14): "We needed to have a dedicated page for monitoring htop from Mac and on Q server onto this as a dedicated button. Taking inspiration from AC ERP design aspect, that is still missing."
// SYS-T1 a  corePercents: per-core busy share from two cpus() readings.
// SYS-T1 b  parseMeminfoSwap and parseSwapUsage: swap bytes on Linux and macOS.
// SYS-T1 c  procState, parsePsTime, parsePasswd.
// SYS-T1 d  parsePsWide: the macOS process table text.
// SYS-T1 e  procsFromProc and pickProcs: rows from /proc deltas and the cpu-or-mem union.
// SYS-T1 f  cleanSystem whitelists and bounds every new key.
// SYS-T1 g  createSampler on Linux (24 cores, temp /proc).
// SYS-T1 h  createSampler on macOS (10 cores, fake ps).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const S = await import('../src/system.mjs');
const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'system');
const fx = (f) => readFileSync(join(FIX, f), 'utf8');
const call = (name, ...a) => { assert.equal(typeof S[name], 'function', `${name} is exported`); return S[name](...a); };
const c = (user, sys, idle) => ({ times: { user, nice: 0, sys, idle, irq: 0 } });

// ---- a ----
test('SYS-T1 a corePercents: 4 cores give 25, 50, 75, 100; an idle core is 0; null for missing, empty or unequal lengths', () => {
  const prev = [c(0, 0, 0), c(0, 0, 0), c(0, 0, 0), c(0, 0, 0)];
  const cur = [c(25, 0, 75), c(30, 20, 50), c(50, 25, 25), c(100, 0, 0)];
  assert.deepEqual(call('corePercents', prev, cur), [25, 50, 75, 100]);
  assert.deepEqual(call('corePercents', cur, cur), [0, 0, 0, 0]);
  assert.deepEqual(call('corePercents', [c(0, 0, 0)], [c(1, 0, 2)]), [33.3]);
  assert.equal(call('corePercents', null, cur), null);
  assert.equal(call('corePercents', prev, undefined), null);
  assert.equal(call('corePercents', [], []), null);
  assert.equal(call('corePercents', prev, cur.slice(0, 3)), null);
});

test('SYS-T1 a corePercents: a core that goes backwards is clamped to 0', () => {
  assert.deepEqual(call('corePercents', [c(500, 0, 0)], [c(100, 0, 100)]), [0]);
});

// ---- b ----
test('SYS-T1 b parseMeminfoSwap: kB lines to bytes; total 0 is 0 and 0; missing line or garbage is null', () => {
  assert.deepEqual(call('parseMeminfoSwap', fx('meminfo.txt')), { used: 2147483648, total: 8589930496 });
  assert.deepEqual(call('parseMeminfoSwap', 'SwapTotal: 0 kB\nSwapFree: 0 kB\n'), { used: 0, total: 0 });
  assert.equal(call('parseMeminfoSwap', 'SwapTotal: 100 kB\n'), null);
  assert.equal(call('parseMeminfoSwap', 'MemTotal: 5 kB\n'), null);
  assert.equal(call('parseMeminfoSwap', 'SwapTotal: lots kB\nSwapFree: 1 kB\n'), null);
  assert.equal(call('parseMeminfoSwap', ''), null);
  assert.equal(call('parseMeminfoSwap', undefined), null);
});

test('SYS-T1 b parseSwapUsage: K, M and G units to bytes; garbage and empty are null', () => {
  assert.deepEqual(call('parseSwapUsage', fx('swapusage.txt')), { used: 1074266112, total: 2147483648 });
  assert.deepEqual(call('parseSwapUsage', 'total = 1.5G  used = 512K  free = 1G'), { used: 524288, total: 1610612736 });
  assert.deepEqual(call('parseSwapUsage', 'total = 0.00M  used = 0.00M  free = 0.00M'), { used: 0, total: 0 });
  assert.equal(call('parseSwapUsage', 'total = 2048.00M'), null);
  assert.equal(call('parseSwapUsage', 'hello'), null);
  assert.equal(call('parseSwapUsage', ''), null);
  assert.equal(call('parseSwapUsage', null), null);
});

// ---- c ----
test('SYS-T1 c procState: the letter after the LAST close bracket; empty when absent', () => {
  assert.equal(call('procState', fx('stat-100')), 'S');
  assert.equal(call('procState', fx('stat-200')), 'S');
  assert.equal(call('procState', '7 (a) b) R 1 1 1'), 'R');
  assert.equal(call('procState', '7 (zombie) Z 1'), 'Z');
  assert.equal(call('procState', 'no brackets here'), '');
  assert.equal(call('procState', '7 (x)'), '');
  assert.equal(call('procState', ''), '');
});

test('SYS-T1 c parsePsTime: M:SS.cc, H:MM:SS and D-HH:MM:SS to whole seconds; garbage is null', () => {
  assert.equal(call('parsePsTime', '0:01.23'), 1);
  assert.equal(call('parsePsTime', '123:45.67'), 7425);
  assert.equal(call('parsePsTime', '1:02:03'), 3723);
  assert.equal(call('parsePsTime', '2-03:04:05'), 183845);
  assert.equal(call('parsePsTime', '0:00.00'), 0);
  assert.equal(call('parsePsTime', 'abc'), null);
  assert.equal(call('parsePsTime', ''), null);
  assert.equal(call('parsePsTime', undefined), null);
});

test('SYS-T1 c parsePasswd: uid (a number) to name; bad lines skipped', () => {
  const m = call('parsePasswd', 'root:x:0:0:root:/root:/bin/bash\ntester:x:1234:1234::/h:/bin/sh\nbad line\n:x:abc:1::\nnoid:x::1\n');
  assert.equal(m.get(0), 'root');
  assert.equal(m.get(1234), 'tester');
  assert.equal(m.size, 2);
  assert.equal(call('parsePasswd', '').size, 0);
  assert.equal(call('parsePasswd', null).size, 0);
});

// ---- d ----
test('SYS-T1 d parsePsWide: 30 rows; name with spaces whole; home path and args gone; rss in bytes; state one letter; times in seconds', () => {
  const rows = call('parsePsWide', fx('ps-mac-wide.txt'));
  assert.equal(rows.length, 30);
  const by = (pid) => rows.find((r) => r.pid === pid);
  assert.deepEqual(by(1001), { pid: 1001, user: 'root', state: 'S', cpu: 45, mem: 0.3, rss: 20971520, time: 1, cmd: 'proc1' });
  assert.equal(by(1002).cmd, 'Google Chrome Helper');
  assert.equal(by(1002).state, 'R');
  assert.equal(by(1003).cmd, 'tool');
  assert.equal(by(1003).time, 6225);
  assert.equal(by(1003).rss, 61440 * 1024);
  assert.equal(by(1003).user, '_windowserver');
  assert.doesNotMatch(JSON.stringify(rows), /api-key|zzzsecret|\/Users|someone/);
  for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ['cmd', 'cpu', 'mem', 'pid', 'rss', 'state', 'time', 'user']);
});

test('SYS-T1 d parsePsWide: the 4-column legacy text, a wrong header, garbage and empty give []', () => {
  assert.deepEqual(call('parsePsWide', fx('ps-mac.txt')), []);
  assert.deepEqual(call('parsePsWide', '  PID  %CPU %MEM COMMAND\n 1 2 3 x\n'), []);
  assert.deepEqual(call('parsePsWide', 'garbage'), []);
  assert.deepEqual(call('parsePsWide', ''), []);
  assert.deepEqual(call('parsePsWide', undefined), []);
});

// ---- e ----
test('SYS-T1 e procsFromProc: cpu from ticks, time in seconds, rss bytes, mem percent, state and cmd; a new pid has cpu 0', () => {
  const ent = (f, state) => { const s = S.parseProcStat(fx(f)); return [s.pid, { comm: s.comm, ticks: s.ticks, rssPages: s.rssPages, state }]; };
  const prev = new Map([[100, { comm: 'worker', ticks: 0, rssPages: 1000, state: 'S' }]]);
  const cur = new Map([ent('stat-100', 'R'), ent('stat-200', 'S')]);
  const rows = call('procsFromProc', prev, cur, { dtMs: 30000, totalBytes: 4096 * 100000, hz: 100, pageSize: 4096 });
  const by = (pid) => rows.find((r) => r.pid === pid);
  assert.equal(rows.length, 2);
  assert.deepEqual(by(100), { pid: 100, state: 'R', cpu: 10, mem: 1, rss: 4096000, time: 3, cmd: 'worker' });
  assert.deepEqual(by(200), { pid: 200, state: 'S', cpu: 0, mem: 2, rss: 8388608, time: 0, cmd: 'my (odd) app' });
});

test('SYS-T1 e pickProcs: union of top n by cpu and top n by mem, no duplicates, cpu desc then pid asc, max 2n', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ pid: i + 1, cpu: 50 - i, mem: 0.1, cmd: 'p' + i }));
  rows[8].mem = 9; rows[9].mem = 8; rows[7].mem = 7; // pids 9, 10, 8 are low cpu, high mem
  assert.deepEqual(call('pickProcs', rows, 3).map((r) => r.pid), [1, 2, 3, 8, 9, 10]);
  const same = rows.map((r, i) => ({ ...r, mem: 20 - i })); // mem order = cpu order
  assert.deepEqual(call('pickProcs', same, 3).map((r) => r.pid), [1, 2, 3]);
  assert.equal(call('pickProcs', rows, 50).length, 10);
  assert.deepEqual(call('pickProcs', [], 5), []);
  assert.equal(S.PROC_MAX, 50);
});

// ---- f ----
const mem = { used: 1e9, total: 8e9 };
const base = { cpu: 10, cores: 4, mem, load: [1, 2, 3], top: [] };
const prow = (o = {}) => ({ pid: 5, user: 'root', state: 'S', cpu: 1.5, mem: 0.5, rss: 4096, time: 12, cmd: 'tool', ...o });
const keysOf = (o) => Object.keys(o).sort();

test('SYS-T1 f cleanSystem (guard): an old payload with unknown keys still gives exactly the five old keys', () => {
  assert.deepEqual(keysOf(S.cleanSystem({ ...base, extra: 'x', secret: 'y' })), ['cores', 'cpu', 'load', 'mem', 'top']);
});

test('SYS-T1 f cleanSystem perCore: 1..1024 finite numbers kept, clamped 0-100, one decimal; else dropped', () => {
  assert.deepEqual(call('cleanSystem', { ...base, perCore: [150, -3, 12.34] }).perCore, [100, 0, 12.3]);
  assert.equal(call('cleanSystem', { ...base, perCore: Array(1024).fill(5) }).perCore.length, 1024);
  for (const bad of [Array(1025).fill(5), [], [1, 'a'], [1, NaN], 'x', { 0: 1 }, null]) assert.equal('perCore' in call('cleanSystem', { ...base, perCore: bad }), false, JSON.stringify(bad)?.slice(0, 20));
});

test('SYS-T1 f cleanSystem swap: used clamped to 0..total; total above 2^50, negative, non-number or not an object drops the key', () => {
  assert.deepEqual(call('cleanSystem', { ...base, swap: { used: 5, total: 10 } }).swap, { used: 5, total: 10 });
  assert.deepEqual(call('cleanSystem', { ...base, swap: { used: 20, total: 10 } }).swap, { used: 10, total: 10 });
  assert.deepEqual(call('cleanSystem', { ...base, swap: { used: 'x', total: 10 } }).swap, { used: 0, total: 10 });
  assert.deepEqual(call('cleanSystem', { ...base, swap: { used: 0, total: 0 } }).swap, { used: 0, total: 0 });
  assert.deepEqual(call('cleanSystem', { ...base, swap: { used: 1, total: 2 ** 50 } }).swap, { used: 1, total: 2 ** 50 });
  for (const bad of [{ used: 1, total: 2 ** 51 }, { used: 1, total: -1 }, { used: 1, total: 'a' }, 'x', 5, null]) assert.equal('swap' in call('cleanSystem', { ...base, swap: bad }), false, JSON.stringify(bad));
});

test('SYS-T1 f cleanSystem uptime: whole seconds up to 10 years; 4e8, negative or text dropped', () => {
  assert.equal(call('cleanSystem', { ...base, uptime: 93784.9 }).uptime, 93784);
  assert.equal(call('cleanSystem', { ...base, uptime: 0 }).uptime, 0);
  assert.equal(call('cleanSystem', { ...base, uptime: 315360000 }).uptime, 315360000);
  for (const bad of [4e8, -1, 'x', NaN, null]) assert.equal('uptime' in call('cleanSystem', { ...base, uptime: bad }), false, String(bad));
});

test('SYS-T1 f cleanSystem tasks: integer 0..1000000; 1.5, negative, 1000001 or text dropped', () => {
  assert.equal(call('cleanSystem', { ...base, tasks: 612 }).tasks, 612);
  assert.equal(call('cleanSystem', { ...base, tasks: 0 }).tasks, 0);
  assert.equal(call('cleanSystem', { ...base, tasks: 1000000 }).tasks, 1000000);
  for (const bad of [1.5, -1, 1000001, '5', NaN]) assert.equal('tasks' in call('cleanSystem', { ...base, tasks: bad }), false, String(bad));
});

test('SYS-T1 f cleanSystem procs: a row has exactly 8 keys, values bounded, unknown row keys dropped', () => {
  const r = call('cleanSystem', { ...base, procs: [prow({ extra: 'x', secretKey: 1 })] }).procs;
  assert.deepEqual(r, [{ pid: 5, user: 'root', state: 'S', cpu: 1.5, mem: 0.5, rss: 4096, time: 12, cmd: 'tool' }]);
  assert.deepEqual(keysOf(r[0]), ['cmd', 'cpu', 'mem', 'pid', 'rss', 'state', 'time', 'user']);
  const g = (o) => call('cleanSystem', { ...base, procs: [prow(o)] }).procs[0];
  assert.equal(g({ cpu: 200000 }).cpu, 102400);
  assert.equal(g({ cpu: 12.34 }).cpu, 12.3);
  assert.equal(g({ mem: 150 }).mem, 100);
  assert.equal(g({ user: 'bad user!' }).user, '');
  assert.equal(g({ user: 'good.user-1_x' }).user, 'good.user-1_x');
  assert.equal(g({ user: 'u'.repeat(33) }).user, '');
  assert.equal(g({ state: 'Ss' }).state, 'S');
  assert.equal(g({ state: '1' }).state, '');
  assert.equal(g({ rss: 2 ** 51 }).rss, null);
  assert.equal(g({ rss: 1234.7 }).rss, 1234);
  assert.equal(g({ rss: 'x' }).rss, null);
  assert.equal(g({ time: -5 }).time, null);
  assert.equal(g({ time: 7.9 }).time, 7);
});

test('SYS-T1 f cleanSystem procs: a secret in cmd is masked, bad rows dropped, 80 rows cut to 50, none valid drops the key', () => {
  const sec = call('cleanSystem', { ...base, procs: [prow({ cmd: 'sk-abcdefghijklmnop123' })] });
  assert.doesNotMatch(JSON.stringify(sec), /sk-abcdefghijklmnop123/);
  const rows = Array.from({ length: 80 }, (_, i) => prow({ pid: i + 1 }));
  assert.equal(call('cleanSystem', { ...base, procs: rows }).procs.length, 50);
  const mixed = call('cleanSystem', { ...base, procs: [prow({ pid: 'x' }), prow({ pid: 0 }), prow({ cpu: NaN }), prow({ mem: 'a' }), null, prow({ pid: 9 })] }).procs;
  assert.deepEqual(mixed.map((p) => p.pid), [9]);
  assert.equal('procs' in call('cleanSystem', { ...base, procs: [] }), false);
  assert.equal('procs' in call('cleanSystem', { ...base, procs: [prow({ pid: 'x' })] }), false);
  assert.equal('procs' in call('cleanSystem', { ...base, procs: 'x' }), false);
});

test('SYS-T1 f cleanSystem: every new key present gives the five old keys plus the five new, nothing else', () => {
  const r = call('cleanSystem', { ...base, perCore: [1, 2], swap: { used: 1, total: 2 }, uptime: 5, tasks: 3, procs: [prow()], extra: 1 });
  assert.deepEqual(keysOf(r), ['cores', 'cpu', 'load', 'mem', 'perCore', 'procs', 'swap', 'tasks', 'top', 'uptime']);
});

// ---- sampler rigs ----
function osFake({ cores, total, free, withUptime = true }) {
  let n = 0;
  const o = { totalmem: () => total, freemem: () => free, loadavg: () => [0.5, 1, 2],
    cpus: () => { n += 1; return Array.from({ length: cores }, (_, i) => { const busy = ((i % 4) + 1) * 25; return { times: { user: n * busy, nice: 0, sys: 0, idle: n * (100 - busy), irq: 0 } }; }); } };
  if (withUptime) o.uptime = () => 93784;
  return o;
}
const wantCores = (n) => Array.from({ length: n }, (_, i) => ((i % 4) + 1) * 25);
function fakeExec(calls, map) {
  return async (file, args) => {
    calls.push([file, ...args]);
    const key = [file, ...args].join(' ');
    for (const [k, v] of Object.entries(map)) if (key.includes(k)) return { stdout: v, stderr: '' };
    throw new Error('no such command ' + key);
  };
}
const statLine = (pid, comm, state, utime, rss) => `${pid} (${comm}) ${state} 1 1 1 0 -1 4194560 100 0 0 0 ${utime} 0 0 0 20 0 1 0 5000 1000000 ${rss} 18446744073709551615 0 0 0 0 0 0 0 0 0 0 0 0 17 0 0 0 0 0 0`;
function linuxRig() {
  const proc = mkdtempSync(join(tmpdir(), 'sys-htop-proc-'));
  for (let i = 1; i <= 30; i++) { mkdirSync(join(proc, String(100 + i))); writeFileSync(join(proc, String(100 + i), 'stat'), statLine(100 + i, 'proc' + i, i === 1 ? 'R' : 'S', i === 1 ? 1500 : 10 * i, i === 1 ? 1000 : 10)); }
  writeFileSync(join(proc, 'meminfo'), fx('meminfo.txt'));
  const passwd = join(proc, 'passwd-fixture'); // not a numeric folder, so it is never a process
  writeFileSync(passwd, `root:x:0:0:root:/root:/bin/bash\ntester:x:${process.getuid()}:${process.getuid()}::/h:/bin/sh\n`);
  return { proc, passwd };
}
const TOTAL = 4096 * 100000;

// ---- g ----
test('SYS-T1 g sampler linux: second sample has 24 per-core values, swap, uptime, tasks and a process table with user, state, rss, time', async () => {
  const { proc, passwd } = linuxRig(); const calls = []; let t = 1_000_000;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, os: osFake({ cores: 24, total: TOTAL, free: 1e6 }), now: () => t, wait: async () => {},
    exec: fakeExec(calls, { 'ps ': fx('ps-linux.txt'), CLK_TCK: '100\n', PAGESIZE: '4096\n' }) });
  await s.sample();
  t += 30000;
  writeFileSync(join(proc, '101', 'stat'), statLine(101, 'proc1', 'R', 1800, 1000)); // +300 ticks in 30 s = 10 percent
  const r = await s.sample();
  assert.deepEqual(r.perCore, wantCores(24));
  assert.deepEqual(r.swap, { used: 2147483648, total: 8589930496 });
  assert.equal(r.uptime, 93784);
  assert.equal(r.tasks, 30);
  assert.ok(r.procs.length > 0 && r.procs.length <= 50);
  assert.deepEqual(r.procs[0], { pid: 101, user: 'tester', state: 'R', cpu: 10, mem: 1, rss: 4096000, time: 18, cmd: 'proc1' });
  for (const p of r.procs) assert.deepEqual(Object.keys(p).sort(), ['cmd', 'cpu', 'mem', 'pid', 'rss', 'state', 'time', 'user']);
  assert.deepEqual(Object.keys(r).sort(), ['at', 'cores', 'cpu', 'load', 'mem', 'perCore', 'procs', 'swap', 'tasks', 'top', 'uptime']);
});

test('SYS-T1 g sampler linux: the passwd file is read once; a third sample after it is gone still names the user', async () => {
  const { proc, passwd } = linuxRig(); let t = 1_000_000;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, os: osFake({ cores: 4, total: TOTAL, free: 1e6 }), now: () => t, wait: async () => {},
    exec: fakeExec([], { 'ps ': fx('ps-linux.txt'), CLK_TCK: '100\n', PAGESIZE: '4096\n' }) });
  await s.sample(); t += 30000; const two = await s.sample();
  assert.equal(two.procs[0].user, 'tester');
  unlinkSync(passwd); t += 30000;
  assert.equal((await s.sample()).procs[0].user, 'tester');
});

test('SYS-T1 g sampler linux (guard): the second sample makes zero ps calls and no cmdline file exists or is needed', async () => {
  const { proc, passwd } = linuxRig(); const calls = []; let t = 1_000_000;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, os: osFake({ cores: 24, total: TOTAL, free: 1e6, withUptime: false }), now: () => t, wait: async () => {},
    exec: fakeExec(calls, { 'ps ': fx('ps-linux.txt'), CLK_TCK: '100\n', PAGESIZE: '4096\n' }) });
  await s.sample(); calls.length = 0; t += 30000;
  const r = await s.sample();
  assert.equal(calls.filter((x) => x[0] === 'ps').length, 0);
  assert.equal(r.top[0].pid >= 101, true);
  assert.equal(mkdirOk(join(proc, '101', 'cmdline')), false);
});
const mkdirOk = (p) => { try { readFileSync(p); return true; } catch { return false; } };

// ---- h ----
test('SYS-T1 h sampler darwin: 10 per-core values, swap from sysctl, procs from the wide ps; legacy ps first, no -e anywhere', async () => {
  const calls = []; const total = 17179869184;
  const s = S.createSampler({ platform: 'darwin', os: osFake({ cores: 10, total, free: 1 }), now: () => 5000, wait: async () => {},
    exec: fakeExec(calls, { 'rss,state,time,user': fx('ps-mac-wide.txt'), 'ps ': fx('ps-mac.txt'), 'vm.swapusage': fx('swapusage.txt'), vm_stat: fx('vm_stat.txt') }) });
  const r = await s.sample();
  assert.deepEqual(r.perCore, wantCores(10));
  assert.deepEqual(r.swap, { used: 1074266112, total: 2147483648 });
  assert.equal(r.uptime, 93784);
  assert.equal(r.tasks, 30);
  assert.equal(r.procs.length, 30);
  assert.deepEqual(r.procs.find((p) => p.pid === 1001), { pid: 1001, user: 'root', state: 'S', cpu: 45, mem: 0.3, rss: 20971520, time: 1, cmd: 'proc1' });
  assert.deepEqual(r.top.map((x) => x.cmd), ['WindowServer', 'tool', 'Google Chrome Helper', 'launchd']);
  const ps = calls.filter((x) => x[0] === 'ps');
  assert.deepEqual(ps[0].slice(1), ['-A', '-c', '-r', '-o', 'pid,pcpu,pmem,comm']);
  assert.deepEqual(ps[1].slice(1), ['-A', '-c', '-o', 'pid,pcpu,pmem,rss,state,time,user,comm']);
  assert.equal(ps.length, 2);
  assert.ok(calls.every((x) => !x.includes('-e')));
  assert.ok(calls.indexOf(ps[1]) < calls.findIndex((x) => x[0] === 'vm_stat'));
});

test('SYS-T1 h sampler darwin (guard): every command failing still resolves with the old keys and no procs or swap; same on linux', async () => {
  for (const platform of ['darwin', 'linux']) {
    const s = S.createSampler({ platform, procRoot: join(tmpdir(), 'sys-htop-no-such-proc'), passwdFile: join(tmpdir(), 'sys-htop-no-passwd'), os: osFake({ cores: 2, total: 1000, free: 400 }), wait: async () => {}, now: () => 1,
      exec: async () => { throw new Error('boom'); } });
    const r = await s.sample();
    assert.deepEqual(r.top, [], platform);
    assert.equal(r.mem.total, 1000);
    assert.equal(r.swap, undefined, platform);
    assert.equal(r.procs, undefined, platform);
  }
});

// ---- added after check r1 (mutants M1, M7 stayed green) ----
test('SYS-T1 a2 corePercents: idle going backwards while busy grows is held at 100; busy going backwards is held at 0', () => {
  assert.deepEqual(call('corePercents', [c(100, 0, 500)], [c(500, 0, 200)]), [100]);
  assert.deepEqual(call('corePercents', [c(500, 0, 0)], [c(100, 0, 600)]), [0]);
});

test('SYS-T1 d2 parsePsWide: a wrong or short header over valid 8-column rows gives [], not rows', () => {
  const body = fx('ps-mac-wide.txt').split('\n').slice(1).join('\n');
  assert.equal(call('parsePsWide', fx('ps-mac-wide.txt')).length, 30);
  assert.deepEqual(call('parsePsWide', '  PID  %CPU %MEM COMMAND\n' + body), []);
  assert.deepEqual(call('parsePsWide', '  PID  %CPU %MEM    RSS STAT      TIME COMM\n' + body), []);
  assert.deepEqual(call('parsePsWide', body), []);
});
