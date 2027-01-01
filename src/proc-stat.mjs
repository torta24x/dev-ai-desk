import { readFileSync } from 'node:fs';

// /proc/<pid>/stat: the fields behind the name, which may itself hold spaces and brackets. ticks also counts ended children. null = not whole.
export function parseStat(raw) {
  const end = raw.lastIndexOf(')'), f = raw.slice(end + 2).trim().split(/\s+/); if (end < 0 || !f[19]) return null;
  return { comm: raw.slice(raw.indexOf('(') + 1, end), state: f[0], ppid: Number(f[1]), pgrp: Number(f[2]), sid: Number(f[3]), tpgid: Number(f[5]),
    ticks: [11, 12, 13, 14].reduce((n, i) => n + (Number(f[i]) || 0), 0), start: f[19] };
}
export function procStat(pid) { try { return parseStat(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return null; } }
// Δ 2027-01-01 (T-0247): a Claude started by "sh -c 'bash -lc claude'" shares the terminal with the shells above it, and tmux names the pane by the first of them ("sh").
// True = it holds the terminal in the group of its own shells, and nothing else stands between: keys reach it as in any other window.
const SHELLS = new Set(['sh', 'dash', 'bash', 'zsh', 'ksh', 'fish']);
export function wrapped(pid, stat = procStat) {
  const st = stat(pid); if (!st || !(st.pgrp > 0) || st.pgrp === pid || st.pgrp !== st.tpgid) return false;
  for (let up = st.ppid, k = 0; k < 6; k++) { const p = stat(up); if (!p || p.pgrp !== st.pgrp || !SHELLS.has(p.comm)) return false; if (up === st.pgrp) return true; up = p.ppid; }
  return false;
}
