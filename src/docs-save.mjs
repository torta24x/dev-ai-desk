// D27 (T-0408, 2026-12-31): the owner saves an MD file from the Docs page. It runs in the worker thread, where the paths are.
//   lockedOf(raw, home) -> { body, eol, masked: [line], locked: [line number] } or null = this file cannot be edited here
//   compose(raw, edited, home) -> { text } or { why: 'locked' }: a line with a hidden part keeps its real text; it cannot be changed, moved or taken out here
//   saveDoc(entry, { rev, text, words }, { home, maxFileBytes, repo, now }) -> { saved: true, commit } | { saved: false, why: 'changed' | 'locked' | 'closed' | 'big' }
//   repo = { root, base } for a file of a repo: the change also goes on a docs work branch, made with git's own objects. No checkout, no index and no other branch is touched, nothing is pushed.
import { execFileSync } from 'node:child_process';
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdtempSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { maskDoc } from './docs-mask.mjs';
import { revOf } from './docs-scan.mjs';

const inside = (p, root) => p.startsWith(root.endsWith(sep) ? root : root + sep);
export function lockedOf(raw, home) {
  if (raw.includes('\0') || raw.includes('�')) return null; const body = raw.replaceAll('\r\n', '\n'), eol = body === raw ? '\n' : '\r\n';
  if (body.includes('\r') || (eol === '\r\n' && body.replaceAll('\n', '\r\n') !== raw)) return null; // both kinds of line ends in one file: a save would change lines nobody touched
  const lines = body.split('\n'), masked = maskDoc(body, { home }).split('\n'); if (masked.length !== lines.length) return null;
  return { body, eol, lines, masked, locked: lines.flatMap((l, i) => (l === masked[i] ? [] : [i + 1])) };
}
export function compose(raw, edited, home) {
  const at = lockedOf(raw, home); if (!at) return { why: 'closed' }; const hold = new Set(at.locked.map((n) => at.masked[n - 1]));
  const real = at.lines.filter((_, i) => hold.has(at.masked[i])), seen = at.masked.filter((l) => hold.has(l)); let k = 0; const back = [];
  const out = edited.replaceAll('\r\n', '\n').split('\n').map((l, i) => { if (!hold.has(l)) return l; if (seen[k] !== l) { k = Infinity; return l; } if (real[k] !== l) back.push(i); return real[k++]; });
  if (k !== seen.length) return { why: 'locked' };
  const again = maskDoc(out.join('\n'), { home }).split('\n'); if (back.some((i) => again[i] === out[i])) return { why: 'locked' }; // a hidden part must not come into sight by a change of the lines round it
  return { text: out.join('\n').replaceAll('\n', at.eol) };
}

const day = (ms) => { const d = new Date(ms), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const branchFor = (ms) => `work/${day(ms)}-docs-edits-saved-on-the-docs-page-of-the-dev-desk`;
// The change alone goes on the branch: what else is not committed in that folder stays out of it.
export function commitDoc({ root, base, path, before, after, words, now }) {
  const branch = branchFor(now), dir = mkdtempSync(join(tmpdir(), 'desk-docs-')), env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index'), GIT_TERMINAL_PROMPT: '0' };
  const git = (args, input) => execFileSync('git', ['-C', root, ...args], { env, input, timeout: 15_000, maxBuffer: 32 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  const say = (args) => { try { return git(args).toString().trim(); } catch { return null; } };
  try {
    const rel = relative(root, path).split(sep).join('/'); if (say(['worktree', 'list', '--porcelain'])?.split('\n').includes(`branch refs/heads/${branch}`)) return { why: 'branch_open', branch };
    const old = say(['rev-parse', '--verify', '-q', `refs/heads/${branch}^{commit}`]), from = old || say(['rev-parse', '--verify', '-q', `${base ?? 'HEAD'}^{commit}`]); if (!from) return { why: 'no_base' };
    const row = /^(\d{6}) blob ([0-9a-f]+)\t/.exec(say(['ls-tree', from, '--', `:(top,literal)${rel}`]) ?? ''); if (!row || !row[1].startsWith('100')) return { why: 'not_there' };
    const there = git(['cat-file', 'blob', row[2]]); let next = after;
    if (!there.equals(before)) {
      if (there.equals(after)) return { why: 'same', branch }; const f = ['there', 'before', 'after'].map((n) => join(dir, n)); [there, before, after].forEach((b, i) => writeFileSync(f[i], b));
      try { next = git(['merge-file', '-p', ...f]); } catch { return { why: 'too_far' }; } if (next.equals(there)) return { why: 'same', branch };
    }
    const blob = git(['hash-object', '-w', '--stdin'], next).toString().trim(); git(['read-tree', from]); git(['update-index', '--cacheinfo', `${row[1]},${blob},${rel}`]);
    const sha = git(['commit-tree', git(['write-tree']).toString().trim(), '-p', from], `${words}\n`).toString().trim(); git(['update-ref', '-m', 'saved on the Docs page', `refs/heads/${branch}`, sha, old || '0'.repeat(sha.length)]);
    return { branch, sha: sha.slice(0, 7) };
  } catch { return { why: 'git' }; } finally { rmSync(dir, { recursive: true, force: true }); }
}

export function saveDoc(entry, { rev, text, words }, { home, maxFileBytes, repo = null, now = Date.now() }) {
  const real = realpathSync(entry.path), name = basename(real); if (real !== entry.real || !inside(real, realpathSync(entry.root)) || !/\.md$/i.test(name)) return null;
  const fd = openSync(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); let st, raw; try { st = fstatSync(fd); if (!st.isFile() || st.nlink > 1) return null; if (st.size > maxFileBytes) return { saved: false, why: 'closed' }; raw = readFileSync(fd); } finally { closeSync(fd); }
  if (revOf(st) !== rev) return { saved: false, why: 'changed' }; const was = raw.toString('utf8'); if (!Buffer.from(was).equals(raw)) return { saved: false, why: 'closed' };
  const made = compose(was, text, home); if (made.why) return { saved: false, why: made.why }; const next = Buffer.from(made.text); if (next.length > maxFileBytes) return { saved: false, why: 'big' };
  if (next.equals(raw)) return { saved: true, commit: null, same: true };
  const half = join(dirname(real), `.${name}.${process.pid}.new`);
  try { writeFileSync(half, next, { flag: 'wx', mode: 0o600 }); chmodSync(half, st.mode & 0o777); if (revOf(lstatSync(real)) !== rev) { rmSync(half, { force: true }); return { saved: false, why: 'changed' }; } renameSync(half, real); } catch (e) { if (e.code !== 'EEXIST') rmSync(half, { force: true }); throw e; }
  let commit = null; if (repo) try { commit = commitDoc({ root: realpathSync(repo.root), base: repo.base, path: real, before: raw, after: next, words, now }); } catch { commit = { why: 'git' }; }
  return { saved: true, commit };
}
