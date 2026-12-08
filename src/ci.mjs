// CI tab collector (T-0112, plan sections 3 and 7): reads the files QServer's CI runners already write and turns
// them into run records of schema v1 (src/ci-schema.mjs). No store, no timer: the index is rebuilt on demand at most
// every 5 s (rescanMs), each file parsed once per size:mtime. Read-only by design: files are only ever opened for
// reading, nothing is created, renamed or deleted (DCI-T9 pins the tree byte-equal after every route).
import { readdirSync, lstatSync, statSync, realpathSync, openSync, closeSync, fstatSync, readSync, constants } from 'node:fs';
import { join, basename, dirname, sep } from 'node:path';
import os from 'node:os';
import { normaliseRecord, jobKey, ID_RE, KEY_RE } from './ci-schema.mjs';
import { scrubRecord } from './ci-redact.mjs';

export const CI_DEFAULTS = Object.freeze({
  publicLogs: true, runsDir: '~/code/my-ops/ci-runs',
  replayRoots: ['~/code/AC_ERP/testing/reports/ci', '~/code/my-ops/worktrees/*/testing/reports/ci'],
  replayHome: '~/.cache/ag-ci-replay', nightlyDir: '~/code/my-ops/dev-nightly/logs',
  days: 14, limit: 200, loadLimit: 18, listMs: 10000, runMs: 5000, tailMs: 2000,
  tailBytes: 262144, downloadMaxBytes: 209715200, rescanMs: 5000,
});
// Section 7 caps: a report or run.json over 2 MB is skipped, a log over 64 MB gets no step offsets, 2000 entries per root.
const MAX_JSON = 2 * 1024 * 1024; const MAX_SCAN = 64 * 1024 * 1024; const MAX_ENTRIES = 2000;
const DIED = 'runner died, no verdict';
const LIVE = new Set(['running', 'queued']);

// /proc/<pid>/stat: the comm field (2) may hold spaces and brackets, so fields are counted after its LAST `)`.
// starttime is field 22 = the 20th value after it.
export function parsePidStart(text) {
  const s = String(text ?? ''); const i = s.lastIndexOf(')');
  if (i < 0) return null;
  const v = Number(s.slice(i + 1).trim().split(/\s+/)[19]);
  return Number.isSafeInteger(v) ? v : null;
}

const decoder = () => new TextDecoder('utf-8');
const realOrNull = (p) => { try { return realpathSync(p); } catch { return null; } };
const inside = (real, root) => Boolean(real && root && (real === root || real.startsWith(root + sep)));
// A run folder as found at scan (A3/A4 of the W1 adversarial check): a real directory, not a symlink, whose realpath
// sits inside its source root's realpath. Its dev:ino and realpath are kept so a later swap is refused at open.
// isRoot: the folder IS the configured root (nightly), which may itself be reached through a symlink.
function pinFolder(folder, rootReal, isRoot = false) {
  try {
    const st = isRoot ? statSync(folder) : lstatSync(folder);
    if (!st.isDirectory()) return null;
    const real = realpathSync(folder);
    return inside(real, rootReal) ? { real, dev: st.dev, ino: st.ino, isRoot, rootReal } : null;
  } catch { return null; }
}
const isFile = (p) => { try { return lstatSync(p).isFile(); } catch { return false; } };
const lsdir = (dir) => { try { return readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
// A small regular file read whole through a no-follow fd; null when it is not a regular file or over max.
function readSmall(file, max) {
  const st = lstatSync(file);
  if (!st.isFile() || st.size > max) return null;
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const buf = Buffer.alloc(st.size); let n = 0;
    while (n < st.size) { const r = readSync(fd, buf, n, st.size - n, n); if (!r) break; n += r; }
    return buf.subarray(0, n);
  } finally { closeSync(fd); }
}
// Bytes [start, end) of a regular file, through a no-follow fd.
function readRange(file, start, end) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const buf = Buffer.alloc(Math.max(0, end - start)); let n = 0;
    while (n < buf.length) { const r = readSync(fd, buf, n, buf.length - n, start + n); if (!r) break; n += r; }
    return buf.subarray(0, n);
  } finally { closeSync(fd); }
}
// One parse per file per size:mtime (as src/activity.mjs does).
function memo(cache, file, st, parse) {
  const key = `${st.size}:${st.mtimeMs}`; const hit = cache.get(file);
  if (hit?.key === key) return hit.value;
  const value = parse(); cache.set(file, { key, value }); return value;
}
// Lines of a buffer with their byte ranges: { start, end (after the newline), text (without it) }.
function linesOf(buf) {
  const out = []; let at = 0; const dec = decoder();
  while (at < buf.length) {
    const nl = buf.indexOf(10, at); const stop = nl < 0 ? buf.length : nl + 1;
    out.push({ start: at, end: stop, text: dec.decode(buf.subarray(at, nl < 0 ? buf.length : nl)).replace(/\r$/, '') });
    at = stop;
  }
  return out;
}

// ---- replay job logs: step sections (plan 3.2, S2) -------------------------------------------------------
// Matched by order and kind, never by label text against the report: a skipped or refused row takes one single
// marker line; a run row takes its `── run` line through its closing `── ok|RED|WARN … exit n` line (which may sit
// mid-line); a uses row takes its single marker plus any following single ok/RED line of the same label
// (setup-node prints two). Anything that does not add up = no offsets for the job (whole-log view).
const RUN = /^── run {3}(.*)$/;
const SINGLE = /^── (ok |RED |WARN|skip) +(.*)$/;
const CLOSE = /── (ok |RED |WARN) +.*? {2}exit -?\d+/;
const labelOf = (rest) => rest.replace(/ {2}\(.*\)$/, '');
// base: where buf starts in the file (a growing log is scanned from where the last scan stopped, F5).
function scanJobLog(buf, base = 0, name = null) {
  const tokens = []; let jobName = name;
  for (const l of linesOf(buf).map((x) => ({ ...x, start: x.start + base, end: x.end + base }))) {
    if (jobName === null) { const j = /^══ job (.+?) ·/.exec(l.text); if (j) { jobName = j[1]; continue; } }
    let m;
    if ((m = RUN.exec(l.text))) tokens.push({ kind: 'run', label: m[1], start: l.start, end: l.end });
    else if (CLOSE.test(l.text)) tokens.push({ kind: 'close', start: l.start, end: l.end });
    else if ((m = SINGLE.exec(l.text))) tokens.push({ kind: 'single', word: m[1].trim(), label: labelOf(m[2]), start: l.start, end: l.end });
  }
  return { tokens, jobName };
}
const NO_SECTIONS = Object.freeze({ sections: null, open: null });
// rows: the report's steps. Returns { sections: [{ from, to }] | null, open: { label, from } | null }.
function sectionsFor(tokens, rows) {
  const sections = []; let i = 0;
  for (const row of rows) {
    const t = tokens[i];
    if (!t) return NO_SECTIONS;
    if (typeof row?.skipped === 'string') {
      if (t.kind !== 'single') return NO_SECTIONS;
      sections.push({ from: t.start, to: t.end }); i += 1; continue;
    }
    if (t.kind === 'run') {
      let k = i + 1;
      while (tokens[k] && tokens[k].kind !== 'close') { if (tokens[k].kind === 'run') return NO_SECTIONS; k += 1; }
      if (!tokens[k]) return NO_SECTIONS;
      sections.push({ from: t.start, to: tokens[k].end }); i = k + 1; continue;
    }
    if (t.kind === 'single' && t.word !== 'skip') {
      let k = i + 1;
      while (tokens[k]?.kind === 'single' && tokens[k].word !== 'skip' && tokens[k].label === t.label) k += 1;
      sections.push({ from: t.start, to: tokens[k - 1].end }); i = k; continue;
    }
    return NO_SECTIONS;
  }
  const rest = tokens.slice(i);
  if (!rest.length) return { sections, open: null };
  // The step that still runs: its `── run` line has no closing line yet.
  if (rest[0].kind === 'run' && rest.slice(1).every((t) => t.kind === 'single')) return { sections, open: { label: rest[0].label, from: rest[0].start } };
  return NO_SECTIONS;
}

// ---- nightly logs (plan 3.3) --------------------------------------------------------------------------------
const NIGHTLY_FILE = /^dev-nightly-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})\.log$/;
const STAGE = /^== (.*) \((\d{2}):(\d{2}):(\d{2})\)$/;
const FETCH_FAILED = /fetch from gh failed — stopping/;
const LOCKED = /another dev-nightly run holds the lock — exiting/;
const stepFailed = (text) => /replay exit [1-9]\d*/.test(text) || /— stopping/.test(text) || /failed[ \t]*$/m.test(text) || /could not reach/.test(text);
function parseNightly(buf, startMs) {
  const lines = linesOf(buf); const marks = []; let dayShift = 0; let lastSec = null;
  const day0 = new Date(startMs); day0.setHours(0, 0, 0, 0);
  for (const l of lines) {
    const m = STAGE.exec(l.text);
    if (!m) continue;
    const sec = Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]);
    if (lastSec !== null && sec < lastSec) dayShift += 1; // past midnight
    lastSec = sec;
    const d = new Date(day0); d.setDate(d.getDate() + dayShift); d.setHours(Number(m[2]), Number(m[3]), Number(m[4]), 0);
    marks.push({ title: m[1], at: d.getTime(), start: l.start });
  }
  const sections = marks.map((k, i) => decoder().decode(buf.subarray(k.start, marks[i + 1]?.start ?? buf.length)));
  return { marks, sections, size: buf.length, sha: /^dev = ([0-9a-f]{40})\b/m.exec(decoder().decode(buf))?.[1] ?? null,
    lastLine: [...lines].reverse().find((l) => l.text.trim())?.text ?? '' };
}

// ---- the collector -----------------------------------------------------------------------------------------
// config: the `ci` block (missing keys take CI_DEFAULTS). now() drives the rescan and every mtime window;
// procRoot is /proc (a fake tree in tests); statFile gives log birthtimes and mtimes; tickets() the board's tickets.
export function openCi(config = {}, { home = os.homedir(), now = Date.now, procRoot = '/proc', statFile = statSync, tickets = () => [], loadavg = os.loadavg, threads = os.availableParallelism } = {}) {
  const cfg = { ...CI_DEFAULTS, ...(config ?? {}) };
  const tilde = (p) => (typeof p === 'string' && (p === '~' || p.startsWith('~/')) ? join(home, p.slice(1)) : p);
  // A root may hold `*` as a whole path segment (every worktree): expanded one level, sorted, capped.
  const expand = (p) => {
    if (typeof p !== 'string' || !p) return [];
    const parts = tilde(p).split(sep); let found = [parts[0] === '' ? sep : parts[0]];
    for (const part of parts.slice(1)) {
      if (!part) continue;
      if (part !== '*') { found = found.map((f) => join(f, part)); continue; }
      found = found.flatMap((f) => lsdir(f).filter((e) => e.isDirectory()).map((e) => e.name).sort().slice(0, MAX_ENTRIES).map((n) => join(f, n)));
    }
    return found;
  };
  const caches = { report: new Map(), nightly: new Map(), record: new Map(), joblog: new Map() };
  let index = null; let scanning = null;

  const alive = (pid, pidStart) => {
    if (!Number.isInteger(pid) || pid < 1) return false;
    let stat; try { stat = readSmall(join(procRoot, String(pid), 'stat'), 64 * 1024); } catch { return false; }
    if (!stat) return false;
    return pidStart === null || pidStart === undefined || parsePidStart(stat.toString('utf8')) === pidStart;
  };
  const birth = async (file) => { try { const st = await statFile(file); return st && st.birthtimeMs > 0 ? st.birthtimeMs : null; } catch { return null; } };
  const mtimeOf = async (file) => { try { return (await statFile(file)).mtimeMs; } catch { return null; } };
  // A job log's marker tokens. F5: a log that only grew (same file, longer) is read from the end of its last whole
  // line, not again from byte 0; an unfinished last line is scanned each time but not kept.
  async function jobLog(file) {
    let st; try { st = lstatSync(file); } catch { return null; }
    if (!st.isFile()) return null;
    if (st.size > MAX_SCAN) return { tokens: [], jobName: null };
    const hit = caches.joblog.get(file); const same = hit && hit.dev === st.dev && hit.ino === st.ino;
    if (same && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.value;
    try {
      const grew = same && st.size >= hit.parsedTo;
      const base = grew ? hit.parsedTo : 0;
      const buf = readRange(file, base, st.size); const whole = buf.lastIndexOf(10) + 1;
      const done = scanJobLog(buf.subarray(0, whole), base, grew ? hit.jobName : null);
      const tokens = grew ? hit.tokens.concat(done.tokens) : done.tokens;
      const open = scanJobLog(buf.subarray(whole), base + whole, done.jobName);
      const value = { tokens: open.tokens.length ? tokens.concat(open.tokens) : tokens, jobName: open.jobName };
      caches.joblog.set(file, { dev: st.dev, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, parsedTo: base + whole, tokens, jobName: done.jobName, value });
      return value;
    } catch { caches.joblog.delete(file); return null; }
  }

  // ---- source: replay reports (plan 3.2)
  async function replayRuns(ctx) {
    const rhome = tilde(cfg.replayHome); let last = null;
    try { const raw = readSmall(join(rhome, 'last.json'), MAX_JSON); if (raw) last = JSON.parse(raw.toString('utf8')); } catch { last = null; }
    let lastReal = null; try { if (last && typeof last.json === 'string') lastReal = realpathSync(last.json); } catch { lastReal = null; }
    const lastAlive = Boolean(last) && alive(last.pid, null);
    const stamp = (sha, kind) => typeof sha === 'string' && /^[0-9a-f]{40}$/i.test(sha) && isFile(join(rhome, kind, `${sha.toLowerCase()}.json`));
    const seen = new Map(); const out = [];
    for (const root of (Array.isArray(cfg.replayRoots) ? cfg.replayRoots : []).flatMap(expand)) {
      const rootReal = realOrNull(root); if (!rootReal) continue;
      const names = lsdir(root).filter((e) => e.isFile() && /^replay-\d{8}-\d{6}\.json$/.test(e.name)).map((e) => e.name).sort().slice(-MAX_ENTRIES);
      for (const name of names) {
        const file = join(root, name); let st; try { st = lstatSync(file); } catch { continue; }
        if (st.size > MAX_JSON) { ctx.skipped += 1; continue; }
        const report = memo(caches.report, file, st, () => {
          try { const v = JSON.parse(readSmall(file, MAX_JSON).toString('utf8')); return v && typeof v === 'object' && Array.isArray(v.jobs) ? v : null; } catch { return null; }
        });
        if (!report) { ctx.skipped += 1; continue; }
        const s = name.slice(7, 22); const n = (seen.get(s) ?? 0) + 1; seen.set(s, n);
        const id = `replay-${s}${n > 1 ? `-${n}` : ''}`; // same stamp in two roots: root order decides
        let real = null; try { real = realpathSync(file); } catch { real = null; }
        // Running = no verdict AND last.json names this report AND its pid is alive (plan 1.2).
        const running = report.result == null && lastAlive && real !== null && real === lastReal;
        // F5: a run that started before the days window (ci.days, at most 90) is listed from its report alone: none
        // of its job logs is opened, stat'ed or scanned (no step offsets, no log sizes; its logs still open on request).
        const light = !running && Date.parse(stampTime(s)) < now() - Math.min(90, Math.max(1, Number(cfg.days) || 14)) * 86400000;
        const built = await replayRecord({ id, file, root, rootReal, report, running, light, stamps: { green: stamp(report.sha, 'green'), tried: stamp(report.sha, 'tried') } });
        if (built) out.push(built); else ctx.skipped += 1;
      }
    }
    // Pending stages of a running run (dashed, "expected"), drawn from a finished run of the same workflow: the newest
    // one in the same checkout root (its workflow file is the same copy); else, from any root, the one with the most
    // jobs, a green one first, then the newest (a short red run would hide the stages still to come).
    const newer = (a, b) => (a.record.startedAt < b.record.startedAt ? 1 : a.record.startedAt > b.record.startedAt ? -1 : 0);
    for (const r of out.filter((x) => x.record.state === 'running')) {
      const done = out.filter((x) => x !== r && x.workflow === r.workflow && x.report.result && x.record.startedAt < r.record.startedAt);
      const prev = done.filter((x) => x.root === r.root).sort(newer)[0]
        ?? done.sort((a, b) => (b.record.jobs.length - a.record.jobs.length) || ((b.report.result === 'green') - (a.report.result === 'green')) || newer(a, b))[0];
      for (const j of prev?.record.jobs ?? []) {
        if (r.record.jobs.some((x) => x.key === j.key)) continue;
        r.record.jobs.push({ key: j.key, name: j.name, group: j.group, shard: j.shard, state: 'pending', startedAt: null, endedAt: null, seconds: null,
          approx: false, expected: true, log: null, steps: [], why: null, note: null });
      }
    }
    return out;
  }

  async function replayRecord({ id, file, root, rootReal, report, running, light = false, stamps }) {
    const s = basename(file).slice(7, 22); const folder = join(dirname(file), `replay-${s}`);
    // A run folder that is a symlink or leaves its root gives the run no logs at all (no offsets, no log route).
    const pin = pinFolder(folder, rootReal);
    const checkout = dirname(dirname(dirname(root))); // <checkout>/testing/reports/ci
    const inWorktrees = basename(dirname(checkout)) === 'worktrees';
    const result = report.result ?? null;
    const runState = result === 'green' ? 'passed' : result === 'red' ? 'failed' : result === 'interrupted' ? 'cancelled' : running ? 'running' : 'cancelled';
    const startedAt = typeof report.startedAt === 'string' && Date.parse(report.startedAt) ? report.startedAt : stampTime(s);
    const workflow = typeof report.workflow === 'string' ? report.workflow : '.github/workflows/ci.yml';
    const jobs = []; const extras = new Map(); let clock = Date.parse(startedAt);
    for (const j of report.jobs) {
      if (!j || typeof j.job !== 'string') return null;
      const key = jobKey(j.job); if (!key) return null;
      const logName = `${key}.log`; const logPath = join(folder, logName); // never the report's own `log` field (plan 3.2)
      const finished = j.result != null;
      const state = j.result === 'green' ? 'passed' : j.result === 'red' ? (j.continueOnError ? 'passed' : 'failed') : j.result === 'skipped' ? 'skipped'
        : j.result === 'interrupted' ? 'cancelled' : running ? 'running' : 'cancelled';
      const rows = Array.isArray(j.steps) ? j.steps : [];
      const steps = rows.map((r, i) => replayStep(r, i, j.continueOnError === true));
      const scan = pin && !light ? await jobLog(logPath) : null;
      if (scan) {
        const { sections, open } = sectionsFor(scan.tokens, rows);
        sections?.forEach((sec, i) => { steps[i].logFrom = sec.from; steps[i].logTo = sec.to; });
        if (open && !finished) steps.push({ index: steps.length, name: open.label, state: running ? 'running' : 'failed', why: running ? null : DIED, seconds: null, exit: null, logFrom: open.from, logTo: null });
      }
      const b = pin && !light && isFile(logPath) ? await birth(logPath) : null;
      const jobStart = b ?? clock; const secs = typeof j.seconds === 'number' && j.seconds >= 0 ? j.seconds : null;
      jobs.push({ key, name: j.job, state, startedAt: j.result === 'skipped' && b === null ? null : new Date(jobStart).toISOString(),
        endedAt: finished && secs !== null ? new Date(jobStart + secs * 1000).toISOString() : null, seconds: finished ? secs : null,
        approx: b === null, log: logName, steps });
      extras.set(key, { why: typeof j.why === 'string' ? j.why.slice(0, 500) : null, note: j.result === 'red' && j.continueOnError ? 'red, continue-on-error' : null });
      clock = jobStart + (secs ?? 0) * 1000;
    }
    // A job whose first step still runs is not in the report yet; its log file is (plan 1.2).
    if (result === null && pin && !light) {
      const known = new Set(jobs.map((j) => j.key));
      for (const e of lsdir(folder).filter((x) => x.isFile() && x.name.endsWith('.log')).map((x) => x.name).sort()) {
        const key = e.slice(0, -4); if (known.has(key) || !KEY_RE.test(key)) continue;
        const scan = await jobLog(join(folder, e)); if (!scan?.jobName || jobKey(scan.jobName) !== key) continue;
        const { open } = sectionsFor(scan.tokens, []);
        const b = await birth(join(folder, e));
        jobs.push({ key, name: scan.jobName, state: running ? 'running' : 'cancelled', startedAt: new Date(b ?? clock).toISOString(), endedAt: null, seconds: null,
          approx: b === null, log: e, steps: open ? [{ index: 0, name: open.label, state: running ? 'running' : 'failed', why: running ? null : DIED, logFrom: open.from, logTo: null }] : [] });
        extras.set(key, { why: null, note: null });
      }
    }
    const raw = { schema: 1, id, source: 'qserver', kind: 'replay', name: `ci:replay${workflow === '.github/workflows/ci.yml' ? '' : ` (${basename(workflow)})`}`,
      repo: inWorktrees ? 'AC_ERP' : basename(checkout), cwd: inWorktrees ? `worktrees/${basename(checkout)}` : basename(checkout),
      branch: typeof report.branch === 'string' ? report.branch : null,
      sha: typeof report.sha === 'string' && /^[0-9a-f]{40}$/i.test(report.sha) ? report.sha : null, command: 'pnpm ci:replay', starter: null, host: null,
      state: runState, startedAt, endedAt: result === null ? null : report.endedAt ?? null, note: result === null && !running ? DIED : null, stamps, jobs };
    const n = normaliseRecord(raw);
    if (!n.ok) return null;
    for (const j of n.record.jobs) Object.assign(j, extras.get(j.key));
    return { record: n.record, folder, pin, root, light, workflow, report, source: 'replay' };
  }
  function replayStep(r, i, soft = false) {
    const exit = Number.isInteger(r?.exit) ? r.exit : null; const skipped = typeof r?.skipped === 'string' ? r.skipped : null;
    const label = typeof r?.name === 'string' && r.name ? r.name : String(r?.command ?? `step ${i + 1}`).split('\n')[0];
    // Exit first (S1): a refused step has skipped text AND exit 2, and is a failure.
    const state = exit !== null ? (exit === 0 ? 'passed' : r.continueOnError || soft ? 'warned' : 'failed') : skipped !== null ? 'skipped' : 'pending';
    const why = [exit === 0 ? null : skipped, r?.timedOut ? 'timed out' : null].filter(Boolean).join('; ');
    return { index: Number.isInteger(r?.index) ? r.index : i, name: label.slice(0, 500), state, seconds: typeof r?.seconds === 'number' && r.seconds >= 0 ? r.seconds : null,
      exit, why: why ? why.slice(0, 500) : null, logFrom: null, logTo: null };
  }
  const stampTime = (s) => new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13), +s.slice(13, 15)).toISOString();

  // ---- source: dev-nightly logs (plan 3.3)
  async function nightlyRuns(ctx, runningShas) {
    const dir = tilde(cfg.nightlyDir); const out = [];
    for (const name of lsdir(dir).filter((e) => e.isFile() && NIGHTLY_FILE.test(e.name)).map((e) => e.name).sort().slice(-MAX_ENTRIES)) {
      const file = join(dir, name); let st; try { st = lstatSync(file); } catch { continue; }
      if (st.size > MAX_SCAN) { ctx.skipped += 1; continue; }
      const m = NIGHTLY_FILE.exec(name); const startMs = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime(); // server local time
      const p = memo(caches.nightly, file, st, () => { try { return parseNightly(readSmall(file, MAX_SCAN), startMs); } catch { return null; } });
      if (!p) { ctx.skipped += 1; continue; }
      const built = nightlyRecord({ id: `nightly-${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}`, name, p, startMs, mtime: (await mtimeOf(file)) ?? st.mtimeMs, runningShas });
      if (built) out.push(built); else ctx.skipped += 1;
    }
    return out;
  }
  // Heuristics over free text (plan 3.3); the page shows each step's own log so the owner can read the truth.
  function nightlyRecord({ id, name, p, startMs, mtime, runningShas }) {
    const t = now(); const steps = []; let state; let note = null; let endedAt = null;
    p.marks.forEach((k, i) => {
      if (k.title === 'done') return;
      const next = p.marks[i + 1];
      const verdict = FETCH_FAILED.test(k.title) || LOCKED.test(k.title); // marker lines that are verdicts themselves (S4)
      steps.push({ index: steps.length, name: k.title, state: LOCKED.test(k.title) ? 'skipped' : (verdict || stepFailed(p.sections[i])) ? 'failed' : 'passed',
        why: LOCKED.test(k.title) ? 'another run held the lock' : null, seconds: next ? Math.max(0, (next.at - k.at) / 1000) : verdict ? 0 : null,
        exit: null, logFrom: k.start, logTo: next ? next.start : p.size, at: k.at });
    });
    const done = p.marks.find((k) => k.title === 'done'); const lock = p.marks.find((k) => LOCKED.test(k.title));
    const fetchFailed = p.marks.find((k) => FETCH_FAILED.test(k.title));
    if (lock) { state = 'cancelled'; note = 'another run held the lock'; endedAt = lock.at; }
    else if (fetchFailed) { state = 'failed'; endedAt = fetchFailed.at; }
    else if (done) { state = steps.some((s) => s.state === 'failed') ? 'failed' : 'passed'; endedAt = done.at; }
    else if (/waiting \(try/.test(p.lastLine) && t - mtime < 6 * 60 * 1000) state = 'queued'; // the script sleeps 300 s between tries
    else if (t - mtime < 15 * 60 * 1000 || (p.sha && runningShas.has(p.sha))) state = 'running';
    else { state = 'cancelled'; note = 'no done line'; }
    const last = steps[steps.length - 1];
    if (last && !done && !lock && !fetchFailed) {
      if (LIVE.has(state)) last.state = 'running';
      else if (last.state !== 'failed') { last.state = 'failed'; last.why = 'no done line'; }
    }
    const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());
    const raw = { schema: 1, id, source: 'qserver', kind: 'nightly', name: 'dev-nightly', repo: 'AC_ERP', cwd: null, branch: 'dev', sha: p.sha,
      command: 'dev-nightly.sh', starter: { via: 'cron' }, host: null, state, startedAt: iso(startMs), endedAt: iso(endedAt), note,
      jobs: [{ key: 'nightly', name: 'nightly', group: 'nightly', state, startedAt: iso(startMs), endedAt: iso(endedAt), log: name, steps: steps.map(({ at, ...x }) => x) }] };
    const n = normaliseRecord(raw);
    if (!n.ok) return null;
    const job = n.record.jobs[0]; Object.assign(job, { why: null, note: null });
    job.steps.forEach((x, i) => { x.startedAt = iso(steps[i].at); });
    return { record: n.record, folder: dir(), pin: pinFolder(dir(), realOrNull(dir()), true), source: 'nightly' };
  }
  const dir = () => tilde(cfg.nightlyDir);

  // ---- source: ci-run records (plan 3.4)
  function recordRuns(ctx) {
    const runs = tilde(cfg.runsDir); const out = []; const runsReal = realOrNull(runs);
    for (const name of lsdir(runs).filter((e) => e.isDirectory()).map((e) => e.name).sort().slice(-MAX_ENTRIES)) {
      const file = join(runs, name, 'run.json'); let st; try { st = lstatSync(file); } catch { continue; } // no run.json = not a run
      if (!st.isFile() || st.size > MAX_JSON) { ctx.skipped += 1; continue; }
      const n = memo(caches.record, file, st, () => { try { return normaliseRecord(readSmall(file, MAX_JSON).toString('utf8'), { folder: name }); } catch { return { ok: false, why: 'unreadable' }; } });
      if (!n.ok) { ctx.skipped += 1; continue; }
      const record = structuredClone(n.record);
      for (const j of record.jobs) Object.assign(j, { why: null, note: null });
      // A live state is believed only while its pid lives AND is the same process (pidStart guards pid reuse).
      if (LIVE.has(record.state) && !alive(record.pid, record.pidStart)) {
        record.state = 'cancelled'; record.note = DIED;
        for (const j of record.jobs) if (LIVE.has(j.state) || j.state === 'pending') j.state = 'cancelled';
      }
      out.push({ record, folder: join(runs, name), pin: pinFolder(join(runs, name), runsReal), source: 'record' });
    }
    return out;
  }

  // ---- the index: every source, merged (3.4), starters and tickets filled in (D9)
  async function scan() {
    const ctx = { skipped: 0 };
    const replays = await replayRuns(ctx);
    const runningShas = new Set(replays.filter((r) => r.record.state === 'running' && r.record.sha).map((r) => r.record.sha));
    const nightlies = await nightlyRuns(ctx, runningShas);
    const records = recordRuns(ctx);
    // An open window reaches now only while the run lives; a dead one ends at its last known step.
    const end = (r) => (r.endedAt ? Date.parse(r.endedAt) : LIVE.has(r.state) ? now()
      : Math.max(Date.parse(r.startedAt), ...r.jobs.flatMap((j) => j.steps.map((s) => (s.startedAt ? Date.parse(s.startedAt) : 0)))));
    const inside = (r, outer, slackMs = 0) => Date.parse(r.startedAt) >= Date.parse(outer.startedAt) - slackMs && Date.parse(r.startedAt) <= end(outer);
    const kept = [];
    for (const rec of records) {
      const r = rec.record;
      // A wrapped `pnpm ci:replay` (or dev-nightly) and the report it wrote are one row: the report's jobs and logs,
      // the wrapper's starter and command. A nightly file name has minutes only, hence 60 s of slack.
      const twin = r.kind === 'replay' ? replays.find((x) => !x.merged && x.record.sha && x.record.sha === r.sha && inside(x.record, r))
        : r.kind === 'nightly' ? nightlies.find((x) => !x.merged && (!x.record.sha || !r.sha || x.record.sha === r.sha) && inside(x.record, r, 60_000)) : null;
      if (twin) { twin.merged = true; twin.record.starter = r.starter; twin.record.command = r.command; continue; }
      kept.push(rec);
    }
    for (const x of replays) {
      if (x.merged) continue;
      if (nightlies.some((n) => n.record.sha && n.record.sha === x.record.sha && inside(x.record, n.record)))
        x.record.starter = { via: 'cron', user: null, session: null, agent: 'dev-nightly', ticket: null };
    }
    let board = []; try { board = (await tickets()) ?? []; } catch { board = []; }
    const byId = new Map();
    for (const e of [...replays, ...nightlies, ...kept]) {
      if (byId.has(e.record.id)) { ctx.skipped += 1; continue; }
      const r = e.record;
      if (!r.starter.ticket && r.branch && Array.isArray(board)) {
        const t = board.find((k) => k && typeof k.branch === 'string' && k.branch === r.branch && /^T-\d{1,6}$/.test(k.key));
        if (t) r.starter.ticket = t.key;
      }
      r.ticketKey = r.starter.ticket ?? null;
      scrubRecord(r); // B1: free text (command, names, note, why) is filtered once, at index time, for every answer
      // The server user's home is not shown (no absolute path of this machine leaves the server).
      if (typeof r.cwd === 'string' && (r.cwd === home || r.cwd.startsWith(home + sep))) r.cwd = `~${r.cwd.slice(home.length)}`;
      else if (typeof r.cwd === 'string' && r.cwd.startsWith('/')) r.cwd = basename(r.cwd) || null; // elsewhere: its last folder name only (A18)
      byId.set(r.id, e);
    }
    return { at: now(), byId, skipped: ctx.skipped };
  }
  async function current() {
    const t = now();
    if (index && t >= index.at && t - index.at < Number(cfg.rescanMs)) return index;
    if (!scanning) scanning = scan().then((x) => { index = x; return x; }).finally(() => { scanning = null; });
    return scanning;
  }

  const logPath = (entry, job) => (typeof job.log === 'string' && job.log && !/[/\\\0]/.test(job.log) && job.log !== '.' && job.log !== '..' ? join(entry.folder, job.log) : null);
  // Seconds of what still runs are worked out at answer time (plan 3.1), on a copy so the index stays as scanned.
  function live(entry) {
    const e = entry;
    const t = now(); const r = structuredClone(entry.record);
    r.seconds = LIVE.has(r.state) ? Math.max(0, (t - Date.parse(r.startedAt)) / 1000)
      : r.endedAt ? Math.max(0, (Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 1000) : null;
    r.approx = r.jobs.some((j) => j.approx && LIVE.has(j.state));
    for (const j of r.jobs) {
      if (LIVE.has(j.state) && j.startedAt) j.seconds = Math.max(0, (t - Date.parse(j.startedAt)) / 1000);
      let clock = j.startedAt ? Date.parse(j.startedAt) : null;
      for (const s of j.steps) {
        if (s.state === 'running' && clock !== null) s.seconds = Math.max(0, (t - (s.startedAt ? Date.parse(s.startedAt) : clock)) / 1000);
        if (clock !== null) clock += (s.seconds ?? 0) * 1000;
      }
      const p = logPath(entry, j); j.logSize = null;
      if (p && e.pin && !e.light) { try { const st = lstatSync(p); j.logSize = st.isFile() ? st.size : null; } catch { j.logSize = null; } }
    }
    return r;
  }

  // A job's log, opened for reading only after the section 7 checks: the path comes from the index, never from the
  // request; the run folder must still be the very folder pinned at scan (same dev:ino and realpath, not a symlink,
  // inside its root); the log must be a regular file (lstat, no symlink, no fifo) directly in it. lstat before and
  // after the open and the fd's own fstat must agree, so a folder or file swapped between check and open is refused.
  function openChecked(entry, job) {
    const p = logPath(entry, job); const pin = entry.pin; if (!p || !pin) return null;
    const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
    const folderNow = () => { const st = pin.isRoot ? statSync(entry.folder) : lstatSync(entry.folder); return st.isDirectory() && same(st, pin) && realpathSync(entry.folder) === pin.real; };
    let fd = null;
    try {
      if (!folderNow() || !inside(pin.real, pin.rootReal)) return null;
      if (entry.source === 'nightly' && !NIGHTLY_FILE.test(basename(p))) return null;
      const before = lstatSync(p); if (!before.isFile()) return null;
      if (dirname(realpathSync(p)) !== pin.real) return null;
      fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const fst = fstatSync(fd); const after = lstatSync(p);
      if (fst.isFile() && after.isFile() && same(fst, before) && same(after, before) && folderNow()) return { fd, size: fst.size };
      closeSync(fd); return null;
    } catch {
      if (fd !== null) try { closeSync(fd); } catch { /* closed already */ }
      return null;
    }
  }

  return {
    config: cfg, now,
    async list() { const x = await current(); return { runs: [...x.byId.values()].map(live), skipped: x.skipped }; },
    async get(id) {
      if (typeof id !== 'string' || !ID_RE.test(id)) return null;
      const e = (await current()).byId.get(id); return e ? live(e) : null;
    },
    // { fd, size, running, key, name } of one job's log, or null (unknown id or key, no file, a check failed). The caller closes fd.
    async openLog(id, key) {
      if (typeof id !== 'string' || !ID_RE.test(id) || typeof key !== 'string' || !KEY_RE.test(key)) return null;
      const e = (await current()).byId.get(id); const job = e?.record.jobs.find((j) => j.key === key);
      if (!job || job.expected) return null;
      const h = openChecked(e, job); if (!h) return null;
      return { ...h, key, name: job.name, running: LIVE.has(job.state) };
    },
    // The keys of a run's jobs that have a log, in run order (the all-jobs download); null for an unknown id.
    async jobKeys(id) {
      if (typeof id !== 'string' || !ID_RE.test(id)) return null;
      const e = (await current()).byId.get(id); return e ? e.record.jobs.filter((j) => !j.expected && j.log).map((j) => j.key) : null;
    },
    load() { return { load: loadavg().map((v) => Math.round(v * 100) / 100), threads: threads(), loadLimit: Number(cfg.loadLimit) }; },
  };
}
