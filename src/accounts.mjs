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

// liveAccountFile: the .claude.json beside the live sign-in that names its account (~/.claude.json for ~/.claude/.credentials.json).
export function openAccounts({ slotsDir, liveFile, liveAccountFile = join(dirname(liveFile), '..', '.claude.json'), loginCommand, linkTimeoutMs = 20_000, finishTimeoutMs = 90_000, pendingTtlMs = 15 * 60_000 }) {
  mkdirSync(slotsDir, { recursive: true, mode: 0o700 });
  const pending = new Map(); // sign-ins waiting for their code
  const slot = (name) => join(slotsDir, `${name}.json`);
  const meta = (name) => join(slotsDir, `${name}.meta`);
  const currentFile = join(slotsDir, '.current');
  const seenFile = join(slotsDir, '.current-seen'); // the account the live .claude.json named when the desk last switched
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
  // Keeps the copy a guess replaces. Beyond five per account the oldest copies go, but only one whose tokens
  // another history copy also holds: slots and the live file are rewritten in place, so they do not count, and
  // the only copy of some tokens is never dropped. Until the desk can tell whose tokens are live, history of
  // tokens seen nowhere else grows; it is small, owner-only, and kept so nothing is lost.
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
        writeFileSync(meta(p.name), JSON.stringify({ ids: accountIds(join(p.dir, '.claude.json')), email: maskEmail(who.emailAddress), plan: who.planDisplayName ?? null, addedAt: new Date().toISOString() }), { mode: 0o600 });
        return summary(p.name);
      } finally { drop(id); }
    },

    cancelLogin: drop,

    // Make an account the one new Claude sessions use. Running sessions keep theirs until restarted.
    use(name) {
      check(name); if (!existsSync(slot(name))) fail('no_account', `no saved account ${name}`);
      if (!hasTokens(slot(name))) fail('no_account', `${name} holds no usable sign-in; it is kept only so nothing is lost`);
      // Before the live sign-in is replaced, file it under the account it belongs to:
      // 1. the saved account with the same tokens;
      // 2. after a sign-in by hand (.claude.json names another account than at the last switch), the saved account
      //    it names (by account id or email), else a new before-desk slot, like a file the desk cannot read;
      // 3. otherwise the current account: tokens refresh, and .claude.json, never rewritten on a switch, may still
      //    name the account before. A repeat hand sign-in looks the same, so 2 and 3 keep the copy they replace.
      if (existsSync(liveFile)) {
        const live = hasTokens(liveFile) ? readJson(liveFile).claudeAiOauth : null;
        const liveIds = live ? accountIds(liveAccountFile) : [];
        let home;
        if (live) {
          const same = (c) => Boolean(c) && (c.accessToken === live.accessToken || (Boolean(live.refreshToken) && c.refreshToken === live.refreshToken));
          const ids = (n) => readJson(meta(n))?.ids ?? [];
          const saved = readdirSync(slotsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
          const seen = existsSync(seenFile) ? readFileSync(seenFile, 'utf8').trim() : null;
          const byHand = liveIds.length > 0 && seen !== null && liveIds.join(',') !== seen; // no record yet (first switch after an upgrade): not by hand
          const byTokens = saved.find((n) => same(readJson(slot(n))?.claudeAiOauth));
          home = byTokens ?? (byHand ? saved.find((n) => ids(n).some((i) => liveIds.includes(i))) : current());
          if (home && !byTokens) keepHistory(home);
        }
        if (!home) {
          home = `before-desk-${when()}`; const who = readJson(liveAccountFile)?.oauthAccount ?? {};
          writeFileSync(meta(home), JSON.stringify({ ids: liveIds, email: live ? maskEmail(who.emailAddress) : null, plan: live ? who.planDisplayName ?? null : null, addedAt: new Date().toISOString() }), { mode: 0o600 });
        }
        putSecret(liveFile, slot(home));
      }
      mkdirSync(dirname(liveFile), { recursive: true }); putSecret(slot(name), liveFile);
      writeFileSync(currentFile, name + '\n'); writeFileSync(seenFile, accountIds(liveAccountFile).join(',') + '\n');
      return summary(name);
    },
  };
}
