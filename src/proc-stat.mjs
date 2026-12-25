import { readFileSync } from 'node:fs';

// /proc/<pid>/stat: the fields behind the name, which may itself hold spaces and brackets. ticks also counts ended children. null = not whole.
export function parseStat(raw) {
  const end = raw.lastIndexOf(')'), f = raw.slice(end + 2).trim().split(/\s+/); if (end < 0 || !f[19]) return null;
  return { comm: raw.slice(raw.indexOf('(') + 1, end), state: f[0], ppid: Number(f[1]), pgrp: Number(f[2]), sid: Number(f[3]), tpgid: Number(f[5]),
    ticks: [11, 12, 13, 14].reduce((n, i) => n + (Number(f[i]) || 0), 0), start: f[19] };
}
export function procStat(pid) { try { return parseStat(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return null; } }
