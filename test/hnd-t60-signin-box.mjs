// Made-up box for HND-T60..T66 (T-0247 part 4): a temp accounts folder, a profile server on 127.0.0.1, made-up sign-ins.
// No real credentials file, no real claude, no Anthropic. A token tok-<name>[-more][-u<id>] belongs to <name>@example.com.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAccounts } from '../src/accounts.mjs';

export const SECRET = /tok-|ref-|[\w.+-]+@example\.com/;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const HOUR = 3_600_000;
const MODULE = new URL('../src/accounts.mjs', import.meta.url).href;

export async function profileServer(t) {
  const asked = []; let gate = null; const waiting = [];
  const answer = (tok, res) => {
    if (tok.startsWith('tok-down')) { res.writeHead(500); return res.end('{}'); }
    const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1]; const id = /-u([a-z0-9]+)$/.exec(tok)?.[1] ?? who;
    if (!who) { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ account: { uuid: `uuid-${id}`, email: `${who}@example.com` } }));
  };
  const server = createServer((req, res) => {
    const tok = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; asked.push(tok);
    if (gate) waiting.push(() => answer(tok, res)); else answer(tok, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { asked, url: `http://127.0.0.1:${server.address().port}/api/oauth/profile`,
    hold() { gate = true; }, letGo() { gate = null; for (const f of waiting.splice(0)) f(); } };
}

export const cred = (tok, more = {}) => JSON.stringify({ claudeAiOauth: { accessToken: tok, refreshToken: `ref-${tok}`, expiresAt: Date.now() + HOUR, subscriptionType: 'max', ...more } });
export const bytes = (file) => { try { return readFileSync(file, 'latin1'); } catch { return null; } };
export const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
export const tokenIn = (file) => json(file)?.claudeAiOauth?.accessToken ?? null;

// Stands in for the sign-in command: the code "<name>" signs in as that name, "<name>/<id>" with that account id, "<name>/none" names no account.
const LOGIN = `printf 'open https://claude.example/oauth?state=abc\\n'
read code; who=\${code%%/*}; id=\${code#*/}
printf '{"claudeAiOauth":{"accessToken":"tok-%s-new","refreshToken":"ref-%s-new","expiresAt":1900000000000,"subscriptionType":"max"}}' "$who" "$who" > "$CLAUDE_CONFIG_DIR/.credentials.json"
if [ "$id" = none ]; then printf '{}' > "$CLAUDE_CONFIG_DIR/.claude.json"
else printf '{"oauthAccount":{"accountUuid":"uuid-%s","emailAddress":"%s@example.com","planDisplayName":"Max 20x"}}' "$id" "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"; fi
`;

// A box with the accounts a and b saved with their ids, a live and current.
export async function box(t, { more = {} } = {}) {
  const profile = await profileServer(t);
  const dir = mkdtempSync(join(tmpdir(), 'hnd-signin-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const slots = join(dir, 'slots'); const live = join(dir, 'live.credentials.json'); const login = join(dir, 'login.sh'); writeFileSync(login, LOGIN); chmodSync(login, 0o700);
  const options = { slotsDir: slots, liveFile: live, loginCommand: ['sh', login], profileUrl: profile.url, profileTimeoutMs: 5000, ...more };
  const open = (extra = {}) => openAccounts({ ...options, ...extra });
  const acc = open();
  const signIn = async (name, code = `${name}/${name}`) => { const { id } = await acc.startLogin(name); return acc.finishLogin(id, code); };
  const e = { dir, slots, live, profile, options, open, acc, signIn,
    slot: (n) => join(slots, `${n}.json`), meta: (n) => json(join(slots, `${n}.meta`)),
    current: () => (existsSync(join(slots, '.current')) ? readFileSync(join(slots, '.current'), 'utf8').trim() : null),
    lock: join(slots, '.switch.lock'),
    names: () => readdirSync(slots).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(),
    history: (n) => readdirSync(slots).filter((f) => f.startsWith(`${n}.json.prev-`)),
    litter: () => readdirSync(slots).concat(readdirSync(dir)).filter((f) => f.startsWith('.tmp-') || f.includes('.lock')),
    all: () => JSON.stringify(readdirSync(slots).filter((f) => !f.includes('.lock')).sort().map((f) => [f, bytes(join(slots, f))])),
    everything: () => bytes(live) + e.all(),
    putLive: (text) => writeFileSync(live, text, { mode: 0o600 }) };
  await signIn('a'); await signIn('b'); await acc.use('a'); profile.asked.length = 0;
  return e;
}

// The saved copy ended long ago, so an unconfirmed live sign-in is the fresher one (review fix 2: a fresher slot is never replaced).
export const aged = (e, name = 'a') => { const o = json(e.slot(name)); o.claudeAiOauth.expiresAt = 0; writeFileSync(e.slot(name), JSON.stringify(o)); };

// A refusal may be thrown or answered; both are read as { refused, code, answer, error }.
export async function outcome(work) {
  try { const answer = await work(); return { refused: answer?.slot == null && answer?.code != null, code: answer?.code ?? null, answer, error: null }; }
  catch (error) { if (error?.name === 'TypeError' || !error?.code) throw error; return { refused: true, code: error.code, answer: null, error }; }
}
export const words = (o) => JSON.stringify(o.answer) + (o.error ? [o.error.message, o.error.reason, o.error.stack, JSON.stringify(o.error), String(o.error.cause)].join(' ') : '');

// Another process on the same folder. `body` is the text of an async function (acc, tell). dieAtRename: kill -9 just before the n-th rename.
export function other(t, e, body, { dieAtRename = 0, dieBefore = '', options = {} } = {}) {
  const text = `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const real = fs.renameSync; let n = 0; const at = ${dieAtRename}; const before = ${JSON.stringify(dieBefore)};
fs.renameSync = (from, to) => { n += 1; if (n === at || (before && String(to).endsWith(before))) process.kill(process.pid, 'SIGKILL'); return real(from, to); }; syncBuiltinESMExports();
const { openAccounts } = await import(${JSON.stringify(MODULE)});
const acc = openAccounts(${JSON.stringify({ ...e.options, ...options })}); const tell = (x) => process.stdout.write(JSON.stringify(x) + '\\n');
try { await (async () => { ${body} })(); tell({ done: true, renames: n }); } catch (err) { tell({ failed: err.code ?? String(err), message: err.message, renames: n }); }`;
  const child = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', text], { env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_'))), stdio: ['ignore', 'pipe', 'pipe'] }); // never the places of a live desk
  t.after(() => { try { child.kill('SIGKILL'); } catch {} });
  const p = { child, out: '', err: '' }; child.stdout.on('data', (d) => { p.out += d; }); child.stderr.on('data', (d) => { p.err += d; });
  p.end = new Promise((r) => child.on('close', (status, signal) => r({ status, signal, lines: p.out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), text: p.out + p.err })));
  return p;
}
export async function until(what, test, ms = 60_000) { const end = Date.now() + ms; while (!test()) { if (Date.now() > end) throw new Error(`not in time: ${what}`); await sleep(25); } }
