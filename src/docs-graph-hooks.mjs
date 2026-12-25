// Δ 2026-12-25 (T-0252): for the diagrams of the Docs tab: which guard is wired in which settings file, how many env files hold one key, and the
// text of a file on a branch. hookOf and envOf take texts and open nothing. No command, env value, path or error text leaves this module: only
// event, matcher, label, a count or a short code. What cannot be read is "unread", never "not wired"; what may be wired in part is never "wired".
// texts = { [key]: { text: string|null, label, gone?: true } }; text null or no such key = could not be read.
import { execFileSync } from 'node:child_process';
import { codeOf } from './docs-reader.mjs';

const UNREAD = { code: 'unread', text: 'could not be read' }, NOT_WIRED = { code: 'notwired', text: 'not wired' }, WIRED = { code: 'wired', text: 'wired' };
const EVENT = /^[A-Z][A-Za-z]{2,30}$/, MATCHER = /^[\w |,.*()^$-]{1,60}$/;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// A whole file name: "old-x.py" and "x.py.bak" are other files.
const naming = (name) => new RegExp(`(?<![\\w.-])${name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}(?![\\w.~/-])`);

const matcherOf = (m) => (m === undefined || m === '' || m === '*' ? 'any' : typeof m === 'string' && MATCHER.test(m) ? m : 'a pattern');
const runs = (hook, name) => hook?.type === 'command' && [hook.command, ...(Array.isArray(hook.args) ? hook.args : [])]
  .some((s) => typeof s === 'string' && name.test(s.replace(/(^|\s)#.*/g, '$1'))); // behind a # stands a remark

// null = not readable; else { hits, disabled }. atTop: a file of parked hooks may have its events at the top; Claude Code itself does not read those.
function hitsOf(entry, key, name, atTop) {
  if (typeof entry?.text !== 'string') return null;
  let all; try { all = JSON.parse(entry.text); } catch { return null; } // the message quotes the file
  if (!isObject(all)) return null;
  const events = all.hooks === undefined ? (atTop ? all : {}) : all.hooks, hits = [];
  if (!isObject(events)) return null;
  for (const [event, groups] of Object.entries(events)) {
    if (!EVENT.test(event)) continue;
    if (!Array.isArray(groups)) return null;
    for (const g of groups) {
      if (!Array.isArray(g?.hooks)) return null;
      if (g.hooks.some((h) => runs(h, name))) hits.push({ key, label: entry.label, event, matcher: matcherOf(g.matcher) });
    }
  }
  return { hits, disabled: all.disableAllHooks === true };
}

// read = { hook, in: [key], off?: [key] } -> { mark: { code, text }, where: [{ key, label, event, matcher }] }
export function hookOf(read, texts) {
  const name = naming(read.hook), found = read.in.map((key) => hitsOf(texts[key], key, name, false));
  const live = found.flatMap((f) => (f && !f.disabled ? f.hits : []));
  if (!found.length || found.includes(null)) return { mark: { ...UNREAD }, where: live }; // "only <the other file>" would be a guess
  const having = found.filter((f) => !f.disabled && f.hits.length);
  if (having.length === found.length) return { mark: { ...WIRED }, where: live };
  if (having.length) return { mark: { code: 'partly', text: `only ${having.map((f) => f.hits[0].label).join(', ')}` }, where: live };
  const parked = (read.off ?? []).map((key) => (texts[key]?.gone ? { hits: [] } : hitsOf(texts[key], key, name, true)));
  const off = [...found, ...parked].flatMap((f) => f?.hits ?? []);
  if (off.length) return { mark: { code: 'off', text: 'off' }, where: off };
  return { mark: parked.includes(null) ? { ...UNREAD } : { ...NOT_WIRED }, where: [] };
}

// read = { env, in: [key], holds, say } -> { mark, have, of }. The value is compared here and goes nowhere.
export function envOf(read, texts) {
  const name = naming(read.holds), start = `${read.env}=`, of = read.in.length;
  const found = read.in.map((key) => {
    const text = texts[key]?.text; if (typeof text !== 'string') return null;
    const line = text.split(/\r?\n/).findLast((l) => l.startsWith(start)); // the last one wins
    return line !== undefined && name.test(line.slice(start.length));
  });
  if (!of || found.includes(null)) return { mark: { ...UNREAD }, have: null, of };
  const have = found.filter(Boolean).length;
  return { mark: have === of ? { ...WIRED } : have ? { code: 'partly', text: `${have} of ${of} ${read.say ?? 'files'}` } : { ...NOT_WIRED }, have, of };
}

// One for all commands of one scan: they share `ms`, because a click on a file waits in the same thread. No shell. An error keeps a code only.
export function scanRun({ exec = execFileSync, now = () => performance.now(), ms: total = 4000 } = {}) {
  const end = now() + total;
  const fail = (code) => Object.assign(new Error(code), { code });
  // A GIT_DIR of the desk would beat -C and read another repository.
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' };
  return (cmd, args, { ms = 3000, max = 524_288 } = {}) => {
    const timeout = Math.floor(Math.min(ms, end - now()));
    if (timeout < 1) throw fail('budget');
    try { return String(exec(cmd, args, { encoding: 'utf8', timeout, maxBuffer: max, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'], env })); }
    catch (e) { throw fail(!e?.code && Number.isInteger(e?.status) ? `exit_${e.status}` : codeOf(e)); }
  };
}

const REPO = /^\/[^\0\r\n]*$/, REF = /^[A-Za-z0-9][\w./-]{0,99}$/, PATH = /^[\w.][\w. /-]{0,199}$/, SHA = /^[0-9a-f]{40,64}$/;
const fits = (re, v) => typeof v === 'string' && re.test(v) && (re === REPO || !v.includes('..'));
const KEEP = 120; // texts; a diagram has at most 60 files
const texts = new Map(); // repo, ref and path -> { sha, text }
const looked = new WeakMap(); // the run of one scan -> repo and ref -> { sha } | { code }

// -> { text, sha } | { text: null, code, gone?: true }. cat-file and not show: show can start a text filter that the repository names.
export function gitText({ repo, ref, path }, run, kept = texts) {
  if (!fits(REPO, repo) || !fits(REF, ref) || !fits(PATH, path)) return { text: null, code: 'bad_git' };
  const git = (...args) => { try { return { out: run('git', ['--no-pager', '-C', repo, ...args]) }; } catch (e) { return { code: codeOf(e) }; } };
  const heads = looked.get(run) ?? new Map(), branch = `${repo}\0${ref}`, key = `${branch}\0${path}`; looked.set(run, heads);
  if (!heads.has(branch)) {
    const r = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`), sha = r.out?.trim();
    heads.set(branch, r.code ? { code: r.code } : SHA.test(sha) ? { sha } : { code: 'no_commit' });
  }
  const { sha, code } = heads.get(branch); if (code) return { text: null, code };
  const had = kept.get(key); if (had?.sha === sha) return { text: had.text, sha };
  const got = git('cat-file', 'blob', `${sha}:${path}`);
  if (got.code) { // git ends with 128 for a missing file and for a broken repository: only an empty list proves "gone"
    const gone = got.code === 'exit_128' && git('ls-tree', '--full-tree', sha, '--', path).out === '';
    return gone ? { text: null, code: 'gone', gone } : { text: null, code: got.code };
  }
  kept.delete(key); kept.set(key, { sha, text: got.out }); if (kept.size > KEEP) kept.delete(kept.keys().next().value);
  return { text: got.out, sha };
}
