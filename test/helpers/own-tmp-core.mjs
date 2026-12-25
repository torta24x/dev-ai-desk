// Rules for the temp folder of one test process: who owns `ddt-<pid>-XXXXXX`, and when it may go.
// No side effect on import, never throws, prints nothing. Every doubt ends in "keep it".
import { lstatSync, opendirSync, readFileSync, readlinkSync, rmSync, rmdirSync, unlinkSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export const NAME_RE = /^ddt-(\d{1,7})-[A-Za-z0-9]{6}$/;
const GONE = new Set(['ENOENT', 'ESRCH']);
const isText = (x) => typeof x === 'string' && x !== '';
const attempt = (fn) => { try { return fn(); } catch { return null; } };

// Field 22 of a stat line. The command name can hold spaces and brackets, so count from the last ")".
// One field further is the memory size, which changes: every live owner would then read as dead.
function startOf(line) {
  const end = line.lastIndexOf(')');
  const fields = end < 0 ? [] : line.slice(end + 2).trim().split(' ');
  return fields.length >= 20 && /^\d+$/.test(fields[19]) ? fields[19] : null;
}

export function readStart(procRoot, pid) {
  try {
    const start = startOf(readFileSync(join(procRoot, String(pid), 'stat'), 'utf8'));
    return start === null ? { state: 'unknown' } : { state: 'ok', start };
  } catch (e) {
    return { state: GONE.has(e?.code) ? 'gone' : 'unknown' };
  }
}

// canSweep is false where /proc is missing or shows another pid space: there a live owner can look dead.
export function selfId({ procRoot = '/proc' } = {}) {
  const uid = attempt(() => process.getuid()) ?? null;
  const start = attempt(() => startOf(readFileSync(join(procRoot, 'self/stat'), 'utf8')));
  const ns = attempt(() => readlinkSync(join(procRoot, 'self/ns/pid'))) || null;
  const boot = attempt(() => readFileSync(join(procRoot, 'sys/kernel/random/boot_id'), 'utf8').trim()) || null;
  const known = process.platform === 'linux' && uid !== null && start !== null && ns !== null && boot !== null;
  const canSweep = known && readStart(procRoot, process.pid).start === start;
  return { pid: process.pid, uid, start, ns, boot, canSweep };
}

function readMark(dir, uid) {
  const file = join(dir, 'owner');
  const st = attempt(() => lstatSync(file));
  if (!st?.isFile() || st.uid !== uid || st.size > 512) return null;
  const m = attempt(() => JSON.parse(readFileSync(file, 'utf8')));
  if (m?.v !== 1 || !Number.isInteger(m.pid) || m.pid <= 0) return null;
  if (!isText(m.start) || !/^\d+$/.test(m.start) || !isText(m.ns) || !isText(m.boot)) return null;
  return String(m.pid) === NAME_RE.exec(basename(dir))[1] ? m : null;
}

export function verdict(path, id, { procRoot = '/proc' } = {}) {
  try {
    const dir = resolve(path); // no trailing slash: lstat of "link/" would follow the link
    if (!NAME_RE.test(basename(dir))) return 'keep:name';
    const st = lstatSync(dir);
    if (!st.isDirectory()) return 'keep:not-dir';
    if (st.uid !== id.uid) return 'keep:uid';
    const mark = readMark(dir, id.uid);
    if (!mark) return 'keep:mark';
    if (mark.ns !== id.ns) return 'keep:ns';
    if (mark.boot !== id.boot) return 'keep:boot';
    const now = readStart(procRoot, mark.pid);
    if (now.state === 'gone') return 'remove';
    if (now.state !== 'ok') return 'keep:unknown';
    return now.start === mark.start ? 'keep:alive' : 'remove'; // another start: the pid was used again
  } catch {
    return 'keep:error';
  }
}

// Runs one removal step. True when the entry is gone, also when another sweeper was faster.
function gone(step) {
  try { step(); return true; } catch (e) { return e?.code === 'ENOENT'; }
}

function removeTree(path) {
  // Two sweepers in one tree trip over each other (ENOENT, ENOTEMPTY): look again, a few times.
  for (let i = 0; i < 5; i++) {
    try {
      if (lstatSync(path).isDirectory()) rmSync(path, { recursive: true, force: true, maxRetries: 0 });
      else unlinkSync(path);
    } catch (e) {
      if (e?.code !== 'ENOENT' && e?.code !== 'ENOTEMPTY') return false;
    }
    const left = attempt(() => lstatSync(path));
    if (!left) return true;
  }
  return false;
}

// The mark goes after the content, so a removal that dies midway leaves a folder the next sweep still knows.
// The folder itself goes by rmdir only: one that got other content stays.
export function removeOwned(path) {
  try {
    const dir = resolve(path);
    if (!NAME_RE.test(basename(dir)) || !lstatSync(dir).isDirectory()) return false;
    return removeTree(join(dir, 't')) && gone(() => unlinkSync(join(dir, 'owner'))) && gone(() => rmdirSync(dir));
  } catch (e) {
    return e?.code === 'ENOENT';
  }
}

// One level of `base`. The folder of `id` itself needs no special case: its owner is alive.
export function sweep(base, id, { procRoot = '/proc', budgetMs = 2000 } = {}) {
  const count = { removed: 0, kept: 0 };
  if (!id?.canSweep) return count;
  const until = performance.now() + budgetMs;
  let list = null;
  try {
    list = opendirSync(base);
    for (let e = list.readSync(); e && performance.now() < until; e = list.readSync()) {
      if (!NAME_RE.test(e.name)) continue;
      const dir = join(base, e.name);
      if (verdict(dir, id, { procRoot }) === 'remove' && removeOwned(dir)) count.removed++;
      else count.kept++;
    }
  } catch { /* the rest waits for the next start */ } finally {
    attempt(() => list?.closeSync());
  }
  return count;
}
