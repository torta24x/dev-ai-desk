// Account handover (T-0247): is this conversation open anywhere on the machine? One rule for the start, for "it has ended" and for the
// end of a run. A session file with its living process says which conversation that Claude has: its command line (--continue, --resume)
// and its folder count only when it has no such file.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { folderOf, lives, processes } from './handover-keys.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// -> { state: 'none' | 'one' | 'two' | 'unknown', pid }. unknown = the programs cannot be listed, or one of them may have it.
export async function openState(box, s) {
  const id = s.sessionId, procs = await processes(box); if (!procs) return { state: 'unknown' };
  const hits = new Set(), files = new Map(); let doubt = false, list;
  try { list = await readdir(join(box.claudeDir, 'sessions')); } catch (e) { list = []; doubt ||= e.code !== 'ENOENT'; }
  for (const n of list.filter((x) => /^\d+\.json$/.test(x))) {
    let f; try { f = JSON.parse(await readFile(join(box.claudeDir, 'sessions', n), 'utf8')); } catch { continue; }
    const p = procs.get(f?.pid); if (!p || !UUID.test(f.sessionId ?? '')) continue; // a leftover: nothing lives under that number
    const same = lives(box.procDir, p.pid, f.procStart); // null = cannot tell whose file it is
    if (same) { files.set(p.pid, f.sessionId); if (f.sessionId === id) hits.add(p.pid); } else if (same === null) doubt ||= f.sessionId === id && p.kind === 'claude';
  }
  for (const p of procs.values()) {
    if (!p.kind || files.has(p.pid)) continue; // its own file says which conversation is open: the command line can be old, or of a copy (--fork-session)
    const here = p.ids.includes(id?.toLowerCase());
    if (here && p.kind === 'claude' && !p.fork) hits.add(p.pid);
    // A shell or script that is about to become a Claude, a copy that has no file yet, or "the newest one of this folder", which may be this one.
    else if (here || (p.open && !p.ids.length && [s.cwd, null].includes(folderOf(box.procDir, p.pid)))) doubt = true;
  }
  // A helper process of a Claude can carry the same command line: only the top one counts.
  const below = (pid) => {
    const seen = new Set([pid]);
    for (let up = procs.get(pid)?.ppid; up && !seen.has(up); up = procs.get(up)?.ppid) { if (hits.has(up)) return true; seen.add(up); }
    return false;
  };
  const top = [...hits].filter((pid) => !below(pid));
  return top.length > 1 ? { state: 'two' } : top.length ? { state: 'one', pid: top[0] } : { state: doubt ? 'unknown' : 'none' };
}
