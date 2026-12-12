// FLW-T47 [sev:high] Dev Desk T-0122 W1: the pure system numbers and the sampler (src/system.mjs).
// Owner words (2026-12-13): "It need to also carry ... the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds."
// FLW-T47 a  parsePs reads Linux and macOS ps text into {pid,cpu,mem,cmd}, sorted, cut, args and home folders gone.
// FLW-T47 b  cpuPercent from two cpus() readings.
// FLW-T47 c  parseProcStat and topFromProc (Linux /proc ticks).
// FLW-T47 d  parseVmStat (macOS available bytes).
// FLW-T47 e  cleanSystem clamps, drops extra keys, cuts top, masks secrets, refuses without mem.total.
// FLW-T47 f  createSampler with fakes: macOS argv has no -e, Linux switches to /proc deltas, a failing exec never throws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePs, cleanCmd, cpuPercent, parseProcStat, topFromProc, parseVmStat, cleanSystem, createSampler } from '../src/system.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'system');
const fx = (f) => readFileSync(join(FIX, f), 'utf8');

test('FLW-T47 a parsePs: Linux text sorted by cpu then pid, cut to n, home path row is just the tool name, kworker stays whole', () => {
  const rows = parsePs(fx('ps-linux.txt'));
  assert.deepEqual(rows.map((r) => r.pid), [120, 133, 900, 410, 1, 777]);
  assert.deepEqual(rows[0], { pid: 120, cpu: 45.2, mem: 3.1, cmd: 'nodeapp' });
  assert.equal(rows[1].cmd, 'tool');
  assert.equal(rows.find((r) => r.pid === 410).cmd, 'kworker/0:1-events');
  assert.equal(rows.find((r) => r.pid === 777).cmd, 'idle thing');
  assert.doesNotMatch(JSON.stringify(rows), /--token|abc123secretvalue|\/home|someone/);
  assert.deepEqual(parsePs(fx('ps-linux.txt'), { n: 2 }).map((r) => r.pid), [120, 133]);
  assert.deepEqual(parsePs('PID %CPU %MEM COMMAND\ngarbage line\n  7  1.0  2.0 ok\n').map((r) => r.pid), [7]);
});

test('FLW-T47 a parsePs: macOS text, a name with spaces stays whole, a home path with args is just the tool', () => {
  const rows = parsePs(fx('ps-mac.txt'));
  assert.deepEqual(rows.map((r) => [r.pid, r.cmd]), [[222, 'WindowServer'], [444, 'tool'], [501, 'Google Chrome Helper'], [333, 'launchd']]);
  assert.doesNotMatch(JSON.stringify(rows), /api-key|zzzsecret|\/Users|someone/);
});

test('FLW-T47 a cleanCmd: control characters out, cut at 40, args cut, home folded then last part', () => {
  assert.equal(cleanCmd('a\u0007b\u0000c'), 'abc');
  assert.equal(cleanCmd('x'.repeat(60)).length, 40);
  assert.equal(cleanCmd('/home/someone/bin/tool --flag'), 'tool');
  assert.equal(cleanCmd('/usr/lib/foo/bar'), 'bar');
  assert.equal(cleanCmd('kworker/0:1-events'), 'kworker/0:1-events');
});

test('FLW-T47 b cpuPercent: busy delta over total delta across all cores, one decimal; null when missing or no time passed', () => {
  const c = (user, sys, idle) => ({ times: { user, nice: 0, sys, idle, irq: 0 } });
  const prev = [c(100, 100, 800), c(0, 0, 1000)], cur = [c(200, 150, 850), c(0, 0, 1200)];
  assert.equal(cpuPercent(prev, cur), 37.5);
  assert.equal(cpuPercent(prev, prev), null);
  assert.equal(cpuPercent(null, cur), null);
  assert.equal(cpuPercent(prev, undefined), null);
  assert.equal(cpuPercent([c(0, 0, 0)], [c(1, 0, 0)]), 100);
});

test('FLW-T47 c parseProcStat: ticks = utime + stime, rss field 24, comm may hold spaces and a close bracket; bad line is null', () => {
  assert.deepEqual(parseProcStat(fx('stat-100')), { pid: 100, comm: 'worker', ticks: 300, rssPages: 1000 });
  assert.deepEqual(parseProcStat(fx('stat-200')), { pid: 200, comm: 'my (odd) app', ticks: 75, rssPages: 2048 });
  assert.equal(parseProcStat('not a stat line'), null);
  assert.equal(parseProcStat(''), null);
});

test('FLW-T47 c topFromProc: 300 ticks in 30 s at 100 Hz is 10.0 percent, a new pid is 0, mem from pages, sorted and cut', () => {
  const m = (...files) => new Map(files.map((f) => { const s = parseProcStat(fx(f)); return [s.pid, { comm: s.comm, ticks: s.ticks, rssPages: s.rssPages }]; }));
  const prev = m('stat-300'); prev.set(100, { comm: 'worker', ticks: 0, rssPages: 1000 });
  const cur = m('stat-100', 'stat-200', 'stat-300');
  const opts = { dtMs: 30000, totalBytes: 4096 * 100000, hz: 100, pageSize: 4096 };
  const top = topFromProc(prev, cur, opts);
  assert.deepEqual(top, [
    { pid: 100, cpu: 10, mem: 1, cmd: 'worker' },
    { pid: 200, cpu: 0, mem: 2, cmd: 'my (odd) app' },
    { pid: 300, cpu: 0, mem: 0, cmd: 'kworker/0:1-eve' },
  ]);
  assert.deepEqual(topFromProc(prev, cur, { ...opts, n: 2 }).map((r) => r.pid), [100, 200]);
});

test('FLW-T47 d parseVmStat: page size times free + inactive + speculative + purgeable; garbage is null', () => {
  assert.equal(parseVmStat(fx('vm_stat.txt')), 16384 * (1000 + 2000 + 300 + 400));
  assert.equal(parseVmStat('hello'), null);
  assert.equal(parseVmStat(''), null);
});

test('FLW-T47 e cleanSystem: clamps, keeps only its keys, cuts top, masks a secret, refuses without mem.total', () => {
  const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 1.5, mem: 0.5, cmd: `p${i}` }));
  const raw = { cpu: 150, cores: 4, mem: { used: 9e9, total: 8e9 }, load: [1, 2, 3], top: top(30), extra: 'x', secret: 'y' };
  const c = cleanSystem(raw);
  assert.deepEqual(Object.keys(c).sort(), ['cores', 'cpu', 'load', 'mem', 'top']);
  assert.equal(c.cpu, 100);
  assert.deepEqual(c.mem, { used: 8e9, total: 8e9 });
  assert.equal(c.top.length, 10);
  assert.equal(cleanSystem(raw, { topN: 5 }).top.length, 5);
  assert.deepEqual(cleanSystem({ ...raw, load: [1, 'x', 3] }).load, []);
  assert.equal(cleanSystem({ ...raw, cores: 5000 }).cores, null);
  assert.equal(cleanSystem({ ...raw, cpu: -3 }).cpu, 0);
  const s = cleanSystem({ ...raw, top: [{ pid: 1, cpu: 1, mem: 1, cmd: 'sk-abcdefghijklmnop123' }, { pid: 'x', cpu: 1, mem: 1, cmd: 'bad pid' }] });
  assert.doesNotMatch(JSON.stringify(s), /sk-abcdefghijklmnop123/);
  assert.equal(s.top.length, 1);
  for (const bad of [null, 'x', {}, { mem: {} }, { mem: { total: 0 } }, { mem: { total: 'a' } }]) assert.equal(cleanSystem(bad), null);
});

// ---- sampler with fakes ----
const OSFAKE = (total, free) => {
  let n = 0;
  return { totalmem: () => total, freemem: () => free, loadavg: () => [0.123, 1.456, 2.789],
    cpus: () => { n += 1; const t = { user: n * 100, nice: 0, sys: 0, idle: n * 100, irq: 0 }; return [{ times: { ...t } }, { times: { ...t } }]; } };
};
function fakeExec(calls, map) {
  return async (file, args) => {
    calls.push([file, ...args]);
    const key = [file, ...args].join(' ');
    for (const [k, v] of Object.entries(map)) if (key.includes(k)) return { stdout: v, stderr: '' };
    throw new Error('no such command ' + key);
  };
}

test('FLW-T47 f sampler on darwin: ps argv has no -e, used RAM = total minus vm_stat available, cpu never null, loads rounded', async () => {
  const calls = [], waits = [];
  const total = 17179869184;
  const s = createSampler({ platform: 'darwin', os: OSFAKE(total, 1), now: () => 5000, wait: async (ms) => { waits.push(ms); },
    exec: fakeExec(calls, { 'ps ': fx('ps-mac.txt'), vm_stat: fx('vm_stat.txt') }) });
  const r = await s.sample();
  const ps = calls.find((c) => c[0] === 'ps');
  assert.deepEqual(ps.slice(1), ['-A', '-c', '-r', '-o', 'pid,pcpu,pmem,comm']);
  assert.ok(!ps.includes('-e'));
  assert.equal(r.at, 5000);
  assert.deepEqual(r.mem, { used: total - 16384 * 3700, total });
  assert.deepEqual(r.load, [0.12, 1.46, 2.79]);
  assert.equal(r.cores, 2);
  assert.equal(r.cpu, 50);
  assert.ok(waits.includes(500), 'first call waits 500 ms for a second reading');
  assert.deepEqual(r.top.map((x) => x.cmd), ['WindowServer', 'tool', 'Google Chrome Helper', 'launchd']);
});

test('FLW-T47 f sampler on linux: first call uses ps, the second reads /proc and gives deltas; never reads cmdline', async () => {
  const proc = mkdtempSync(join(tmpdir(), 'sys-proc-'));
  const put = (pid, file) => { mkdirSync(join(proc, String(pid)), { recursive: true }); writeFileSync(join(proc, String(pid), 'stat'), fx(file)); };
  put(100, 'stat-100'); put(200, 'stat-200');
  const calls = []; let t = 1_000_000;
  const s = createSampler({ platform: 'linux', procRoot: proc, os: OSFAKE(4096 * 100000, 1e6), now: () => t, wait: async () => {},
    exec: fakeExec(calls, { 'ps ': fx('ps-linux.txt'), 'CLK_TCK': '100\n', PAGESIZE: '4096\n' }) });
  const first = await s.sample();
  const ps1 = calls.find((c) => c[0] === 'ps');
  assert.deepEqual(ps1.slice(1), ['-e', '-o', 'pid,pcpu,pmem,comm', '--sort=-pcpu']);
  assert.equal(first.top[0].pid, 120);
  calls.length = 0; t += 30000;
  writeFileSync(join(proc, '100', 'stat'), fx('stat-100').replace(' 200 100 0 0 20', ' 400 200 0 0 20')); // +300 ticks
  const second = await s.sample();
  assert.equal(calls.filter((c) => c[0] === 'ps').length, 0, 'no ps once /proc deltas exist');
  assert.deepEqual(second.top[0], { pid: 100, cpu: 10, mem: 1, cmd: 'worker' });
  assert.equal(second.top.find((x) => x.pid === 200).cpu, 0);
  assert.equal(second.mem.total, 4096 * 100000);
  assert.equal(second.mem.used, 4096 * 100000 - 1e6);
});

test('FLW-T47 f sampler: every command failing and no /proc still resolves with empty top', async () => {
  for (const platform of ['linux', 'darwin']) {
    const s = createSampler({ platform, procRoot: join(tmpdir(), 'sys-no-such-proc-folder'), os: OSFAKE(1000, 400), wait: async () => {}, now: () => 1,
      exec: async () => { throw new Error('boom'); } });
    const r = await s.sample();
    assert.deepEqual(r.top, [], platform);
    assert.equal(r.mem.total, 1000);
    assert.ok(Number.isFinite(r.mem.used));
  }
});
