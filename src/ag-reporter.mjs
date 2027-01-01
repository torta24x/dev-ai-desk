// Δ 2026-12-19 (T-0143): the reporter of a machine that the desk cannot reach. Runs on that machine (Windows too), reads its Claude transcripts with the
// board's own parser (snapshot() from mac-reporter.mjs, bundled into dist/ag-reporter.mjs: one Node file, no install), and
// POSTs a short snapshot to the desk's inbox door (src/inbox-api.mjs) over HTTPS with its own bearer token. No ssh.
// Sent per agent (the 12-03 Mac rule): ids, project folder name, model, title and first ask line (100 chars, masked), state
// and times. Never sent: whole prompts, results, tool calls, files, tokens, system numbers. Windows home folders become ~.
// --project limits the send to one folder, so no other work on that machine leaves it.
// The token comes from the AG_REPORTER_TOKEN env var or --token-file, never a command argument, and is never printed.
// Run: node ag-reporter.mjs --url https://<desk> --machine <name> --project "D:\My Project" [--once] [--print]
//      [--every 30] [--days 1] [--projects <claude projects folder>] [--token-file <file>] [--hash]
// 2027-01-01 (T-0425): the name comes from --machine, else the DESK_REPORT_MACHINE env var, else OLD_NAME.
import { readFileSync, realpathSync } from 'node:fs';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { snapshot } from './mac-reporter.mjs';
import { NO_INBOX_TOKEN, siteOf } from './connectors-contract.mjs';

const VALUE = new Set(['url', 'machine', 'project', 'projects', 'every', 'days', 'token-file']);
const FLAG = new Set(['print', 'once', 'hash']);
const MACHINE = /^[a-z0-9-]{1,20}$/, TOKEN = /^[\x21-\x7e]{16,512}$/;
const DAY = 86_400_000;
// What every copy installed before T-0425 sends when its start line has no --machine: the desk keeps the token hash under this name.
const OLD_NAME = 'ag-server';
const nameOf = (o, env) => o.machine ?? (env.DESK_REPORT_MACHINE || OLD_NAME);
const say = (s) => console.error(`ag reporter: ${s}`);

// Arguments in, options out. An error names the option only, never a value (a token pasted by mistake stays unprinted).
export function readArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (/^--token(?!-file)/.test(a)) throw new Error('the token is never a command argument: set the AG_REPORTER_TOKEN env var or use --token-file <file>');
    if (!a.startsWith('--')) throw new Error('unknown argument (value not shown)');
    const k = a.slice(2);
    if (FLAG.has(k)) o[k] = true;
    else if (VALUE.has(k)) { if (i + 1 >= argv.length) throw new Error(`--${k} needs a value`); o[k] = argv[++i]; }
    else throw new Error('unknown option (name not shown); see the Run line at the top of this file');
  }
  return o;
}

export function readToken(o, env = process.env) {
  let t = env.AG_REPORTER_TOKEN;
  if (!t && o['token-file']) { try { t = readFileSync(o['token-file'], 'utf8'); } catch (e) { throw new Error(`cannot read --token-file (${e.code ?? 'error'})`); } }
  t = String(t ?? '').trim();
  if (!t) throw new Error('no token: set the AG_REPORTER_TOKEN env var or use --token-file <file>');
  if (!TOKEN.test(t)) throw new Error('the token must be 16 to 512 printable characters with no spaces');
  return t;
}

// A folder path matches that folder and every folder under it; a bare name matches a folder of that name. Any case, either slash.
const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
export function projectMatcher(project) {
  const want = norm(project ?? '').trim();
  if (!want) throw new Error('--project is required: the folder to send, for example "D:\\My Project"');
  const isPath = /[\\/]/.test(project);
  return (a) => {
    if (typeof a.cwd !== 'string' || !a.cwd) return false;
    const c = norm(a.cwd);
    return isPath ? c === want || c.startsWith(want + '/') : c.split('/').pop() === want;
  };
}

// HTTPS, or plain HTTP only to this machine or a private LAN IP address: the token never crosses the internet in the clear.
// The test is on real IP addresses only, so a name such as 10.evil.example.com is not taken for a LAN address.
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const lanHost = (h) => { const x = h.replace(/^\[|\]$/g, ''); return h === 'localhost' || x === '::1' || (isIP(x) === 4 && PRIVATE.test(x)); };
export function inboxUrl(url, machine) {
  let u; try { u = new URL(url); } catch { throw new Error('--url is not a URL, for example https://desk.example.com'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && lanHost(u.hostname))) throw new Error('--url must be https (plain http only to a LAN address)');
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}/api/inbox/${machine}`;
}

export async function report(o, { env = process.env, fetchImpl = fetch } = {}) {
  const machine = nameOf(o, env);
  if (!MACHINE.test(machine) || NO_INBOX_TOKEN.includes(machine)) throw new Error('--machine must be a-z, 0-9, - (max 20) and not a name that the desk keeps for itself');
  const keep = projectMatcher(o.project);
  const projectsDir = o.projects ?? (env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, 'projects') : siteOf({}, { home: homedir() }).projectsDir);
  const sinceMs = Math.max(1, Number(o.days ?? 1) || 1) * DAY;
  const s = await snapshot(projectsDir, { machine, sinceMs, keep, withPrompt: false, maxBytes: 0 });
  const body = JSON.stringify({ machine, at: s.at, agents: s.agents });
  if (o.print) return { print: body };
  const target = inboxUrl(o.url ?? '', machine); const token = readToken(o, env);
  const res = await fetchImpl(target, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body, redirect: 'error', signal: AbortSignal.timeout(20_000) }); // a redirect never carries the token on
  if (res.status !== 204) throw new Error(`the desk answered ${res.status}`);
  return { sent: s.agents.length };
}

async function main(argv) {
  const o = readArgs(argv);
  if (o.hash) { process.stdout.write(createHash('sha256').update(readToken(o)).digest('hex') + '\n'); return; }
  projectMatcher(o.project); // refuse before any read
  if (o.print) { process.stdout.write(JSON.stringify(JSON.parse((await report(o)).print), null, 1) + '\n'); return; }
  inboxUrl(o.url ?? '', nameOf(o, process.env)); readToken(o); // refuse at start, not on the first send
  if (o.once) { const r = await report(o); say(`sent ${r.sent} agents`); return; }
  const every = Math.max(10, Number(o.every ?? 30) || 30) * 1000;
  let last; // log only when the result changes
  for (;;) {
    let line; try { line = `sending ${(await report(o)).sent} agents`; } catch (e) { line = `send failed: ${e.message}`; }
    const key = line.replace(/\d+ agents/, 'n agents'); if (key !== last) say(line); last = key;
    await new Promise((r) => setTimeout(r, every));
  }
}

// Run as a file, also through a link, junction or subst drive: compare real paths.
const realArg = () => { try { return pathToFileURL(realpathSync.native(process.argv[1])).href; } catch { return null; } };
if (process.argv[1] && (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url === realArg()))
  main(process.argv.slice(2)).catch((e) => { say(e.message); process.exitCode = 1; });
