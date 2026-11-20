// Claude accounts for this machine. One shared Claude folder; only the sign-in file is swapped,
// so conversations, memory and rules survive a switch and `claude --continue` carries on.
// Same folder layout as the `cc-account` shell command, so either can be used.
// Tokens are written to files readable by this user only and are never returned by any function here.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, rmSync, chmodSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { DeskError } from './store.mjs';

const fail = (code, message) => { throw new DeskError(code, message); };
const NAME = /^[A-Za-z0-9_-]{1,40}$/;
const LINK = /https:\/\/[^\s\x07\x1b]+/;
const maskEmail = (e) => (e && e.includes('@') ? `${e[0]}***@${e.split('@')[1]}` : null);
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
// Which Claude account a .claude.json is signed in as: hashes of its account id and of its email, so either
// one matches and no address is kept in clear. [] when it does not say.
const hash = (s) => createHash('sha256').update(s).digest('hex');
const accountIds = (file) => { const a = readJson(file)?.oauthAccount ?? {};
  return [a.accountUuid && hash('uuid:' + a.accountUuid), a.emailAddress && hash('email:' + String(a.emailAddress).toLowerCase())].filter(Boolean); };
const hasTokens = (file) => Boolean(readJson(file)?.claudeAiOauth?.accessToken);

// profileUrl: Anthropic's profile endpoint, the one Claude Code itself asks. It says which account an access
// token belongs to, so the desk never has to guess whose sign-in is live.
export function openAccounts({ slotsDir, liveFile, loginCommand, linkTimeoutMs = 20_000, finishTimeoutMs = 90_000, pendingTtlMs = 15 * 60_000,
  profileUrl = 'https://api.anthropic.com/api/oauth/profile', profileTimeoutMs = 10_000 }) {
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
    const history = readdirSync(slotsDir).filter((f) => /\.json\.prev-/.test(f));
    const copies = new Map(); for (const f of history) { const t = tokensOf(join(slotsDir, f)); copies.set(t, (copies.get(t) ?? 0) + 1); }
    const old = history.filter((f) => f.startsWith(`${name}.json.prev-`) && f !== kept).sort(); // names sort by time
    for (const f of old.slice(0, Math.max(0, old.length + 1 - 5))) {
      const t = tokensOf(join(slotsDir, f)); if (t === null || copies.get(t) < 2) continue;
      rmSync(join(slotsDir, f), { force: true }); copies.set(t, copies.get(t) - 1);
    }
  };
  const tokenHash = (file) => { const t = readJson(file)?.claudeAiOauth?.accessToken; return t ? hash('token:' + t) : null; };
  const idsOf = (name) => readJson(meta(name))?.ids ?? [];
  const setMeta = (name, more) => writeFileSync(meta(name), JSON.stringify({ ...(readJson(meta(name)) ?? {}), ...more }), { mode: 0o600 });
  const slotNames = () => readdirSync(slotsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  const unavailable = (why) => fail('profile_unavailable', `cannot tell whose sign-in is live: ${why}; nothing was changed`);

  // Who the live sign-in belongs to, from one profile call with its access token. The token is sent only there,
  // never logged or refreshed: an expired one is refused, so its tokens never rotate behind anyone's back.
  async function whoIsLive() {
    const o = readJson(liveFile)?.claudeAiOauth;
    if (typeof o.expiresAt === 'number' && o.expiresAt <= Date.now()) unavailable('the live sign-in has expired; open Claude once so it signs in again, then switch');
    let res; try {
      res = await fetch(profileUrl, { headers: { Authorization: `Bearer ${o.accessToken}`, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(profileTimeoutMs) });
    } catch (e) { unavailable(e?.name === 'TimeoutError' ? 'Anthropic did not answer in time' : `Anthropic could not be reached (${e?.cause?.code ?? e?.name ?? 'error'})`); }
    if (!res.ok) unavailable(`Anthropic answered ${res.status}`);
    const a = (await res.json().catch(() => null))?.account;
    const ids = [a?.uuid && hash('uuid:' + a.uuid), a?.email && hash('email:' + String(a.email).toLowerCase())].filter(Boolean);
    if (!ids.length) unavailable('the answer named no account');
    return { ids, email: a.email ?? null };
  }
  // Where the live sign-in belongs: a slot of the same account (the current one first, then named slots, then kept
  // before-desk ones); else, for slots saved without ids (by cc-account), the one already holding these tokens,
  // or the current one. Never a guess between two accounts the desk can tell apart.
  function homeOf(who) {
    const names = slotNames().sort((a, b) => a.startsWith('before-desk-') - b.startsWith('before-desk-') || a.localeCompare(b));
    const cur = current(); const same = (n) => idsOf(n).some((i) => who.ids.includes(i));
    if (cur && existsSync(slot(cur)) && same(cur)) return cur;
    const byIds = names.find(same); if (byIds) return byIds;
    const live = tokenHash(liveFile);
    const byTokens = names.find((n) => !idsOf(n).length && (readJson(meta(n))?.token === live || tokenHash(slot(n)) === live)); if (byTokens) return byTokens;
    return cur && existsSync(slot(cur)) && !idsOf(cur).length ? cur : null;
  }
  let queue = Promise.resolve();
  const drop = (id) => { const p = pending.get(id); if (!p) return; pending.delete(id); clearTimeout(p.timer); try { p.child.kill(); } catch {} rmSync(p.dir, { recursive: true, force: true }); };

  return {
    list: () => readdirSync(slotsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort().map(summary),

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
        putSecret(cred, slot(p.name));
        const who = readJson(join(p.dir, '.claude.json'))?.oauthAccount ?? {};
        writeFileSync(meta(p.name), JSON.stringify({ ids: accountIds(join(p.dir, '.claude.json')), token: tokenHash(cred), email: maskEmail(who.emailAddress), plan: who.planDisplayName ?? null, addedAt: new Date().toISOString() }), { mode: 0o600 });
        return summary(p.name);
      } finally { drop(id); }
    },

    cancelLogin: drop,

    // Make an account the one new Claude sessions use. Running sessions keep theirs until restarted.
    // The live sign-in is first filed under the account the profile says it belongs to (a new before-desk slot
    // when the desk never saved that account). If that cannot be known, nothing changes.
    // Switches run one after the other: each reads the live sign-in and rewrites slots across an await.
    use(name) { const run = queue.then(() => switchTo(name)); queue = run.catch(() => {}); return run; },
  };
  async function switchTo(name) {
      check(name); if (!existsSync(slot(name))) fail('no_account', `no saved account ${name}`);
      if (!hasTokens(slot(name))) fail('no_account', `${name} holds no usable sign-in; it is kept only so nothing is lost`);
      // A slot whose tokens were filed for another account is never put live under this name.
      const mine = tokenHash(slot(name)); const ids = idsOf(name);
      const holder = slotNames().find((n) => n !== name && readJson(meta(n))?.token === mine);
      if (holder && readJson(meta(name))?.token !== mine && !idsOf(holder).some((i) => ids.includes(i)))
        fail('wrong_account', `${name} holds the sign-in of ${holder}, not its own; sign in to ${name} again`);

      if (existsSync(liveFile)) {
        if (hasTokens(liveFile)) {
          const who = await whoIsLive(); // may refuse; nothing has been changed yet
          let home = homeOf(who);
          if (!home) { home = `before-desk-${when()}`; setMeta(home, { ids: who.ids, email: maskEmail(who.email), plan: null, addedAt: new Date().toISOString() }); }
          if (existsSync(slot(home)) && tokenHash(slot(home)) !== tokenHash(liveFile)) keepHistory(home);
          putSecret(liveFile, slot(home)); setMeta(home, { ids: [...new Set([...idsOf(home), ...who.ids])], token: tokenHash(liveFile) });
        } else { // a file the desk cannot read: kept as it is, never put live again
          const home = `before-desk-${when()}`; setMeta(home, { ids: [], email: null, plan: null, addedAt: new Date().toISOString() }); putSecret(liveFile, slot(home));
        }
      }
      mkdirSync(dirname(liveFile), { recursive: true }); putSecret(slot(name), liveFile);
      writeFileSync(currentFile, name + '\n');
      return summary(name);
  }
}
