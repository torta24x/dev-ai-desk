// System numbers for the System tab (T-0122): CPU, RAM, load and the busiest commands of one machine.
// Pure parsers first, then the sampler that reads ps or /proc. Only command NAMES are kept, never arguments.
// Δ 2026-12-13 (T-0122): new file; owner asked for queue server and Mac htop numbers every 30 seconds.
// Δ 2026-12-14 (T-0134): owner "a dedicated page for monitoring htop": adds per-core CPU, swap, uptime, task count and a process table
// (user, state, rss, time) to the sample; cleanSystem whitelists and bounds each new key. Old five keys and old parsers unchanged.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir, stat, statfs } from 'node:fs/promises';
import nodeOs from 'node:os';
import { join } from 'node:path';
import { homeless, redact } from './collector.mjs';

const run = promisify(execFile);
const defaultExec = (file, args) => run(file, args, { timeout: 5000 });
const one = (n) => Math.round(n * 10) / 10;
const PS_LINUX = ['-e', '-o', 'pid,pcpu,pmem,comm', '--sort=-pcpu'];
const PS_MAC = ['-A', '-c', '-r', '-o', 'pid,pcpu,pmem,comm']; // never -e here: BSD ps prints the environment
// Δ 2026-12-14 (T-0134): second, separate ps call on macOS for the process table; the legacy call above stays first and unchanged.
const PS_MAC_WIDE = ['-A', '-c', '-o', 'pid,pcpu,pmem,rss,state,time,user,comm'];
export const PROC_MAX = 50;
const MAX_BYTES = 2 ** 50;

export function cleanCmd(s) {
  let t = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '');
  const cut = t.search(/ [-/]/); if (cut >= 0) t = t.slice(0, cut);
  t = homeless(t).trim();
  if (/^[/~]/.test(t)) t = t.slice(t.lastIndexOf('/') + 1);
  return t.trim().slice(0, 40);
}

const byCpu = (a, b) => b.cpu - a.cpu || a.pid - b.pid;

export function parsePs(text, { n = 10 } = {}) {
  const rows = [];
  String(text ?? '').split('\n').slice(1).forEach((l) => {
    const m = /^\s*(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\S.*)$/.exec(l);
    if (m) rows.push({ pid: Number(m[1]), cpu: one(Number(m[2])), mem: one(Number(m[3])), cmd: cleanCmd(m[4]) });
  });
  return rows.sort(byCpu).slice(0, n);
}

export function cpuPercent(prev, cur) {
  if (!Array.isArray(prev) || !Array.isArray(cur) || !prev.length || !cur.length) return null;
  const sum = (arr) => arr.reduce((a, c) => { const t = c.times ?? {}; const all = Object.values(t).reduce((x, y) => x + y, 0); return { busy: a.busy + all - (t.idle ?? 0), all: a.all + all }; }, { busy: 0, all: 0 });
  const p = sum(prev), c = sum(cur), total = c.all - p.all;
  if (!(total > 0)) return null;
  return one(Math.min(100, Math.max(0, (c.busy - p.busy) / total * 100)));
}

export function parseProcStat(text) {
  const s = String(text ?? ''), open = s.indexOf('('), close = s.lastIndexOf(')');
  if (open < 0 || close < open) return null;
  const pid = Number(s.slice(0, open).trim());
  const f = s.slice(close + 1).trim().split(/\s+/); // f[0] is field 3
  const utime = Number(f[11]), stime = Number(f[12]), rss = Number(f[21]);
  if (!Number.isInteger(pid) || ![utime, stime, rss].every(Number.isFinite)) return null;
  return { pid, comm: s.slice(open + 1, close), ticks: utime + stime, rssPages: rss };
}

export function topFromProc(prev, cur, { dtMs, totalBytes, n = 10, hz = 100, pageSize = 4096 } = {}) {
  const rows = [];
  for (const [pid, c] of cur) {
    const p = prev.get(pid);
    const cpu = p && dtMs > 0 ? one(Math.max(0, (c.ticks - p.ticks) / hz / (dtMs / 1000) * 100)) : 0;
    const mem = totalBytes > 0 ? one(c.rssPages * pageSize / totalBytes * 100) : 0;
    rows.push({ pid, cpu, mem, cmd: cleanCmd(c.comm) });
  }
  return rows.sort(byCpu).slice(0, n);
}

// Δ 2026-12-14 (T-0134): pure helpers for the htop numbers.
export function corePercents(prev, cur) {
  if (!Array.isArray(prev) || !Array.isArray(cur) || !prev.length || prev.length !== cur.length) return null;
  const tot = (c) => { const t = c?.times ?? {}; const all = Object.values(t).reduce((x, y) => x + (Number(y) || 0), 0); return { all, busy: all - (Number(t.idle) || 0) }; };
  return cur.map((c, i) => {
    const p = tot(prev[i]), q = tot(c), total = q.all - p.all;
    return total > 0 ? one(Math.min(100, Math.max(0, (q.busy - p.busy) / total * 100))) : 0;
  });
}

export function parseMeminfoSwap(text) {
  const t = String(text ?? '');
  const total = /^SwapTotal:\s+(\d+)\s*kB/m.exec(t), free = /^SwapFree:\s+(\d+)\s*kB/m.exec(t);
  if (!total || !free) return null;
  const tb = Number(total[1]) * 1024, fb = Number(free[1]) * 1024;
  return { used: Math.max(0, tb - fb), total: tb };
}

export function parseSwapUsage(text) {
  const t = String(text ?? '');
  const get = (k) => { const m = new RegExp(`\\b${k}\\s*=\\s*(\\d+(?:\\.\\d+)?)([KMG])\\b`).exec(t); return m ? Math.round(Number(m[1]) * { K: 1024, M: 1024 ** 2, G: 1024 ** 3 }[m[2]]) : null; };
  const total = get('total'), used = get('used');
  return total == null || used == null ? null : { used, total };
}

export function procState(text) {
  const s = String(text ?? ''), close = s.lastIndexOf(')');
  if (close < 0) return '';
  const m = /^\s*([A-Za-z])/.exec(s.slice(close + 1));
  return m ? m[1] : '';
}

export function parsePsTime(s) {
  const m = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)(?:\.\d+)?\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

export function parsePasswd(text) {
  const map = new Map();
  String(text ?? '').split('\n').forEach((l) => {
    const f = l.split(':');
    if (f.length >= 3 && f[0] && /^\d+$/.test(f[2])) map.set(Number(f[2]), f[0]);
  });
  return map;
}

export function parsePsWide(text) {
  const lines = String(text ?? '').split('\n');
  const head = lines[0] ?? '';
  if (!['PID', '%CPU', '%MEM', 'RSS', 'STAT', 'TIME', 'USER'].every((w) => head.includes(w))) return [];
  const rows = [];
  lines.slice(1).forEach((l) => {
    const m = /^\s*(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S.*)$/.exec(l);
    if (m) rows.push({ pid: Number(m[1]), user: m[7], state: m[5][0], cpu: one(Number(m[2])), mem: one(Number(m[3])), rss: Number(m[4]) * 1024, time: parsePsTime(m[6]), cmd: cleanCmd(m[8]) });
  });
  return rows;
}

export function procsFromProc(prev, cur, { dtMs, totalBytes, hz = 100, pageSize = 4096 } = {}) {
  const rows = [];
  for (const [pid, c] of cur) {
    const p = prev.get(pid);
    const cpu = p && dtMs > 0 ? one(Math.max(0, (c.ticks - p.ticks) / hz / (dtMs / 1000) * 100)) : 0;
    const mem = totalBytes > 0 ? one(c.rssPages * pageSize / totalBytes * 100) : 0;
    rows.push({ pid, state: c.state ?? '', cpu, mem, rss: c.rssPages * pageSize, time: Math.floor(c.ticks / hz), cmd: cleanCmd(c.comm) });
  }
  return rows;
}

export function pickProcs(rows, n) {
  const list = Array.isArray(rows) ? rows : [];
  const byMem = (a, b) => b.mem - a.mem || a.pid - b.pid;
  const seen = new Set(), out = [];
  for (const r of [...list].sort(byCpu).slice(0, n).concat([...list].sort(byMem).slice(0, n))) if (!seen.has(r.pid)) { seen.add(r.pid); out.push(r); }
  return out.sort(byCpu);
}

export function parseVmStat(text) {
  const t = String(text ?? '');
  const size = /page size of (\d+) bytes/.exec(t);
  if (!size) return null;
  let pages = 0, seen = 0;
  for (const k of ['free', 'inactive', 'speculative', 'purgeable']) {
    const m = new RegExp(`^Pages ${k}:\\s+(\\d+)`, 'm').exec(t);
    if (m) { pages += Number(m[1]); seen += 1; }
  }
  return seen ? Number(size[1]) * pages : null;
}

// Δ 2026-12-21 (T-0158): owner "qserver status like htop , btop": pure parsers for disk, network, GPU, macOS memory pressure and
// process groups. Each one returns null (or []) on input it cannot read; the sampler then leaves the key out.
const REAL_FS = new Set(['ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'zfs', 'f2fs', 'jfs', 'reiserfs', 'vfat', 'exfat', 'ntfs', 'ntfs3', 'fuseblk', 'apfs', 'hfs', 'hfsplus']);
const unOctal = (s) => s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));

// /proc/mounts text -> [{ device, mount, type }]: real file systems only, one row per device (first mount wins).
export function parseMounts(text) {
  const seen = new Set(), rows = [];
  String(text ?? '').split('\n').forEach((l) => {
    const f = l.trim().split(/\s+/);
    if (f.length < 3 || !REAL_FS.has(f[2]) || seen.has(f[0])) return;
    seen.add(f[0]); rows.push({ device: unOctal(f[0]), mount: unOctal(f[1]), type: f[2] });
  });
  return rows;
}

// Sizes for parseMounts rows through an injectable statfs (node:fs/promises statfs shape). A failing statfs drops that row.
export async function mountSizes(rows, { statfs: sfs = statfs } = {}) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    try {
      const s = await sfs(r.mount), b = Number(s?.bsize), total = Number(s?.blocks) * b, used = (Number(s?.blocks) - Number(s?.bfree)) * b;
      if (total > 0 && Number.isFinite(total) && Number.isFinite(used)) out.push({ mount: r.mount, used: Math.max(0, Math.min(total, used)), total });
    } catch { /* unreadable mount */ }
  }
  return out;
}

// macOS `df -k` -> [{ mount, used, total }] bytes: /dev/ devices only; /System/Volumes/Data shows as "/" and replaces the
// sealed system snapshot; /Volumes/* kept; other system volumes dropped. One row per device.
export function parseDfK(text) {
  const rows = [], seen = new Set();
  String(text ?? '').split('\n').slice(1).forEach((l) => {
    const m = /^(\/dev\/\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+\d+%\s+(?:\d+\s+\d+\s+\d+%\s+)?(\/.*)$/.exec(l.trimEnd());
    if (!m || seen.has(m[1])) return;
    const total = Number(m[2]) * 1024, used = Number(m[3]) * 1024;
    if (!(total > 0)) return;
    seen.add(m[1]); rows.push({ mount: m[5], used: Math.min(total, used), total });
  });
  const hasData = rows.some((r) => r.mount === '/System/Volumes/Data');
  return rows.filter((r) => r.mount === '/System/Volumes/Data' || r.mount.startsWith('/Volumes/') || (r.mount === '/' && !hasData))
    .map((r) => (r.mount === '/System/Volumes/Data' ? { ...r, mount: '/' } : r));
}

// /proc/net/dev -> { rx, tx } byte totals; skips lo, docker*, veth*, br-*. No counted interface = null.
export function parseNetDev(text) {
  let rx = 0, tx = 0, n = 0;
  String(text ?? '').split('\n').forEach((l) => {
    const m = /^\s*([^\s:|]+):\s*(.*)$/.exec(l);
    if (!m || m[1] === 'lo' || /^(docker|veth|br-)/.test(m[1])) return;
    const f = m[2].trim().split(/\s+/).map(Number);
    if (f.length < 9 || !Number.isFinite(f[0]) || !Number.isFinite(f[8])) return;
    rx += f[0]; tx += f[8]; n += 1;
  });
  return n ? { rx, tx } : null;
}

// macOS `netstat -ibn` -> { rx, tx } byte totals over the <Link#n> rows of en* interfaces. Columns are found from the header,
// counted from the right, because a row may have no Address column.
export function parseNetstatIb(text) {
  const lines = String(text ?? '').split('\n'), head = (lines[0] ?? '').trim().split(/\s+/);
  const ib = head.indexOf('Ibytes'), ob = head.indexOf('Obytes');
  if (ib < 0 || ob < 0) return null;
  const fromEndI = head.length - ib, fromEndO = head.length - ob;
  let rx = 0, tx = 0, n = 0;
  lines.slice(1).forEach((l) => {
    const f = l.trim().split(/\s+/);
    if (f.length < fromEndI + 2 || !/^en\d+\*?$/.test(f[0]) || !String(f[2]).startsWith('<Link#')) return;
    const i = Number(f[f.length - fromEndI]), o = Number(f[f.length - fromEndO]);
    if (!Number.isFinite(i) || !Number.isFinite(o)) return;
    rx += i; tx += o; n += 1;
  });
  return n ? { rx, tx } : null;
}

// Bytes per second between two { rx, tx } totals; never negative (a counter reset gives 0). Missing input or dt <= 0 = null.
export function netRate(prev, cur, dtMs) {
  if (!prev || !cur || !(dtMs > 0)) return null;
  const r = (a, b) => Math.max(0, Math.round((Number(b) - Number(a)) / dtMs * 1000)) || 0;
  return { rx: r(prev.rx, cur.rx), tx: r(prev.tx, cur.tx) };
}

// nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits
// -> [{ name, util, memUsed, memTotal, temp }]; memory in BYTES (the csv gives MiB); "[N/A]" temp = null. Max 4 rows.
export function parseNvidiaSmi(csv) {
  const rows = [];
  String(csv ?? '').split('\n').forEach((l) => {
    const f = l.split(',').map((x) => x.trim());
    if (f.length < 5) return;
    const [temp, total, used, util] = f.slice(-4).reverse().map((x) => (/^\d+(\.\d+)?$/.test(x) ? Number(x) : null));
    const name = f.slice(0, -4).join(',');
    if (!name || total == null || !(total > 0)) return;
    rows.push({ name, util: Math.min(100, Math.max(0, util ?? 0)), memUsed: Math.round((used ?? 0) * 1048576), memTotal: Math.round(total * 1048576), temp });
  });
  return rows.slice(0, 4);
}

// macOS `memory_pressure` -> the system-wide memory FREE percent (0..100), else null.
export function parseMemoryPressure(text) {
  const m = /free percentage:\s*(\d+(?:\.\d+)?)\s*%/i.exec(String(text ?? ''));
  return m ? Math.min(100, Math.max(0, Number(m[1]))) : null;
}

// Process groups for the chips. Each pattern matches the WHOLE cleaned command name (arguments never reach here), so
// "nodeapp" is not node and "pgserver" is not postgres. Names taken from `ps -e -o comm= | sort | uniq -c` on a desk machine
// (Linux comm is cut at 15 chars: chrome_crashpad, chrome-headless, containerd-shim) and the macOS app names.
export const PROC_GROUPS = Object.freeze({
  claude: /^claude(?:\.exe)?$/i,
  node: /^(?:node|nodejs|MainThread|vitest|npm|npx|pnpm|tsx)(?: \(vitest[^)]*\)| start)?$/,
  chrome: /^(?:chrome|chromium|chromium-browser|chrome-headless|chrome_crashpad(?:_handler)?|headless_shell|Google Chrome(?: Helper(?: \((?:GPU|Renderer|Plugin)\))?)?)$/,
  postgres: /^(?:postgres|postmaster)$/,
  docker: /^(?:docker|dockerd|docker-proxy|containerd|containerd-shim(?:-runc-v2)?|runc|com\.docker\.[A-Za-z.-]+|Docker(?: Desktop)?)$/,
});
const GROUP_KEYS = Object.keys(PROC_GROUPS);

export function groupOf(name) {
  const n = cleanCmd(name);
  return n ? GROUP_KEYS.find((k) => PROC_GROUPS[k].test(n)) ?? null : null;
}

// Rows of { cmd, cpu, mem } -> { claude, node, chrome, postgres, docker } each { n, cpu, mem }; null when every n is 0.
export function groupCounts(rows) {
  const g = Object.fromEntries(GROUP_KEYS.map((k) => [k, { n: 0, cpu: 0, mem: 0 }]));
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = r && groupOf(r.cmd);
    if (!k) continue;
    g[k].n += 1; g[k].cpu += Number(r.cpu) || 0; g[k].mem += Number(r.mem) || 0;
  }
  for (const k of GROUP_KEYS) { g[k].cpu = one(g[k].cpu); g[k].mem = one(g[k].mem); }
  return GROUP_KEYS.some((k) => g[k].n > 0) ? g : null;
}

// procs = pickProcs rows plus up to 3 top-CPU rows of each group (cap PROC_MAX); a row in a group gets `group`, others keep their keys.
function withGroups(base, all) {
  const have = new Set(base.map((r) => r.pid)), extra = [];
  for (const k of GROUP_KEYS) {
    all.filter((r) => groupOf(r.cmd) === k).sort(byCpu).slice(0, 3).forEach((r) => { if (!have.has(r.pid)) { have.add(r.pid); extra.push(r); } });
  }
  return [...base.slice(0, Math.max(0, PROC_MAX - extra.length)), ...extra.slice(0, PROC_MAX)].sort(byCpu);
}
const tagGroup = (r) => { const k = groupOf(r.cmd); return k ? { ...r, group: k } : r; };

export function cleanSystem(obj, { topN = 10 } = {}) {
  if (!obj || typeof obj !== 'object') return null;
  const total = Number(obj.mem?.total);
  if (!(total > 0) || !Number.isFinite(total)) return null;
  const used = Number.isFinite(Number(obj.mem.used)) ? Math.min(total, Math.max(0, Number(obj.mem.used))) : 0;
  const cpu = Number.isFinite(obj.cpu) ? Math.min(100, Math.max(0, obj.cpu)) : null;
  const cores = Number.isInteger(obj.cores) && obj.cores >= 1 && obj.cores <= 1024 ? obj.cores : null;
  const load = Array.isArray(obj.load) && obj.load.length === 3 && obj.load.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0) ? [...obj.load] : [];
  const top = (Array.isArray(obj.top) ? obj.top : []).filter((r) => r && Number.isInteger(r.pid) && Number.isFinite(r.cpu) && Number.isFinite(r.mem))
    .slice(0, topN).map((r) => ({ pid: r.pid, cpu: r.cpu, mem: r.mem, cmd: redact(cleanCmd(r.cmd)) }));
  const out = { cpu, cores, mem: { used, total }, load, top };
  // Δ 2026-12-14 (T-0134): each new key is added only when valid, so an old payload still gives exactly the five keys above.
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  if (Array.isArray(obj.perCore) && obj.perCore.length >= 1 && obj.perCore.length <= 1024 && obj.perCore.every(num)) out.perCore = obj.perCore.map((x) => one(Math.min(100, Math.max(0, x))));
  const sw = obj.swap;
  if (sw && typeof sw === 'object' && num(sw.total) && sw.total >= 0 && sw.total <= MAX_BYTES) out.swap = { used: num(sw.used) ? Math.min(sw.total, Math.max(0, sw.used)) : 0, total: sw.total };
  if (num(obj.uptime) && obj.uptime >= 0 && obj.uptime <= 315360000) out.uptime = Math.floor(obj.uptime);
  if (Number.isInteger(obj.tasks) && obj.tasks >= 0 && obj.tasks <= 1000000) out.tasks = obj.tasks;
  if (Array.isArray(obj.procs)) {
    const procs = obj.procs.filter((r) => r && Number.isInteger(r.pid) && r.pid > 0 && num(r.cpu) && num(r.mem)).slice(0, PROC_MAX).map((r) => ({
      pid: r.pid, user: typeof r.user === 'string' && /^[A-Za-z0-9_.-]{1,32}$/.test(r.user) ? r.user : '',
      state: typeof r.state === 'string' && /^[A-Za-z]/.test(r.state) ? r.state[0] : '',
      cpu: one(Math.min(102400, Math.max(0, r.cpu))), mem: one(Math.min(100, Math.max(0, r.mem))),
      rss: num(r.rss) && r.rss >= 0 && r.rss <= MAX_BYTES ? Math.floor(r.rss) : null,
      time: num(r.time) && r.time >= 0 ? Math.floor(r.time) : null,
      cmd: redact(cleanCmd(r.cmd)), ...(GROUP_KEYS.includes(r.group) ? { group: r.group } : {}) }));
    if (procs.length) out.procs = procs;
  }
  // Δ 2026-12-21 (T-0158): disk, net, gpu, pressure and groups are whitelisted and bounded; each is absent when empty or invalid.
  const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
  const label = (s) => (typeof s === 'string' ? redact(homeless(s.replace(/[\u0000-\u001f\u007f]/g, ''))).trim().slice(0, 40) : '');
  if (Array.isArray(obj.disk)) {
    const disk = obj.disk.filter((d) => d && int(d.total, 1, MAX_BYTES) && int(d.used, 0, MAX_BYTES) && label(d.mount)).slice(0, 8)
      .map((d) => ({ mount: label(d.mount), used: Math.min(d.used, d.total), total: d.total }));
    if (disk.length) out.disk = disk;
  }
  const nt = obj.net;
  if (nt && typeof nt === 'object' && num(nt.rx) && num(nt.tx) && nt.rx >= 0 && nt.tx >= 0 && nt.rx <= MAX_BYTES && nt.tx <= MAX_BYTES) out.net = { rx: nt.rx, tx: nt.tx };
  if (Array.isArray(obj.gpu)) {
    const gpu = obj.gpu.filter((g) => g && label(g.name) && num(g.util) && int(g.memUsed, 0, MAX_BYTES) && int(g.memTotal, 0, MAX_BYTES)).slice(0, 4)
      .map((g) => ({ name: label(g.name), util: one(Math.min(100, Math.max(0, g.util))), memUsed: g.memUsed, memTotal: g.memTotal,
        temp: num(g.temp) && g.temp > -100 && g.temp < 200 ? g.temp : null }));
    if (gpu.length) out.gpu = gpu;
  }
  if (num(obj.pressure)) out.pressure = one(Math.min(100, Math.max(0, obj.pressure)));
  const gr = obj.groups;
  if (gr && typeof gr === 'object') {
    const groups = Object.fromEntries(GROUP_KEYS.map((k) => {
      const v = gr[k];
      return [k, v && int(v.n, 0, 1000000) && num(v.cpu) && num(v.mem)
        ? { n: v.n, cpu: one(Math.min(102400, Math.max(0, v.cpu))), mem: one(Math.min(100, Math.max(0, v.mem))) } : { n: 0, cpu: 0, mem: 0 }];
    }));
    if (GROUP_KEYS.some((k) => groups[k].n > 0)) out.groups = groups;
  }
  return out;
}

// Δ 2026-12-21 (T-0158): statfs (disk sizes) and maxGapMs (a sample after a longer gap restarts as a first sample) are injectable.
const DISK_MS = 10000, GPU_MS = 10000, GPU_RETRY_MS = 60000;
const NVIDIA_ARGS = ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'];

export function createSampler({ platform = process.platform, procRoot = '/proc', exec = defaultExec, os = nodeOs, now = Date.now, topN = 10, procN = 25, passwdFile = '/etc/passwd',
  wait = (ms) => new Promise((r) => setTimeout(r, ms)), statfs: sfs = statfs, maxGapMs = 60000 } = {}) {
  let prevCpus = null, prevProc = null, prevAt = 0, consts = null, passwd = null;
  let prevNet = null, prevNetAt = 0, disk = null, diskAt = -Infinity, gpu = null, gpuNext = -Infinity;
  // disk at most every 10 s; a missing mounts file or failing df = no key (tried again on the next due sample).
  async function diskNow(linux, t) {
    if (t - diskAt < DISK_MS && t >= diskAt) return disk;
    diskAt = t;
    if (linux) {
      let txt = null;
      try { txt = await readFile(join(procRoot, 'mounts'), 'utf8'); } catch { txt = null; }
      disk = txt == null ? null : await mountSizes(parseMounts(txt), { statfs: sfs });
    } else disk = parseDfK(await out('df', ['-k']));
    if (disk) disk = [...disk].sort((a, b) => (b.mount === '/') - (a.mount === '/') || b.total - a.total).slice(0, 8);
    return disk;
  }
  // nvidia-smi on Linux only: every 10 s while it answers; a failed call = no key and the next try 60 s later.
  async function gpuNow(t) {
    if (t < gpuNext) return gpu;
    const txt = await out('nvidia-smi', NVIDIA_ARGS);
    gpu = txt == null ? null : parseNvidiaSmi(txt);
    gpuNext = t + (txt == null ? GPU_RETRY_MS : GPU_MS);
    return gpu;
  }
  async function netNow(linux) {
    if (linux) { try { return parseNetDev(await readFile(join(procRoot, 'net', 'dev'), 'utf8')); } catch { return null; } }
    // Δ 2026-12-21 (T-0158 rework r1): -n, no name lookups (slow on a VPN; the 5 s exec limit would drop Net)
    return parseNetstatIb(await out('netstat', ['-ibn']));
  }
  const out = async (file, args) => { try { return String((await exec(file, args)).stdout ?? ''); } catch { return null; } };
  async function constants() {
    if (consts) return consts;
    const hz = Number((await out('getconf', ['CLK_TCK']))?.trim()), pg = Number((await out('getconf', ['PAGESIZE']))?.trim());
    return (consts = { hz: hz > 0 ? hz : 100, pageSize: pg > 0 ? pg : 4096 });
  }
  async function readProc() {
    const map = new Map();
    try {
      const names = (await readdir(procRoot)).filter((x) => /^\d+$/.test(x));
      await Promise.all(names.map(async (x) => {
        try { const txt = await readFile(join(procRoot, x, 'stat'), 'utf8'); const s = parseProcStat(txt); if (s) map.set(s.pid, { comm: s.comm, ticks: s.ticks, rssPages: s.rssPages, state: procState(txt) }); } catch { /* process gone */ }
      }));
    } catch { /* no /proc */ }
    return map;
  }
  // Δ 2026-12-14 (T-0134): passwd is read once; an unreadable file gives an empty map (the uid is then shown as text).
  async function passwdMap() {
    if (passwd) return passwd;
    try { passwd = parsePasswd(await readFile(passwdFile, 'utf8')); } catch { passwd = new Map(); }
    return passwd;
  }
  async function withUsers(rows) {
    const names = await passwdMap();
    return Promise.all(rows.map(async (r) => {
      let user = '';
      try { const uid = (await stat(join(procRoot, String(r.pid)))).uid; user = names.get(uid) ?? String(uid); } catch { /* process gone */ }
      return { pid: r.pid, user, state: r.state, cpu: r.cpu, mem: r.mem, rss: r.rss, time: r.time, cmd: r.cmd };
    }));
  }
  async function sample() {
    const linux = platform !== 'darwin';
    if (prevCpus && maxGapMs > 0 && now() - prevAt > maxGapMs) { prevCpus = null; prevProc = null; prevNet = null; } // stale base: start over
    const first = !prevCpus;
    if (first) { prevCpus = os.cpus(); prevAt = now(); if (linux) prevProc = await readProc(); await wait(500); }
    const cur = os.cpus(), t = now();
    let all = null;
    const cpu = cpuPercent(prevCpus, cur);
    const perCore = corePercents(prevCpus, cur);
    const total = os.totalmem();
    let top = [], used = total - os.freemem(), procs = null, tasks = null, swap = null;
    if (linux) {
      const c = await constants(), curProc = await readProc();
      if (prevProc?.size && curProc.size && t > prevAt) {
        const args = { dtMs: t - prevAt, totalBytes: total, hz: c.hz, pageSize: c.pageSize };
        top = topFromProc(prevProc, curProc, { ...args, n: topN });
        try { all = procsFromProc(prevProc, curProc, args); procs = (await withUsers(withGroups(pickProcs(all, procN), all))).map(tagGroup); tasks = curProc.size; } catch { procs = null; }
      } else {
        const txt = await out('ps', PS_LINUX); top = txt ? parsePs(txt, { n: topN }) : [];
        // groups still count over the /proc rows (no CPU delta yet: cpu 0), never over the ps top list
        if (curProc.size) all = procsFromProc(new Map(), curProc, { dtMs: 0, totalBytes: total, hz: c.hz, pageSize: c.pageSize });
      }
      prevProc = curProc;
      try { swap = parseMeminfoSwap(await readFile(join(procRoot, 'meminfo'), 'utf8')); } catch { swap = null; }
    } else {
      const txt = await out('ps', PS_MAC); top = txt ? parsePs(txt, { n: topN }) : [];
      try { const rows = parsePsWide(await out('ps', PS_MAC_WIDE)); if (rows.length) { all = rows; procs = withGroups(pickProcs(rows, procN), rows).map(tagGroup); tasks = rows.length; } } catch { procs = null; }
      const avail = parseVmStat(await out('vm_stat', []));
      if (avail != null) used = total - avail;
      swap = parseSwapUsage(await out('sysctl', ['-n', 'vm.swapusage']));
    }
    // Δ 2026-12-21 (T-0158): new calls come after the old ones (darwin: df -k, netstat -ibn, memory_pressure); each failure = no key.
    const diskRows = await diskNow(linux, t);
    const netCur = await netNow(linux);
    const net = first ? null : netRate(prevNet, netCur, t - prevNetAt);
    prevNet = netCur; prevNetAt = t;
    const gpuRows = linux ? await gpuNow(t) : null;
    const pressure = linux ? null : parseMemoryPressure(await out('memory_pressure', []));
    const groups = groupCounts(all);
    prevCpus = cur; prevAt = t;
    const res = { at: t, cpu, cores: cur.length, mem: { used, total }, load: os.loadavg().map((x) => Math.round(x * 100) / 100), top };
    if (perCore) res.perCore = perCore;
    if (swap) res.swap = swap;
    try { if (typeof os.uptime === 'function') { const u = os.uptime(); if (Number.isFinite(u)) res.uptime = Math.floor(u); } } catch { /* no uptime */ }
    if (tasks != null) res.tasks = tasks;
    if (procs?.length) res.procs = procs;
    if (diskRows?.length) res.disk = diskRows;
    if (net) res.net = net;
    if (gpuRows?.length) res.gpu = gpuRows;
    if (pressure != null) res.pressure = pressure;
    if (groups) res.groups = groups;
    return res;
  }
  return { sample };
}
