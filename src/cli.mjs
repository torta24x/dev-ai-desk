#!/usr/bin/env node
// desk: the manager agent's hands. Talks to the running Dev Desk over HTTP, prints JSON.
//   desk board [status]                     tickets, optionally one column
//   desk show T-0001                        one ticket with history and claims
//   desk similar "<the ask in words>"       earlier tickets that may be the same ask
//   desk new '<json>'                       file a ticket (version, category, feature, name, ownerWords ...)
//   desk set T-0001 '<json>'                change fields (prompt, agent, model, branch, fields: {...})
//                                           desk set T-0001 -  reads the JSON from stdin (a sheet write or a run write: no quoting trouble)
//   desk move T-0001 <status> [T-original]  move a column; a repeat names its original
//   desk close T-0001                       close an answered junior issue (owner only); desk reopen T-0001 undoes it
//   desk decide                             tickets that wait on an owner, each with its decision page
//   desk decide T-0001 <url> [question]     the page where the owner decides; desk decide T-0001 -  takes it away
//   desk claim T-0001 <path> [path ...]     claim the files this ticket will edit
//   desk autofill T-0001 '<json>'           fill a prompt-only ticket's empty fields (version, category, feature,
//                                           repo, name, priority, taskType), marked auto; owner-set fields are refused
//   desk prompts                            threads waiting for your answer (from the desk page)
//   desk prompt P-0001                      one thread with every message (marks queued ones as read)
//   desk reply P-0001 <text ...>            answer in the thread; `desk reply P-0001 -` reads the text from stdin
//   desk connector list                     what this desk is connected to (owner only)
//   desk connector add '<json>'             add one; with an "id" in it, change that one
//   desk connector test <id>                one look at it; desk connector remove <id> takes it out, with its secret
//   desk connector import <file> [--dry-run]   desk-connectors.json; a dry run saves nothing and asks for no passcode
//                                           each change asks for your desk passcode, hidden; piped input = its first line. A secret is set on the page only
//   desk time                               your own time of today: each group, used and limit, and what is not seen
//   desk time answer T-0001 [iso time]      one answered question counts as a moment (no time = now); never its text
//   desk time page T-0001 5996012:7 ...     time on one of our own pages: 5 minute slots (number = epoch ms / 300000) and 1 to 10 beats of 30 s; never text
// DESK_USER says who you are (must be on the user list). DESK_URL defaults to http://127.0.0.1:4780.
// A desk with sign-in on wants a token as well: DESK_TOKEN_FILE, or <DESK_USER> in DESK_TOKEN_DIR
// (~/.config/dev-desk/tokens). `desk-signin token <name>` makes it. No token file = the call goes out without one.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const BASE = process.env.DESK_URL ?? 'http://127.0.0.1:4780';
const USER = process.env.DESK_USER ?? '';
const [cmd, ...a] = process.argv.slice(2);

// Delta 2026-12-25 (T-0269): the token goes to a desk on this machine only, never to another address.
const LOCAL = (() => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(BASE).hostname); } catch { return false; } })();
const tokenIn = (file) => { try { return /^dsk_[A-Za-z0-9_-]{43}$/.exec(readFileSync(file(), 'utf8').trim())?.[0]; } catch { return undefined; } };
function bearer() {
  if (!LOCAL) return {};
  const { DESK_TOKEN_FILE, DESK_TOKEN_DIR } = process.env;
  const token = (DESK_TOKEN_FILE && tokenIn(() => DESK_TOKEN_FILE))
    || (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(USER) && tokenIn(() => join(DESK_TOKEN_DIR || join(homedir(), '.config', 'dev-desk', 'tokens'), USER)));
  return token ? { authorization: `Bearer ${token}` } : {};
}
// A token is for an agent only, so the way in depends on the name. The board config is looked for after a refusal, not before.
function advice() {
  if (!USER) return 'no valid token: DESK_USER is not set';
  const { DESK_CONFIG, DESK_HOME } = process.env; let c = {};
  try { c = JSON.parse(readFileSync(DESK_CONFIG ?? join(DESK_HOME ?? join(dirname(fileURLToPath(import.meta.url)), '..'), 'config.json'), 'utf8')) ?? {}; } catch { /* not here: the token is the usual case */ }
  const on = (list) => Array.isArray(list) && list.includes(USER);
  if (on(c.owners) || (on(c.users) && !on(c.agents))) return `no valid token for ${USER}: ${USER} is a person: sign in at ${BASE}/login`;
  return `no valid token for ${USER}: run desk-signin token ${USER}`;
}

// Every reply is JSON. A refusal, a desk that is down or an odd reply is printed as {error, message} and exits 1.
const refuse = (out) => { console.log(JSON.stringify(out, null, 1)); process.exit(1); };
async function ask(method, path, body) {
  let res; try { res = await fetch(BASE + path, { method, redirect: 'error', headers: { 'content-type': 'application/json', 'x-desk-user': USER, ...bearer() }, body: body && JSON.stringify(body) }); }
  catch (e) { if (/redirect/.test(e.cause?.message ?? '')) refuse({ error: 'bad_reply', message: `${BASE} answered with a redirect` });
    refuse({ error: 'desk_down', message: `cannot reach ${BASE}: ${e.cause?.code ?? e.message}` }); }
  let out; try { out = await res.json(); } catch { refuse({ error: 'bad_reply', message: `${BASE} answered ${res.status} with something that is not JSON` }); }
  if (LOCAL && res.status === 401 && ['not_signed_in', 'bad_token'].includes(out?.error)) refuse({ error: out.error, message: advice() });
  if (!res.ok) refuse(out);
  return out;
}
async function call(method, path, body) { const out = await ask(method, path, body); console.log(JSON.stringify(out, null, 1)); return out; }
const json = (s) => { try { return JSON.parse(s); } catch { console.error('not JSON: ' + s); process.exit(2); } };

// 2027-01-01 (T-0425): the desk passcode: typed hidden, or the first line of stdin when that is no terminal. Never an argument, never a name in the environment.
async function askPasscode() {
  const tty = process.stdin.isTTY === true, rl = createInterface({ input: process.stdin, output: process.stderr, terminal: tty });
  if (tty) rl._writeToOutput = () => {}; // typed signs are not shown
  if (tty) process.stderr.write('Desk passcode: ');
  const line = await new Promise((done) => { rl.once('line', done); rl.once('close', () => done(null)); }); rl.close(); process.stdin.unref?.(); if (tty) process.stderr.write('\n');
  if (!line) refuse({ error: 'bad_passcode', message: 'no passcode was given' }); return line;
}
const quietJson = (s) => { try { const v = JSON.parse(s); if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* below */ } console.error('not a JSON object'); return process.exit(2); }; // the text is not said again: it can hold what does not belong there
// An owner's routes, unlike the other calls of this command: an agent is refused by the desk.
const CONNECTOR = {
  list: ['GET', '/api/connectors'],
  add: ['POST', '/api/connectors'],
  test: ['POST', '/api/connectors/test'],
  remove: ['POST', '/api/connectors/remove'],
  import: ['POST', '/api/connectors/import'],
};
async function connector([verb, ...rest]) {
  if (verb === 'set-secret') { console.log(JSON.stringify({ error: 'page_only', message: `A secret is set on the page only: ${BASE}/settings/connectors` }, null, 1)); process.exit(2); }
  const dry = verb === 'import' && rest.includes('--dry-run'), args = dry ? rest.filter((x) => x !== '--dry-run') : rest;
  if (!Object.hasOwn(CONNECTOR, verb ?? '') || args.length !== (verb === 'list' ? 0 : 1)) refuse({ error: 'bad_arguments', message: "usage: desk connector list | add '<json>' | test <id> | remove <id> | import <file> [--dry-run]. The passcode is asked, it is never an argument" });
  const send = (body) => call(...CONNECTOR[verb], body);
  if (verb === 'list') return send(); if (verb === 'test') return send({ id: args[0] });
  if (verb === 'remove') return send({ id: args[0], passcode: await askPasscode() });
  if (verb === 'add') { const given = quietJson(args[0]); return send({ connector: given, passcode: await askPasscode() }); }
  let text; try { text = readFileSync(args[0], 'utf8'); } catch (e) { refuse({ error: 'no_file', message: `the file cannot be read (${e.code ?? 'error'})` }); }
  const file = quietJson(text); return send(dry ? { file, dryRun: true } : { file, passcode: await askPasscode() });
}

switch (cmd) {
  case 'board': { const b = await ask('GET', '/api/board');
    console.log(JSON.stringify(b.tickets.filter((t) => !a[0] || t.status === a[0]).map((t) => ({ key: t.key, status: t.status, name: t.name, feature: t.feature, agent: t.agent, blocker: t.fields.blocker?.what })), null, 1)); break; }
  case 'show': await call('GET', `/api/tickets/${a[0]}`); break;
  case 'similar': await call('GET', '/api/similar?q=' + encodeURIComponent(a.join(' '))); break;
  case 'new': await call('POST', '/api/tickets', json(a[0])); break;
  case 'set': { let body = a[1]; if (body === '-') { body = ''; for await (const c of process.stdin) body += c; } // Delta 2026-12-29 (T-0391)
    await call('PATCH', `/api/tickets/${a[0]}`, json(body)); break; }
  case 'autofill': await call('POST', `/api/tickets/${a[0]}/autofill`, json(a[1])); break;
  case 'move': await call('POST', `/api/tickets/${a[0]}/move`, { to: a[1], duplicateOf: a[2] }); break;
  case 'close': case 'reopen': // Δ 2026-12-29 (T-0393): the close door, owner only; the store decides
    await call('POST', `/api/tickets/${a[0]}/move`, { to: cmd === 'close' ? 'done' : 'inbox', door: cmd }); break;
  case 'claim': if (a.length < 2) { console.error('usage: desk claim T-n <path> [path ...]'); process.exit(2); }
    await call('POST', `/api/tickets/${a[0]}/claim`, { paths: a.slice(1) }); break;
  case 'prompts': { const l = await ask('GET', '/api/prompts'); console.log(JSON.stringify(l.threads.filter((t) => t.waiting), null, 1)); break; } // Δ 2026-12-13 (T-0128)
  case 'prompt': if (!/^P-\d{4,}$/.test(a[0] ?? '')) { console.error('usage: desk prompt P-n'); process.exit(2); }
    await call('GET', `/api/prompts/${a[0]}`); break;
  case 'reply': { if (!/^P-\d{4,}$/.test(a[0] ?? '') || a.length < 2) { console.error('usage: desk reply P-n <text ...> | desk reply P-n -'); process.exit(2); }
    let text = a.slice(1).join(' '); if (a.length === 2 && a[1] === '-') { text = ''; for await (const c of process.stdin) text += c; }
    await call('POST', `/api/prompts/${a[0]}/reply`, { text }); break; }
  case 'time': // T-0429
    if (!a.length) { const v = await ask('GET', '/api/my-time'), h = (ms) => `${Math.floor(ms / 3600000)}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}`;
      console.log(JSON.stringify({ day: v.day, total: h(v.totalMs), groups: v.groups.map((g) => ({ name: g.name, used: h(g.usedMs), limit: g.limitMin ? h(g.limitMin * 60000) : null, state: g.state })), other: h(v.other.usedMs), notSeen: v.notSeen }, null, 1)); break; }
    if (a[0] === 'page' && /^T-\d{1,9}$/.test(a[1] ?? '') && a.length >= 3 && a.length <= 290 && a.slice(2).every((p) => /^\d{1,12}:(?:[1-9]|10)$/.test(p))) {
      await call('POST', '/api/my-time/slots', { ticket: a[1], slots: a.slice(2).map((p) => p.split(':').map(Number)) }); break; }
    if (a[0] !== 'answer' || !/^T-\d{1,9}$/.test(a[1] ?? '') || a.length > 3 || (a[2] !== undefined && (!/^\d{4}-\d\d-\d\dT\S*(?:Z|[+-]\d\d:?\d\d)$/.test(a[2]) || Number.isNaN(Date.parse(a[2]))))) { console.error('usage: desk time | desk time answer T-n [iso time with its zone] | desk time page T-n <slot>:<beats> ...'); process.exit(2); }
    await call('POST', '/api/my-time/moment', { at: a[2] ?? new Date().toISOString(), kind: 'answer', ticket: a[1] }); break;
  case 'decide': { const [key, url, ...words] = a, num = (k) => Number(k.slice(2));
    if (!a.length) { const b = await ask('GET', '/api/board'), by = new Map(b.tickets.map((t) => [t.key, t]));
      console.log(JSON.stringify(Object.entries(b.decisions ?? {}).sort(([x], [y]) => num(x) - num(y)).map(([k, e]) => ({ key: k, agent: by.get(k)?.agent ?? null, status: by.get(k)?.status ?? null, waits: e.waits, state: e.state, ...(e.url ? { url: e.url } : {}) })), null, 1)); break; }
    if (!/^T-\d{1,9}$/.test(key) || !url || (url === '-' && words.length)) { console.error('usage: desk decide | desk decide T-n <url> [question ...] | desk decide T-n -'); process.exit(2); }
    const question = words.join(' ').trim();
    await call('PATCH', `/api/tickets/${key}`, { fields: { decide: url === '-' ? null : { url, ...(question ? { question } : {}) } } }); break; }
  case 'connector': await connector(a); break;
  default: console.error('usage: desk connector|board|show|similar|new|set|autofill|move|close|reopen|decide|claim|prompts|prompt|reply|time (see the top of src/cli.mjs)'); process.exit(2);
}
