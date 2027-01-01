// Claude accounts for this machine. One shared Claude folder; only the sign-in file is swapped,
// so conversations, memory and rules survive a switch and `claude --continue` carries on.
// Same folder layout as the `cc-account` shell command, so either can be used.
// Tokens are written to files readable by this user only and are never returned by any function here.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, rmSync, lstatSync, realpathSync, linkSync, statSync, openSync, fchmodSync, fsyncSync, closeSync, readlinkSync, readSync, fstatSync, unlinkSync, rmdirSync, constants as FS } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { DeskError } from './store.mjs';
import { parseStat, procStat } from './proc-stat.mjs';
import { RENEW_DEFAULTS, backoffMin, dueOf } from './accounts-renew.mjs'; // 2027-01-01 (T-0431)

// What to do next, per refusal code: the page and the API show it as the reason line.
export const FIX = {
  mismatch: (n) => `Sign in to ${n} again with Add account, then switch.`,
  profile_failed: (n) => `Press Check again in a minute. If it still fails, sign in to ${n} again.`,
  token_expired: () => 'Restart one Claude session so it signs in again, then press Check.',
  profile_unavailable: () => 'Open Claude once so the live sign-in refreshes, then press the same button again.',
  bad_live: () => 'Make ~/.claude/.credentials.json a plain file outside the accounts folder, then press the same button again.',
  bad_slot: () => 'Remove the linked file in the accounts folder, then sign in to that account again.',
  wrong_account: () => 'Sign in to that account again with Add account, or use a new short name.',
  no_account: () => 'Add the account first with Add account.',
  restart_running: () => 'Wait for the running restart to finish, then press Restart sessions again.',
  no_tmux: () => 'Start sessions inside tmux, then try again.',
};
// Δ 2026-12-29 (T-0334): with a list of names the page has no Add account, so no text may send a person there.
const FIX_LISTED = { ...FIX,
  mismatch: (n) => `Press Sign in again on the row of ${n}, then switch.`,
  wrong_account: () => 'Sign in to the right account in the browser, then press Sign in again on that row.',
  no_account: () => 'Press Sign in again on that row.',
};
const failWith = (texts) => (code, message, name) => { throw new DeskError(code, message, texts[code]?.(name ?? 'that account')); };
const NAME = /^[A-Za-z0-9_-]{1,40}$/;

// Δ 2026-12-29 (T-0334): the names this desk works with (accounts.only). null = all names. A bad list stops the start.
export function onlyOf(config) {
  const block = config?.accounts; const only = block?.only;
  const bad = (what) => { throw new DeskError('bad_config', `config key accounts.only must ${what}`, 'Give a list of account names, or take the key out.'); };
  if (block === undefined) return null;
  if (block === null || typeof block !== 'object' || Array.isArray(block)) bad('be in an object named accounts');
  if (only === undefined) return null;
  if (!Array.isArray(only) || !only.length) bad('be a list of one or more account names');
  if (!only.every((n) => typeof n === 'string' && NAME.test(n))) bad('hold names of letters, digits, - and _ only, 40 at most');
  if (new Set(only).size !== only.length) bad('hold each name once');
  return Object.freeze([...only]);
}
export const notListed = (name, names) => new DeskError('not_listed', `${name} is not one of the accounts of this desk; nothing was changed`,
  `Use one of: ${names.join(', ')}. To add a name, put it in accounts.only in the config and restart the desk.`);
const LINK = /https:\/\/[^\s\x07\x1b]+/;
const maskEmail = (e) => (e && e.includes('@') ? `${e[0]}***@${e.split('@')[1]}` : null);
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
// An account is known by hashes of its account id (u:) and of its email (e:), so no address is kept in clear.
const hash = (s) => createHash('sha256').update(s).digest('hex');
const idsFor = (uuid, email) => [typeof uuid === 'string' && uuid && 'u:' + hash('uuid:' + uuid), typeof email === 'string' && email && 'e:' + hash('email:' + email.toLowerCase())].filter(Boolean);
const accountIds = (file) => { const a = readJson(file)?.oauthAccount ?? {}; return idsFor(a.accountUuid, a.emailAddress); };
// Two id lists name the same account when their account ids match; the email decides only when one side has no
// account id (the same email can belong to two accounts). Ids saved before the prefixes match either way.
const bare = (i) => i.replace(/^[ue]:/, '');
function sameAccount(a, b) {
  const ua = a.filter((i) => i.startsWith('u:')); const ub = b.filter((i) => i.startsWith('u:'));
  if (ua.length && ub.length) return ua.some((i) => ub.includes(i));
  // Old lists hold both hashes unmarked: an account id on the other side must be among them; else any hash matches.
  const old = (x) => x.filter((i) => !/^[ue]:/.test(i));
  const oldMatch = (o, other) => { const u = other.filter((i) => i.startsWith('u:')).map(bare); return o.length > 0 && (u.length ? u.some((i) => o.includes(i)) : other.map(bare).some((i) => o.includes(i))); };
  if (old(a).length || old(b).length) return oldMatch(old(a), b) || oldMatch(old(b), a);
  const ea = a.filter((i) => i.startsWith('e:')); return ea.some((i) => b.includes(i));
}
const hasTokens = (file) => Boolean(readJson(file)?.claudeAiOauth?.accessToken);

// Δ 2026-12-25 (T-0247): saved means on the disk, not only in memory: a server that lost power left files with empty bytes.
// Every slot, meta, .current and live file goes through here: a new owner-only file beside it, forced to disk, renamed over
// (never in place, never through a link), then its folder forced to disk. If the file cannot be forced to disk, nothing is changed.
const NO_FOLDER_SYNC = ['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM', 'EACCES', 'EISDIR', 'EBADF']; // the file system has no such thing; a broken disk (EIO) is an error
function putFile(to, data) {
  const tmp = join(dirname(to), `.tmp-${randomUUID()}`);
  try {
    const fd = openSync(tmp, 'wx', 0o600);
    try { fchmodSync(fd, 0o600); writeFileSync(fd, data); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, to);
  } catch (e) { try { rmSync(tmp, { force: true }); } catch { /* the first error is the one to tell */ } throw e; }
  try { const fd = openSync(dirname(to), 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } }
  catch (e) { if (!NO_FOLDER_SYNC.includes(e.code)) throw e; }
}

// Δ 2026-12-25 (T-0247): the desk and the handover engine are two processes over one accounts folder, so a file lock
// goes round each change. The file holds the pid and its start time: a holder that died is known at once, and its lock is taken.
const LOCK_OLD_MS = 120_000; // only where there is no /proc to give a start time: far longer than any holder needs
const textOf = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
function holderAlive(file, text) {
  let h; try { h = JSON.parse(text); } catch { return false; }
  if (!Number.isInteger(h?.pid) || h.pid < 1) return false;
  if (existsSync('/proc/self/stat')) { const st = procStat(h.pid); return Boolean(st) && !['Z', 'X'].includes(st.state) && st.start === String(h.start); }
  try { process.kill(h.pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; }
  try { return Date.now() - statSync(file).mtimeMs < LOCK_OLD_MS; } catch { return false; }
}
// One try: a function that lets go, or null when a living process holds it. The file appears with its text in it (a
// link to a written file), never empty. A dead holder's lock is removed only under a second lock of the same kind, after
// another look, so of two that see the same dead lock neither removes the other's new one.
function tryLock(file, fail) {
  const mine = JSON.stringify({ pid: process.pid, start: procStat(process.pid)?.start ?? null, token: randomUUID() });
  const take = () => {
    const tmp = join(dirname(file), `.tmp-${randomUUID()}`);
    try { writeFileSync(tmp, mine, { mode: 0o600, flag: 'wx' }); linkSync(tmp, file); return true; }
    catch (e) { if (e.code === 'EEXIST') return false; if (e.code === 'ENOENT') fail('no_account', 'the accounts folder is missing; nothing was changed'); throw e; }
    finally { rmSync(tmp, { force: true }); }
  };
  if (!take()) {
    const old = textOf(file); if (old !== null && holderAlive(file, old)) return null;
    const free = old === null ? null : tryLock(`${file}.take`, fail);
    if (free) try { if (textOf(file) === old) rmSync(file, { force: true }); } finally { free(); }
    if (!take()) return null;
  }
  return () => { try { if (textOf(file) === mine) rmSync(file, { force: true }); } catch { /* the folder is gone */ } };
}

// Δ 2026-12-25 (T-0258): the folder of a sign-in must not outlive its desk: real sign-in data can be in it. The desk puts a mark in
// each folder it makes; a stop removes the folders at once, and the next start removes those of a desk that was killed.
const LOGIN_DIR = /^desk-login-[A-Za-z0-9]{6}$/;
const MARK = '.desk-mark';
const STOP_MS = 500; // a stop: all sign-ins together, whatever hangs
const KILL_MS = 300; // of it for the commands, so that time is left for the folders
const MAX_LOGINS = 5; // waiting at the same time
const uid = () => process.getuid();
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // a stop by signal cannot await
const missing = (e) => e.code === 'ENOENT';
const isThere = (file) => { try { lstatSync(file); return true; } catch (e) { return !missing(e); } };

// Removes what is in a real folder, but not the entry `but`. A link goes, its target stays. True when nothing refused.
// until: a stop has a deadline; what is left then keeps its mark, and the next start goes on.
function emptyDir(dir, but, until) {
  let names; try { names = readdirSync(dir); } catch (e) { return missing(e); }
  let all = true;
  for (const n of names) if (n !== but) try {
    if (Date.now() > until) return false;
    const f = join(dir, n);
    if (!lstatSync(f).isDirectory()) unlinkSync(f); else if (emptyDir(f, null, until)) rmdirSync(f); else all = false;
  } catch (e) { if (!missing(e)) all = false; } // missing = another remover was faster
  return all;
}
// Removes a sign-in folder and never throws. true = this call removed it; false = it is still there; null = no such folder of ours.
// The mark goes last, when nothing else is left, so what a kill or a refused entry leaves behind is still known to the next start.
// A command that still writes can put a file in between: five tries.
function removeLoginDir(dir, until = Infinity) {
  const mark = join(dir, MARK); let unmarked = false;
  try {
    const st = lstatSync(dir); if (!st.isDirectory() || st.uid !== uid()) return null;
    for (let i = 0; i < 5; i += 1) {
      if (unmarked && isThere(mark)) return null; // not the folder we emptied: a new sign-in got its name
      if (!emptyDir(dir, MARK, until) || readdirSync(dir).some((n) => n !== MARK)) continue;
      try { unlinkSync(mark); } catch (e) { if (!missing(e)) return false; }
      unmarked = true;
      try { rmdirSync(dir); return true; } catch (e) { if (!['ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e; }
    }
    return false;
  } catch (e) { return missing(e) ? null : false; }
}

// profileUrl: Anthropic's profile endpoint, the one Claude Code itself asks. It says which account an access
// token belongs to, so the desk never has to guess whose sign-in is live.
export function openAccounts({ slotsDir, liveFile, loginCommand, linkTimeoutMs = 20_000, finishTimeoutMs = 90_000, whoTimeoutMs = 30_000, pendingTtlMs = 15 * 60_000,
  profileUrl, profileTimeoutMs = 10_000, liveTtlMs = 60_000, lockWaitMs = 25_000,
  loginRoot = tmpdir(), killWaitMs = 2000, procRoot = '/proc', only = null, signal = null,
  renew = null, starter = null, held = () => null, oldClaudes = async () => 0, otherDesk = () => false, now = Date.now }) { // 2027-01-01 (T-0431): see "the renewal" below
  const fix = only ? FIX_LISTED : FIX;
  const fail = failWith(fix);
  if (!profileUrl) throw new Error('openAccounts needs profileUrl: the server passes Anthropic\'s; tests pass a stub on 127.0.0.1');
  mkdirSync(slotsDir, { recursive: true, mode: 0o700 });
  // A switch that was killed leaves a copy of a sign-in under the name putFile gives it: gone after an hour.
  for (const f of readdirSync(slotsDir)) if (/^\.tmp-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(f)) try {
    const st = lstatSync(join(slotsDir, f)); if (st.isFile() && Date.now() - st.mtimeMs > 3_600_000) rmSync(join(slotsDir, f), { force: true });
  } catch { /* another program was faster */ }
  const pending = new Map(); // sign-ins waiting for their code
  const slot = (name) => join(slotsDir, `${name}.json`);
  const meta = (name) => join(slotsDir, `${name}.meta`);
  const currentFile = join(slotsDir, '.current');
  const current = () => (existsSync(currentFile) ? readFileSync(currentFile, 'utf8').trim() : '');
  // Written only when the name changes: its time says when the last switch was, and a renewal goes by that (T-0431).
  const setCurrent = (name) => { if (current() !== name) putFile(currentFile, `${name}\n`); };
  const check = (name) => { if (!NAME.test(String(name ?? ''))) fail('bad_name', 'account name: letters, digits, - and _ only'); return name; };
  const putSecret = (from, to) => putFile(to, readFileSync(from));
  // 2027-01-01 (T-0431): when a sign-in ends, as dates only. The file says it in milliseconds, in seconds or as text; anything else = not known.
  const endMs = (v) => { const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v; if (typeof n !== 'number' || !(n > 0)) return null; const ms = n < 1e11 ? n * 1000 : n; return ms <= 8.64e15 ? ms : null; };
  const isoOf = (v) => { const ms = endMs(v); return ms === null ? null : new Date(ms).toISOString(); };
  const endsOf = (o) => ({ accessEndsAt: isoOf(o?.expiresAt), signInEndsAt: isoOf(o?.refreshTokenExpiresAt) });
  const summary = (name) => {
    const m = readJson(meta(name)) ?? {}; const c = readJson(slot(name))?.claudeAiOauth ?? {};
    return { name, active: current() === name, plan: m.plan ?? c.subscriptionType ?? null, email: m.email ?? null,
      addedAt: m.addedAt ?? null, signedIn: Boolean(c.accessToken), ...endsOf(c) };
  };
  // Time plus a random tail: names that never collide, so no history or kept sign-in is ever written over.
  const when = () => `${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}-${randomUUID().slice(0, 8)}`;
  // Keeps the copy a newer sign-in of the same account replaces. Beyond five per account the oldest copies go,
  // but only one whose tokens another history copy also holds: slots and the live file are rewritten in place,
  // so they do not count, and the only copy of some tokens is never dropped.
  const tokensOf = (file) => { const o = readJson(file)?.claudeAiOauth;
    return o?.accessToken || o?.refreshToken ? `${o.accessToken ?? ''} ${o.refreshToken ?? ''}` : (() => { try { return readFileSync(file, 'utf8'); } catch { return null; } })(); };
  const keepHistory = (name) => {
    if (!existsSync(slot(name))) return; const kept = `${name}.json.prev-${when()}`; putSecret(slot(name), join(slotsDir, kept));
    const history = readdirSync(slotsDir).filter((f) => /\.json\.prev-/.test(f) && !isLink(join(slotsDir, f))); // links are neither counted nor removed
    const copies = new Map(); for (const f of history) { const t = tokensOf(join(slotsDir, f)); copies.set(t, (copies.get(t) ?? 0) + 1); }
    const old = history.filter((f) => f.startsWith(`${name}.json.prev-`) && f !== kept).sort(); // names sort by time
    for (const f of old.slice(0, Math.max(0, old.length + 1 - 5))) {
      const t = tokensOf(join(slotsDir, f)); if (t === null || copies.get(t) < 2) continue;
      rmSync(join(slotsDir, f), { force: true }); copies.set(t, copies.get(t) - 1);
    }
  };
  const hashOfText = (text) => { let t; try { t = JSON.parse(String(text))?.claudeAiOauth?.accessToken; } catch {} return t ? hash('token:' + t) : null; };
  const tokenHash = (file) => { try { return hashOfText(readFileSync(file)); } catch { return null; } };
  // Δ 2026-12-29 (T-0334): a slot and its meta are two files. `next` in a meta is what holds once the slot has the sign-in it names (its token
  // hash); until then the rest of the meta holds. So a stop between the two writes leaves no slot under the ids of another account.
  const metaOf = (name) => { const m = readJson(meta(name)); return m?.next?.token && m.next.token === tokenHash(slot(name)) ? { ...m, ...m.next } : m; };
  const idsOf = (name) => metaOf(name)?.ids ?? [];
  const setMeta = (name, more, replace = false) => putFile(meta(name), JSON.stringify({ ...(replace ? {} : readJson(meta(name)) ?? {}), ...more }));
  const isLink = (file) => { try { return lstatSync(file).isSymbolicLink(); } catch { return false; } };
  // A slot or its meta that is a link is never read or written: it could point at another account's file.
  const slotNames = () => readdirSync(slotsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => !isLink(slot(n)) && !isLink(meta(n)));
  // Δ 2026-12-29 (T-0334): the list hides names and refuses them at the doors. Nothing below a door asks it: a handover must be able to
  // go back to a hidden slot, and the safety checks read all slots.
  const plain = (n) => existsSync(slot(n)) && !isLink(slot(n)) && !isLink(meta(n));
  const allNames = () => slotNames().sort();
  const hidden = () => allNames().filter((n) => !only.includes(n));
  const shown = () => (only ? [...only].sort().map((n) => (plain(n) ? summary(n) : { name: n, active: false, plan: null, email: null, addedAt: null, signedIn: false, ...endsOf(null) })) : allNames().map(summary));
  const unavailable = (why) => fail('profile_unavailable', `cannot tell whose sign-in is live: ${why}; nothing was changed`);

  // Who the live sign-in belongs to, from one profile call with its access token. The token is sent only there,
  // never logged or refreshed: an expired one is refused, so its tokens never rotate behind anyone's back.
  // One profile call for one oauth block: never throws; says ok with the account's ids, or why not.
  async function askProfile(o) {
    if (!o?.accessToken) return { ok: false, code: 'profile_failed', why: 'no sign-in token' };
    // An expiry that is not a plain future time counts as expired: the token is not sent.
    if (!(typeof o.expiresAt === 'number' && Number.isFinite(o.expiresAt) && o.expiresAt > Date.now())) return { ok: false, code: 'token_expired', why: 'the sign-in has expired or has no expiry' };
    const bad = (why) => ({ ok: false, code: 'profile_failed', why });
    let res; try {
      res = await fetch(profileUrl, { headers: { Authorization: `Bearer ${o.accessToken}`, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(profileTimeoutMs), signal].filter(Boolean)) }); // a redirect is refused, so the token never reaches another host
    } catch (e) { return bad(e?.name === 'TimeoutError' ? 'Anthropic did not answer in time' : `Anthropic could not be reached or redirected (${e?.cause?.code ?? e?.name ?? 'error'})`); }
    if (!res.ok) return { ...bad(`Anthropic answered ${res.status}`), refused: res.status === 401 }; // Δ 2026-12-25 (T-0247 rework7): a mark for the words; it can be a passing trouble, so nothing acts on it by itself. Δ 2026-12-29 (T-0334): only a person's own Sign in again goes on after it, with the live bytes kept first (renewCase)
    const a = (await res.json().catch(() => null))?.account;
    if (!a || (a.uuid != null && typeof a.uuid !== 'string') || (a.email != null && typeof a.email !== 'string')) return bad('the answer named no account');
    const ids = idsFor(a.uuid, a.email);
    if (!ids.length) return bad('the answer named no account');
    return { ok: true, ids, email: a.email ?? null };
  }
  // Who the live sign-in belongs to. The token is sent only to the profile call, never logged or refreshed: an
  // expired one is refused, so its tokens never rotate behind anyone's back.
  async function whoIsLive() {
    const r = await askProfile(readJson(liveFile)?.claudeAiOauth);
    if (!r.ok) unavailable(r.code === 'token_expired' ? 'the live sign-in has expired or has no expiry; open Claude once so it signs in again' : r.why);
    return { ids: r.ids, email: r.email };
  }
  // Where the live sign-in belongs: a slot of the same account (the current one first, then named slots, then kept
  // before-desk ones); else a slot saved without ids (by cc-account) that holds these very tokens. Never a guess:
  // an account with no slot gets a new before-desk slot.
  function homeOf(who, except = null) {
    const names = slotNames().filter((n) => n !== except).sort((a, b) => a.startsWith('before-desk-') - b.startsWith('before-desk-') || a.localeCompare(b));
    const cur = current(); const same = (n) => sameAccount(idsOf(n), who.ids);
    if (only) { // Δ 2026-12-29 (T-0334): of several slots of one account a listed one wins, whatever the mark says
      const listed = names.filter((n) => only.includes(n)); if (listed.includes(cur) && same(cur)) return cur;
      const mine = listed.find(same); if (mine) return mine;
    }
    if (cur && names.includes(cur) && same(cur)) return cur; // a linked current slot is not among the names
    const byIds = names.find(same); if (byIds) return byIds;
    const live = tokenHash(liveFile);
    return names.find((n) => !idsOf(n).length && (readJson(meta(n))?.token === live || tokenHash(slot(n)) === live)) ?? null;
  }
  // Switches and finished sign-ins run one after the other: each reads and rewrites slots and their ids.
  let queue = Promise.resolve();
  const lockFile = join(slotsDir, '.switch.lock');
  // First in turn here, then against other processes. The wait covers one normal switch (two profile calls) and no more.
  const locked = async (fn) => {
    const until = Date.now() + lockWaitMs; let free;
    while (!(free = tryLock(lockFile, fail))) {
      if (Date.now() >= until || signal?.aborted) throw new DeskError('switch_busy', 'another program is changing the accounts now; nothing was changed', 'Wait a minute, then try again.');
      await new Promise((r) => setTimeout(r, 50));
    }
    try { return await fn(); } finally { free(); }
  };
  const inTurn = (fn) => { const run = queue.then(() => locked(fn)); queue = run.catch(() => {}); return run; };
  // For the handover engine a refusal is an answer with its code; only a broken disk still throws.
  const answer = (none, fn) => inTurn(fn).catch((e) => { if (e instanceof DeskError) return { ...none, code: e.code }; throw e; });
  // Is the live file, byte for byte, what this slot holds? No network, so it also answers after a crash.
  const liveIs = (name) => { try {
    if (!NAME.test(String(name ?? '')) || isLink(slot(name)) || isLink(meta(name)) || !hasTokens(slot(name))) return false;
    liveTarget(); return readFileSync(liveFile).equals(readFileSync(slot(name)));
  } catch { return false; } };
  // Where the live sign-in really is: through any link, in the file or in its folders. It must be a plain file
  // outside the accounts folder, or a switch could write one account's tokens over another's slot.
  const badLive = (why) => fail('bad_live', `the live sign-in file ${why}; nothing was changed`);
  const realOrFail = (path, what) => { try { return realpathSync(path); } catch (e) {
    if (e.code === 'ENOENT') return null;
    badLive(`${what} cannot be followed (${e.code === 'ELOOP' ? 'a loop of links' : e.code === 'EACCES' ? 'no permission' : e.code})`);
  } };
  const liveTarget = () => {
    let home; try { home = realpathSync(slotsDir); } catch { fail('no_account', 'the accounts folder is missing; nothing was changed'); }
    // The nearest folder that exists, followed through links: the live file's folders may not be made yet.
    let dir = dirname(liveFile); const rest = [basename(liveFile)];
    let folder = realOrFail(dir, 'its folder');
    while (folder === null && dirname(dir) !== dir) { rest.unshift(basename(dir)); dir = dirname(dir); folder = realOrFail(dir, 'its folder'); }
    let real = join(folder ?? dir, ...rest);
    if (isLink(liveFile)) { real = realOrFail(liveFile, 'its link'); if (real === null) badLive('is a link to nothing'); }
    let st = null; try { st = lstatSync(real); } catch {}
    if (st && !st.isFile()) badLive('is not a plain file');
    if (real === home || real.startsWith(home + '/')) badLive('is inside the accounts folder');
    return real;
  };
  let liveCache = null; // {key, at, value}: no token in it

  // Δ 2026-12-25 (T-0258): what the mark says: this process (pid and start time), its pid namespace (containers can share /tmp),
  // and a short hash of the accounts folder, so a desk clears only after a desk with the same accounts, a test desk never after the live one.
  // A process as /proc shows it; null = it is gone; undefined = cannot tell.
  const statOf = (pid) => { try { return parseStat(readFileSync(join(procRoot, String(pid), 'stat'), 'utf8')) ?? undefined; } catch (e) { return ['ENOENT', 'ESRCH'].includes(e.code) ? null : undefined; } };
  const ended = (st) => st === null || ['Z', 'X'].includes(st?.state);
  const ns = (() => { try { return readlinkSync(join(procRoot, 'self/ns/pid')); } catch { return null; } })();
  const procThere = () => existsSync(join(procRoot, 'self/stat'));
  const homeId = hash(realpathSync(slotsDir)).slice(0, 16);
  const markText = () => JSON.stringify({ pid: process.pid, start: statOf(process.pid)?.start ?? null, ns, home: homeId });

  // The process and all below it, each with its start time. The real claude sits behind `script` in a session of its own, so no group
  // signal reaches it. Not found: a process whose parent ended before. No /proc = an empty list, so nothing is killed.
  function family(roots) {
    const list = roots.filter(({ pid, start }) => start && statOf(pid)?.start === start).map(({ pid, start }) => ({ pid, start })); if (!list.length) return list;
    let all; try { all = readdirSync(procRoot).filter((n) => /^\d+$/.test(n)).map((n) => ({ pid: Number(n), st: statOf(n) })).filter((x) => x.st); } catch { return list; }
    const known = new Set(list.map((x) => x.pid));
    for (const parent of list) for (const { pid, st } of all) if (st.ppid === parent.pid && !known.has(pid)) { known.add(pid); list.push({ pid, start: st.start }); } // the list grows as it is walked
    return list;
  }
  const alive = ({ pid, start }) => { const st = statOf(pid); return Boolean(st) && !ended(st) && st.start === start; };
  const send = (list, signal) => { for (const x of list) if (alive(x)) try { process.kill(x.pid, signal); } catch { /* it has just ended */ } };
  // Kills the family. All are stopped first, until a look finds nobody new: a child started between the look and the kill would
  // be missed and could make the folder again.
  // Ends at `until` in any case, and never leaves one stopped: the kill comes after the last look.
  function killFamily(list, until = Date.now() + KILL_MS) {
    const held = new Set(); let all = list;
    for (let i = 0; i < 20 && (i === 0 || Date.now() < until); i += 1) {
      all = family(all); const fresh = all.filter((x) => !held.has(x.pid));
      if (!fresh.length && all.every((x) => !alive(x) || ['T', 't', 'D'].includes(statOf(x.pid)?.state))) break; // D: a shell that waits in a fork for its child, which is stopped; it runs nothing before its own stop
      for (const x of fresh) held.add(x.pid); send(fresh, 'SIGSTOP');
    }
    send(all, 'SIGKILL'); return all;
  }
  // The first removal; `whole` = the folder was gone after it.
  const remove = (x, until) => { x.whole = removeLoginDir(x.dir, until) !== false; };
  // Once more, when the command made the folder again or the first removal could not finish. After a whole removal a mark says
  // that it is another sign-in that got the name: it stays.
  const removeAgain = (x, until) => { if ((x.whole && isThere(join(x.dir, MARK))) || [...pending.values()].some((p) => p.dir === x.dir)) return; removeLoginDir(x.dir, until); };
  const late = new Set(); // dropped sign-ins whose command may still write

  // Forgets a sign-in, ends its command and removes its folder; never throws. claude ends later than `script` and can write in
  // between, or make the folder again: what still lives after killWaitMs is killed and the folder is removed once more.
  function drop(id) {
    const p = pending.get(id); if (!p) return;
    pending.delete(id); clearTimeout(p.timer);
    const x = { dir: p.dir, list: family([p]) }; // before the signal: later the parents are gone
    try { p.child.kill(); } catch { /* it has ended */ }
    remove(x); late.add(x);
    const later = (fn, ms) => { x.timer = setTimeout(fn, ms); x.timer.unref(); };
    const look = (until) => { if (x.list.some(alive) && Date.now() < until) return later(() => look(until), 20); late.delete(x); removeAgain(x); };
    later(() => { x.list = killFamily(x.list); look(Date.now() + STOP_MS); }, killWaitMs);
  }
  // The desk ends now: every sign-in at once, without waiting for a timer. One deadline and one family for all: a second signal waits
  // until this is over, so nothing in here may go on for ever.
  function stopLogins() {
    const from = Date.now();
    try {
      const waiting = [...pending.values()], all = [...late, ...waiting.map((p) => ({ dir: p.dir, list: [p] }))]; pending.clear(); late.clear();
      if (!all.length) return;
      for (const x of [...waiting, ...all]) clearTimeout(x.timer);
      const list = killFamily(all.flatMap((x) => x.list), from + KILL_MS);
      for (const p of waiting) try { p.child.kill(); } catch { /* it has ended */ } // for a machine with no /proc, where the family is empty
      while (list.some(alive) && Date.now() < from + KILL_MS) nap(5);
      for (const x of all) { if (x.whole === undefined) remove(x, from + STOP_MS); removeAgain(x, from + STOP_MS); } // now that nothing writes any more
    } catch { /* a stop goes on; the next start clears what is left */ }
  }

  // Is this the folder of a desk that has ended? Any doubt = no. Of the folder it reads the mark only, and never through a link.
  function isLeftover(dir) {
    let fd = null;
    try {
      const st = lstatSync(dir); if (!st.isDirectory() || st.uid !== uid() || (st.mode & 0o077)) return false;
      fd = openSync(join(dir, MARK), FS.O_RDONLY | FS.O_NOFOLLOW | FS.O_NONBLOCK);
      const f = fstatSync(fd); if (!f.isFile() || f.uid !== uid() || f.nlink !== 1 || f.size >= 200) return false;
      const buf = Buffer.alloc(200); const m = JSON.parse(buf.toString('utf8', 0, readSync(fd, buf, 0, 200, 0)));
      if (!Number.isInteger(m?.pid) || m.pid < 1 || typeof m.start !== 'string' || !/^\d+$/.test(m.start) || m.ns !== ns || m.home !== homeId) return false;
      const now = statOf(m.pid); return now !== undefined && (ended(now) || now.start !== m.start); // the same number with another start is another process
    } catch { return false; } finally { if (fd !== null) closeSync(fd); }
  }
  // Only the start of the desk calls this, never openAccounts: tests open accounts with the real /tmp as their root.
  function sweepLogins() {
    const n = { removed: 0, failed: 0 }; if (!ns || !procThere()) return n; // cannot tell who lives: leave all
    let names; try { names = readdirSync(loginRoot); } catch { return n; }
    for (const name of names) if (LOGIN_DIR.test(name) && isLeftover(join(loginRoot, name))) {
      const gone = removeLoginDir(join(loginRoot, name)); if (gone === true) n.removed += 1; else if (gone === false) n.failed += 1;
    }
    return n;
  }

  // ---- the renewal (T-0431) ----------------------------------------------------------------------------------------------
  // A saved sign-in that is not live ends by itself when nobody uses it. So Claude Code is started once with a COPY of it, in a folder
  // of its own under .renew, and the copy that it renewed is filed. Three laws hold here:
  // 1. The live file and .current are never written. A name that is live, or may be, is never renewed.
  // 2. From the start of the program until its copy is filed, the slot may hold used-up tokens: a mark stands for that time, and no door puts
  //    that name live. The program is ended only when it is overdue, and the copy goes only after the slot is on the disk.
  // 3. No token and no address in a mark, a meta, an answer or an error: reads give codes only.
  // Every step is under .switch.lock; every wait is outside it.
  function isoNow() { return new Date(now()).toISOString(); }
  function renewDir() { return join(slotsDir, '.renew'); }
  function markFile(name) { return join(renewDir(), `${name}.mark`); }
  function workOf(name) { return join(renewDir(), name); }
  function timeOf(v) { const ms = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(ms) ? ms : null; }
  function renewOn() { return renew?.enabled === true; }
  // The only place that writes meta.renew: dates, a count and codes. The rest of the notes stays.
  function setRenew(name, patch) { const raw = readJson(meta(name)); setMeta(name, { renew: { ...notesOf(name), ...patch }, ...(raw?.next ? { next: { ...raw.next, renew: undefined } } : {}) }); }
  // The notes of a name that count now. Failures, a stop and the word "may be used up" belong to the tokens they were said of: `of` holds their hash, and
  // with other tokens in the slot (cc-account writes a slot and no note) only the two notes about the account itself stay.
  function notesOf(name) { const r = metaOf(name)?.renew ?? {}; return r.of && r.of !== tokenHash(slot(name)) ? newNotes(name) : r; }
  // New tokens in a slot: what was noted about the old ones (failures, a stop, a copy that may be used up) is over.
  function newNotes(name) { const { leftLiveAt, told } = metaOf(name)?.renew ?? {}; return { ...(leftLiveAt ? { leftLiveAt } : {}), ...(told ? { told } : {}) }; }
  function usedUp(name) { return notesOf(name).maybeUsed === true; }
  function partsOf(bytes) { let o; try { o = JSON.parse(String(bytes))?.claudeAiOauth; } catch { /* no whole file */ } const text = (v) => typeof v === 'string' && v !== ''; return text(o?.accessToken) && text(o?.refreshToken) ? o : null; }
  function bytesOf(file) { try { return readFileSync(file, { flag: FS.O_RDONLY | FS.O_NOFOLLOW }); } catch { return null; } }
  function samePair(a, b) { return a.accessToken === b.accessToken && a.refreshToken === b.refreshToken; }
  function marks() {
    let names; try { names = lstatSync(renewDir()).isDirectory() ? readdirSync(renewDir()) : []; } catch { return []; }
    return names.filter((f) => f.endsWith('.mark') && NAME.test(f.slice(0, -5))).sort().map((f) => { const m = readJson(join(renewDir(), f)) ?? {};
      return { ...m, name: f.slice(0, -5), pid: Number.isInteger(m.pid) && m.pid > 1 ? m.pid : null, failedStart: m.pid === -1, atMs: timeOf(m.at) ?? 0 }; });
  }
  // The programs of a mark: the one it names and all below it, and each process of this user that works in its folder or was given it. Found by
  // /proc alone; an environment is compared and nothing of it is kept. null = cannot tell, and then it counts as running.
  // own = only those that the desk may end: a stranger can stand in the folder by chance, so the folder alone is no reason for a signal.
  function programsOf(m, { own = false } = {}) {
    if (!procThere()) return null; if (m.ns && m.ns !== ns && now() - m.atMs < 3_600_000) return null; // another container: its processes are not to be seen here
    const work = workOf(m.name), works = [work]; try { works.push(join(realpathSync(renewDir()), m.name)); } catch { /* gone */ }
    const list = m.pid && m.start ? family([{ pid: m.pid, start: m.start }]) : [], known = new Set(list.map((x) => x.pid));
    let pids; try { pids = readdirSync(procRoot).filter((n) => /^\d+$/.test(n)).map(Number); } catch { return null; }
    for (const pid of pids) {
      if (known.has(pid) || pid === process.pid) continue; let mine = false;
      if (!own) try { mine = works.includes(readlinkSync(join(procRoot, String(pid), 'cwd')).replace(/ \(deleted\)$/, '').replace(/\/cwd$/, '')); } catch { /* not ours to see */ }
      if (!mine) try { const env = readFileSync(join(procRoot, String(pid), 'environ')); mine = works.some((w) => { const want = Buffer.from(`CLAUDE_CONFIG_DIR=${w}\0`), at = env.indexOf(want); return at === 0 || (at > 0 && env[at - 1] === 0); }); } catch { /* not ours to see */ }
      const st = mine ? statOf(pid) : null; if (st) { known.add(pid); list.push({ pid, start: st.start }); }
    }
    return (own ? list : family(list)).filter(alive);
  }
  function renewals() { try { return marks().map((m) => ({ name: m.name, pids: (programsOf(m) ?? []).map((x) => x.pid), since: m.at ?? null })); } catch { return []; } }

  const refusals = new Map(); // why the last start of a name was refused; in memory only, because a refusal writes nothing
  function renewRow(a) {
    const r = notesOf(a.name), iso = (ms) => (ms === null ? null : new Date(ms).toISOString()), last = iso(timeOf(r.lastOkAt));
    const row = (state, nextAt = null, reason = null) => ({ state, lastOkAt: last, nextAt: iso(nextAt), reason });
    if (!renewOn() || a.name.startsWith('before-desk-')) return row('off'); if (isThere(markFile(a.name))) return row('renewing'); if (!a.signedIn) return row('stopped', null, 'no_account'); if (r.stopped) return row('stopped', null, r.stopped);
    const t = now(), rest = leftAt(a.name) + renew.afterSwitchMin * 60_000, no = refusals.get(a.name), access = timeOf(a.accessEndsAt);
    const later = [rest, timeOf(r.nextAt), no?.nextAt ?? null].filter((x) => x !== null && x > t), next = later.length ? Math.max(...later) : null;
    if (r.fails > 0 || (access !== null && access <= t)) return row('retry', next, r.reason ?? no?.code ?? null);
    if (rest > t) return row('rest', next, 'rest'); if (no) return row('rest', next, no.code); return row('ready');
  }

  // Removes a work folder and no more: a link in it goes, its target stays. The copy goes last, so that what a stop leaves behind still says what it is.
  function clearWork(name) {
    const dir = workOf(name), copy = '.credentials.json';
    try { if (!lstatSync(dir).isDirectory()) { unlinkSync(dir); return true; } } catch (e) { return missing(e); }
    try { if (!emptyDir(dir, copy, Infinity)) return false; rmSync(join(dir, copy), { force: true }); rmdirSync(dir); return true; } catch { return false; }
  }
  function touchedLock(name) { try { return Date.now() - lstatSync(join(workOf(name), '.oauth_refresh.lock')).mtimeMs < 10_000; } catch { return false; } } // Claude Code asks for new tokens right now
  // Whole JSON that holds no refresh part: Anthropic refused the old one, and Claude Code emptied its copy.
  function emptied(bytes) { let o; try { o = JSON.parse(String(bytes)); } catch { return false; } const r = o?.claudeAiOauth?.refreshToken; return Boolean(o) && typeof o === 'object' && (r === undefined || r === null || r === ''); }
  // What a stop inside putFile left beside the marks. Only under the lock, so it is never a file that is being written.
  function litter() { try { return lstatSync(renewDir()).isDirectory() ? readdirSync(renewDir()).filter((f) => f.startsWith('.tmp-')) : []; } catch { return []; } }
  function sweep() { for (const f of litter()) rmSync(join(renewDir(), f), { force: true }); }
  // F5 and F6. false = something refused, and the mark stays, so the next look goes on.
  function clearRenewal(name) {
    if (!clearWork(name)) return false; try { sweep(); rmSync(markFile(name), { force: true }); return true; } catch { return false; }
  }
  function inHistory(name, bytes) { return readdirSync(slotsDir).some((f) => f.startsWith(`${name}.json.prev-`) && bytesOf(join(slotsDir, f))?.equals(bytes) === true); }
  // A late copy of a name whose slot went on without it: into the history, once.
  function keepLate(name, bytes) {
    if (inHistory(name, bytes)) return; putFile(join(slotsDir, `${name}.json.prev-${when()}`), bytes);
  }
  // Two sign-ins that share a part are one sign-in: renewing one uses up the other.
  function shares(file, o) { const p = readJson(file)?.claudeAiOauth; return Boolean(p) && ((p.accessToken && p.accessToken === o.accessToken) || (p.refreshToken && p.refreshToken === o.refreshToken)); }
  // When the account of a name can have been live last: the later one of its own note and of the last change of .current, because cc-account writes no note. 0 = not known.
  function leftAt(name) { let mark = 0; try { mark = statSync(currentFile).mtimeMs; } catch { /* no mark */ } return Math.max(timeOf(metaOf(name)?.renew?.leftLiveAt) ?? 0, mark); }

  // S0 to S6: see the table in docs/sign-in.md ("Killed in the middle").
  async function start(name) {
    const isHeld = () => { try { return held() !== null; } catch { return true; } }, no = (code) => ({ code });
    if (!starter || !renewOn() || signal?.aborted) return no('off');
    if (!NAME.test(String(name ?? '')) || name.startsWith('before-desk-') || (only ? !only.includes(name) : !isThere(slot(name)))) return no('not_listed');
    if (marks().length) return no('busy');
    const slotBytes = plain(name) ? bytesOf(slot(name)) : null, o = slotBytes && partsOf(slotBytes); if (!o) return no('no_account');
    const end = timeOf(isoOf(o.refreshTokenExpiresAt)); if (end !== null && end <= now()) return no('ended');
    if (isHeld()) return no('held'); if (!ns || !procThere()) return no('no_proc');
    let target; try { target = liveTarget(); } catch { return no('live'); }
    const liveBytes = bytesOf(target), liveNowIs = liveBytes && partsOf(liveBytes), mark = current(); // one that is not whole is not known
    if (!liveNowIs || mark === name || liveIs(name) || shares(target, o)) return no('live');
    if (slotNames().some((n) => n !== name && shares(slot(n), o))) return no('twin');
    let old; try { old = await oldClaudes(leftAt(name), []); } catch { old = null; } if (old !== 0) return no('old_sessions');
    const ids = idsOf(name), who = await askProfile(liveNowIs); if (!who.ok || !ids.length || sameAccount(ids, who.ids)) return no('live');
    const due = dueOf({ now: now(), cfg: renew, row: { ...summary(name), renew: { ...notesOf(name), leftLiveAt: leftAt(name) } } }); if (!due.due) return no(due.why);
    const sameBytes = (file, was) => bytesOf(file)?.equals(was) === true;
    const work = workOf(name), slotHash = hashOfText(slotBytes), m = { v: 1, name, id: randomUUID(), pid: null, start: null, ns, home: homeId, slotHash, at: isoNow() };
    try {
      mkdirSync(renewDir(), { recursive: true, mode: 0o700 }); if (!lstatSync(renewDir()).isDirectory()) return no('disk');
      const lost = isThere(work) ? bytesOf(join(work, '.credentials.json')) : null; if (lost && partsOf(lost) && !samePair(partsOf(lost), o)) keepLate(name, lost); // its mark was taken away by hand
      if (!clearWork(name)) return no('disk');
      putFile(markFile(name), JSON.stringify(m)); // S1
      mkdirSync(work, { mode: 0o700 }); mkdirSync(join(work, 'cwd'), { mode: 0o700 }); // S2, with a write that shows there is room for the answer
      const probeFile = join(work, '.room'), fd = openSync(probeFile, 'wx', 0o600); try { writeFileSync(fd, Buffer.alloc(8192)); fsyncSync(fd); } finally { closeSync(fd); } unlinkSync(probeFile);
      const all = JSON.parse(slotBytes.toString('utf8')); putFile(join(work, '.credentials.json'), JSON.stringify({ ...all, claudeAiOauth: { ...all.claudeAiOauth, expiresAt: 1 } })); // S3
    } catch { clearRenewal(name); return no('disk'); }
    // S4: the handover writes HOLD and then reads the marks; the mark is there, so one of the two always sees the other.
    const stop = signal?.aborted ? 'off' : isHeld() ? 'held' : !sameBytes(target, liveBytes) || current() !== mark || !sameBytes(slot(name), slotBytes) ? 'live' : null;
    if (stop) { clearRenewal(name); return no(stop); }
    // How it ended is written beside the copy: only a program that ended by itself, with a code, says that the saved tokens were not used up on the way.
    const onExit = ({ code, signal: by }) => { const normal = by === null && Number.isInteger(code) && code < 126; exits.set(m.id, normal); try { putFile(join(work, EXIT), JSON.stringify({ id: m.id, normal })); } catch { /* it is filed already, or the disk is full: then it counts as no proof */ } };
    here.add(m.id); let pid = null; try { pid = starter({ cfg: renew, workDir: work, env: process.env, spawn, onExit })?.pid ?? null; } catch { /* not started: the next look files it as unchanged */ } // S5
    try { putFile(markFile(name), JSON.stringify({ ...m, pid: pid ?? -1, start: pid ? statOf(pid)?.start ?? null : null, at: isoNow() })); } catch { /* the program is found by its folder */ } // S6
    return { code: 'started' };
  }
  async function startRenewal(name) {
    let r; try { r = await inTurn(() => start(name)); } catch (e) { if (!(e instanceof DeskError)) throw e; r = { code: e.code === 'switch_busy' ? 'busy' : e.code }; }
    if (['live', 'twin', 'old_sessions', 'held'].includes(r.code)) refusals.set(name, { code: r.code, nextAt: now() + (r.code === 'live' ? 300_000 : 60_000) }); else refusals.delete(name); // live asks Anthropic, so not each minute
    return r;
  }

  const askedCopy = new Map(); // whose a copy is, by the hash of its bytes: a disk that stays full does not ask again at each look
  const EXIT = '.desk-exit', EXIT_WAIT_MS = 3000, exits = new Map(), gone = new Map(), here = new Set(); // here: ids of the programs that this opener started. mark id -> did it end normally ; mark id -> since when nobody has seen it, with no word of its end
  // true = a normal exit ; false = ended from outside, or nobody knows (a stop of the machine) ; null = the word may still come: the desk that started it writes it a moment after the end
  function endedWell(m) {
    const told = exits.get(m.id) ?? ((x) => (x?.id === m.id ? x.normal === true : undefined))(readJson(join(workOf(m.name), EXIT))); if (told !== undefined) return told;
    if (!gone.has(m.id)) gone.set(m.id, Date.now()); return Date.now() - gone.get(m.id) < EXIT_WAIT_MS ? null : false;
  }
  const ending = new Map(); // mark id -> { at }: overdue programs that were told to end
  const looked = new Set(); // mark ids of overdue programs whose copy was not whole at the first look
  // F0 to F6, with no program of the mark alive. -> code ; null = not filed now, for this opener ends
  async function file(m) {
    const { name } = m, copyFile = join(workOf(name), '.credentials.json'), bytes = bytesOf(copyFile), copy = bytes && partsOf(bytes), ours = m.signalled === true;
    // used = the program may have got new tokens that nobody has: the saved ones are then worth nothing, and no door may call them good. Written down first.
    const began = m.pid !== null || m.failedStart, missed = (code, { used = false, refused = false } = {}) => { // the slot was never written
      const of = tokenHash(slot(name)); if (used) setRenew(name, { maybeUsed: true, of }); if (!clearRenewal(name)) return 'disk'; if (!began && code === 'unchanged') return code;
      const fails = (notesOf(name).fails ?? 0) + 1; setRenew(name, { of, fails, nextAt: new Date(now() + backoffMin(fails) * 60_000).toISOString(), reason: code, ...(refused ? { stopped: 'refused' } : fails >= 3 ? { stopped: 'failed' } : {}) }); return code;
    };
    const filed = () => { const code = metaOf(name)?.unverified ? 'renewed_unverified' : 'renewed'; return clearRenewal(name) ? code : 'disk'; };
    const moved = () => tokenHash(slot(name)) !== m.slotHash, wasFiled = () => (timeOf(metaOf(name)?.renew?.lastOkAt) ?? 0) >= m.atMs;
    if (!copy) { // no copy at all: killed before S3, or in F5 after the filing
      if (!isThere(copyFile)) { if (moved()) return wasFiled() ? filed() : clearRenewal(name) ? 'superseded' : 'disk'; if (!began) return missed('unchanged');
        if (!isThere(join(workOf(name), 'cwd'))) return missed(ours ? 'timeout' : 'unchanged', { used: ours }); } // our own removal was cut off: the copy goes last
      return missed('copy_cut', { used: true, refused: bytes !== null && emptied(bytes) });
    }
    const slotNow = plain(name) ? bytesOf(slot(name)) : null, have = slotNow && partsOf(slotNow);
    if (have && samePair(have, copy)) {
      if (moved()) return filed(); if (ours) return missed('timeout', { used: true }); if (m.pid === null) return missed('unchanged'); // it was never started
      const well = endedWell(m); return well === null ? null : missed('unchanged', { used: !well });
    }
    const late = () => { keepLate(name, bytes); return clearRenewal(name) ? 'superseded' : 'disk'; }; if (moved() || !plain(name)) return late();
    const key = hash(bytes.toString('latin1')); let who = askedCopy.get(key); if (!who) { who = await askProfile(copy); if (!who.ok && signal?.aborted) return null; /* cut by the end of this opener, so it is no answer: the next one files it */ askedCopy.clear(); askedCopy.set(key, who); }
    if (moved() || !plain(name)) return late(); const ids = idsOf(name), token = hashOfText(bytes);
    if (who.ok && ids.length && !sameAccount(ids, who.ids)) { keepUnknown(bytes); setRenew(name, { stopped: 'other_account', reason: 'other_account', nextAt: null, maybeUsed: true, of: m.slotHash }); return clearRenewal(name) ? 'other_account' : 'disk'; }
    if (!inHistory(name, slotNow)) keepHistory(name); // F2; a second try finds the copy of the first
    setMeta(name, { ...metaOf(name), next: undefined, token, unverified: who.ok ? undefined : true }, true); setRenew(name, { lastOkAt: isoNow(), fails: 0, nextAt: null, reason: null, stopped: undefined, maybeUsed: undefined, of: undefined }); // F3
    putFile(slot(name), bytes); return filed(); // F4, F5, F6
  }
  // One look at one mark, under the lock. -> { code } when it is filed ; { state: 'living' | 'ending' }
  async function look(m) {
    const list = programsOf(m); if (list && !list.length) { const code = await file(m); if (code === null) return { state: here.has(m.id) && gone.has(m.id) && !signal?.aborted ? 'word' : 'living' }; if (code !== 'disk') { for (const x of [ending, looked, exits, gone, here]) x.delete(m.id); } return { code }; }
    const over = now() - m.atMs - (renew ?? RENEW_DEFAULTS).timeoutSec * 1000; if (!list || !starter || over <= 0) return { state: 'living' };
    const targets = programsOf(m, { own: true }); if (!targets?.length || (over <= 45_000 && touchedLock(m.name))) return { state: 'living' };
    const told = ending.get(m.id);
    if (!told) {
      const bytes = bytesOf(join(workOf(m.name), '.credentials.json')); if (!(bytes && partsOf(bytes)) && !looked.has(m.id)) { looked.add(m.id); return { state: 'living' }; } // it may be writing right now
      // Written down before the signal: a desk that is killed right after it must still know that the copy can be a used-up one.
      putFile(markFile(m.name), JSON.stringify({ ...readJson(markFile(m.name)), signalled: true })); ending.set(m.id, { at: Date.now() }); send(targets, 'SIGTERM'); return { state: 'ending' };
    }
    if (Date.now() - told.at < 5000) return { state: 'ending' }; send(targets, 'SIGKILL'); return { state: Date.now() - told.at < 10_000 ? 'ending' : 'living' };
  }
  // Files every renewal whose program has ended; waits up to `wait` ms for one that runs. Any opener may file; only one with a starter may end a program.
  async function settleRenewals({ wait = 0 } = {}) {
    const out = [], until = Date.now() + wait;
    const pause = (ms) => new Promise((r) => { const end = () => { clearTimeout(t); signal?.removeEventListener('abort', end); r(); }, t = setTimeout(end, ms); if (signal?.aborted) end(); else signal?.addEventListener('abort', end); });
    for (;;) {
      if (signal?.aborted) return out; // the mark stays, and the next opener goes on
      if (!marks().length) { if (litter().length) await answer({}, sweep); return out; } let living = false, soon = false, word = false;
      const code = await answer({}, async () => {
        for (const m of marks()) {
          let r; try { r = await look(m); } catch (e) { if (typeof e?.code !== 'string') throw e; r = { code: 'disk' }; } // the copy and the mark stay; the next look tries again
          if (r.code) out.push({ name: m.name, code: r.code, seconds: Math.max(0, Math.round((now() - m.atMs) / 1000)) }); else if (r.state === 'word') word = true; else if (r.state === 'ending') soon = true; else living = true;
        }
        return {};
      });
      if (code.code) living = true; // another program has the lock: as good as running
      if (word) { await pause(25); continue; } // our own program has ended, and the word of how comes in the next turns of the loop: 3 s at most
      if (soon) { const end = Date.now() + 5000; while (Date.now() < end && !signal?.aborted && marks().some((m) => ending.has(m.id) && programsOf(m, { own: true })?.length)) await pause(50); continue; }
      if (!living || Date.now() >= until) return out; await pause(Math.max(1, Math.min(1000, until - Date.now())));
    }
  }
  // Was this already said? true = not before, and now it is written down. key holds a name, a code and a date.
  function tellOnce(name, key) { return inTurn(() => { if (!plain(name)) return false; const told = metaOf(name)?.renew?.told ?? []; if (told.includes(key)) return false; setRenew(name, { told: [...told, key].slice(-10) }); return true; }); }

  // The copies that a person kept: <slotsDir>/.renew-keep/<name>-<time>-<tail>. They hold whole sign-ins and are removed only by hand.
  function keptAt(folder) { const d = /-(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d{3})-[0-9a-f]{8}$/.exec(basename(String(folder)))?.slice(1); return d ? Date.UTC(d[0], d[1] - 1, d[2], d[3], d[4], d[5], d[6]) : 0; }
  function kept() {
    const dir = join(slotsDir, '.renew-keep'); let names; try { names = lstatSync(dir).isDirectory() ? readdirSync(dir) : []; } catch { return []; }
    return names.filter((f) => keptAt(f) && !isLink(join(dir, f))).sort((a, b) => keptAt(a) - keptAt(b)).map((folder) => ({ folder, at: new Date(keptAt(folder)).toISOString(), days: Math.max(0, Math.floor((Date.now() - keptAt(folder)) / 86_400_000)) }));
  }
  async function removeKept(days) {
    if (typeof days !== 'number' || !Number.isFinite(days) || days < 0) throw new DeskError('bad_query', 'the age must be a number of days, 0 or more');
    return inTurn(() => kept().filter((k) => Date.now() - keptAt(k.folder) >= days * 86_400_000).map((k) => k.folder).filter((f) => { const dir = join(slotsDir, '.renew-keep', f); if (!emptyDir(dir, null, Infinity)) return false; try { rmdirSync(dir); return true; } catch { return false; } }));
  }

  // For scripts/accounts-renew-once.mjs, a person's first renewal. Hashes stay in that program; it prints yes or no.
  function byHand(name) {
    check(name); const keepDir = join(slotsDir, '.renew-keep');
    const see = () => { const o = partsOf(bytesOf(slot(name)) ?? ''), b = bytesOf(liveTarget()); return { listed: only ? only.includes(name) : plain(name), signedIn: Boolean(o), live: current() === name || liveIs(name), ...endsOf(o), mark: isThere(markFile(name)), leftAt: leftAt(name), slotHash: o ? hash(`${o.accessToken} ${o.refreshToken}`) : null, liveHash: b ? hash(b.toString('latin1')) : null }; };
    return { look: see,
      keep: () => inTurn(() => { refuse(name, { used: true }); const at = `${name}-${when()}`, dir = join(keepDir, at); mkdirSync(dir, { recursive: true, mode: 0o700 }); putSecret(slot(name), join(dir, 'slot.json')); if (existsSync(meta(name))) putSecret(meta(name), join(dir, 'slot.meta')); return at; }),
      restore: (at, { usedUp: known = false } = {}) => inTurn(() => {
        const dir = join(keepDir, basename(String(at))), bytes = basename(String(at)).startsWith(`${name}-`) ? bytesOf(join(dir, 'slot.json')) : null; if (!bytes || !partsOf(bytes)) fail('no_account', 'there is no kept sign-in of that name; nothing was changed');
        refuse(name, { used: true }); if (current() === name || liveIs(name)) fail('bad_slot', `${name} is live; nothing was changed`);
        const notes = metaOf(name)?.renew ?? {}, of = hashOfText(bytes), before = (timeOf(notes.lastOkAt) ?? 0) > keptAt(at), spent = before || (notes.maybeUsed === true && (!notes.of || notes.of === of));
        if (known !== true && spent) throw new DeskError('used_up', `${before ? `${name} was renewed after this copy was kept, so the copy is used up` : `a renewal of ${name} broke off with the tokens of this copy, so it may be used up`}; nothing was changed`, 'Press Sign in again on that row. To put the copy back all the same, add the word --used-up-copy.');
        keepHistory(name); putFile(slot(name), bytes); const facts = bytesOf(join(dir, 'slot.meta')); if (facts) putFile(meta(name), facts); if (spent) setRenew(name, { maybeUsed: true, of }); return true; }) };
  }

  return {
    list: () => shown().map((a) => (a.signedIn || renewOn() ? { ...a, renew: renewRow(a) } : a)), // a slot that is a link is not an account
    allNames, // file names only
    currentName: () => { const n = current(); return NAME.test(n) && plain(n) ? n : null; }, // the mark, also when its name is hidden

    // Step 1: start the sign-in in a scratch folder and hand back the link to open.
    // instead: the sign-in that this one takes the place of. Only who started it knows its id. One that is being saved now goes on.
    startLogin(name, { instead = null } = {}) {
      return new Promise((resolve, reject) => {
        try { check(name); if (only && !only.includes(name)) throw notListed(name, only); } catch (e) { return reject(e); }
        if (typeof instead === 'string' && !pending.get(instead)?.saving) drop(instead);
        if (pending.size >= MAX_LOGINS) return reject(new DeskError('too_many_logins', `${MAX_LOGINS} sign-ins are waiting already; this one was not started`,
          `Finish one of them, or try again later: an unused sign-in ends by itself after ${Math.ceil(pendingTtlMs / 60_000)} minutes.`));
        const id = randomUUID(); let dir = null; let child;
        try {
          dir = mkdtempSync(join(loginRoot, 'desk-login-'));
          writeFileSync(join(dir, MARK), markText(), { mode: 0o600, flag: 'wx' }); // before the command, so no sign-in data is ever in a folder with no mark
          const [cmd, ...args] = loginCommand;
          child = spawn(cmd, args, { env: { ...process.env, CLAUDE_CONFIG_DIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
        } catch { if (dir) removeLoginDir(dir); return reject(new DeskError('no_link', 'cannot start the sign-in command')); }
        const p = { child, dir, name, out: '', exited: null, pid: child.pid, start: child.pid ? statOf(child.pid)?.start ?? null : null }; pending.set(id, p);
        let told = false;
        const giveUp = (why) => { if (told) return; told = true; drop(id); reject(new DeskError('no_link', why)); };
        p.timer = setTimeout(() => giveUp('the sign-in command gave no link in time'), linkTimeoutMs);
        // once the link is out, an unused sign-in is dropped after pendingTtlMs
        const seen = (chunk) => { p.out += chunk; const m = LINK.exec(p.out); if (m && !told) { told = true; clearTimeout(p.timer); p.timer = setTimeout(() => drop(id), pendingTtlMs); p.timer.unref?.(); resolve({ id, url: m[0] }); } };
        child.stdout.on('data', seen); child.stderr.on('data', seen);
        child.stdin.on('error', () => {}); // a command that stopped reading: finishLogin sees no tokens and says login_failed
        child.on('error', (e) => giveUp(`cannot start the sign-in command: ${e.message}`));
        child.on('exit', (status) => { p.exited = status ?? 1; giveUp('the sign-in command ended before giving a link'); });
      });
    },

    // Step 2: pass the pasted code to the waiting sign-in; on success keep the new sign-in under its name.
    // guard: asked once more under the lock; it throws when the caller may not do this any more.
    // replace: the owner's second press, after wrong_account, to put another account's sign-in in this slot.
    // Δ 2026-12-29 (T-0334) useNow: also put it live, in the same turn, when canUse() says so. The answer then has `use`. For the
    // account that is live this is the only right way: a save and then a switch would meet the older live sign-in in between.
    async finishLogin(id, code, { guard = () => {}, replace = false, useNow = false, canUse = () => true } = {}) {
      const p = pending.get(id) ?? fail('no_login', 'that sign-in is not waiting any more; start again');
      const cred = join(p.dir, '.credentials.json'); let keep = false; let writing = false; p.saving = (p.saving ?? 0) + 1;
      try {
        if (p.exited === null && !hasTokens(cred)) p.child.stdin.write(String(code ?? '').trim() + '\n');
        // Δ 2026-12-31 (T-0219): the command writes the tokens first and .claude.json second. Wait for both, or a sign-in is saved with no ids
        // and filed under any name. The name gets whoTimeoutMs from the first sight of the tokens, never past finishTimeoutMs.
        const until = Date.now() + finishTimeoutMs; const ready = () => hasTokens(cred) && accountIds(join(p.dir, '.claude.json')).length > 0; let sawTokens = null;
        while (!ready() && p.exited === null && Date.now() < until && pending.has(id)) {
          if (hasTokens(cred)) { sawTokens ??= Date.now(); if (Date.now() - sawTokens >= whoTimeoutMs) break; }
          await new Promise((r) => setTimeout(r, 100));
        }
        if (!ready()) await new Promise((r) => setTimeout(r, 150)); // let a just-exited command flush its files
        if (!hasTokens(cred)) fail('login_failed', 'sign-in did not complete; check the code and start again');
        return await inTurn(async () => {
          if (!pending.has(id) || !hasTokens(cred)) fail('login_failed', 'the sign-in was cancelled or ran out of time while waiting; start again');
          guard();
          if (isLink(slot(p.name)) || isLink(meta(p.name))) fail('bad_slot', `${p.name} is a link, not a saved sign-in; remove it, then sign in again`);
          // Δ 2026-12-25 (T-0247): the browser may be signed in to another account; that sign-in replaces this one only when
          // the owner has seen the refusal and says replace, with the same sign-in.
          const has = existsSync(slot(p.name)); const had = has ? idsOf(p.name) : []; const now = accountIds(join(p.dir, '.claude.json'));
          if (!now.length) fail('login_failed', `the sign-in did not say whose it is, so it was not saved as ${p.name}; nothing was changed`);
          const taken = slotNames().find((n) => n !== p.name && (only ? only.includes(n) : !n.startsWith('before-desk-')) && sameAccount(idsOf(n), now)); // a hidden slot never blocks a listed name
          let live = null; const seen = {};
          if (had.length ? !sameAccount(had, now) : taken) {
            if (!(has && replace === true && p.refused)) {
              p.refused = keep = has;
              throw new DeskError('wrong_account', `the browser was signed in to another account, not ${p.name}${taken ? `: the one saved as ${taken}` : ''}; nothing was changed`,
                taken ? `Sign in to the account of ${p.name} in the browser first, then try again. ${only ? `To renew ${taken}, press Sign in again on its row.` : `To renew ${taken}, use the name ${taken}.`}` : fix.wrong_account());
            }
            live = await slotOfLive(p.name, now, seen);
          }
          const wanted = useNow === true; let can = wanted && canUse(); let r = null;
          if (can) r = seen.asked === undefined ? await renewCase(p.name, now) : { kind: live === null ? 'none' : live === p.name ? 'same' : 'other', ...seen };
          if (r || seen.asked !== undefined) { // Anthropic was asked, which takes time: all is looked at once more
            guard(); can = can && canUse();
            if (!pending.has(id) || !hasTokens(cred)) fail('login_failed', 'the sign-in was cancelled or ran out of time while waiting; start again');
          }
          // From here to the last write nothing waits, so no other turn of this process comes in between. The new sign-in is read once.
          const fresh = readFileSync(cred); const token = hashOfText(fresh); if (!token) fail('login_failed', 'sign-in did not complete; start again');
          const renew = can && ['same', 'kept'].includes(r.kind); let kept = null; let liveBytes = null;
          if (renew) {
            if (liveTarget() !== r.target) badLive('changed while Anthropic was asked; press the same button again');
            liveBytes = readFileSync(liveFile); if (hashOfText(liveBytes) !== r.asked) unavailable('the live sign-in changed while Anthropic was asked; try again');
          }
          // over = the sign-in that was live when this one was finished: a later switch then knows which of the two is newer (fileLive).
          const over = liveBytes ? hashOfText(liveBytes) : tokenHash(liveFile);
          writing = true; // from here on a thrown error is a broken disk: the sign-in stays, and the same press ends it
          // .current names the slot of the live account at each moment: another slot before this one changes, this one
          // after, but before its meta: with the old ids a stopped replace is refused and asked for again, never half done.
          if (live && live !== p.name) setCurrent(live);
          const old = existsSync(slot(p.name)) ? readFileSync(slot(p.name)) : null;
          const filed = old !== null && hashOfText(old) !== token; if (filed) keepHistory(p.name); // signing in again keeps the old copy
          // A renew of the live account, in this order: old slot kept, live kept, meta, slot, live, mark. A stop after any of them leaves each
          // file whole and each sign-in somewhere. The meta goes first: it names the new sign-in and the live one it is newer than (over), and
          // counts only while the slot holds that new one. So a stop between slot and live does not let the older one win at the next switch.
          if (renew && !(filed && old.equals(liveBytes)) && !liveBytes.equals(fresh)) {
            if (r.kind === 'same') putFile(join(slotsDir, `${p.name}.json.prev-${when()}`), liveBytes); else kept = keepUnknown(liveBytes);
          }
          const who = readJson(join(p.dir, '.claude.json'))?.oauthAccount ?? {};
          const left = metaOf(p.name)?.renew?.leftLiveAt; // 2027-01-01 (T-0431): the rest of the renewal notes starts again with a new sign-in
          const facts = { ids: now, token, over: over && over !== token ? over : undefined, email: maskEmail(who.emailAddress), plan: who.planDisplayName ?? null, addedAt: new Date().toISOString(), ...(left ? { renew: { leftLiveAt: left } } : {}) };
          // The slot held another account, or nobody knows whose: the old facts stay true until the slot is written (metaOf). When the live account is
          // already the one of this sign-in, the older live one is never filed over this slot, and a stopped replace is asked for again.
          const same = had.length ? sameAccount(had, now) : !has;
          if (same) setMeta(p.name, facts, true); else if (live !== p.name) setMeta(p.name, { next: { renew: {}, ...facts } });
          putFile(slot(p.name), fresh);
          if (renew) { mkdirSync(dirname(r.target), { recursive: true }); putFile(r.target, fresh); }
          if (renew || live === p.name) setCurrent(p.name);
          if (!same) setMeta(p.name, facts, true);
          if (!wanted) return summary(p.name);
          let use; // the sign-in is saved now, so a trouble from here on is an answer, not a refusal
          if (renew) use = { done: true, kept };
          else if (!can) use = { done: false, code: 'handover_open', message: 'an account handover is open; the live sign-in was not changed', fix: 'Finish or stop that run first, then press Use on that row.' };
          else if (r.kind === 'not_mine') use = { done: false, code: 'profile_unavailable', message: `cannot tell whose sign-in is live: ${r.why}; it was not changed`, fix: 'Open Claude once so the live sign-in refreshes, then press Use on that row.' };
          else try { const s = {}; await switchTo(p.name, { seen: s }); use = { done: true, kept: s.kept ?? null }; }
          catch (e) { if (!(e instanceof DeskError)) throw e; use = { done: false, code: e.code, message: e.message.replace('nothing was changed', 'the live sign-in was not changed'), fix: e.reason }; }
          return { ...summary(p.name), use };
        });
      } catch (e) { keep ||= (!(e instanceof DeskError) && (writing || Boolean(e?.syscall))) || ['switch_busy', 'handover_open', 'profile_unavailable', 'bad_live'].includes(e.code); throw e; // the sign-in is good: a second try saves it, also after a disk error
      } finally { p.saving -= 1; if (!keep) drop(id); }
    },

    cancelLogin: drop,
    sweepLogins, stopLogins, // Δ 2026-12-25 (T-0258): for the start and the stop of the desk
    // Would finishing this sign-in write the slot of the account that is live?
    waiting: () => pending.size, // 2027-01-01 (T-0425): sign-ins that wait for their code; while there is one nobody switches this module off
    loginIsLive: (id) => { const p = pending.get(id); return Boolean(p) && (p.name === current() || liveIs(p.name)); },
    liveIs,
    renewals, startRenewal, settleRenewals, tellOnce, byHand, kept, removeKept, // 2027-01-01 (T-0431)

    // Files the live sign-in into its slot and puts nothing live. expect = the account that should be live; another one
    // is filed under its own name. unverifiedOk: when Anthropic cannot say whose it is, file it under expect with a mark.
    // The caller gives unverifiedOk only when it proved that no Claude runs and that expect was live before.
    saveLive: ({ expect, unverifiedOk = false } = {}) => answer({ slot: null, verified: false }, () => saveLiveAs(expect, unverifiedOk)),

    // Does the saved sign-in of this slot still work, and is it that account's? Clears the mark of saveLive when it is.
    probeSlot: (name) => answer({ verified: false, minutesLeft: null, signInEndsAt: null }, () => probe(name)),

    // Make an account the one new Claude sessions use. Running sessions keep theirs until restarted.
    // The live sign-in is first filed under the account the profile says it belongs to (a new before-desk slot
    // when the desk never saved that account). If that cannot be known, nothing changes.
    // Switches run one after the other: each reads the live sign-in and rewrites slots across an await.
    // savedFrom: the slot the caller has just filed the live sign-in in. Only while the live file is byte for byte that
    // slot is the question skipped, so an expired live sign-in does not block the switch. After a crash between the live
    // file and .current, liveIs(name) is true: call again with savedFrom = name, which writes .current.
    use: (name, { savedFrom = null, guard = () => {} } = {}) => inTurn(() => { guard(); return switchTo(name, { savedFrom }); }),

    // Δ 2026-12-25 (T-0247): only the mark of the live account (.current); no sign-in is read or written. null = nobody knows which one.
    markLive: (name = null) => inTurn(() => { if (name !== null && existsSync(slot(check(name)))) setCurrent(name); else rmSync(currentFile, { force: true }); }),

    // Like use, then asks Anthropic whose sign-in is live now. The switch stands either way; a doubt is a problem field.
    // listed: the caller is a door for a person, so a name that is not on the list is refused; a handover never gives it.
    useVerified: async (name, { savedFrom = null, guard = () => {}, listed = false } = {}) => {
      if (listed && only && !only.includes(name)) throw notListed(name, only);
      return inTurn(() => { guard(); return verifiedSwitch(name, savedFrom); });
    },

    // Who is live right now, from one profile call (cached a little). Read only: never writes, never throws for profile trouble.
    async liveNow({ fresh = false } = {}) {
      const o = readJson(liveFile)?.claudeAiOauth; const more = () => ({ current: current(), ...endsOf(readJson(liveFile)?.claudeAiOauth), ...(renewOn() && otherDesk() ? { otherDesk: true } : {}), ...(only ? { only: [...only], hidden: hidden() } : {}) });
      const key = tokenHash(liveFile);
      if (!fresh && key && liveCache?.key === key && Date.now() - liveCache.at < (liveCache.value.verified ? liveTtlMs : Math.min(10_000, liveTtlMs))) return { ...liveCache.value, ...more() };
      const checkedAt = new Date().toISOString(); let value;
      if (!o?.accessToken) value = { verified: false, email: null, masked: null, plan: null, slot: null, checkedAt, problem: { code: 'no_account', message: 'no one is signed in on this machine', fix: fix.no_account() } };
      else {
        const r = await askProfile(o);
        if (r.ok) { const sl = homeOf({ ids: r.ids }); value = { verified: true, email: r.email, masked: maskEmail(r.email), plan: sl ? summary(sl).plan : (o.subscriptionType ?? null), slot: sl, checkedAt, problem: null }; }
        else value = { verified: false, email: null, masked: null, plan: null, slot: null, checkedAt, problem: { code: r.code, message: r.why, fix: fix[r.code]('the live account'), refused: r.refused === true } };
      }
      if (key) liveCache = { key, at: Date.now(), value };
      return { ...value, ...more() };
    },
  };
  // Refuses, before anything changes, a switch that cannot work; returns the live file's real place.
  function refuse(name, { used = false } = {}) { // used: the caller puts nothing live, so a used-up copy is no matter
      check(name);
      const target = liveTarget(); // checked before anything changes
      if (isThere(markFile(name))) throw new DeskError('renewing', `${name} is being renewed now; nothing was changed`, 'Try again in a minute.'); // 2027-01-01 (T-0431): its slot may be the used-up copy by now
      if (isLink(slot(name)) || isLink(meta(name))) fail('bad_slot', `${name} is a link, not a saved sign-in; remove it and sign in to ${name} again`, name);
      if (!existsSync(slot(name))) fail('no_account', `no saved account ${name}`, name);
      if (!hasTokens(slot(name))) fail('no_account', `${name} holds no usable sign-in; it is kept only so nothing is lost`, name);
      if (!used && usedUp(name)) throw new DeskError('used_up', `the saved sign-in of ${name} may be used up; nothing was changed`, `Press Sign in again on the row of ${name}.`); // 2027-01-01 (T-0431)
      // A slot whose tokens were filed for another account is never put live under this name.
      const mine = tokenHash(slot(name)); const ids = idsOf(name);
      const holder = slotNames().find((n) => n !== name && readJson(meta(n))?.token === mine);
      if (holder && readJson(meta(name))?.token !== mine && !sameAccount(idsOf(holder), ids))
        fail('wrong_account', `${name} holds the sign-in of ${holder}, not its own; sign in to ${name} again`, name);
      return target;
  }
  async function verifiedSwitch(name, savedFrom) {
    refuse(name);
    const probedHash = tokenHash(slot(name)); const probe = await askProfile(readJson(slot(name))?.claudeAiOauth);
    if (probe.ok && idsOf(name).length && !sameAccount(idsOf(name), probe.ids)) fail('mismatch', `${name} holds the sign-in of another account; nothing was changed`, name);
    const seen = {}; await switchTo(name, { savedFrom, seen });
    const liveHash = tokenHash(liveFile); let by = null; let problem = null;
    if (liveHash === probedHash) { if (probe.ok) by = probe; else problem = { code: probe.code, why: probe.why }; }
    else if (seen.home === name && seen.who && (!probe.ok || sameAccount(seen.who.ids, probe.ids))) by = seen.who; // newer tokens of this same account, already asked about
    else problem = { code: 'profile_failed', why: 'the sign-in changed while it was checked' };
    const plan = summary(name).plan; let out;
    if (by) {
      setMeta(name, { ids: [...new Set([...idsOf(name), ...by.ids])], unverified: undefined });
      out = { ...summary(name), verified: true, live: { email: by.email, masked: maskEmail(by.email), plan: summary(name).plan, slot: name }, problem: null };
    } else {
      const message = problem.code === 'token_expired' ? `the saved sign-in of ${name} has expired, so it was not sent to Anthropic` : `Anthropic did not confirm the new sign-in: ${problem.why}`;
      out = { ...summary(name), verified: false, live: null, problem: { code: problem.code, message, fix: fix[problem.code](name) } };
    }
    const lv = by ? { verified: true, email: by.email, masked: maskEmail(by.email), plan, slot: name } : { verified: false, email: null, masked: null, plan: null, slot: null, problem: out.problem };
    if (seen.kept) out.kept = seen.kept; // the hidden copy that holds the live sign-in of before
    if (liveHash) liveCache = { key: liveHash, at: Date.now(), value: { ...lv, problem: lv.problem ?? null, checkedAt: new Date().toISOString() } };
    return out;
  }
  // Another slot that holds these tokens, for an account that is not the one of `name`.
  function otherHolder(name, token) {
    return slotNames().find((n) => n !== name && (readJson(meta(n))?.token === token || tokenHash(slot(n)) === token) && !sameAccount(idsOf(n), idsOf(name)));
  }
  // For a slot that is about to hold the account `ids`: which slot has the live account then? Only Anthropic's answer counts;
  // an account that no other slot has gets a slot of its own. null = nobody is signed in.
  async function slotOfLive(name, ids, seen = {}) {
    const target = seen.target = liveTarget(); const asked = seen.asked = tokenHash(liveFile); if (!existsSync(liveFile)) return null;
    const who = await whoIsLive();
    if (tokenHash(liveFile) !== asked) unavailable('the live sign-in changed while Anthropic was asked; try again');
    return sameAccount(ids, who.ids) ? name : homeOf(who, name) ?? fileLive({ target, asked, who, home: `before-desk-${when()}` });
  }
  // Δ 2026-12-29 (T-0334): a sign-in for `name` is ready and shall go live. What is live now? Read only.
  //   none      no live file            other     Anthropic names another account: save, then a normal switch
  //   same      the account of this one           -> renew
  //   kept      nobody can say, but the mark or the bytes name this slot -> renew, the live bytes kept without a name
  //   not_mine  nobody can say, and nothing names this slot -> save only
  // Nobody can say = no token, an expired one, or a 401. Any other trouble passes: it is refused, and the sign-in waits.
  async function renewCase(name, ids) {
    const target = liveTarget(); if (!existsSync(liveFile)) return { kind: 'none', target };
    const bytes = readFileSync(liveFile); const asked = hashOfText(bytes); // read once: the question is about these very tokens
    let o = null; try { o = JSON.parse(bytes.toString('utf8'))?.claudeAiOauth; } catch { /* no token in it */ }
    const who = await askProfile(o);
    if (tokenHash(liveFile) !== asked) unavailable('the live sign-in changed while Anthropic was asked; try again');
    if (who.ok) return { kind: sameAccount(ids, who.ids) ? 'same' : 'other', target, asked };
    if (o?.accessToken && who.code !== 'token_expired' && who.refused !== true) unavailable(who.why);
    return { kind: current() === name || liveIs(name) ? 'kept' : 'not_mine', target, asked, why: who.why };
  }
  // Live bytes that nobody can name: kept as they are in a before-desk slot, once for the same bytes. Never put live again by itself.
  function keepUnknown(bytes) {
    const twin = slotNames().find((n) => n.startsWith('before-desk-') && readFileSync(slot(n)).equals(bytes)); if (twin) return twin;
    const home = `before-desk-${when()}`; putFile(slot(home), bytes); setMeta(home, { ids: [], email: null, plan: null, addedAt: new Date().toISOString() }); return home;
  }
  // The filing half of a switch: the live bytes go into the slot `home`, or where `who` belongs. Nothing is put live.
  function fileLive({ target, asked, who, home = null, unverified = false, slotMayBeNewer = false, next = null }) { // next: the name that goes live now, so `home` stops being live (T-0431)
    if (liveTarget() !== target) badLive('changed while Anthropic was asked; switch again'); // a running Claude replaced it meanwhile
    // Read the live file once: the copy that is checked is the copy that is filed, whatever writes the file next.
    const liveBytes = readFileSync(liveFile); const liveHash = hashOfText(liveBytes);
    if (liveHash !== asked) unavailable('the live sign-in changed while Anthropic was asked; switch again'); // the answer is about other tokens
    home ??= homeOf(who);
    home ??= `before-desk-${when()}`; const fresh = !existsSync(slot(home));
    // Δ 2026-12-29 (T-0334): the slot holds a sign-in that was finished while exactly this one was live, so the slot is the newer one: the live one
    // goes to the history and the slot stays. After a refresh by Claude the live token is another one, and live wins as always.
    if (slotMayBeNewer && !fresh) { const m = metaOf(home);
      if (liveHash && m?.over === liveHash && m.token !== liveHash && m.token === tokenHash(slot(home))) { putFile(join(slotsDir, `${home}.json.prev-${when()}`), liveBytes); if (next !== null && next !== home) setRenew(home, { leftLiveAt: isoNow() }); return home; } }
    if (unverified) setMeta(home, { unverified: true }); // before the bytes: a crash in between never leaves them without the mark
    const other = !fresh && tokenHash(slot(home)) !== liveHash; if (other) keepHistory(home);
    const noted = metaOf(home)?.renew, rests = next !== null && next !== home ? { leftLiveAt: isoNow() } : {}, notes = other ? { ...newNotes(home), ...rests } : { ...notesOf(home), ...rests };
    putFile(slot(home), liveBytes); // the meta is written only once the copy is safe
    setMeta(home, { ...(fresh ? { email: maskEmail(who.email), plan: null, addedAt: new Date().toISOString() } : {}),
      ids: [...new Set([...idsOf(home), ...who.ids])], token: liveHash, unverified: unverified || undefined, ...(noted || next !== null ? { renew: Object.keys(notes).length ? notes : undefined } : {}) }); // one write with the rest
    return home;
  }
  async function saveLiveAs(expect, unverifiedOk) {
    check(expect); const target = liveTarget();
    if (isLink(slot(expect)) || isLink(meta(expect))) fail('bad_slot', `${expect} is a link, not a saved sign-in`, expect);
    if (!hasTokens(liveFile)) fail('no_account', 'no one is signed in on this machine');
    const asked = tokenHash(liveFile); const r = await askProfile(readJson(liveFile)?.claudeAiOauth);
    const ids = idsOf(expect); const no = (code) => ({ slot: null, verified: false, code });
    if (r.ok) {
      const home = fileLive({ target, asked, who: r, home: ids.length && sameAccount(ids, r.ids) ? expect : null });
      return { slot: home, verified: true, code: home === expect ? null : ids.length ? 'from_mismatch' : 'from_no_ids' };
    }
    if (unverifiedOk !== true) return no(r.code);
    if (!ids.length || !existsSync(slot(expect))) return no('from_no_ids');
    if (otherHolder(expect, asked)) return no('from_mismatch'); // these tokens are known, and not as expect's
    if (current() && current() !== expect) return no('from_mismatch'); // the last switch put another account live
    const ends = (file) => { const at = readJson(file)?.claudeAiOauth?.expiresAt; return Number.isFinite(at) ? at : 0; };
    if (tokensOf(slot(expect)) !== tokensOf(liveFile) && ends(slot(expect)) > ends(liveFile)) return no('live_older'); // the slot has the fresher one
    return { slot: fileLive({ target, asked, who: { ids: [] }, home: expect, unverified: true }), verified: false, code: r.code };
  }
  async function probe(name) {
    check(name); if (isLink(slot(name)) || isLink(meta(name))) fail('bad_slot', `${name} is a link, not a saved sign-in`, name);
    const o = readJson(slot(name))?.claudeAiOauth; if (!o?.accessToken) fail('no_account', `no saved account ${name}`, name);
    if (isThere(markFile(name))) return { verified: false, minutesLeft: null, signInEndsAt: endsOf(o).signInEndsAt, code: 'renewing' }; // 2027-01-01 (T-0431)
    if (usedUp(name)) return { verified: false, minutesLeft: null, signInEndsAt: endsOf(o).signInEndsAt, code: 'used_up' };
    const minutesLeft = Number.isFinite(o.expiresAt) ? Math.max(0, Math.floor((o.expiresAt - Date.now()) / 60_000)) : null;
    const { signInEndsAt } = endsOf(o); const held = tokenHash(slot(name)); const r = await askProfile(o); const no = (code) => ({ verified: false, minutesLeft, signInEndsAt, code });
    if (!r.ok) return { ...no(r.code), ...(r.refused === true ? { refused: true } : {}) };
    const m = readJson(meta(name)) ?? {}; const ids = idsOf(name);
    if (ids.length && !sameAccount(ids, r.ids)) return no(m.unverified ? 'from_mismatch' : 'mismatch');
    if (tokenHash(slot(name)) !== held) return no('profile_failed'); // cc-account wrote the slot meanwhile: the answer is about other tokens
    if (m.unverified || !ids.length) setMeta(name, { ids: [...new Set([...ids, ...r.ids])], unverified: undefined });
    return { verified: true, minutesLeft, signInEndsAt, code: null };
  }
  async function switchTo(name, { savedFrom = null, seen = null } = {}) {
      const target = refuse(name);

      if (existsSync(liveFile) && !(savedFrom !== null && liveIs(savedFrom))) {
        if (hasTokens(liveFile)) {
          const asked = tokenHash(liveFile); const who = await whoIsLive(); // may refuse; nothing has been changed yet
          const home = fileLive({ target, asked, who, slotMayBeNewer: true, next: name });
          if (seen) { seen.who = who; seen.home = home; if (home !== name && home.startsWith('before-desk-')) seen.kept = home; }
        } else { // a file the desk cannot read: kept as it is, never put live again
          const home = keepUnknown(readFileSync(liveFile)); if (seen) seen.kept = home;
        }
      } else if (savedFrom !== null && savedFrom !== name && liveIs(savedFrom)) setRenew(savedFrom, { leftLiveAt: isoNow() }); // 2027-01-01 (T-0431): filed before this call; sessions of before the switch may still hold it, so it rests first
      mkdirSync(dirname(target), { recursive: true }); putSecret(slot(name), target);
      setCurrent(name);
      return summary(name);
  }
}
