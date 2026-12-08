// Shared by the CI sources (src/ci-replay.mjs, src/ci-nightly.mjs, src/ci-records.mjs) and src/ci.mjs: caps, small
// read-only file helpers and the pid check. Files are only ever opened for reading.
import { readdirSync, lstatSync, statSync, realpathSync, openSync, closeSync, readSync, constants } from 'node:fs';
import { join, sep } from 'node:path';

// Section 7 caps: a report or run.json over 2 MB is skipped, a log over 64 MB gets no step offsets, 2000 entries per root.
export const MAX_JSON = 2 * 1024 * 1024; export const MAX_SCAN = 64 * 1024 * 1024; export const MAX_ENTRIES = 2000;
export const DIED = 'runner died, no verdict';
export const LIVE = new Set(['running', 'queued']);

export const decoder = () => new TextDecoder('utf-8');
export const realOrNull = (p) => { try { return realpathSync(p); } catch { return null; } };
export const inside = (real, root) => Boolean(real && root && (real === root || real.startsWith(root + sep)));
// A run folder as found at scan (A3/A4 of the W1 adversarial check): a real directory, not a symlink, whose realpath
// sits inside its source root's realpath. Its dev:ino and realpath are kept so a later swap is refused at open.
// isRoot: the folder IS the configured root (nightly), which may itself be reached through a symlink.
export function pinFolder(folder, rootReal, isRoot = false) {
  try {
    const st = isRoot ? statSync(folder) : lstatSync(folder);
    if (!st.isDirectory()) return null;
    const real = realpathSync(folder);
    return inside(real, rootReal) ? { real, dev: st.dev, ino: st.ino, isRoot, rootReal } : null;
  } catch { return null; }
}
export const isFile = (p) => { try { return lstatSync(p).isFile(); } catch { return false; } };
export const lsdir = (dir) => { try { return readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
// A small regular file read whole through a no-follow fd; null when it is not a regular file or over max.
export function readSmall(file, max) {
  const st = lstatSync(file);
  if (!st.isFile() || st.size > max) return null;
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const buf = Buffer.alloc(st.size); let n = 0;
    while (n < st.size) { const r = readSync(fd, buf, n, st.size - n, n); if (!r) break; n += r; }
    return buf.subarray(0, n);
  } finally { closeSync(fd); }
}
// Bytes [start, end) of a regular file, through a no-follow fd.
export function readRange(file, start, end) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const buf = Buffer.alloc(Math.max(0, end - start)); let n = 0;
    while (n < buf.length) { const r = readSync(fd, buf, n, buf.length - n, start + n); if (!r) break; n += r; }
    return buf.subarray(0, n);
  } finally { closeSync(fd); }
}
// One parse per file per size:mtime (as src/activity.mjs does).
export function memo(cache, file, st, parse) {
  const key = `${st.size}:${st.mtimeMs}`; const hit = cache.get(file);
  if (hit?.key === key) return hit.value;
  const value = parse(); cache.set(file, { key, value }); return value;
}
// Lines of a buffer with their byte ranges: { start, end (after the newline), text (without it) }.
export function linesOf(buf) {
  const out = []; let at = 0; const dec = decoder();
  while (at < buf.length) {
    const nl = buf.indexOf(10, at); const stop = nl < 0 ? buf.length : nl + 1;
    out.push({ start: at, end: stop, text: dec.decode(buf.subarray(at, nl < 0 ? buf.length : nl)).replace(/\r$/, '') });
    at = stop;
  }
  return out;
}

// /proc/<pid>/stat: the comm field (2) may hold spaces and brackets, so fields are counted after its LAST `)`.
// starttime is field 22 = the 20th value after it.
export function parsePidStart(text) {
  const s = String(text ?? ''); const i = s.lastIndexOf(')');
  if (i < 0) return null;
  const v = Number(s.slice(i + 1).trim().split(/\s+/)[19]);
  return Number.isSafeInteger(v) ? v : null;
}
// A pid is alive when /proc/<pid>/stat is there and, when pidStart is known, is the same process (pid reuse).
export function alive(procRoot, pid, pidStart) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  let stat; try { stat = readSmall(join(procRoot, String(pid), 'stat'), 64 * 1024); } catch { return false; }
  if (!stat) return false;
  return pidStart === null || pidStart === undefined || parsePidStart(stat.toString('utf8')) === pidStart;
}
