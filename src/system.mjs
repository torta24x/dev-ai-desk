// System numbers for the System tab (T-0122): CPU, RAM, load and the busiest commands of one machine.
// Pure parsers first, then the sampler that reads ps or /proc. Only command NAMES are kept, never arguments.
// Δ 2026-12-13 (T-0122): new file; owner asked for queue server and Mac htop numbers every 30 seconds.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir } from 'node:fs/promises';
import nodeOs from 'node:os';
import { join } from 'node:path';
import { homeless, redact } from './collector.mjs';

const run = promisify(execFile);
const defaultExec = (file, args) => run(file, args, { timeout: 5000 });
const one = (n) => Math.round(n * 10) / 10;
const PS_LINUX = ['-e', '-o', 'pid,pcpu,pmem,comm', '--sort=-pcpu'];
const PS_MAC = ['-A', '-c', '-r', '-o', 'pid,pcpu,pmem,comm']; // never -e here: BSD ps prints the environment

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
  return { cpu, cores, mem: { used, total }, load, top };
}

export function createSampler({ platform = process.platform, procRoot = '/proc', exec = defaultExec, os = nodeOs, now = Date.now, topN = 10,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let prevCpus = null, prevProc = null, prevAt = 0, consts = null;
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
        try { const s = parseProcStat(await readFile(join(procRoot, x, 'stat'), 'utf8')); if (s) map.set(s.pid, { comm: s.comm, ticks: s.ticks, rssPages: s.rssPages }); } catch { /* process gone */ }
      }));
    } catch { /* no /proc */ }
    return map;
  }
  async function sample() {
    const linux = platform !== 'darwin';
    if (!prevCpus) { prevCpus = os.cpus(); prevAt = now(); if (linux) prevProc = await readProc(); await wait(500); }
    const cur = os.cpus(), t = now();
    const cpu = cpuPercent(prevCpus, cur);
    const total = os.totalmem();
    let top = [], used = total - os.freemem();
    if (linux) {
      const c = await constants(), curProc = await readProc();
      if (prevProc?.size && curProc.size && t > prevAt) top = topFromProc(prevProc, curProc, { dtMs: t - prevAt, totalBytes: total, n: topN, hz: c.hz, pageSize: c.pageSize });
      else { const txt = await out('ps', PS_LINUX); top = txt ? parsePs(txt, { n: topN }) : []; }
      prevProc = curProc;
    } else {
      const txt = await out('ps', PS_MAC); top = txt ? parsePs(txt, { n: topN }) : [];
      const avail = parseVmStat(await out('vm_stat', []));
      if (avail != null) used = total - avail;
    }
    prevCpus = cur; prevAt = t;
    return { at: t, cpu, cores: cur.length, mem: { used, total }, load: os.loadavg().map((x) => Math.round(x * 100) / 100), top };
  }
  return { sample };
}
