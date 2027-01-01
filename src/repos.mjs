// T-0043: the repo a folder belongs to, by its git checkout: the folder that holds .git, or for a git worktree (.git is
// a file naming <repo>/.git/worktrees/<name>) the repo it was cut from. A folder outside any checkout is named by itself
// while it is there; gone (a removed worktree), it names no repo. "personal-" is dropped, as the activity view does.
// Answers are kept: agents share a few dozen folders. The collector stores the name on the agent's row (flow_agent.repo),
// so an agent keeps its repo after its worktree is removed and the server restarts.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, resolve } from 'node:path';

const known = new Map(); const gone = new Map(); // gone: folder -> when it was found missing
const GONE_MS = 10 * 60_000; // a missing folder is looked for again after this, not on every refresh
const clean = (name) => String(name ?? '').replace(/^personal-/, '') || null;
function fromGitFile(file) {
  let text = ''; try { text = readFileSync(file, 'utf8'); } catch { return null; }
  const dir = /^gitdir:\s*(.+)$/m.exec(text)?.[1]?.trim(); if (!dir) return null;
  // a relative gitdir (worktree.useRelativePaths) is read from the folder that holds the .git file
  const m = /^(.*)\/\.git\/worktrees\/[^/]+\/?$/.exec(resolve(dirname(file), dir));
  return m ? basename(m[1]) : null;
}
// cwd: an absolute folder on this machine. Another machine's "machine/project" is not one and names no repo here.
export function repoOfCwd(cwd, { now = Date.now() } = {}) {
  if (!cwd || typeof cwd !== 'string' || !isAbsolute(cwd)) return null;
  if (known.has(cwd)) return known.get(cwd);
  if (now - (gone.get(cwd) ?? -Infinity) < GONE_MS) return null;
  let found = null;
  for (let d = cwd; d && d !== '/' && d !== '.'; d = dirname(d)) {
    let st = null; try { st = statSync(`${d}/.git`); } catch { continue; }
    found = st.isDirectory() ? basename(d) : fromGitFile(`${d}/.git`) ?? basename(d);
    break;
  }
  if (!found && !existsSync(cwd)) { gone.set(cwd, now); return null; }
  gone.delete(cwd);
  const name = clean(found ?? basename(cwd));
  known.set(cwd, name); return name;
}
// A repo as a person wrote it on a ticket: a path is its last folder, and "personal-" is dropped, as for folders.
// T-0429: the home folder is named after its user, so that name is never the name of a repo.
export const notHome = (name, home) => (name && name !== repoName(home) ? name : null);
export const repoName = (s) => (typeof s === 'string' && s.trim() ? clean(basename(s.trim().replace(/\/+$/, ''))) : null);
