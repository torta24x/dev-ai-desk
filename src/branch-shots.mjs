// Delta 2026-12-22 (T-0208): the saved screenshots of a branch's worktree, newest first, for the Branches page. One list
// gives both the count of a branch and the picture the page asks for.
// The folder comes from the reader (git worktree list of a configured project), never from a request. A file is served
// only when it sits, link free, inside that worktree, the worktree sits inside an allowed root, and its first bytes
// say it is a PNG of a whole page. Files are only ever opened for reading.
import { constants } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import { join, isAbsolute, basename } from 'node:path';
import { inside } from './ci-files.mjs';

const DEFAULT_DIRS = ['.playwright-mcp', '.cache'], DEFAULT_MAX = 4 * 1024 * 1024, CEILING = 16 * 1024 * 1024;
const MIN_BYTES = 4 * 1024; // under it: an empty page
const MAX_DEPTH = 3, MAX_ENTRIES = 3000, MAX_TRIES = 400, MAX_LIST = 20, PICK_MS = 60000, AGAIN_MS = 5000, MAX_KEPT = 1000;
const HEAD_BYTES = 24; // the signature, the width and the height
const MIN_WIDTH = 1920, MIN_HEIGHT = 500; // the size the desk is designed at; a lower one is a strip of a page
const SKIP_DIRS = new Set(['node_modules', '.git', 'test-results']);
// Shots of a failure or of a planted fault are not "what this branch looks like".
const NOT_A_RESULT = /(mutant|base-red|(^|[-_.])red([-_.]|$)|fail|error|diff|actual|expected|retry|trace)/i;
// Delta 2026-12-24 (T-0236): what a picture is, by its file name: a flowchart, a test result, or a plain screenshot.
const FLOW = /(^|[-_.])(flowchart|old-vs-new)([-_.]|$)/i, RESULT = /(^|[-_.])(results?|tests-pass)([-_.]|$)|[-_.]tests$/i;
const PROOF = /(^|[-_.])tests?-(results?|pass)([-_.]|$)|[-_.]tests$/i; // the picture of a test run: never a screenshot of a page
export const shotClass = (name) => { const n = name.replace(/\.png$/i, ''); return FLOW.test(n) ? 'flow' : RESULT.test(n) ? 'result' : 'shot'; };
const HASH_NAME = /^[0-9a-f]{40}\.\w+$/i; // a part of a test report, not a named screenshot
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const realOrNull = (p) => realpath(p).catch(() => null);

// A folder to search, named from the worktree: relative, no "..", no empty part, never a skipped folder.
const goodDir = (d) => typeof d === 'string' && !isAbsolute(d) && d.split('/').every((p) => p && p !== '.' && p !== '..' && !SKIP_DIRS.has(p));

// The `branches.shots` block with its defaults. A bad root or folder is dropped with one console line.
export function shotSettings(raw, { home, warn = console.warn } = {}) {
  const keep = (list, ok, what) => (Array.isArray(list) ? list : []).filter((v) => { if (ok(v)) return true; warn(`branches.shots.${what}: one entry refused`); return false; });
  const full = (r) => (typeof r === 'string' && r.startsWith('~/') && home ? join(home, r.slice(2)) : r);
  const max = Number(raw?.maxBytes);
  return {
    roots: keep(raw?.roots, (r) => typeof full(r) === 'string' && isAbsolute(full(r)) && full(r) !== '/', 'roots').map(full),
    dirs: raw?.dirs === undefined ? [...DEFAULT_DIRS] : keep(raw.dirs, goodDir, 'dirs'),
    maxBytes: max > 0 ? Math.min(max, CEILING) : DEFAULT_MAX,
  };
}

// The first bytes alone decide: a PNG by its content, wide enough and not a strip.
const pageShot = (b) => b.length >= HEAD_BYTES && b.subarray(0, 8).equals(PNG) && b.toString('latin1', 12, 16) === 'IHDR' && b.readUInt32BE(16) >= MIN_WIDTH && b.readUInt32BE(20) >= MIN_HEIGHT;

// Opens one file found by the walk. `file` must be its own real path (no link on the way), and the opened file must be
// the one the walk saw (`seen`, its lstat): a swap in between is refused. The first bytes are judged before the rest is
// read, and the rest is read only for `whole`. True or the bytes; null = refused.
async function readShot(file, seen, maxBytes, whole) {
  let fh = null;
  try {
    fh = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st = await fh.stat();
    if (!st.isFile() || st.nlink !== 1 || st.size < HEAD_BYTES || st.size > maxBytes || st.size !== seen.size) return null;
    if (st.dev !== seen.dev || st.ino !== seen.ino || st.ctimeMs !== seen.ctimeMs || (await realpath(file)) !== file) return null;
    const head = Buffer.alloc(HEAD_BYTES);
    if (!(await fill(fh, head)) || !pageShot(head)) return null;
    if (!whole) return true;
    const buf = Buffer.alloc(st.size);
    return (await fill(fh, buf)) && buf.subarray(0, HEAD_BYTES).equals(head) ? buf : null;
  } catch { return null; } finally { await fh?.close().catch(() => {}); }
}
// Fills buf from the start of the file; false when the file is shorter.
async function fill(fh, buf) {
  for (let n = 0; n < buf.length;) { const { bytesRead } = await fh.read(buf, n, buf.length - n, n); if (!bytesRead) return false; n += bytesRead; }
  return true;
}
// Delta 2026-12-24 (T-0244): the pictures "old left, new right" that a branch commits for itself: docs/before-after/<branch>/<name>.png.
// Only the files right in the folder of that branch: the folders of other branches come along in the same worktree.
const BEFORE_AFTER = 'docs/before-after';
// The folder has the name as it is, or with each slash as a dash; `dash` false = another branch has exactly that name.
const ownDirs = (branch, dash) => (typeof branch === 'string' && branch.split('/').every((p) => p && p !== '.' && p !== '..' && !p.includes('\0')) ? [...new Set([branch, ...(dash ? [branch.replaceAll('/', '-')] : [])])].map((n) => join(BEFORE_AFTER, n)) : []);

const safeName = (file) => (/^[\w.-]{1,80}$/.test(basename(file)) ? basename(file) : 'screenshot');

// Image files of the branch's own folders, whatever their time (a checkout makes all files new), then those under the searched folders, newest first. Links are never followed; the walk is bounded.
async function candidates(tree, dirs, own, sinceMs, maxBytes) {
  const found = [], queue = [], shelf = join(tree, BEFORE_AFTER); let left = MAX_ENTRIES;
  for (const d of own) { const path = join(tree, d); if (await realOrNull(path) === path) queue.push({ path, depth: MAX_DEPTH, own: true }); }
  for (const d of dirs.filter(goodDir)) { const path = join(tree, d); if (await realOrNull(path) === path) queue.push({ path, depth: 0 }); }
  for (let q = queue.shift(); q && left > 0; q = queue.shift()) {
    if (!q.own && inside(q.path, shelf)) continue;
    let dir = null;
    try {
      dir = await opendir(q.path);
      for (let e = await dir.read(); e && left > 0; e = await dir.read()) {
        left -= 1;
        const refused = NOT_A_RESULT.test(e.name) && !(e.isFile() && (q.own ? shotClass(e.name) !== 'result' : shotClass(e.name) === 'flow')); // a flowchart is often about errors and retries
        if (refused || HASH_NAME.test(e.name)) continue;
        const path = join(q.path, e.name);
        if (e.isDirectory()) { if (q.depth < MAX_DEPTH && !SKIP_DIRS.has(e.name)) queue.push({ path, depth: q.depth + 1 }); continue; }
        if (!e.isFile() || !/\.png$/i.test(e.name)) continue;
        const st = await lstat(path).catch(() => null);
        if (st?.isFile() && st.size >= MIN_BYTES && st.size <= maxBytes && (q.own || st.mtimeMs >= sinceMs)) found.push({ path, st, own: q.own === true });
      }
    } catch { /* a folder that went away */ } finally { await dir?.close().catch(() => {}); }
  }
  const byName = (a, b) => { const x = basename(a.path), y = basename(b.path); return x < y ? -1 : x > y ? 1 : 0; }; // a checkout gives many files one time, and a folder has no fixed order
  return { found: found.sort((a, b) => b.own - a.own || b.st.mtimeMs - a.st.mtimeMs || byName(a, b)), cut: left <= 0 };
}

// The screenshots of a worktree, newest first, one per file name, at most MAX_LIST: { tree, files: [{ path, st }], cut, plain, results, flow }.
// plain and results = how many of each, a picture of a test run not counted; looked for until they are MAX_LIST together; flow = there is one. They may be older than the list, so
// the search goes on past it, and opens only what is still looked for.
// cut = a limit ended the search, so there may be more. null = this folder may not be read.
async function listShots({ dir, roots = [], dirs = DEFAULT_DIRS, since = null, maxBytes = DEFAULT_MAX, branch = null, dash = true }) {
  if (typeof dir !== 'string' || !isAbsolute(dir)) return null;
  const tree = await realOrNull(dir);
  if (!tree || !(await insideOne(tree, roots))) return null;
  const { found, cut } = await candidates(tree, dirs, ownDirs(branch, dash), Number.isFinite(since) ? since : 0, maxBytes), files = [], names = new Set();
  const has = { shot: 0, flow: 0, result: 0 }; let proofs = 0; let tries = 0, stopped = false;
  const wanted = (kind) => (kind !== 'shot' && !has[kind]) || (kind !== 'flow' && has.shot + has.result - proofs < MAX_LIST); // a result is a screenshot too on a branch that owes those
  const told = new Set();
  for (const c of found) {
    const name = basename(c.path), kind = shotClass(name), listed = files.length < MAX_LIST;
    const kinds = c.own && kind === 'shot' ? ['shot', 'flow'] : [kind]; // old and new side by side: a screenshot, or the flowchart of a branch that owes that; a flowchart by its name is never a screenshot
    if (names.has(name) || (!listed && !kinds.some(wanted))) continue;
    if (tries === MAX_TRIES) { stopped = true; break; }
    tries += 1; if (!(await readShot(c.path, c.st, maxBytes, false))) continue;
    names.add(name); if (listed) files.push(c);
    if (c.own) { const one = name.toLowerCase().replace(/-close\.png$/, '.png'); if (told.has(one)) continue; told.add(one); } // x-close.png is the close look of x.png
    for (const k of kinds) has[k] += 1;
    if (kind === 'result' && PROOF.test(name.replace(/\.png$/i, ''))) proofs += 1;
  }
  return { tree, files, cut: cut || stopped, plain: has.shot, results: has.result - proofs, result: has.result > 0, flow: has.flow > 0 };
}

// One search at a time in this process, for counts and pictures alike: a burst of asks waits in line, off the event loop.
let line = Promise.resolve();
const inLine = (fn) => { const mine = line.then(fn); line = mine.catch(() => {}); return mine; };

// { have, results, cut, flow, result } for a branch, have = its plain screenshots, results = its result pictures, or null = this folder may not be read.
export const countShots = (ask) => inLine(async () => { const got = await listShots(ask); return got && { have: got.plain, results: got.results, cut: got.cut, flow: got.flow, result: got.result }; });

// The n-th screenshot of a worktree: { buf, type, at, name, total }, or null. `cache` (a Map) and `key` keep the list for a
// minute, also an empty one, so a second ask does no walk; a number past the list looks again after AGAIN_MS. The checks on the root and on the file run on every ask.
export const pickShot = (ask) => inLine(() => pick(ask));

async function pick({ cache = null, key = null, n = 0, now = Date.now, ...ask } = {}) {
  const { dir, roots = [], since = null, maxBytes = DEFAULT_MAX } = ask;
  const read = async (got) => {
    const f = got.files[n], buf = f && await readShot(f.path, f.st, maxBytes, true);
    return buf ? { buf, type: 'image/png', at: f.st.mtimeMs, name: safeName(f.path), total: got.files.length } : null;
  };
  const kept = cache?.get(key);
  if (kept && kept.since === since && now() - kept.picked < PICK_MS) {
    const tree = typeof dir === 'string' && isAbsolute(dir) ? await realOrNull(dir) : null;
    if (tree === kept.tree && (await insideOne(tree, roots))) {
      const shot = await read(kept);
      if (shot || (!kept.files[n] && now() - kept.picked < AGAIN_MS)) return shot;
    }
  }
  const got = await listShots(ask);
  if (!got) return null;
  if (cache) { cache.delete(key); if (cache.size >= MAX_KEPT) cache.delete(cache.keys().next().value); cache.set(key, { ...got, since, picked: now() }); }
  return read(got);
}

// Delta 2026-12-29 (T-0324): one picture that a ticket lists by its full path: { buf, type, at, name }, or null = refused, with no word why.
// Links are resolved first and the root is judged on the real path, so a link that leaves the roots gives nothing.
export const listedShot = (file, { roots = [], maxBytes = DEFAULT_MAX } = {}) => inLine(async () => {
  if (typeof file !== 'string' || !isAbsolute(file) || !/\.png$/i.test(file)) return null;
  const real = await realOrNull(file); if (!real || !(await insideOne(real, roots))) return null;
  const st = await lstat(real).catch(() => null), buf = st?.isFile() ? await readShot(real, st, maxBytes, true) : null;
  return buf ? { buf, type: 'image/png', at: st.mtimeMs, name: safeName(file) } : null; // the name on the ticket, not the one a link leads to
});
async function insideOne(tree, roots) {
  for (const r of roots) if (typeof r === 'string' && isAbsolute(r) && inside(tree, await realOrNull(r))) return true;
  return false;
}
