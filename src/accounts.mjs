// Claude accounts for this machine. One shared Claude folder; only the sign-in file is swapped,
// so conversations, memory and rules survive a switch and `claude --continue` carries on.
// Same folder layout as the `cc-account` shell command, so either can be used.
// Tokens are written to files readable by this user only and are never returned by any function here.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, rmSync, chmodSync, copyFileSync, lstatSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { DeskError } from './store.mjs';

// What to do next, per refusal code: the page and the API show it as the reason line.
export const FIX = {
  mismatch: (n) => `Sign in to ${n} again with Add account, then switch.`,
  profile_failed: (n) => `Press Check again in a minute. If it still fails, sign in to ${n} again.`,
  token_expired: () => 'Restart one Claude session so it signs in again, then press Check.',
  profile_unavailable: () => 'Open Claude once so the live sign-in refreshes, then switch again.',
  bad_live: () => 'Make ~/.claude/.credentials.json a plain file outside the accounts folder, then switch.',
  bad_slot: () => 'Remove the linked file in the accounts folder, then sign in to that account again.',
  wrong_account: () => 'Sign in to that account again with Add account.',
  no_account: () => 'Add the account first with Add account.',
  restart_running: () => 'Wait for the running restart to finish, then press Restart sessions again.',
  no_tmux: () => 'Start sessions with cc-run so they live in tmux, then try again.',
};
const fail = (code, message, name) => { throw new DeskError(code, message, FIX[code]?.(name ?? 'that account')); };
const NAME = /^[A-Za-z0-9_-]{1,40}$/;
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

// profileUrl: Anthropic's profile endpoint, the one Claude Code itself asks. It says which account an access
// token belongs to, so the desk never has to guess whose sign-in is live.
export function openAccounts({ slotsDir, liveFile, loginCommand, linkTimeoutMs = 20_000, finishTimeoutMs = 90_000, pendingTtlMs = 15 * 60_000,
  profileUrl, profileTimeoutMs = 10_000, liveTtlMs = 60_000 }) {
  if (!profileUrl) throw new Error('openAccounts needs profileUrl: the server passes Anthropic\'s; tests pass a stub on 127.0.0.1');
  mkdirSync(slotsDir, { recursive: true, mode: 0o700 });
  const pending = new Map(); // sign-ins waiting for their code
  const slot = (name) => join(slotsDir, `${name}.json`);
  const meta = (name) => join(slotsDir, `${name}.meta`);
  const currentFile = join(slotsDir, '.current');
  const current = () => (existsSync(currentFile) ? readFileSync(currentFile, 'utf8').trim() : '');
  const check = (name) => { if (!NAME.test(String(name ?? ''))) fail('bad_name', 'account name: letters, digits, - and _ only'); return name; };
  const putSecret = (from, to) => { // atomic, owner-only
    const tmp = join(dirname(to), `.tmp-${randomUUID()}`); copyFileSync(from, tmp); chmodSync(tmp, 0o600); renameSync(tmp, to);
  };
  const summary = (name) => {
    const m = readJson(meta(name)) ?? {}; const c = readJson(slot(name))?.claudeAiOauth ?? {};
    return { name, active: current() === name, plan: m.plan ?? c.subscriptionType ?? null, email: m.email ?? null,
      addedAt: m.addedAt ?? null, signedIn: Boolean(c.accessToken) };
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
  const putBytes = (bytes, to) => { const tmp = join(dirname(to), `.tmp-${randomUUID()}`); writeFileSync(tmp, bytes, { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, to); };
  const idsOf = (name) => readJson(meta(name))?.ids ?? [];
  // Small owner-only files (metas, .current) are written to a 0600 temp file and renamed over: never in place,
  // never through a link, never readable by others for a moment.
  const putText = (to, text) => { const tmp = join(dirname(to), `.tmp-${randomUUID()}`); writeFileSync(tmp, text, { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, to); };
  const setMeta = (name, more, replace = false) => putText(meta(name), JSON.stringify({ ...(replace ? {} : readJson(meta(name)) ?? {}), ...more }));
  const isLink = (file) => { try { return lstatSync(file).isSymbolicLink(); } catch { return false; } };
  // A slot or its meta that is a link is never read or written: it could point at another account's file.
  const slotNames = () => readdirSync(slotsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => !isLink(slot(n)) && !isLink(meta(n)));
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
        redirect: 'error', signal: AbortSignal.timeout(profileTimeoutMs) }); // a redirect is refused, so the token never reaches another host
    } catch (e) { return bad(e?.name === 'TimeoutError' ? 'Anthropic did not answer in time' : `Anthropic could not be reached or redirected (${e?.cause?.code ?? e?.name ?? 'error'})`); }
    if (!res.ok) return bad(`Anthropic answered ${res.status}`);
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
    if (!r.ok) unavailable(r.code === 'token_expired' ? 'the live sign-in has expired or has no expiry; open Claude once so it signs in again, then switch' : r.why);
    return { ids: r.ids, email: r.email };
  }
  // Where the live sign-in belongs: a slot of the same account (the current one first, then named slots, then kept
  // before-desk ones); else a slot saved without ids (by cc-account) that holds these very tokens. Never a guess:
  // an account with no slot gets a new before-desk slot.
  function homeOf(who) {
    const names = slotNames().sort((a, b) => a.startsWith('before-desk-') - b.startsWith('before-desk-') || a.localeCompare(b));
    const cur = current(); const same = (n) => sameAccount(idsOf(n), who.ids);
    if (cur && names.includes(cur) && same(cur)) return cur; // a linked current slot is not among the names
    const byIds = names.find(same); if (byIds) return byIds;
    const live = tokenHash(liveFile);
    return names.find((n) => !idsOf(n).length && (readJson(meta(n))?.token === live || tokenHash(slot(n)) === live)) ?? null;
  }
  // Switches and finished sign-ins run one after the other: each reads and rewrites slots and their ids.
  let queue = Promise.resolve();
  const inTurn = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
  // Where the live sign-in really is: through any link, in the file or in its folders. It must be a plain file
  // outside the accounts folder, or a switch could write one account's tokens over another's slot.
  const badLive = (why) => fail('bad_live', `the live sign-in file ${why}; fix it, then switch`);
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
  const drop = (id) => { const p = pending.get(id); if (!p) return; pending.delete(id); clearTimeout(p.timer); try { p.child.kill(); } catch {} rmSync(p.dir, { recursive: true, force: true }); };

  return {
    list: () => slotNames().sort().map(summary), // a slot that is a link is not an account

    // Step 1: start the sign-in in a scratch folder and hand back the link to open.
    startLogin(name) {
      return new Promise((resolve, reject) => {
        try { check(name); } catch (e) { return reject(e); }
        const dir = mkdtempSync(join(tmpdir(), 'desk-login-')); const id = randomUUID();
        const [cmd, ...args] = loginCommand;
        const child = spawn(cmd, args, { env: { ...process.env, CLAUDE_CONFIG_DIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
        const p = { child, dir, name, out: '', exited: null }; pending.set(id, p);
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
    async finishLogin(id, code) {
      const p = pending.get(id) ?? fail('no_login', 'that sign-in is not waiting any more; start again');
      const cred = join(p.dir, '.credentials.json');
      try {
        if (p.exited === null) p.child.stdin.write(String(code ?? '').trim() + '\n');
        const until = Date.now() + finishTimeoutMs;
        while (!hasTokens(cred) && p.exited === null && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
        if (!hasTokens(cred)) await new Promise((r) => setTimeout(r, 150)); // let a just-exited command flush its file
        if (!hasTokens(cred)) fail('login_failed', 'sign-in did not complete; check the code and start again');
        return await inTurn(() => {
          if (!pending.has(id) || !hasTokens(cred)) fail('login_failed', 'the sign-in was cancelled or ran out of time while waiting; start again');
          if (isLink(slot(p.name)) || isLink(meta(p.name))) fail('bad_slot', `${p.name} is a link, not a saved sign-in; remove it, then sign in again`);
          if (existsSync(slot(p.name)) && tokenHash(slot(p.name)) !== tokenHash(cred)) keepHistory(p.name); // signing in again keeps the old copy
          putSecret(cred, slot(p.name));
          const who = readJson(join(p.dir, '.claude.json'))?.oauthAccount ?? {};
          setMeta(p.name, { ids: accountIds(join(p.dir, '.claude.json')), token: tokenHash(cred), email: maskEmail(who.emailAddress), plan: who.planDisplayName ?? null, addedAt: new Date().toISOString() }, true);
          return summary(p.name);
        });
      } finally { drop(id); }
    },

    cancelLogin: drop,

    // Make an account the one new Claude sessions use. Running sessions keep theirs until restarted.
    // The live sign-in is first filed under the account the profile says it belongs to (a new before-desk slot
    // when the desk never saved that account). If that cannot be known, nothing changes.
    // Switches run one after the other: each reads the live sign-in and rewrites slots across an await.
    use: (name) => inTurn(() => switchTo(name)),

    // Like use, then asks Anthropic whose sign-in is live now. The switch stands either way; a doubt is a problem field.
    useVerified: (name) => inTurn(() => verifiedSwitch(name)),

    // Who is live right now, from one profile call (cached a little). Read only: never writes, never throws for profile trouble.
    async liveNow({ fresh = false } = {}) {
      const o = readJson(liveFile)?.claudeAiOauth;
      const key = tokenHash(liveFile);
      if (!fresh && key && liveCache?.key === key && Date.now() - liveCache.at < (liveCache.value.verified ? liveTtlMs : Math.min(10_000, liveTtlMs))) return { ...liveCache.value, current: current() };
      const checkedAt = new Date().toISOString(); let value;
      if (!o?.accessToken) value = { verified: false, email: null, masked: null, plan: null, slot: null, checkedAt, problem: { code: 'no_account', message: 'no one is signed in on this machine', fix: FIX.no_account() } };
      else {
        const r = await askProfile(o);
        if (r.ok) { const sl = homeOf({ ids: r.ids }); value = { verified: true, email: r.email, masked: maskEmail(r.email), plan: sl ? summary(sl).plan : (o.subscriptionType ?? null), slot: sl, checkedAt, problem: null }; }
        else value = { verified: false, email: null, masked: null, plan: null, slot: null, checkedAt, problem: { code: r.code, message: r.why, fix: FIX[r.code]('the live account') } };
      }
      if (key) liveCache = { key, at: Date.now(), value };
      return { ...value, current: current() };
    },
  };
  let liveCache = null; // {key, at, value}: no token in it
  // Refuses, before anything changes, a switch that cannot work; returns the live file's real place.
  function refuse(name) {
      check(name);
      const target = liveTarget(); // checked before anything changes
      if (isLink(slot(name)) || isLink(meta(name))) fail('bad_slot', `${name} is a link, not a saved sign-in; remove it and sign in to ${name} again`, name);
      if (!existsSync(slot(name))) fail('no_account', `no saved account ${name}`, name);
      if (!hasTokens(slot(name))) fail('no_account', `${name} holds no usable sign-in; it is kept only so nothing is lost`, name);
      // A slot whose tokens were filed for another account is never put live under this name.
      const mine = tokenHash(slot(name)); const ids = idsOf(name);
      const holder = slotNames().find((n) => n !== name && readJson(meta(n))?.token === mine);
      if (holder && readJson(meta(name))?.token !== mine && !sameAccount(idsOf(holder), ids))
        fail('wrong_account', `${name} holds the sign-in of ${holder}, not its own; sign in to ${name} again`, name);
      return target;
  }
  async function verifiedSwitch(name) {
    refuse(name);
    const probedHash = tokenHash(slot(name)); const probe = await askProfile(readJson(slot(name))?.claudeAiOauth);
    if (probe.ok && idsOf(name).length && !sameAccount(idsOf(name), probe.ids)) fail('mismatch', `${name} holds the sign-in of another account; nothing was changed`, name);
    const seen = {}; await switchTo(name, seen);
    const liveHash = tokenHash(liveFile); let by = null; let problem = null;
    if (liveHash === probedHash) { if (probe.ok) by = probe; else problem = { code: probe.code, why: probe.why }; }
    else if (seen.home === name && seen.who && (!probe.ok || sameAccount(seen.who.ids, probe.ids))) by = seen.who; // newer tokens of this same account, already asked about
    else problem = { code: 'profile_failed', why: 'the sign-in changed while it was checked' };
    const plan = summary(name).plan; let out;
    if (by) {
      setMeta(name, { ids: [...new Set([...idsOf(name), ...by.ids])] });
      out = { ...summary(name), verified: true, live: { email: by.email, masked: maskEmail(by.email), plan: summary(name).plan, slot: name }, problem: null };
    } else {
      const message = problem.code === 'token_expired' ? `the saved sign-in of ${name} has expired, so it was not sent to Anthropic` : `Anthropic did not confirm the new sign-in: ${problem.why}`;
      out = { ...summary(name), verified: false, live: null, problem: { code: problem.code, message, fix: FIX[problem.code](name) } };
    }
    const lv = by ? { verified: true, email: by.email, masked: maskEmail(by.email), plan, slot: name } : { verified: false, email: null, masked: null, plan: null, slot: null, problem: out.problem };
    if (liveHash) liveCache = { key: liveHash, at: Date.now(), value: { ...lv, problem: lv.problem ?? null, checkedAt: new Date().toISOString() } };
    return out;
  }
  async function switchTo(name, seen = null) {
      const target = refuse(name);

      if (existsSync(liveFile)) {
        if (hasTokens(liveFile)) {
          const asked = tokenHash(liveFile); const who = await whoIsLive(); // may refuse; nothing has been changed yet
          if (liveTarget() !== target) badLive('changed while Anthropic was asked; switch again'); // a running Claude replaced it meanwhile
          // Read the live file once: the copy that is checked is the copy that is filed, whatever writes the file next.
          const liveBytes = readFileSync(liveFile); const liveHash = hashOfText(liveBytes);
          if (liveHash !== asked) unavailable('the live sign-in changed while Anthropic was asked; switch again'); // the answer is about other tokens
          let home = homeOf(who);
          const fresh = !home; if (fresh) home = `before-desk-${when()}`;
          if (seen) { seen.who = who; seen.home = home; }
          if (!fresh && tokenHash(slot(home)) !== liveHash) keepHistory(home);
          putBytes(liveBytes, slot(home)); // the meta is written only once the copy is safe
          setMeta(home, { ...(fresh ? { email: maskEmail(who.email), plan: null, addedAt: new Date().toISOString() } : {}), ids: [...new Set([...idsOf(home), ...who.ids])], token: liveHash });
        } else { // a file the desk cannot read: kept as it is, never put live again
          const home = `before-desk-${when()}`; putSecret(liveFile, slot(home)); setMeta(home, { ids: [], email: null, plan: null, addedAt: new Date().toISOString() });
        }
      }
      mkdirSync(dirname(target), { recursive: true }); putSecret(slot(name), target);
      putText(currentFile, name + '\n');
      return summary(name);
  }
}
