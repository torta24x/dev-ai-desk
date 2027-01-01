// Mac reporter (owner 2026-12-03: "also even show the agents running on mac on the dev desk"). Runs on the Mac, reads
// the Mac's Claude transcripts with the board's own parser, and pushes a short snapshot over ssh into the board's
// inbox (data/inbox/<machine>.json), every 30 s. The desk cannot dial the Mac (its address changes), so the Mac pushes.
// Sent per agent: ids, project folder name, model, title and first ask line (100 chars), the whole prompt (up to
// PROMPT_MAX, all lines), state and times. Secrets and emails are masked, home folders become ~, IDE and hook blocks go.
// Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale ... identify the gap and fix this"): the
// 12-03 design sent no prompt; the whole prompt now travels from the Mac to the desk over ssh only, masked.
// Sent also (T-0122): system = cpu, RAM, load and the top 10 command names (never their arguments).
// Δ 2026-12-14 (T-0105 r14): --backfill sends every ended agent's whole prompt in batches (mac.bf-<run>-<n>.json), never over the size guard.
// Never sent: results, tool calls, files, tokens, emails.
// Run: node src/mac-reporter.mjs --host <ssh host> --inbox <inbox folder on that host> [--machine <name>] [--once] [--print] [--backfill] [--every 30] [--days 1] [--max-bytes 8000000]
// 2027-01-01 (T-0425): host, inbox and machine come from the option, else DESK_REPORT_HOST, DESK_REPORT_INBOX, DESK_REPORT_MACHINE, else
// data/reporter.json. scripts/mac-reporter-update.sh writes that file once, from the defaults of the reporter that it replaces: an old start line goes on.
// Sent also: the one chain-flow word. Read back: the desk's chain-flow line (one SET_FLOWS word).
// Δ 2026-12-21 (T-0158, owner: "qserver status like htop , btop" and "refresh rate should be 10s only when someone is
// watching the page also disaply current accpunt usage (claude)"): two loops. Agents loop every --every (30 s), with no
// system block while the sys loop is on. Sys loop every --sys-every (10 s, floor 5, 0 = off): a payload-free watch check
// while nobody watches; while the desk says "watching", { machine, at, system, usage } goes to <inbox>/<machine>.sys.
// One kept ssh connection (ControlMaster). --accounts (default none) adds the Mac's Claude usage rows, numbers only.
// Run also: [--sys-every 10] [--print-sys] [--accounts "Mac company=~/.claude,Mac personal=~/.claude-x"]
// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to
// check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): one host (--host), no
// fallback. Agents every 60 s. Sys loop: a check every --sys-every (10 s); a .sys push every --sys-push (60 s), at once when
// the desk's refresh-<machine> stamp is newer than the last one served; the 10 s push while watched only with --watch-push.
// Run (T-0171): node src/mac-reporter.mjs --every 60 --sys-every 10 (check) --sys-push 60 [--watch-push]
import { lstatSync, readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, basename, dirname, win32 } from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse, homeless, PROMPT_MAX } from './collector.mjs';
import { SET_FLOWS, canSetFlow } from '../public/chainflow.js'; // Δ 2026-12-22 (T-0206): the settable flow words, one list
import { NO_INBOX_TOKEN, siteOf } from './connectors-contract.mjs';
import { createSampler } from './system.mjs'; // Δ 2026-12-13 (T-0122): system numbers

// The name that a reporter with no --machine always sent: its one home is the contract (the inbox door keeps it for this way in).
const OLD_NAME = NO_INBOX_TOKEN[0];
const MAX = 100, DAY = 86_400_000, MAX_BYTES = 8_000_000;
// The first line a person wrote: IDE and hook blocks go, command tags keep their text (/clear), home folders become ~.
const WRAPPED = /<(ide_selection|ide_opened_file|system-reminder|local-command-stdout|local-command-caveat|command-message|command-args)>[\s\S]*?<\/\1>/g;
const line1 = (s) => homeless(String(s ?? '').replace(WRAPPED, '').replace(/<\/?[a-z_-]+>/g, ''))
  .split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const short = (s) => line1(s).slice(0, MAX) || null; // parse has already masked secrets and emails in names and prompts
// The whole prompt: only the wrapped blocks go and home folders fold (no generic tag strip: it would mangle code).
const whole = (s) => homeless(String(s ?? '').replace(WRAPPED, '')).trim().slice(0, PROMPT_MAX) || null;
const names = (d) => { try { return readdirSync(d); } catch { return []; } };

// Δ 2026-12-22 (T-0206): the flow word of this Mac. A leftover fable (the retired timer) reads advanced; other text is null.
const readTrim = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return null; } };
const dropFile = (f) => { try { rmSync(f, { force: true }); } catch { /* a folder or gone: left as is */ } };
const putFile = (f, text) => {
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f + '.part', text);
  try { renameSync(f + '.part', f); } catch (e) { dropFile(f + '.part'); throw e; }
};
const readWord = (file) => {
  const w = readTrim(file);
  return canSetFlow(w) ? w : w === 'fable' ? 'advanced' : null;
};

// Δ 2026-12-21 (T-0158 fix r1): a value outside [A-Za-z0-9._/~-] is single-quoted (a ' becomes '\''), so a space or a ;
// in --inbox or --machine runs nothing on the desk. Plain values stay as they are: the default string is unchanged (FLW-T19).
export const shq = (v) => { const s = String(v); return /^[A-Za-z0-9._/~-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`; };

// Δ 2026-12-21 (T-0158): the desk touches <inbox>/watching on each viewer call; CHECK prints "watching" when that touch
// is younger than the window, judged on the desk's own clock (plan 7.3).
// Δ 2026-12-21 (T-0158 fix r1, C1): the window in seconds is the file's CONTENT (the desk writes one integer line);
// empty or not digits = 30.
export const watchCheck = (inbox) => {
  const flag = `${shq(inbox)}/watching`;
  return `w=$(head -c 12 ${flag} 2>/dev/null); case "$w" in ''|*[!0-9]*) w=30;; esac; [ $(( $(date +%s) - $(stat -c %Y ${flag} 2>/dev/null || echo 0) )) -lt "$w" ] && { echo; echo watching; }`;
};

// Δ 2026-12-21 (T-0171, owner: "with manual refresh option on dev desk"): the desk writes <inbox>/refresh-<machine> (one
// integer, desk ms) on a Refresh press. The read keeps 16 chars; only an all-digit value prints "refresh <digits>".
const refreshRead = (inbox, machine) => `r=$(head -c 16 ${shq(inbox)}/refresh-${shq(machine)} 2>/dev/null)`;
const refreshPrint = `case "$r" in ''|*[!0-9]*) ;; *) echo; echo "refresh $r";; esac`;
export const refreshCheck = (inbox, machine) => `${refreshRead(inbox, machine)}; ${refreshPrint}`;

// The default string (no options) stays the 12-03 one byte for byte (FLW-T19). watch adds CHECK; ext 'sys' writes <machine>.sys.
// Δ 2026-12-21 (T-0171): refresh reads the stamp FIRST (before the write), prints it after CHECK: a stamp read before the
// write is always older than the new file's mtime, so the desk sees this push as the answer.
export function pushCommand(inbox, machine, { watch = false, ext = 'json', refresh = false } = {}) {
  const box = shq(inbox), dest = `${box}/${shq(machine)}.${ext}`;
  return `${refresh ? `${refreshRead(inbox, machine)}; ` : ''}mkdir -p ${box} && cat > ${dest}.part && mv ${dest}.part ${dest}; rc=$?; cat ${box}/chain-flow 2>/dev/null; ${watch ? `${watchCheck(inbox)}; ` : ''}${refresh ? `${refreshPrint}; ` : ''}exit $rc`;
}

// Δ 2026-12-21 (T-0158): the idle check is payload-free: it reads the flow word and the watching mark, it writes nothing.
export function watchCommand(inbox) {
  return `cat ${shq(inbox)}/chain-flow 2>/dev/null; ${watchCheck(inbox)}; exit 0`;
}

// Δ 2026-12-21 (T-0171): the 10 s check: flow word, watching mark, refresh stamp. Payload-free; it writes nothing.
export function checkCommand(inbox, machine) {
  return `cat ${shq(inbox)}/chain-flow 2>/dev/null; ${watchCheck(inbox)}; ${refreshCheck(inbox, machine)}; exit 0`;
}

const FLOW_LINE = new RegExp(`^(${SET_FLOWS.join('|')})$`); // Δ 2026-12-22 (T-0206): "fable <epoch>" is no flow line any more
// One ssh reply: flow = the first line that is exactly one SET_FLOWS word; watching = any line exactly "watching".
// Δ 2026-12-21 (T-0171): refresh (a Number) only when a line is exactly "refresh <1 to 16 digits>"; else no key.
export function parseReply(stdout) {
  const lines = String(stdout ?? '').split('\n').map((l) => l.trim());
  const out = { flow: lines.find((l) => FLOW_LINE.test(l)) ?? null, watching: lines.includes('watching') };
  for (const l of lines) { const m = /^refresh (\d{1,16})$/.exec(l); if (m) { out.refresh = Number(m[1]); break; } }
  return out;
}

// The desk's flow line onto the Mac's own file: a SET_FLOWS word; any other text writes nothing.
// Δ 2026-12-22 (T-0206): a level word also removes a leftover until file of the retired fable timer.
export function applyFlow(word, file) {
  const w = String(word ?? '').trim();
  if (!canSetFlow(w)) return 'ignored';
  dropFile(file + '-until');
  if (readTrim(file) === w) return 'same';
  putFile(file, w + '\n');
  return 'written';
}

// Sessions with a background task output (not a link to a helper transcript) written in the last activeMs.
// tasksDir is Claude's temp folder: <tasksDir>/<project>/<session>/tasks/<task>.output
function busySessions(tasksDir, now, activeMs) {
  const busy = new Set();
  if (!tasksDir) return busy;
  for (const p of names(tasksDir)) for (const s of names(join(tasksDir, p))) for (const f of names(join(tasksDir, p, s, 'tasks'))) {
    try { const st = lstatSync(join(tasksDir, p, s, 'tasks', f)); if (st.isFile() && now - st.mtimeMs <= activeMs) busy.add(s); } catch { /* gone */ }
  }
  return busy;
}

// Size guard (T-0105): over maxBytes, ended agents lose their whole prompt (keep the ask line), oldest first.
// Returns how many lost it.
function fit(snap, maxBytes) {
  let size = Buffer.byteLength(JSON.stringify(snap)), dropped = 0;
  if (!(maxBytes > 0) || size <= maxBytes) return dropped;
  const ended = snap.agents.filter((a) => a.state !== 'active' && a.prompt != null).sort((x, y) => (x.last ?? 0) - (y.last ?? 0));
  for (const a of ended) {
    if (size <= maxBytes) break;
    size -= Buffer.byteLength(JSON.stringify(a.prompt)) - 4; // "prompt":<text> becomes "prompt":null
    a.prompt = null; dropped++;
  }
  return dropped;
}

// Δ 2026-12-19 (T-0143): keep(agent) sends only the agents it passes (the AG reporter's --project); withPrompt: false sends no
// whole prompt (the AG server keeps the 12-03 rule: title and first ask line only). A Windows folder name is its last part.
const folderName = (p) => (p.includes('\\') ? win32.basename(p) : basename(p));
export async function snapshot(projectsDir, { now = Date.now(), activeMs = 90_000, sinceMs = DAY, tasksDir = null, machine = OLD_NAME, maxBytes = MAX_BYTES, flowFile = null, sampler = null, keep = null, withPrompt = true } = {}) {
  const parsed = (await parse(projectsDir, now, { activeMs, since: now - sinceMs })).agents;
  const agents = keep ? parsed.filter(keep) : parsed;
  const busy = busySessions(tasksDir, now, activeMs);
  const snap = { machine, at: now, chainFlow: readWord(flowFile), agents: agents.map((a) => ({
    id: a.id, session: a.session, parent: a.parent, kind: a.kind,
    project: a.cwd ? folderName(a.cwd) : a.project, model: a.model,
    title: short(a.kind === 'helper' ? a.description ?? a.name : a.name), ask: short(a.prompt), prompt: whole(a.prompt),
    state: a.state === 'active' || (a.kind === 'lead' && busy.has(a.session)) ? 'active' : 'ended',
    started: a.started ?? null, last: a.last ?? null, machine,
  })) };
  if (!withPrompt) for (const a of snap.agents) delete a.prompt;
  if (sampler) snap.system = await sampler.sample(); // Δ 2026-12-13 (T-0122): before fit, which never drops it
  const dropped = fit(snap, maxBytes);
  if (dropped) Object.defineProperty(snap, 'dropped', { value: dropped, enumerable: false }); // for the log, never sent
  return snap;
}

// Backfill batches (T-0105 r14): ended agents with a prompt, newest first, each batch within maxBytes (an agent too big alone
// gets its own batch), under 500 agents; no prompt is dropped or cut. n and of are sized at 5 digits so the real size is never over.
export function backfillBatches(snap, maxBytes) {
  const eligible = snap.agents.filter((a) => a.state !== 'active' && a.prompt != null).sort((x, y) => (y.last ?? 0) - (x.last ?? 0));
  const head = (agents) => ({ machine: snap.machine, at: snap.at, backfill: { run: snap.at, n: 99999, of: 99999 }, agents });
  const groups = []; let cur = [];
  for (const a of eligible) {
    if (cur.length && (cur.length >= 499 || Buffer.byteLength(JSON.stringify(head([...cur, a]))) > maxBytes)) { groups.push(cur); cur = []; }
    cur.push(a);
  }
  if (cur.length) groups.push(cur);
  return groups.map((agents, i) => ({ machine: snap.machine, at: snap.at, backfill: { run: snap.at, n: i + 1, of: groups.length }, agents }));
}

// Δ 2026-12-21 (T-0158): every reporter ssh keeps one connection (ControlMaster) and drops a dead one fast (ServerAlive).
export const SSH_ARGS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=2',
  '-o', 'ControlMaster=auto', '-o', 'ControlPath=~/.ssh/dev-desk-%C', '-o', 'ControlPersist=120'];
// F19: a hard kill at 20 s for the watch check and the .sys push, 120 s for the agents push (mac.json up to 8 MB).
export const SYS_KILL_MS = 20_000, AGENTS_KILL_MS = 120_000;
export const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const KEYCHAIN_ITEM = 'Claude Code-credentials'; // unproven: the Mac lead's key-names probe sets the real one (3rd part of --accounts)
const REPLY_MAX = 256, USAGE_MS = 60_000, SYS_FLOOR = 5, SYS_EVERY = 10;
const EVERY = 60, SYS_PUSH = 60; // Δ 2026-12-21 (T-0171, owner: "lets say 1 min"): agents and .sys push every 60 s
// Δ 2026-12-21 (T-0171): a sample after a gap over maxGapMs restarts as a first sample; a 60 s push must not hit that.
export const samplerGapMs = (sysPushMs) => Math.max(150_000, 2.5 * sysPushMs);
const KILLED = Symbol('killed');
// Δ 2026-12-21 (T-0158 fix r1): a sleep that an abort ends at once and whose timer goes with it.
export const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) { resolve(); return; }
  const done = () => { clearTimeout(t); signal?.removeEventListener('abort', done); resolve(); };
  const t = setTimeout(done, ms);
  signal?.addEventListener('abort', done, { once: true });
});

// One ssh call: input goes in on stdin and lands whole (written aside, then renamed), so the board never reads half.
// The reply keeps 256 chars (the flow word and "watching").
// Δ 2026-12-21 (T-0158 fix r1): one kill mechanism. The child is killed only when signal aborts (runLoops owns the kill
// time); a one-off push (--once, --backfill) has no limit, as before 12-21.
// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission"): one host, no second address,
// no retry elsewhere. spawn is injectable so a test sees the argv (it ends [host, command]).
export function sshRunner(host, { spawn: sp = spawn } = {}) {
  return (command, { input = '', signal } = {}) => new Promise((resolve) => {
    let p; try { p = sp('ssh', [...SSH_ARGS, host, command], { stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { resolve({ err: e.message, out: '' }); return; }
    let err = '', out = '', killed = false;
    const kill = () => { if (!killed) { killed = true; p.kill('SIGKILL'); } };
    if (signal?.aborted) kill(); else signal?.addEventListener('abort', kill, { once: true });
    const end = (r) => { signal?.removeEventListener('abort', kill); resolve(r); };
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.stdout.on('data', (d) => { if (out.length < REPLY_MAX) out = (out + d).slice(0, REPLY_MAX); });
    p.on('close', (code) => end({ err: killed ? 'ssh stopped' : code === 0 ? null : `ssh exit ${code}: ${err.trim().split('\n').pop()}`, out }));
    p.on('error', (e) => end({ err: e.message, out: '' }));
    p.stdin.on('error', () => {}); p.stdin.end(input);
  });
}

// One agents push (also the backfill batches): the default pushCommand, so the desk side is the 12-03 one.
const push = (ssh, json, { inbox, machine }) => Promise.resolve(ssh(pushCommand(inbox, machine), { input: json }))
  .then((r) => ({ err: r?.err ?? null, flow: parseReply(r?.out).flow }), (e) => ({ err: e?.message ?? 'ssh failed', flow: null }));

// --accounts "Label=dir[=keychain item],..." -> at most 6 { label, dir, item }. Default: none. Labels keep [A-Za-z0-9 -], 30 chars.
export function parseAccounts(text, home = homedir()) {
  return String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [label, dir, item] = s.split('=').map((x) => x.trim());
    const clean = String(label ?? '').replace(/[^A-Za-z0-9 -]/g, '').trim().slice(0, 30);
    return clean && dir ? { label: clean, dir: dir.replace(/^~(?=\/|$)/, home), item: item || null } : null;
  }).filter(Boolean).slice(0, 6);
}

// One keychain read, 5 s. The secret comes back on stdout into memory only: never in argv, env, a log or an error text.
const readKeychain = (item) => new Promise((resolve, reject) => {
  execFile('security', ['find-generic-password', '-s', item, '-w'], { timeout: 5000, maxBuffer: 1 << 20 }, (e, out) => (e ? reject(new Error('keychain')) : resolve(String(out))));
});

// The Mac's Claude usage rows (plan 7.5 account rows, numbers and labels only). No accounts = no read of any kind, [].
// Each account: its credentials file when present, else one keychain read; then readAccountUsage. At most once per usageMs;
// any failure = note "not readable". The leaf reader is loaded only when an account is set.
// Δ 2026-12-21 (T-0158 fix r1): the keychain item must be distinct. Only the first account may use the default item;
// an account with no item of its own, or an item an earlier account used, says "not readable" (never shared numbers).
export function makeReadUsage({ accounts = [], machine = OLD_NAME, now = Date.now, fetch = null, url = USAGE_URL, usageMs = USAGE_MS,
  readFile = (f) => readFileSync(f, 'utf8'), exists = existsSync, keychain = readKeychain, load = () => import('./claude-usage-read.mjs') } = {}) {
  if (!accounts.length) return async () => [];
  let cache = null, at = -Infinity;
  return async () => {
    if (cache && now() - at < usageMs) return cache;
    at = now();
    let mod = null; try { mod = await load(); } catch { /* reader missing: every row says not readable */ }
    const rows = [], used = new Set();
    for (const [i, a] of accounts.entries()) {
      const fail = { label: a.label, machine, fiveHour: null, week: null, at: now(), note: 'not readable' };
      if (!mod?.readAccountUsage) { rows.push(fail); continue; }
      try {
        const file = join(a.dir, '.credentials.json');
        let text;
        if (exists(file)) text = readFile(file);
        else {
          const item = a.item ?? (i === 0 ? KEYCHAIN_ITEM : null);
          if (!item || used.has(item)) { rows.push(fail); continue; }
          used.add(item); text = await keychain(item);
        }
        const oauth = JSON.parse(text)?.claudeAiOauth ?? null;
        rows.push(await mod.readAccountUsage({ oauth, url, fetch, now, label: a.label, machine }));
      } catch { rows.push(fail); }
    }
    cache = typeof mod?.cleanAccounts === 'function' ? mod.cleanAccounts(rows) : rows;
    return cache;
  };
}

// The command line. Times in ms. --sys-every 0 turns the sys loop off (system goes back into mac.json).
// saved: data/reporter.json. host and inbox are null when nobody gave them: notGiven() says so before a send.
export function parseArgs(argv = [], { env = process.env, saved = {} } = {}) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const given = (k) => opt(k, null) || env[`DESK_REPORT_${k.toUpperCase()}`] || saved?.[k] || null, { claudeDir, projectsDir } = siteOf({}, { home: homedir() });
  const backfill = argv.includes('--backfill');
  const se = Number(opt('sys-every', SYS_EVERY)), sp = Number(opt('sys-push', SYS_PUSH));
  const sysEvery = se === 0 ? 0 : Math.max(SYS_FLOOR, Number.isFinite(se) && se > 0 ? se : SYS_EVERY) * 1000;
  return {
    machine: given('machine') ?? OLD_NAME, host: given('host'), inbox: given('inbox'),
    projectsDir: opt('projects', projectsDir),
    tasksDir: opt('tasks', `/private/tmp/claude-${userInfo().uid}`),
    flowFile: opt('flow-file', join(claudeDir, 'hooks', 'chain-flow')),
    every: Math.max(10, Number(opt('every', EVERY))) * 1000, // Δ 2026-12-21 (T-0171): default 60 (was 30)
    sysEvery, // Δ 2026-12-21 (T-0171): the CHECK period
    // Δ 2026-12-21 (T-0171): --sys-push seconds, never under the check period; --watch-push = the T-0158 10 s push while watched
    sysPush: Math.max(sysEvery, (Number.isFinite(sp) && sp > 0 ? sp : SYS_PUSH) * 1000),
    watchPush: argv.includes('--watch-push'),
    backfill,
    sinceMs: Math.max(1, Number(opt('days', backfill ? 30 : 1)) || 1) * DAY, // --days 30: the one-off backfill
    maxBytes: Number(opt('max-bytes', MAX_BYTES)) || MAX_BYTES,
    top: Math.max(1, Number(opt('top', 10)) || 10),
    accounts: parseAccounts(opt('accounts', '')),
    usageUrl: opt('usage-url', USAGE_URL),
    once: argv.includes('--once'), print: argv.includes('--print'), printSys: argv.includes('--print-sys'),
  };
}

// What a send needs and nobody gave -> one line, or null.
const notGiven = (o) => ['host', 'inbox'].filter((k) => !o[k]).map((k) => `--${k} (or DESK_REPORT_${k.toUpperCase()})`).join(' and ') || null;
// Beside the program, so it is found whatever folder the start line runs in.
const savedNames = () => { try { return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'reporter.json'), 'utf8')); } catch { return {}; } };

// One payload, no push. mode 'print' (--print) ALWAYS carries system; 'once' (--once) is what the agents loop sends
// (no system while the sys loop is on); 'print-sys' is one sys payload. Takes an argv array or an options object.
export async function onePayload(input = {}) {
  const o = Array.isArray(input) ? parseArgs(input) : { ...parseArgs([]), ...input };
  const mode = o.mode ?? (o.printSys ? 'print-sys' : o.print ? 'print' : 'once');
  const now = o.now ?? Date.now;
  const sampler = o.sampler ?? createSampler({ topN: o.top, maxGapMs: samplerGapMs(o.sysPush) }); // Δ 2026-12-21 (T-0171)
  if (mode === 'print-sys') {
    const readUsage = o.readUsage ?? makeReadUsage({ accounts: o.accounts, machine: o.machine, url: o.usageUrl, fetch: o.accounts?.length ? globalThis.fetch : null });
    return { machine: o.machine, at: now(), system: await sampler.sample(), usage: await readUsage() };
  }
  const withSystem = mode === 'print' || !(o.sysEvery > 0);
  return snapshot(o.projectsDir, { tasksDir: o.tasksDir, machine: o.machine, sinceMs: o.sinceMs, maxBytes: o.maxBytes, flowFile: o.flowFile, sampler: withSystem ? sampler : null });
}

// Δ 2026-12-21 (T-0158): the two loops; main() only wires them. ssh(command, { input, signal }) -> { err, out }.
// snapshot(extra) -> the agents snapshot; sampler.sample() -> system; readUsage() -> account rows; sleep(ms, signal) -> a promise.
// One ssh in flight per loop. A call still open at killMs is aborted and counts as failed; the next tick runs.
// Returns { stop(), done, state() }.
// Δ 2026-12-21 (T-0158 fix r1): the one kill: a timer per call (sleep(killMs, signal)) that is stopped when the call ends.
// stop() ends every sleep at once. readUsage runs beside the sys loop, one read at a time; each push carries the last rows.
export function runLoops({ ssh, now = Date.now, sleep: wait = sleep, sampler = null, snapshot: snap, readUsage = async () => [], opts = {}, log = () => {} }) {
  const o = { ...parseArgs([]), every: EVERY * 1000, sysEvery: SYS_EVERY * 1000, flowFile: null, ...opts }; // Δ T-0171: every 60 s
  const sysOn = o.sysEvery > 0;
  const sysPush = Math.max(Number(o.sysPush) || SYS_PUSH * 1000, o.sysEvery); // Δ 2026-12-21 (T-0171)
  let stopped = false, watching = false, lastPushAt = null, served = -Infinity;
  const halt = new AbortController();
  const call = async (command, input, killMs) => {
    const ac = new AbortController(), timer = new AbortController();
    const stopTimer = () => timer.abort();
    halt.signal.addEventListener('abort', stopTimer, { once: true });
    try {
      let job;
      try { job = Promise.resolve(ssh(command, { input, signal: ac.signal })).then((r) => ({ err: r?.err ?? null, out: String(r?.out ?? '') }), (e) => ({ err: e?.message ?? 'ssh failed', out: '' })); } catch (e) { return { err: e?.message ?? 'ssh failed', out: '' }; }
      const r = await Promise.race([job, Promise.resolve(wait(killMs, timer.signal)).then(() => KILLED)]);
      if (r === KILLED) { ac.abort(); return { err: stopped ? 'stopped' : `ssh killed after ${killMs / 1000} s`, out: '', killed: true }; }
      return r;
    } finally { timer.abort(); halt.signal.removeEventListener('abort', stopTimer); }
  };
  let usageRows = [], usageBusy = false;
  const kickUsage = () => {
    if (usageBusy) return;
    usageBusy = true;
    Promise.resolve().then(readUsage).then((rows) => { if (Array.isArray(rows)) usageRows = rows; }, () => {}).finally(() => { usageBusy = false; });
  };
  const flowFrom = (reply) => { if (o.flowFile && reply.flow && applyFlow(reply.flow, o.flowFile) === 'written') log(`mac reporter: chain flow now ${reply.flow}`); };

  let lastErr, lastDropped = 0; // undefined, so the first push is logged either way
  const agents = async () => {
    while (!stopped) {
      try {
        const s = await snap({ sampler: sysOn ? null : sampler });
        if (sysOn) delete s.system; // the sys loop carries it
        const dropped = s.dropped ?? 0;
        if (dropped !== lastDropped) log(`mac reporter: ${dropped} ended agents sent without their prompt (over ${o.maxBytes ?? MAX_BYTES} bytes)`);
        lastDropped = dropped;
        const r = await call(pushCommand(o.inbox, o.machine), JSON.stringify(s), AGENTS_KILL_MS);
        if (r.err !== lastErr) log(r.err ? `mac reporter: push failed: ${r.err}` : `mac reporter: pushing ${s.agents?.length ?? 0} agents`);
        lastErr = r.err;
        if (!r.err) flowFrom(parseReply(r.out));
      } catch (e) { log(`mac reporter: ${e.message}`); }
      if (stopped) break;
      await wait(o.every, halt.signal);
    }
  };
  // Δ 2026-12-21 (T-0171, owner: "check and send at lower frequency lets say 1 min with manual refresh option on dev desk"):
  // each tick (sysEvery) the push is due when never sent or sysPush has passed; else one payload-free check, and due when its
  // refresh stamp is newer than the last one served, or (--watch-push) a viewer watches. A failed push changes nothing, so the
  // next tick tries again. A sys error is logged only when its text changes, and once when it clears.
  // Δ 2026-12-21 (T-0171 review r1, finding 5): only a good PUSH clears the error (a good check between failed pushes
  // no longer logs "back" then "failed" each tick). A failed check logs like a failed push.
  let sysErr = null;
  const sysFail = (err) => { if (err && err !== sysErr) { log(`mac reporter: system link failed: ${err}`); sysErr = err; } };
  const sysOk = () => { if (sysErr) log('mac reporter: system link back'); sysErr = null; };
  const sys = async () => {
    while (!stopped) {
      try {
        let due = lastPushAt === null || now() - lastPushAt >= sysPush || (o.watchPush && watching), seen;
        if (!due) {
          const r = await call(checkCommand(o.inbox, o.machine), '', SYS_KILL_MS);
          const reply = parseReply(r.err ? '' : r.out);
          sysFail(r.err);
          flowFrom(reply);
          if (reply.watching && !watching && o.watchPush) log('mac reporter: a viewer is watching, sending system numbers');
          watching = reply.watching; seen = reply.refresh;
          due = (seen !== undefined && seen > served) || (o.watchPush && watching);
        }
        if (due && !stopped) {
          kickUsage();
          const at = now();
          const payload = { machine: o.machine, at, system: sampler ? await sampler.sample() : null, usage: usageRows };
          const r = await call(pushCommand(o.inbox, o.machine, { watch: true, ext: 'sys', refresh: true }), JSON.stringify(payload), SYS_KILL_MS);
          const reply = parseReply(r.err ? '' : r.out);
          // Δ 2026-12-21 (T-0171 review r1, finding 2): a failed push sets watching false, so the next tick checks first.
          if (r.err) { sysFail(r.err); watching = false; } else {
            sysOk(); flowFrom(reply);
            lastPushAt = at; served = Math.max(served, seen ?? -Infinity, reply.refresh ?? -Infinity); // A3
            watching = reply.watching;
          }
        }
      } catch (e) { watching = false; log(`mac reporter: ${e.message}`); } // Δ T-0171 review r1, finding 2: as T-0158
      if (stopped) break;
      await wait(o.sysEvery, halt.signal);
    }
  };
  const done = Promise.all([agents(), sysOn ? sys() : null]);
  return { stop() { stopped = true; halt.abort(); }, done, state: () => ({ watching, sysOn, lastPushAt, served }) };
}

async function main(argv) {
  const o = parseArgs(argv, { saved: savedNames() });
  const lacks = o.print || o.printSys ? null : notGiven(o);
  if (lacks) { console.error(`mac reporter: nothing is sent, give ${lacks}; see docs/remote-machines.md`); process.exitCode = 2; return; }
  const ssh = sshRunner(o.host);
  const sampler = createSampler({ topN: o.top, maxGapMs: samplerGapMs(o.sysPush) }); // Δ 2026-12-13 (T-0122); Δ 2026-12-21 (T-0171): gap
  const readUsage = makeReadUsage({ accounts: o.accounts, machine: o.machine, url: o.usageUrl, fetch: o.accounts.length ? globalThis.fetch : null });
  const base = { tasksDir: o.tasksDir, machine: o.machine, sinceMs: o.sinceMs, maxBytes: o.maxBytes, flowFile: o.flowFile };
  if (o.backfill) { // one run, never the loop; the flow word is ignored
    const batches = backfillBatches(await snapshot(o.projectsDir, { ...base, maxBytes: 0 }), o.maxBytes);
    if (o.print) { process.stdout.write(JSON.stringify(batches, null, 1) + '\n'); return; }
    if (!batches.length) { console.error('mac reporter: nothing to backfill'); return; }
    let sent = 0;
    for (const b of batches) {
      const { err } = await push(ssh, JSON.stringify(b), { inbox: o.inbox, machine: `${o.machine}.bf-${b.backfill.run}-${b.backfill.n}` });
      if (err) { console.error(`mac reporter: backfill batch ${b.backfill.n} of ${b.backfill.of} failed: ${err}; safe to run again`); process.exitCode = 1; return; }
      sent += b.agents.length;
    }
    console.error(`mac reporter: backfill sent ${sent} prompts in ${batches.length} batches`); return;
  }
  if (o.printSys || o.print || o.once) {
    const s = await onePayload({ ...o, sampler, readUsage });
    if (s.dropped) console.error(`mac reporter: ${s.dropped} ended agents sent without their prompt (over ${o.maxBytes} bytes)`);
    if (o.printSys || o.print) { process.stdout.write(JSON.stringify(s, null, 1) + '\n'); return; }
    const { err, flow } = await push(ssh, JSON.stringify(s), o);
    console.error(err ? `mac reporter: push failed: ${err}` : `mac reporter: pushing ${s.agents.length} agents to ${o.host}`);
    if (!err && flow && applyFlow(flow, o.flowFile) === 'written') console.error(`mac reporter: chain flow now ${flow}`);
    return;
  }
  const loops = runLoops({ ssh, sampler, readUsage, opts: o, log: (m) => console.error(m),
    snapshot: (extra) => snapshot(o.projectsDir, { ...base, sampler: null, ...extra }) });
  await loops.done;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
