// SYS-T5 [sev:high] Dev Desk T-0158: btop-style machine numbers in src/system.mjs (disk, net, gpu, memory pressure, process groups).
// Owner words (2026-12-21): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T5 a  parseMounts: real file systems only, one row per device; sizes come from an injected statfs.
// SYS-T5 b  parseDfK: macOS df -k; /dev/ devices; /System/Volumes/Data shown as "/", and /Volumes/*.
// SYS-T5 c  parseNetDev + netRate: Linux byte totals (lo, docker*, veth*, br-* skipped); rate never negative.
// SYS-T5 d  parseNetstatIb + netRate: macOS byte totals from the <Link#> row of en* only.
// SYS-T5 e  parseNvidiaSmi: the csv rows; an absent binary gives no gpu key.
// SYS-T5 f  parseMemoryPressure: the macOS "memory free percentage" line.
// SYS-T5 g  PROC_GROUPS, groupOf by the whole cleaned name, groupCounts, group rows in procs, all-zero = no groups key.
// SYS-T5 h  cleanSystem whitelists and bounds disk, net, gpu, pressure, groups, procs[].group; old payloads unchanged.
// SYS-T5 i  Linux sampler on a temp /proc (24 cores, load 48, mounts, net/dev, fake nvidia-smi): disk, net, gpu, groups.
// SYS-T5 j  darwin sampler with a fake exec: disk, net, pressure; the two ps calls stay first; no -e.
// SYS-T5 k  maxGapMs: a sample after a longer gap restarts as a first sample (no net, waits again).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const S = await import('../src/system.mjs');
const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'system');
const fx = (f) => readFileSync(join(FIX, f), 'utf8');
const call = (name, ...a) => { assert.equal(typeof S[name], 'function', `${name} is exported`); return S[name](...a); };
const keysOf = (o) => Object.keys(o).sort();
const GROUPS = ['chrome', 'claude', 'docker', 'node', 'postgres'];
const GB = 1024;

// A statfs answer that works with or without await. bfree equals bavail, so either "used" rule gives the same number.
const fs4k = (blocks, free) => { const r = { bsize: 4096, blocks, bfree: free, bavail: free }; return Object.assign({ ...r }, { then: (ok) => ok(r) }); };

// ---- a ----
test('SYS-T5 a parseMounts: ext4 and xfs devices kept, one row per device (the docker bind of /dev/sda2 dropped); proc, tmpfs, overlay, cgroup and snap squashfs left out', () => {
  const rows = call('parseMounts', fx('mounts.txt'));
  assert.ok(Array.isArray(rows));
  assert.deepEqual(rows.map((r) => r.mount), ['/', '/data']);
  assert.deepEqual(call('parseMounts', ''), []);
  assert.deepEqual(call('parseMounts', 'proc /proc proc rw 0 0\ntmpfs /run tmpfs rw 0 0\n'), []);
});

test('SYS-T5 a mountSizes: used and total from bsize, blocks, bfree of the injected statfs; a failing statfs drops that row', async () => {
  const seen = [];
  const statfs = (p) => { seen.push(p); if (p === '/data') throw new Error('EACCES'); return fs4k(1000000, 250000); };
  const rows = await call('mountSizes', call('parseMounts', fx('mounts.txt')), { statfs });
  assert.deepEqual(rows, [{ mount: '/', used: 750000 * 4096, total: 1000000 * 4096 }]);
  assert.deepEqual(seen.sort(), ['/', '/data']);
});

// ---- b ----
test('SYS-T5 b parseDfK: the Data volume is "/", an external disk under /Volumes keeps its spaced name; the sealed "/", devfs, VM, Preboot, map rows are left out; KiB to bytes', () => {
  assert.deepEqual(call('parseDfK', fx('df-k-mac.txt')), [
    { mount: '/', used: 160000000 * GB, total: 482797652 * GB },
    { mount: '/Volumes/Backup Disk', used: 400000000 * GB, total: 976000000 * GB },
  ]);
  assert.deepEqual(call('parseDfK', ''), []);
  assert.deepEqual(call('parseDfK', 'garbage line\n'), []);
});

// ---- c ----
test('SYS-T5 c parseNetDev: rx and tx totals of eno1 and wlp2s0 only (lo, docker0, veth*, br-* skipped); a glued "eno1:5000000000" parses', () => {
  assert.deepEqual(call('parseNetDev', fx('net-dev-1.txt')), { rx: 5001000000, tx: 2000500000 });
  assert.deepEqual(call('parseNetDev', fx('net-dev-2.txt')), { rx: 5031000000, tx: 2003500000 });
});

test('SYS-T5 c netRate: bytes per second from two totals; a counter that goes back gives 0, never negative; no previous or no time gives nothing', () => {
  const a = call('parseNetDev', fx('net-dev-1.txt')), b = call('parseNetDev', fx('net-dev-2.txt'));
  assert.deepEqual(call('netRate', a, b, 30000), { rx: 1000000, tx: 100000 });
  assert.deepEqual(call('netRate', { rx: 100, tx: 100 }, { rx: 1100, tx: 600 }, 2000), { rx: 500, tx: 250 });
  const back = call('netRate', b, a, 30000);
  assert.ok(back.rx >= 0 && back.tx >= 0, JSON.stringify(back));
  assert.deepEqual(back, { rx: 0, tx: 0 });
  assert.equal(call('netRate', null, b, 30000) ?? null, null);
  assert.equal(call('netRate', a, b, 0) ?? null, null);
});

// ---- d ----
test('SYS-T5 d parseNetstatIb: sums Ibytes and Obytes of the <Link#> rows of en0, en1, en5*; the second en0 row, lo0, bridge0, utun0 and gif0* are left out', () => {
  assert.deepEqual(call('parseNetstatIb', fx('netstat-ib-1.txt')), { rx: 4002000000, tx: 301000000 });
  const two = call('parseNetstatIb', fx('netstat-ib-2.txt'));
  assert.deepEqual(two, { rx: 4012000000, tx: 303000000 });
  assert.deepEqual(call('netRate', call('parseNetstatIb', fx('netstat-ib-1.txt')), two, 10000), { rx: 1000000, tx: 200000 });
});

// ---- e ----
test('SYS-T5 e parseNvidiaSmi: two gpus; name, util, memory and temp; "[N/A]" temp is null; empty text gives no rows', () => {
  const g = call('parseNvidiaSmi', fx('nvidia-smi.csv'));
  assert.equal(g.length, 2);
  assert.equal(g[0].name, 'NVIDIA GeForce RTX 3090');
  assert.equal(g[0].util, 45);
  assert.equal(g[0].temp, 61);
  // memory in bytes (the csv prints MiB; builder W1 contract via lead 12-21)
  const mib = 1024 * 1024;
  assert.equal(g[0].memTotal, 24576 * mib);
  assert.equal(g[0].memUsed, 10240 * mib);
  assert.ok(g[1].name.startsWith('NVIDIA RTX A2000'));
  assert.equal(g[1].util, 0);
  assert.equal(g[1].temp, null);
  const none = call('parseNvidiaSmi', '');
  assert.ok(none == null || none.length === 0);
});

// ---- f ----
test('SYS-T5 f parseMemoryPressure: 63 from the "System-wide memory free percentage: 63%" line; empty or no line is null', () => {
  assert.equal(call('parseMemoryPressure', fx('memory-pressure.txt')), 63);
  assert.equal(call('parseMemoryPressure', ''), null);
  assert.equal(call('parseMemoryPressure', 'Pages free: 5\n'), null);
  assert.equal(call('parseMemoryPressure', undefined), null);
});

// ---- g ----
test('SYS-T5 g PROC_GROUPS holds the five groups; groupOf matches the whole cleaned name only', () => {
  assert.ok(S.PROC_GROUPS, 'PROC_GROUPS is exported');
  const names = Array.isArray(S.PROC_GROUPS) ? [...S.PROC_GROUPS] : Object.keys(S.PROC_GROUPS);
  assert.deepEqual(names.map(String).sort(), GROUPS);
  assert.equal(call('groupOf', 'claude'), 'claude');
  assert.equal(call('groupOf', 'node'), 'node');
  assert.equal(call('groupOf', 'MainThread'), 'node');
  assert.equal(call('groupOf', 'postgres'), 'postgres');
  assert.equal(call('groupOf', 'dockerd'), 'docker');
  assert.equal(call('groupOf', 'Google Chrome Helper'), 'chrome');
  // real QServer comm names (ps -e -o comm=, 12-21)
  for (const [name, want] of [['node (vitest 1)', 'node'], ['claude.exe', 'claude'], ['chrome_crashpad', 'chrome'], ['containerd-shim', 'docker'], ['Docker Desktop', 'docker']]) assert.equal(call('groupOf', name), want, name);
  // builder note 1: ps-linux.txt holds nodeapp and pgserver; they are not node or postgres.
  for (const no of ['nodeapp', 'pgserver', 'python3', 'tool', '', undefined]) assert.equal(call('groupOf', no) ?? null, null, String(no));
  // "claude" only in the argument text: the cleaned name is python3, so no group.
  assert.equal(call('groupOf', S.cleanCmd('/usr/bin/python3 /srv/claude/run.py --claude')) ?? null, null);
});

test('SYS-T5 g groupCounts: n, cpu and mem summed per group over every row; rows in no group are not counted; no grouped row = every n 0 or nothing', () => {
  const rows = [
    { pid: 1, cpu: 10.5, mem: 1.5, cmd: 'node' }, { pid: 2, cpu: 4.5, mem: 0.5, cmd: 'MainThread' },
    { pid: 3, cpu: 20, mem: 3, cmd: 'claude' }, { pid: 4, cpu: 1, mem: 2, cmd: 'postgres' },
    { pid: 5, cpu: 99, mem: 9, cmd: 'nodeapp' }, { pid: 6, cpu: 50, mem: 5, cmd: 'pgserver' },
  ];
  const g = call('groupCounts', rows);
  assert.deepEqual(g.node, { n: 2, cpu: 15, mem: 2 });
  assert.deepEqual(g.claude, { n: 1, cpu: 20, mem: 3 });
  assert.deepEqual(g.postgres, { n: 1, cpu: 1, mem: 2 });
  for (const k of ['chrome', 'docker']) assert.deepEqual(g[k], { n: 0, cpu: 0, mem: 0 }, k);
  for (const k of Object.keys(g)) assert.ok(GROUPS.includes(k), k);
  const zero = call('groupCounts', [{ pid: 9, cpu: 5, mem: 5, cmd: 'tool' }]);
  assert.equal(zero, null);
  assert.deepEqual(keysOf(g), GROUPS);
});

// ---- h ----
const base = { cpu: 10, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [1, 2, 3], top: [] };
const prow = (o = {}) => ({ pid: 5, user: 'root', state: 'S', cpu: 1.5, mem: 0.5, rss: 4096, time: 12, cmd: 'tool', ...o });
const PROW_KEYS = ['cmd', 'cpu', 'mem', 'pid', 'rss', 'state', 'time', 'user'];
const clean = (o) => call('cleanSystem', { ...base, ...o });
const gzero = () => Object.fromEntries(GROUPS.map((k) => [k, { n: 0, cpu: 0, mem: 0 }]));

test('SYS-T5 h cleanSystem (guard): an old payload gives exactly the five old keys; a proc row with no group keeps exactly 8 keys', () => {
  assert.deepEqual(keysOf(call('cleanSystem', { ...base, extra: 1 })), ['cores', 'cpu', 'load', 'mem', 'top']);
  assert.deepEqual(keysOf(clean({ procs: [prow()] }).procs[0]), PROW_KEYS);
});

test('SYS-T5 h cleanSystem: every new key valid gives the old keys plus disk, net, gpu, pressure, groups, nothing else', () => {
  const r = clean({ disk: [{ mount: '/', used: 5, total: 10 }], net: { rx: 1, tx: 2 }, gpu: [{ name: 'G', util: 5, memUsed: 1, memTotal: 2, temp: 40 }],
    pressure: 63, groups: { ...gzero(), node: { n: 1, cpu: 2, mem: 3 } }, junk: 1 });
  assert.deepEqual(keysOf(r), ['cores', 'cpu', 'disk', 'gpu', 'groups', 'load', 'mem', 'net', 'pressure', 'top']);
});

test('SYS-T5 h cleanSystem disk: rows of mount, used, total; total 0 or a bad mount dropped; max 8 rows; mount cut to 40, home folder and secret masked; none valid = no key', () => {
  assert.deepEqual(clean({ disk: [{ mount: '/', used: 5, total: 10, extra: 'x' }] }).disk, [{ mount: '/', used: 5, total: 10 }]);
  const mixed = clean({ disk: [{ mount: '/a', used: 1, total: 0 }, { mount: 5, used: 1, total: 2 }, null, { mount: '/b', used: 1, total: 2 }] }).disk;
  assert.deepEqual(mixed.map((d) => d.mount), ['/b']);
  assert.equal(clean({ disk: Array.from({ length: 12 }, (_, i) => ({ mount: '/m' + i, used: 1, total: 2 })) }).disk.length, 8);
  assert.ok(clean({ disk: [{ mount: '/' + 'x'.repeat(60), used: 1, total: 2 }] }).disk[0].mount.length <= 40);
  const home = clean({ disk: [{ mount: '/home/someone/data', used: 1, total: 2 }] }).disk[0].mount;
  assert.doesNotMatch(home, /someone/);
  assert.doesNotMatch(JSON.stringify(clean({ disk: [{ mount: '/sk-abcdefghijklmnop123', used: 1, total: 2 }] })), /sk-abcdefghijklmnop123/);
  for (const bad of [[], [{ mount: '/', used: 1, total: 0 }], 'x', { mount: '/' }, null]) assert.equal('disk' in clean({ disk: bad }), false, JSON.stringify(bad));
});

test('SYS-T5 h cleanSystem net: rx and tx numbers >= 0 kept (extra key dropped); a negative, text or missing value drops the key', () => {
  assert.deepEqual(clean({ net: { rx: 10.5, tx: 0, extra: 1 } }).net, { rx: 10.5, tx: 0 });
  for (const bad of [{ rx: -1, tx: 1 }, { rx: 'a', tx: 1 }, { rx: 1 }, { rx: NaN, tx: 1 }, 'x', null]) assert.equal('net' in clean({ net: bad }), false, JSON.stringify(bad));
});

test('SYS-T5 h cleanSystem gpu: rows of name, util, memUsed, memTotal, temp (null allowed); max 4; name cut to 40; util never over 100; none valid = no key', () => {
  const ok = { name: 'G', util: 45, memUsed: 10, memTotal: 20, temp: null, extra: 'x' };
  assert.deepEqual(clean({ gpu: [ok] }).gpu, [{ name: 'G', util: 45, memUsed: 10, memTotal: 20, temp: null }]);
  assert.equal(clean({ gpu: Array(6).fill({ ...ok, temp: 50 }) }).gpu.length, 4);
  assert.ok(clean({ gpu: [{ ...ok, name: 'N'.repeat(60) }] }).gpu[0].name.length <= 40);
  const hot = clean({ gpu: [{ ...ok, util: 150 }] });
  assert.ok(!('gpu' in hot) || hot.gpu[0].util <= 100, JSON.stringify(hot.gpu));
  for (const bad of [[], [null], [{ util: 5 }], 'x', null]) assert.equal('gpu' in clean({ gpu: bad }), false, JSON.stringify(bad));
});

test('SYS-T5 h cleanSystem pressure: 0..100 kept; text gives no key; a value out of range never leaves 0..100', () => {
  assert.equal(clean({ pressure: 63 }).pressure, 63);
  assert.equal(clean({ pressure: 0 }).pressure, 0);
  for (const bad of ['63', NaN, null, {}]) assert.equal('pressure' in clean({ pressure: bad }), false, String(bad));
  for (const out of [-5, 150]) { const r = clean({ pressure: out }); assert.ok(!('pressure' in r) || (r.pressure >= 0 && r.pressure <= 100), String(out)); }
});

test('SYS-T5 h cleanSystem groups: only the five group keys, each n, cpu, mem; an unknown group dropped; every n 0 = no key', () => {
  const r = clean({ groups: { ...gzero(), claude: { n: 2, cpu: 30, mem: 4, extra: 1 }, evil: { n: 9, cpu: 9, mem: 9 } } }).groups;
  assert.equal('evil' in r, false);
  for (const k of Object.keys(r)) assert.ok(GROUPS.includes(k), k);
  assert.deepEqual(r.claude, { n: 2, cpu: 30, mem: 4 });
  assert.equal('groups' in clean({ groups: gzero() }), false);
  assert.equal('groups' in clean({ groups: { evil: { n: 3, cpu: 1, mem: 1 } } }), false);
  assert.equal('groups' in clean({ groups: 'x' }), false);
});

test('SYS-T5 h cleanSystem procs[].group: a known group kept (9 keys); an unknown group drops the key (8 keys), never null', () => {
  const [a, b, c] = clean({ procs: [prow({ pid: 1, group: 'node' }), prow({ pid: 2, group: 'evil' }), prow({ pid: 3, group: null })] }).procs;
  assert.equal(a.group, 'node');
  assert.deepEqual(keysOf(a), [...PROW_KEYS, 'group'].sort());
  assert.deepEqual(keysOf(b), PROW_KEYS);
  assert.deepEqual(keysOf(c), PROW_KEYS);
});

// ---- rigs ----
function osFake({ cores, total, free, load = [0.5, 1, 2] }) {
  let n = 0;
  return { totalmem: () => total, freemem: () => free, loadavg: () => load, uptime: () => 1000,
    cpus: () => { n += 1; return Array.from({ length: cores }, () => ({ times: { user: n * 50, nice: 0, sys: 0, idle: n * 50, irq: 0 } })); } };
}
function fakeExec(calls, map, clock) {
  return async (file, args) => {
    calls.push([file, ...args]); if (clock) clock.push([file, clock.t()]);
    const key = [file, ...args].join(' ');
    for (const [k, v] of Object.entries(map)) if (key.includes(k)) return { stdout: typeof v === 'function' ? v() : v, stderr: '' };
    throw new Error('no such command ' + key);
  };
}
const statLine = (pid, comm, utime, rss) => `${pid} (${comm}) S 1 1 1 0 -1 4194560 100 0 0 0 ${utime} 0 0 0 20 0 1 0 5000 1000000 ${rss} 18446744073709551615 0 0 0 0 0 0 0 0 0 0 0 0 17 0 0 0 0 0 0`;
const TOTAL = 4096 * 100000;
// pid, comm, extra ticks over 30 s (cpu % = ticks / 30 at hz 100), rss pages
const PROCS = [
  // Δ 2026-12-21 (T-0158 fix r2): rss spread so top-by-mem is not a pid tie-break
  ...Array.from({ length: 20 }, (_, i) => [200 + i, 'proc' + (i + 1), 3000 + i * 30, 1000 + i * 200]),
  [301, 'node', 30, 10], [302, 'node', 60, 10], [303, 'node', 90, 10], [304, 'node', 120, 10], [305, 'node', 150, 10], [306, 'MainThread', 180, 10],
  [311, 'claude', 600, 10], [321, 'postgres', 300, 10], [322, 'postgres', 270, 10], [331, 'dockerd', 60, 10],
  [341, 'nodeapp', 1500, 10], [342, 'pgserver', 1200, 10],
];
function linuxRig({ mounts = true, net = true } = {}) {
  const proc = mkdtempSync(join(tmpdir(), 'sys-t5-proc-'));
  for (const [pid, comm, , rss] of PROCS) { mkdirSync(join(proc, String(pid))); writeFileSync(join(proc, String(pid), 'stat'), statLine(pid, comm, 1000, rss)); }
  writeFileSync(join(proc, 'meminfo'), fx('meminfo.txt'));
  if (mounts) { writeFileSync(join(proc, 'mounts'), fx('mounts.txt')); mkdirSync(join(proc, 'self')); writeFileSync(join(proc, 'self', 'mounts'), fx('mounts.txt')); }
  if (net) { mkdirSync(join(proc, 'net')); writeFileSync(join(proc, 'net', 'dev'), fx('net-dev-1.txt')); }
  const passwd = join(proc, 'passwd-fixture');
  writeFileSync(passwd, `tester:x:${process.getuid()}:${process.getuid()}::/h:/bin/sh\n`);
  const tick = () => { for (const [pid, comm, d, rss] of PROCS) writeFileSync(join(proc, String(pid), 'stat'), statLine(pid, comm, 1000 + d, rss)); };
  return { proc, passwd, tick };
}
const STATFS = { '/': [1000000, 250000], '/data': [2000000, 1500000] };
function statfsFake(calls) { return (p) => { calls.push(p); const v = STATFS[p]; if (!v) throw new Error('ENOENT ' + p); return fs4k(...v); }; }
const NV = 'nvidia-smi';

// ---- i ----
test('SYS-T5 i sampler linux (24 cores, load 48): second sample carries disk, net, gpu, groups; group rows join procs; nodeapp and pgserver in no group', async () => {
  const { proc, passwd, tick } = linuxRig(); const calls = [], sfs = []; let t = 1_000_000;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, procN: 3, statfs: statfsFake(sfs), now: () => t, wait: async () => {},
    os: osFake({ cores: 24, total: TOTAL, free: 1e6, load: [48, 40, 30] }),
    exec: fakeExec(calls, { CLK_TCK: '100\n', PAGESIZE: '4096\n', [NV]: fx('nvidia-smi.csv') }) });
  const first = await s.sample();
  assert.equal('net' in first, false, 'no net on a first sample');
  t += 30000; tick(); writeFileSync(join(proc, 'net', 'dev'), fx('net-dev-2.txt'));
  const r = await s.sample();
  assert.equal(r.cores, 24);
  assert.deepEqual(r.load, [48, 40, 30]);
  assert.deepEqual(r.disk, [{ mount: '/', used: 750000 * 4096, total: 1000000 * 4096 }, { mount: '/data', used: 500000 * 4096, total: 2000000 * 4096 }]);
  assert.ok(sfs.every((p) => p === '/' || p === '/data'), 'statfs only for kept mounts: ' + sfs.join(','));
  assert.deepEqual(r.net, { rx: 1000000, tx: 100000 });
  assert.equal(r.gpu.length, 2);
  assert.equal(r.gpu[0].name, 'NVIDIA GeForce RTX 3090');
  const nv = calls.find((x) => x[0] === NV);
  assert.ok(nv.includes('--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu'));
  assert.ok(nv.includes('--format=csv,noheader,nounits'));
  assert.equal('pressure' in r, false);
  // groups are counted over ALL /proc rows (builder note 1), not over top or procs
  assert.deepEqual({ n: r.groups.node.n, cpu: r.groups.node.cpu }, { n: 6, cpu: 21 });
  assert.deepEqual({ n: r.groups.claude.n, cpu: r.groups.claude.cpu }, { n: 1, cpu: 20 });
  assert.deepEqual({ n: r.groups.postgres.n, cpu: r.groups.postgres.cpu }, { n: 2, cpu: 19 });
  assert.equal(r.groups.docker.n, 1);
  assert.equal(r.groups.chrome?.n ?? 0, 0);
  // procs = pickProcs (top 3 by cpu and by mem: proc18..proc20) + up to 3 top-cpu rows of each group
  const pids = r.procs.map((p) => p.pid).sort((a, b) => a - b);
  assert.deepEqual(pids, [217, 218, 219, 304, 305, 306, 311, 321, 322, 331]);
  const by = Object.fromEntries(r.procs.map((p) => [p.pid, p]));
  assert.equal(by[306].group, 'node'); assert.equal(by[306].cmd, 'MainThread');
  assert.equal(by[311].group, 'claude'); assert.equal(by[321].group, 'postgres'); assert.equal(by[331].group, 'docker');
  assert.deepEqual(keysOf(by[219]), PROW_KEYS);
  assert.ok(r.procs.length <= S.PROC_MAX);
  assert.ok(r.procs.every((p) => p.cmd !== 'nodeapp' && p.cmd !== 'pgserver'));
});

test('SYS-T5 i sampler linux: disk and gpu refreshed at most every 10 s and kept in between', async () => {
  const { proc, passwd, tick } = linuxRig(); const calls = [], sfs = []; let t = 1_000_000;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, statfs: statfsFake(sfs), now: () => t, wait: async () => {},
    os: osFake({ cores: 4, total: TOTAL, free: 1e6 }), exec: fakeExec(calls, { CLK_TCK: '100\n', PAGESIZE: '4096\n', [NV]: fx('nvidia-smi.csv') }) });
  await s.sample(); t += 30000; tick(); await s.sample();
  const nNv = calls.filter((x) => x[0] === NV).length, nFs = sfs.length;
  assert.ok(nNv >= 1 && nFs >= 1);
  t += 5000; const mid = await s.sample();
  assert.equal(calls.filter((x) => x[0] === NV).length, nNv, 'no nvidia-smi call 5 s later');
  assert.equal(sfs.length, nFs, 'no statfs call 5 s later');
  assert.equal(mid.disk.length, 2); assert.equal(mid.gpu.length, 2);
  t += 10000; await s.sample();
  assert.ok(calls.filter((x) => x[0] === NV).length > nNv, 'nvidia-smi again after 15 s');
  assert.ok(sfs.length > nFs, 'statfs again after 15 s');
});

test('SYS-T5 e sampler linux: absent nvidia-smi = no gpu key, retried at most every 60 s; no mounts or net/dev file under procRoot = no disk or net key', async () => {
  const { proc, passwd, tick } = linuxRig({ mounts: false, net: false }); const calls = [], sfs = [], when = []; let t = 1_000_000;
  when.t = () => t;
  const s = S.createSampler({ platform: 'linux', procRoot: proc, passwdFile: passwd, statfs: statfsFake(sfs), now: () => t, wait: async () => {},
    os: osFake({ cores: 4, total: TOTAL, free: 1e6 }), exec: fakeExec(calls, { CLK_TCK: '100\n', PAGESIZE: '4096\n' }, when) });
  for (let i = 0; i < 14; i++) {
    const r = await s.sample();
    for (const k of ['gpu', 'disk', 'net']) assert.equal(k in r, false, `${k} at step ${i}`);
    t += 10000; tick();
  }
  const at = when.filter((x) => x[0] === NV).map((x) => x[1]);
  assert.ok(at.length >= 2, 'retried: ' + at.length);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 60000, `gap ${at[i] - at[i - 1]}`);
  assert.equal(sfs.length, 0, 'no statfs without a mounts file');
});

// ---- j ----
test('SYS-T5 j sampler darwin: disk from df -k, pressure, net on the second sample; the two ps calls first, then vm_stat and sysctl, new calls after; no -e, no nvidia-smi', async () => {
  const calls = []; let t = 5000; let ns = fx('netstat-ib-1.txt');
  const s = S.createSampler({ platform: 'darwin', os: osFake({ cores: 10, total: 17179869184, free: 1 }), now: () => t, wait: async () => {},
    exec: fakeExec(calls, { 'rss,state,time,user': fx('ps-mac-wide.txt'), 'ps ': fx('ps-mac.txt'), 'vm.swapusage': fx('swapusage.txt'), vm_stat: fx('vm_stat.txt'),
      'df ': fx('df-k-mac.txt'), netstat: () => ns, memory_pressure: fx('memory-pressure.txt') }) });
  const one = await s.sample();
  assert.deepEqual(one.disk, [
    { mount: '/', used: 160000000 * GB, total: 482797652 * GB },
    { mount: '/Volumes/Backup Disk', used: 400000000 * GB, total: 976000000 * GB },
  ]);
  assert.equal(one.pressure, 63);
  assert.equal('net' in one, false);
  assert.equal('gpu' in one, false);
  const files = calls.map((x) => x[0]);
  assert.deepEqual(files.slice(0, 2), ['ps', 'ps']);
  assert.deepEqual(calls[0].slice(1), ['-A', '-c', '-r', '-o', 'pid,pcpu,pmem,comm']);
  assert.deepEqual(calls[1].slice(1), ['-A', '-c', '-o', 'pid,pcpu,pmem,rss,state,time,user,comm']);
  const last = Math.max(files.indexOf('vm_stat'), files.indexOf('sysctl'));
  assert.ok(files.indexOf('vm_stat') > 1 && files.indexOf('sysctl') > 1);
  for (const f of ['df', 'netstat', 'memory_pressure']) assert.ok(files.indexOf(f) > last, `${f} after vm_stat and sysctl`);
  assert.ok(calls.find((x) => x[0] === 'df').includes('-k'));
  // Δ 2026-12-21 (T-0158 rework r1): -n so macOS never resolves names (slow on a VPN, 5 s exec limit drops Net)
  assert.deepEqual(calls.find((x) => x[0] === 'netstat').slice(1), ['-ibn']);
  assert.ok(calls.every((x) => !x.includes('-e')), 'no -e');
  assert.equal(files.includes(NV), false);
  assert.equal(one.groups.chrome.n, 1);
  assert.equal(one.procs.find((p) => p.pid === 1002).group, 'chrome');
  t += 10000; ns = fx('netstat-ib-2.txt');
  const two = await s.sample();
  assert.deepEqual(two.net, { rx: 1000000, tx: 200000 });
  assert.ok(calls.every((x) => !x.includes('-e')));
});

test('SYS-T5 j sampler darwin (guard): df, netstat and memory_pressure each failing alone still resolve with the other keys', async () => {
  for (const fail of ['df', 'netstat', 'memory_pressure']) {
    const map = { 'rss,state,time,user': fx('ps-mac-wide.txt'), 'ps ': fx('ps-mac.txt'), vm_stat: fx('vm_stat.txt'), 'df ': fx('df-k-mac.txt'), netstat: fx('netstat-ib-1.txt'), memory_pressure: fx('memory-pressure.txt') };
    const exec = async (file, args) => { if (file === fail) throw new Error('boom'); return fakeExec([], map)(file, args); };
    const r = await S.createSampler({ platform: 'darwin', os: osFake({ cores: 2, total: 1000, free: 1 }), now: () => 1, wait: async () => {}, exec }).sample();
    assert.equal(r.procs.length > 0, true, fail);
    assert.equal('disk' in r, fail !== 'df', `disk with ${fail} failing`);
    assert.equal('pressure' in r, fail !== 'memory_pressure', `pressure with ${fail} failing`);
  }
});

// ---- k ----
test('SYS-T5 k maxGapMs: default 60000; a sample 61 s after the last restarts as a first sample (waits again, no net); the next one has net again', async () => {
  let t = 5000, waits = 0, ns = fx('netstat-ib-1.txt');
  const s = S.createSampler({ platform: 'darwin', os: osFake({ cores: 2, total: 1000, free: 1 }), now: () => t, wait: async () => { waits += 1; },
    exec: fakeExec([], { 'ps ': fx('ps-mac.txt'), netstat: () => ns }) });
  await s.sample(); assert.equal(waits, 1);
  t += 10000; ns = fx('netstat-ib-2.txt');
  assert.deepEqual((await s.sample()).net, { rx: 1000000, tx: 200000 });
  assert.equal(waits, 1);
  t += 59000; ns = fx('netstat-ib-1.txt');
  assert.ok('net' in (await s.sample()), '59 s is inside the default gap');
  assert.equal(waits, 1);
  t += 61000; ns = fx('netstat-ib-2.txt');
  const reset = await s.sample();
  assert.equal(waits, 2, 'waited again after 61 s');
  assert.equal('net' in reset, false);
  t += 10000; ns = fx('netstat-ib-1.txt');
  const back = await s.sample();
  assert.equal(waits, 2);
  assert.ok('net' in back);
});

test('SYS-T5 k maxGapMs option: 5000 makes a 10 s gap a restart', async () => {
  let t = 5000, waits = 0, ns = fx('netstat-ib-1.txt');
  const s = S.createSampler({ platform: 'darwin', maxGapMs: 5000, os: osFake({ cores: 2, total: 1000, free: 1 }), now: () => t, wait: async () => { waits += 1; },
    exec: fakeExec([], { 'ps ': fx('ps-mac.txt'), netstat: () => ns }) });
  await s.sample(); t += 10000; ns = fx('netstat-ib-2.txt');
  const r = await s.sample();
  assert.equal(waits, 2);
  assert.equal('net' in r, false);
});
