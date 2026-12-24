import { readFileSync } from 'node:fs';

// /proc/<pid>/stat: the fields behind the name, which may itself hold spaces and brackets.
export function procStat(pid) {
  try {
    const raw = readFileSync(`/proc/${pid}/stat`, 'utf8'); const f = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return { state: f[0], ppid: Number(f[1]), pgrp: Number(f[2]), tpgid: Number(f[5]), start: f[19] };
  } catch { return null; }
}
