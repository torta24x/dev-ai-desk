// "Test" of a connector (T-0425): one look for each kind, 25 s in all. It writes nothing, fetches no git and clones nothing.
// why is a word of a closed list and fix is a fixed sentence: no text of a child, of GitHub or of a web server is ever in an answer.
import { accessSync, constants, lstatSync, statSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname } from 'node:path';
import { SHA, childEnv, sshAllowed, sshArgs } from './branch-read.mjs';
import { runWithToken, tildeOf, unsafeFolder } from './connectors.mjs';

const SEC = 1000, ALL_MS = 25 * SEC, WEB_MS = 10 * SEC;
const FIX = { 'no ssh': 'Install OpenSSH on the desk machine', 'no git': 'Install git on the desk machine', 'no gh': 'Install the GitHub program gh on the desk machine', timeout: 'Check the host and the port, then test again',
  'key refused or it needs a passphrase': 'Check the user and the key file; a key with a passphrase is not supported', 'no commit in that file': 'The file must hold one full commit id (40 signs)',
  'no folder': 'Check the path of the folder', 'not a git folder': 'Give the top folder of a git checkout', 'no such branch: dev': 'See the names with: git branch -a', 'no such branch: main': 'See the names with: git branch -a',
  'not cloned': 'clone it, then give the folder', 'signed out': 'Run gh auth login in a terminal, or set a token here', 'wrong account': 'gh is signed in as somebody else: give the gh folder of this login', limit: 'GitHub asked for a pause: test again later',
  'no sign-in yet': 'Open Accounts, Add account', 'accounts folder cannot be made': 'Check the path and the rights of the folder above it', 'not https': 'Give an address that starts with https://', 'no answer': 'Check that the address answers from the desk machine',
  'port missing': 'Edit it and give the port of the public listener, another one than the desk uses, then start the desk again', "port is the desk's own": 'Give the public listener another port, then start the desk again',
  certificate: 'Renew the certificate of that address', 'not set': 'Set the webhook address first', 'must be entered again': 'Set the secret again', refused: 'Check the webhook address at its service', failed: 'Try the same in a terminal on the desk machine' };
export const WHYS = Object.freeze(['works', 'unsafe_folder', 'host key not known', ...Object.keys(FIX)]);

const bad = (why, fix = FIX[why]) => ({ ok: false, why, fix }), works = (more = {}) => ({ ok: true, why: 'works', fix: null, ...more });
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const slow = (e) => e?.killed || e?.code === 'ETIMEDOUT' || e?.signal === 'SIGKILL';
const textOf = (out) => (typeof out === 'string' ? out : String(out?.stdout ?? out ?? '')).trim();

// A literal address of this machine or of a private net, or a name that means this machine: the desk is no way into a LAN.
export function isPrivateHost(host) {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, ''); if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (isIP(h) === 4) { const [a, b] = h.split('.').map(Number); return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  return isIP(h) === 6 && (h === '::' || h === '::1' || /^::(?:ffff:)?[0-9a-f.]+(?::[0-9a-f]+)?$/.test(h) || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h) || /^64:ff9b:/.test(h));
}
// One POST to the webhook. The address is a secret: no error of it leaves, and a redirect is not followed.
export async function postHook(url, text, { fetch = globalThis.fetch, ms = WEB_MS } = {}) {
  let u; try { u = new URL(url); } catch { return bad('not https'); } if (u.protocol !== 'https:') return bad('not https'); if (isPrivateHost(u.hostname)) return bad('refused', 'Give a public address, not one of this machine or its network');
  try { const r = await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(ms) }); r.body?.cancel?.()?.catch?.(() => {}); return r.status >= 200 && r.status < 300 ? works() : bad('refused'); }
  catch { return bad('no answer'); }
}

// What gh said, as a word. Only for a run without the token: a run with it says nothing (runWithToken).
function ghWhy(e) {
  if (e?.code === 'ENOENT') return 'no gh'; if (slow(e)) return 'timeout'; const all = String(e?.stderr ?? '');
  if (/rate.?limit|RATE_LIMITED|abuse detection|submitted too quickly/i.test(all)) return 'limit'; return e?.code === 4 || /gh auth login|not logged in|HTTP 401|Bad credentials/i.test(all) ? 'signed out' : 'failed';
}

const KIND = {
  async server(c, { run, left, env, home }) {
    const to = { host: c.host, user: c.user ?? null, port: c.port ?? null, keyPath: tildeOf(c.keyPath ?? null, home) }; if (!sshAllowed(to.host, c.deployFile ?? '/x', to)) return bad('failed');
    const ask = (command) => run('ssh', sshArgs(to, command), { cwd: '/', env, timeoutMs: Math.min(20 * SEC, left()), maxBytes: 64 * 1024 });
    try { await ask(['true']); if (!c.deployFile) return works(); }
    catch (e) {
      const said = String(e?.stderr ?? ''); if (e?.code === 'ENOENT') return bad('no ssh'); if (slow(e) || /timed out/i.test(said)) return bad('timeout');
      if (/Host key verification failed/i.test(said)) return bad('host key not known', `Run once in a terminal: ssh ${to.port ? `-p ${to.port} ` : ''}${to.user ? `${to.user}@` : ''}${to.host}`);
      return /Permission denied/i.test(said) ? bad('key refused or it needs a passphrase') : bad('failed');
    }
    try { return SHA.test(textOf(await ask(['cat', c.deployFile]))) ? works() : bad('no commit in that file'); } catch (e) { return slow(e) ? bad('timeout') : bad('no commit in that file'); }
  },
  async repo(c, { run, left, env, home }) {
    if (c.path == null) return bad('not cloned'); const dir = tildeOf(c.path, home); if (!isDir(dir)) return bad('no folder');
    const git = async (args) => run('git', args, { cwd: dir, env, timeoutMs: Math.min(10 * SEC, left()), maxBytes: 64 * 1024 }), word = (e, other) => (e?.code === 'ENOENT' ? bad('no git') : slow(e) ? bad('timeout') : bad(other));
    try { if (textOf(await git(['rev-parse', '--is-inside-work-tree'])) !== 'true') return bad('not a git folder'); } catch (e) { return word(e, 'not a git folder'); }
    for (const k of ['dev', 'main']) if (c[k] != null) { try { if (!textOf(await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${c[k]}^{commit}`]))) return bad(`no such branch: ${k}`); } catch (e) { return word(e, `no such branch: ${k}`); } }
    return works();
  },
  async github(c, { run, left, env, home, secrets, gh }) {
    const args = ['api', 'user', '--jq', '.login'], opts = (more = {}) => ({ cwd: isDir(home) ? home : '/', env: { ...env, ...more }, timeoutMs: left(), maxBytes: 64 * 1024 }), same = (out) => textOf(out).toLowerCase() === c.login.toLowerCase();
    try { return same(await run(gh, args, opts(c.configDir ? { GH_CONFIG_DIR: tildeOf(c.configDir, home) } : {}))) ? works() : bad('wrong account'); }
    catch (e) {
      const why = ghWhy(e), state = c.configDir ? 'not set' : secrets?.state(c.id, 'token') ?? 'not set'; if (why !== 'signed out' || state === 'not set') return bad(why); if (state === 'again') return bad('must be entered again');
      try { return same(await runWithToken(run, secrets, { id: c.id, field: 'token' }, gh, args, opts())) ? works({ usesToken: true }) : bad('wrong account', 'The token belongs to another login'); }
      catch (x) { return slow(x) ? bad('timeout') : bad('failed', 'Check the token at GitHub, set it again, then test again'); }
    }
  },
  async claude(c, { home }) {
    const dir = tildeOf(c.configDir, home), may = (p, how) => { try { accessSync(p, how); return true; } catch { return false; } }; if (!isDir(dir) || !may(dir, constants.R_OK | constants.X_OK)) return bad('no folder');
    try { if (!lstatSync(`${dir}/.credentials.json`).isFile()) return bad('no sign-in yet'); } catch { return bad('no sign-in yet'); } // only looked at, never read
    if (c.accountsDir) { const all = tildeOf(c.accountsDir, home); if (!isDir(all) && !(isDir(dirname(all)) && may(dirname(all), constants.W_OK | constants.X_OK))) return bad('accounts folder cannot be made'); } return works();
  },
  async public(c, { fetch, config, deskPort }) {
    if (!/^https:\/\//i.test(c.url)) return bad('not https');
    const port = config?.public?.port ?? c.port ?? null; if (port === null) return bad('port missing'); // as overlay(): the one of config.json wins; with none there is no public listener
    if (deskPort !== null && Number(port) === deskPort) return bad("port is the desk's own");
    try { const r = await fetch(`${c.url.replace(/\/+$/, '')}/login`, { redirect: 'manual', signal: AbortSignal.timeout(WEB_MS) }); r.body?.cancel?.()?.catch?.(() => {}); return [200, 302, 401, 403].includes(r.status) ? works() : bad('no answer'); }
    catch (e) { return /CERT|SELF_SIGNED|SSL|TLS|UNABLE_TO_/i.test(String(e?.cause?.code ?? e?.code ?? '')) ? bad('certificate') : bad('no answer'); }
  },
  async notify(c, { fetch, secrets }) {
    const state = secrets?.state(c.id, 'url') ?? 'not set'; if (state !== 'set') return bad(state === 'again' ? 'must be entered again' : 'not set');
    return secrets.withSecret(c.id, 'url', (url) => postHook(url, 'Dev Desk: test message', { fetch }));
  },
};

// c: a connector of the store, without its secrets. -> { ok, why, fix, ms, usesToken? }
export async function testConnector(c, { run, fetch = globalThis.fetch, secrets = null, home = process.env.HOME ?? '', env = process.env, gh = 'gh', now = Date.now, allMs = ALL_MS, config = null, deskPort = null }) { // config = config.json as it was read
  const from = now(), t0 = performance.now(), left = () => Math.max(1, Math.round(allMs - (performance.now() - t0))); let timer, r;
  const unsafe = unsafeFolder(c, home);
  if (unsafe) r = bad('unsafe_folder', `chmod go-w ${unsafe}`);
  else try { r = await Promise.race([KIND[c.kind](c, { run, fetch, secrets, home, gh, left, config, deskPort, env: childEnv(env, home) }), new Promise((done) => { timer = setTimeout(() => done(bad('timeout')), allMs); })]); } catch { r = bad('failed'); } finally { clearTimeout(timer); }
  return { ...r, ms: Math.max(0, now() - from) };
}
