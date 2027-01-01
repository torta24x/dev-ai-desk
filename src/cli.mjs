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
//   desk claim T-0001 <path> [path ...]     claim the files this ticket will edit
//   desk autofill T-0001 '<json>'           fill a prompt-only ticket's empty fields (version, category, feature,
//                                           repo, name, priority, taskType), marked auto; owner-set fields are refused
//   desk prompts                            threads waiting for your answer (from the desk page)
//   desk prompt P-0001                      one thread with every message (marks queued ones as read)
//   desk reply P-0001 <text ...>            answer in the thread; `desk reply P-0001 -` reads the text from stdin
//   desk time                               your own time of today: each group, used and limit, and what is not seen
//   desk time answer T-0001 [iso time]      one answered question counts as a moment (no time = now); never its text
// DESK_USER says who you are (must be on the user list). DESK_URL defaults to http://127.0.0.1:4780.
// A desk with sign-in on wants a token as well: DESK_TOKEN_FILE, or <DESK_USER> in DESK_TOKEN_DIR
// (~/.config/dev-desk/tokens). `desk-signin token <name>` makes it. No token file = the call goes out without one.
import { readFileSync } from 'node:fs';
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
    if (a[0] !== 'answer' || !/^T-\d{1,9}$/.test(a[1] ?? '') || a.length > 3 || (a[2] !== undefined && (!/^\d{4}-\d\d-\d\dT\S*(?:Z|[+-]\d\d:?\d\d)$/.test(a[2]) || Number.isNaN(Date.parse(a[2]))))) { console.error('usage: desk time | desk time answer T-n [iso time with its zone]'); process.exit(2); }
    await call('POST', '/api/my-time/moment', { at: a[2] ?? new Date().toISOString(), kind: 'answer', ticket: a[1] }); break;
  default: console.error('usage: desk board|show|similar|new|set|autofill|move|close|reopen|claim|prompts|prompt|reply|time (see the top of src/cli.mjs)'); process.exit(2);
}
