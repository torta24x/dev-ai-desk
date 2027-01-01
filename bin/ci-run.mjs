#!/usr/bin/env node
// ci-run (T-0112 W2, plan 3.5): runs any command and records it for the Dev Desk CI tab.
//   ci-run [--kind <kind>] [--name <text>] [--ticket T-n] [--dir <runs dir>] -- <command> [args…]
// The command's output goes through byte for byte and is appended to <runs dir>/<id>/log.txt; run.json
// (schema v1, src/ci-schema.mjs) is written at start, on every stage marker and at the end. The wrapper exits
// with the command's own exit code (signal = 128 + n). Recording is best effort: when it fails, one line goes to
// stderr and the command still runs and its exit code still comes through.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, openSync, writeSync, closeSync, writeFileSync, renameSync, readFileSync } from 'node:fs';
import { homedir, hostname, userInfo, constants } from 'node:os';
import { join, resolve, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import { KINDS, normaliseRecord, prepushParser, preflightParser, genericParser } from '../src/ci-schema.mjs';
import { redactText, redactCommand } from '../src/ci-redact.mjs';
import { OLD_LOCAL } from '../src/connectors-contract.mjs';

const USAGE = 'usage: ci-run [--kind <kind>] [--name <text>] [--ticket T-n] [--dir <runs dir>] -- <command> [args…]';
const TICKET_RE = /^T-\d{1,6}$/;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function parseArgs(argv) {
  const opts = { kind: null, name: null, ticket: null, dir: null, command: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts.command = argv.slice(i + 1); break; }
    const m = /^--(kind|name|ticket|dir)(?:=(.*))?$/.exec(a);
    if (!m) { opts.command = argv.slice(i); break; } // the first non-option starts the command
    const v = m[2] ?? argv[++i];
    if (v === undefined) throw new Error(`--${m[1]} needs a value`);
    opts[m[1]] = v;
  }
  if (!opts.command.length) throw new Error('no command given');
  if (opts.kind !== null && !KINDS.includes(opts.kind)) throw new Error(`--kind must be one of ${KINDS.join(', ')}`);
  if (opts.ticket !== null && !TICKET_RE.test(opts.ticket)) throw new Error('--ticket must look like T-0112');
  return opts;
}

// Shell-style text of the command, for the record and the default name.
const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);

// The CI API serves name and command, so argv secrets never reach run.json: redactCommand (src/ci-redact.mjs)
// filters the joined command, so a secret in the argument after its tool word or flag (curl -u, sshpass -p,
// -H 'Authorization:' 'Bearer …', --db-pass x) is hidden too, and hands back one text per argument.
const safeCommandText = (argv) => redactCommand(argv).map(quote).join(' ');

function guessKind(text) {
  if (/ci:prepush|prepush\.sh/.test(text)) return 'prepush';
  if (/preflight/.test(text)) return 'preflight';
  if (/ci:replay|replay\.mjs/.test(text)) return 'replay';
  if (/dev-nightly/.test(text)) return 'nightly';
  return 'gate';
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

// /proc/<pid>/stat after comm: comm (field 2) can hold spaces and brackets, so split after its LAST ')'.
// The values then start at field 3: field 4 (ppid) is [1], field 22 (starttime, guards pid reuse) is [19].
const statFields = (pid) => { const t = readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/); };
function pidStart() {
  try { const v = Number(statFields('self')[19]); return Number.isInteger(v) && v >= 0 ? v : null; } catch { return null; }
}

// A git pre-push hook somewhere above us: look at a few ancestors' command lines.
function underPrePush() {
  let pid = process.ppid;
  for (let i = 0; i < 4 && pid > 1; i++) {
    try {
      if (readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('pre-push')) return true;
      pid = Number(statFields(pid)[1]);
    } catch { return false; }
  }
  return false;
}

// Who started it (plan D9): Claude env = agent; inside a git hook = hook; a terminal = shell; else cron.
function starterOf(env, { ticket, tty, prePush }) {
  const claude = Boolean(env.CLAUDE_CODE_SESSION_ID || env.CLAUDE_PID || env.AI_AGENT);
  const hook = prePush || Boolean(env.GIT_DIR && (env.GIT_INDEX_FILE || env.GIT_EXEC_PATH));
  let user = env.USER || null;
  if (!user) { try { user = userInfo().username; } catch { user = null; } }
  return {
    via: claude ? 'agent' : hook ? 'hook' : tty ? 'shell' : 'cron',
    user, session: env.CLAUDE_CODE_SESSION_ID || null, agent: env.AI_AGENT || null,
    ticket: [ticket, env.DESK_TICKET, env.CI_RUN_TICKET].find((v) => v && TICKET_RE.test(v)) ?? null,
  };
}

function git(cwd, args) {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim() || null; } catch { return null; }
}

function parserFor(kind) {
  if (kind === 'prepush') return prepushParser();
  if (kind === 'preflight') return preflightParser();
  return genericParser(); // `== title` and `::group::` lines; a command with neither gets no steps
}

// Every write is best effort: the first failure turns recording off with one stderr line, the command goes on.
class Recorder {
  constructor(runsDir, record) {
    this.record = record; this.on = true; this.logFd = null; this.folder = null;
    try {
      mkdirSync(runsDir, { recursive: true, mode: 0o700 });
      for (let n = 1; ; n++) {
        const id = n === 1 ? record.id : `${record.id}-${n}`;
        try { mkdirSync(join(runsDir, id), { mode: 0o700 }); record.id = id; break; } catch (e) { if (e.code !== 'EEXIST' || n > 50) throw e; }
      }
      this.folder = join(runsDir, record.id);
      this.logFd = openSync(join(this.folder, 'log.txt'), 'a', 0o600);
      if (!normaliseRecord(record, { folder: record.id }).ok) throw new Error('record is not valid schema v1');
      this.save();
    } catch (e) { this.fail(e); }
  }
  fail(e) {
    if (!this.on) return;
    this.on = false;
    process.stderr.write(`ci-run: recording off (${e.code ?? e.message}); the command runs as usual\n`);
  }
  log(buf) {
    if (!this.on) return;
    try { let off = 0; while (off < buf.length) off += writeSync(this.logFd, buf, off); } catch (e) { this.fail(e); }
  }
  // Atomic (tmp + rename): a reader never sees half a file.
  save() {
    if (!this.on) return;
    try {
      const tmp = join(this.folder, 'run.json.tmp');
      writeFileSync(tmp, `${JSON.stringify(this.record, null, 2)}\n`, { mode: 0o600 });
      renameSync(tmp, join(this.folder, 'run.json'));
    } catch (e) { this.fail(e); }
  }
  close() { if (this.logFd !== null) { try { closeSync(this.logFd); } catch {} this.logFd = null; } }
}

// Where the desk of this machine reads runs (src/server.mjs, src/ci.mjs): ci.runsDir of its one config, else ci-runs in its data folder.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
function deskRuns(env = process.env) {
  const home = env.DESK_HOME || null; let dir = null;
  try { dir = JSON.parse(readFileSync(env.DESK_CONFIG || join(home ?? ROOT, 'config.json'), 'utf8')).ci?.runsDir; } catch { /* no config, or not readable */ }
  if (typeof dir !== 'string' || !dir) return join(home ?? join(ROOT, 'data'), 'ci-runs');
  return dir === '~' || dir.startsWith('~/') ? join(homedir(), dir.slice(1)) : resolve(ROOT, dir);
}

function main(argv) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { process.stderr.write(`ci-run: ${e.message}\n${USAGE}\n`); process.exitCode = 2; return; }

  const raw = opts.command.map(quote).join(' ');
  const kind = opts.kind ?? guessKind(raw);
  const text = safeCommandText(opts.command);
  const runsDir = resolve(opts.dir ?? process.env.CI_RUNS_DIR ?? deskRuns());
  const cwd = process.cwd();
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  const sha = git(cwd, ['rev-parse', 'HEAD']);
  const branch = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const started = new Date();
  const name = (opts.name !== null ? redactText(opts.name) : text).slice(0, 80);
  const job = { key: 'run', name, group: name, state: 'running', startedAt: started.toISOString(), endedAt: null, seconds: null, approx: false, log: 'log.txt', steps: [] };
  // 2027-01-01 (T-0425): OLD_LOCAL = made on this machine; the desk shows it under the name that the machine has now (ci-records.mjs).
  const record = {
    schema: 1, id: `${kind}-${stamp(started)}-${process.pid}`, source: OLD_LOCAL, kind, name,
    repo: top ? basename(top) : null, cwd,
    branch: branch && branch !== 'HEAD' ? branch : null, sha: sha && /^[0-9a-f]{40}$/.test(sha) ? sha : null,
    command: text.slice(0, 4000),
    starter: starterOf(process.env, { ticket: opts.ticket, tty: Boolean(process.stdin.isTTY || process.stderr.isTTY), prePush: underPrePush() }),
    host: hostname(), pid: process.pid, pidStart: pidStart(),
    state: 'running', startedAt: started.toISOString(), endedAt: null, exit: null, note: null,
    jobs: [job],
  };
  const rec = new Recorder(runsDir, record);

  // Steps from the stage parser's events. A parser 'cancelled' end (signal) is a failed step with why "cancelled"
  // (steps have no cancelled state). A second end for a step already ended (preflight FAIL* advisory) adds its why.
  const parser = parserFor(kind);
  const endStep = (s, state, why, at, offset) => {
    Object.assign(s, { state, why, endedAt: new Date(at).toISOString(), seconds: Math.max(0, (at - Date.parse(s.startedAt)) / 1000), logTo: offset });
  };
  const apply = (events) => {
    if (!events.length) return;
    for (const ev of events) {
      if (ev.type === 'start') {
        job.steps.push({ index: job.steps.length, name: redactText(ev.name), state: 'running', startedAt: new Date(ev.at).toISOString(), endedAt: null, seconds: null, exit: null, why: null, logFrom: ev.offset, logTo: null });
        continue;
      }
      const s = job.steps.findLast((x) => x.name === redactText(ev.name));
      if (!s) continue;
      if (s.state !== 'running') { if (ev.why && !(s.why ?? '').includes(ev.why)) s.why = s.why ? `${s.why}; ${ev.why}` : ev.why; continue; }
      if (ev.state === 'cancelled') endStep(s, 'failed', 'cancelled', ev.at, ev.offset);
      else endStep(s, ev.state, ev.why ? redactText(ev.why) : null, ev.at, ev.offset);
    }
    rec.save();
  };

  // stdin: a pipe (a git hook's ref list) is passed on; a terminal is not, since the command runs in its own
  // process group and a terminal read from there would stop it.
  let logBytes = 0; let finished = false; let gotSignal = null;
  const decoder = new StringDecoder('utf8'); let carried = 0; // stdout bytes the decoder still holds back
  let child;
  // First signal: forward to the command's group. Second: SIGKILL the group. Defined before the spawn, since a
  // spawn that throws at once goes straight to finish(), which unhooks these.
  const killGroup = (sig) => { if (child?.pid) { try { process.kill(-child.pid, sig); } catch {} } };
  const onSignal = (sig) => { if (gotSignal) { killGroup('SIGKILL'); return; } gotSignal = sig; killGroup(sig); };
  try {
    child = spawn(opts.command[0], opts.command.slice(1), { detached: true, stdio: [process.stdin.isTTY ? 'ignore' : 'inherit', 'pipe', 'pipe'] });
  } catch (e) { finish(127, null, e); return; }

  // A reader that goes away (`ci-run … | head -1`) gives EPIPE on our own stdout: from then on that stream is
  // dropped, while logging, the record and the command's exit code go on (the command itself is not touched).
  const pipe = (stream, out, isStdout) => {
    let gone = false;
    out.on('error', () => { gone = true; stream.resume(); });
    stream.on('data', (buf) => {
      if (!gone && !out.write(buf)) { stream.pause(); out.once('drain', () => stream.resume()); }
      const start = logBytes - carried; // where this stdout text starts in log.txt
      rec.log(buf); logBytes += buf.length;
      if (!isStdout) return;
      // Markers come on stdout; stderr bytes in between only shift offsets, they never split a stdout line here.
      const txt = decoder.write(buf);
      carried += buf.length - Buffer.byteLength(txt);
      if (txt) apply(parser.push(txt, Date.now(), start));
    });
  };
  pipe(child.stdout, process.stdout, true);
  pipe(child.stderr, process.stderr, false);

  for (const s of SIGNALS) process.on(s, onSignal);

  child.on('error', (e) => finish(e.code === 'ENOENT' ? 127 : 126, null, e));
  // The run ends when the command itself exits. Leftovers of its group (a background job or a dev server still
  // holding our pipes) would keep 'close' away for ever: on cancel they are SIGKILLed at once, otherwise after a
  // 500 ms grace for the last output; if the pipes still do not close, they are dropped. The exit code is the command's.
  const GRACE_MS = 500;
  child.on('exit', (code, signal) => {
    if (gotSignal) killGroup('SIGKILL');
    setTimeout(() => {
      if (finished) return;
      killGroup('SIGKILL');
      setTimeout(() => { if (finished) return; child.stdout.destroy(); child.stderr.destroy(); finish(code, signal); }, GRACE_MS).unref();
    }, gotSignal ? 0 : GRACE_MS).unref();
  });
  child.on('close', (code, signal) => finish(code, signal));

  function finish(code, signal, err) {
    if (finished) return;
    finished = true;
    for (const s of SIGNALS) process.off(s, onSignal);
    if (err) process.stderr.write(`ci-run: cannot start ${opts.command[0]}: ${err.message}\n`);
    const exit = code ?? 128 + (constants.signals[signal] ?? 0);
    // Cancelled only when the wrapper itself was signalled; a command killed from outside (SIGKILL, OOM) failed.
    const cancelled = Boolean(gotSignal);
    const at = Date.now();
    const tail = decoder.end(); // a cut UTF-8 sequence at the very end, already in the log
    if (tail) apply(parser.push(tail, at, logBytes - Buffer.byteLength(tail)));
    apply(parser.end(cancelled ? null : exit, at));
    const state = cancelled ? 'cancelled' : exit === 0 ? 'passed' : 'failed';
    const ended = new Date(at).toISOString();
    Object.assign(job, { state, endedAt: ended, seconds: (at - started.getTime()) / 1000 });
    Object.assign(record, { state, endedAt: ended, exit, note: err ? `could not start: ${err.code ?? err.message}`.slice(0, 500) : null });
    rec.save(); rec.close();
    process.exitCode = exit;
  }
}

main(process.argv.slice(2));
