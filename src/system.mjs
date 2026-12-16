// System numbers for the System tab (T-0122): CPU, RAM, load and the busiest commands of one machine.
// Pure parsers first, then the sampler that reads ps or /proc. Only command NAMES are kept, never arguments.
// Δ 2026-12-13 (T-0122): new file; owner asked for queue server and Mac htop numbers every 30 seconds.
// Δ 2026-12-14 (T-0134): owner "a dedicated page for monitoring htop": adds per-core CPU, swap, uptime, task count and a process table
// (user, state, rss, time) to the sample; cleanSystem whitelists and bounds each new key. Old five keys and old parsers unchanged.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir, stat } from 'node:fs/promises';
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
      cmd: redact(cleanCmd(r.cmd)) }));
    if (procs.length) out.procs = procs;
  }
  return out;
}

export function createSampler({ platform = process.platform, procRoot = '/proc', exec = defaultExec, os = nodeOs, now = Date.now, topN = 10, procN = 25, passwdFile = '/etc/passwd',
  wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let prevCpus = null, prevProc = null, prevAt = 0, consts = null, passwd = null;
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
    if (!prevCpus) { prevCpus = os.cpus(); prevAt = now(); if (linux) prevProc = await readProc(); await wait(500); }
    const cur = os.cpus(), t = now();
    const cpu = cpuPercent(prevCpus, cur);
    const perCore = corePercents(prevCpus, cur);
    const total = os.totalmem();
    let top = [], used = total - os.freemem(), procs = null, tasks = null, swap = null;
    if (linux) {
      const c = await constants(), curProc = await readProc();
      if (prevProc?.size && curProc.size && t > prevAt) {
        const args = { dtMs: t - prevAt, totalBytes: total, hz: c.hz, pageSize: c.pageSize };
        top = topFromProc(prevProc, curProc, { ...args, n: topN });
        try { procs = await withUsers(pickProcs(procsFromProc(prevProc, curProc, args), procN)); tasks = curProc.size; } catch { procs = null; }
      } else { const txt = await out('ps', PS_LINUX); top = txt ? parsePs(txt, { n: topN }) : []; }
      prevProc = curProc;
      try { swap = parseMeminfoSwap(await readFile(join(procRoot, 'meminfo'), 'utf8')); } catch { swap = null; }
    } else {
      const txt = await out('ps', PS_MAC); top = txt ? parsePs(txt, { n: topN }) : [];
      try { const rows = parsePsWide(await out('ps', PS_MAC_WIDE)); if (rows.length) { procs = pickProcs(rows, procN); tasks = rows.length; } } catch { procs = null; }
      const avail = parseVmStat(await out('vm_stat', []));
      if (avail != null) used = total - avail;
      swap = parseSwapUsage(await out('sysctl', ['-n', 'vm.swapusage']));
    }
    prevCpus = cur; prevAt = t;
    const res = { at: t, cpu, cores: cur.length, mem: { used, total }, load: os.loadavg().map((x) => Math.round(x * 100) / 100), top };
    if (perCore) res.perCore = perCore;
    if (swap) res.swap = swap;
    try { if (typeof os.uptime === 'function') { const u = os.uptime(); if (Number.isFinite(u)) res.uptime = Math.floor(u); } } catch { /* no uptime */ }
    if (tasks != null) res.tasks = tasks;
    if (procs?.length) res.procs = procs;
    return res;
  }
  return { sample };
}
