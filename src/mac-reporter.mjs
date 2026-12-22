// Mac reporter (owner 2026-12-03: "also even show the agents running on mac on the dev desk"). Runs on the Mac, reads
// the Mac's Claude transcripts with the board's own parser, and pushes a short snapshot over ssh into the board's
// inbox (data/inbox/mac.json), every 30 s. QServer cannot dial the Mac (its address changes), so the Mac pushes.
// Sent per agent: ids, project folder name, model, title and first ask line (100 chars), the whole prompt (up to
// PROMPT_MAX, all lines), state and times. Secrets and emails are masked, home folders become ~, IDE and hook blocks go.
// Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale ... identify the gap and fix this"): the
// 12-03 design sent no prompt; the whole prompt now travels Mac to QServer over ssh only, masked.
// Sent also (T-0122): system = cpu, RAM, load and the top 10 command names (never their arguments).
// Δ 2026-12-14 (T-0105 r14): --backfill sends every ended agent's whole prompt in batches (mac.bf-<run>-<n>.json), never over the size guard.
// Never sent: results, tool calls, files, tokens, emails.
// Run: node src/mac-reporter.mjs [--once] [--print] [--backfill] [--every 30] [--days 1] [--max-bytes 8000000] [--host Qserver_IP] [--inbox code/my-ops/dev-desk/data/inbox]
// Sent also: the one chain-flow word. Read back: the desk's chain-flow line (medium|advanced|fable <epoch>).
// Δ 2026-12-21 (T-0158, owner: "qserver status like htop , btop" and "refresh rate should be 10s only when someone is
// watching the page also disaply current accpunt usage (claude)"): two loops. Agents loop every --every (30 s), with no
// system block while the sys loop is on. Sys loop every --sys-every (10 s, floor 5, 0 = off): a payload-free watch check
// while nobody watches; while the desk says "watching", { machine, at, system, usage } goes to <inbox>/<machine>.sys.
// One kept ssh connection (ControlMaster). --accounts (default none) adds the Mac's Claude usage rows, numbers only.
// Run also: [--sys-every 10] [--print-sys] [--accounts "Mac company=~/.claude,Mac personal=~/.claude-x"]
import { lstatSync, readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, basename, dirname, win32 } from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse, homeless, PROMPT_MAX } from './collector.mjs';
import { createSampler } from './system.mjs'; // Δ 2026-12-13 (T-0122): system numbers

const MAX = 100, DAY = 86_400_000, MAX_BYTES = 8_000_000;
// The first line a person wrote: IDE and hook blocks go, command tags keep their text (/clear), home folders become ~.
const WRAPPED = /<(ide_selection|ide_opened_file|system-reminder|local-command-stdout|local-command-caveat|command-message|command-args)>[\s\S]*?<\/\1>/g;
const line1 = (s) => homeless(String(s ?? '').replace(WRAPPED, '').replace(/<\/?[a-z_-]+>/g, ''))
  .split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const short = (s) => line1(s).slice(0, MAX) || null; // parse has already masked secrets and emails in names and prompts
// The whole prompt: only the wrapped blocks go and home folders fold (no generic tag strip: it would mangle code).
const whole = (s) => homeless(String(s ?? '').replace(WRAPPED, '')).trim().slice(0, PROMPT_MAX) || null;
const names = (d) => { try { return readdirSync(d); } catch { return []; } };

// Δ 2026-12-21 (T-0172): timed "fable" flow. The until (epoch seconds) sits in <file>-until; fable counts only while it
// is a plain number in the future, else the word reads "advanced" (the guard's own reading).
const readTrim = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return null; } };
const dropFile = (f) => { try { rmSync(f, { force: true }); } catch { /* a folder or gone: left as is */ } };
const putFile = (f, text) => {
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f + '.part', text);
  try { renameSync(f + '.part', f); } catch (e) { dropFile(f + '.part'); throw e; }
};
const readWord = (file, now = Date.now()) => {
  const w = readTrim(file);
  if (w === 'medium' || w === 'advanced') return w;
  if (w !== 'fable') return null;
  const u = readTrim(file + '-until');
  return u !== null && /^\d{1,11}$/.test(u) && Number(u) > now / 1000 ? 'fable' : 'advanced';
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

// The default string (no options) stays the 12-03 one byte for byte (FLW-T19). watch adds CHECK; ext 'sys' writes <machine>.sys.
export function pushCommand(inbox, machine, { watch = false, ext = 'json' } = {}) {
  const box = shq(inbox), dest = `${box}/${shq(machine)}.${ext}`;
  return `mkdir -p ${box} && cat > ${dest}.part && mv ${dest}.part ${dest}; rc=$?; cat ${box}/chain-flow 2>/dev/null; ${watch ? `${watchCheck(inbox)}; ` : ''}exit $rc`;
}

// Δ 2026-12-21 (T-0158): the idle check is payload-free: it reads the flow word and the watching mark, it writes nothing.
export function watchCommand(inbox) {
  return `cat ${shq(inbox)}/chain-flow 2>/dev/null; ${watchCheck(inbox)}; exit 0`;
}

// One ssh reply: flow = the first line that is "medium", "advanced" or "fable <epoch>"; watching = any line exactly "watching".
// Δ 2026-12-22 (T-0158 x T-0172 seam): the fable line was dropped here, so the Mac never switched to fable (FLW-T77 §8, §9).
const FLOW_LINE = /^(medium|advanced|fable \d{9,11})$/;
export function parseReply(stdout) {
  const lines = String(stdout ?? '').split('\n').map((l) => l.trim());
  return { flow: lines.find((l) => FLOW_LINE.test(l)) ?? null, watching: lines.includes('watching') };
}

// The desk's flow line onto the Mac's own file: "medium", "advanced" or "fable <epoch>"; any other text writes nothing.
// Δ 2026-12-21 (T-0172): "fable <epoch>" (9-11 digits, after now, at most FABLE_MAX_AHEAD_S ahead) writes the until
// file first, then the word, both by .part + rename with canonical bytes. medium/advanced also remove the until file.
export const FABLE_MAX_AHEAD_S = 25 * 3600;
export function applyFlow(word, file, { now = Date.now } = {}) {
  const w = String(word ?? '').trim(), untilFile = file + '-until';
  if (w === 'medium' || w === 'advanced') {
    dropFile(untilFile);
    if (readTrim(file) === w) return 'same';
    putFile(file, w + '\n');
    return 'written';
  }
  const m = /^fable (\d{9,11})$/.exec(w);
  if (!m) return 'ignored';
  const until = Number(m[1]), nowS = now() / 1000;
  if (!(until > nowS && until <= nowS + FABLE_MAX_AHEAD_S)) return 'ignored';
  const untilSame = readTrim(untilFile) === String(until), wordSame = readTrim(file) === 'fable';
  if (untilSame && wordSame) return 'same';
  if (!untilSame) putFile(untilFile, until + '\n');
  if (!wordSame) putFile(file, 'fable\n');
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
export async function snapshot(projectsDir, { now = Date.now(), activeMs = 90_000, sinceMs = DAY, tasksDir = null, machine = 'mac', maxBytes = MAX_BYTES, flowFile = null, sampler = null, keep = null, withPrompt = true } = {}) {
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
export function sshRunner(host) {
  return (command, { input = '', signal } = {}) => new Promise((resolve) => {
    let p; try { p = spawn('ssh', [...SSH_ARGS, host, command], { stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { resolve({ err: e.message, out: '' }); return; }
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
export function makeReadUsage({ accounts = [], machine = 'mac', now = Date.now, fetch = null, url = USAGE_URL, usageMs = USAGE_MS,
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
export function parseArgs(argv = []) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const backfill = argv.includes('--backfill');
  const se = Number(opt('sys-every', SYS_EVERY));
  return {
    machine: opt('machine', 'mac'), host: opt('host', 'Qserver_IP'), inbox: opt('inbox', 'code/my-ops/dev-desk/data/inbox'),
    projectsDir: opt('projects', join(homedir(), '.claude', 'projects')),
    tasksDir: opt('tasks', `/private/tmp/claude-${userInfo().uid}`),
    flowFile: opt('flow-file', join(homedir(), '.claude', 'hooks', 'chain-flow')),
    every: Math.max(10, Number(opt('every', 30))) * 1000,
    sysEvery: se === 0 ? 0 : Math.max(SYS_FLOOR, Number.isFinite(se) && se > 0 ? se : SYS_EVERY) * 1000,
    backfill,
    sinceMs: Math.max(1, Number(opt('days', backfill ? 30 : 1)) || 1) * DAY, // --days 30: the one-off backfill
    maxBytes: Number(opt('max-bytes', MAX_BYTES)) || MAX_BYTES,
    top: Math.max(1, Number(opt('top', 10)) || 10),
    accounts: parseAccounts(opt('accounts', '')),
    usageUrl: opt('usage-url', USAGE_URL),
    once: argv.includes('--once'), print: argv.includes('--print'), printSys: argv.includes('--print-sys'),
  };
}

// One payload, no push. mode 'print' (--print) ALWAYS carries system; 'once' (--once) is what the agents loop sends
// (no system while the sys loop is on); 'print-sys' is one sys payload. Takes an argv array or an options object.
export async function onePayload(input = {}) {
  const o = Array.isArray(input) ? parseArgs(input) : { ...parseArgs([]), ...input };
  const mode = o.mode ?? (o.printSys ? 'print-sys' : o.print ? 'print' : 'once');
  const now = o.now ?? Date.now;
  const sampler = o.sampler ?? createSampler({ topN: o.top });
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
  const o = { ...parseArgs([]), every: 30_000, sysEvery: SYS_EVERY * 1000, flowFile: null, ...opts };
  const sysOn = o.sysEvery > 0;
  let stopped = false, watching = false;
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
  const sys = async () => {
    while (!stopped) {
      try {
        if (!watching) {
          const r = await call(watchCommand(o.inbox), '', SYS_KILL_MS);
          const reply = parseReply(r.err ? '' : r.out);
          flowFrom(reply);
          if (reply.watching) log('mac reporter: a viewer is watching, sending system numbers');
          watching = reply.watching;
        }
        if (watching && !stopped) {
          kickUsage();
          const payload = { machine: o.machine, at: now(), system: sampler ? await sampler.sample() : null, usage: usageRows };
          const r = await call(pushCommand(o.inbox, o.machine, { watch: true, ext: 'sys' }), JSON.stringify(payload), SYS_KILL_MS);
          const reply = parseReply(r.err ? '' : r.out);
          if (!r.err) flowFrom(reply);
          watching = !r.err && reply.watching;
          if (!watching) log(r.err ? `mac reporter: system push failed: ${r.err}` : 'mac reporter: nobody watching, system numbers paused');
        }
      } catch (e) { watching = false; log(`mac reporter: ${e.message}`); }
      if (stopped) break;
      await wait(o.sysEvery, halt.signal);
    }
  };
  const done = Promise.all([agents(), sysOn ? sys() : null]);
  return { stop() { stopped = true; halt.abort(); }, done, state: () => ({ watching, sysOn }) };
}

async function main(argv) {
  const o = parseArgs(argv);
  const ssh = sshRunner(o.host);
  const sampler = createSampler({ topN: o.top }); // Δ 2026-12-13 (T-0122)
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
